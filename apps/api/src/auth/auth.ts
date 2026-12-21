import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api';
import type { CampoError } from 'compartido/errores';
import { DatosRegistro, LONGITUD_MINIMA_CLAVE } from 'compartido/cuentas';
import { eq } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { ZodError } from 'zod';
import type { ConexionBd } from '../bd/conexion.ts';
import * as esquema from '../bd/esquema.ts';
import type { Config } from '../config.ts';
import { opcionesIpCliente } from './ip-cliente.ts';
import { CODIGO_DATOS_NO_VALIDOS, MENSAJE_DATOS_NO_VALIDOS } from './montar-auth.ts';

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

/** Lo que Better Auth necesita del log de la app: sus niveles, sin `success` (D-F01-10). */
export type LogAuth = Pick<FastifyBaseLogger, 'debug' | 'info' | 'warn' | 'error'>;

/** Nombre y código de un error, sin su mensaje ni su detalle (pueden contener el email, D-F01-10). */
function resumirErrores(
  argumentos: readonly unknown[],
): Array<{ nombre: string; codigo?: string }> {
  return argumentos
    .filter((argumento): argumento is Error => argumento instanceof Error)
    .map((error) => {
      const codigo: unknown = 'code' in error ? error.code : undefined;
      return typeof codigo === 'string' ? { nombre: error.name, codigo } : { nombre: error.name };
    });
}

/** Convierte los errores de `DatosRegistro` en `campos`: el primer mensaje de cada campo (D-F01-10). */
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
 * Registro (D-F01-03): valida con `DatosRegistro` (nombre y longitud de la contraseña en puntos de código) y sustituye
 * el email y el nombre por sus valores recortados (Q-F01-02).
 */
function validarRegistro(cuerpo: Record<string, unknown>): CambioContexto {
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

/**
 * Inicio de sesión (D-F01-03, spec §6): sustituye el email por su valor recortado. Better Auth ya lo pasa a minúsculas;
 * un email mal formado sigue la regla general de D-F01-10.
 */
function recortarEmailInicioSesion(cuerpo: Record<string, unknown>): CambioContexto | undefined {
  if (typeof cuerpo.email !== 'string') return undefined;
  return { context: { body: { ...cuerpo, email: cuerpo.email.trim() } } };
}

/** *Hook* `before` propio: elige la comprobación según la ruta. */
const antesDeAuth = createAuthMiddleware(async (ctx) => {
  if (ctx.path === RUTA_REGISTRO) return validarRegistro(comoObjeto(ctx.body));
  if (ctx.path === RUTA_INICIO_SESION) return recortarEmailInicioSesion(comoObjeto(ctx.body));
  return undefined;
});

/**
 * Configuración de Better Auth (plan de F01, D-F01-01 a D-F01-08 y D-F01-10). `log` recibe los logs de la librería.
 */
export function crearAuth(config: Config, conexion: ConexionBd, log: LogAuth) {
  /**
   * *Hook* `after` del registro simultáneo (D-F01-10): el que pierde la carrera choca con la restricción única y
   * Better Auth responde `FAILED_TO_CREATE_USER`. Si la cuenta existe, se responde "email ya registrado"; si no, 500.
   */
  const resolverCarreraRegistro = createAuthMiddleware(async (ctx) => {
    if (ctx.path !== RUTA_REGISTRO) return;
    const devuelto: unknown = ctx.context.returned;
    if (!isAPIError(devuelto) || devuelto.body?.code !== 'FAILED_TO_CREATE_USER') return;

    const email = comoObjeto(ctx.body).email;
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
    throw new APIError('INTERNAL_SERVER_ERROR', {
      code: 'FAILED_TO_CREATE_USER',
      message: 'Failed to create user',
    });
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
    hooks: { before: antesDeAuth, after: resolverCarreraRegistro },
    // D-F01-10: los logs de la librería van al log de la app, sin el detalle de los errores.
    logger: {
      level: 'warn',
      log: (nivel, mensaje, ...argumentos: unknown[]) => {
        log[nivel]({ origen: 'better-auth', errores: resumirErrores(argumentos) }, mensaje);
      },
    },
    telemetry: { enabled: false },
  });
}
