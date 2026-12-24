import { spawn } from 'node:child_process';
import { createServer, type AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { URL_BD_LOCAL } from '../pruebas/config-de-prueba.ts';

const CONTRASENA = 'Zq7-contrasena-unica-91x';
/** Valor de prueba: en la CI no hay .env del que leerlo. */
const SECRETO_AUTH = 'secreto-de-prueba-para-los-tests-de-la-api';
const RUTA_SCRIPT = resolve(import.meta.dirname, 'comprobar.ts');
/** Margen para arrancar un proceso de Node y agotar el tiempo de conexión de 2 s. */
const LIMITE_TEST_MS = 15_000;

/** Ejecuta el script como proceso real. Estas variables tienen prioridad sobre el .env (D-F00-13). */
async function ejecutarComprobar(urlBd: string, secreto = SECRETO_AUTH) {
  const proceso = spawn(process.execPath, [RUTA_SCRIPT], {
    env: { ...process.env, DATABASE_URL: urlBd, BETTER_AUTH_SECRET: secreto },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let salida = '';
  let salidaError = '';
  proceso.stdout.on('data', (datos: Buffer) => (salida += datos.toString()));
  proceso.stderr.on('data', (datos: Buffer) => (salidaError += datos.toString()));
  const codigo = await new Promise<number | null>((resolver, rechazar) => {
    proceso.on('error', rechazar);
    proceso.on('close', resolver);
  });
  return { codigo, salidaError, todo: salida + salidaError };
}

/** Puerto de 127.0.0.1 en el que no escucha nadie. */
async function obtenerPuertoCerrado(): Promise<number> {
  const servidor = createServer();
  await new Promise<void>((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  const { port } = servidor.address() as AddressInfo;
  await new Promise<void>((resolver) => servidor.close(() => resolver()));
  return port;
}

describe('script bd:comprobar', { timeout: LIMITE_TEST_MS }, () => {
  test('D-F00-23: termina con código 0 y sin errores si la BD responde', async () => {
    const { codigo, salidaError } = await ejecutarComprobar(URL_BD_LOCAL);
    expect(salidaError).toBe('');
    expect(codigo).toBe(0);
  });

  test('D-F00-23: termina con código 1 e indica cómo arrancar la BD si no se puede conectar', async () => {
    const puerto = await obtenerPuertoCerrado();
    const url = `postgres://sitiolibre:${CONTRASENA}@127.0.0.1:${puerto}/sitiolibre`;
    const { codigo, salidaError, todo } = await ejecutarComprobar(url);
    expect(codigo).toBe(1);
    expect(salidaError).toContain('No se puede conectar con la base de datos (ECONNREFUSED)');
    expect(salidaError).toContain('docker compose up -d --wait');
    expect(todo).not.toContain(CONTRASENA);
    expect(todo).not.toContain(String(puerto));
  });

  test('D-F00-23: termina con código 1 y nombra DATABASE_URL, sin su valor, si no es válida', async () => {
    const { codigo, salidaError, todo } = await ejecutarComprobar(`mysql://${CONTRASENA}`);
    expect(codigo).toBe(1);
    expect(salidaError).toContain('Configuración no válida');
    expect(salidaError).toContain('DATABASE_URL');
    expect(todo).not.toContain(CONTRASENA);
  });

  test('D-F00-23: con un .env antiguo, sin BETTER_AUTH_SECRET, la nombra y dice de dónde copiarla', async () => {
    const { codigo, todo } = await ejecutarComprobar(URL_BD_LOCAL, '');
    expect(codigo).toBe(1);
    expect(todo).toBe(
      'Configuración no válida. Revisa estas variables de entorno: BETTER_AUTH_SECRET. ' +
        'En local, compara tu .env con .env.example y copia las variables que falten.\n',
    );
  });

  // `.invalid` nunca existe (RFC 2606): si fallara la protección, el test no llegaría a ningún servidor.
  test.each([
    ['en la dirección', `postgres://sitiolibre:${CONTRASENA}@bd.ejemplo.invalid/sitiolibre`],
    [
      'en ?host=, que pg antepone a la dirección',
      `postgres://sitiolibre:${CONTRASENA}@localhost/sitiolibre?host=bd.ejemplo.invalid`,
    ],
  ])('D-F00-23: termina con código 1 si el servidor no es local (%s)', async (_caso, url) => {
    const { codigo, salidaError, todo } = await ejecutarComprobar(url);
    expect(codigo).toBe(1);
    expect(salidaError).toContain('DATABASE_URL no apunta a una base de datos local');
    expect(todo).not.toContain(CONTRASENA);
    expect(todo).not.toContain('ejemplo.invalid');
  });
});
