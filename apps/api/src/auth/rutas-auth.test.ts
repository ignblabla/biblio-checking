import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { crearConexionBd, type ConexionBd } from '../bd/conexion.ts';
import {
  CLAVE_ANA,
  crearRecursosDePrueba,
  enviarConSesion,
  iniciarSesion,
  obtenerCookieSesion,
  obtenerSesion,
  registrarAna,
  RUTA_ACTUALIZAR_USUARIO,
  RUTA_CAMBIO_CLAVE,
  RUTA_CIERRE_SESION,
  RUTA_SESION,
} from '../pruebas/auth-de-prueba.ts';
import { ORIGEN_WEB, URL_BD_LOCAL } from '../pruebas/config-de-prueba.ts';

const CLAVE_NUEVA = 'la clave nueva de Ana para los tests';

let conexion: ConexionBd;
/** Apps, emails e IP que crean los tests de este archivo: se limpian al terminar cada uno. */
const recursos = crearRecursosDePrueba();
const { crearAppDePrueba, nuevaIp } = recursos;

beforeAll(() => {
  conexion = crearConexionBd(URL_BD_LOCAL);
});

afterEach(async () => {
  await recursos.limpiar(conexion);
});

afterAll(async () => {
  await conexion.pool.end();
});

describe('D-F01-10 · lista cerrada de rutas de Better Auth', () => {
  test('D-F01-10: /verify-password responde el 404 uniforme con una sesión válida y la contraseña correcta', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, conexion, recursos, ip);

    const respuesta = await enviarConSesion(
      app,
      '/api/auth/verify-password',
      ana.cookie,
      { password: CLAVE_ANA },
      ip,
    );

    expect(respuesta.statusCode).toBe(404);
    expect(respuesta.json()).toEqual({
      error: {
        codigo: 'NO_ENCONTRADO',
        mensaje: 'Recurso no encontrado',
        idPeticion: respuesta.headers['x-request-id'],
      },
    });
  });

  test.each([
    ['POST', '/api/auth/change-email'],
    ['POST', '/api/auth/delete-user'],
    ['GET', '/api/auth/list-sessions'],
    ['POST', '/api/auth/revoke-other-sessions'],
    ['POST', RUTA_SESION],
    ['GET', RUTA_ACTUALIZAR_USUARIO],
  ] as const)('D-F01-10: %s %s responde el 404 uniforme con sesión', async (method, url) => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, conexion, recursos, ip);

    const respuesta = await app.inject({
      method,
      url,
      headers: { cookie: ana.cookie, origin: ORIGEN_WEB, 'x-forwarded-for': ip },
      ...(method === 'POST' ? { payload: {} } : {}),
    });

    expect(respuesta.statusCode).toBe(404);
    expect(respuesta.json()).toMatchObject({ error: { codigo: 'NO_ENCONTRADO' } });
    expect(await obtenerSesion(app, ana.cookie, ip)).toMatchObject({ user: { name: 'Ana' } });
  });

  test('D-F01-10: HEAD get-session responde 404 sin llegar a Better Auth', async () => {
    const { app, registros } = crearAppDePrueba();

    const respuesta = await app.inject({
      method: 'HEAD',
      url: RUTA_SESION,
      headers: { 'x-forwarded-for': nuevaIp() },
    });

    expect(respuesta.statusCode).toBe(404);
    // Better Auth tampoco tiene `HEAD` y también daría 404: lo distingue el aviso de `montar-auth.ts`.
    expect(registros().some((r) => r.msg === 'peticion de autenticacion rechazada')).toBe(false);
  });

  test('D-F01-10: las seis rutas expuestas funcionan en un recorrido completo', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();

    // sign-up/email y get-session
    const ana = await registrarAna(app, conexion, recursos, ip);
    expect(await obtenerSesion(app, ana.cookie, ip)).toMatchObject({ user: { name: 'Ana' } });

    // update-user
    const nombre = await enviarConSesion(
      app,
      RUTA_ACTUALIZAR_USUARIO,
      ana.cookie,
      { name: 'Ana María' },
      ip,
    );
    expect(nombre.statusCode).toBe(200);

    // change-password
    const clave = await enviarConSesion(
      app,
      RUTA_CAMBIO_CLAVE,
      ana.cookie,
      { currentPassword: CLAVE_ANA, newPassword: CLAVE_NUEVA },
      ip,
    );
    expect(clave.statusCode).toBe(200);
    const cookie = obtenerCookieSesion(clave);

    // sign-out
    const cierre = await enviarConSesion(app, RUTA_CIERRE_SESION, cookie, {}, ip);
    expect(cierre.statusCode).toBe(200);
    expect(await obtenerSesion(app, cookie, ip)).toBeNull();

    // sign-in/email
    const inicio = await iniciarSesion(app, ana.email, CLAVE_NUEVA, ip);
    expect(inicio.statusCode).toBe(200);
    expect(await obtenerSesion(app, obtenerCookieSesion(inicio), ip)).toMatchObject({
      user: { name: 'Ana María' },
    });
  });
});
