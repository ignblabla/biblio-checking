import { CampoError, type CodigoError, RespuestaError } from 'compartido/errores';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  CODIGO_ERROR_INTERNO,
  CODIGO_PETICION_NO_VALIDA,
  crearRespuestaError,
  MENSAJE_ERROR_INTERNO,
  MENSAJE_PETICION_NO_VALIDA,
} from '../plugins/errores.ts';

/** Ruta de Better Auth en la API (plan de F01, §5). */
export const RUTA_AUTH = '/api/auth';

/**
 * Lista cerrada de rutas de Better Auth que se exponen (plan de F01, §5, D-F01-10). La librería ofrece más (p. ej.
 * `/verify-password`, que esquivaría el límite de `/change-password`): usar otra exige añadirla antes al plan.
 */
export const RUTAS_EXPUESTAS = [
  { metodo: 'POST', ruta: '/sign-up/email' },
  { metodo: 'POST', ruta: '/sign-in/email' },
  { metodo: 'POST', ruta: '/sign-out' },
  { metodo: 'GET', ruta: '/get-session' },
  { metodo: 'POST', ruta: '/update-user' },
  { metodo: 'POST', ruta: '/change-password' },
] as const;

/** Mensajes de los errores de F01 (plan de F01, §5). */
export const MENSAJE_DATOS_NO_VALIDOS = 'Revisa los datos marcados';
export const MENSAJE_EMAIL_YA_REGISTRADO = 'Ya existe una cuenta con ese email';
export const MENSAJE_DEMASIADOS_INTENTOS = 'Demasiados intentos. Vuelve a intentarlo más tarde';
export const MENSAJE_CREDENCIALES_INCORRECTAS = 'Email o contraseña incorrectos';
export const MENSAJE_CLAVE_ACTUAL_INCORRECTA = 'La contraseña actual no es correcta';
export const MENSAJE_NO_AUTENTICADO = 'Inicia sesión para continuar';
export const MENSAJE_CUENTA_DEMO = 'Las cuentas de demo no se pueden modificar';

/** Código que lanza el *hook* de validación propio (D-F01-03), con su lista de `campos`. */
export const CODIGO_DATOS_NO_VALIDOS = 'DATOS_NO_VALIDOS';
/** Código que lanza el límite propio de inicio de sesión (D-F01-05). */
export const CODIGO_DEMASIADOS_INTENTOS = 'DEMASIADOS_INTENTOS';
/** Código que lanza el *hook* propio al modificar una cuenta de demo (D-F01-14). */
export const CODIGO_CUENTA_DEMO = 'CUENTA_DEMO';

const CODIGO_HTTP_DEMASIADAS_PETICIONES = 429;

/** Error ya traducido al formato uniforme, sin `idPeticion`. */
export type ErrorTraducido =
  | { estado: number; codigo: 'DATOS_NO_VALIDOS'; mensaje: string; campos: CampoError[] }
  | { estado: number; codigo: Exclude<CodigoError, 'DATOS_NO_VALIDOS'>; mensaje: string };

type Traduccion = {
  estado: number;
  codigo: Exclude<CodigoError, 'DATOS_NO_VALIDOS'>;
  mensaje: string;
};

/**
 * Códigos de Better Auth traducidos (Q-F01-04). `FAILED_TO_CREATE_USER` de `/sign-up/email` no aparece: el *hook*
 * `after` de `auth.ts` lo convierte antes en `USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL` o en un 500 (D-F01-10).
 * `INVALID_EMAIL_OR_PASSWORD` es el mismo para una cuenta inexistente y para una contraseña incorrecta
 * (CA-F01-02.2). `INVALID_EMAIL`, `PASSWORD_TOO_LONG`, `INVALID_ORIGIN`, `MISSING_OR_NULL_ORIGIN` y
 * `FIELD_NOT_ALLOWED` siguen la regla general. `DEMASIADOS_INTENTOS` es el código propio del límite de inicio de sesión
 * (D-F01-05). `INVALID_PASSWORD` es la contraseña actual incorrecta de `/change-password` (CA-F01-04.4).
 */
