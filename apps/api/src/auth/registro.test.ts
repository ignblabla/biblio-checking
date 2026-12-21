import { randomInt, randomUUID } from 'node:crypto';
import {
  MENSAJE_CLAVE_CORTA,
  MENSAJE_CLAVE_LARGA,
  MENSAJE_EMAIL_NO_VALIDO,
  MENSAJE_NOMBRE_LARGO,
  MENSAJE_NOMBRE_VACIO,
} from 'compartido/cuentas';
import { RespuestaError } from 'compartido/errores';
import { eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { construirApp } from '../app.ts';
import { crearConexionBd, type ConexionBd } from '../bd/conexion.ts';
import { account, user } from '../bd/esquema.ts';
import type { Config } from '../config.ts';

/** PostgreSQL de Docker. URL fija a propósito: nunca `DATABASE_URL` (D-F00-18). */
const URL_BD_LOCAL = 'postgres://sitiolibre:sitiolibre@localhost:5432/sitiolibre';

/** Origen de la web: el de confianza de Better Auth (D-F01-08). */
const ORIGEN_WEB = 'http://localhost:5173';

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
const NOMBRE_COOKIE_SESION = 'better-auth.session_token';
const CLAVE_VALIDA = 'una clave valida y larga';

type Registro = Record<string, unknown>;

let conexion: ConexionBd;
const appsAbiertas: FastifyInstance[] = [];
/** Datos que crean los tests: se borran al terminar cada uno. */
const emailsCreados: string[] = [];
const ipsUsadas: string[] = [];

beforeAll(() => {
  conexion = crearConexionBd(URL_BD_LOCAL);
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
  appsAbiertas.push(app);
  const registros = (): Registro[] => lineas.map((linea) => JSON.parse(linea) as Registro);
  return { app, lineas, registros };
}

/**
 * IP aleatoria para cada test: el límite de registros se guarda en la BD y dura una hora (D-F01-06), así que una IP
 * fija chocaría con ejecuciones anteriores.
 */
function nuevaIp(): string {
  const ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  ipsUsadas.push(ip);
  return ip;
}

/** Email único; se apunta en minúsculas y recortado, como lo guarda la API, para borrarlo al terminar. */
function nuevoEmail(prefijo = 'ana'): string {
  const email = `${prefijo}-${randomUUID()}@ejemplo.es`;
  emailsCreados.push(email.toLowerCase());
  return email;
}

function registrar(app: FastifyInstance, datos: Record<string, unknown>, ip: string) {
  return app.inject({
    method: 'POST',
    url: RUTA_REGISTRO,
    headers: { origin: ORIGEN_WEB, 'x-forwarded-for': ip },
    payload: datos,
  });
}

async function cuentasConEmail(email: string) {
  return conexion.bd.select().from(user).where(eq(user.email, email.trim().toLowerCase()));
}

/** Cabecera `cookie` con la cookie de sesión que devuelve el registro. */
function obtenerCookieSesion(respuesta: LightMyRequestResponse): string {
  const setCookie = respuesta.headers['set-cookie'];
  const cookies = Array.isArray(setCookie) ? setCookie : setCookie === undefined ? [] : [setCookie];
  const sesion = cookies.find((cookie) => cookie.startsWith(`${NOMBRE_COOKIE_SESION}=`));
  if (sesion === undefined) throw new Error('el registro no ha devuelto la cookie de sesión');
  return sesion.split(';')[0] ?? '';
}

function comprobarDatosNoValidos(
  respuesta: LightMyRequestResponse,
  campos: Array<{ campo: string; mensaje: string }>,
): void {
  expect(respuesta.statusCode).toBe(400);
  expect(respuesta.json()).toEqual({
    error: {
      codigo: 'DATOS_NO_VALIDOS',
      mensaje: 'Revisa los datos marcados',
      idPeticion: respuesta.headers['x-request-id'],
      campos,
    },
  });
  expect(RespuestaError.safeParse(respuesta.json()).success).toBe(true);
}

describe('RF-F01-01 · registro por la API', () => {
  test('CA-F01-01.1: registro correcto crea una cuenta estudiante con la sesión iniciada y el nombre Ana', async () => {
    const { app } = crearAppDePrueba();
    const email = nuevoEmail();

    const respuesta = await registrar(
      app,
      { email, name: 'Ana', password: CLAVE_VALIDA },
      nuevaIp(),
    );

    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toMatchObject({ user: { name: 'Ana', rol: 'estudiante' } });
    const sesion = await app.inject({
      method: 'GET',
      url: '/api/auth/get-session',
      headers: { cookie: obtenerCookieSesion(respuesta) },
    });
    expect(sesion.statusCode).toBe(200);
    expect(sesion.json()).toMatchObject({
      user: { email: email.toLowerCase(), name: 'Ana', rol: 'estudiante' },
    });
    expect(await cuentasConEmail(email)).toMatchObject([{ rol: 'estudiante', esDemo: false }]);
  });

  test('CA-F01-01.2: rechaza una contraseña de 14 caracteres indicando el mínimo de 15', async () => {
    const { app } = crearAppDePrueba();
    const email = nuevoEmail();

    const respuesta = await registrar(
      app,
      { email, name: 'Ana', password: 'a'.repeat(14) },
      nuevaIp(),
    );

    comprobarDatosNoValidos(respuesta, [{ campo: 'clave', mensaje: MENSAJE_CLAVE_CORTA }]);
    expect(await cuentasConEmail(email)).toHaveLength(0);
  });

  test('CA-F01-01.2: acepta una contraseña de 15 caracteres', async () => {
    const { app } = crearAppDePrueba();
    const email = nuevoEmail();

    const respuesta = await registrar(
      app,
      { email, name: 'Ana', password: 'a'.repeat(15) },
      nuevaIp(),
    );

    expect(respuesta.statusCode).toBe(200);
    expect(await cuentasConEmail(email)).toHaveLength(1);
  });

  test('CA-F01-01.3: rechaza una contraseña de 129 caracteres indicando el máximo', async () => {
    const { app } = crearAppDePrueba();
    const email = nuevoEmail();

    const respuesta = await registrar(
      app,
      { email, name: 'Ana', password: 'a'.repeat(129) },
      nuevaIp(),
    );

    comprobarDatosNoValidos(respuesta, [{ campo: 'clave', mensaje: MENSAJE_CLAVE_LARGA }]);
    expect(await cuentasConEmail(email)).toHaveLength(0);
  });

  test('CA-F01-01.3: acepta una contraseña de 128 caracteres', async () => {
    const { app } = crearAppDePrueba();
    const email = nuevoEmail();

    const respuesta = await registrar(
      app,
      { email, name: 'Ana', password: 'a'.repeat(128) },
      nuevaIp(),
    );

    expect(respuesta.statusCode).toBe(200);
    expect(await cuentasConEmail(email)).toHaveLength(1);
  });

  test('CA-F01-01.3: cuenta puntos de código: acepta 128 emojis y rechaza 129', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const emailAceptado = nuevoEmail();
    const emailRechazado = nuevoEmail();
    // Cada emoji ocupa 2 unidades UTF-16: 128 emojis son 256 unidades (D-F01-03).
    expect('😀'.repeat(128)).toHaveLength(256);

    const aceptado = await registrar(
      app,
      { email: emailAceptado, name: 'Ana', password: '😀'.repeat(128) },
      ip,
    );
    const rechazado = await registrar(
      app,
      { email: emailRechazado, name: 'Ana', password: '😀'.repeat(129) },
      ip,
    );

    expect(aceptado.statusCode).toBe(200);
    comprobarDatosNoValidos(rechazado, [{ campo: 'clave', mensaje: MENSAJE_CLAVE_LARGA }]);
    expect(await cuentasConEmail(emailRechazado)).toHaveLength(0);
  });

  test('CA-F01-01.4: rechaza ANA@… si existe ana@… con "Ya existe una cuenta con ese email" y no crea otra', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const email = nuevoEmail();
    const primero = await registrar(app, { email, name: 'Ana', password: CLAVE_VALIDA }, ip);
    expect(primero.statusCode).toBe(200);

    const repetido = await registrar(
      app,
      {
        email: email.toUpperCase().replace('@EJEMPLO.ES', '@ejemplo.es'),
        name: 'Otra',
        password: CLAVE_VALIDA,
      },
      ip,
    );

    expect(repetido.statusCode).toBe(409);
    expect(repetido.json()).toEqual({
      error: {
        codigo: 'EMAIL_YA_REGISTRADO',
        mensaje: 'Ya existe una cuenta con ese email',
        idPeticion: repetido.headers['x-request-id'],
      },
    });
    expect(await cuentasConEmail(email)).toMatchObject([{ name: 'Ana' }]);
  });

  test('CA-F01-01.4: el email con mayúsculas y espacios alrededor se guarda recortado y en minúsculas', async () => {
    const { app } = crearAppDePrueba();
    const email = nuevoEmail('Ana');

    const respuesta = await registrar(
      app,
      { email: `  ${email}  `, name: '  Ana  ', password: CLAVE_VALIDA },
      nuevaIp(),
    );

    expect(respuesta.statusCode).toBe(200);
    expect(await cuentasConEmail(email)).toMatchObject([
      { email: email.toLowerCase(), name: 'Ana' },
    ]);
  });

  test('CA-F01-01.5: rechaza un email sin formato válido indicando el campo email', async () => {
    const { app } = crearAppDePrueba();
    const nombre = `Ana ${randomUUID()}`;

    const respuesta = await registrar(
      app,
      { email: 'esto-no-es-un-email', name: nombre, password: CLAVE_VALIDA },
      nuevaIp(),
    );

    comprobarDatosNoValidos(respuesta, [{ campo: 'email', mensaje: MENSAJE_EMAIL_NO_VALIDO }]);
    expect(await conexion.bd.select().from(user).where(eq(user.name, nombre))).toHaveLength(0);
  });

  test.each([
    ['vacío', ''],
    ['con solo espacios', '   '],
  ])('CA-F01-01.5: rechaza un nombre %s indicando el campo nombre', async (_caso, nombre) => {
    const { app } = crearAppDePrueba();
    const email = nuevoEmail();

    const respuesta = await registrar(
      app,
      { email, name: nombre, password: CLAVE_VALIDA },
      nuevaIp(),
    );

    comprobarDatosNoValidos(respuesta, [{ campo: 'nombre', mensaje: MENSAJE_NOMBRE_VACIO }]);
    expect(await cuentasConEmail(email)).toHaveLength(0);
  });

  test('CA-F01-01.5: con varios campos incorrectos indica cada uno', async () => {
    const { app } = crearAppDePrueba();

    const respuesta = await registrar(
      app,
      { email: 'mal', name: '', password: 'corta' },
      nuevaIp(),
    );

    comprobarDatosNoValidos(respuesta, [
      { campo: 'email', mensaje: MENSAJE_EMAIL_NO_VALIDO },
      { campo: 'nombre', mensaje: MENSAJE_NOMBRE_VACIO },
      { campo: 'clave', mensaje: MENSAJE_CLAVE_CORTA },
    ]);
  });

  test('CA-F01-01.6: enviar el rol administrador crea la cuenta con rol estudiante', async () => {
    const { app } = crearAppDePrueba();
    const email = nuevoEmail();

    const respuesta = await registrar(
      app,
      { email, name: 'Ana', password: CLAVE_VALIDA, rol: 'administrador' },
      nuevaIp(),
    );

    expect(respuesta.statusCode).toBe(200);
    expect(await cuentasConEmail(email)).toMatchObject([{ rol: 'estudiante' }]);
  });

  test('CA-F01-01.7: rechaza un nombre de 101 caracteres indicando el máximo', async () => {
    const { app } = crearAppDePrueba();
    const email = nuevoEmail();

    const respuesta = await registrar(
      app,
      { email, name: 'n'.repeat(101), password: CLAVE_VALIDA },
      nuevaIp(),
    );

    comprobarDatosNoValidos(respuesta, [{ campo: 'nombre', mensaje: MENSAJE_NOMBRE_LARGO }]);
    expect(await cuentasConEmail(email)).toHaveLength(0);
  });

  test('CA-F01-01.7: acepta un nombre de 100 caracteres', async () => {
    const { app } = crearAppDePrueba();
    const email = nuevoEmail();

    const respuesta = await registrar(
      app,
      { email, name: 'n'.repeat(100), password: CLAVE_VALIDA },
      nuevaIp(),
    );

    expect(respuesta.statusCode).toBe(200);
    expect(await cuentasConEmail(email)).toMatchObject([{ name: 'n'.repeat(100) }]);
  });
});

