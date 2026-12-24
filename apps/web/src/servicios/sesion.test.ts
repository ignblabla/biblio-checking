import type { CodigoError } from 'compartido/errores';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConsultaSesion } from './sesion.ts';

type Sesion = typeof import('./sesion.ts');
type Navegacion = typeof import('./navegacion.ts');

const ANA = { email: 'ana@ejemplo.es', nombre: 'Ana', clave: 'una contraseña larga' };
const USUARIO_API = { id: '1', email: ANA.email, name: 'Ana', rol: 'estudiante', esDemo: false };
const SESION_API = { session: { id: 's1' }, user: USUARIO_API };
const SIN_CONEXION = {
  esCorrecto: false,
  mensaje: 'No se puede conectar con el servidor',
  campos: [],
};

/** Módulos recién cargados: cada test tiene su cliente, sin sesión conocida. */
let sesion: Sesion;
let navegacion: Navegacion;

type FetchFalsa = (url: unknown, opciones?: RequestInit) => Promise<Response>;

function simularFetch(responder: FetchFalsa) {
  const fetchFalsa = vi.fn<FetchFalsa>(responder);
  vi.stubGlobal('fetch', fetchFalsa);
  return fetchFalsa;
}

/** Servidor que nunca responde: la petición solo termina cuando se aborta su señal. */
const sinRespuesta: FetchFalsa = (_url, opciones) =>
  new Promise((_resolver, rechazar) => {
    opciones?.signal?.addEventListener('abort', () => rechazar(opciones.signal?.reason));
  });

const redCaida: FetchFalsa = async () => {
  throw new TypeError('fetch failed');
};

function responderError(estado: number, codigo: CodigoError, mensaje: string, extra = {}) {
  return simularFetch(async () =>
    Response.json({ error: { codigo, mensaje, idPeticion: 'p1', ...extra } }, { status: estado }),
  );
}

/** Dirección, método y cuerpo de la única petición hecha. */
function leerPeticion(fetchFalsa: ReturnType<typeof simularFetch>) {
  expect(fetchFalsa).toHaveBeenCalledTimes(1);
  const [url, opciones] = fetchFalsa.mock.calls[0] ?? [];
  return {
    ruta: String(url),
    metodo: opciones?.method,
    cuerpo: JSON.parse(String(opciones?.body)) as unknown,
  };
}

/** Consulta de la sesión del cliente real, sin React. */
function obtenerConsulta() {
  const consulta = sesion.obtenerConsultaSesion();
  if (consulta === undefined) throw new Error('el cliente no tiene la consulta de la sesión');
  return consulta;
}

async function consultar(responder: FetchFalsa) {
  simularFetch(responder);
  await obtenerConsulta().get().refetch();
  return sesion.interpretarSesion(obtenerConsulta().get() as ConsultaSesion, null);
}

const conSesionAna = {
  estado: 'con_sesion',
  usuario: { nombre: 'Ana', email: ANA.email, rol: 'estudiante', esDemo: false },
};

