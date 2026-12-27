import type { CampoError, CodigoError, RespuestaError } from 'compartido/errores';
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodError } from 'zod';
import { ARCHIVO_INDICE, esRutaDeLaWeb } from './web.ts';

/** Códigos de error de la API (plan de F00, §4). */
export const CODIGO_NO_ENCONTRADO = 'NO_ENCONTRADO';
export const CODIGO_PETICION_NO_VALIDA = 'PETICION_NO_VALIDA';
export const CODIGO_ERROR_INTERNO = 'ERROR_INTERNO';

/** Mensajes genéricos: nunca incluyen el detalle del error, que va solo al log (RNF-F00-07). */
export const MENSAJE_NO_ENCONTRADO = 'Recurso no encontrado';
export const MENSAJE_PETICION_NO_VALIDA = 'Petición no válida';
export const MENSAJE_ERROR_INTERNO = 'Error interno del servidor';

/** Mensaje de `DATOS_NO_VALIDOS`: el motivo concreto va en cada campo (plan de F01, §5). */
export const MENSAJE_DATOS_NO_VALIDOS = 'Revisa los datos marcados';

/** Todos los códigos menos `DATOS_NO_VALIDOS`, que exige `campos` (D-F01-15). */
export type CodigoErrorSinCampos = Exclude<CodigoError, 'DATOS_NO_VALIDOS'>;

/** Cuerpo de un error con el formato uniforme (RNF-F00-07). */
export function crearRespuestaError(
  request: FastifyRequest,
  codigo: CodigoErrorSinCampos,
  mensaje: string,
): RespuestaError {
  return { error: { codigo, mensaje, idPeticion: request.id } };
}

/** Cuerpo de `DATOS_NO_VALIDOS`. `campos` no puede estar vacía (D-F01-15): lo comprueba quien llama. */
export function crearRespuestaDatosNoValidos(
  request: FastifyRequest,
  campos: CampoError[],
): RespuestaError {
  return {
    error: {
      codigo: 'DATOS_NO_VALIDOS',
      mensaje: MENSAJE_DATOS_NO_VALIDOS,
      idPeticion: request.id,
      campos,
    },
  };
}

/**
 * Convierte los errores de un esquema compartido en `campos`: el primer mensaje de cada campo (D-F01-10). Los que no
 * pertenecen a ningún campo no aparecen, así que la lista puede quedar vacía (D-F02-18).
 */
export function crearCampos(error: ZodError): CampoError[] {
  const campos: CampoError[] = [];
  for (const issue of error.issues) {
    const campo = issue.path[0];
    if (typeof campo === 'string' && !campos.some((existente) => existente.campo === campo)) {
      campos.push({ campo, mensaje: issue.message });
    }
  }
  return campos;
}

function esErrorDePeticion(error: FastifyError): boolean {
  return error.statusCode !== undefined && error.statusCode >= 400 && error.statusCode < 500;
}

/**
 * Responde un error con el formato uniforme (D-F00-16): los 4xx conservan su código HTTP y responden
 * `PETICION_NO_VALIDA`; el resto, `500 ERROR_INTERNO`. El detalle del error va solo al log.
 * La usan el manejador de errores y la opción `frameworkErrors` de Fastify (ver `app.ts`).
 */
export function responderError(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  if (esErrorDePeticion(error)) {
    request.log.warn({ err: error }, 'peticion no valida');
    return reply
      .code(error.statusCode ?? 400)
      .send(crearRespuestaError(request, CODIGO_PETICION_NO_VALIDA, MENSAJE_PETICION_NO_VALIDA));
  }
  // La traza solo va al log; al cliente, un mensaje genérico (CA-RNF-F00-07.1).
  request.log.error({ err: error }, 'error no controlado');
  return reply
    .code(500)
    .send(crearRespuestaError(request, CODIGO_ERROR_INTERNO, MENSAJE_ERROR_INTERNO));
}

/**
 * Registra el formato uniforme de errores (RNF-F00-07, D-F00-16) en la instancia raíz, para que
 * se aplique a todas las rutas. No es un plugin encapsulado a propósito: un plugin registrado con
 * `register` solo afectaría a sus propias rutas.
 * `tieneWeb` indica si la web está disponible (lo devuelve `registrarWeb`).
 */
export function registrarErrores(app: FastifyInstance, tieneWeb: boolean): void {
  app.setNotFoundHandler((request: FastifyRequest, reply: FastifyReply) => {
    // D-F00-21: la SPA resuelve sus rutas en el navegador; el resto, 404 uniforme.
    if (tieneWeb && esRutaDeLaWeb(request)) {
      return reply.sendFile(ARCHIVO_INDICE);
    }
    return reply
      .code(404)
      .send(crearRespuestaError(request, CODIGO_NO_ENCONTRADO, MENSAJE_NO_ENCONTRADO));
  });

  app.setErrorHandler(responderError);
}
