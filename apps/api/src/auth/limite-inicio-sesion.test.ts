import { RespuestaError } from 'compartido/errores';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { crearConexionBd, type ConexionBd } from '../bd/conexion.ts';
import { intentoInicioSesion, session } from '../bd/esquema.ts';
import {
  buscarSetCookieSesion,
  CLAVE_ANA,
  crearRecursosDePrueba,
  iniciarSesion,
  NOMBRE_COOKIE_SESION,
  obtenerCookieSesion,
  obtenerToken,
  registrar,
  registrarAna,
  type Registro,
  RUTA_INICIO_SESION,
} from '../pruebas/auth-de-prueba.ts';
import { crearConfigDePrueba, ORIGEN_WEB, URL_BD_LOCAL } from '../pruebas/config-de-prueba.ts';
import {
  calcularHuellaIntento,
  crearLimiteInicioSesion,
  DURACION_BLOQUEO_MS,
  DURACION_VENTANA_MS,
  MAXIMO_FALLOS,
} from './limite-inicio-sesion.ts';

const CLAVE_INCORRECTA = 'una clave que no es la de Ana';
const MENSAJE_DEMASIADOS_INTENTOS = 'Demasiados intentos. Vuelve a intentarlo más tarde';
const OTRO_ORIGEN = 'https://otro-sitio.example';
const MINUTO_MS = 60 * 1000;
/** Secreto de la configuración de prueba: el de la huella de la tabla. */
const SECRETO = crearConfigDePrueba().secretoAuth;

let conexion: ConexionBd;
/** Apps, emails e IP que crean los tests de este archivo: se limpian al terminar cada uno. */
const recursos = crearRecursosDePrueba();
const { nuevaIp, nuevoEmail } = recursos;

beforeAll(() => {
  conexion = crearConexionBd(URL_BD_LOCAL);
});

afterEach(async () => {
  await recursos.limpiar(conexion);
});

afterAll(async () => {
  await conexion.pool.end();
});

/** Reloj del limitador (D-F01-05): empieza en un instante fijo y solo avanza cuando el test lo pide. */
function crearReloj() {
  const inicio = Date.parse('2026-12-21T10:00:00.000Z');
  let actual = inicio;
  return {
    ahora: () => new Date(actual),
    /** Sitúa el reloj `ms` milisegundos después del inicio. */
    fijar(ms: number) {
      actual = inicio + ms;
    },
  };
}

/** App de prueba con el reloj indicado. */
function crearApp(reloj = crearReloj()) {
  return { ...recursos.crearAppDePrueba(crearConfigDePrueba(), { ahora: reloj.ahora }), reloj };
}

/** Fila de `intento_inicio_sesion` de una combinación de email e IP, o `undefined` si no hay. */
async function obtenerFila(email: string, ip: string | null) {
  const [fila] = await conexion.bd
    .select()
    .from(intentoInicioSesion)
    .where(eq(intentoInicioSesion.clave, calcularHuellaIntento(SECRETO, email, ip)));
  return fila;
}

/** Inicio de sesión con una contraseña incorrecta, que debe responder `401`. */
async function fallar(app: FastifyInstance, email: string, ip: string, veces = 1) {
  for (let i = 0; i < veces; i++) {
    const respuesta = await iniciarSesion(app, email, CLAVE_INCORRECTA, ip);
    expect(respuesta.statusCode, `fallo ${i + 1}`).toBe(401);
  }
}

/** Comprueba el `429` del límite: formato uniforme, mensaje de la spec y sin sesión. */
function esperarDemasiadosIntentos(respuesta: LightMyRequestResponse) {
  expect(respuesta.statusCode).toBe(429);
  expect(respuesta.json()).toEqual({
    error: {
      codigo: 'DEMASIADOS_INTENTOS',
      mensaje: MENSAJE_DEMASIADOS_INTENTOS,
      idPeticion: respuesta.headers['x-request-id'],
    },
  });
  expect(RespuestaError.safeParse(respuesta.json()).success).toBe(true);
  expect(buscarSetCookieSesion(respuesta)).toBeUndefined();
}

