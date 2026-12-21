import { randomInt, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RespuestaError } from 'compartido/errores';
import { eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { construirApp } from '../app.ts';
import { crearConexionBd, type ConexionBd } from '../bd/conexion.ts';
import { session, user } from '../bd/esquema.ts';
import type { Config } from '../config.ts';

/** PostgreSQL de Docker. URL fija a propósito: nunca `DATABASE_URL` (D-F00-18). */
const URL_BD_LOCAL = 'postgres://sitiolibre:sitiolibre@localhost:5432/sitiolibre';

/** Origen de la web: el de confianza de Better Auth (D-F01-08). */
const ORIGEN_WEB = 'http://localhost:5173';
const OTRO_ORIGEN = 'https://otro-sitio.example';

const CONFIG: Config = {
  urlBd: URL_BD_LOCAL,
  puerto: 3000,
  entorno: 'test',
  nivelLog: 'info',
  version: 'local',
  secretoAuth: 'secreto-de-prueba-para-los-tests-de-la-api',
  urlPublica: ORIGEN_WEB,
  cabeceraIpCliente: 'x-forwarded-for',
  esModoDemo: false,
};

const RUTA_REGISTRO = '/api/auth/sign-up/email';
const RUTA_INICIO_SESION = '/api/auth/sign-in/email';
const RUTA_CIERRE_SESION = '/api/auth/sign-out';
const RUTA_SESION = '/api/auth/get-session';
const RUTA_ACTUALIZAR_USUARIO = '/api/auth/update-user';

const NOMBRE_COOKIE_SESION = 'better-auth.session_token';
/** Con `Secure`, Better Auth antepone el prefijo `__Secure-` al nombre de la cookie. */
const NOMBRE_COOKIE_SESION_SEGURA = `__Secure-${NOMBRE_COOKIE_SESION}`;
const CLAVE_ANA = 'la clave de Ana para los tests';

const MINUTO_MS = 60 * 1000;
const HORA_MS = 60 * MINUTO_MS;
const DIA_MS = 24 * HORA_MS;
const DURACION_SESION_MS = 7 * DIA_MS;
/** Margen para comparar instantes calculados en el test con los que fija la API. */
const TOLERANCIA_MS = MINUTO_MS;

let conexion: ConexionBd;
/** Web compilada mínima: con NODE_ENV=production la API no arranca sin ella (D-F00-21). */
let carpetaWeb: string;
const appsAbiertas: FastifyInstance[] = [];
/** Datos que crean los tests: se borran al terminar cada uno. */
const emailsCreados: string[] = [];
const ipsUsadas: string[] = [];

beforeAll(() => {
  conexion = crearConexionBd(URL_BD_LOCAL);
  carpetaWeb = mkdtempSync(join(tmpdir(), 'sitiolibre-sesion-'));
  writeFileSync(
    join(carpetaWeb, 'index.html'),
    '<!doctype html><html lang="es"><title>Web de prueba</title></html>',
  );
});

afterEach(async () => {
  while (appsAbiertas.length > 0) {
    await appsAbiertas.pop()?.close();
  }
  if (emailsCreados.length > 0) {
    // Las filas de `account` y `session` se borran en cascada.
    await conexion.bd.delete(user).where(inArray(user.email, emailsCreados.splice(0)));
  }
  for (const ip of ipsUsadas.splice(0)) {
    await conexion.bd.execute(sql`delete from rate_limit where key like ${`${ip}|%`}`);
  }
});

afterAll(async () => {
  await conexion.pool.end();
  rmSync(carpetaWeb, { recursive: true, force: true });
});

/** Construye la app sin escribir su log. */
function crearAppDePrueba(config: Config = CONFIG): FastifyInstance {
  const app = construirApp(config, {
    rutaWeb: carpetaWeb,
    destinoLog: { write() {} },
  });
  appsAbiertas.push(app);
  return app;
}

/** IP aleatoria: el limitador de Better Auth se guarda en la BD (D-F01-06). */
function nuevaIp(): string {
  const ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  ipsUsadas.push(ip);
  return ip;
}

/** Email único en minúsculas, como lo guarda la API; se apunta para borrarlo al terminar. */
function nuevoEmail(): string {
  const email = `ana-${randomUUID()}@ejemplo.es`;
  emailsCreados.push(email);
  return email;
}

/** Lista de cabeceras `Set-Cookie` de una respuesta. */
function obtenerSetCookies(respuesta: LightMyRequestResponse): string[] {
  const setCookie = respuesta.headers['set-cookie'];
  return Array.isArray(setCookie) ? setCookie : setCookie === undefined ? [] : [setCookie];
}

/** `Set-Cookie` completa de la cookie de sesión, o `undefined` si la respuesta no la trae. */
function buscarSetCookieSesion(
  respuesta: LightMyRequestResponse,
  nombre = NOMBRE_COOKIE_SESION,
): string | undefined {
  return obtenerSetCookies(respuesta).find((cookie) => cookie.startsWith(`${nombre}=`));
}

/** Cabecera `cookie` con la cookie de sesión de la respuesta. */
function obtenerCookieSesion(respuesta: LightMyRequestResponse, nombre = NOMBRE_COOKIE_SESION) {
  const setCookie = buscarSetCookieSesion(respuesta, nombre);
  if (setCookie === undefined) throw new Error('la respuesta no trae la cookie de sesión');
  return setCookie.split(';')[0] ?? '';
}

/** Atributos de una cabecera `Set-Cookie`, en minúsculas y sin el par nombre=valor. */
function obtenerAtributos(setCookie: string): string[] {
  return setCookie
    .split(';')
    .slice(1)
    .map((atributo) => atributo.trim().toLowerCase());
}

/** Registra a Ana con un email nuevo y devuelve su email y su id. */
async function registrarAna(app: FastifyInstance, ip: string) {
  const email = nuevoEmail();
  const respuesta = await app.inject({
    method: 'POST',
    url: RUTA_REGISTRO,
    headers: { origin: ORIGEN_WEB, 'x-forwarded-for': ip },
    payload: { email, name: 'Ana', password: CLAVE_ANA },
  });
  expect(respuesta.statusCode, 'registro de Ana').toBe(200);
  const [cuenta] = await conexion.bd.select().from(user).where(eq(user.email, email));
  if (cuenta === undefined) throw new Error('no se ha creado la cuenta de Ana');
  return { email, id: cuenta.id, cookie: obtenerCookieSesion(respuesta) };
}

function iniciarSesion(app: FastifyInstance, email: string, clave: string, ip: string) {
  return app.inject({
    method: 'POST',
    url: RUTA_INICIO_SESION,
    headers: { origin: ORIGEN_WEB, 'x-forwarded-for': ip },
    payload: { email, password: clave },
  });
}

/** Sesión actual según la API: el cuerpo de `get-session` (`null` si no hay sesión válida). */
async function obtenerSesion(app: FastifyInstance, cookie: string, ip: string): Promise<unknown> {
  const respuesta = await app.inject({
    method: 'GET',
    url: RUTA_SESION,
    headers: { cookie, 'x-forwarded-for': ip },
  });
  expect(respuesta.statusCode).toBe(200);
  return respuesta.json();
}

/** Token de la sesión iniciada: la API lo devuelve en el cuerpo del inicio de sesión. */
function obtenerToken(respuesta: LightMyRequestResponse): string {
  const { token } = respuesta.json<{ token: string }>();
  return token;
}

/**
 * Mueve las fechas de una sesión en la BD (plan de F01, §8): la sesión se prolongó por última vez en `prolongada`,
 * así que caduca 7 días después (D-F01-04).
 */
async function moverSesion(token: string, fechas: { creada: Date; prolongada: Date }) {
  await conexion.bd
    .update(session)
    .set({
      createdAt: fechas.creada,
      updatedAt: fechas.prolongada,
      expiresAt: new Date(fechas.prolongada.getTime() + DURACION_SESION_MS),
    })
    .where(eq(session.token, token));
}

async function obtenerCaducidad(token: string): Promise<Date | undefined> {
  const [fila] = await conexion.bd
    .select({ expiresAt: session.expiresAt })
    .from(session)
    .where(eq(session.token, token));
  return fila?.expiresAt;
}

async function contarSesiones(idUsuario: string): Promise<number> {
  const filas = await conexion.bd
    .select({ id: session.id })
    .from(session)
    .where(eq(session.userId, idUsuario));
  return filas.length;
}

/** Inicia sesión como Ana (recién registrada) y devuelve la cookie y el token de esa sesión. */
async function iniciarSesionAna(app: FastifyInstance, ip: string) {
  const ana = await registrarAna(app, ip);
  const respuesta = await iniciarSesion(app, ana.email, CLAVE_ANA, ip);
  expect(respuesta.statusCode, 'inicio de sesión de Ana').toBe(200);
  return { ...ana, cookie: obtenerCookieSesion(respuesta), token: obtenerToken(respuesta) };
}

describe('RF-F01-02 · inicio de sesión', () => {
  test('CA-F01-02.1: inicia sesión con Ana@Ejemplo.es (mayúsculas) y get-session devuelve el nombre Ana', async () => {
    const app = crearAppDePrueba();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, ip);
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
    const app = crearAppDePrueba();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, ip);

    const respuesta = await iniciarSesion(app, `  ${email}  `, CLAVE_ANA, ip);

    expect(respuesta.statusCode).toBe(200);
    expect(await obtenerSesion(app, obtenerCookieSesion(respuesta), ip)).toMatchObject({
      user: { email, name: 'Ana' },
    });
  });

  test('CA-F01-02.2: contraseña incorrecta y email inexistente reciben el mismo 401 "Email o contraseña incorrectos", sin sesión', async () => {
    const app = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, ip);
    const sesionesAntes = await contarSesiones(ana.id);

    const claveIncorrecta = await iniciarSesion(
      app,
      ana.email,
      'una clave que no es la de Ana',
      ip,
    );
    const emailInexistente = await iniciarSesion(
      app,
      `nadie-${randomUUID()}@ejemplo.es`,
      CLAVE_ANA,
      ip,
    );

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
    const app = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await iniciarSesionAna(app, ip);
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
    expect(await obtenerCaducidad(ana.token)).toBeUndefined();
  });

  test('CA-F01-03.2: una sesión cuyo último uso fue hace 7 días ha caducado', async () => {
    const app = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await iniciarSesionAna(app, ip);
    const ahora = Date.now();
    await moverSesion(ana.token, {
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
      const app = crearAppDePrueba();
      const ip = nuevaIp();
      const ana = await iniciarSesionAna(app, ip);
      const ultimoUso = Date.now() - (DURACION_SESION_MS - HORA_MS);
      await moverSesion(ana.token, {
        creada: new Date(ultimoUso - DIA_MS),
        prolongada: new Date(ultimoUso - antesDelUso),
      });

      expect(await obtenerSesion(app, ana.cookie, ip)).toMatchObject({ user: { name: 'Ana' } });
    },
  );

  test('CA-F01-03.4: creada hace 12 días y usada hace 6 sigue valiendo, y el uso la prolonga hasta 7 días desde ahora', async () => {
    const app = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await iniciarSesionAna(app, ip);
    const ahora = Date.now();
    await moverSesion(ana.token, {
      creada: new Date(ahora - 12 * DIA_MS),
      prolongada: new Date(ahora - 6 * DIA_MS),
    });

    expect(await obtenerSesion(app, ana.cookie, ip)).toMatchObject({ user: { name: 'Ana' } });

    const caducidad = (await obtenerCaducidad(ana.token))?.getTime() ?? 0;
    expect(caducidad).toBeGreaterThanOrEqual(ahora + DURACION_SESION_MS - TOLERANCIA_MS);
    expect(caducidad).toBeLessThanOrEqual(ahora + DURACION_SESION_MS + TOLERANCIA_MS);
  });
});