const TRADUCCIONES = new Map<string, Traduccion>([
  [
    CODIGO_DEMASIADOS_INTENTOS,
    { estado: 429, codigo: 'DEMASIADOS_INTENTOS', mensaje: MENSAJE_DEMASIADOS_INTENTOS },
  ],
  [
    'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL',
    { estado: 409, codigo: 'EMAIL_YA_REGISTRADO', mensaje: MENSAJE_EMAIL_YA_REGISTRADO },
  ],
  [
    'INVALID_EMAIL_OR_PASSWORD',
    { estado: 401, codigo: 'CREDENCIALES_INCORRECTAS', mensaje: MENSAJE_CREDENCIALES_INCORRECTAS },
  ],
  [
    'INVALID_PASSWORD',
    { estado: 400, codigo: 'CLAVE_ACTUAL_INCORRECTA', mensaje: MENSAJE_CLAVE_ACTUAL_INCORRECTA },
  ],
  [CODIGO_CUENTA_DEMO, { estado: 403, codigo: 'CUENTA_DEMO', mensaje: MENSAJE_CUENTA_DEMO }],
  ['UNAUTHORIZED', { estado: 401, codigo: 'NO_AUTENTICADO', mensaje: MENSAJE_NO_AUTENTICADO }],
]);

const CuerpoErrorAuth = z.object({
  code: z.string().optional(),
  campos: z.unknown().optional(),
});

const ListaCampos = z.array(CampoError).min(1);

/** Código original de Better Auth en el cuerpo de su respuesta, si lo hay. */
export function obtenerCodigoAuth(cuerpo: unknown): string | undefined {
  const resultado = CuerpoErrorAuth.safeParse(cuerpo);
  return resultado.success ? resultado.data.code : undefined;
}

/**
 * Traduce una respuesta de error de Better Auth al formato uniforme (D-F01-10, Q-F01-04):
 * - `DATOS_NO_VALIDOS` del *hook* propio, con `campos` válidos: sin cambios.
 * - Un código de la tabla: su código, su estado y su mensaje.
 * - `429` sin código (el limitador de Better Auth): `DEMASIADOS_INTENTOS`.
 * - Cualquier otro: `PETICION_NO_VALIDA` con el mismo estado si es 4xx; `500 ERROR_INTERNO` si no.
 */
export function traducirErrorAuth(estado: number, cuerpo: unknown): ErrorTraducido {
  const resultado = CuerpoErrorAuth.safeParse(cuerpo);
  const codigo = resultado.success ? resultado.data.code : undefined;

  if (resultado.success && codigo === CODIGO_DATOS_NO_VALIDOS && estado === 400) {
    const campos = ListaCampos.safeParse(resultado.data.campos);
    if (campos.success) {
      return {
        estado,
        codigo: CODIGO_DATOS_NO_VALIDOS,
        mensaje: MENSAJE_DATOS_NO_VALIDOS,
        campos: campos.data,
      };
    }
  }

  const traduccion = codigo === undefined ? undefined : TRADUCCIONES.get(codigo);
  if (traduccion !== undefined) {
    return { ...traduccion };
  }

  if (codigo === undefined && estado === CODIGO_HTTP_DEMASIADAS_PETICIONES) {
    return { estado, codigo: 'DEMASIADOS_INTENTOS', mensaje: MENSAJE_DEMASIADOS_INTENTOS };
  }

  if (estado >= 400 && estado < 500) {
    return { estado, codigo: CODIGO_PETICION_NO_VALIDA, mensaje: MENSAJE_PETICION_NO_VALIDA };
  }
  return { estado: 500, codigo: CODIGO_ERROR_INTERNO, mensaje: MENSAJE_ERROR_INTERNO };
}

/** Lo único que esta ruta necesita de la instancia de Better Auth. */
export type ManejadorAuth = { handler(peticion: Request): Promise<Response> };

/** Convierte la petición de Fastify en un `Request` estándar para Better Auth. */
function crearPeticionAuth(request: FastifyRequest, urlPublica: string): Request {
  const cabeceras = new Headers();
  for (const [nombre, valor] of Object.entries(request.headers)) {
    if (valor === undefined) continue;
    if (Array.isArray(valor)) {
      for (const parte of valor) cabeceras.append(nombre, parte);
    } else {
      cabeceras.set(nombre, valor);
    }
  }
  // El cuerpo se vuelve a serializar: la longitud original ya no vale.
  cabeceras.delete('content-length');

  const tieneCuerpo = request.method !== 'GET' && request.body !== undefined;
  return new Request(new URL(request.url, urlPublica), {
    method: request.method,
    headers: cabeceras,
    ...(tieneCuerpo ? { body: JSON.stringify(request.body) } : {}),
  });
}

/** Lee el cuerpo de error de Better Auth como JSON; si no lo es o está vacío, `undefined`. */
async function leerCuerpoError(respuesta: Response): Promise<unknown> {
  const texto = await respuesta.text();
  try {
    return JSON.parse(texto) as unknown;
  } catch {
    return undefined;
  }
}