/** Parte del email antes de la arroba, en minúsculas: tampoco debe aparecer suelta. */
function parteLocal(email: string): string {
  return email.slice(0, email.indexOf('@')).toLowerCase();
}

/** Veces que Better Auth ha comprobado una contraseña y ha fallado (su aviso "Invalid password"). */
function contarClavesComprobadas(registros: () => Registro[]): number {
  return registros().filter((r) => r.origen === 'better-auth' && r.msg === 'Invalid password')
    .length;
}

describe('RF-F01-02 · límite de intentos de inicio de sesión', () => {
  test('CA-F01-02.3: tras 5 fallos, el 6.º intento con la contraseña correcta recibe 429 "Demasiados intentos" sin comprobar la contraseña', async () => {
    const { app, registros } = crearApp();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);

    await fallar(app, email, ip, MAXIMO_FALLOS);
    const sexto = await iniciarSesion(app, email, CLAVE_ANA, ip);

    esperarDemasiadosIntentos(sexto);
    // Better Auth solo ha comprobado las 5 contraseñas incorrectas: la 6.ª no ha llegado a comprobarse.
    expect(contarClavesComprobadas(registros)).toBe(MAXIMO_FALLOS);
    expect(await obtenerFila(email, ip)).toMatchObject({ fallos: MAXIMO_FALLOS });
  });

  test('CA-F01-02.3: sigue bloqueado 15 min − 1 ms después del 5.º fallo y a los 15 min exactos se inicia sesión', async () => {
    const { app, reloj } = crearApp();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);
    await fallar(app, email, ip, MAXIMO_FALLOS);

    reloj.fijar(DURACION_BLOQUEO_MS - 1);
    esperarDemasiadosIntentos(await iniciarSesion(app, email, CLAVE_ANA, ip));

    reloj.fijar(DURACION_BLOQUEO_MS);
    const respuesta = await iniciarSesion(app, email, CLAVE_ANA, ip);
    expect(respuesta.statusCode).toBe(200);
    expect(buscarSetCookieSesion(respuesta)).toBeDefined();
    expect(await obtenerFila(email, ip)).toBeUndefined();
  });

  test('CA-F01-02.3: los intentos rechazados durante el bloqueo no lo alargan', async () => {
    const { app, reloj } = crearApp();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);
    await fallar(app, email, ip, MAXIMO_FALLOS);
    const bloqueo = (await obtenerFila(email, ip))?.bloqueadoHasta;

    reloj.fijar(10 * MINUTO_MS);
    esperarDemasiadosIntentos(await iniciarSesion(app, email, CLAVE_INCORRECTA, ip));
    esperarDemasiadosIntentos(await iniciarSesion(app, email, CLAVE_ANA, ip));
    expect((await obtenerFila(email, ip))?.bloqueadoHasta).toEqual(bloqueo);

    reloj.fijar(DURACION_BLOQUEO_MS);
    expect((await iniciarSesion(app, email, CLAVE_ANA, ip)).statusCode).toBe(200);
  });

  test('CA-F01-02.3: Ana@…, " ana@… " y ANA@… comparten contador porque la huella usa el email normalizado', async () => {
    const { app, registros } = crearApp();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);
    const variantes = [
      `A${email.slice(1)}`,
      `  ${email}  `,
      email.toUpperCase(),
      email.replace('@ejemplo.es', '@Ejemplo.ES'),
      ` ${email.toUpperCase()}`,
    ];
    for (const variante of variantes) expect(variante).not.toBe(email);

    for (const variante of variantes) await fallar(app, variante, ip);

    esperarDemasiadosIntentos(await iniciarSesion(app, email, CLAVE_ANA, ip));
    expect(contarClavesComprobadas(registros)).toBe(MAXIMO_FALLOS);
  });

  test('CA-F01-02.4: tras 4 fallos, el 5.º intento con la contraseña correcta inicia sesión y el contador vuelve a empezar', async () => {
    const { app } = crearApp();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);
    await fallar(app, email, ip, MAXIMO_FALLOS - 1);
    expect(await obtenerFila(email, ip)).toMatchObject({ fallos: MAXIMO_FALLOS - 1 });

    const quinto = await iniciarSesion(app, email, CLAVE_ANA, ip);

    expect(quinto.statusCode).toBe(200);
    expect(buscarSetCookieSesion(quinto)).toBeDefined();
    expect(await obtenerFila(email, ip)).toBeUndefined();
    // Al acertar se borran los fallos: otros 4 no bloquean.
    await fallar(app, email, ip, MAXIMO_FALLOS - 1);
    expect((await iniciarSesion(app, email, CLAVE_ANA, ip)).statusCode).toBe(200);
  });

  test('CA-F01-02.5: bloqueada una IP, Ana entra desde otra y otro usuario entra desde la misma', async () => {
    const { app } = crearApp();
    const ip = nuevaIp();
    const otraIp = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);
    const emailBea = nuevoEmail('bea');
    const registroBea = await registrar(
      app,
      { email: emailBea, name: 'Bea', password: CLAVE_ANA },
      otraIp,
    );
    expect(registroBea.statusCode).toBe(200);
    await fallar(app, email, ip, MAXIMO_FALLOS);
    esperarDemasiadosIntentos(await iniciarSesion(app, email, CLAVE_ANA, ip));

    const desdeOtraIp = await iniciarSesion(app, email, CLAVE_ANA, otraIp);
    const beaDesdeLaMismaIp = await iniciarSesion(app, emailBea, CLAVE_ANA, ip);

    expect(desdeOtraIp.statusCode).toBe(200);
    expect(beaDesdeLaMismaIp.statusCode).toBe(200);
  });

  test('CA-F01-02.6: con el 1.er fallo hace 15 min − 1 ms, el 5.º fallo todavía bloquea', async () => {
    const { app, reloj } = crearApp();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);
    await fallar(app, email, ip, MAXIMO_FALLOS - 1);

    reloj.fijar(DURACION_VENTANA_MS - 1);
    await fallar(app, email, ip);

    expect(await obtenerFila(email, ip)).toMatchObject({ fallos: MAXIMO_FALLOS });
    esperarDemasiadosIntentos(await iniciarSesion(app, email, CLAVE_ANA, ip));
  });

  test('CA-F01-02.6: con el 1.er fallo hace 15 min exactos, el 5.º fallo abre una ventana nueva (fallos = 1) y no bloquea', async () => {
    const { app, reloj } = crearApp();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);
    await fallar(app, email, ip, MAXIMO_FALLOS - 1);

    reloj.fijar(DURACION_VENTANA_MS);
    await fallar(app, email, ip);

    expect(await obtenerFila(email, ip)).toMatchObject({
      fallos: 1,
      primerFallo: reloj.ahora(),
      bloqueadoHasta: null,
    });
    expect((await iniciarSesion(app, email, CLAVE_ANA, ip)).statusCode).toBe(200);
  });

  test('CA-F01-02.3 (C-06): 4 fallos simultáneos se cuentan todos y el 5.º bloquea', async () => {
    const { app } = crearApp();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);

    const simultaneos = await Promise.all(
      Array.from({ length: MAXIMO_FALLOS - 1 }, () =>
        iniciarSesion(app, email, CLAVE_INCORRECTA, ip),
      ),
    );

    expect(simultaneos.map((r) => r.statusCode)).toEqual([401, 401, 401, 401]);
    expect(await obtenerFila(email, ip)).toMatchObject({
      fallos: MAXIMO_FALLOS - 1,
      bloqueadoHasta: null,
    });
    await fallar(app, email, ip);
    esperarDemasiadosIntentos(await iniciarSesion(app, email, CLAVE_ANA, ip));
  });

  test('CA-F01-02.3 (C-06): de 8 intentos simultáneos solo se comprueban 5 contraseñas; los otros 3 reciben 429', async () => {
    const { app, registros } = crearApp();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);

    const simultaneos = await Promise.all(
      Array.from({ length: 8 }, () => iniciarSesion(app, email, CLAVE_INCORRECTA, ip)),
    );

    const codigos = simultaneos.map((r) => r.statusCode).sort();
    expect(codigos).toEqual([401, 401, 401, 401, 401, 429, 429, 429]);
    for (const respuesta of simultaneos.filter((r) => r.statusCode === 429)) {
      esperarDemasiadosIntentos(respuesta);
    }
    expect(contarClavesComprobadas(registros)).toBe(MAXIMO_FALLOS);
    const fila = await obtenerFila(email, ip);
    expect(fila).toMatchObject({ fallos: MAXIMO_FALLOS });
    expect(fila?.bloqueadoHasta).not.toBeNull();
  });

  test('CA-F01-02.3 (C-06): los intentos desde otro origen o con una contraseña de más de 256 unidades no cuentan como fallo', async () => {
    const { app } = crearApp();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);

    for (let i = 0; i < MAXIMO_FALLOS + 1; i++) {
      const otroOrigen = await app.inject({
        method: 'POST',
        url: RUTA_INICIO_SESION,
        headers: { origin: OTRO_ORIGEN, 'x-forwarded-for': ip },
        payload: { email, password: CLAVE_INCORRECTA },
      });
      expect(otroOrigen.statusCode, 'otro origen').toBe(403);
      const claveLarga = await iniciarSesion(app, email, 'x'.repeat(257), ip);
      expect(claveLarga.statusCode, 'contraseña de 257 unidades').toBe(400);
    }

    expect(await obtenerFila(email, ip)).toBeUndefined();
    expect((await iniciarSesion(app, email, CLAVE_ANA, ip)).statusCode).toBe(200);
  });

  test('CA-F01-02.3 (C-05): sin IP conocida, dos peticiones comparten el contador del email; con IP no les afecta; un solo aviso sin el email', async () => {
    // Por la API no se puede probar: con NODE_ENV=test, Better Auth da 127.0.0.1 cuando no hay una IP fiable.
    const reloj = crearReloj();
    const avisos: unknown[][] = [];
    const limite = crearLimiteInicioSesion({
      conexion,
      secreto: SECRETO,
      log: { warn: (...argumentos: unknown[]) => void avisos.push(argumentos) },
      ahora: reloj.ahora,
    });
    const email = nuevoEmail();
    const ip = nuevaIp();

    // Fallos que llegan, alternando, desde dos conexiones sin IP conocida.
    for (let i = 0; i < MAXIMO_FALLOS; i++) {
      expect(await limite.anotarIntento(i % 2 === 0 ? email : email.toUpperCase(), null)).toEqual({
        esPermitido: true,
      });
      await limite.confirmarFallo(email, null);
    }

    expect(await limite.anotarIntento(email, null)).toEqual({ esPermitido: false });
    expect(await obtenerFila(email, null)).toMatchObject({ fallos: MAXIMO_FALLOS });
    expect(await limite.anotarIntento(email, ip)).toEqual({ esPermitido: true });
    expect(avisos).toHaveLength(1);
    expect(JSON.stringify(avisos).toLowerCase()).not.toContain(email.toLowerCase());
  });
});

