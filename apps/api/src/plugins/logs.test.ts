import { fastify, type FastifyBaseLogger } from 'fastify';
import { describe, expect, test } from 'vitest';
import {
  describirError,
  ejecutarConLogPeticion,
  MENSAJE_LOG_POR_DEFECTO,
  obtenerLogPeticion,
  OPCIONES_LOG_ERRORES,
} from './logs.ts';

const EMAIL = 'ana@ejemplo.es';

/** Error con campos de más, como los de `pg` y Drizzle. */
function crearErrorConCampos(mensaje: string, campos: Record<string, unknown>): Error {
  return Object.assign(new Error(mensaje), campos);
}

/** Log con las opciones de la app, que se recoge en memoria. */
function crearLog() {
  const lineas: string[] = [];
  const app = fastify({
    logger: { ...OPCIONES_LOG_ERRORES, stream: { write: (linea: string) => lineas.push(linea) } },
  });
  const registros = () => lineas.map((linea) => JSON.parse(linea) as Record<string, unknown>);
  return { log: app.log, lineas, registros };
}

describe('describirError', () => {
  test('RNF-F00-06: de un error de la BD solo salen tipo, código, pila y causa, sin ningún dato', () => {
    const causa = crearErrorConCampos(`duplicate key ${EMAIL}`, {
      code: '23505',
      detail: `Key (email)=(${EMAIL}) already exists.`,
      where: `COPY user, line 1: "${EMAIL}"`,
    });
    const error = crearErrorConCampos(`Failed query: insert\nparams: ${EMAIL}`, {
      query: `insert into "user" values ('${EMAIL}')`,
      params: [EMAIL],
      cause: causa,
    });
    // El dato se puede encontrar: está en el mensaje, en la pila y en los campos del error.
    for (const texto of [error.message, error.stack, JSON.stringify(error), causa.stack]) {
      expect(texto).toContain(EMAIL);
    }
    expect(JSON.stringify(causa)).toContain(EMAIL);

    const descripcion = describirError(error);

    expect(descripcion).toEqual({
      tipo: 'Error',
      pila: expect.stringContaining('logs.test.ts') as string,
      causa: {
        tipo: 'Error',
        codigo: '23505',
        pila: expect.stringContaining('logs.test.ts') as string,
      },
    });
    expect(JSON.stringify(descripcion)).not.toContain(EMAIL);
  });

  test('RNF-F00-06: un mensaje de varias líneas que imita una línea de la pila no aparece', () => {
    const error = new Error(`fallo\n    at ${EMAIL} (falso.ts:1:1)\n    at otra (falsa.ts:2:2)`);
    expect(error.stack).toContain(`    at ${EMAIL} (falso.ts:1:1)`);

    const { pila } = describirError(error);

    expect(pila).toContain('logs.test.ts');
    expect(pila).not.toContain(EMAIL);
    expect(pila).not.toContain('falsa.ts');
    expect(pila?.split('\n').every((linea) => linea.startsWith('at '))).toBe(true);
  });

  test('RNF-F00-06: si el mensaje ha cambiado y ya no está en la pila, la pila no se escribe', () => {
    const error = new Error(`fallo\n    at ${EMAIL} (falso.ts:1:1)`);
    // V8 fija el texto de la pila la primera vez que se lee: después, cambiar el mensaje ya no la cambia.
    expect(error.stack).toContain(EMAIL);
    error.message = 'otro mensaje';
    expect(error.stack).toContain(EMAIL);

    expect(describirError(error)).toEqual({ tipo: 'Error' });
  });

  test('RNF-F00-06: recorre toda la cadena de causas', () => {
    const tercero = crearErrorConCampos('c', { code: '42P01' });
    const segundo = crearErrorConCampos('b', { code: 'ECONNREFUSED', cause: tercero });
    const primero = crearErrorConCampos('a', { code: 'FST_ERR_X', cause: segundo });

    expect(describirError(primero)).toMatchObject({
      codigo: 'FST_ERR_X',
      causa: { codigo: 'ECONNREFUSED', causa: { codigo: '42P01' } },
    });
  });

  test('RNF-F00-06: una cadena de causas que se repite termina', () => {
    const primero = new Error('a');
    const segundo = new Error('b', { cause: primero });
    primero.cause = segundo;

    const descripcion = describirError(primero);

    expect(descripcion.causa).toBeDefined();
    expect(descripcion.causa?.causa).toBeUndefined();
  });

  test('RNF-F00-06: escribe el nombre de la clase o, si es Error, su name', () => {
    class ErrorPropio extends Error {}
    const conNombre = new Error('x');
    conNombre.name = 'AbortError';

    expect(describirError(new ErrorPropio('x')).tipo).toBe('ErrorPropio');
    expect(describirError(new TypeError('x')).tipo).toBe('TypeError');
    expect(describirError(conNombre).tipo).toBe('AbortError');
  });

  test('RNF-F00-06: un código o un nombre con otra forma se omiten', () => {
    for (const code of [EMAIL, 'con espacio', '', 'a'.repeat(65), 42]) {
      expect(describirError(crearErrorConCampos('x', { code }))).not.toHaveProperty('codigo');
    }
    expect(describirError(crearErrorConCampos('x', { code: 'a'.repeat(64) })).codigo).toHaveLength(
      64,
    );
    expect(describirError(crearErrorConCampos('x', { name: EMAIL })).tipo).toBe('Error');
  });

  test('RNF-F00-06: de un valor que no es un error solo dice su tipo, también como causa', () => {
    expect(describirError(EMAIL)).toEqual({ tipo: 'string' });
    expect(describirError({ email: EMAIL })).toEqual({ tipo: 'object' });
    expect(describirError(new Error('x', { cause: EMAIL })).causa).toEqual({ tipo: 'string' });
  });
});

