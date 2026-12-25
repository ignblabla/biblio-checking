/**
 * Un fallo de la BD en cada ruta de autenticación (D-F01-10, RNF-F01-05): los datos del usuario están en el error
 * original, pero no llegan al log ni a la respuesta. Que tampoco llegan a la consola lo comprueba `preparar-tests.ts`
 * después de cada test. Los fallos se provocan cambiando las tablas, así que se usa una BD temporal.
 */
import { DrizzleQueryError } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import {
  buscarSetCookieSesion,
  CLAVE_ANA,
  crearRecursosDePrueba,
  enviarConSesion,
  iniciarSesionAna,
  obtenerAtributos,
  obtenerSesion,
  obtenerSetCookies,
  type Registro,
  RUTA_CIERRE_SESION,
} from '../pruebas/auth-de-prueba.ts';
import { type BdTemporal, crearBdTemporal } from '../pruebas/bd-temporal.ts';
import { crearConfigDePrueba, ORIGEN_WEB } from '../pruebas/config-de-prueba.ts';
import { RUTA_AUTH, RUTAS_EXPUESTAS } from './montar-auth.ts';

type Tabla = 'account' | 'rate_limit' | 'session' | 'user';

/** Un fallo de la BD: cómo se provoca, cómo se repara y el código de PostgreSQL que debe verse en el log. */
type Fallo = { nombre: string; codigo: string; romper: string; reparar: string };

/** La tabla no existe: falla cualquier consulta. */
function ocultar(tabla: Tabla): Fallo {
  return {
    nombre: `sin la tabla ${tabla}`,
    codigo: '42P01',
    romper: `alter table "${tabla}" rename to "${tabla}_oculta"`,
    reparar: `alter table "${tabla}_oculta" rename to "${tabla}"`,
  };
}

/** La tabla se puede leer, pero rechaza cualquier escritura. */
function rechazar(tabla: Tabla): Fallo {
  return {
    nombre: `la tabla ${tabla} rechaza los cambios`,
    codigo: '23514',
    romper: `alter table "${tabla}" add constraint fallo_de_prueba check (false) not valid`,
    reparar: `alter table "${tabla}" drop constraint fallo_de_prueba`,
  };
}

/** La tabla se puede leer y escribir, pero rechaza los borrados. */
function rechazarBorrado(tabla: Tabla): Fallo {
  return {
    nombre: `la tabla ${tabla} rechaza los borrados`,
    codigo: 'P0001',
    romper: `create function fallo_de_prueba() returns trigger language plpgsql
        as $$ begin raise exception 'borrado rechazado'; end $$;
      create trigger fallo_de_prueba before delete on "${tabla}"
        for each row execute function fallo_de_prueba()`,
    reparar: `drop trigger fallo_de_prueba on "${tabla}"; drop function fallo_de_prueba()`,
  };
}

const NOMBRE_NUEVO = 'Nombre-Nuevo-Zx93';
const CLAVE_NUEVA = 'otra clave de Ana para los tests';
const NAVEGADOR = 'navegador-de-prueba-Qw81';

/** Formatos de los datos que genera la librería y el test no conoce: se buscan en los parámetros de la consulta. */
const HASH_CLAVE = /^[0-9a-f]{32}:[0-9a-f]{128}$/;
const TOKEN_SESION = /^[A-Za-z0-9]{32}$/;

type DatosCuenta = { email: string; ip: string; token: string };

type Caso = {
  fallo: Fallo;
  /** Principio del email, si importa. */
  prefijoEmail?: string;
  cuerpo?: (email: string) => Record<string, unknown>;
  /** Datos que deben estar en el error original y no en el log: un texto o el formato de un parámetro. */
  datos: (cuenta: DatosCuenta) => Array<string | RegExp>;
};

const registro = (email: string) => ({ email, name: 'Ana', password: CLAVE_ANA });