/** Copia en la respuesta las cookies de las cabeceras de Better Auth (pueden ser varias). */
export function copiarCookies(cabeceras: Headers, reply: FastifyReply): void {
  const cookies = cabeceras.getSetCookie();
  if (cookies.length > 0) {
    reply.header('set-cookie', cookies);
  }
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

/**
 * Quita el token de sesión del cuerpo de una respuesta correcta (C-07, D-F01-10): `token` (registro, inicio de sesión y
 * cambio de contraseña) y `session.token` (`get-session`). El navegador solo lo recibe en la cookie `httpOnly`.
 */
export function quitarTokenSesion(cuerpo: unknown): unknown {
  if (!esObjeto(cuerpo)) return cuerpo;
  const copia = { ...cuerpo };
  delete copia.token;
  if (esObjeto(copia.session)) {
    const sesion = { ...copia.session };
    delete sesion.token;
    copia.session = sesion;
  }
  return copia;
}

/**
 * Lee como JSON el cuerpo de una respuesta correcta. Si no lo es, no se puede asegurar que no lleve el token: se
 * responde 500. El error no incluye el cuerpo, porque acabaría en el log.
 */
function leerCuerpoCorrecto(texto: string): unknown {
  try {
    return JSON.parse(texto) as unknown;
  } catch {
    throw new Error('better auth ha respondido con un cuerpo que no es json');
  }
}

async function responderAuth(
  request: FastifyRequest,
  reply: FastifyReply,
  auth: ManejadorAuth,
  urlPublica: string,
): Promise<FastifyReply> {
  let respuesta: Response;
  try {
    respuesta = await auth.handler(crearPeticionAuth(request, urlPublica));
  } catch (error) {
    // Lo que la librería no ha previsto, p. ej. un fallo de la BD (`onAPIError.throw`, D-F01-10).
    request.log.error({ err: error }, 'error no previsto de better auth');
    return reply
      .code(500)
      .send(crearRespuestaError(request, CODIGO_ERROR_INTERNO, MENSAJE_ERROR_INTERNO));
  }

  if (respuesta.status < 400) {
    const texto = await respuesta.text();
    // Antes de copiar cabeceras y cookies: si el cuerpo no es JSON, la respuesta es un 500 sin ellas.
    const cuerpo =
      texto === '' ? undefined : JSON.stringify(quitarTokenSesion(leerCuerpoCorrecto(texto)));
    respuesta.headers.forEach((valor, nombre) => {
      if (nombre !== 'set-cookie' && nombre !== 'content-length') {
        reply.header(nombre, valor);
      }
    });
    copiarCookies(respuesta.headers, reply);
    return reply.code(respuesta.status).send(cuerpo);
  }

  const cuerpoOriginal = await leerCuerpoError(respuesta);
  const traducido = traducirErrorAuth(respuesta.status, cuerpoOriginal);
  // El código original de la librería, solo en el log (D-F01-10).
  const datosLog = {
    codigoAuth: obtenerCodigoAuth(cuerpoOriginal),
    estadoAuth: respuesta.status,
    codigo: traducido.codigo,
  };
  if (traducido.codigo === CODIGO_ERROR_INTERNO) {
    request.log.error(datosLog, 'error de better auth');
  } else {
    request.log.warn(datosLog, 'peticion de autenticacion rechazada');
  }

  const { estado, ...error } = traducido;
  const cuerpo = RespuestaError.parse({ error: { ...error, idPeticion: request.id } });
  copiarCookies(respuesta.headers, reply);
  return reply.code(estado).send(cuerpo);
}

/**
 * Monta en `/api/auth/` solo las rutas de Better Auth de la lista cerrada, cada una con su método (plan de F01, §5,
 * D-F01-10); cualquier otra recibe el 404 uniforme de la API. Las respuestas correctas pasan sin el token de
 * sesión (C-07); las de error se traducen al formato uniforme. `urlPublica` es la URL base de Better Auth (D-F01-08).
 */
export function montarAuth(app: FastifyInstance, auth: ManejadorAuth, urlPublica: string): void {
  for (const { metodo, ruta } of RUTAS_EXPUESTAS) {
    app.route({
      method: metodo,
      url: `${RUTA_AUTH}${ruta}`,
      // Sin esto, Fastify añadiría `HEAD` a la ruta `GET`.
      exposeHeadRoute: false,
      handler: (request, reply) => responderAuth(request, reply, auth, urlPublica),
    });
  }
}
