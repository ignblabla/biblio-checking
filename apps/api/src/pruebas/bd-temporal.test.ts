import { sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { type ConexionBd, crearConexionBd } from '../bd/conexion.ts';
import { biblioteca } from '../bd/esquema.ts';
import { crearBdTemporal, exigirNombreTemporal, vaciarTablas } from './bd-temporal.ts';
import { DATOS_BIBLIOTECA, URL_BD_LOCAL } from './config-de-prueba.ts';

/**
 * Margen para crear, migrar y borrar una BD temporal, como en los demás archivos que lo hacen: con toda la suite en
 * marcha, a veces no bastan los 5 s por defecto de Vitest.
 */
const LIMITE_MS = 30_000;

/** Conexión a la BD local, solo para consultar el catálogo `pg_database`. */
let local: ConexionBd;

beforeAll(() => {
  local = crearConexionBd(URL_BD_LOCAL);
});

afterAll(async () => {
  await local.pool.end();
});

async function existeBd(nombre: string): Promise<boolean> {
  const { rows } = await local.bd.execute(sql`select 1 from pg_database where datname = ${nombre}`);
  return rows.length === 1;
}

/**
 * Conexión simulada que dice estar en la BD `nombre` y apunta lo que recibe. Simulada a propósito: con una conexión real
 * a `sitiolibre`, un fallo del helper vaciaría la BD de desarrollo.
 */
function crearConexionSimulada(nombre: string) {
  const sentencias: string[] = [];
  const dialecto = new PgDialect();
  const bd = {
    execute: (consulta: ReturnType<typeof sql>) => {
      sentencias.push(dialecto.sqlToQuery(consulta).sql);
      return Promise.resolve({ rows: [{ nombre }] });
    },
  } as unknown as Pick<ConexionBd['bd'], 'execute'>;
  return { bd, sentencias };
}

describe('D-F01-11 · BD temporal de los tests', () => {
  test.each([
    ['la de desarrollo', 'sitiolibre'],
    ['sin sufijo', 'sitiolibre_prueba_'],
    ['con letras no hexadecimales', 'sitiolibre_prueba_abG'],
    ['con un prefijo delante', 'x_sitiolibre_prueba_ab'],
    ['con texto detrás', 'sitiolibre_prueba_ab_1'],
    ['con un salto de línea final', 'sitiolibre_prueba_ab\n'],
    ['desconocido', undefined],
  ])('D-F01-11: rechaza un nombre de BD que no es temporal: %s', (_caso, nombre) => {
    expect(() => exigirNombreTemporal(nombre)).toThrow('no es una BD temporal');
  });

  test('D-F01-11: acepta el nombre de una BD temporal', () => {
    expect(exigirNombreTemporal('sitiolibre_prueba_0af9')).toBe('sitiolibre_prueba_0af9');
  });

  test('D-F01-11: no envía el truncate si la conexión está en otra BD (conexión simulada)', async () => {
    const { bd, sentencias } = crearConexionSimulada('sitiolibre');

    await expect(vaciarTablas(bd)).rejects.toThrow('no es una BD temporal');

    expect(sentencias).toEqual(['select current_database() as nombre']);
    // Control: en una BD temporal, la misma conexión simulada sí recibe el truncate.
    const temporal = crearConexionSimulada('sitiolibre_prueba_0af9');
    await vaciarTablas(temporal.bd);
    expect(temporal.sentencias).toHaveLength(2);
    expect(temporal.sentencias[1]).toMatch(/^truncate table /);
  });

  test(
    'D-F01-11: crea la BD con sus tablas, la vacía y la borra',
    { timeout: LIMITE_MS },
    async () => {
      const temporal = await crearBdTemporal();
      const nombre = new URL(temporal.urlBd).pathname.slice(1);
      try {
        expect(await existeBd(nombre)).toBe(true);
        await temporal.conexion.bd
          .insert(biblioteca)
          .values({ ...DATOS_BIBLIOTECA, nombre: 'Central' });
        await temporal.vaciar();
        expect(await temporal.conexion.bd.select().from(biblioteca)).toEqual([]);
      } finally {
        await temporal.eliminar();
      }
      expect(await existeBd(nombre)).toBe(false);
    },
  );
});