/** Al menos un caso por ruta expuesta: una ruta nueva sin caso no compila. */
const CASOS: Record<(typeof RUTAS_EXPUESTAS)[number]['ruta'], [Caso, ...Caso[]]> = {
  '/sign-up/email': [
    { fallo: ocultar('user'), cuerpo: registro, datos: ({ email }) => [email] },
    { fallo: rechazar('user'), cuerpo: registro, datos: ({ email }) => [email] },
    { fallo: ocultar('account'), cuerpo: registro, datos: () => [HASH_CLAVE] },
    { fallo: ocultar('rate_limit'), cuerpo: registro, datos: ({ ip }) => [ip] },
    // Sin `onAPIError.throw`, Better Auth escribe en el log el mensaje entero si contiene "table".
    {
      fallo: ocultar('user'),
      prefijoEmail: 'table',
      cuerpo: registro,
      datos: ({ email }) => [email],
    },
  ],
  '/sign-in/email': [
    {
      fallo: ocultar('session'),
      cuerpo: (email) => ({ email, password: CLAVE_ANA }),
      datos: ({ ip }) => [TOKEN_SESION, ip, NAVEGADOR],
    },
  ],
  '/sign-out': [
    { fallo: ocultar('session'), cuerpo: () => ({}), datos: ({ token }) => [token] },
    { fallo: rechazarBorrado('session'), cuerpo: () => ({}), datos: ({ token }) => [token] },
  ],
  '/get-session': [{ fallo: ocultar('session'), datos: ({ token }) => [token] }],
  '/update-user': [
    {
      fallo: rechazar('user'),
      cuerpo: () => ({ name: NOMBRE_NUEVO }),
      datos: ({ email }) => [NOMBRE_NUEVO, email],
    },
  ],
  '/change-password': [
    {
      fallo: rechazar('account'),
      cuerpo: () => ({ currentPassword: CLAVE_ANA, newPassword: CLAVE_NUEVA }),
      datos: () => [HASH_CLAVE],
    },
  ],
};

type CasoConRuta = { metodo: 'GET' | 'POST'; url: string; caso: Caso };

/** Casos de las rutas de Better Auth y de una ruta propia con sesión. */
const CASOS_CON_RUTA: CasoConRuta[] = [
  ...RUTAS_EXPUESTAS.flatMap(({ metodo, ruta }) =>
    (CASOS[ruta] ?? []).map((caso) => ({ metodo, url: `${RUTA_AUTH}${ruta}`, caso })),
  ),
  {
    metodo: 'GET',
    url: '/api/administracion/bibliotecas',
    caso: { fallo: ocultar('session'), datos: ({ token }) => [token] },
  },
];

function crearTitulo({ url, caso: { fallo, prefijoEmail } }: CasoConRuta): string {
  const detalle = prefijoEmail === undefined ? '' : `, email que empieza por "${prefijoEmail}"`;
  return `${url}, ${fallo.nombre}${detalle}`;
}

/** Margen para crear y borrar la BD temporal. */
const LIMITE_MS = 30_000;

let temporal: BdTemporal;
const recursos = crearRecursosDePrueba();

beforeAll(async () => {
  temporal = await crearBdTemporal();
}, LIMITE_MS);

afterEach(() => recursos.limpiar(temporal.conexion));

afterAll(() => temporal.eliminar(), LIMITE_MS);

/**
 * Recoge los errores de Drizzle que se crean durante `accion`, también los que la librería captura: su constructor llama
 * a `Error.captureStackTrace`. Si dejara de hacerlo, la lista quedaría vacía y los tests fallarían.
 */
async function recogerErroresBd(accion: () => Promise<void>): Promise<DrizzleQueryError[]> {
  const errores: DrizzleQueryError[] = [];
  const original = Error.captureStackTrace;
  const espia = vi.spyOn(Error, 'captureStackTrace').mockImplementation((objeto, constructor) => {
    if (objeto instanceof DrizzleQueryError) errores.push(objeto);
    original.call(Error, objeto, constructor);
  });
  try {
    await accion();
  } finally {
    espia.mockRestore();
  }
  return errores;
}

/** Valores concretos de un dato en los errores originales; vacío si no está. */
function encontrarDato(errores: DrizzleQueryError[], dato: string | RegExp): string[] {
  if (typeof dato === 'string') {
    const texto = errores.map((e) => `${e.message}\n${JSON.stringify(e.cause)}`).join('\n');
    return texto.includes(dato) ? [dato] : [];
  }
  return errores
    .flatMap((error) => error.params as unknown[])
    .filter((valor): valor is string => typeof valor === 'string' && dato.test(valor));
}

/** Todos los `codigo` de los errores de un registro, también los de sus causas. */
function obtenerCodigos(valor: unknown): unknown[] {
  if (typeof valor !== 'object' || valor === null) return [];
  return Object.entries(valor).flatMap(([clave, contenido]) =>
    clave === 'codigo' ? [contenido] : obtenerCodigos(contenido),
  );
}

