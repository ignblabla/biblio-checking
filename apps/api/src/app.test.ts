import { fastify, type FastifyInstance, type FastifyReply } from 'fastify';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { construirApp } from './app.ts';
import { crearConfigDePrueba } from './pruebas/config-de-prueba.ts';

const CONFIG = crearConfigDePrueba();

const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Registro = Record<string, unknown>;

let appActual: FastifyInstance | undefined;

afterEach(async () => {
  await appActual?.close();
  appActual = undefined;
});

/** Construye la app recogiendo su log en memoria. */
function crearAppDePrueba() {
  const lineas: string[] = [];
  const app = construirApp(CONFIG, {
    destinoLog: {
      write(linea) {
        lineas.push(linea);
      },
    },
  });
  appActual = app;
  const registros = (): Registro[] => lineas.map((linea) => JSON.parse(linea) as Registro);
  const atendidas = (): Registro[] => registros().filter((r) => r.msg === 'peticion atendida');
  /**
   * El registro `peticion atendida` se escribe al terminar la respuesta, después de que `inject` la
   * devuelva: lo escribe `requestCompleted` (peticiones enrutadas) o el evento `finish` en
   * `frameworkErrors` (peticiones rechazadas antes del enrutado). Se espera a que aparezca.
   */
  const esperarAtendidas = async (cantidad: number): Promise<Registro[]> => {
    await vi.waitFor(() => expect(atendidas()).toHaveLength(cantidad));
    return atendidas();
  };
  return { app, lineas, registros, esperarAtendidas };
}

/** Mensaje del error con el que Fastify rechaza una URL antes del enrutado, sin las opciones de la app. */
async function obtenerMensajeDeFastify(url: string): Promise<string | undefined> {
  let mensaje: string | undefined;
  const app = fastify({
    frameworkErrors: (error, _request, reply: FastifyReply) => {
      mensaje = error.message;
      void reply.code(400).send();
    },
  });
  app.get('/api/administracion/bibliotecas/:id', async () => ({}));
  await app.inject({ method: 'GET', url });
  await app.close();
  return mensaje;
}

describe('404 uniforme de /api', () => {
  test('CA-RNF-F00-04.2: GET /api/no-existe responde 404 con el formato uniforme', async () => {
    const { app } = crearAppDePrueba();
    const respuesta = await app.inject({ method: 'GET', url: '/api/no-existe' });

    expect(respuesta.statusCode).toBe(404);
    expect(respuesta.headers['content-type']).toContain('application/json');
    const idPeticion = respuesta.headers['x-request-id'];
    expect(idPeticion).toMatch(FORMATO_UUID);
    expect(respuesta.json()).toEqual({
      error: { codigo: 'NO_ENCONTRADO', mensaje: 'Recurso no encontrado', idPeticion },
    });
  });

  test('CA-RNF-F00-04.2: un POST a una ruta inexistente de /api también responde el 404 uniforme', async () => {
    const { app } = crearAppDePrueba();
    const respuesta = await app.inject({
      method: 'POST',
      url: '/api/no-existe/tampoco',
      payload: { campo: 'valor' },
    });

    expect(respuesta.statusCode).toBe(404);
    expect(respuesta.json()).toEqual({
      error: {
        codigo: 'NO_ENCONTRADO',
        mensaje: 'Recurso no encontrado',
        idPeticion: respuesta.headers['x-request-id'],
      },
    });
  });
});

