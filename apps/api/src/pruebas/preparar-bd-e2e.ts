import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { resolve } from 'node:path';
import { Client, type ClientConfig } from 'pg';
import { type ConexionBd, crearConexionBd } from '../bd/conexion.ts';
import { cargarDatosIniciales, ErrorDatosIniciales } from '../bd/datos-iniciales.ts';
import { type Config, ErrorConfig, obtenerConfig } from '../config.ts';
import { describirError } from '../plugins/logs.ts';

// Script `bd:preparar-e2e` (plan de F01, D-F01-16): BORRA la BD de los E2E y la crea de nuevo, con las migraciones y los
// datos iniciales. Lo ejecuta Playwright antes de arrancar la API. A propósito, no lee el .env.

/** La única BD que borra este script. Fija aquí: no llega por parámetro ni por variable de entorno. */
const NOMBRE_BD_E2E = 'sitiolibre_e2e';

/** Usuario, servidor y puerto del PostgreSQL de Docker, una sola vez: las dos URL llevan siempre al mismo servidor. */
const SERVIDOR = 'postgres://sitiolibre:sitiolibre@localhost:5432';
export const URL_BD_E2E = `${SERVIDOR}/${NOMBRE_BD_E2E}`;
/** Una BD no se puede borrar desde ella misma: se hace desde la de administración, donde no se toca nada más. */
export const URL_BD_ADMINISTRACION = `${SERVIDOR}/postgres`;

const SERVIDORES_LOCALES = ['localhost', '127.0.0.1'];
const RUTA_MIGRACIONES = resolve(import.meta.dirname, '../../drizzle');

/** Motivo conocido para no seguir. Su mensaje se puede mostrar: nunca lleva valores de variables. */
export class ErrorBdE2e extends Error {
  override name = 'ErrorBdE2e';
}

/**
 * Lanza un error si con estas opciones pg se conectaría a un servidor que no es local. Mira lo que usará pg, no lo que se
 * lee en la URL: `?host=` sustituye al servidor (como en `bd:comprobar`). Crear Client no conecta.
 */
function exigirServidorLocal(opciones: ClientConfig): void {
  if (!SERVIDORES_LOCALES.includes(new Client(opciones).host)) {
    throw new ErrorBdE2e('El servidor no es local (localhost o 127.0.0.1): no se ha borrado nada.');
  }
}

/** Lanza un error si la URL no lleva a la BD de los E2E, con su nombre exacto, en un servidor local. */
export function exigirBdE2e(urlBd: string): void {
  const opciones = { connectionString: urlBd };
  exigirServidorLocal(opciones);
  if (new Client(opciones).database !== NOMBRE_BD_E2E) {
    throw new ErrorBdE2e(`La base de datos no es ${NOMBRE_BD_E2E}: no se ha borrado nada.`);
  }
}

/**
 * Configuración con la que se cargan los datos iniciales. `DATABASE_URL` no elige qué BD se borra, pero debe ser la de los
 * E2E: es la que usará la API, y si fuera otra, los tests probarían una BD distinta de la preparada.
 */
export function obtenerConfigE2e(variables: Readonly<Record<string, string | undefined>>): Config {
  const config = obtenerConfig(variables);
  exigirBdE2e(config.urlBd);
  if (config.urlBd !== URL_BD_E2E) {
    throw new ErrorBdE2e('DATABASE_URL no es la de los E2E: no se ha borrado nada.');
  }
  return config;
}

/** Abre una conexión y la devuelve al pool. Si no puede, el error dice cómo arrancar PostgreSQL. */
export async function exigirConexion({ pool }: Pick<ConexionBd, 'pool'>): Promise<void> {
  try {
    const conexion = await pool.connect();
    conexion.release();
  } catch (error) {
    const { codigo } = describirError(error);
    throw new ErrorBdE2e(
      `No se puede conectar con la base de datos${codigo === undefined ? '' : ` (${codigo})`}. ` +
        'Arráncala con: docker compose up -d --wait',
    );
  }
}

/** Lo que hace falta de la conexión de administración: ejecutar sentencias y saber a qué servidor van. */
type Administracion = {
  bd: Pick<ConexionBd['bd'], 'execute'>;
  pool: Pick<ConexionBd['pool'], 'options'>;
};

/**
 * Borra la BD de los E2E, si existe, y la crea vacía. Justo antes comprueba el servidor de **esta** conexión, que es la
 * que ejecuta el `drop`: no basta con comprobar la URL de la BD que se borra.
 */
export async function recrearBd({ bd, pool }: Administracion): Promise<void> {
  const nombre = sql.identifier(NOMBRE_BD_E2E);
  exigirServidorLocal(pool.options);
  // `force`: en Windows, Playwright para la API sin que cierre sus conexiones.
  await bd.execute(sql`drop database if exists ${nombre} with (force)`);
  await bd.execute(sql`create database ${nombre}`);
}

/** Conecta con la BD de administración y crea de nuevo la de los E2E. */
async function recrearBdE2e(): Promise<void> {
  const administracion = crearConexionBd(URL_BD_ADMINISTRACION);
  try {
    await exigirConexion(administracion);
    await recrearBd(administracion);
  } finally {
    await administracion.pool.end();
  }
}

/** Aplica las migraciones y carga los datos iniciales en la BD recién creada. */
async function llenarBd(config: Config): Promise<void> {
  const conexion = crearConexionBd(URL_BD_E2E);
  try {
    // Se pregunta a la propia conexión en qué BD está, antes de escribir en ella.
    const { rows } = await conexion.bd.execute<{ nombre: string }>(
      sql`select current_database() as nombre`,
    );
    if (rows[0]?.nombre !== NOMBRE_BD_E2E) {
      throw new ErrorBdE2e(`La conexión no está en ${NOMBRE_BD_E2E}: no se ha escrito nada.`);
    }
    await migrate(conexion.bd, { migrationsFolder: RUTA_MIGRACIONES });
    await cargarDatosIniciales(config, conexion);
  } finally {
    await conexion.pool.end();
  }
}

/** Texto para la salida de error. De un error no previsto, solo el tipo y el código de cada causa (D-F00-06). */
export function describirFallo(error: unknown): string {
  if (
    error instanceof ErrorBdE2e ||
    error instanceof ErrorConfig ||
    error instanceof ErrorDatosIniciales
  ) {
    return error.message;
  }
  const causas: string[] = [];
  for (let actual = describirError(error); ; actual = actual.causa) {
    causas.push(actual.codigo === undefined ? actual.tipo : `${actual.tipo} (${actual.codigo})`);
    if (actual.causa === undefined) break;
  }
  return `No se ha podido preparar la base de datos de los E2E: ${causas.join(' ← ')}`;
}

if (import.meta.main) {
  try {
    // Antes de borrar nada: configuración válida, con las claves de demo, y de los E2E.
    const config = obtenerConfigE2e(process.env);
    await recrearBdE2e();
    await llenarBd(config);
    process.stdout.write(`base de datos ${NOMBRE_BD_E2E} preparada\n`);
  } catch (error) {
    process.stderr.write(`${describirFallo(error)}\n`);
    process.exitCode = 1;
  }
}