describe('CA-F01-01.8 · límite de registros por IP', () => {
  /** Hace 9 intentos de registro (no válidos, para que sean rápidos) desde la IP: cuentan igual (D-F01-06). */
  async function hacerNueveIntentos(app: FastifyInstance, ip: string): Promise<void> {
    for (let intento = 1; intento <= 9; intento += 1) {
      const respuesta = await registrar(app, { email: 'mal', name: 'Ana', password: 'corta' }, ip);
      expect(respuesta.statusCode, `intento ${intento}`).toBe(400);
    }
  }

  test('CA-F01-01.8: el 10.º intento desde una IP se procesa con normalidad y el 11.º se rechaza con 429', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    await hacerNueveIntentos(app, ip);

    const decimo = await registrar(
      app,
      { email: nuevoEmail(), name: 'Ana', password: CLAVE_VALIDA },
      ip,
    );
    const emailUndecimo = nuevoEmail();
    const undecimo = await registrar(
      app,
      { email: emailUndecimo, name: 'Ana', password: CLAVE_VALIDA },
      ip,
    );

    expect(decimo.statusCode).toBe(200);
    expect(undecimo.statusCode).toBe(429);
    expect(undecimo.json()).toEqual({
      error: {
        codigo: 'DEMASIADOS_INTENTOS',
        mensaje: 'Demasiados intentos. Vuelve a intentarlo más tarde',
        idPeticion: undecimo.headers['x-request-id'],
      },
    });
    expect(await cuentasConEmail(emailUndecimo)).toHaveLength(0);
  });

  test('CA-F01-01.8: el límite de una IP no afecta a otra IP', async () => {
    const { app } = crearAppDePrueba();
    const ipAgotada = nuevaIp();
    await hacerNueveIntentos(app, ipAgotada);
    await registrar(app, { email: 'mal', name: 'Ana', password: 'corta' }, ipAgotada);
    const rechazado = await registrar(
      app,
      { email: 'mal', name: 'Ana', password: 'corta' },
      ipAgotada,
    );
    expect(rechazado.statusCode).toBe(429);

    const email = nuevoEmail();
    const otraIp = await registrar(app, { email, name: 'Ana', password: CLAVE_VALIDA }, nuevaIp());

    expect(otraIp.statusCode).toBe(200);
    expect(await cuentasConEmail(email)).toHaveLength(1);
  });
});

