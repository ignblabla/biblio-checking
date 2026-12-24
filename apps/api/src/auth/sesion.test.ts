import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RespuestaError } from 'compartido/errores';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { crearConexionBd, type ConexionBd } from '../bd/conexion.ts';
import { session, user } from '../bd/esquema.ts';
import type { Config } from '../config.ts';
import {
  buscarSetCookieSesion,
  CLAVE_ANA,
  comprobarCookieRenovada,
  crearRecursosDePrueba,
  DIA_MS,
  DURACION_SESION_MS,
  enviarConSesion,
  HORA_MS,
  iniciarSesion,
  iniciarSesionAna,
  MINUTO_MS,
  moverSesion,
  NOMBRE_COOKIE_SESION,
  NOMBRE_COOKIE_SESION_SEGURA,
  obtenerAtributos,
  obtenerCaducidad,
  obtenerCookieSesion,
  obtenerSesion,
  obtenerSetCookies,
  registrar,
  registrarAna,
  RUTA_ACTUALIZAR_USUARIO,
  RUTA_CAMBIO_CLAVE,
  RUTA_CIERRE_SESION,
  RUTA_REGISTRO,
  RUTA_SESION,
} from '../pruebas/auth-de-prueba.ts';
import { crearConfigDePrueba, ORIGEN_WEB, URL_BD_LOCAL } from '../pruebas/config-de-prueba.ts';

const OTRO_ORIGEN = 'https://otro-sitio.example';

/** Margen para comparar instantes calculados en el test con los que fija la API. */
const TOLERANCIA_MS = MINUTO_MS;

let conexion: ConexionBd;
/** Web compilada mínima: con NODE_ENV=production la API no arranca sin ella (D-F00-21). */
let carpetaWeb: string;
/** Apps, emails e IP que crean los tests de este archivo: se limpian al terminar cada uno. */
const recursos = crearRecursosDePrueba();
const { nuevaIp, nuevoEmail } = recursos;

beforeAll(() => {
  conexion = crearConexionBd(URL_BD_LOCAL);
  carpetaWeb = mkdtempSync(join(tmpdir(), 'sitiolibre-sesion-'));
  writeFileSync(
    join(carpetaWeb, 'index.html'),
    '<!doctype html><html lang="es"><title>Web de prueba</title></html>',
  );
});

afterEach(async () => {
  await recursos.limpiar(conexion);
});

afterAll(async () => {
  await conexion.pool.end();
  rmSync(carpetaWeb, { recursive: true, force: true });
});

/** Construye la app con la web mínima de este archivo (la necesita NODE_ENV=production). */
function crearAppDePrueba(config: Config = crearConfigDePrueba()) {
  return recursos.crearAppDePrueba(config, { rutaWeb: carpetaWeb });
}

async function contarSesiones(idUsuario: string): Promise<number> {
  const filas = await conexion.bd
    .select({ id: session.id })
    .from(session)
    .where(eq(session.userId, idUsuario));
  return filas.length;
}