beforeEach(async () => {
  vi.resetModules();
  navegacion = await import('./navegacion.ts');
  sesion = await import('./sesion.ts');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('registrar', () => {
  it('CA-F01-01.1: envía solo el email, el nombre y la contraseña', async () => {
    const fetchFalsa = simularFetch(async () => Response.json({ user: USUARIO_API }));

    await expect(sesion.registrar(ANA)).resolves.toEqual({ esCorrecto: true });

    const { ruta, metodo, cuerpo } = leerPeticion(fetchFalsa);
    expect(ruta).toMatch(/\/api\/auth\/sign-up\/email$/);
    expect(metodo).toBe('POST');
    expect(cuerpo).toEqual({ email: ANA.email, name: 'Ana', password: ANA.clave });
  });

  it('CA-F01-01.4: un email ya registrado muestra su mensaje, asociado al campo email', async () => {
    const mensaje = 'Ya existe una cuenta con ese email';
    responderError(409, 'EMAIL_YA_REGISTRADO', mensaje);

    await expect(sesion.registrar(ANA)).resolves.toEqual({
      esCorrecto: false,
      mensaje,
      campos: [{ campo: 'email', mensaje }],
    });
  });

  it('CA-F01-01.5: los datos no válidos llegan con los campos que indica la API', async () => {
    const campos = [{ campo: 'nombre', mensaje: 'Escribe tu nombre' }];
    responderError(400, 'DATOS_NO_VALIDOS', 'Revisa los datos marcados', { campos });

    await expect(sesion.registrar(ANA)).resolves.toEqual({
      esCorrecto: false,
      mensaje: 'Revisa los datos marcados',
      campos,
    });
  });

  it('CA-F01-01.8: el límite de registros muestra su mensaje, sin campo', async () => {
    const mensaje = 'Demasiados intentos. Vuelve a intentarlo más tarde';
    responderError(429, 'DEMASIADOS_INTENTOS', mensaje);

    await expect(sesion.registrar(ANA)).resolves.toEqual({
      esCorrecto: false,
      mensaje,
      campos: [],
    });
  });
});

describe('iniciarSesion', () => {
  it('CA-F01-02.1: envía solo el email y la contraseña', async () => {
    const fetchFalsa = simularFetch(async () => Response.json({ user: USUARIO_API }));

    await expect(sesion.iniciarSesion(ANA)).resolves.toEqual({ esCorrecto: true });

    const { ruta, cuerpo } = leerPeticion(fetchFalsa);
    expect(ruta).toMatch(/\/api\/auth\/sign-in\/email$/);
    expect(cuerpo).toEqual({ email: ANA.email, password: ANA.clave });
  });

  it.each<[string, number, CodigoError, string]>([
    ['CA-F01-02.2', 401, 'CREDENCIALES_INCORRECTAS', 'Email o contraseña incorrectos'],
    [
      'CA-F01-02.3',
      429,
      'DEMASIADOS_INTENTOS',
      'Demasiados intentos. Vuelve a intentarlo más tarde',
    ],
  ])(
    '%s: un %i muestra su mensaje, sin señalar ningún campo',
    async (_id, estado, codigo, mensaje) => {
      responderError(estado, codigo, mensaje);

      await expect(sesion.iniciarSesion(ANA)).resolves.toEqual({
        esCorrecto: false,
        mensaje,
        campos: [],
      });
    },
  );
});

describe('cambios en el perfil', () => {
  const CLAVES = { claveActual: 'la contraseña de antes', claveNueva: 'una contraseña nueva' };
  const NO_AUTENTICADO = { codigo: 'NO_AUTENTICADO', mensaje: 'Inicia sesión para continuar' };

  const leerEstado = () =>
    sesion.interpretarSesion(obtenerConsulta().get() as ConsultaSesion, null);

  /** API que rechaza los envíos con un error y responde a la consulta de la sesión con `sesionApi`. */
  function simularRechazo(estado: number, error: object, sesionApi: unknown = SESION_API) {
    const fetchFalsa = simularFetch(async (url) =>
      String(url).endsWith('/get-session')
        ? Response.json(sesionApi)
        : Response.json({ error: { ...error, idPeticion: 'p1' } }, { status: estado }),
    );
    return () => fetchFalsa.mock.calls.map(([url]) => String(url).split('/api/auth')[1]);
  }

  beforeEach(async () => {
    await consultar(async () => Response.json(SESION_API));
  });

  it('CA-F01-04.2: el cambio de nombre envía solo el nombre', async () => {
    const fetchFalsa = simularFetch(async () => Response.json({ status: true }));

    await expect(sesion.cambiarNombre({ nombre: 'Ana María' })).resolves.toEqual({
      esCorrecto: true,
    });

    const { ruta, metodo, cuerpo } = leerPeticion(fetchFalsa);
    expect(ruta).toMatch(/\/api\/auth\/update-user$/);
    expect(metodo).toBe('POST');
    expect(cuerpo).toEqual({ name: 'Ana María' });
  });

  it('CA-F01-04.2: la sesión conocida tiene el nombre nuevo al terminar, también si la consulta siguiente falla', async () => {
    const conNombreNuevo = {
      ...conSesionAna,
      usuario: { ...conSesionAna.usuario, nombre: 'Ana María' },
    };
    simularFetch(async () => Response.json({ status: true }));

    await sesion.cambiarNombre({ nombre: 'Ana María' });
    expect(leerEstado()).toEqual(conNombreNuevo);

    await expect(consultar(redCaida)).resolves.toEqual(conNombreNuevo);
  });

  it('CA-F01-04.2: un cambio de nombre rechazado no toca la sesión conocida', async () => {
    const campos = [{ campo: 'nombre', mensaje: 'Escribe tu nombre' }];
    responderError(400, 'DATOS_NO_VALIDOS', 'Revisa los datos marcados', { campos });

    await expect(sesion.cambiarNombre({ nombre: '' })).resolves.toEqual({
      esCorrecto: false,
      mensaje: 'Revisa los datos marcados',
      campos,
    });
    expect(leerEstado()).toEqual(conSesionAna);
  });

  it('CA-F01-04.3: el cambio de contraseña envía solo la actual y la nueva', async () => {
    const fetchFalsa = simularFetch(async () => Response.json({ user: USUARIO_API }));

    await expect(sesion.cambiarClave(CLAVES)).resolves.toEqual({ esCorrecto: true });

    const { ruta, metodo, cuerpo } = leerPeticion(fetchFalsa);
    expect(ruta).toMatch(/\/api\/auth\/change-password$/);
    expect(metodo).toBe('POST');
    expect(cuerpo).toEqual({
      currentPassword: CLAVES.claveActual,
      newPassword: CLAVES.claveNueva,
    });
  });

  it('CA-F01-04.4: la contraseña actual incorrecta muestra su mensaje, asociado a su campo', async () => {
    const mensaje = 'La contraseña actual no es correcta';
    responderError(400, 'CLAVE_ACTUAL_INCORRECTA', mensaje);

    await expect(sesion.cambiarClave(CLAVES)).resolves.toEqual({
      esCorrecto: false,
      mensaje,
      campos: [{ campo: 'claveActual', mensaje }],
    });
  });

  it('CA-F01-05.7: si la API responde que no hay sesión, la consulta una vez y la pierde', async () => {
    const listarPeticiones = simularRechazo(401, NO_AUTENTICADO, null);

    await expect(sesion.cambiarClave(CLAVES)).resolves.toMatchObject({ esCorrecto: false });

    expect(listarPeticiones()).toEqual(['/change-password', '/get-session']);
    expect(leerEstado()).toEqual({ estado: 'sin_sesion' });
  });

  it('CA-F01-05.7: si la consulta contradice el rechazo, no se repite y se muestra el mensaje', async () => {
    const listarPeticiones = simularRechazo(401, NO_AUTENTICADO);

    await expect(sesion.cambiarNombre({ nombre: 'Ana María' })).resolves.toEqual({
      esCorrecto: false,
      mensaje: NO_AUTENTICADO.mensaje,
      campos: [],
    });

    expect(listarPeticiones()).toEqual(['/update-user', '/get-session']);
    expect(leerEstado()).toEqual(conSesionAna);
  });

  it('CA-F01-07.2: el rechazo de una cuenta de demo es un mensaje y no consulta la sesión', async () => {
    const mensaje = 'Las cuentas de demo no se pueden modificar';
    const listarPeticiones = simularRechazo(403, { codigo: 'CUENTA_DEMO', mensaje });

    await expect(sesion.cambiarNombre({ nombre: 'Otro' })).resolves.toEqual({
      esCorrecto: false,
      mensaje,
      campos: [],
    });

    expect(listarPeticiones()).toEqual(['/update-user']);
  });

  it.each([
    ['true', true, true],
    ['ausente', undefined, false],
    ['un texto', 'true', false],
  ])(
    'CA-F01-07.4: con esDemo %s, la cuenta es de demo: %j → %s',
    async (_caso, esDemo, esperado) => {
      const cuerpo = { ...SESION_API, user: { ...USUARIO_API, esDemo } };

      await expect(consultar(async () => Response.json(cuerpo))).resolves.toMatchObject({
        usuario: { esDemo: esperado },
      });
    },
  );
});

describe('envíos sin respuesta válida', () => {
  it('CA-RNF-F01-07.1: a los 14 999 ms sigue esperando, a los 15 000 ms termina y se puede reintentar', async () => {
    vi.useFakeTimers();
    simularFetch(sinRespuesta);
    let haTerminado = false;
    const envio = sesion.registrar(ANA).finally(() => {
      haTerminado = true;
    });

    await vi.advanceTimersByTimeAsync(14_999);
    expect(haTerminado).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(haTerminado).toBe(true);
    await expect(envio).resolves.toEqual(SIN_CONEXION);

    simularFetch(async () => Response.json({ user: USUARIO_API }));
    await expect(sesion.registrar(ANA)).resolves.toEqual({ esCorrecto: true });
  });

  it('CA-RNF-F01-07.1: el límite incluye un cuerpo que no termina de llegar', async () => {
    vi.useFakeTimers();
    simularFetch(async (_url, opciones) => {
      const cuerpo = new ReadableStream({
        start(control) {
          opciones?.signal?.addEventListener('abort', () => control.error(new Error('cortada')));
        },
      });
      return new Response(cuerpo, { status: 200 });
    });

    const envio = sesion.iniciarSesion(ANA);
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(envio).resolves.toEqual(SIN_CONEXION);
  });

  it.each<[string, FetchFalsa]>([
    ['la red falla', redCaida],
    ['un proxy responde 502 vacío', async () => new Response(null, { status: 502 })],
    [
      'el error no tiene el formato de la API',
      async () => Response.json({ message: 'Bad Gateway' }, { status: 502 }),
    ],
    [
      'una respuesta correcta no es JSON',
      async () => new Response('<html></html>', { status: 200 }),
    ],
  ])('CA-RNF-F01-07.1: si %s, no se puede conectar con el servidor', async (_caso, responder) => {
    simularFetch(responder);
    await expect(sesion.iniciarSesion(ANA)).resolves.toEqual(SIN_CONEXION);
  });
});

describe('estado de la sesión', () => {
  it('CA-F01-05.1: con 200 y null no hay sesión, y con un usuario sí', async () => {
    await expect(consultar(async () => Response.json(null))).resolves.toEqual({
      estado: 'sin_sesion',
    });
    await expect(consultar(async () => Response.json(SESION_API))).resolves.toEqual(conSesionAna);
  });

  it('CA-F01-05.5: a los 5999 ms sigue comprobando y a los 6000 ms es un error, no "sin sesión"', async () => {
    vi.useFakeTimers();
    const consulta = consultar(sinRespuesta);
    const leer = () =>
      sesion.interpretarSesion(obtenerConsulta().get() as ConsultaSesion, null).estado;

    await vi.advanceTimersByTimeAsync(5999);
    expect(leer()).toBe('comprobando');
    await vi.advanceTimersByTimeAsync(1);
    expect(leer()).toBe('error');
    await expect(consulta).resolves.toEqual({ estado: 'error', esReintentando: false });
  });

  it('CA-F01-05.5: mientras se repite la consulta se mantiene el estado anterior', () => {
    const pendiente = { data: null, error: null, isPending: true };

    expect(sesion.interpretarSesion(pendiente, null)).toEqual({ estado: 'comprobando' });
    expect(sesion.interpretarSesion(pendiente, 'error')).toEqual({
      estado: 'error',
      esReintentando: true,
    });
    expect(sesion.interpretarSesion(pendiente, 'sin_sesion')).toEqual({ estado: 'sin_sesion' });
  });

  it.each<[string, FetchFalsa]>([
    ['la red falla', redCaida],
    ['la API responde 502', async () => new Response(null, { status: 502 })],
  ])('CA-F01-05.7: con la sesión confirmada, si %s se conserva', async (_caso, responder) => {
    await consultar(async () => Response.json(SESION_API));

    await expect(consultar(responder)).resolves.toEqual(conSesionAna);
    expect(obtenerConsulta().get().error).toBeTruthy();
  });

  it('CA-F01-05.7: con la sesión confirmada, 6 s sin respuesta la conservan', async () => {
    await consultar(async () => Response.json(SESION_API));
    vi.useFakeTimers();

    const consulta = consultar(sinRespuesta);
    await vi.advanceTimersByTimeAsync(6000);

    await expect(consulta).resolves.toEqual(conSesionAna);
    expect(obtenerConsulta().get().error).toBeTruthy();
  });

  it('CA-F01-05.7: con la sesión confirmada, si la API responde que no la hay, se pierde', async () => {
    await consultar(async () => Response.json(SESION_API));

    await expect(consultar(async () => Response.json(null))).resolves.toEqual({
      estado: 'sin_sesion',
    });
  });

  it('D-F01-12: un nombre con forma de fecha sigue siendo un texto', async () => {
    const nombre = '2026-12-22T10:00:00Z';
    const cuerpo = { ...SESION_API, user: { ...USUARIO_API, name: nombre } };

    await expect(consultar(async () => Response.json(cuerpo))).resolves.toMatchObject({
      usuario: { nombre },
    });
  });

  it('RF-F01-05: un rol desconocido es un error, no una sesión', async () => {
    const cuerpo = { ...SESION_API, user: { ...USUARIO_API, rol: 'superadministrador' } };

    await expect(consultar(async () => Response.json(cuerpo))).resolves.toMatchObject({
      estado: 'error',
    });
  });
});

describe('recuperarSesion', () => {
  const leerEstado = () =>
    sesion.interpretarSesion(obtenerConsulta().get() as ConsultaSesion, 'con_sesion');

  /** `sessionStorage` compartido con otra página de la misma pestaña, que anota sus cierres. */
  function simularCierres(cierres: number) {
    vi.stubGlobal('sessionStorage', { getItem: () => String(cierres), setItem: () => {} });
  }

  beforeEach(async () => {
    await consultar(async () => Response.json(SESION_API));
  });

  it('CA-F01-05.7: repite la consulta y, si ya no hay sesión, la quita', async () => {
    const fetchFalsa = simularFetch(async () => Response.json(null));

    const recuperacion = sesion.recuperarSesion();
    expect(leerEstado()).toEqual(conSesionAna);
    await recuperacion;

    expect(fetchFalsa).toHaveBeenCalledTimes(1);
    expect(leerEstado()).toEqual({ estado: 'sin_sesion' });
  });

  it('CA-F01-05.7: sin ningún cierre, un fallo de conexión conserva la sesión', async () => {
    simularFetch(redCaida);
    await sesion.recuperarSesion();
    expect(leerEstado()).toEqual(conSesionAna);
  });

  it('CA-F01-03.5: tras un cierre en la misma pestaña, la descarta antes de consultar y aunque falle', async () => {
    simularCierres(navegacion.contarCierres() + 1);
    simularFetch(redCaida);

    const recuperacion = sesion.recuperarSesion();
    expect(leerEstado()).toEqual({ estado: 'comprobando' });
    await recuperacion;

    expect(leerEstado()).toMatchObject({ estado: 'error' });
  });
});

describe('cerrarSesion', () => {
  beforeEach(async () => {
    await consultar(async () => Response.json(SESION_API));
  });

  const leerEstado = () =>
    sesion.interpretarSesion(obtenerConsulta().get() as ConsultaSesion, null);

  it('CA-F01-03.1: un cierre correcto descarta la sesión conocida y anota el cierre', async () => {
    const cierresAntes = navegacion.contarCierres();
    simularFetch(async () => Response.json({ success: true }));

    await expect(sesion.cerrarSesion()).resolves.toEqual({ esCorrecto: true });

    expect(leerEstado()).toEqual({ estado: 'sin_sesion' });
    expect(navegacion.contarCierres()).toBe(cierresAntes + 1);
  });

  it('CA-F01-03.5: la marca de cierre se activa antes de la petición y sigue tras un cierre correcto', async () => {
    let esCierreAlPedir = false;
    simularFetch(async () => {
      esCierreAlPedir = navegacion.esCierreEnCurso();
      return Response.json({ success: true });
    });
    expect(navegacion.esCierreEnCurso()).toBe(false);

    await sesion.cerrarSesion();

    expect(esCierreAlPedir).toBe(true);
    // La retira la navegación al llegar a la página de inicio.
    expect(navegacion.esCierreEnCurso()).toBe(true);
  });

  it.each<[string, FetchFalsa]>([
    ['la red falla', redCaida],
    [
      'la API responde 500',
      async () =>
        Response.json(
          { error: { codigo: 'ERROR_INTERNO', mensaje: 'Error interno', idPeticion: 'p1' } },
          { status: 500 },
        ),
    ],
  ])('CA-F01-03.6: si %s, la sesión sigue y se puede repetir', async (_caso, responder) => {
    const cierresAntes = navegacion.contarCierres();
    simularFetch(responder);

    await expect(sesion.cerrarSesion()).resolves.toMatchObject({
      esCorrecto: false,
      mensaje: 'No se ha podido cerrar la sesión. Inténtalo de nuevo',
    });
    expect(leerEstado()).toEqual(conSesionAna);
    expect(navegacion.esCierreEnCurso()).toBe(false);
    expect(navegacion.contarCierres()).toBe(cierresAntes);

    simularFetch(async () => Response.json({ success: true }));
    await expect(sesion.cerrarSesion()).resolves.toEqual({ esCorrecto: true });
  });

  it('CA-F01-03.6: 15 s sin respuesta son un cierre fallido', async () => {
    vi.useFakeTimers();
    simularFetch(sinRespuesta);

    const cierre = sesion.cerrarSesion();
    await vi.advanceTimersByTimeAsync(15_000);

    await expect(cierre).resolves.toMatchObject({ esCorrecto: false });
    expect(leerEstado()).toEqual(conSesionAna);
  });
});
