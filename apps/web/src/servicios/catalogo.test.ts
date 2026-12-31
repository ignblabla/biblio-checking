import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConsultaSesion } from './sesion.ts';

type Catalogo = typeof import('./catalogo.ts');
type Sesion = typeof import('./sesion.ts');

const ID = '7a4f1c52-3d1e-4b8a-9c60-1f2e3d4c5b6a';
const ID_SALA = '0b9e8d7c-6a5f-4e3d-8c2b-1a0f9e8d7c6b';
const RUTA_SESION = '/api/auth/get-session';

const BIBLIOTECA = {
  id: ID,
  nombre: 'Central',
  direccion: 'Calle Mayor, 1',
  zonaHoraria: 'Europe/Madrid',
  esDemo: false,
  horario: [{ dia: 1, apertura: '08:00', cierre: '24:00' }],
  salas: [{ id: ID_SALA, nombre: 'Sala Azul', puestos: 12, habilitados: 10 }],
};
const SALA = {
  id: ID_SALA,
  nombre: 'Sala Azul',
  biblioteca: { id: ID, nombre: 'Central' },
  esDemo: false,
  puestos: [{ id: '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f', fila: 'A', numero: 1, habilitado: true }],
};
const JAVIER = { id: '1', email: 'javier@ejemplo.es', name: 'Javier', esDemo: false };
const SESION_API = { session: { id: 's1' }, user: { ...JAVIER, rol: 'administrador' } };

/** Módulos recién cargados: cada test tiene su cliente. */
let catalogo: Catalogo;
let sesion: Sesion;

type Responder = (opciones?: RequestInit) => Promise<Response>;

/** Responde por separado al catálogo y a la sesión, y anota las rutas pedidas, en orden. */
function simularApi(responder: Responder, sesionApi: unknown = SESION_API): string[] {
  const rutas: string[] = [];
  vi.stubGlobal('fetch', async (url: unknown, opciones?: RequestInit) => {
    const ruta = String(url).replace(/^https?:\/\/[^/]+/, '');
    rutas.push(ruta);
    return ruta === RUTA_SESION ? Response.json(sesionApi) : responder(opciones);
  });
  return rutas;
}

const responderError = (estado: number, codigo: string) => async () =>
  Response.json({ error: { codigo, mensaje: 'Mensaje', idPeticion: 'p1' } }, { status: estado });

const leerSesion = () =>
  sesion.interpretarSesion(sesion.obtenerConsultaSesion()?.get() as ConsultaSesion, null);

