import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as esquema from './esquema.ts';

/** Tiempo máximo para establecer una conexión con PostgreSQL (D-F00-05). */
export const TIEMPO_CONEXION_MS = 2000;

/** Conexión a PostgreSQL (D-F00-14): `bd` para consultar con Drizzle y `pool` para cerrarla. */
export type ConexionBd = {
  bd: NodePgDatabase<typeof esquema>;
  pool: Pool;
};

/**
 * Crea la conexión a PostgreSQL. No conecta hasta la primera consulta.
 * El límite de duración de cada consulta lo aplica quien la hace (p. ej. la consulta de salud, T-F00-07).
 * Solo `bd:migrar` cambia el tiempo de conexión (D-F00-23).
 */
export function crearConexionBd(
  urlBd: string,
  tiempoConexionMs: number = TIEMPO_CONEXION_MS,
): ConexionBd {
  const pool = new Pool({ connectionString: urlBd, connectionTimeoutMillis: tiempoConexionMs });
  return { bd: drizzle({ client: pool, schema: esquema }), pool };
}
