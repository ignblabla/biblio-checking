import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from 'better-auth/api';
import type { CampoError } from 'compartido/errores';
import {
  CambioClave,
  CambioNombre,
  DatosRegistro,
  LONGITUD_MINIMA_CLAVE,
} from 'compartido/cuentas';
import { eq } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { ZodError } from 'zod';
import type { ConexionBd } from '../bd/conexion.ts';
import * as esquema from '../bd/esquema.ts';
import type { Config } from '../config.ts';
import { describirError, type DescripcionError, obtenerLogPeticion } from '../plugins/logs.ts';
import { obtenerIpCliente, opcionesIpCliente } from './ip-cliente.ts';
import { crearLimiteInicioSesion } from './limite-inicio-sesion.ts';
import {
  CODIGO_CUENTA_DEMO,
  CODIGO_DATOS_NO_VALIDOS,
  CODIGO_DEMASIADOS_INTENTOS,
  MENSAJE_CUENTA_DEMO,
  MENSAJE_DATOS_NO_VALIDOS,
  MENSAJE_DEMASIADOS_INTENTOS,
} from './montar-auth.ts';

/** Una sesión sin usar caduca a los 7 días (RF-F01-03, D-F01-04). En segundos, como espera Better Auth. */
const DURACION_SESION_S = 7 * 24 * 60 * 60;
/** La sesión se prolonga como mucho una vez por hora (C-03 de la spec, D-F01-04). */
const INTERVALO_PROLONGACION_SESION_S = 60 * 60;

/**
 * Límite de longitud de la contraseña para Better Auth, que cuenta unidades UTF-16 (D-F01-03): 128 puntos de código
 * ocupan como mucho 256 unidades. La longitud real la decide `DatosRegistro` (puntos de código, D-F01-15).
 */
const LONGITUD_MAXIMA_CLAVE_UTF16 = 256;

/** Límite de registros por IP (CA-F01-01.8, D-F01-06): 10 por hora. */
const VENTANA_REGISTROS_S = 60 * 60;
const MAXIMO_REGISTROS = 10;

const RUTA_REGISTRO = '/sign-up/email';
const RUTA_INICIO_SESION = '/sign-in/email';
const RUTA_CIERRE_SESION = '/sign-out';
const RUTA_CAMBIO_NOMBRE = '/update-user';
const RUTA_CAMBIO_CLAVE = '/change-password';

/** Campos que admite cada ruta (D-F01-03). El `rol` del registro se acepta y se ignora (CA-F01-01.6, D-F01-02). */
const CAMPOS_REGISTRO = ['email', 'name', 'password', 'rol'];
const CAMPOS_INICIO_SESION = ['email', 'password'];
const CAMPOS_CAMBIO_NOMBRE = ['name'];

/** Lo que Better Auth necesita del log de la app: sus niveles, sin `success` (D-F01-10). */
export type LogAuth = Pick<FastifyBaseLogger, 'debug' | 'info' | 'warn' | 'error'>;

/** Errores que la librería pasa a su log, solo con la lista cerrada de D-F00-06. Lo demás que pase no se escribe. */
function describirErrores(argumentos: readonly unknown[]): DescripcionError[] {
  return argumentos.filter((argumento) => argumento instanceof Error).map(describirError);
}

/** Convierte los errores de un esquema compartido en `campos`: el primer mensaje de cada campo (D-F01-10). */
function crearErrorDatosNoValidos(error: ZodError): APIError {
  const campos: CampoError[] = [];
  for (const issue of error.issues) {
    const campo = issue.path[0];
    if (typeof campo === 'string' && !campos.some((existente) => existente.campo === campo)) {
      campos.push({ campo, mensaje: issue.message });
    }
  }
  return new APIError('BAD_REQUEST', {
    code: CODIGO_DATOS_NO_VALIDOS,
    message: MENSAJE_DATOS_NO_VALIDOS,
    campos,
  });
}

/** Cuerpo de la petición como objeto, o un objeto vacío si no lo es. */
function comoObjeto(cuerpo: unknown): Record<string, unknown> {
  return typeof cuerpo === 'object' && cuerpo !== null && !Array.isArray(cuerpo)
    ? (cuerpo as Record<string, unknown>)
    : {};
}

/** Email normalizado como lo guarda Better Auth tras el *hook* `before` (Q-F01-02): recortado y en minúsculas. */
function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Lo que devuelve un *hook* `before` propio: el cuerpo con el que sigue la petición. */
type CambioContexto = { context: { body: Record<string, unknown> } };

