/**
 * Errores en el log sin datos del usuario (D-F00-06). El mensaje de un error y sus demás campos pueden llevarlos: los
 * parámetros de una consulta, el `detail` de PostgreSQL o la URL recibida. Solo se escribe una lista cerrada.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { FastifyBaseLogger, FastifyServerOptions } from 'fastify';

/** Opciones del logger de Fastify (las de pino). */
type OpcionesLog = Exclude<FastifyServerOptions['logger'], boolean | undefined>;
type SerializadorErr = NonNullable<NonNullable<OpcionesLog['serializers']>['err']>;

/** Lo único que se escribe de un error. */
export type DescripcionError = {
  tipo: string;
  codigo?: string;
  /** Líneas `at …` de la pila, sin el mensaje. */
  pila?: string;
  causa?: DescripcionError;
};

/** Mensaje de un error registrado sin mensaje de log: sin él, pino copiaría el del error. */
export const MENSAJE_LOG_POR_DEFECTO = 'error sin mensaje de log';

/** Un tipo o un código con otra forma podría ser texto libre: no se escribe. */
const FORMATO_TIPO = /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/;
const FORMATO_CODIGO = /^[A-Za-z0-9_]{1,64}$/;
const LINEA_PILA = /^\s*at /;

/** ¿Tiene la forma de un código y no la de un texto libre? Solo así se puede escribir. */
export function esCodigo(valor: unknown): valor is string {
  return typeof valor === 'string' && FORMATO_CODIGO.test(valor);
}

/** Nombre de la clase del error; si es solo `Error`, su `name`, que algunas librerías usan para distinguirlo. */
function obtenerTipo(error: Error): string {
  const clase: unknown = error.constructor?.name;
  const nombre: unknown = clase === 'Error' ? error.name : clase;
  return typeof nombre === 'string' && FORMATO_TIPO.test(nombre) ? nombre : 'Error';
}

/**
 * Líneas `at …` que siguen al mensaje. Primero se corta por donde termina el mensaje y se descarta el resto de esa línea:
 * filtrar por `at` no basta, porque un mensaje de varias líneas puede imitar una línea de la pila. Si el mensaje no está
 * en la pila (ha cambiado después de crear el error), no se sabe dónde acaba: no se escribe nada.
 */
function obtenerPila(error: Error): string | undefined {
  const { stack, message } = error;
  if (typeof stack !== 'string' || typeof message !== 'string') return undefined;
  const inicio = stack.indexOf(message);
  if (inicio === -1) return undefined;
  const lineas = stack
    .slice(inicio + message.length)
    .split('\n')
    .slice(1)
    .filter((linea) => LINEA_PILA.test(linea));
  return lineas.length === 0 ? undefined : lineas.map((linea) => linea.trim()).join('\n');
}

function describir(valor: unknown, vistos: Set<unknown>): DescripcionError {
  // Se puede lanzar cualquier valor: de lo que no es un error, solo se dice qué es.
  if (!(valor instanceof Error)) return { tipo: typeof valor };
  vistos.add(valor);

  const codigo: unknown = 'code' in valor ? valor.code : undefined;
  const pila = obtenerPila(valor);
  const { cause } = valor;
  return {
    tipo: obtenerTipo(valor),
    ...(esCodigo(codigo) ? { codigo } : {}),
    ...(pila === undefined ? {} : { pila }),
    // `vistos` evita un bucle si un error es causa de sí mismo.
    ...(cause === undefined || vistos.has(cause) ? {} : { causa: describir(cause, vistos) }),
  };
}

/** Tipo, código y pila de un error y de toda su cadena de causas, sin ningún mensaje ni otro campo. */
export function describirError(error: unknown): DescripcionError {
  return describir(error, new Set());
}

/** El error y sus causas en una línea, sin la pila: `Tipo ← Tipo (código)`. Para la salida de los scripts. */
export function resumirCausas(error: unknown): string {
  const causas: string[] = [];
  for (let actual = describirError(error); ; actual = actual.causa) {
    causas.push(actual.codigo === undefined ? actual.tipo : `${actual.tipo} (${actual.codigo})`);
    if (actual.causa === undefined) break;
  }
  return causas.join(' ← ');
}

/** ¿Se registra un error sin mensaje de log? Es cuando pino copia en `msg` el del error, sin pasar por el serializador. */
function esErrorSinMensaje(objeto: unknown, mensaje: unknown): boolean {
  if (mensaje !== undefined) return false;
  if (objeto instanceof Error) return true;
  return typeof objeto === 'object' && objeto !== null && 'err' in objeto && !('msg' in objeto);
}

/**
 * Describe los errores que estén en cualquier otra clave de primer nivel: sin esto, `{ error }` escribiría sus campos
 * propios (`query`, `params`). `err` se salta: pino le aplica después su serializador.
 */
function describirErroresDelRegistro(registro: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(registro).map(([clave, valor]) => [
      clave,
      clave !== 'err' && valor instanceof Error ? describirError(valor) : valor,
    ]),
  );
}

/**
 * Opciones del log de la app para los errores (D-F00-06). Los logs hijos las heredan. Límite de pino: los datos fijos de
 * un hijo (`log.child({ … })`) no pasan por `formatters.log`; ahí un error solo puede ir en `err`.
 */
export const OPCIONES_LOG_ERRORES = {
  serializers: {
    // El tipo de Fastify exige devolver `message` y `stack`, que es lo que aquí no se debe escribir. Pino no los necesita.
    err: describirError as unknown as SerializadorErr,
  },
  formatters: { log: describirErroresDelRegistro },
  hooks: {
    logMethod(argumentos, metodo) {
      const [objeto, mensaje] = argumentos as unknown[];
      if (esErrorSinMensaje(objeto, mensaje)) {
        metodo.call(this, objeto, MENSAJE_LOG_POR_DEFECTO);
      } else {
        metodo.apply(this, argumentos);
      }
    },
  },
} satisfies OpcionesLog;

const logPeticion = new AsyncLocalStorage<FastifyBaseLogger>();

/** Ejecuta `accion`, y todo lo que empiece en ella, con el log de una petición como log en curso. */
export function ejecutarConLogPeticion(log: FastifyBaseLogger, accion: () => void): void {
  logPeticion.run(log, accion);
}

/**
 * Log de la petición en curso, que lleva su `idPeticion`, o `undefined` fuera de una petición. Lo usan las librerías que
 * no reciben la petición, como Better Auth (D-F01-10).
 */
export function obtenerLogPeticion(): FastifyBaseLogger | undefined {
  return logPeticion.getStore();
}
