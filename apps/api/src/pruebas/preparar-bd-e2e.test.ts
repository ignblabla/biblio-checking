import { createServer, type AddressInfo } from 'node:net';
import type { sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, test } from 'vitest';
import { type ConexionBd, crearConexionBd } from '../bd/conexion.ts';
import { URL_BD_LOCAL } from './config-de-prueba.ts';
import {
  describirFallo,
  exigirBdE2e,
  exigirConexion,
  obtenerConfigE2e,
  recrearBd,
  URL_BD_ADMINISTRACION,
  URL_BD_E2E,
} from './preparar-bd-e2e.ts';

// Solo las comprobaciones previas y los mensajes: ningún test ejecuta el script, y las sentencias que borran y crean la BD
// van a una conexión simulada. El recorrido completo lo prueba cada `pnpm e2e`.

const CONTRASENA = 'Zq7-contrasena-unica-91x';

const VARIABLES = {
  DATABASE_URL: URL_BD_E2E,
  BETTER_AUTH_SECRET: 'secreto-de-prueba-para-los-tests-de-la-api',
};

/** Puerto de 127.0.0.1 en el que no escucha nadie. */
async function obtenerPuertoCerrado(): Promise<number> {
  const servidor = createServer();
  await new Promise<void>((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  const { port } = servidor.address() as AddressInfo;
  await new Promise<void>((resolver) => servidor.close(() => resolver()));
  return port;
}

/**
 * Conexión de administración simulada: apunta las sentencias en lugar de enviarlas. Las opciones son las de un pool real,
 * que no conecta hasta la primera consulta. Simulada a propósito: si fallara la protección, no se borraría nada.
 */
function crearAdministracionSimulada(urlBd: string) {
  const sentencias: string[] = [];
  const dialecto = new PgDialect();
  const bd = {
    execute: (consulta: ReturnType<typeof sql>) => {
      sentencias.push(dialecto.sqlToQuery(consulta).sql);
      return Promise.resolve({ rows: [] });
    },
  } as unknown as Pick<ConexionBd['bd'], 'execute'>;
  const { options } = crearConexionBd(urlBd).pool;
  return { administracion: { bd, pool: { options } }, sentencias };
}

describe('D-F01-16 · script bd:preparar-e2e', () => {
  test.each([
    ['en la dirección', 'postgres://x:x@bd.ejemplo.invalid/postgres'],
    ['en ?host=', `${URL_BD_ADMINISTRACION}?host=bd.ejemplo.invalid`],
  ])(
    'D-F01-16: no envía el drop si el servidor de administración no es local: %s (conexión simulada)',
    async (_caso, url) => {
      const { administracion, sentencias } = crearAdministracionSimulada(url);

      await expect(recrearBd(administracion)).rejects.toThrow('El servidor no es local');

      expect(sentencias).toEqual([]);
    },
  );

  test('D-F01-16: con la conexión de administración del script, solo borra y crea sitiolibre_e2e (conexión simulada)', async () => {
    const { administracion, sentencias } = crearAdministracionSimulada(URL_BD_ADMINISTRACION);

    await recrearBd(administracion);

    expect(sentencias).toEqual([
      'drop database if exists "sitiolibre_e2e" with (force)',
      'create database "sitiolibre_e2e"',
    ]);
  });

  test.each([
    ['localhost', 'postgres://x:x@localhost/sitiolibre_e2e'],
    ['127.0.0.1', 'postgres://x:x@127.0.0.1/sitiolibre_e2e'],
  ])('D-F01-16: acepta la BD de los E2E en %s', (_caso, url) => {
    expect(() => exigirBdE2e(url)).not.toThrow();
  });

  test.each([
    ['la de desarrollo', URL_BD_LOCAL],
    ['con texto detrás', 'postgres://x:x@localhost/sitiolibre_e2e_2'],
    ['con texto delante', 'postgres://x:x@localhost/x_sitiolibre_e2e'],
    ['con mayúsculas', 'postgres://x:x@localhost/Sitiolibre_e2e'],
    ['sin nombre', 'postgres://x:x@localhost'],
    ['en un parámetro', 'postgres://x:x@localhost/sitiolibre?database=sitiolibre_e2e'],
  ])('D-F01-16: rechaza otra BD: %s', (_caso, url) => {
    expect(() => exigirBdE2e(url)).toThrow('La base de datos no es sitiolibre_e2e');
  });

  test.each([
    ['en la dirección', 'postgres://x:x@bd.ejemplo.invalid/sitiolibre_e2e'],
    ['en ?host=', 'postgres://x:x@localhost/sitiolibre_e2e?host=bd.ejemplo.invalid'],
    ['que empieza por localhost', 'postgres://x:x@localhost.ejemplo.invalid/sitiolibre_e2e'],
  ])('D-F01-16: rechaza un servidor que no es local: %s', (_caso, url) => {
    expect(() => exigirBdE2e(url)).toThrow('El servidor no es local');
  });

  test('D-F01-16: exige que DATABASE_URL sea la misma BD que se prepara', () => {
    expect(obtenerConfigE2e(VARIABLES).urlBd).toBe(URL_BD_E2E);

    expect(() => obtenerConfigE2e({ ...VARIABLES, DATABASE_URL: URL_BD_LOCAL })).toThrow(
      'La base de datos no es sitiolibre_e2e',
    );
    // Mismo nombre y servidor local, pero otro PostgreSQL.
    const otroPuerto = URL_BD_E2E.replace(':5432', ':5433');
    expect(() => obtenerConfigE2e({ ...VARIABLES, DATABASE_URL: otroPuerto })).toThrow(
      'DATABASE_URL no es la de los E2E',
    );
    // Sin nombre de BD, pg usa el del usuario: iría a sitiolibre_e2e, pero no es la dirección exacta.
    const sinNombre = 'postgres://sitiolibre_e2e:x@localhost';
    expect(() => exigirBdE2e(sinNombre)).not.toThrow();
    expect(() => obtenerConfigE2e({ ...VARIABLES, DATABASE_URL: sinNombre })).toThrow(
      'DATABASE_URL no es la de los E2E',
    );
  });

  test('D-F01-16: con la BD parada indica cómo arrancarla, sin mostrar la URL', async () => {
    const puerto = await obtenerPuertoCerrado();
    const conexion = crearConexionBd(
      `postgres://sitiolibre:${CONTRASENA}@127.0.0.1:${puerto}/postgres`,
    );
    try {
      const error: unknown = await exigirConexion(conexion).catch((motivo: unknown) => motivo);
      expect(describirFallo(error)).toBe(
        'No se puede conectar con la base de datos (ECONNREFUSED). ' +
          'Arráncala con: docker compose up -d --wait',
      );
    } finally {
      await conexion.pool.end();
    }
  });

  test('D-F01-16: de un error no previsto solo muestra el tipo y el código de cada causa', () => {
    const causa = Object.assign(new Error(`detalle con ${CONTRASENA}`), { code: '42P01' });
    const error = new Error(`consulta con ${CONTRASENA}`, { cause: causa });

    const texto = describirFallo(error);

    expect(texto).toBe(
      'No se ha podido preparar la base de datos de los E2E: Error ← Error (42P01)',
    );
    expect(texto).not.toContain(CONTRASENA);
    // Control: la contraseña sí estaba en el error.
    expect(error.message).toContain(CONTRASENA);
  });
});