describe('spec §6 · registro simultáneo', () => {
  test('spec §6 · registro simultáneo: varios registros a la vez con el mismo email crean una cuenta; los demás reciben 409, sin el email en el log', async () => {
    const { app, lineas, registros } = crearAppDePrueba();
    const email = nuevoEmail();
    const simultaneos = 5;

    const respuestas = await Promise.all(
      Array.from({ length: simultaneos }, (_, indice) =>
        registrar(app, { email, name: `Ana ${indice}`, password: CLAVE_VALIDA }, nuevaIp()),
      ),
    );

    const estados = respuestas.map((respuesta) => respuesta.statusCode).sort();
    expect(estados).toEqual([200, ...Array.from({ length: simultaneos - 1 }, () => 409)]);
    for (const respuesta of respuestas.filter((r) => r.statusCode === 409)) {
      expect(respuesta.json()).toMatchObject({ error: { codigo: 'EMAIL_YA_REGISTRADO' } });
    }
    expect(await cuentasConEmail(email)).toHaveLength(1);

    // La carrera ha ocurrido de verdad: Better Auth ha chocado con la restricción única al menos una vez.
    await vi.waitFor(() =>
      expect(
        registros().some((r) => r.origen === 'better-auth' && r.msg === 'Failed to create user'),
      ).toBe(true),
    );
    // Ningún log contiene el email, ni en un error ni dentro del texto de un mensaje (D-F01-10).
    const log = lineas.join('').toLowerCase();
    expect(log).not.toContain(email.toLowerCase());
  });
});

