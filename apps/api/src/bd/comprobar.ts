import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { AYUDA_ENV, ErrorConfig, obtenerConfig } from '../config.ts';
import { crearConexionBd } from './conexion.ts';

// Script `bd:comprobar` (D-F00-23): `pnpm dev` lo ejecuta antes de aplicar las migraciones, para no migrar una BD que no sea
// local y decir enseguida cómo arrancarla si está parada. Ningún mensaje muestra valores de variables.

/** Únicos servidores admitidos: `pnpm dev` nunca debe migrar la BD de la demo. */
const SERVIDORES_LOCALES = ['localhost', '127.0.0.1'];

// D-F00-13: igual que en servidor.ts, carga el .env de la raíz solo si existe y sin sobrescribir variables.
const RUTA_ENV = resolve(import.meta.dirname, '../../../../.env');
if (existsSync(RUTA_ENV)) {
  process.loadEnvFile(RUTA_ENV);
}

/** Código del error entre paréntesis (p. ej. ` (ECONNREFUSED)`), o texto vacío si no tiene. */
function describirCodigo(error: unknown): string {
  const tieneCodigo = error instanceof Error && 'code' in error && typeof error.code === 'string';
  return tieneCodigo ? ` (${error.code})` : '';
}

/** Devuelve el motivo por el que no se puede usar la BD, o `null` si todo está bien. */
async function comprobarBd(urlBd: string): Promise<string | null> {
  try {
    // El servidor que usará pg, no el que se lee en la URL: `?host=` lo sustituye. Crear Client no conecta.
    if (!SERVIDORES_LOCALES.includes(new Client({ connectionString: urlBd }).host)) {
      return (
        'DATABASE_URL no apunta a una base de datos local (localhost o 127.0.0.1). ' +
        'Usa en tu .env el valor de .env.example.'
      );
    }

    const { pool } = crearConexionBd(urlBd);
    try {
      const conexion = await pool.connect();
      conexion.release();
    } finally {
      await pool.end();
    }
    return null;
  } catch (error) {
    return (
      `No se puede conectar con la base de datos${describirCodigo(error)}. ` +
      'Arráncala con: docker compose up -d --wait'
    );
  }
}

/** Valida la configuración y comprueba la BD. Devuelve el motivo del fallo, o `null`. */
async function comprobar(): Promise<string | null> {
  try {
    return await comprobarBd(obtenerConfig(process.env).urlBd);
  } catch (error) {
    if (error instanceof ErrorConfig) {
      return `${error.message}. ${AYUDA_ENV}`;
    }
    throw error;
  }
}

const motivo = await comprobar();
if (motivo !== null) {
  process.stderr.write(`${motivo}\n`);
  process.exitCode = 1;
}
