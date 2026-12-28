import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import {
  fastify,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
  LogController,
} from 'fastify';
import { crearAuth } from './auth/auth.ts';
import { montarAuth } from './auth/montar-auth.ts';
import { crearConexionBd } from './bd/conexion.ts';
import type { Config } from './config.ts';
import { registrarAdministracion } from './modulos/administracion/ruta.ts';
import { registrarCuentasDemo } from './modulos/cuentas-demo/ruta.ts';
import { registrarRutaSalud } from './modulos/salud/ruta.ts';
import { registrarErrores, responderError } from './plugins/errores.ts';
import { ejecutarConLogPeticion, OPCIONES_LOG_ERRORES } from './plugins/logs.ts';
import { registrarWeb, RUTA_WEB } from './plugins/web.ts';

/** Cabecera con el identificador de petición, de entrada y de salida (D-F00-06). */
export const CABECERA_ID_PETICION = 'x-request-id';

/** Formato aceptado para reutilizar el identificador que envía quien hace la petición (D-F00-06). */
export const FORMATO_ID_PETICION = /^[A-Za-z0-9._-]{1,128}$/;

/** Cabeceras que nunca se escriben en el log aunque algún registro las incluya (D-F00-06). */
const RUTAS_OCULTAS_LOG = [
  'req.headers.authorization',
  'req.headers.cookie',
  'headers.authorization',
  'headers.cookie',
];

/** Destino de las líneas de log (JSON, una por línea). */
export type DestinoLog = { write(linea: string): void };

export type OpcionesApp = {
  /** Solo para tests: recoge el log en lugar de escribirlo en la salida estándar. */
  destinoLog?: DestinoLog;
  /** Solo para tests: carpeta de la web compilada. Por defecto, `apps/web/dist`. */
  rutaWeb?: string;
  /**
   * Solo para tests: reloj del límite de inicio de sesión (D-F01-05) y del restablecimiento de la demo (D-F02-08). Por
   * defecto, la hora actual.
   */
  ahora?: () => Date;
};

/** Reutiliza `x-request-id` si es válido; si falta o no lo es, genera un UUID (D-F00-06). */
function generarIdPeticion(peticion: IncomingMessage): string {
  const recibido = peticion.headers[CABECERA_ID_PETICION];
  if (typeof recibido === 'string' && FORMATO_ID_PETICION.test(recibido)) {
    return recibido;
  }
  return randomUUID();
}

/** Ruta de la petición sin la query string, que podría contener datos personales. */
function obtenerRutaSinQuery(url: string): string {
  const inicioQuery = url.indexOf('?');
  return inicioQuery === -1 ? url : url.slice(0, inicioQuery);
}

/** El registro único de cada petición (D-F00-06): sin IP ni cabeceras. */
function registrarPeticionAtendida(
  request: FastifyRequest,
  codigo: number,
  duracionMs: number,
): void {
  request.log.info(
    { metodo: request.method, ruta: obtenerRutaSinQuery(request.url), codigo, duracionMs },
    'peticion atendida',
  );
}

/**
 * Registro por petición en el camino normal (D-F00-06): Fastify llama a `requestCompleted` al terminar
 * la respuesta de toda petición enrutada (incluido el 404). Las que rechaza antes del enrutado no pasan
 * por aquí: las registra `frameworkErrors`. Con `disableRequestLogging` se desactivan los demás
 * registros por petición de Fastify (incluyen la IP).
 */
class RegistroPeticiones extends LogController {
  constructor() {
    super({ disableRequestLogging: true, requestIdLogLabel: 'idPeticion' });
  }

  override requestCompleted(
    _error: Error | null | undefined,
    request: FastifyRequest,
    reply: FastifyReply,
  ): void {
    registrarPeticionAtendida(request, reply.statusCode, reply.elapsedTime);
  }
}

/**
 * Construye la app Fastify sin abrir puertos (D-F00-04): los tests la usan con `app.inject()`
 * y `servidor.ts` la pone a escuchar. Lanza `ErrorWeb` si en producción falta la web compilada (D-F00-21).
 */
export function construirApp(config: Config, opciones: OpcionesApp = {}): FastifyInstance {
  const app = fastify({
    logger: {
      ...OPCIONES_LOG_ERRORES,
      level: config.nivelLog,
      redact: RUTAS_OCULTAS_LOG,
      ...(opciones.destinoLog ? { stream: opciones.destinoLog } : {}),
    },
    logController: new RegistroPeticiones(),
    requestIdHeader: false,
    genReqId: generarIdPeticion,
    // Errores que Fastify gestiona fuera de setErrorHandler, p. ej. una URL mal codificada (D-F00-16).
    // En este camino no se ejecutan los ganchos de la app ni `requestCompleted`: la cabecera y el
    // registro (D-F00-06, duración medida desde aquí) se ponen a mano.
    frameworkErrors: (error, request, reply) => {
      const inicio = performance.now();
      reply.raw.once('finish', () => {
        registrarPeticionAtendida(request, reply.statusCode, performance.now() - inicio);
      });
      reply.header(CABECERA_ID_PETICION, request.id);
      return responderError(error, request, reply);
    },
  });

  app.addHook('onRequest', async (request, reply) => {
    reply.header(CABECERA_ID_PETICION, request.id);
  });
  // El log de la petición, para Better Auth (D-F01-10). En `preHandler`, con el cuerpo ya leído: antes, los eventos de
  // esa lectura podrían perder el contexto.
  app.addHook('preHandler', (request, _reply, done) => {
    ejecutarConLogPeticion(request.log, done);
  });

  // Antes de crear la conexión a la BD: si lanza `ErrorWeb`, no queda nada abierto.
  const tieneWeb = registrarWeb(app, opciones.rutaWeb ?? RUTA_WEB, config.entorno);
  registrarErrores(app, tieneWeb);

  // D-F00-18: la conexión se crea aquí (no conecta hasta la primera consulta) y se cierra con la app.
  const conexion = crearConexionBd(config.urlBd);
  // Una conexión inactiva que cierra la BD (p. ej. al suspenderse Neon) emite `error` en el pool:
  // sin este manejador, tumbaría el proceso.
  conexion.pool.on('error', (error) => {
    app.log.warn({ err: error }, 'error en una conexion inactiva con la base de datos');
  });
  app.addHook('onClose', async () => {
    await conexion.pool.end();
  });

  registrarRutaSalud(app, conexion, config.version);

  // Better Auth en /api/auth/* (plan de F01, §5), con sus logs en el de la app (D-F01-10).
  const auth = crearAuth(
    config,
    conexion,
    app.log,
    opciones.ahora === undefined ? {} : { ahora: opciones.ahora },
  );
  montarAuth(app, auth, config.urlPublica);
  registrarAdministracion(
    app,
    conexion,
    auth,
    config.esModoDemo,
    config.urlPublica,
    opciones.ahora,
  );
  registrarCuentasDemo(app, config);

  return app;
}