describe('logs estructurados', () => {
  test('CA-RNF-F00-06.1: cada petición deja un registro con idPeticion, metodo, ruta, codigo y duracionMs', async () => {
    const { app, lineas, esperarAtendidas } = crearAppDePrueba();
    const respuesta = await app.inject({
      method: 'GET',
      url: '/api/no-existe?correo=ana@ejemplo.es',
    });

    const [registro] = await esperarAtendidas(1);
    expect(registro).toMatchObject({
      level: 30,
      idPeticion: respuesta.headers['x-request-id'],
      metodo: 'GET',
      ruta: '/api/no-existe',
      codigo: 404,
    });
    expect(typeof registro?.duracionMs).toBe('number');
    expect(registro?.duracionMs).toBeGreaterThanOrEqual(0);
    // La query string puede llevar datos personales: no aparece en ningún registro del log.
    expect(lineas.join('')).not.toContain('ana@ejemplo.es');
  });

  test('CA-RNF-F00-06.1: un único registro por petición', async () => {
    const { app, registros, esperarAtendidas } = crearAppDePrueba();
    const respuesta = await app.inject({ method: 'GET', url: '/api/no-existe' });

    await esperarAtendidas(1);
    const idPeticion = respuesta.headers['x-request-id'];
    expect(registros().filter((r) => r.idPeticion === idPeticion)).toHaveLength(1);
  });

  test('CA-RNF-F00-06.1: reutiliza un x-request-id válido de 1 y de 128 caracteres en la cabecera de respuesta, el registro y el idPeticion del cuerpo de error', async () => {
    const { app, esperarAtendidas } = crearAppDePrueba();
    const validos = ['a', `${'Ab9._-'.repeat(21)}xy`];
    expect(validos[1]).toHaveLength(128);

    for (const id of validos) {
      const respuesta = await app.inject({
        method: 'GET',
        url: '/api/no-existe',
        headers: { 'x-request-id': id },
      });
      expect(respuesta.headers['x-request-id']).toBe(id);
      expect(respuesta.json()).toMatchObject({ error: { idPeticion: id } });
    }
    const registros = await esperarAtendidas(2);
    expect(registros.map((r) => r.idPeticion)).toEqual(validos);
  });

  test('CA-RNF-F00-06.1: genera un UUID si x-request-id falta o no es válido', async () => {
    const { app, esperarAtendidas } = crearAppDePrueba();
    const noValidos = ['a'.repeat(129), 'con espacio', 'salto\nde-linea', 'llave{}', 'ñ', ''];

    for (const id of noValidos) {
      const respuesta = await app.inject({
        method: 'GET',
        url: '/api/no-existe',
        headers: { 'x-request-id': id },
      });
      expect(respuesta.headers['x-request-id']).toMatch(FORMATO_UUID);
    }
    const sinCabecera = await app.inject({ method: 'GET', url: '/api/no-existe' });
    expect(sinCabecera.headers['x-request-id']).toMatch(FORMATO_UUID);

    const registros = await esperarAtendidas(noValidos.length + 1);
    for (const registro of registros) {
      expect(registro.idPeticion).toMatch(FORMATO_UUID);
    }
  });

  test('RNF-F00-06: el log no contiene la IP ni los valores de authorization y cookie', async () => {
    const { app, lineas, esperarAtendidas } = crearAppDePrueba();
    // Ruta solo de test que registra las cabeceras: comprueba que se ocultan aunque un registro las incluya.
    app.get('/api/prueba-cabeceras', async (request) => {
      request.log.info({ headers: request.headers }, 'cabeceras de prueba');
      return { ok: true };
    });
    const autorizacion = 'Bearer token-secreto-Qw81';
    const cookie = 'sesion=cookie-secreta-Lp27';

    for (const url of ['/api/prueba-cabeceras', '/api/no-existe']) {
      await app.inject({
        method: 'GET',
        url,
        remoteAddress: '203.0.113.57',
        headers: { authorization: autorizacion, cookie },
      });
    }

    await esperarAtendidas(2);
    const log = lineas.join('');
    expect(log).toContain('cabeceras de prueba');
    for (const secreto of ['token-secreto-Qw81', 'cookie-secreta-Lp27', '203.0.113.57']) {
      expect(log).not.toContain(secreto);
    }
  });
});

