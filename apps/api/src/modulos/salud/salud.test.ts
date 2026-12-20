import { createServer, connect, type AddressInfo, type Server, type Socket } from 'node:net';
import { RespuestaSalud } from 'compartido/salud';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { construirApp } from '../../app.ts';
import { crearConexionBd, type ConexionBd } from '../../bd/conexion.ts';
import type { Config } from '../../config.ts';
import { comprobarSalud } from './servicio.ts';

/**
 * PostgreSQL de Docker (docker-compose.yml). URL fija a propósito: nunca `DATABASE_URL`, para que los
 * tests no apunten a Neon por error (D-F00-18).
 */
const URL_BD_LOCAL = 'postgres://sitiolibre:sitiolibre@localhost:5432/sitiolibre';
const PUERTO_BD_LOCAL = 5432;

/** CA-F00-01.2: la respuesta llega en 5 segundos o menos. */
const LIMITE_RESPUESTA_MS = 5000;
/** Margen para los tests en los que la BD no responde (el límite por defecto de Vitest es de 5 s). */
const LIMITE_TEST_MS = 15_000;

type Registro = Record<string, unknown>;

/** Recursos que se liberan al terminar cada test. */
const pendientesDeCerrar: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (pendientesDeCerrar.length > 0) {
    await pendientesDeCerrar.pop()?.();
  }
});

function crearConfig(urlBd: string, version = 'local'): Config {
  return {
    urlBd,
    puerto: 3000,
    entorno: 'test',
    nivelLog: 'info',
    version,
    secretoAuth: 'secreto-de-prueba-para-los-tests-de-la-api',
    urlPublica: 'http://localhost:5173',
    cabeceraIpCliente: 'x-forwarded-for',
    esModoDemo: false,
  };
}

/** Construye la app recogiendo su log en memoria. */
function crearAppDePrueba(config: Config) {
  const lineas: string[] = [];
  const app: FastifyInstance = construirApp(config, {
    destinoLog: {
      write(linea) {
        lineas.push(linea);
      },
    },
  });
  pendientesDeCerrar.push(() => app.close());
  const registros = (): Registro[] => lineas.map((linea) => JSON.parse(linea) as Registro);
  return { app, lineas, registros };
}