describe('RNF-F01-01 y RNF-F01-05 · contraseña e identificador de sesión protegidos', () => {
  test('CA-RNF-F01-01.1: la contraseña "una contraseña larga" no se guarda tal cual ni aparece en respuestas ni en el log', async () => {
    const { app, lineas } = crearAppDePrueba();
    const email = nuevoEmail();
    const clave = 'una contraseña larga';

    const respuesta = await registrar(app, { email, name: 'Ana', password: clave }, nuevaIp());
    expect(respuesta.statusCode).toBe(200);
    const sesion = await app.inject({
      method: 'GET',
      url: '/api/auth/get-session',
      headers: { cookie: obtenerCookieSesion(respuesta) },
    });

    const [cuenta] = await cuentasConEmail(email);
    if (cuenta === undefined) throw new Error('no se ha creado la cuenta');
    const [credencial] = await conexion.bd
      .select({ password: account.password })
      .from(account)
      .where(eq(account.userId, cuenta.id));
    expect(credencial?.password).toBeTypeOf('string');
    expect(credencial?.password).not.toBe(clave);
    expect(credencial?.password).not.toContain(clave);
    for (const cuerpo of [respuesta.body, sesion.body]) {
      expect(cuerpo).not.toContain(clave);
    }
    await vi.waitFor(() => expect(lineas.length).toBeGreaterThanOrEqual(2));
    expect(lineas.join('')).not.toContain(clave);
  });

  test('CA-RNF-F01-05.1 (registro): el log del registro no contiene la contraseña ni el identificador de sesión', async () => {
    const { app, lineas, registros } = crearAppDePrueba();
    const clave = 'otra clave secreta Kp93 para el log';

    const respuesta = await registrar(
      app,
      { email: nuevoEmail(), name: 'Ana', password: clave },
      nuevaIp(),
    );

    expect(respuesta.statusCode).toBe(200);
    const valorCookie = obtenerCookieSesion(respuesta).slice(`${NOMBRE_COOKIE_SESION}=`.length);
    const token = decodeURIComponent(valorCookie).split('.')[0] ?? '';
    expect(token.length).toBeGreaterThan(0);
    await vi.waitFor(() =>
      expect(registros().some((r) => r.msg === 'peticion atendida')).toBe(true),
    );
    const log = lineas.join('');
    for (const secreto of [clave, valorCookie, token]) {
      expect(log).not.toContain(secreto);
    }
  });
});