/**
 * Lista cerrada de campos (D-F01-03): con cualquier otro → `400 PETICION_NO_VALIDA`. Se rechazan en lugar de quitarlos:
 * Better Auth fusiona el cuerpo que devuelve el *hook* con el original y seguirían llegando.
 */
function rechazarCamposNoAdmitidos(
  cuerpo: Record<string, unknown>,
  admitidos: readonly string[],
): void {
  if (Object.keys(cuerpo).some((campo) => !admitidos.includes(campo))) {
    throw new APIError('BAD_REQUEST', {
      code: 'FIELD_NOT_ALLOWED',
      message: 'Field not allowed to be set',
    });
  }
}

/**
 * Registro (D-F01-03): valida con `DatosRegistro` (nombre y longitud de la contraseña en puntos de código) y sustituye
 * el email y el nombre por sus valores recortados (Q-F01-02). Solo admite `CAMPOS_REGISTRO`.
 */
function validarRegistro(cuerpo: Record<string, unknown>): CambioContexto {
  rechazarCamposNoAdmitidos(cuerpo, CAMPOS_REGISTRO);
  const resultado = DatosRegistro.safeParse({
    email: cuerpo.email,
    nombre: cuerpo.name,
    clave: cuerpo.password,
  });
  if (!resultado.success) {
    throw crearErrorDatosNoValidos(resultado.error);
  }
  return {
    context: { body: { ...cuerpo, email: resultado.data.email, name: resultado.data.nombre } },
  };
}

/** Cambio de nombre (D-F01-03): solo admite `name`, con las reglas del registro (CA-F01-04.2). */
function validarCambioNombre(cuerpo: Record<string, unknown>): CambioContexto {
  rechazarCamposNoAdmitidos(cuerpo, CAMPOS_CAMBIO_NOMBRE);
  const resultado = CambioNombre.safeParse({ nombre: cuerpo.name });
  if (!resultado.success) {
    throw crearErrorDatosNoValidos(resultado.error);
  }
  return { context: { body: { name: resultado.data.nombre } } };
}

/**
 * Cambio de contraseña (D-F01-03, D-F01-04): valida con `CambioClave` y cierra siempre las demás sesiones, envíe lo que
 * envíe el cliente en `revokeOtherSessions` (CA-F01-04.3).
 */
function validarCambioClave(cuerpo: Record<string, unknown>): CambioContexto {
  const resultado = CambioClave.safeParse({
    claveActual: cuerpo.currentPassword,
    claveNueva: cuerpo.newPassword,
  });
  if (!resultado.success) {
    throw crearErrorDatosNoValidos(resultado.error);
  }
  return { context: { body: { ...cuerpo, revokeOtherSessions: true } } };
}

/** Código de Better Auth de unas credenciales incorrectas: el único que cuenta como fallo (D-F01-05, C-06). */
const CODIGO_CREDENCIALES_INCORRECTAS = 'INVALID_EMAIL_OR_PASSWORD';

/** Opciones de `crearAuth` que solo usan los tests. */
export type OpcionesAuth = {
  /** Reloj del límite de inicio de sesión (D-F01-05). Por defecto, la hora actual. */
  ahora?: () => Date;
};

/**
 * Configuración de Better Auth (plan de F01, D-F01-01 a D-F01-08, D-F01-10 y D-F01-14). `log` recibe los logs de la
 * librería. `conexion.bd` puede ser una transacción: así la usa `bd:datos-iniciales` (D-F01-11).
 */