describe('RF-F01-02 · inicio de sesión', () => {
  test('CA-F01-02.1: inicia sesión con Ana@Ejemplo.es (mayúsculas) y get-session devuelve el nombre Ana', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);
    const conMayusculas = `A${email.slice(1).replace('@ejemplo.es', '@Ejemplo.es')}`;
    expect(conMayusculas).not.toBe(email);

    const respuesta = await iniciarSesion(app, conMayusculas, CLAVE_ANA, ip);

    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toMatchObject({ user: { email, name: 'Ana' } });
    expect(await obtenerSesion(app, obtenerCookieSesion(respuesta), ip)).toMatchObject({
      user: { email, name: 'Ana', rol: 'estudiante' },
    });
  });

  test('CA-F01-02.1: el email con espacios alrededor también inicia sesión (spec §6)', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);

    const respuesta = await iniciarSesion(app, `  ${email}  `, CLAVE_ANA, ip);

    expect(respuesta.statusCode).toBe(200);
    expect(await obtenerSesion(app, obtenerCookieSesion(respuesta), ip)).toMatchObject({
      user: { email, name: 'Ana' },
    });
  });

  test('CA-F01-02.2: contraseña incorrecta y email inexistente reciben el mismo 401 "Email o contraseña incorrectos", sin sesión', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, conexion, recursos, ip);
    const sesionesAntes = await contarSesiones(ana.id);

    const claveIncorrecta = await iniciarSesion(
      app,
      ana.email,
      'una clave que no es la de Ana',
      ip,
    );
    const emailInexistente = await iniciarSesion(app, nuevoEmail('nadie'), CLAVE_ANA, ip);

    for (const respuesta of [claveIncorrecta, emailInexistente]) {
      expect(respuesta.statusCode).toBe(401);
      expect(respuesta.json()).toEqual({
        error: {
          codigo: 'CREDENCIALES_INCORRECTAS',
          mensaje: 'Email o contraseña incorrectos',
          idPeticion: respuesta.headers['x-request-id'],
        },
      });
      expect(RespuestaError.safeParse(respuesta.json()).success).toBe(true);
      expect(buscarSetCookieSesion(respuesta)).toBeUndefined();
    }
    expect(await contarSesiones(ana.id)).toBe(sesionesAntes);
  });
});

