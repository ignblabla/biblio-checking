import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { crearConexionBd, type ConexionBd } from '../bd/conexion.ts';
import { asignacion, user } from '../bd/esquema.ts';
import {
  asignarBiblioteca,
  buscarSetCookieSesion,
  comprobarCookieRenovada,
  crearRecursosDePrueba,
  DIA_MS,
  DURACION_SESION_MS,
  iniciarSesionAna,
  MINUTO_MS,
  moverSesion,
  obtenerAtributos,
  obtenerCaducidad,
  registrarAdministrador,
} from '../pruebas/auth-de-prueba.ts';
import { crearConfigDePrueba, URL_BD_LOCAL } from '../pruebas/config-de-prueba.ts';

const RUTA_BIBLIOTECAS = '/api/administracion/bibliotecas';

let conexion: ConexionBd;
/** Apps, emails, IP y bibliotecas que crean los tests de este archivo: se limpian al terminar cada uno. */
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

function pedir(app: FastifyInstance, url: string, cookie?: string) {
  return app.inject({ method: 'GET', url, headers: cookie === undefined ? {} : { cookie } });
}

/** Sesión creada hace 12 días y usada por última vez hace 6 (CA-F01-03.4). */
async function moverSesionADoceYSeisDias(token: string): Promise<void> {
  const ahora = Date.now();
  await moverSesion(conexion, token, {
    creada: new Date(ahora - 12 * DIA_MS),
    prolongada: new Date(ahora - 6 * DIA_MS),
  });
}

describe('RF-F01-05 · acceso según la sesión y el rol', () => {
  test('CA-F01-05.1: sin sesión, la administración responde 401 "Inicia sesión para continuar"', async () => {
    const { app } = crearAppDePrueba();

    const respuesta = await pedir(app, RUTA_BIBLIOTECAS);

    expect(respuesta.statusCode).toBe(401);
    expect(respuesta.json()).toEqual({
      error: {
        codigo: 'NO_AUTENTICADO',
        mensaje: 'Inicia sesión para continuar',
        idPeticion: respuesta.headers['x-request-id'],
      },
    });
  });

  test('CA-F01-05.2: un estudiante recibe 403 "No tienes permiso para acceder", sin datos de la administración', async () => {
    const { app } = crearAppDePrueba();
    const ana = await iniciarSesionAna(app, conexion, recursos, nuevaIp());
    const central = await recursos.crearBiblioteca(conexion, 'Central');
    await asignarBiblioteca(conexion, ana.id, central.id);

    const respuesta = await pedir(app, RUTA_BIBLIOTECAS, ana.cookie);

    expect(respuesta.statusCode).toBe(403);
    expect(respuesta.json()).toEqual({
      error: {
        codigo: 'PROHIBIDO',
        mensaje: 'No tienes permiso para acceder',
        idPeticion: respuesta.headers['x-request-id'],
      },
    });
  });
});

describe('RNF-F01-04 · el permiso se comprueba en cada petición', () => {
  test('CA-RNF-F01-04.1: un administrador que deja de serlo recibe 403 en la siguiente petición, con la misma cookie', async () => {
    const { app } = crearAppDePrueba();
    const javier = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    const central = await recursos.crearBiblioteca(conexion, 'Central');
    await asignarBiblioteca(conexion, javier.id, central.id);
    const urls = [RUTA_BIBLIOTECAS, `${RUTA_BIBLIOTECAS}/${central.id}`];
    for (const url of urls) {
      expect((await pedir(app, url, javier.cookie)).statusCode, url).toBe(200);
    }

    await conexion.bd.update(user).set({ rol: 'estudiante' }).where(eq(user.id, javier.id));

    for (const url of urls) {
      expect((await pedir(app, url, javier.cookie)).statusCode, url).toBe(403);
    }
  });

  test('CA-RNF-F01-04.1: al retirar la asignación, la siguiente petición recibe 404', async () => {
    const { app } = crearAppDePrueba();
    const javier = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    const central = await recursos.crearBiblioteca(conexion, 'Central');
    await asignarBiblioteca(conexion, javier.id, central.id);
    const url = `${RUTA_BIBLIOTECAS}/${central.id}`;
    expect((await pedir(app, url, javier.cookie)).statusCode).toBe(200);

    await conexion.bd
      .delete(asignacion)
      .where(
        and(eq(asignacion.administradorId, javier.id), eq(asignacion.bibliotecaId, central.id)),
      );

    expect((await pedir(app, url, javier.cookie)).statusCode).toBe(404);
  });
});

