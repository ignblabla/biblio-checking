import { randomUUID } from 'node:crypto';
import { type Route, expect, test as base } from '@playwright/test';
import { DetalleBiblioteca, DetalleSala, ListaBibliotecas } from 'compartido/administracion';
import {
  DatosHabilitado,
  DatosPuestos,
  DatosSala,
  formarCodigoPuesto,
  Horario,
} from 'compartido/catalogo';
import { CuentaDemo, type Rol } from 'compartido/cuentas';
import { type CampoError, type CodigoError, RespuestaError } from 'compartido/errores';
import { RespuestaSalud } from 'compartido/salud';

// API simulada en el navegador (D-F00-22, D-F01-16), para esperas, fallos, foco y axe. No crea cuentas ni gasta los límites
// de intentos de la BD. Las respuestas propias se validan con los esquemas compartidos, como hace la API. Las de Better
// Auth no tienen esquema: el test "D-F01-16" de cuentas.spec.ts compara sus campos con los de la API real.

/** Usuario y sesión como los devuelve Better Auth, sin el token (C-07). */
export const USUARIO = {
  id: 'u1',
  email: 'ana@ejemplo.es',
  name: 'Ana López',
  emailVerified: false,
  image: null,
  rol: 'administrador' as Rol,
  esDemo: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export const SESION = {
  id: 's1',
  userId: USUARIO.id,
  expiresAt: '2099-01-01T00:00:00.000Z',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ipAddress: '10.0.0.1',
  userAgent: 'navegador de prueba',
};

const OPERACIONES = [
  'GET /api/salud',
  'GET /api/auth/get-session',
  'POST /api/auth/sign-in/email',
  'POST /api/auth/sign-up/email',
  'POST /api/auth/sign-out',
  'POST /api/auth/update-user',
  'POST /api/auth/change-password',
  'GET /api/administracion/bibliotecas',
  'GET /api/administracion/bibliotecas/:id',
  'GET /api/administracion/bibliotecas/:id/salas/:idSala',
  'PUT /api/administracion/bibliotecas/:id/horario',
  'POST /api/administracion/bibliotecas/:id/salas',
  'PATCH /api/administracion/bibliotecas/:id/salas/:idSala',
  'DELETE /api/administracion/bibliotecas/:id/salas/:idSala',
  'POST /api/administracion/bibliotecas/:id/salas/:idSala/puestos',
  'PATCH /api/administracion/bibliotecas/:id/salas/:idSala/puestos/:idPuesto',
  'DELETE /api/administracion/bibliotecas/:id/salas/:idSala/puestos/:idPuesto',
  'GET /api/cuentas-demo',
] as const;

export type Operacion = (typeof OPERACIONES)[number];

type ErrorSimulado = {
  estado: number;
  codigo: CodigoError;
  mensaje: string;
  /** Solo con `DATOS_NO_VALIDOS`: lo comprueba `RespuestaError`. */
  campos?: CampoError[];
};

/** Respuesta que sustituye a la normal. */
export type Fallo =
  | 'sin_conexion'
  | ErrorSimulado
  | { /** `200` con un cuerpo que incumple el contrato, a propósito. */ cuerpoNoValido: unknown };

/** Sin `json`, un `204`. */
type Respuesta = { status: number; json?: unknown };

function crearError({ estado, ...error }: ErrorSimulado): Respuesta {
  return {
    status: estado,
    json: RespuestaError.parse({ error: { ...error, idPeticion: 'p1' } }),
  };
}

/** Operación de una petición, con los valores de sus parámetros (`:id`), en orden. `undefined`: no está simulada. */
function buscarOperacion(texto: string): { operacion: Operacion; ids: string[] } | undefined {
  for (const operacion of OPERACIONES) {
    const partes = new RegExp(`^${operacion.replace(/:\w+/g, '([^/]+)')}$`).exec(texto);
    if (partes !== null) return { operacion, ids: partes.slice(1) };
  }
  return undefined;
}

const NO_ENCONTRADO: ErrorSimulado = {
  estado: 404,
  codigo: 'NO_ENCONTRADO',
  mensaje: 'Recurso no encontrado',
};

const SALA_REPETIDA: ErrorSimulado = {
  estado: 409,
  codigo: 'SALA_REPETIDA',
  mensaje: 'Ya existe una sala con ese nombre en esta biblioteca',
};

const LIMITE_SALAS: ErrorSimulado = {
  estado: 409,
  codigo: 'LIMITE_SALAS',
  mensaje: 'Una biblioteca admite 50 salas como máximo',
};

/** Nombre de sala del cuerpo, con las reglas compartidas, o el error de la API. */
function leerNombreSala(route: Route): string | ErrorSimulado {
  const datos = DatosSala.safeParse(route.request().postDataJSON());
  if (datos.success) return datos.data.nombre;
  const [primero] = datos.error.issues;
  return {
    estado: 400,
    codigo: 'DATOS_NO_VALIDOS',
    mensaje: 'Revisa los datos marcados',
    campos: [{ campo: String(primero?.path[0]), mensaje: primero?.message ?? '' }],
  };
}

/** Rechazo de unos datos, con el primer mensaje de cada campo, como la API. */
function crearErrorDatos(
  motivos: ReadonlyArray<{ path: readonly PropertyKey[]; message: string }>,
): Respuesta {
  const campos = new Map<string, string>();
  for (const { path, message } of motivos) {
    const campo = String(path[0]);
    if (!campos.has(campo)) campos.set(campo, message);
  }
  return crearError({
    estado: 400,
    codigo: 'DATOS_NO_VALIDOS',
    mensaje: 'Revisa los datos marcados',
    campos: [...campos].map(([campo, mensaje]) => ({ campo, mensaje })),
  });
}

const PETICION_NO_VALIDA: ErrorSimulado = {
  estado: 400,
  codigo: 'PETICION_NO_VALIDA',
  mensaje: 'Petición no válida',
};

/** Nombra los cinco primeros puestos repetidos y cuenta los demás (plan de F02, §5). */
function crearErrorPuestoRepetido(codigos: string[]): Respuesta {
  const restantes = codigos.length > 5 ? ` y ${codigos.length - 5} más` : '';
  return crearError({
    estado: 409,
    codigo: 'PUESTO_REPETIDO',
    mensaje: `Ya existen estos puestos: ${codigos.slice(0, 5).join(', ')}${restantes}`,
  });
}

const esMismoNombre = (uno: string, otro: string) =>
  uno.toLocaleLowerCase('es') === otro.toLocaleLowerCase('es');

export class ApiSimulada {
  tieneSesion = false;
  usuario = { ...USUARIO };
  /** Bibliotecas asignadas al usuario. */
  bibliotecas: ListaBibliotecas = [];
  /** Lo que se puede abrir. Lo demás, sea ajeno o no exista, responde el mismo 404. */
  detalles: DetalleBiblioteca[] = [];
  salas: DetalleSala[] = [];
  /** `null`, como fuera de la demo: la ruta no existe (CA-F01-07.3). */
  cuentasDemo: CuentaDemo[] | null = null;
  /** Peticiones recibidas, en orden. */
  readonly peticiones: Operacion[] = [];
  readonly noPrevistas: string[] = [];

  readonly #fallos = new Map<Operacion, Fallo>();
  readonly #retenciones = new Map<Operacion, Promise<void>>();

  contar(operacion: Operacion): number {
    return this.peticiones.filter((recibida) => recibida === operacion).length;
  }

  /** Desde ahora, la operación falla y no cambia nada en el servidor simulado. */
  fallar(operacion: Operacion, fallo: Fallo): void {
    this.#fallos.set(operacion, fallo);
  }

  /** La operación vuelve a responder con normalidad. */
  reparar(operacion: Operacion): void {
    this.#fallos.delete(operacion);
  }

  /**
   * Desde ahora, la operación se procesa pero su respuesta no llega. La función devuelta entrega las respuestas retenidas y
   * termina la retención.
   */
  retener(operacion: Operacion): () => void {
    const { promise, resolve } = Promise.withResolvers<void>();
    this.#retenciones.set(operacion, promise);
    return () => {
      this.#retenciones.delete(operacion);
      resolve();
    };
  }

  /** Peticiones de cierre de sesión recibidas. */
  get cierres(): number {
    return this.contar('POST /api/auth/sign-out');
  }

  /** La respuesta del cierre espera a que se resuelva. */
  set retencionCierre(promesa: Promise<void>) {
    this.#retenciones.set('POST /api/auth/sign-out', promesa);
  }

  async responder(route: Route): Promise<void> {
    const peticion = route.request();
    const texto = `${peticion.method()} ${new URL(peticion.url()).pathname}`;
    const encontrada = buscarOperacion(texto);
    if (encontrada === undefined) {
      this.noPrevistas.push(texto);
      return route.abort();
    }
    const { operacion, ids } = encontrada;
    this.peticiones.push(operacion);

    // La respuesta se decide al recibir la petición: p. ej. la sesión deja de existir antes de que llegue la del cierre.
    const fallo = this.#fallos.get(operacion);
    const respuesta =
      fallo === undefined
        ? this.#procesar(operacion, ids, route)
        : this.#crearFallo(operacion, fallo);
    await this.#retenciones.get(operacion);
    return respuesta === null ? route.abort('connectionrefused') : route.fulfill(respuesta);
  }

  /** `null`: no hay conexión. */
  #crearFallo(operacion: Operacion, fallo: Fallo): Respuesta | null {
    if (fallo === 'sin_conexion') return null;
    if ('estado' in fallo) return crearError(fallo);
    // Si el cuerpo fuera válido, el test no probaría lo que dice.
    const esquemas: Partial<
      Record<Operacion, { safeParse(valor: unknown): { success: boolean } }>
    > = {
      'GET /api/salud': RespuestaSalud,
      'GET /api/administracion/bibliotecas': ListaBibliotecas,
      'GET /api/administracion/bibliotecas/:id': DetalleBiblioteca,
      'GET /api/administracion/bibliotecas/:id/salas/:idSala': DetalleSala,
      'GET /api/cuentas-demo': CuentaDemo.array(),
    };
    expect(esquemas[operacion]?.safeParse(fallo.cuerpoNoValido).success).toBe(false);
    return { status: 200, json: fallo.cuerpoNoValido };
  }

  #buscarSala(id: string | undefined, idSala: string | undefined): DetalleSala | undefined {
    return this.salas.find((sala) => sala.biblioteca.id === id && sala.id === idSala);
  }

  #listarSalas(id: string | undefined): DetalleBiblioteca['salas'] {
    return this.detalles.find((biblioteca) => biblioteca.id === id)?.salas ?? [];
  }

  /** Cambia las salas de una biblioteca, siempre por nombre. Crea objetos nuevos: los de prueba los comparten los tests. */
  #cambiarSalas(
    id: string | undefined,
    cambiar: (salas: DetalleBiblioteca['salas']) => DetalleBiblioteca['salas'],
  ): void {
    this.detalles = this.detalles.map((biblioteca) =>
      biblioteca.id === id
        ? {
            ...biblioteca,
            salas: cambiar(biblioteca.salas).toSorted((una, otra) =>
              una.nombre.localeCompare(otra.nombre, 'es'),
            ),
          }
        : biblioteca,
    );
  }

  /** Cambia los puestos de una sala, y con ellos el recuento de su biblioteca. */
  #cambiarPuestos(sala: DetalleSala, puestos: DetalleSala['puestos']): void {
    this.salas = this.salas.map((otra) => (otra === sala ? { ...sala, puestos } : otra));
    const habilitados = puestos.filter(({ habilitado }) => habilitado).length;
    this.#cambiarSalas(sala.biblioteca.id, (salas) =>
      salas.map((otra) =>
        otra.id === sala.id ? { ...otra, puestos: puestos.length, habilitados } : otra,
      ),
    );
  }

  /** Todos o ninguno (CA-F02-03.3). */
  #crearPuestos(sala: DetalleSala, route: Route): Respuesta {
    const datos = DatosPuestos.safeParse(route.request().postDataJSON());
    if (!datos.success) return crearErrorDatos(datos.error.issues);
    const { fila, primero, ultimo } = datos.data;
    const numeros = Array.from({ length: ultimo - primero + 1 }, (_, i) => primero + i);
    const repetidos = numeros.filter((numero) =>
      sala.puestos.some((puesto) => puesto.fila === fila && puesto.numero === numero),
    );
    if (repetidos.length > 0) {
      return crearErrorPuestoRepetido(repetidos.map((numero) => formarCodigoPuesto(fila, numero)));
    }
    const creados = numeros.map((numero) => ({ id: randomUUID(), fila, numero, habilitado: true }));
    this.#cambiarPuestos(
      sala,
      [...sala.puestos, ...creados].toSorted(
        (uno, otro) => uno.fila.localeCompare(otro.fila, 'es') || uno.numero - otro.numero,
      ),
    );
    return { status: 201, json: { creados: creados.length } };
  }

  /** Sustituye los siete días. Un error que no es de ningún día no lleva campo (D-F02-18). */
  #actualizarHorario(id: string | undefined, route: Route): Respuesta {
    if (!this.detalles.some((biblioteca) => biblioteca.id === id)) return crearError(NO_ENCONTRADO);
    const datos = Horario.safeParse(route.request().postDataJSON());
    if (!datos.success) {
      const conCampo = datos.error.issues.filter(({ path }) => path.length > 0);
      return conCampo.length === 0 ? crearError(PETICION_NO_VALIDA) : crearErrorDatos(conCampo);
    }
    const horario = datos.data.toSorted((uno, otro) => uno.dia - otro.dia);
    this.detalles = this.detalles.map((biblioteca) =>
      biblioteca.id === id ? { ...biblioteca, horario } : biblioteca,
    );
    return { status: 204 };
  }

  /** El máximo se mira antes que el nombre repetido, como en la API (D-F02-19). */
  #crearSala(id: string | undefined, route: Route): Respuesta {
    const detalle = this.detalles.find((biblioteca) => biblioteca.id === id);
    if (detalle === undefined) return crearError(NO_ENCONTRADO);
    const nombre = leerNombreSala(route);
    if (typeof nombre !== 'string') return crearError(nombre);
    if (detalle.salas.length >= 50) return crearError(LIMITE_SALAS);
    if (detalle.salas.some((sala) => esMismoNombre(sala.nombre, nombre))) {
      return crearError(SALA_REPETIDA);
    }
    const creada = { id: randomUUID(), nombre };
    this.salas = [
      ...this.salas,
      {
        ...creada,
        biblioteca: { id: detalle.id, nombre: detalle.nombre },
        esDemo: detalle.esDemo,
        puestos: [],
      },
    ];
    this.#cambiarSalas(id, (salas) => [...salas, { ...creada, puestos: 0, habilitados: 0 }]);
    return { status: 201, json: { id: creada.id } };
  }

  #procesar(
    operacion: Operacion,
    [id, idSala, idPuesto]: readonly string[],
    route: Route,
  ): Respuesta {
    switch (operacion) {
      case 'GET /api/salud':
        return {
          status: 200,
          json: RespuestaSalud.parse({ estado: 'ok', bd: 'ok', version: 'abc1234' }),
        };
      case 'GET /api/auth/get-session':
        return {
          status: 200,
          json: this.tieneSesion ? { session: SESION, user: this.usuario } : null,
        };
      case 'POST /api/auth/sign-in/email':
        this.tieneSesion = true;
        return { status: 200, json: { redirect: false, user: this.usuario } };
      case 'POST /api/auth/sign-up/email':
        this.tieneSesion = true;
        return { status: 200, json: { user: this.usuario } };
      case 'POST /api/auth/sign-out':
        this.tieneSesion = false;
        return { status: 200, json: { success: true } };
      case 'POST /api/auth/update-user': {
        const { name } = route.request().postDataJSON() as { name: string };
        this.usuario = { ...this.usuario, name };
        return { status: 200, json: { status: true } };
      }
      case 'POST /api/auth/change-password':
        return { status: 200, json: { user: this.usuario } };
      case 'GET /api/administracion/bibliotecas':
        return { status: 200, json: ListaBibliotecas.parse(this.bibliotecas) };
      case 'GET /api/administracion/bibliotecas/:id': {
        const detalle = this.detalles.find((biblioteca) => biblioteca.id === id);
        return detalle === undefined
          ? crearError(NO_ENCONTRADO)
          : { status: 200, json: DetalleBiblioteca.parse(detalle) };
      }
      case 'GET /api/administracion/bibliotecas/:id/salas/:idSala': {
        const sala = this.#buscarSala(id, idSala);
        return sala === undefined
          ? crearError(NO_ENCONTRADO)
          : { status: 200, json: DetalleSala.parse(sala) };
      }
      case 'PUT /api/administracion/bibliotecas/:id/horario':
        return this.#actualizarHorario(id, route);
      case 'POST /api/administracion/bibliotecas/:id/salas':
        return this.#crearSala(id, route);
      case 'PATCH /api/administracion/bibliotecas/:id/salas/:idSala': {
        const sala = this.#buscarSala(id, idSala);
        if (sala === undefined) return crearError(NO_ENCONTRADO);
        const nombre = leerNombreSala(route);
        if (typeof nombre !== 'string') return crearError(nombre);
        const otras = this.#listarSalas(id).filter((otra) => otra.id !== idSala);
        if (otras.some((otra) => esMismoNombre(otra.nombre, nombre))) {
          return crearError(SALA_REPETIDA);
        }
        this.salas = this.salas.map((otra) => (otra === sala ? { ...sala, nombre } : otra));
        this.#cambiarSalas(id, (salas) =>
          salas.map((otra) => (otra.id === idSala ? { ...otra, nombre } : otra)),
        );
        return { status: 204 };
      }
      case 'DELETE /api/administracion/bibliotecas/:id/salas/:idSala': {
        const sala = this.#buscarSala(id, idSala);
        if (sala === undefined) return crearError(NO_ENCONTRADO);
        this.salas = this.salas.filter((otra) => otra !== sala);
        this.#cambiarSalas(id, (salas) => salas.filter((otra) => otra.id !== idSala));
        return { status: 204 };
      }
      case 'POST /api/administracion/bibliotecas/:id/salas/:idSala/puestos': {
        const sala = this.#buscarSala(id, idSala);
        return sala === undefined ? crearError(NO_ENCONTRADO) : this.#crearPuestos(sala, route);
      }
      case 'PATCH /api/administracion/bibliotecas/:id/salas/:idSala/puestos/:idPuesto': {
        const sala = this.#buscarSala(id, idSala);
        if (!sala?.puestos.some((puesto) => puesto.id === idPuesto)) {
          return crearError(NO_ENCONTRADO);
        }
        const datos = DatosHabilitado.safeParse(route.request().postDataJSON());
        if (!datos.success) return crearErrorDatos(datos.error.issues);
        this.#cambiarPuestos(
          sala,
          sala.puestos.map((puesto) =>
            puesto.id === idPuesto ? { ...puesto, ...datos.data } : puesto,
          ),
        );
        return { status: 204 };
      }
      case 'DELETE /api/administracion/bibliotecas/:id/salas/:idSala/puestos/:idPuesto': {
        const sala = this.#buscarSala(id, idSala);
        if (!sala?.puestos.some((puesto) => puesto.id === idPuesto)) {
          return crearError(NO_ENCONTRADO);
        }
        this.#cambiarPuestos(
          sala,
          sala.puestos.filter((puesto) => puesto.id !== idPuesto),
        );
        return { status: 204 };
      }
      case 'GET /api/cuentas-demo':
        return this.cuentasDemo === null
          ? crearError(NO_ENCONTRADO)
          : { status: 200, json: CuentaDemo.array().parse(this.cuentasDemo) };
    }
  }
}

export const test = base.extend<{ api: ApiSimulada }>({
  // `auto`: ningún test llega a la API real, aunque no use `api`.
  api: [
    async ({ page }, usar) => {
      const api = new ApiSimulada();
      await page.route('**/api/**', (route) => api.responder(route));
      await usar(api);
      expect(api.noPrevistas).toEqual([]);
    },
    { auto: true },
  ],
});
