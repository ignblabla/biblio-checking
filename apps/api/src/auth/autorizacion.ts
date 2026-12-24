import { isAPIError } from 'better-auth/api';
import { Rol } from 'compartido/cuentas';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { crearRespuestaError } from '../plugins/errores.ts';
import type { crearAuth } from './auth.ts';
import { copiarCookies, MENSAJE_NO_AUTENTICADO } from './montar-auth.ts';

/** Mensaje de un rol sin permiso (plan de F01, §5). */
export const MENSAJE_PROHIBIDO = 'No tienes permiso para acceder';

/** Usuario de la sesión, tal como está en la BD en esta petición (D-F01-09). */
export type UsuarioSesion = { id: string; rol: Rol };

declare module 'fastify' {
  interface FastifyRequest {
    /** Lo rellena `requerirSesion`; `null` si no se ha ejecutado o no hay sesión. */
    usuario: UsuarioSesion | null;
  }
}

/** Lo único que la autorización necesita de la instancia de Better Auth. */
export type AuthSesion = { api: Pick<ReturnType<typeof crearAuth>['api'], 'getSession'> };

function responderNoAutenticado(request: FastifyRequest, reply: FastifyReply): FastifyReply {
  return reply
    .code(401)
    .send(crearRespuestaError(request, 'NO_AUTENTICADO', MENSAJE_NO_AUTENTICADO));
}

/** Sesión de la petición y cabeceras de Better Auth; `null` si la sesión se ha borrado mientras se prolongaba. */
async function consultarSesion(request: FastifyRequest, auth: AuthSesion) {
  const headers = new Headers();
  if (request.headers.cookie !== undefined) headers.set('cookie', request.headers.cookie);
  try {
    return await auth.api.getSession({ headers, returnHeaders: true });
  } catch (error) {
    if (isAPIError(error) && error.statusCode === 401) return null;
    // Sin `cause` a propósito: la original contiene los parámetros de la consulta, es decir, el token de sesión, y
    // acabaría en el log (RNF-F01-05). Better Auth ya ha anotado su nombre y su código (D-F01-10).
    // eslint-disable-next-line preserve-caught-error
    throw new Error('no se ha podido comprobar la sesion');
  }
}

/**
 * Crea el `preHandler` que exige una sesión válida (D-F01-09): sin ella, `401 NO_AUTENTICADO`. Lee la sesión y el
 * usuario de la BD en cada petición, así que un cambio de rol se aplica en la siguiente. Copia siempre las cookies de
 * Better Auth: si no, la sesión se prolongaría en la BD pero no en el navegador (CA-F01-03.4).
 */
export function crearRequerirSesion(auth: AuthSesion) {
  return async function requerirSesion(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<FastifyReply | undefined> {
    const resultado = await consultarSesion(request, auth);
    if (resultado === null) return responderNoAutenticado(request, reply);

    copiarCookies(resultado.headers, reply);
    const sesion = resultado.response;
    if (sesion === null) return responderNoAutenticado(request, reply);

    request.usuario = { id: sesion.user.id, rol: Rol.parse(sesion.user.rol) };
    return undefined;
  };
}

/**
 * Crea el `preHandler` que exige un rol (D-F01-09): con otro, `403 PROHIBIDO`. Va después de `requerirSesion`; si falta,
 * responde `401`: la ruta queda cerrada, no abierta.
 */
export function requerirRol(rol: Rol) {
  return async function comprobarRol(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<FastifyReply | undefined> {
    if (request.usuario === null) return responderNoAutenticado(request, reply);
    if (request.usuario.rol !== rol) {
      return reply.code(403).send(crearRespuestaError(request, 'PROHIBIDO', MENSAJE_PROHIBIDO));
    }
    return undefined;
  };
}

/** Usuario de una petición que ya ha pasado por `requerirSesion`. */
export function obtenerUsuario(request: FastifyRequest): UsuarioSesion {
  if (request.usuario === null) throw new Error('ruta sin requerirSesion');
  return request.usuario;
}