describe('RF-F01-03 · cierre y caducidad de la sesión', () => {
  test('CA-F01-03.1: tras cerrar la sesión, la cookie anterior ya no vale y la fila de session se ha borrado', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await iniciarSesionAna(app, conexion, recursos, ip);
    expect(await obtenerSesion(app, ana.cookie, ip)).toMatchObject({ user: { name: 'Ana' } });

    const cierre = await app.inject({
      method: 'POST',
      url: RUTA_CIERRE_SESION,
      headers: { cookie: ana.cookie, origin: ORIGEN_WEB, 'x-forwarded-for': ip },
    });

    expect(cierre.statusCode).toBe(200);
    // La respuesta borra la cookie del navegador.
    expect(obtenerAtributos(buscarSetCookieSesion(cierre) ?? '')).toContain('max-age=0');
    expect(await obtenerSesion(app, ana.cookie, ip)).toBeNull();
    expect(await obtenerCaducidad(conexion, ana.token)).toBeUndefined();
  });

  /** Cierre sin nada que borrar: responde como cualquier cierre, con todas sus cookies caducadas. */
  function comprobarCierreCorrecto(cierre: LightMyRequestResponse): void {
    expect(cierre.statusCode).toBe(200);
    expect(cierre.json()).toEqual({ success: true });
    expect(buscarSetCookieSesion(cierre)).toBeDefined();
    for (const setCookie of obtenerSetCookies(cierre)) {
      expect(obtenerAtributos(setCookie)).toContain('max-age=0');
    }
  }

  test('CA-F01-03.1: cerrar sin cookie responde 200 y no cierra la sesión de nadie', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await iniciarSesionAna(app, conexion, recursos, ip);

    const cierre = await app.inject({
      method: 'POST',
      url: RUTA_CIERRE_SESION,
      headers: { origin: ORIGEN_WEB, 'x-forwarded-for': ip },
    });

    comprobarCierreCorrecto(cierre);
    expect(await obtenerSesion(app, ana.cookie, ip)).toMatchObject({ user: { name: 'Ana' } });
  });

  test('CA-F01-03.1: cerrar con el token de Ana y una firma no válida responde 200 y no cierra su sesión', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await iniciarSesionAna(app, conexion, recursos, ip);
    // Se cambia el primer carácter de la firma: con otra longitud o sin el `=` final, se rechazaría por el formato.
    const valor = decodeURIComponent(ana.cookie.slice(`${NOMBRE_COOKIE_SESION}=`.length));
    const firma = valor.slice(ana.token.length + 1);
    const firmaFalsa = `${firma.startsWith('A') ? 'B' : 'A'}${firma.slice(1)}`;
    expect(firmaFalsa).toMatch(/^.{43}=$/);
    const cookieFalsa = `${NOMBRE_COOKIE_SESION}=${encodeURIComponent(`${ana.token}.${firmaFalsa}`)}`;

    const cierre = await enviarConSesion(app, RUTA_CIERRE_SESION, cookieFalsa, {}, ip);

    comprobarCierreCorrecto(cierre);
    expect(await obtenerSesion(app, ana.cookie, ip)).toMatchObject({ user: { name: 'Ana' } });
  });

  test('CA-F01-03.1: cerrar una sesión ya borrada responde 200', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await iniciarSesionAna(app, conexion, recursos, ip);
    comprobarCierreCorrecto(await enviarConSesion(app, RUTA_CIERRE_SESION, ana.cookie, {}, ip));
    expect(await obtenerCaducidad(conexion, ana.token)).toBeUndefined();

    comprobarCierreCorrecto(await enviarConSesion(app, RUTA_CIERRE_SESION, ana.cookie, {}, ip));
  });

  test('CA-F01-03.2: una sesión cuyo último uso fue hace 7 días ha caducado', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await iniciarSesionAna(app, conexion, recursos, ip);
    const ahora = Date.now();
    await moverSesion(conexion, ana.token, {
      creada: new Date(ahora - 10 * DIA_MS),
      prolongada: new Date(ahora - 7 * DIA_MS),
    });

    expect(await obtenerSesion(app, ana.cookie, ip)).toBeNull();
  });

  test.each([
    // Prolongada en su último uso: caduca dentro de 1 hora.
    ['prolongada en el último uso', 0],
    // Peor caso de C-03: el último uso no la prolongó, porque se había prolongado 59 minutos antes.
    ['prolongada 59 minutos antes del último uso (peor caso de C-03)', 59 * MINUTO_MS],
  ])(
    'CA-F01-03.3: una sesión cuyo último uso fue hace 7 días menos 1 hora sigue valiendo (%s)',
    async (_caso, antesDelUso) => {
      const { app } = crearAppDePrueba();
      const ip = nuevaIp();
      const ana = await iniciarSesionAna(app, conexion, recursos, ip);
      const ultimoUso = Date.now() - (DURACION_SESION_MS - HORA_MS);
      await moverSesion(conexion, ana.token, {
        creada: new Date(ultimoUso - DIA_MS),
        prolongada: new Date(ultimoUso - antesDelUso),
      });

      expect(await obtenerSesion(app, ana.cookie, ip)).toMatchObject({ user: { name: 'Ana' } });
    },
  );

  test('CA-F01-03.4: creada hace 12 días y usada hace 6 sigue valiendo, y el uso la prolonga hasta 7 días desde ahora', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await iniciarSesionAna(app, conexion, recursos, ip);
    const ahora = Date.now();
    await moverSesion(conexion, ana.token, {
      creada: new Date(ahora - 12 * DIA_MS),
      prolongada: new Date(ahora - 6 * DIA_MS),
    });

    expect(await obtenerSesion(app, ana.cookie, ip)).toMatchObject({ user: { name: 'Ana' } });

    const caducidad = (await obtenerCaducidad(conexion, ana.token))?.getTime() ?? 0;
    expect(caducidad).toBeGreaterThanOrEqual(ahora + DURACION_SESION_MS - TOLERANCIA_MS);
    expect(caducidad).toBeLessThanOrEqual(ahora + DURACION_SESION_MS + TOLERANCIA_MS);
  });

  test('CA-F01-03.4: get-session envía la cookie renovada, para que el navegador también la conserve 7 días más', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await iniciarSesionAna(app, conexion, recursos, ip);
    const ahora = Date.now();
    await moverSesion(conexion, ana.token, {
      creada: new Date(ahora - 12 * DIA_MS),
      prolongada: new Date(ahora - 6 * DIA_MS),
    });

    const respuesta = await app.inject({
      method: 'GET',
      url: RUTA_SESION,
      headers: { cookie: ana.cookie, 'x-forwarded-for': ip },
    });

    expect(respuesta.statusCode).toBe(200);
    comprobarCookieRenovada(respuesta, ana.token);
  });
});