beforeEach(async () => {
  vi.resetModules();
  catalogo = await import('./catalogo.ts');
  sesion = await import('./sesion.ts');
  simularApi(async () => Response.json(null));
  await sesion.repetirConsultaSesion();
  expect(leerSesion()).toMatchObject({ usuario: { rol: 'administrador' } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const CONSULTAS = [
  {
    nombre: 'obtenerBiblioteca',
    ruta: `/api/administracion/bibliotecas/${ID}`,
    datos: BIBLIOTECA as unknown,
    consultar: () => catalogo.obtenerBiblioteca(ID),
  },
  {
    nombre: 'obtenerSala',
    ruta: `/api/administracion/bibliotecas/${ID}/salas/${ID_SALA}`,
    datos: SALA as unknown,
    consultar: () => catalogo.obtenerSala(ID, ID_SALA),
  },
];

describe.each(CONSULTAS)('$nombre', ({ ruta, datos, consultar }) => {
  it('CA-F02-01.1, CA-F02-04.1: devuelve los datos de la API, con una sola petición', async () => {
    const rutas = simularApi(async () => Response.json(datos));

    await expect(consultar()).resolves.toEqual({ estado: 'encontrado', datos });
    expect(rutas).toEqual([ruta]);
  });

  it('CA-F02-01.4: con NO_ENCONTRADO no lo confunde con un fallo de conexión', async () => {
    const rutas = simularApi(responderError(404, 'NO_ENCONTRADO'));

    await expect(consultar()).resolves.toEqual({ estado: 'no_encontrado' });
    expect(rutas).toEqual([ruta]);
  });

  it('CA-F02-01.5: a los 5999 ms sigue esperando y a los 6000 ms es un fallo de conexión', async () => {
    vi.useFakeTimers();
    simularApi(
      (opciones) =>
        new Promise((_resolver, rechazar) => {
          opciones?.signal?.addEventListener('abort', () => rechazar(opciones.signal?.reason));
        }),
    );
    let haTerminado = false;
    const consulta = consultar().finally(() => {
      haTerminado = true;
    });

    await vi.advanceTimersByTimeAsync(5999);
    expect(haTerminado).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(haTerminado).toBe(true);
    await expect(consulta).resolves.toEqual({ estado: 'sin_conexion' });
  });

  it.each<[string, Responder]>([
    ['la red falla', () => Promise.reject(new TypeError('fetch failed'))],
    ['un proxy responde 502 vacío', async () => new Response(null, { status: 502 })],
    ['un proxy responde 404 vacío', async () => new Response(null, { status: 404 })],
    ['un 404 no tiene el formato de la API', async () => Response.json({}, { status: 404 })],
    ['la API responde 500', responderError(500, 'ERROR_INTERNO')],
    ['la API responde 414', responderError(414, 'PETICION_NO_VALIDA')],
    ['un 403 es por otro motivo', responderError(403, 'PETICION_NO_VALIDA')],
    ['los datos no son válidos', async () => Response.json({ id: ID, nombre: 'Central' })],
  ])(
    'CA-F02-01.5: si %s es un fallo de conexión, sin consultar la sesión',
    async (_caso, responder) => {
      const rutas = simularApi(responder);

      await expect(consultar()).resolves.toEqual({ estado: 'sin_conexion' });
      expect(rutas).toEqual([ruta]);
    },
  );

  it.each<[number, string, unknown, object]>([
    [401, 'NO_AUTENTICADO', null, { estado: 'sin_sesion' }],
    [
      403,
      'PROHIBIDO',
      { ...SESION_API, user: { ...JAVIER, rol: 'estudiante' } },
      { estado: 'con_sesion', usuario: { rol: 'estudiante' } },
    ],
  ])(
    'D-F02-21: con %i %s consulta la sesión una vez y conoce el cambio',
    async (estado, codigo, sesionApi, esperado) => {
      const rutas = simularApi(responderError(estado, codigo), sesionApi);

      await expect(consultar()).resolves.toEqual({ estado: 'sin_conexion' });

      expect(rutas).toEqual([ruta, RUTA_SESION]);
      expect(leerSesion()).toMatchObject(esperado);
    },
  );
});

type Peticion = { metodo: string | undefined; cuerpo: unknown; tipo: string | null };

/** Lo que se ha enviado, tal como lo recibiría la API. */
function leerPeticion(opciones: RequestInit | undefined): Peticion {
  return {
    metodo: opciones?.method,
    cuerpo: opciones?.body,
    tipo: new Headers(opciones?.headers).get('content-type'),
  };
}

const RUTA_SALAS = `/api/administracion/bibliotecas/${ID}/salas`;
const RUTA_PUESTOS = `${RUTA_SALAS}/${ID_SALA}/puestos`;
const ID_PUESTO = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const CON_NOMBRE = { cuerpo: '{"nombre":"Sala Azul"}', tipo: 'application/json' };

const CAMBIOS = [
  {
    nombre: 'crearSala',
    ruta: RUTA_SALAS,
    peticion: { metodo: 'POST', ...CON_NOMBRE },
    exito: async () => Response.json({ id: ID_SALA }, { status: 201 }),
    enviar: () => catalogo.crearSala(ID, { nombre: 'Sala Azul' }),
  },
  {
    nombre: 'renombrarSala',
    ruta: `${RUTA_SALAS}/${ID_SALA}`,
    peticion: { metodo: 'PATCH', ...CON_NOMBRE },
    exito: async () => new Response(null, { status: 204 }),
    enviar: () => catalogo.renombrarSala(ID, ID_SALA, { nombre: 'Sala Azul' }),
  },
  {
    // Fastify rechaza con 400 un `DELETE` sin cuerpo que diga ser JSON (nota de T-F02-04).
    nombre: 'eliminarSala',
    ruta: `${RUTA_SALAS}/${ID_SALA}`,
    peticion: { metodo: 'DELETE', cuerpo: undefined, tipo: null },
    exito: async () => new Response(null, { status: 204 }),
    enviar: () => catalogo.eliminarSala(ID, ID_SALA),
  },
  {
    nombre: 'crearPuestos',
    ruta: RUTA_PUESTOS,
    peticion: {
      metodo: 'POST',
      cuerpo: '{"fila":"A","primero":1,"ultimo":12}',
      tipo: 'application/json',
    },
    exito: async () => Response.json({ creados: 12 }, { status: 201 }),
    enviar: () => catalogo.crearPuestos(ID, ID_SALA, { fila: 'A', primero: 1, ultimo: 12 }),
  },
  // Un booleano de verdad: la API rechaza `"false"` (nota de T-F02-05).
  ...[false, true].map((habilitado) => ({
    nombre: `actualizarPuesto (${habilitado ? 'habilitar' : 'deshabilitar'})`,
    ruta: `${RUTA_PUESTOS}/${ID_PUESTO}`,
    peticion: {
      metodo: 'PATCH',
      cuerpo: `{"habilitado":${habilitado}}`,
      tipo: 'application/json',
    },
    exito: async () => new Response(null, { status: 204 }),
    enviar: () => catalogo.actualizarPuesto(ID, ID_SALA, ID_PUESTO, { habilitado }),
  })),
  {
    nombre: 'eliminarPuesto',
    ruta: `${RUTA_PUESTOS}/${ID_PUESTO}`,
    peticion: { metodo: 'DELETE', cuerpo: undefined, tipo: null },
    exito: async () => new Response(null, { status: 204 }),
    enviar: () => catalogo.eliminarPuesto(ID, ID_SALA, ID_PUESTO),
  },
  // La lista tal cual, y vacía si cierra los siete días (nota de T-F02-06).
  ...[[{ dia: 1, apertura: '08:00', cierre: '24:00' }], []].map((horario) => ({
    nombre: `actualizarHorario (${horario.length} días)`,
    ruta: `/api/administracion/bibliotecas/${ID}/horario`,
    peticion: {
      metodo: 'PUT',
      cuerpo: horario.length === 0 ? '[]' : '[{"dia":1,"apertura":"08:00","cierre":"24:00"}]',
      tipo: 'application/json',
    },
    exito: async () => new Response(null, { status: 204 }),
    enviar: () => catalogo.actualizarHorario(ID, horario),
  })),
];

const SIN_CONEXION = {
  esCorrecto: false,
  mensaje: 'No se puede conectar con el servidor',
  campos: [],
  codigo: null,
};

describe.each(CAMBIOS)('$nombre', ({ ruta, peticion, exito, enviar }) => {
  it('RF-F02-02 a RF-F02-06: envía una sola petición, con su método, su cuerpo y su tipo', async () => {
    const recibidas: Peticion[] = [];
    const rutas = simularApi((opciones) => {
      recibidas.push(leerPeticion(opciones));
      return exito();
    });

    await expect(enviar()).resolves.toEqual({ esCorrecto: true });
    expect(rutas).toEqual([ruta]);
    expect(recibidas).toEqual([peticion]);
  });

  it('CA-RNF-F02-06.1: a los 14 999 ms sigue esperando y a los 15 000 ms es un fallo de conexión', async () => {
    vi.useFakeTimers();
    simularApi(
      (opciones) =>
        new Promise((_resolver, rechazar) => {
          opciones?.signal?.addEventListener('abort', () => rechazar(opciones.signal?.reason));
        }),
    );
    let haTerminado = false;
    const envio = enviar().finally(() => {
      haTerminado = true;
    });

    await vi.advanceTimersByTimeAsync(14_999);
    expect(haTerminado).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(haTerminado).toBe(true);
    await expect(envio).resolves.toEqual(SIN_CONEXION);
  });

  it.each<[string, Responder]>([
    ['la red falla', () => Promise.reject(new TypeError('fetch failed'))],
    ['un proxy responde 502 vacío', async () => new Response(null, { status: 502 })],
    ['un proxy responde 404 vacío', async () => new Response(null, { status: 404 })],
    ['un 404 no tiene el formato de la API', async () => Response.json({}, { status: 404 })],
  ])('D-F02-22: si %s es un fallo de conexión, no que ya no exista', async (_caso, responder) => {
    const rutas = simularApi(responder);

    await expect(enviar()).resolves.toEqual(SIN_CONEXION);
    expect(rutas).toEqual([ruta]);
  });

  it.each<[number, string, { campo: string; mensaje: string }[]]>([
    [409, 'SALA_REPETIDA', [{ campo: 'nombre', mensaje: 'Mensaje' }]],
    [409, 'LIMITE_SALAS', []],
    [409, 'PUESTO_REPETIDO', []],
    [404, 'NO_ENCONTRADO', []],
    [403, 'PETICION_NO_VALIDA', []],
    [500, 'ERROR_INTERNO', []],
  ])(
    'CA-F02-02.2, CA-F02-02.6, CA-F02-03.3, CA-F02-05.4: %i %s conserva su código y su mensaje, y solo el nombre repetido va en el campo',
    async (estado, codigo, campos) => {
      const rutas = simularApi(responderError(estado, codigo));

      await expect(enviar()).resolves.toEqual({
        esCorrecto: false,
        mensaje: 'Mensaje',
        campos,
        codigo,
      });
      expect(rutas).toEqual([ruta]);
    },
  );

  it.each<[number, string, unknown, object]>([
    [401, 'NO_AUTENTICADO', null, { estado: 'sin_sesion' }],
    [
      403,
      'PROHIBIDO',
      { ...SESION_API, user: { ...JAVIER, rol: 'estudiante' } },
      { estado: 'con_sesion', usuario: { rol: 'estudiante' } },
    ],
  ])(
    'D-F02-21: con %i %s consulta la sesión una vez y conoce el cambio',
    async (estado, codigo, sesionApi, esperado) => {
      const rutas = simularApi(responderError(estado, codigo), sesionApi);

      await expect(enviar()).resolves.toMatchObject({ esCorrecto: false, codigo });
      expect(rutas).toEqual([ruta, RUTA_SESION]);
      expect(leerSesion()).toMatchObject(esperado);
    },
  );
});

describe('identificadores', () => {
  // Con más de 100 caracteres, la API responde 414 y no 404 (D-F02-21).
  it.each(['', 'abc', '..', `${ID}0`, 'a'.repeat(101)])(
    'CA-F02-01.4: el id "%s" no se encuentra, sin pedir nada a la API',
    async (id) => {
      const rutas = simularApi(async () => Response.json(null));

      const esperado = { estado: 'no_encontrado' };
      await expect(catalogo.obtenerBiblioteca(id)).resolves.toEqual(esperado);
      await expect(catalogo.obtenerSala(id, ID_SALA)).resolves.toEqual(esperado);
      await expect(catalogo.obtenerSala(ID, id)).resolves.toEqual(esperado);
      expect(rutas).toEqual([]);
    },
  );
});