/** Escucha en un puerto libre de 127.0.0.1 y devuelve el puerto. */
async function escuchar(servidor: Server): Promise<number> {
  await new Promise<void>((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  return (servidor.address() as AddressInfo).port;
}

/** Servidor que registra cuántas conexiones recibe y cuántas se han cerrado. */
function crearRegistroSockets(servidor: Server) {
  const sockets = new Set<Socket>();
  const estado = { aceptados: 0, cerrados: 0 };
  servidor.on('connection', (socket) => {
    sockets.add(socket);
    estado.aceptados += 1;
    // Un PostgreSQL real lee lo que recibe. Sin leer, el socket queda en modo pausado: los bytes del
    // mensaje de inicio de pg quedan en el búfer, Node no emite `end` hasta consumirlos y este lado
    // nunca detecta que el otro extremo ha cerrado. `resume()` descarta lo recibido y deja ver el cierre.
    socket.resume();
    socket.on('close', () => {
      sockets.delete(socket);
      estado.cerrados += 1;
    });
  });
  pendientesDeCerrar.push(async () => {
    for (const socket of sockets) {
      socket.destroy();
    }
    await new Promise<void>((resolver) => servidor.close(() => resolver()));
  });
  return estado;
}

/** "BD" que acepta la conexión TCP y nunca contesta (BD colgada). */
async function crearBdQueNoContesta() {
  const servidor = createServer();
  const estado = crearRegistroSockets(servidor);
  const puerto = await escuchar(servidor);
  return { estado, url: `postgres://sitiolibre:sitiolibre@127.0.0.1:${puerto}/sitiolibre`, puerto };
}

/** Puerto en el que no escucha nadie: la conexión se rechaza al instante. */
async function obtenerPuertoCerrado(): Promise<number> {
  const servidor = createServer();
  const puerto = await escuchar(servidor);
  await new Promise<void>((resolver) => servidor.close(() => resolver()));
  return puerto;
}

/**
 * Proxy TCP hacia el PostgreSQL real. Con `congelar()` deja de reenviar en ambos sentidos: las
 * conexiones ya abiertas siguen abiertas, pero la BD nunca contesta (consulta colgada tras conectar).
 */
async function crearProxyCongelable() {
  const servidor = createServer();
  const estado = crearRegistroSockets(servidor);
  let estaCongelado = false;
  servidor.on('connection', (entrante) => {
    const saliente = connect(PUERTO_BD_LOCAL, '127.0.0.1');
    entrante.on('data', (datos) => {
      if (!estaCongelado) saliente.write(datos);
    });
    saliente.on('data', (datos) => {
      if (!estaCongelado) entrante.write(datos);
    });
    entrante.on('close', () => saliente.destroy());
    saliente.on('close', () => entrante.destroy());
    entrante.on('error', () => saliente.destroy());
    saliente.on('error', () => entrante.destroy());
  });
  const puerto = await escuchar(servidor);
  return {
    estado,
    url: `postgres://sitiolibre:sitiolibre@127.0.0.1:${puerto}/sitiolibre`,
    puerto,
    congelar: () => {
      estaCongelado = true;
    },
  };
}

/** Pide la salud y mide cuánto tarda la respuesta. */
async function pedirSalud(app: FastifyInstance) {
  const inicio = performance.now();
  const respuesta = await app.inject({ method: 'GET', url: '/api/salud' });
  return { respuesta, duracionMs: performance.now() - inicio };
}

/** CA-F00-01.3: el cuerpo no contiene datos de conexión, credenciales, servidores ni texto de error. */
function comprobarSinFugas(cuerpo: string, url: string, puerto: number): void {
  for (const fuga of [
    url,
    'postgres',
    'sitiolibre',
    'localhost',
    '127.0.0.1',
    String(puerto),
    'Error',
    'ECONNREFUSED',
    'timeout',
    'Failed query',
    'select',
    'stack',
  ]) {
    expect(cuerpo).not.toContain(fuga);
  }
}

describe('GET /api/salud', () => {
  test('CA-F00-01.1: con la BD operativa responde 200 con estado ok y bd ok', async () => {
    const { app } = crearAppDePrueba(crearConfig(URL_BD_LOCAL));
    const { respuesta } = await pedirSalud(app);

    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.headers['content-type']).toContain('application/json');
    expect(respuesta.json()).toEqual({ estado: 'ok', bd: 'ok', version: 'local' });
    // Cumple el contrato compartido (T-F00-02).
    expect(RespuestaSalud.safeParse(respuesta.json()).success).toBe(true);
  });

  test(
    'CA-F00-01.2: con una BD que acepta la conexión y no contesta responde 503 degradado en menos de 5 s',
    async () => {
      const bd = await crearBdQueNoContesta();
      const { app } = crearAppDePrueba(crearConfig(bd.url));
      const { respuesta, duracionMs } = await pedirSalud(app);

      expect(bd.estado.aceptados).toBe(1);
      expect(respuesta.statusCode).toBe(503);
      expect(respuesta.json()).toEqual({ estado: 'degradado', bd: 'error', version: 'local' });
      expect(RespuestaSalud.safeParse(respuesta.json()).success).toBe(true);
      expect(duracionMs).toBeLessThan(LIMITE_RESPUESTA_MS);
    },
    LIMITE_TEST_MS,
  );

  test('CA-F00-01.2: con una BD que rechaza la conexión responde 503 degradado', async () => {
    const puerto = await obtenerPuertoCerrado();
    const { app } = crearAppDePrueba(
      crearConfig(`postgres://sitiolibre:sitiolibre@127.0.0.1:${puerto}/sitiolibre`),
    );
    const { respuesta, duracionMs } = await pedirSalud(app);

    expect(respuesta.statusCode).toBe(503);
    expect(respuesta.json()).toEqual({ estado: 'degradado', bd: 'error', version: 'local' });
    expect(duracionMs).toBeLessThan(LIMITE_RESPUESTA_MS);
  });

  test(
    'CA-F00-01.2: si la consulta se cuelga después de conectar responde 503 degradado en menos de 5 s',
    async () => {
      const proxy = await crearProxyCongelable();
      const { app } = crearAppDePrueba(crearConfig(proxy.url));

      // Primero, a través del proxy, la BD real responde: la conexión queda abierta en el pool.
      const operativa = await pedirSalud(app);
      expect(operativa.respuesta.statusCode).toBe(200);

      proxy.congelar();
      const { respuesta, duracionMs } = await pedirSalud(app);

      expect(proxy.estado.aceptados).toBe(1);
      expect(respuesta.statusCode).toBe(503);
      expect(respuesta.json()).toEqual({ estado: 'degradado', bd: 'error', version: 'local' });
      expect(duracionMs).toBeLessThan(LIMITE_RESPUESTA_MS);
    },
    LIMITE_TEST_MS,
  );
});

describe('liberación de la conexión que pierde la carrera (D-F00-18)', () => {
  /** Conexión real con el log de una app de prueba (para `comprobarSalud`). */
  function crearConexionDePrueba(url: string) {
    const conexion: ConexionBd = crearConexionBd(url);
    conexion.pool.on('error', () => {});
    pendientesDeCerrar.push(() => conexion.pool.end());
    const { app } = crearAppDePrueba(crearConfig(URL_BD_LOCAL));
    return { conexion, log: app.log };
  }

  test(
    'D-F00-18 · liberación: si la BD no contesta al conectar, la conexión se destruye y no queda en el pool',
    async () => {
      const bd = await crearBdQueNoContesta();
      const { conexion, log } = crearConexionDePrueba(bd.url);
      const inicio = performance.now();

      const resultado = await comprobarSalud(conexion, 'local', log);

      expect(resultado).toEqual({ estado: 'degradado', bd: 'error', version: 'local' });
      // D-F00-18: liberada ≤ 4 s después de empezar.
      await vi.waitFor(
        () => {
          expect(conexion.pool.totalCount).toBe(0);
          expect(bd.estado.cerrados).toBe(1);
        },
        { timeout: 4000 - (performance.now() - inicio), interval: 50 },
      );
      expect(performance.now() - inicio).toBeLessThanOrEqual(4000);
    },
    LIMITE_TEST_MS,
  );

  test(
    'D-F00-18 · liberación: si la consulta se cuelga después de conectar, la conexión se destruye y no queda en el pool',
    async () => {
      const proxy = await crearProxyCongelable();
      const { conexion, log } = crearConexionDePrueba(proxy.url);

      expect(await comprobarSalud(conexion, 'local', log)).toMatchObject({ estado: 'ok' });
      // La conexión vuelve al pool inactiva, lista para reutilizarse.
      expect(conexion.pool.totalCount).toBe(1);
      expect(conexion.pool.idleCount).toBe(1);

      proxy.congelar();
      const inicio = performance.now();
      const resultado = await comprobarSalud(conexion, 'local', log);

      expect(resultado).toEqual({ estado: 'degradado', bd: 'error', version: 'local' });
      // D-F00-18: liberada ≤ 4 s después de empezar.
      await vi.waitFor(
        () => {
          expect(conexion.pool.totalCount).toBe(0);
          expect(proxy.estado.cerrados).toBe(1);
        },
        { timeout: 4000 - (performance.now() - inicio), interval: 50 },
      );
      expect(performance.now() - inicio).toBeLessThanOrEqual(4000);
      expect(proxy.estado.aceptados).toBe(1);
    },
    LIMITE_TEST_MS,
  );
});

describe('sin fuga de información', () => {
  test('CA-F00-01.3: con la BD operativa, la respuesta no contiene datos de conexión ni texto de error', async () => {
    const { app } = crearAppDePrueba(crearConfig(URL_BD_LOCAL));
    const { respuesta } = await pedirSalud(app);

    expect(respuesta.statusCode).toBe(200);
    comprobarSinFugas(respuesta.body, URL_BD_LOCAL, PUERTO_BD_LOCAL);
  });

  test('CA-F00-01.3: con la BD inaccesible, la respuesta no contiene datos de conexión ni texto de error, que van solo al log', async () => {
    const puerto = await obtenerPuertoCerrado();
    const url = `postgres://sitiolibre:sitiolibre@127.0.0.1:${puerto}/sitiolibre`;
    const { app, registros } = crearAppDePrueba(crearConfig(url));
    const { respuesta } = await pedirSalud(app);

    expect(respuesta.statusCode).toBe(503);
    comprobarSinFugas(respuesta.body, url, puerto);

    // El detalle del fallo sí queda en el log, asociado a la petición.
    const registro = registros().find(
      (r) => r.msg === 'base de datos no disponible en la consulta de salud',
    );
    expect(registro).toMatchObject({
      level: 40,
      idPeticion: respuesta.headers['x-request-id'],
    });
    expect(JSON.stringify(registro?.err)).toContain('ECONNREFUSED');
  });

  test(
    'CA-F00-01.3: con la BD colgada, la respuesta no contiene datos de conexión ni texto de error, que van solo al log',
    async () => {
      const bd = await crearBdQueNoContesta();
      const { app, registros } = crearAppDePrueba(crearConfig(bd.url));
      const { respuesta } = await pedirSalud(app);

      expect(respuesta.statusCode).toBe(503);
      comprobarSinFugas(respuesta.body, bd.url, bd.puerto);
      const registro = registros().find(
        (r) => r.msg === 'base de datos no disponible en la consulta de salud',
      );
      expect(registro).toMatchObject({ level: 40, idPeticion: respuesta.headers['x-request-id'] });
    },
    LIMITE_TEST_MS,
  );
});

describe('versión', () => {
  test('CA-F00-01.4: la respuesta incluye la versión desplegada abc1234', async () => {
    const { app } = crearAppDePrueba(crearConfig(URL_BD_LOCAL, 'abc1234'));
    const { respuesta } = await pedirSalud(app);

    expect(respuesta.json()).toMatchObject({ version: 'abc1234' });
  });

  test('CA-F00-01.4: en una ejecución local sin versión desplegada, la versión es local', async () => {
    const { app } = crearAppDePrueba(crearConfig(URL_BD_LOCAL, 'local'));
    const { respuesta } = await pedirSalud(app);

    expect(respuesta.json()).toMatchObject({ version: 'local' });
  });

  test('CA-F00-01.4: también con la BD inaccesible la respuesta incluye la versión', async () => {
    const puerto = await obtenerPuertoCerrado();
    const { app } = crearAppDePrueba(
      crearConfig(`postgres://sitiolibre:sitiolibre@127.0.0.1:${puerto}/sitiolibre`, 'abc1234'),
    );
    const { respuesta } = await pedirSalud(app);

    expect(respuesta.statusCode).toBe(503);
    expect(respuesta.json()).toMatchObject({ version: 'abc1234' });
  });
});