describe('opciones del log', () => {
  test.each([
    ['{ err }', (log: FastifyBaseLogger, error: Error) => log.warn({ err: error })],
    ['el error solo', (log: FastifyBaseLogger, error: Error) => log.error(error)],
  ])('RNF-F00-06: registrar %s sin mensaje no copia el del error', (_nombre, registrar) => {
    const { log, lineas, registros } = crearLog();
    const error = new Error(`no se encuentra ${EMAIL}`);

    registrar(log, error);

    expect(registros()).toHaveLength(1);
    expect(registros()[0]).toMatchObject({
      msg: MENSAJE_LOG_POR_DEFECTO,
      err: { tipo: 'Error', pila: expect.stringContaining('logs.test.ts') as string },
    });
    expect(lineas.join('')).not.toContain(EMAIL);
  });

  test('RNF-F00-06: con mensaje de log, se conserva, y los registros sin error no cambian', () => {
    const { log, registros } = crearLog();

    log.error({ err: new Error(EMAIL) }, 'fallo de prueba');
    log.info({ codigo: 200 }, 'peticion %s', 'atendida');
    log.info({ codigo: 200 });
    log.info('solo texto');

    expect(registros().map((r) => r.msg)).toEqual([
      'fallo de prueba',
      'peticion atendida',
      undefined,
      'solo texto',
    ]);
  });

  test.each([
    ['el log de la app', (log: FastifyBaseLogger) => log],
    ['un log hijo', (log: FastifyBaseLogger) => log.child({ idPeticion: 'id-de-prueba' })],
  ])(
    'RNF-F00-06: un error en cualquier clave de primer nivel sale sin sus datos (%s)',
    (_nombre, elegirLog) => {
      const { log, lineas, registros } = crearLog();
      const error = crearErrorConCampos(`Failed query: select\nparams: ${EMAIL}`, {
        code: '42P01',
        query: `select '${EMAIL}'`,
        params: [EMAIL],
      });
      // Sin tratarlo, `JSON.stringify` escribiría sus campos propios.
      expect(JSON.stringify({ error })).toContain(EMAIL);

      elegirLog(log).error({ error, err: error, codigo: 500 }, 'fallo de prueba');

      const descripcion = {
        tipo: 'Error',
        codigo: '42P01',
        pila: expect.stringContaining('logs.test.ts') as string,
      };
      expect(registros()[0]).toMatchObject({ codigo: 500, msg: 'fallo de prueba' });
      // `toEqual`: si `err` se tratara dos veces, saldría como `{ tipo: 'object' }`.
      expect(registros()[0]?.error).toEqual(descripcion);
      expect(registros()[0]?.err).toEqual(descripcion);
      expect(lineas.join('')).not.toContain(EMAIL);
      // El objeto que recibe el log no se modifica.
      expect(error).toHaveProperty('params', [EMAIL]);
    },
  );

  test('RNF-F00-06: un log hijo, como el de cada petición, aplica las mismas opciones', () => {
    const { log, lineas, registros } = crearLog();

    log.child({ idPeticion: 'id-de-prueba' }).warn({ err: new Error(EMAIL) });

    expect(registros()[0]).toMatchObject({
      idPeticion: 'id-de-prueba',
      msg: MENSAJE_LOG_POR_DEFECTO,
      err: { tipo: 'Error' },
    });
    expect(lineas.join('')).not.toContain(EMAIL);
  });
});

describe('log de la petición en curso', () => {
  test('D-F01-10: se obtiene también después de esperar, y no fuera de la petición', async () => {
    const { log } = crearLog();
    const obtenido = new Promise<FastifyBaseLogger | undefined>((resolver) => {
      ejecutarConLogPeticion(log, () => {
        setImmediate(() => resolver(obtenerLogPeticion()));
      });
    });

    expect(obtenerLogPeticion()).toBeUndefined();
    expect(await obtenido).toBe(log);
  });
});
