import type { RespuestaSalud } from 'compartido/salud';
import type { FastifyBaseLogger } from 'fastify';
import type { QueryConfig } from 'pg';
import type { ConexionBd } from '../../bd/conexion.ts';

/** Límite de toda la consulta de salud: obtener la conexión y consultar (D-F00-05, D-F00-18). */
export const LIMITE_CONSULTA_SALUD_MS = 2000;

/**
 * `pg` acepta `query_timeout` en cada consulta (lo lee en `Client.query`), pero `@types/pg` solo lo
 * declara en la configuración de la conexión. Este tipo lo hace explícito para esta consulta.
 */
type ConsultaConLimite = QueryConfig & { query_timeout: number };

const CONSULTA_SALUD: ConsultaConLimite = {
  text: 'select 1',
  query_timeout: LIMITE_CONSULTA_SALUD_MS,
};

/** Error con el que el temporizador gana la carrera. Su texto solo llega al log. */
class ErrorTiempoAgotado extends Error {
  override name = 'ErrorTiempoAgotado';
}

/**
 * Comprueba la salud del sistema (RF-F00-01): si la base de datos responde a `select 1` en
 * `LIMITE_CONSULTA_SALUD_MS`, `ok`; si no responde a tiempo o falla, `degradado`.
 *
 * D-F00-18: usa el `pool` de `pg` directamente, sin Drizzle, porque Drizzle no permite fijar un límite a
 * una sola consulta (excepción a ADR-0002, limitada a esta consulta). Lo que pierde la carrera contra el
 * temporizador no ocupa el pool indefinidamente: si aún estaba conectando, lo corta el tiempo de conexión
 * del pool (D-F00-05); si la consulta ya se había enviado, `query_timeout` la rechaza y el pool retira y
 * destruye esa conexión.
 *
 * El detalle del fallo va solo al log; la respuesta nunca lo incluye (CA-F00-01.3).
 */
export async function comprobarSalud(
  conexion: ConexionBd,
  version: string,
  log: FastifyBaseLogger,
): Promise<RespuestaSalud> {
  let temporizador: NodeJS.Timeout | undefined;
  const tiempoAgotado = new Promise<never>((_resolver, rechazar) => {
    temporizador = setTimeout(() => {
      rechazar(new ErrorTiempoAgotado('la base de datos no ha respondido a tiempo'));
    }, LIMITE_CONSULTA_SALUD_MS);
  });
  const consulta = conexion.pool.query(CONSULTA_SALUD);

  try {
    // `race` escucha a las dos promesas: si la consulta pierde y falla más tarde, su rechazo queda gestionado.
    await Promise.race([consulta, tiempoAgotado]);
    return { estado: 'ok', bd: 'ok', version };
  } catch (error) {
    log.warn({ err: error }, 'base de datos no disponible en la consulta de salud');
    return { estado: 'degradado', bd: 'error', version };
  } finally {
    clearTimeout(temporizador);
  }
}