describe('RNF-F01-02 · cookie de sesión protegida', () => {
  test('CA-RNF-F01-02.1: en desarrollo la cookie de sesión es HttpOnly, SameSite=Lax y Path=/, sin Secure', async () => {
    const { app } = crearAppDePrueba(crearConfigDePrueba({ entorno: 'development' }));
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);

    const respuesta = await iniciarSesion(app, email, CLAVE_ANA, ip);

    expect(respuesta.statusCode).toBe(200);
    const atributos = obtenerAtributos(buscarSetCookieSesion(respuesta) ?? '');
    expect(atributos).toEqual(expect.arrayContaining(['httponly', 'samesite=lax', 'path=/']));
    expect(atributos).not.toContain('secure');
  });

  test('CA-RNF-F01-02.1: con NODE_ENV=production la cookie es además Secure (__Secure-) y la sesión funciona', async () => {
    const { app } = crearAppDePrueba(crearConfigDePrueba({ entorno: 'production' }));
    const ip = nuevaIp();
    const email = nuevoEmail();
    const registro = await app.inject({
      method: 'POST',
      url: RUTA_REGISTRO,
      headers: { origin: ORIGEN_WEB, 'x-forwarded-for': ip },
      payload: { email, name: 'Ana', password: CLAVE_ANA },
    });
    expect(registro.statusCode).toBe(200);

    const respuesta = await iniciarSesion(app, email, CLAVE_ANA, ip);

    expect(respuesta.statusCode).toBe(200);
    const setCookie = buscarSetCookieSesion(respuesta, NOMBRE_COOKIE_SESION_SEGURA);
    expect(setCookie).toBeDefined();
    expect(obtenerAtributos(setCookie ?? '')).toEqual(
      expect.arrayContaining(['httponly', 'samesite=lax', 'path=/', 'secure']),
    );
    const cookie = obtenerCookieSesion(respuesta, NOMBRE_COOKIE_SESION_SEGURA);
    expect(await obtenerSesion(app, cookie, ip)).toMatchObject({ user: { email, name: 'Ana' } });
  });
});