describe('RF-F01-03 · usar la administración también prolonga la sesión', () => {
  test('CA-F01-03.4: pedir las bibliotecas prolonga la sesión en la BD y envía la cookie renovada', async () => {
    const { app } = crearAppDePrueba();
    const javier = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    await moverSesionADoceYSeisDias(javier.token);
    const ahora = Date.now();

    const respuesta = await pedir(app, RUTA_BIBLIOTECAS, javier.cookie);

    expect(respuesta.statusCode).toBe(200);
    comprobarCookieRenovada(respuesta, javier.token);
    const caducidad = (await obtenerCaducidad(conexion, javier.token))?.getTime() ?? 0;
    expect(Math.abs(caducidad - (ahora + DURACION_SESION_MS))).toBeLessThanOrEqual(MINUTO_MS);
  });

  test('CA-F01-03.4: una petición rechazada con 403 también envía la cookie renovada', async () => {
    const { app } = crearAppDePrueba();
    const ana = await iniciarSesionAna(app, conexion, recursos, nuevaIp());
    await moverSesionADoceYSeisDias(ana.token);

    const respuesta = await pedir(app, RUTA_BIBLIOTECAS, ana.cookie);

    expect(respuesta.statusCode).toBe(403);
    comprobarCookieRenovada(respuesta, ana.token);
  });

  test('CA-F01-03.4 (control): con la sesión recién iniciada no se envía ninguna cookie', async () => {
    const { app } = crearAppDePrueba();
    const javier = await registrarAdministrador(app, conexion, recursos, nuevaIp());

    const respuesta = await pedir(app, RUTA_BIBLIOTECAS, javier.cookie);

    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.headers['set-cookie']).toBeUndefined();
  });

  test('CA-F01-03.2: una sesión caducada recibe 401 y la cookie se borra del navegador', async () => {
    const { app } = crearAppDePrueba();
    const javier = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    const ahora = Date.now();
    await moverSesion(conexion, javier.token, {
      creada: new Date(ahora - 10 * DIA_MS),
      prolongada: new Date(ahora - 7 * DIA_MS),
    });

    const respuesta = await pedir(app, RUTA_BIBLIOTECAS, javier.cookie);

    expect(respuesta.statusCode).toBe(401);
    expect(respuesta.json()).toMatchObject({ error: { codigo: 'NO_AUTENTICADO' } });
    expect(obtenerAtributos(buscarSetCookieSesion(respuesta) ?? '')).toContain('max-age=0');
  });
});

describe('RNF-F01-05 · logs sin el identificador de sesión', () => {
  test('RNF-F01-05: si la BD falla al leer la sesión, responde 500 y el log no contiene el token', async () => {
    const { app } = crearAppDePrueba();
    const javier = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    // Mismo secreto (la cookie es válida), pero en el puerto 1 no hay ninguna BD.
    const sinBd = crearAppDePrueba(
      crearConfigDePrueba({ urlBd: 'postgres://nadie:nadie@127.0.0.1:1/nada' }),
    );

    const respuesta = await pedir(sinBd.app, RUTA_BIBLIOTECAS, javier.cookie);

    expect(respuesta.statusCode).toBe(500);
    expect(respuesta.json()).toMatchObject({ error: { codigo: 'ERROR_INTERNO' } });
    expect(sinBd.registros().some((r) => r.msg === 'error no controlado')).toBe(true);
    expect(sinBd.lineas.join('')).not.toContain(javier.token);
  });
});