export function crearAuth(
  config: Config,
  conexion: Pick<ConexionBd, 'bd'>,
  log: LogAuth,
  opciones: OpcionesAuth = {},
) {
  const limite = crearLimiteInicioSesion({
    conexion,
    secreto: config.secretoAuth,
    log,
    ...(opciones.ahora === undefined ? {} : { ahora: opciones.ahora }),
  });

  /** IP del cliente de la petición, la misma que usa el limitador de Better Auth (D-F01-07). */
  function obtenerIp(cabeceras: Headers | undefined): string | null {
    return obtenerIpCliente(cabeceras ?? new Headers(), config);
  }

  /**
   * Inicio de sesión, *hook* `before` (D-F01-03, D-F01-05): anota el intento **antes** de que Better Auth compruebe la
   * contraseña y lo rechaza con `429` si la combinación de email e IP está bloqueada o ya tiene 5 intentos fallidos o
   * en curso (C-06). Después sustituye el email por su valor recortado (spec §6); Better Auth ya lo pasa a minúsculas.
   * Sin email de texto no hay nada que anotar: Better Auth responde con la regla general de D-F01-10. Los campos no
   * admitidos (p. ej. `rememberMe`) se rechazan antes de anotar: ni se comprueba la contraseña ni cuenta como intento.
   */
  async function comprobarInicioSesion(
    cuerpo: Record<string, unknown>,
    cabeceras: Headers | undefined,
  ): Promise<CambioContexto | undefined> {
    rechazarCamposNoAdmitidos(cuerpo, CAMPOS_INICIO_SESION);
    if (typeof cuerpo.email !== 'string') return undefined;
    const { esPermitido } = await limite.anotarIntento(cuerpo.email, obtenerIp(cabeceras));
    if (!esPermitido) {
      throw new APIError('TOO_MANY_REQUESTS', {
        code: CODIGO_DEMASIADOS_INTENTOS,
        message: MENSAJE_DEMASIADOS_INTENTOS,
      });
    }
    return { context: { body: { ...cuerpo, email: cuerpo.email.trim() } } };
  }

  /**
   * Inicio de sesión, *hook* `after` (D-F01-05): credenciales incorrectas → el intento queda como fallo (y puede
   * bloquear); inicio correcto → se borran los intentos; cualquier otro error (otro origen, datos no válidos) no ha
   * comprobado la contraseña → el intento deja de contar.
   */
  async function anotarResultadoInicioSesion(
    cuerpo: Record<string, unknown>,
    cabeceras: Headers | undefined,
    devuelto: unknown,
  ): Promise<void> {
    if (typeof cuerpo.email !== 'string') return;
    const ip = obtenerIp(cabeceras);
    if (!isAPIError(devuelto)) {
      await limite.eliminarIntentos(cuerpo.email, ip);
    } else if (devuelto.body?.code === CODIGO_CREDENCIALES_INCORRECTAS) {
      await limite.confirmarFallo(cuerpo.email, ip);
    } else {
      await limite.descontarIntento(cuerpo.email, ip);
    }
  }

  /** *Hook* `before` propio: elige la comprobación según la ruta. */
  const antesDeAuth = createAuthMiddleware(async (ctx) => {
    if (ctx.path === RUTA_REGISTRO) return validarRegistro(comoObjeto(ctx.body));
    if (ctx.path === RUTA_INICIO_SESION) {
      return comprobarInicioSesion(comoObjeto(ctx.body), ctx.headers);
    }
    if (ctx.path === RUTA_CIERRE_SESION) {
      // D-F01-10: la librería ignora un fallo al borrar la sesión y responde 200. Aquí el error sale antes de que borre la
      // cookie (CA-F01-03.6). Sin cookie o con una firma no válida no hay token, y sigue la librería.
      const { authCookies, internalAdapter, secret } = ctx.context;
      const token = await ctx.getSignedCookie(authCookies.sessionToken.name, secret);
      if (token) await internalAdapter.deleteSession(token);
      return undefined;
    }
    if (ctx.path === RUTA_CAMBIO_NOMBRE || ctx.path === RUTA_CAMBIO_CLAVE) {
      // Los *hooks* se ejecutan antes que la comprobación de sesión de la librería: sin esto, una petición sin sesión y
      // con datos no válidos recibiría 400 en vez de 401 (RNF-F01-04, D-F01-03).
      const sesion = await getSessionFromCtx(ctx);
      if (!sesion) {
        throw new APIError('UNAUTHORIZED', { code: 'UNAUTHORIZED', message: 'Unauthorized' });
      }
      // Antes que los campos y los datos: una cuenta de demo no se puede modificar, envíe lo que envíe (D-F01-14).
      if (sesion.user.esDemo === true) {
        throw new APIError('FORBIDDEN', { code: CODIGO_CUENTA_DEMO, message: MENSAJE_CUENTA_DEMO });
      }
      const cuerpo = comoObjeto(ctx.body);
      return ctx.path === RUTA_CAMBIO_NOMBRE
        ? validarCambioNombre(cuerpo)
        : validarCambioClave(cuerpo);
    }
    return undefined;
  });

  /**
   * Registro simultáneo, *hook* `after` (D-F01-10): el que pierde la carrera choca con la restricción única y
   * Better Auth responde `FAILED_TO_CREATE_USER`. Si la cuenta existe, se responde "email ya registrado"; si no, 500.
   */
  async function resolverCarreraRegistro(
    cuerpo: Record<string, unknown>,
    devuelto: unknown,
  ): Promise<void> {
    if (!isAPIError(devuelto) || devuelto.body?.code !== 'FAILED_TO_CREATE_USER') return;

    const email = cuerpo.email;
    const existentes =
      typeof email === 'string'
        ? await conexion.bd
            .select({ id: esquema.user.id })
            .from(esquema.user)
            .where(eq(esquema.user.email, normalizarEmail(email)))
            .limit(1)
        : [];
    if (existentes.length > 0) {
      throw new APIError('UNPROCESSABLE_ENTITY', {
        code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL',
        message: 'User already exists. Use another email.',
      });
    }
    // No es un `APIError`: la librería respondería con su cuerpo, pero con el 422 del endpoint. Así llega a
    // `montar-auth.ts`, que responde 500.
    throw new Error('better auth no ha podido crear el usuario');
  }

  /** *Hook* `after` propio: elige el tratamiento según la ruta. */
  const despuesDeAuth = createAuthMiddleware(async (ctx) => {
    const devuelto: unknown = ctx.context.returned;
    if (ctx.path === RUTA_REGISTRO) {
      await resolverCarreraRegistro(comoObjeto(ctx.body), devuelto);
    } else if (ctx.path === RUTA_INICIO_SESION) {
      await anotarResultadoInicioSesion(comoObjeto(ctx.body), ctx.headers, devuelto);
    }
  });

  return betterAuth({
    secret: config.secretoAuth,
    baseURL: config.urlPublica,
    // D-F01-08: solo el origen de la web puede enviar peticiones que cambian datos.
    trustedOrigins: [config.urlPublica],
    database: drizzleAdapter(conexion.bd, { provider: 'pg', schema: esquema }),
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      requireEmailVerification: false,
      minPasswordLength: LONGITUD_MINIMA_CLAVE,
      maxPasswordLength: LONGITUD_MAXIMA_CLAVE_UTF16,
    },
    user: {
      // D-F01-02: `input: false` impide que el usuario los envíe (p. ej., elegir el rol al registrarse).
      additionalFields: {
        rol: {
          type: ['estudiante', 'administrador'],
          required: true,
          defaultValue: 'estudiante',
          input: false,
        },
        esDemo: {
          type: 'boolean',
          required: true,
          defaultValue: false,
          input: false,
        },
      },
    },
    session: {
      expiresIn: DURACION_SESION_S,
      updateAge: INTERVALO_PROLONGACION_SESION_S,
      // Sin caché en la cookie: una sesión revocada deja de valer al momento (CA-F01-04.3).
      cookieCache: { enabled: false },
    },
    // D-F01-06 y Q-F01-03: activado en todos los entornos y guardado en la BD.
    rateLimit: {
      enabled: true,
      storage: 'database',
      customRules: {
        [RUTA_REGISTRO]: { window: VENTANA_REGISTROS_S, max: MAXIMO_REGISTROS },
        // La sustituye el límite propio por email e IP (D-F01-05).
        [RUTA_INICIO_SESION]: false,
      },
    },
    advanced: {
      ipAddress: opcionesIpCliente(config),
      // D-F01-04: `Secure` según NODE_ENV, no según el esquema de `baseURL` (lo que haría la librería por defecto).
      useSecureCookies: config.entorno === 'production',
      // D-F01-08: la librería desactiva por defecto la comprobación de origen y la CSRF con NODE_ENV=test o TEST=true.
      disableOriginCheck: false,
    },
    hooks: { before: antesDeAuth, after: despuesDeAuth },
    // D-F01-10: los errores no previstos llegan a `montar-auth.ts`. Sin esto, la librería los escribe en la consola, con
    // los parámetros de la consulta (email, hash, token).
    onAPIError: { throw: true },
    // D-F01-10: los logs de la librería van al de la petición en curso, sin el detalle de los errores.
    logger: {
      level: 'warn',
      log: (nivel, mensaje, ...argumentos: unknown[]) => {
        const destino = obtenerLogPeticion() ?? log;
        destino[nivel]({ origen: 'better-auth', errores: describirErrores(argumentos) }, mensaje);
      },
    },
    telemetry: { enabled: false },
  });
}