describe('RNF-F01-02 · el identificador de sesión no va en el cuerpo (C-07)', () => {
  /** Tokens de las sesiones de un usuario, leídos de la BD: no dependen de lo que responda la API. */
  async function obtenerTokensBd(email: string): Promise<string[]> {
    const filas = await conexion.bd
      .select({ token: session.token })
      .from(session)
      .innerJoin(user, eq(session.userId, user.id))
      .where(eq(user.email, email));
    return filas.map((fila) => fila.token);
  }

  /** El cuerpo conserva el usuario y no lleva ningún token de la BD ni una clave `token`. Devuelve los tokens. */
  async function comprobarCuerpoSinToken(
    respuesta: LightMyRequestResponse,
    email: string,
  ): Promise<string[]> {
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toMatchObject({ user: { email, name: 'Ana' } });
    const tokens = await obtenerTokensBd(email);
    expect(tokens.length).toBeGreaterThan(0);
    for (const token of tokens) expect(respuesta.body).not.toContain(token);
    expect(respuesta.body).not.toContain('"token"');
    return tokens;
  }

  /** La cookie no cambia: sigue llevando el token de una de las sesiones de la BD. */
  function comprobarCookieConToken(respuesta: LightMyRequestResponse, tokens: string[]): void {
    const cookie = obtenerCookieSesion(respuesta);
    expect(tokens.some((token) => cookie.includes(token))).toBe(true);
  }

  test('CA-RNF-F01-02.1: el cuerpo del registro no contiene el identificador de sesión', async () => {
    const { app } = crearAppDePrueba();
    const email = nuevoEmail();

    const respuesta = await registrar(app, { email, name: 'Ana', password: CLAVE_ANA }, nuevaIp());

    const tokens = await comprobarCuerpoSinToken(respuesta, email);
    comprobarCookieConToken(respuesta, tokens);
  });

  test('CA-RNF-F01-02.1: el cuerpo del inicio de sesión no contiene el identificador de sesión', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);

    const respuesta = await iniciarSesion(app, email, CLAVE_ANA, ip);

    const tokens = await comprobarCuerpoSinToken(respuesta, email);
    comprobarCookieConToken(respuesta, tokens);
  });

  test('CA-RNF-F01-02.1: el cuerpo de get-session no contiene el identificador de sesión y conserva la caducidad', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const { email, cookie } = await registrarAna(app, conexion, recursos, ip);

    const respuesta = await app.inject({
      method: 'GET',
      url: RUTA_SESION,
      headers: { cookie, 'x-forwarded-for': ip },
    });

    await comprobarCuerpoSinToken(respuesta, email);
    expect(respuesta.json()).toMatchObject({ session: { expiresAt: expect.any(String) } });
  });

  test('CA-RNF-F01-02.1: el cuerpo del cambio de contraseña no contiene el identificador de sesión', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const { email, cookie } = await registrarAna(app, conexion, recursos, ip);

    const respuesta = await enviarConSesion(
      app,
      RUTA_CAMBIO_CLAVE,
      cookie,
      { currentPassword: CLAVE_ANA, newPassword: 'la clave nueva de Ana para los tests' },
      ip,
    );

    const tokens = await comprobarCuerpoSinToken(respuesta, email);
    comprobarCookieConToken(respuesta, tokens);
  });
});

describe('RNF-F01-03 · peticiones desde otros sitios', () => {
  function cambiarNombre(app: FastifyInstance, cookie: string, ip: string, origen?: string) {
    return app.inject({
      method: 'POST',
      url: RUTA_ACTUALIZAR_USUARIO,
      headers: {
        cookie,
        'x-forwarded-for': ip,
        ...(origen === undefined ? {} : { origin: origen }),
      },
      payload: { name: 'Nombre cambiado' },
    });
  }

  async function obtenerNombre(idUsuario: string): Promise<string | undefined> {
    const [fila] = await conexion.bd
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, idUsuario));
    return fila?.name;
  }

  test('CA-RNF-F01-03.1: un cambio de nombre enviado desde otro origen se rechaza y el nombre no cambia', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, conexion, recursos, ip);

    const respuesta = await cambiarNombre(app, ana.cookie, ip, OTRO_ORIGEN);

    expect(respuesta.statusCode).toBe(403);
    expect(respuesta.json()).toEqual({
      error: {
        codigo: 'PETICION_NO_VALIDA',
        mensaje: 'Petición no válida',
        idPeticion: respuesta.headers['x-request-id'],
      },
    });
    expect(await obtenerNombre(ana.id)).toBe('Ana');
  });

  test('CA-RNF-F01-03.1: un cambio de nombre con cookie y sin Origin ni Referer se rechaza', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, conexion, recursos, ip);

    const respuesta = await cambiarNombre(app, ana.cookie, ip);

    expect(respuesta.statusCode).toBe(403);
    expect(respuesta.json()).toMatchObject({ error: { codigo: 'PETICION_NO_VALIDA' } });
    expect(await obtenerNombre(ana.id)).toBe('Ana');
  });

  test('CA-RNF-F01-03.1 (control): el mismo cambio desde el origen de la web se acepta', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, conexion, recursos, ip);

    const respuesta = await cambiarNombre(app, ana.cookie, ip, ORIGEN_WEB);

    expect(respuesta.statusCode).toBe(200);
    expect(await obtenerNombre(ana.id)).toBe('Nombre cambiado');
  });
});
