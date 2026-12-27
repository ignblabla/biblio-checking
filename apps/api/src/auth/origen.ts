import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  CODIGO_PETICION_NO_VALIDA,
  crearRespuestaError,
  MENSAJE_PETICION_NO_VALIDA,
} from '../plugins/errores.ts';

/** Métodos que solo consultan: no exigen origen (D-F02-04). */
const METODOS_DE_CONSULTA = ['GET', 'HEAD'];

/**
 * Crea el `onRequest` que rechaza los cambios enviados desde otro sitio (D-F02-04): la cabecera `Origin` debe ser
 * exactamente `urlPublica`. Si falta o es otra, también `"null"` → `403 PETICION_NO_VALIDA`. En `onRequest` se ejecuta
 * antes de leer el cuerpo y de mirar la sesión (D-F02-19).
 */
export function crearComprobarOrigen(urlPublica: string) {
  return async function comprobarOrigen(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<FastifyReply | undefined> {
    if (METODOS_DE_CONSULTA.includes(request.method)) return undefined;
    if (request.headers.origin === urlPublica) return undefined;
    return reply
      .code(403)
      .send(crearRespuestaError(request, CODIGO_PETICION_NO_VALIDA, MENSAJE_PETICION_NO_VALIDA));
  };
}
