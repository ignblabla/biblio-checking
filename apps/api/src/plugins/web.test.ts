import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { construirApp } from '../app.ts';
import type { Config } from '../config.ts';
import { ErrorWeb } from './web.ts';

const CONFIG: Config = {
  urlBd: 'postgres://sitiolibre:sitiolibre@localhost:5432/sitiolibre',
  puerto: 3000,
  entorno: 'test',
  nivelLog: 'info',
  version: 'local',
  secretoAuth: 'secreto-de-prueba-para-los-tests-de-la-api',
  urlPublica: 'http://localhost:5173',
  cabeceraIpCliente: 'x-forwarded-for',
  esModoDemo: false,
};

const HTML = '<!doctype html><html lang="es"><title>Web de prueba</title></html>';
const JAVASCRIPT = 'console.log("archivo de prueba");';
const SECRETO = 'contenido-secreto-Kt52';

type Registro = Record<string, unknown>;

// Carpeta temporal (D-F00-21): los tests no dependen de que la web esté compilada.
let carpeta: string;
let rutaWeb: string;
let rutaSinCompilar: string;
let appActual: FastifyInstance | undefined;

beforeAll(() => {
  carpeta = mkdtempSync(join(tmpdir(), 'sitiolibre-web-'));
  rutaWeb = join(carpeta, 'dist');
  rutaSinCompilar = join(carpeta, 'no-existe');
  mkdirSync(join(rutaWeb, 'assets'), { recursive: true });
  writeFileSync(join(rutaWeb, 'index.html'), HTML);
  writeFileSync(join(rutaWeb, 'assets', 'app.js'), JAVASCRIPT);
  writeFileSync(join(rutaWeb, '.oculto'), SECRETO);
  writeFileSync(join(carpeta, 'secreto.txt'), SECRETO);
});

afterEach(async () => {
  await appActual?.close();
  appActual = undefined;
});

afterAll(() => {
  rmSync(carpeta, { recursive: true, force: true });
});

/** Construye la app con la web de `ruta`, recogiendo su log en memoria. */
function crearAppDePrueba(ruta: string) {
  const lineas: string[] = [];
  const app = construirApp(CONFIG, {
    rutaWeb: ruta,
    destinoLog: {
      write(linea) {
        lineas.push(linea);
      },
    },
  });
  appActual = app;
  const registros = (): Registro[] => lineas.map((linea) => JSON.parse(linea) as Registro);
  return { app, registros };
}

function comprobarHtml(respuesta: LightMyRequestResponse): void {
  expect(respuesta.statusCode).toBe(200);
  expect(respuesta.headers['content-type']).toContain('text/html');
  expect(respuesta.body).toBe(HTML);
}

function comprobar404Uniforme(respuesta: LightMyRequestResponse): void {
  expect(respuesta.statusCode).toBe(404);
  expect(respuesta.headers['content-type']).toContain('application/json');
  expect(respuesta.json()).toEqual({
    error: {
      codigo: 'NO_ENCONTRADO',
      mensaje: 'Recurso no encontrado',
      idPeticion: respuesta.headers['x-request-id'],
    },
  });
}

describe('web disponible', () => {
  test.each([
    '/ruta-interna-de-prueba',
    '/ruta-interna/anidada',
    '/ruta-interna-de-prueba?campo=valor',
    '/apiario',
    '/assets-de-prueba',
  ])('CA-RNF-F00-04.1: GET %s responde 200 con el HTML de la app', async (url) => {
    const { app } = crearAppDePrueba(rutaWeb);
    comprobarHtml(await app.inject({ method: 'GET', url }));
  });

  test('CA-RNF-F00-04.1: GET / responde 200 con el HTML de la app', async () => {
    const { app } = crearAppDePrueba(rutaWeb);
    comprobarHtml(await app.inject({ method: 'GET', url: '/' }));
  });

  test('RNF-F00-04: un archivo de la web se sirve con su contenido y su tipo', async () => {
    const { app } = crearAppDePrueba(rutaWeb);
    const respuesta = await app.inject({ method: 'GET', url: '/assets/app.js' });

    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.headers['content-type']).toMatch(/^(text|application)\/javascript/);
    expect(respuesta.body).toBe(JAVASCRIPT);
  });

  test.each(['/api/no-existe', '/api', '/api/', '/api?campo=valor'])(
    'CA-RNF-F00-04.2: con la web disponible, GET %s responde el 404 uniforme, no el HTML',
    async (url) => {
      const { app } = crearAppDePrueba(rutaWeb);
      comprobar404Uniforme(await app.inject({ method: 'GET', url }));
    },
  );

  test.each(['/assets/viejo.js', '/assets/viejo.js?v=1', '/assets/'])(
    'D-F00-21: GET %s, que no existe, responde el 404 uniforme, no el HTML',
    async (url) => {
      const { app } = crearAppDePrueba(rutaWeb);
      comprobar404Uniforme(await app.inject({ method: 'GET', url }));
    },
  );

  test('D-F00-21: un POST fuera de /api responde el 404 uniforme', async () => {
    const { app } = crearAppDePrueba(rutaWeb);
    const respuesta = await app.inject({
      method: 'POST',
      url: '/ruta-interna-de-prueba',
      payload: { campo: 'valor' },
    });
    comprobar404Uniforme(respuesta);
  });

  test.each(['/../secreto.txt', '/%2e%2e/secreto.txt', '/..%2fsecreto.txt', '/.oculto'])(
    'D-F00-21: GET %s no sirve archivos ocultos ni de fuera de la carpeta de la web',
    async (url) => {
      const { app } = crearAppDePrueba(rutaWeb);
      const respuesta = await app.inject({ method: 'GET', url });
      expect(respuesta.body).not.toContain(SECRETO);
    },
  );

  test('CA-RNF-F00-06.1: una ruta interna de la web deja un único registro', async () => {
    const { app, registros } = crearAppDePrueba(rutaWeb);
    const respuesta = await app.inject({ method: 'GET', url: '/ruta-interna-de-prueba' });

    const idPeticion = respuesta.headers['x-request-id'];
    expect(idPeticion).toBeDefined();
    const dePeticion = () => registros().filter((r) => r.idPeticion === idPeticion);
    await vi.waitFor(() => expect(dePeticion()).not.toHaveLength(0));
    expect(dePeticion()).toHaveLength(1);
    expect(dePeticion()[0]).toMatchObject({
      msg: 'peticion atendida',
      metodo: 'GET',
      ruta: '/ruta-interna-de-prueba',
      codigo: 200,
    });
  });
});

describe('web sin compilar', () => {
  test('D-F00-21: fuera de producción avisa en el log y responde el 404 uniforme', async () => {
    const { app, registros } = crearAppDePrueba(rutaSinCompilar);

    for (const url of ['/', '/ruta-interna-de-prueba']) {
      comprobar404Uniforme(await app.inject({ method: 'GET', url }));
    }
    const avisos = registros().filter((r) => r.level === 40);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]?.msg).toContain('la web no esta compilada');
  });

  test('D-F00-21: en producción no se construye la app y el mensaje lo indica', () => {
    const construir = () =>
      construirApp({ ...CONFIG, entorno: 'production' }, { rutaWeb: rutaSinCompilar });

    expect(construir).toThrow(ErrorWeb);
    expect(construir).toThrow(/La web no está compilada.*pnpm build/);
  });
});
