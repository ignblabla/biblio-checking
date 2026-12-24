import { randomUUID } from 'node:crypto';
import {
  MENSAJE_CLAVE_CORTA,
  MENSAJE_CLAVE_LARGA,
  MENSAJE_EMAIL_NO_VALIDO,
  MENSAJE_NOMBRE_LARGO,
  MENSAJE_NOMBRE_VACIO,
} from 'compartido/cuentas';
import { RespuestaError } from 'compartido/errores';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { crearConexionBd, type ConexionBd } from '../bd/conexion.ts';
import { account, rateLimit, user } from '../bd/esquema.ts';
import { RUTA_ADMINISTRACION } from '../modulos/administracion/ruta.ts';
import {
  asignarBiblioteca,
  buscarSetCookieSesion,
  crearRecursosDePrueba,
  enviarConSesion,
  HORA_MS,
  iniciarSesion,
  MINUTO_MS,
  NOMBRE_COOKIE_SESION,
  obtenerCookieSesion,
  obtenerSesion,
  obtenerToken,
  registrar,
  RUTA_ACTUALIZAR_USUARIO,
  RUTA_CIERRE_SESION,
  RUTA_SESION,
} from '../pruebas/auth-de-prueba.ts';
import { URL_BD_LOCAL } from '../pruebas/config-de-prueba.ts';

const CLAVE_VALIDA = 'una clave valida y larga';

let conexion: ConexionBd;
/** Apps, emails e IP que crean los tests de este archivo: se limpian al terminar cada uno. */
const recursos = crearRecursosDePrueba();
const { crearAppDePrueba, nuevaIp, nuevoEmail } = recursos;

beforeAll(() => {
  conexion = crearConexionBd(URL_BD_LOCAL);
});

afterEach(async () => {
  await recursos.limpiar(conexion);
});

afterAll(async () => {
  await conexion.pool.end();
});