describe('fallos de la BD en las rutas con sesión o credenciales', () => {
  test('D-F01-10: cada ruta expuesta tiene al menos un caso', () => {
    expect(Object.keys(CASOS).sort()).toEqual(RUTAS_EXPUESTAS.map(({ ruta }) => ruta).sort());
  });

  test.each(CASOS_CON_RUTA.map((elemento) => [crearTitulo(elemento), elemento] as const))(
    'RNF-F01-05, D-F01-10: %s → sin datos en el log, con el código de PostgreSQL y el idPeticion',
    async (_titulo, { metodo, url, caso }) => {
      const { app, lineas, registros } = recursos.crearAppDePrueba(
        crearConfigDePrueba({ urlBd: temporal.urlBd }),
      );
      const ip = recursos.nuevaIp();
      const esRegistro = url === `${RUTA_AUTH}/sign-up/email`;
      const cuenta = esRegistro
        ? { email: recursos.nuevoEmail(caso.prefijoEmail), cookie: undefined, token: '' }
        : await iniciarSesionAna(app, temporal.conexion, recursos, ip);
      const { fallo } = caso;

      let respuesta: Awaited<ReturnType<typeof app.inject>> | undefined;
      const errores = await recogerErroresBd(async () => {
        await temporal.conexion.pool.query(fallo.romper);
        try {
          respuesta = await app.inject({
            method: metodo,
            url,
            headers: {
              origin: ORIGEN_WEB,
              'x-forwarded-for': ip,
              'user-agent': NAVEGADOR,
              ...(cuenta.cookie === undefined ? {} : { cookie: cuenta.cookie }),
            },
            ...(caso.cuerpo === undefined ? {} : { payload: caso.cuerpo(cuenta.email) }),
          });
        } finally {
          await temporal.conexion.pool.query(fallo.reparar);
        }
      });
      const idPeticion = respuesta?.headers['x-request-id'];
      const dePeticion = (): Registro[] => registros().filter((r) => r.idPeticion === idPeticion);
      // El último registro de la petición se escribe después de que `inject` devuelva la respuesta.
      await vi.waitFor(() =>
        expect(dePeticion().some((r) => r.msg === 'peticion atendida')).toBe(true),
      );

      for (const dato of caso.datos({ ...cuenta, ip })) {
        const valores = encontrarDato(errores, dato);
        expect(valores, `el error original contiene ${String(dato)}`).not.toHaveLength(0);
        for (const valor of valores) {
          expect(lineas.join('')).not.toContain(valor);
          expect(respuesta?.body).not.toContain(valor);
        }
      }

      // Para diagnosticar: un mismo registro lleva el idPeticion y el código de PostgreSQL.
      expect(dePeticion().flatMap(obtenerCodigos)).toContain(fallo.codigo);

      expect(respuesta?.statusCode).toBe(500);
      expect(respuesta?.json()).toEqual({
        error: { codigo: 'ERROR_INTERNO', mensaje: 'Error interno del servidor', idPeticion },
      });
    },
  );

  test('CA-F01-03.6: si la BD no borra la sesión, responde 500 sin tocar la cookie, la sesión sigue valiendo y el cierre se puede repetir', async () => {
    const { app } = recursos.crearAppDePrueba(crearConfigDePrueba({ urlBd: temporal.urlBd }));
    const ip = recursos.nuevaIp();
    const { cookie } = await iniciarSesionAna(app, temporal.conexion, recursos, ip);
    const cerrar = () => enviarConSesion(app, RUTA_CIERRE_SESION, cookie, {}, ip);

    const fallo = rechazarBorrado('session');
    await temporal.conexion.pool.query(fallo.romper);
    try {
      const fallido = await cerrar();
      expect(fallido.statusCode).toBe(500);
      expect(fallido.json()).toMatchObject({ error: { codigo: 'ERROR_INTERNO' } });
      expect(obtenerSetCookies(fallido)).toEqual([]);
      // Con la BD todavía rota: solo falla el borrado, no la lectura.
      expect(await obtenerSesion(app, cookie, ip)).toMatchObject({ user: { name: 'Ana' } });
    } finally {
      await temporal.conexion.pool.query(fallo.reparar);
    }

    const repetido = await cerrar();
    expect(repetido.statusCode).toBe(200);
    expect(obtenerAtributos(buscarSetCookieSesion(repetido) ?? '')).toContain('max-age=0');
    expect(await obtenerSesion(app, cookie, ip)).toBeNull();
  });

  test('D-F01-10: un error no previsto se registra una vez, con su tipo y el lugar del fallo', async () => {
    const { app, registros } = recursos.crearAppDePrueba(
      crearConfigDePrueba({ urlBd: temporal.urlBd }),
    );
    const fallo = ocultar('user');
    await temporal.conexion.pool.query(fallo.romper);
    try {
      await app.inject({
        method: 'POST',
        url: `${RUTA_AUTH}/sign-up/email`,
        headers: { origin: ORIGEN_WEB, 'x-forwarded-for': recursos.nuevaIp() },
        payload: registro(recursos.nuevoEmail()),
      });
    } finally {
      await temporal.conexion.pool.query(fallo.reparar);
    }

    const delError = registros().filter((r) => r.level === 50);
    expect(delError).toHaveLength(1);
    expect(delError[0]).toMatchObject({
      msg: 'error no previsto de better auth',
      err: {
        tipo: 'DrizzleQueryError',
        pila: expect.stringMatching(/^at /) as string,
        causa: { codigo: '42P01' },
      },
    });
  });
});