describe('RNF-F01-02 · cookie de sesión protegida', () => {
  test('CA-RNF-F01-02.1: en desarrollo la cookie de sesión es HttpOnly, SameSite=Lax y Path=/, sin Secure', async () => {
    const app = crearAppDePrueba({ ...CONFIG, entorno: 'development' });
    const ip = nuevaIp();
    const { email } = await registrarAna(app, ip);

    const respuesta = await iniciarSesion(app, email, CLAVE_ANA, ip);

    expect(respuesta.statusCode).toBe(200);
    const atributos = obtenerAtributos(buscarSetCookieSesion(respuesta) ?? '');
    expect(atributos).toEqual(expect.arrayContaining(['httponly', 'samesite=lax', 'path=/']));
    expect(atributos).not.toContain('secure');
  });

  test('CA-RNF-F01-02.1: con NODE_ENV=production la cookie es además Secure (__Secure-) y la sesión funciona', async () => {
    const app = crearAppDePrueba({ ...CONFIG, entorno: 'production' });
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
    const app = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, ip);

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
    const app = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, ip);

    const respuesta = await cambiarNombre(app, ana.cookie, ip);

    expect(respuesta.statusCode).toBe(403);
    expect(respuesta.json()).toMatchObject({ error: { codigo: 'PETICION_NO_VALIDA' } });
    expect(await obtenerNombre(ana.id)).toBe('Ana');
  });

  test('CA-RNF-F01-03.1 (control): el mismo cambio desde el origen de la web se acepta', async () => {
    const app = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, ip);

    const respuesta = await cambiarNombre(app, ana.cookie, ip, ORIGEN_WEB);

    expect(respuesta.statusCode).toBe(200);
    expect(await obtenerNombre(ana.id)).toBe('Nombre cambiado');
  });
});
