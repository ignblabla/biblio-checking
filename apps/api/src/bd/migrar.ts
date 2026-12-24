import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { AYUDA_ENV, AYUDA_README, ErrorConfig, obtenerConfig } from '../config.ts';
import { resumirCausas } from '../plugins/logs.ts';
import { crearConexionBd } from './conexion.ts';

// Script `bd:migrar` (D-F00-23). Sustituye a `drizzle-kit migrate`, que falla sin decir el motivo. Usa el mismo migrador y
// la misma tabla de control (`drizzle.__drizzle_migrations`). Admite una BD que no sea local: se ejecuta en el build de Render.

const RUTA_MIGRACIONES = resolve(import.meta.dirname, '../../drizzle');

/** Más que en la API (2 s): en Render es la primera conexión con Neon, que puede estar suspendida. */
const TIEMPO_CONEXION_MIGRAR_MS = 30_000;

/** Texto para la salida de error, con lo que hay que hacer. Sin mensajes de PostgreSQL ni valores de variables (D-F00-06). */
export function describirFallo(error: unknown): string {
  if (error instanceof ErrorConfig) return `${error.message}. ${AYUDA_ENV}`;
  return `No se han podido aplicar las migraciones: ${resumirCausas(error)}. ${AYUDA_README}`;
}

/** Aplica las migraciones pendientes en una sola transacción: si una falla, no queda aplicada ninguna de ellas. */
async function migrar(): Promise<void> {
  const conexion = crearConexionBd(obtenerConfig(process.env).urlBd, TIEMPO_CONEXION_MIGRAR_MS);
  try {
    await migrate(conexion.bd, { migrationsFolder: RUTA_MIGRACIONES });
  } finally {
    await conexion.pool.end();
  }
}

if (import.meta.main) {
  // D-F00-13: carga el .env de la raíz solo si existe (en Render no hay) y sin sobrescribir variables.
  const rutaEnv = resolve(import.meta.dirname, '../../../../.env');
  if (existsSync(rutaEnv)) {
    process.loadEnvFile(rutaEnv);
  }
  try {
    await migrar();
    process.stdout.write('migraciones aplicadas\n');
  } catch (error) {
    process.stderr.write(`${describirFallo(error)}\n`);
    process.exitCode = 1;
  }
}
