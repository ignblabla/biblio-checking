/**
 * BD temporal para los tests que necesitan las tablas vacías o los datos iniciales (plan de F01, §8, D-F01-11): la BD
 * local de desarrollo no se toca. Solo la importan archivos `*.test.ts`: nunca el código de la aplicación.
 */
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { type SQL, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { type ConexionBd, crearConexionBd } from '../bd/conexion.ts';
import { URL_BD_LOCAL } from './config-de-prueba.ts';

const RUTA_MIGRACIONES = resolve(import.meta.dirname, '../../drizzle');

/** Nombre completo de una BD temporal. Ninguna otra BD se vacía ni se borra. */
const FORMATO_NOMBRE = /^sitiolibre_prueba_[0-9a-f]+$/;

/** Lo único que hace falta para vaciar: una conexión o una transacción. */
type Ejecutor = Pick<ConexionBd['bd'], 'execute'>;

export type BdTemporal = Awaited<ReturnType<typeof crearBdTemporal>>;

/** Devuelve el nombre si es el de una BD temporal; si no, lanza un error. */
export function exigirNombreTemporal(nombre: string | undefined): string {
  if (nombre === undefined || !FORMATO_NOMBRE.test(nombre)) {
    throw new Error('la base de datos no es una BD temporal de pruebas: no se toca');
  }
  return nombre;
}

/** Pregunta a la propia conexión en qué BD está. No se fía de la URL ni de una variable. */
async function obtenerNombreTemporal(bd: Ejecutor): Promise<string> {
  const { rows } = await bd.execute<{ nombre: string }>(sql`select current_database() as nombre`);
  return exigirNombreTemporal(rows[0]?.nombre);
}

/**
 * Vacía todas las tablas, solo si la conexión está en una BD temporal. Menos `restablecimiento_demo`: su única fila la
 * crea la migración, y nadie la volvería a crear.
 */
export async function vaciarTablas(bd: Ejecutor): Promise<void> {
  await obtenerNombreTemporal(bd);
  await bd.execute(sql`truncate table puesto, sala, horario_dia, asignacion, biblioteca,
    intento_inicio_sesion, account, session, verification, rate_limit, "user"`);
}

/** `create` y `drop database` no se pueden ejecutar desde la propia BD temporal. No toca ninguna tabla. */
async function ejecutarEnBdLocal(sentencia: SQL): Promise<void> {
  const { bd, pool } = crearConexionBd(URL_BD_LOCAL);
  try {
    await bd.execute(sentencia);
  } finally {
    await pool.end();
  }
}

/**
 * Crea una BD vacía con las migraciones aplicadas, o sin ninguna tabla con `esMigrada: false`. Quien la crea llama a
 * `eliminar` en su `afterAll`, con todas las demás conexiones ya cerradas: se borra sin `force`, para que una conexión
 * olvidada haga fallar el test.
 */
export async function crearBdTemporal({ esMigrada = true }: { esMigrada?: boolean } = {}) {
  const nombre = exigirNombreTemporal(`sitiolibre_prueba_${randomBytes(8).toString('hex')}`);
  await ejecutarEnBdLocal(sql`create database ${sql.identifier(nombre)}`);
  const url = new URL(URL_BD_LOCAL);
  url.pathname = `/${nombre}`;
  const conexion = crearConexionBd(url.href);

  /** Borra solo la BD que ha creado esta llamada. */
  async function eliminar(): Promise<void> {
    let actual: string;
    try {
      actual = await obtenerNombreTemporal(conexion.bd);
    } finally {
      await conexion.pool.end();
    }
    if (actual !== nombre) throw new Error('la conexión no está en la BD temporal que se creó');
    await ejecutarEnBdLocal(sql`drop database ${sql.identifier(exigirNombreTemporal(actual))}`);
  }

  try {
    if (esMigrada) await migrate(conexion.bd, { migrationsFolder: RUTA_MIGRACIONES });
  } catch (error) {
    await eliminar();
    throw error;
  }
  return {
    conexion,
    urlBd: url.href,
    // En una transacción: la pregunta y el `truncate` van por la misma conexión.
    vaciar: () => conexion.bd.transaction((tx) => vaciarTablas(tx)),
    eliminar,
  };
}