describe('D-F01-03 · campos admitidos en el inicio de sesión', () => {
  /** Inicio de sesión con la contraseña correcta y campos de más. */
  function iniciarConCampos(
    app: FastifyInstance,
    email: string,
    extra: Record<string, unknown>,
    ip: string,
  ) {
    return app.inject({
      method: 'POST',
      url: RUTA_INICIO_SESION,
      headers: { origin: ORIGEN_WEB, 'x-forwarded-for': ip },
      payload: { email, password: CLAVE_ANA, ...extra },
    });
  }

  /** Comprueba el `400` con el formato uniforme y sin cookie de sesión. */
  function esperarPeticionNoValida(respuesta: LightMyRequestResponse) {
    expect(respuesta.statusCode).toBe(400);
    expect(respuesta.json()).toEqual({
      error: {
        codigo: 'PETICION_NO_VALIDA',
        mensaje: 'Petición no válida',
        idPeticion: respuesta.headers['x-request-id'],
      },
    });
    expect(buscarSetCookieSesion(respuesta)).toBeUndefined();
  }

  function contarSesiones(idUsuario: string): Promise<number> {
    return conexion.bd.$count(session, eq(session.userId, idUsuario));
  }

  test.each([
    ['rememberMe: false', { rememberMe: false }],
    ['callbackURL', { callbackURL: '/perfil' }],
  ])(
    'D-F01-03: el inicio de sesión rechaza %s, sin cookie, sin sesión y sin anotar el intento',
    async (_caso, extra) => {
      const { app } = crearApp();
      const ip = nuevaIp();
      const { email, id } = await registrarAna(app, conexion, recursos, ip);
      const sesionesAntes = await contarSesiones(id);

      const respuesta = await iniciarConCampos(app, email, extra, ip);

      esperarPeticionNoValida(respuesta);
      expect(await contarSesiones(id)).toBe(sesionesAntes);
      expect(await obtenerFila(email, ip)).toBeUndefined();
    },
  );

  test('D-F01-03: un inicio de sesión con campos de más no cambia los fallos ya anotados', async () => {
    const { app } = crearApp();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);
    await fallar(app, email, ip);

    const respuesta = await iniciarConCampos(app, email, { rememberMe: false }, ip);

    esperarPeticionNoValida(respuesta);
    expect(await obtenerFila(email, ip)).toMatchObject({ fallos: 1 });
  });
});