describe('errores uniformes', () => {
  test('CA-RNF-F00-07.1: un error no controlado responde 500 uniforme, con mensaje genérico y sin traza', async () => {
    const { app, lineas, registros, esperarAtendidas } = crearAppDePrueba();
    const detalle = 'detalle-interno-Zx93 en servidor-bd-interno';
    // Ruta registrada solo en este test.
    app.get('/api/prueba-error', async () => {
      throw new Error(detalle);
    });

    const respuesta = await app.inject({ method: 'GET', url: '/api/prueba-error' });

    expect(respuesta.statusCode).toBe(500);
    const idPeticion = respuesta.headers['x-request-id'];
    expect(respuesta.json()).toEqual({
      error: { codigo: 'ERROR_INTERNO', mensaje: 'Error interno del servidor', idPeticion },
    });
    for (const fuga of ['detalle-interno-Zx93', 'servidor-bd-interno', 'stack', 'at ', '.ts']) {
      expect(respuesta.body).not.toContain(fuga);
    }

    // La traza sí queda en el log, asociada a la petición y sin el mensaje del error (D-F00-06).
    const [atendida] = await esperarAtendidas(1);
    expect(atendida).toMatchObject({ idPeticion, codigo: 500 });
    const registroError = registros().find((r) => r.msg === 'error no controlado');
    expect(registroError).toMatchObject({
      level: 50,
      idPeticion,
      err: { tipo: 'Error', pila: expect.stringContaining('app.test.ts') as string },
    });
    expect(lineas.join('')).not.toContain('detalle-interno-Zx93');
  });

  test('RNF-F00-06: una URL mal codificada con un email en la query no lo deja en ningún registro', async () => {
    const url = '/api/%zz?correo=ana@ejemplo.es';
    // El email se puede encontrar: está en el mensaje original del error.
    expect(await obtenerMensajeDeFastify(url)).toContain('ana@ejemplo.es');
    const { app, lineas, registros, esperarAtendidas } = crearAppDePrueba();
    const respuesta = await app.inject({ method: 'GET', url });
    expect(respuesta.statusCode).toBe(400);

    await esperarAtendidas(1);
    expect(lineas.join('')).not.toContain('ana@ejemplo.es');
    expect(registros().find((r) => r.msg === 'peticion no valida')).toMatchObject({
      idPeticion: respuesta.headers['x-request-id'],
      err: { codigo: 'FST_ERR_BAD_URL' },
    });
  });

  test('RNF-F00-06: un parámetro demasiado largo con un email no lo deja en el registro del error', async () => {
    // En la ruta: el mensaje de este error no incluye la query.
    const url = `/api/administracion/bibliotecas/ana@ejemplo.es${'a'.repeat(101)}`;
    expect(await obtenerMensajeDeFastify(url)).toContain('ana@ejemplo.es');
    const { app, registros, esperarAtendidas } = crearAppDePrueba();
    const respuesta = await app.inject({ method: 'GET', url });
    expect(respuesta.statusCode).toBe(414);

    await esperarAtendidas(1);
    // Solo se mira el registro del error. `peticion atendida` sí escribe la ruta recibida, sin la query (D-F00-06): no es
    // una fuga del error, porque las rutas de la API solo llevan identificadores, nunca datos personales.
    const registroError = registros().find((r) => r.msg === 'peticion no valida');
    expect(registroError).toBeDefined();
    expect(JSON.stringify(registroError)).not.toContain('ana@ejemplo.es');
    expect(registroError).toMatchObject({
      idPeticion: respuesta.headers['x-request-id'],
      err: { codigo: 'FST_ERR_MAX_PARAM_LENGTH' },
    });
  });

  // Aquí protege Fastify, no el serializador de la app: cambia el error de `JSON.parse`, que cita el texto recibido, por un
  // mensaje fijo. Sin nuestro serializador, los datos tampoco aparecerían y solo fallaría la comprobación del código.
  test.each([
    ['el email y la contraseña', '{"email":ana@ejemplo.es,"password":Zx81Kp}'],
    ['la contraseña cortada', '{"email":"ana@ejemplo.es","password":"Zx81Kp'],
  ])('RNF-F00-06: un JSON mal formado con %s no los deja en el log', async (_nombre, payload) => {
    const { app, lineas, registros, esperarAtendidas } = crearAppDePrueba();
    const respuesta = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-up/email',
      headers: { 'content-type': 'application/json' },
      payload,
    });
    expect(respuesta.statusCode).toBe(400);

    await esperarAtendidas(1);
    for (const dato of ['ana@ejemplo.es', 'Zx81Kp']) {
      expect(payload).toContain(dato);
      expect(lineas.join('')).not.toContain(dato);
    }
    expect(registros().find((r) => r.msg === 'peticion no valida')).toMatchObject({
      err: { tipo: 'FastifyError', codigo: 'FST_ERR_CTP_INVALID_JSON_BODY' },
    });
  });

  test('RNF-F00-07: una URL mal codificada (GET /api/%zz) responde 400 PETICION_NO_VALIDA con el formato uniforme', async () => {
    const { app } = crearAppDePrueba();
    const respuesta = await app.inject({ method: 'GET', url: '/api/%zz' });

    expect(respuesta.statusCode).toBe(400);
    expect(respuesta.json()).toEqual({
      error: {
        codigo: 'PETICION_NO_VALIDA',
        mensaje: 'Petición no válida',
        idPeticion: respuesta.headers['x-request-id'],
      },
    });
    expect(respuesta.headers['x-request-id']).toMatch(FORMATO_UUID);
  });

  test('CA-RNF-F00-06.1: una petición que Fastify rechaza antes del enrutado (GET /api/%zz) también deja su registro', async () => {
    const { app, esperarAtendidas } = crearAppDePrueba();
    const respuesta = await app.inject({
      method: 'GET',
      url: '/api/%zz',
      headers: { 'x-request-id': 'id-de-prueba-01' },
    });

    expect(respuesta.headers['x-request-id']).toBe('id-de-prueba-01');
    const [registro] = await esperarAtendidas(1);
    expect(registro).toMatchObject({
      idPeticion: 'id-de-prueba-01',
      metodo: 'GET',
      ruta: '/api/%zz',
      codigo: 400,
    });
    expect(typeof registro?.duracionMs).toBe('number');
  });
});