async function cuentasConEmail(email: string) {
  return conexion.bd.select().from(user).where(eq(user.email, email.trim().toLowerCase()));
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
    const ip = nuevaIp();

    const respuesta = await registrar(app, { email, name: 'Ana', password: CLAVE_VALIDA }, ip);

    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toMatchObject({ user: { name: 'Ana', rol: 'estudiante' } });
    expect(await obtenerSesion(app, obtenerCookieSesion(respuesta), ip)).toMatchObject({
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

  test.each([
    ['image', 'https://otro-sitio.example/foto.png'],
    ['image', null],
    ['callbackURL', '/perfil'],
    ['rememberMe', false],
    ['esDemo', true],
    ['campoDesconocido', 'x'],
  ])(
    'D-F01-03: el registro rechaza %s = %s, solo o junto a rol, sin crear la cuenta',
    async (campo, valor) => {
      const { app } = crearAppDePrueba();
      const ip = nuevaIp();
      const email = nuevoEmail();
      const datos = { email, name: 'Ana', password: CLAVE_VALIDA, [campo]: valor };

      for (const cuerpo of [datos, { ...datos, rol: 'administrador' }]) {
        const respuesta = await registrar(app, cuerpo, ip);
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

      expect(await cuentasConEmail(email)).toHaveLength(0);
    },
  );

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

describe('CA-F01-01.9 · reinicio del límite de registros', () => {
  /**
   * Mayor que el tiempo máximo de un test de Vitest (5 s): si una petición tardara tanto como para cumplir la hora, el
   * test ya habría fallado por tiempo.
   */
  const MARGEN_MS = 10 * 1000;

  /** Fila del contador de registros de una IP: la clave es la de Better Auth. */
  const esContadorDe = (ip: string) => eq(rateLimit.key, `${ip}|/sign-up/email`);

  /** Mueve a hace `haceMs` el último intento admitido desde la IP (plan de F01, §8). Devuelve la hora guardada. */
  async function moverUltimoIntento(ip: string, haceMs: number): Promise<number> {
    // El mismo reloj que usa la librería, no el de la BD.
    const lastRequest = Date.now() - haceMs;
    const filas = await conexion.bd
      .update(rateLimit)
      .set({ lastRequest })
      .where(esContadorDe(ip))
      .returning();
    expect(filas).toHaveLength(1);
    return lastRequest;
  }

  test('CA-F01-01.9: con menos de una hora entre intentos, el 11.º se rechaza hasta que pasa una hora desde el 10.º', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    // Un intento cada 50 minutos: del primero al décimo pasan más de 7 horas.
    for (let intento = 1; intento <= 10; intento += 1) {
      if (intento > 1) await moverUltimoIntento(ip, 50 * MINUTO_MS);
      const admitido = await registrar(app, { email: 'mal', name: 'Ana', password: 'corta' }, ip);
      expect(admitido.statusCode, `intento ${intento}`).toBe(400);
    }
    const datos = { email: nuevoEmail(), name: 'Ana', password: CLAVE_VALIDA };

    const ultimoAdmitido = await moverUltimoIntento(ip, HORA_MS - MARGEN_MS);
    const rechazado = await registrar(app, datos, ip);

    expect(rechazado.statusCode).toBe(429);
    expect(rechazado.json()).toEqual({
      error: {
        codigo: 'DEMASIADOS_INTENTOS',
        mensaje: 'Demasiados intentos. Vuelve a intentarlo más tarde',
        idPeticion: rechazado.headers['x-request-id'],
      },
    });
    expect(await cuentasConEmail(datos.email)).toHaveLength(0);
    // El rechazado no alarga la espera (C-22).
    expect(
      await conexion.bd
        .select({ lastRequest: rateLimit.lastRequest })
        .from(rateLimit)
        .where(esContadorDe(ip)),
    ).toEqual([{ lastRequest: ultimoAdmitido }]);

    // Una hora exacta, sin margen: lo que tarde la petición solo puede sumar.
    await moverUltimoIntento(ip, HORA_MS);
    const procesado = await registrar(app, datos, ip);

    expect(procesado.statusCode).toBe(200);
    expect(await cuentasConEmail(datos.email)).toHaveLength(1);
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
    const ip = nuevaIp();
    const clave = 'una contraseña larga';

    const respuesta = await registrar(app, { email, name: 'Ana', password: clave }, ip);
    expect(respuesta.statusCode).toBe(200);
    const sesion = await app.inject({
      method: 'GET',
      url: RUTA_SESION,
      headers: { cookie: obtenerCookieSesion(respuesta), 'x-forwarded-for': ip },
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

  describe('CA-RNF-F01-01.1 · las demás rutas', () => {
    const CLAVE = 'una contraseña larga';
    const RUTA_ECO = '/api/prueba-eco';

    /** La búsqueda de los dos tests, también en su control. */
    const contieneClave = (texto: string) => texto.includes(CLAVE);

    /** App con una cuenta registrada con `CLAVE` y una ruta que la filtra a propósito, en la respuesta y en el log. */
    async function crearAppConCuenta() {
      const { app, lineas, registros } = crearAppDePrueba();
      app.post(RUTA_ECO, async (request) => {
        request.log.info({ cuerpo: request.body }, 'eco de prueba');
        return request.body;
      });
      const email = nuevoEmail();
      const ip = nuevaIp();
      const registro = await registrar(app, { email, name: 'Ana', password: CLAVE }, ip);
      expect(registro.statusCode).toBe(200);
      return { app, lineas, registros, email, ip, cookie: obtenerCookieSesion(registro) };
    }

    function pedirEco(app: FastifyInstance) {
      return app.inject({ method: 'POST', url: RUTA_ECO, payload: { password: CLAVE } });
    }

    test('CA-RNF-F01-01.1: la contraseña no aparece en las respuestas correctas del inicio de sesión y del cambio de nombre', async () => {
      const { app, email, ip, cookie } = await crearAppConCuenta();

      const inicio = await iniciarSesion(app, email, CLAVE, ip);
      const cambio = await enviarConSesion(
        app,
        RUTA_ACTUALIZAR_USUARIO,
        cookie,
        { name: 'Ana María' },
        ip,
      );

      expect(inicio.statusCode).toBe(200);
      expect(contieneClave(inicio.body), 'inicio de sesión').toBe(false);
      expect(cambio.statusCode).toBe(200);
      expect(contieneClave(cambio.body), 'cambio de nombre').toBe(false);

      // Control: la misma búsqueda la encuentra en una respuesta que sí la lleva.
      expect(contieneClave((await pedirEco(app)).body)).toBe(true);
    });

    test('CA-RNF-F01-01.1: la contraseña no aparece en el log del cierre de sesión, del cambio de nombre ni de la administración', async () => {
      const { app, lineas, registros, email, ip, cookie } = await crearAppConCuenta();
      const [cuenta] = await conexion.bd
        .update(user)
        .set({ rol: 'administrador' })
        .where(eq(user.email, email))
        .returning();
      if (cuenta === undefined) throw new Error('no se ha creado la cuenta');
      const central = await recursos.crearBiblioteca(conexion, 'Central');
      await asignarBiblioteca(conexion, cuenta.id, central.id);
      const consultar = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });

      const rutaLista = `${RUTA_ADMINISTRACION}/bibliotecas`;
      const rutaDetalle = `${rutaLista}/${central.id}`;
      const respuestas = [
        {
          ruta: RUTA_ACTUALIZAR_USUARIO,
          respuesta: await enviarConSesion(
            app,
            RUTA_ACTUALIZAR_USUARIO,
            cookie,
            { name: 'Ana María' },
            ip,
          ),
        },
        { ruta: rutaLista, respuesta: await consultar(rutaLista) },
        { ruta: rutaDetalle, respuesta: await consultar(rutaDetalle) },
        // La última: después, la cookie ya no vale.
        {
          ruta: RUTA_CIERRE_SESION,
          respuesta: await enviarConSesion(app, RUTA_CIERRE_SESION, cookie, {}, ip),
        },
      ];

      for (const { ruta, respuesta } of respuestas) {
        expect(respuesta.statusCode, ruta).toBe(200);
        // El log de esta petición ya se ha escrito: la búsqueda de después lo incluye.
        await vi.waitFor(() =>
          expect(registros()).toContainEqual(
            expect.objectContaining({
              msg: 'peticion atendida',
              ruta,
              idPeticion: respuesta.headers['x-request-id'],
            }),
          ),
        );
      }
      expect(contieneClave(lineas.join(''))).toBe(false);

      // Control: la misma búsqueda, en el mismo log, la encuentra cuando una ruta sí la escribe.
      await pedirEco(app);
      expect(contieneClave(lineas.join(''))).toBe(true);
    });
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
    const token = obtenerToken(respuesta);
    await vi.waitFor(() =>
      expect(registros().some((r) => r.msg === 'peticion atendida')).toBe(true),
    );
    const log = lineas.join('');
    for (const secreto of [clave, valorCookie, token]) {
      expect(log).not.toContain(secreto);
    }
  });
});