describe('RNF-F01-05 · logs y tabla sin el email', () => {
  test('CA-RNF-F01-05.1 (inicio de sesión): el fallido y el bloqueado quedan en el log con idPeticion y sin email; ningún log lleva contraseña, cookie ni token', async () => {
    // El registro se hace en otra app: este log solo tiene los inicios de sesión.
    const { app: appRegistro } = crearApp();
    const ip = nuevaIp();
    const { email } = await registrarAna(appRegistro, conexion, recursos, ip);
    const { app, lineas, registros } = crearApp();

    const correcto = await iniciarSesion(app, email, CLAVE_ANA, ip);
    const fallido = await iniciarSesion(app, email, CLAVE_INCORRECTA, ip);
    await fallar(app, email, ip, MAXIMO_FALLOS - 1);
    const bloqueado = await iniciarSesion(app, email, CLAVE_ANA, ip);

    expect(correcto.statusCode).toBe(200);
    expect(fallido.statusCode).toBe(401);
    expect(bloqueado.statusCode).toBe(429);
    await vi.waitFor(() =>
      expect(registros().filter((r) => r.msg === 'peticion atendida')).toHaveLength(
        MAXIMO_FALLOS + 2,
      ),
    );
    const eventos = registros().filter((r) => r.msg === 'peticion de autenticacion rechazada');
    expect(eventos).toContainEqual(
      expect.objectContaining({
        codigo: 'CREDENCIALES_INCORRECTAS',
        idPeticion: fallido.headers['x-request-id'],
      }),
    );
    expect(eventos).toContainEqual(
      expect.objectContaining({
        codigo: 'DEMASIADOS_INTENTOS',
        idPeticion: bloqueado.headers['x-request-id'],
      }),
    );
    const valorCookie = obtenerCookieSesion(correcto).slice(`${NOMBRE_COOKIE_SESION}=`.length);
    const log = lineas.join('');
    for (const secreto of [CLAVE_ANA, CLAVE_INCORRECTA, valorCookie, obtenerToken(correcto)]) {
      expect(log).not.toContain(secreto);
    }
    expect(log.toLowerCase()).not.toContain(email.toLowerCase());
    expect(log.toLowerCase()).not.toContain(parteLocal(email));
  });

  test('CA-RNF-F01-05.1: la tabla guarda la huella HMAC (64 caracteres hexadecimales) y ninguna fila contiene el email', async () => {
    const { app } = crearApp();
    const ip = nuevaIp();
    const { email } = await registrarAna(app, conexion, recursos, ip);

    await fallar(app, email, ip);

    const fila = await obtenerFila(email, ip);
    expect(fila?.clave).toMatch(/^[0-9a-f]{64}$/);
    expect(fila?.clave).toBe(calcularHuellaIntento(SECRETO, email, ip));
    const todas = await conexion.bd.select().from(intentoInicioSesion);
    const contenido = JSON.stringify(todas).toLowerCase();
    expect(contenido).not.toContain(email.toLowerCase());
    expect(contenido).not.toContain(parteLocal(email));
  });
});
