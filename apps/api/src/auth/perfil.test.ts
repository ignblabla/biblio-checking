import {
  MENSAJE_CLAVE_ACTUAL_VACIA,
  MENSAJE_CLAVE_CORTA,
  MENSAJE_CLAVE_LARGA,
  MENSAJE_NOMBRE_LARGO,
  MENSAJE_NOMBRE_VACIO,
} from 'compartido/cuentas';
import { RespuestaError } from 'compartido/errores';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { crearConexionBd, type ConexionBd } from '../bd/conexion.ts';
import { user } from '../bd/esquema.ts';
import {
  CLAVE_ANA,
  crearRecursosDePrueba,
  enviarConSesion,
  iniciarSesion,
  iniciarSesionAna,
  obtenerCookieSesion,
  obtenerSesion,
  registrarAna,
  RUTA_ACTUALIZAR_USUARIO,
  RUTA_CAMBIO_CLAVE,
} from '../pruebas/auth-de-prueba.ts';
import { ORIGEN_WEB, URL_BD_LOCAL } from '../pruebas/config-de-prueba.ts';

const CLAVE_NUEVA = 'la clave nueva de Ana para los tests';
const CLAVE_INCORRECTA = 'una clave que no es la de Ana';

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

function cambiarNombre(
  app: FastifyInstance,
  cookie: string,
  cuerpo: Record<string, unknown>,
  ip: string,
) {
  return enviarConSesion(app, RUTA_ACTUALIZAR_USUARIO, cookie, cuerpo, ip);
}

function cambiarClave(
  app: FastifyInstance,
  cookie: string,
  claves: { actual: string; nueva: string },
  ip: string,
  extra: Record<string, unknown> = {},
) {
  return enviarConSesion(
    app,
    RUTA_CAMBIO_CLAVE,
    cookie,
    { currentPassword: claves.actual, newPassword: claves.nueva, ...extra },
    ip,
  );
}

/** Fila completa de `user`: sirve para comprobar que un cambio rechazado no ha tocado nada. */
async function obtenerCuenta(idUsuario: string) {
  const [cuenta] = await conexion.bd.select().from(user).where(eq(user.id, idUsuario));
  if (cuenta === undefined) throw new Error('no existe la cuenta');
  return cuenta;
}

function comprobarError(
  respuesta: LightMyRequestResponse,
  estado: number,
  error: Record<string, unknown>,
): void {
  expect(respuesta.statusCode).toBe(estado);
  expect(respuesta.json()).toEqual({
    error: { ...error, idPeticion: respuesta.headers['x-request-id'] },
  });
  expect(RespuestaError.safeParse(respuesta.json()).success).toBe(true);
}

function comprobarDatosNoValidos(
  respuesta: LightMyRequestResponse,
  campos: Array<{ campo: string; mensaje: string }>,
): void {
  comprobarError(respuesta, 400, {
    codigo: 'DATOS_NO_VALIDOS',
    mensaje: 'Revisa los datos marcados',
    campos,
  });
}

describe('RF-F01-04 · ver el perfil y cambiar el nombre', () => {
  test('CA-F01-04.1: la sesión devuelve el email, el nombre y el rol estudiante', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, conexion, recursos, ip);

    expect(await obtenerSesion(app, ana.cookie, ip)).toMatchObject({
      user: { email: ana.email, name: 'Ana', rol: 'estudiante' },
    });
  });

  test('CA-F01-04.2: cambia el nombre a "Ana María", recortado, y se ve en todas sus sesiones', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, conexion, recursos, ip);
    const otraSesion = obtenerCookieSesion(await iniciarSesion(app, ana.email, CLAVE_ANA, ip));

    const respuesta = await cambiarNombre(app, ana.cookie, { name: '  Ana María  ' }, ip);

    expect(respuesta.statusCode).toBe(200);
    expect((await obtenerCuenta(ana.id)).name).toBe('Ana María');
    for (const cookie of [ana.cookie, otraSesion]) {
      expect(await obtenerSesion(app, cookie, ip)).toMatchObject({ user: { name: 'Ana María' } });
    }
  });

  test.each([
    ['vacío', { name: '' }, MENSAJE_NOMBRE_VACIO],
    ['con solo espacios', { name: '   ' }, MENSAJE_NOMBRE_VACIO],
    ['ausente', {}, MENSAJE_NOMBRE_VACIO],
    ['de 101 caracteres', { name: 'n'.repeat(101) }, MENSAJE_NOMBRE_LARGO],
  ])('CA-F01-04.2: rechaza un nombre %s, como en el registro', async (_caso, cuerpo, mensaje) => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, conexion, recursos, ip);
    const cuentaAntes = await obtenerCuenta(ana.id);

    const respuesta = await cambiarNombre(app, ana.cookie, cuerpo, ip);

    comprobarDatosNoValidos(respuesta, [{ campo: 'nombre', mensaje }]);
    expect(await obtenerCuenta(ana.id)).toEqual(cuentaAntes);
  });

  test('CA-F01-04.2: acepta un nombre de 100 caracteres', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, conexion, recursos, ip);

    const respuesta = await cambiarNombre(app, ana.cookie, { name: 'n'.repeat(100) }, ip);

    expect(respuesta.statusCode).toBe(200);
    expect((await obtenerCuenta(ana.id)).name).toBe('n'.repeat(100));
  });

  test.each([
    ['image', 'https://otro-sitio.example/foto.png'],
    ['image', null],
    ['email', 'otro@ejemplo.es'],
    ['rol', 'administrador'],
    ['esDemo', true],
    ['esDemo', false],
  ])(
    'CA-F01-04.2: solo se puede cambiar el nombre: rechaza %s = %s, solo o junto a un nombre válido',
    async (campo, valor) => {
      const { app } = crearAppDePrueba();
      const ip = nuevaIp();
      const ana = await registrarAna(app, conexion, recursos, ip);
      const cuentaAntes = await obtenerCuenta(ana.id);

      for (const cuerpo of [{ [campo]: valor }, { name: 'Ana María', [campo]: valor }]) {
        const respuesta = await cambiarNombre(app, ana.cookie, cuerpo, ip);
        comprobarError(respuesta, 400, {
          codigo: 'PETICION_NO_VALIDA',
          mensaje: 'Petición no válida',
        });
      }

      expect(await obtenerCuenta(ana.id)).toEqual(cuentaAntes);
    },
  );
});

describe('RF-F01-04 · cambiar la contraseña', () => {
  test.each([
    ['sin revokeOtherSessions', {}],
    ['aunque el cliente envíe revokeOtherSessions: false', { revokeOtherSessions: false }],
  ])(
    'CA-F01-04.3: vale la contraseña nueva y no la anterior, se cierra la otra sesión y sigue la actual (%s)',
    async (_caso, extra) => {
      const { app } = crearAppDePrueba();
      const ip = nuevaIp();
      const ana = await registrarAna(app, conexion, recursos, ip);
      const otraSesion = obtenerCookieSesion(await iniciarSesion(app, ana.email, CLAVE_ANA, ip));
      expect(await obtenerSesion(app, otraSesion, ip)).toMatchObject({ user: { name: 'Ana' } });

      const respuesta = await cambiarClave(
        app,
        ana.cookie,
        { actual: CLAVE_ANA, nueva: CLAVE_NUEVA },
        ip,
        extra,
      );

      expect(respuesta.statusCode).toBe(200);
      // El navegador que la cambió recibe una cookie nueva y sigue con la sesión iniciada.
      expect(await obtenerSesion(app, obtenerCookieSesion(respuesta), ip)).toMatchObject({
        user: { email: ana.email },
      });
      // Una copia robada de la cookie anterior tampoco sirve.
      expect(await obtenerSesion(app, ana.cookie, ip)).toBeNull();
      expect(await obtenerSesion(app, otraSesion, ip)).toBeNull();
      expect((await iniciarSesion(app, ana.email, CLAVE_ANA, ip)).statusCode).toBe(401);
      expect((await iniciarSesion(app, ana.email, CLAVE_NUEVA, ip)).statusCode).toBe(200);
    },
  );

  test('CA-F01-04.4: con la contraseña actual incorrecta se rechaza, la contraseña no cambia y las sesiones siguen', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, conexion, recursos, ip);
    const otraSesion = obtenerCookieSesion(await iniciarSesion(app, ana.email, CLAVE_ANA, ip));

    const respuesta = await cambiarClave(
      app,
      ana.cookie,
      { actual: CLAVE_INCORRECTA, nueva: CLAVE_NUEVA },
      ip,
    );

    comprobarError(respuesta, 400, {
      codigo: 'CLAVE_ACTUAL_INCORRECTA',
      mensaje: 'La contraseña actual no es correcta',
    });
    for (const cookie of [ana.cookie, otraSesion]) {
      expect(await obtenerSesion(app, cookie, ip)).toMatchObject({ user: { name: 'Ana' } });
    }
    expect((await iniciarSesion(app, ana.email, CLAVE_NUEVA, ip)).statusCode).toBe(401);
    expect((await iniciarSesion(app, ana.email, CLAVE_ANA, ip)).statusCode).toBe(200);
  });

  test.each([
    ['14 caracteres', 'a'.repeat(14), MENSAJE_CLAVE_CORTA],
    ['129 caracteres', 'a'.repeat(129), MENSAJE_CLAVE_LARGA],
    ['129 emojis', '😀'.repeat(129), MENSAJE_CLAVE_LARGA],
  ])(
    'CA-F01-04.5: rechaza una contraseña nueva de %s con el mismo motivo que en el registro',
    async (_caso, nueva, mensaje) => {
      const { app } = crearAppDePrueba();
      const ip = nuevaIp();
      const ana = await registrarAna(app, conexion, recursos, ip);

      const respuesta = await cambiarClave(app, ana.cookie, { actual: CLAVE_ANA, nueva }, ip);

      comprobarDatosNoValidos(respuesta, [{ campo: 'claveNueva', mensaje }]);
      expect((await iniciarSesion(app, ana.email, CLAVE_ANA, ip)).statusCode).toBe(200);
    },
  );

  test.each([
    ['15 caracteres', 'a'.repeat(15)],
    ['128 caracteres', 'a'.repeat(128)],
    ['128 emojis', '😀'.repeat(128)],
  ])('CA-F01-04.5: acepta una contraseña nueva de %s', async (_caso, nueva) => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, conexion, recursos, ip);

    const respuesta = await cambiarClave(app, ana.cookie, { actual: CLAVE_ANA, nueva }, ip);

    expect(respuesta.statusCode).toBe(200);
    expect((await iniciarSesion(app, ana.email, nueva, ip)).statusCode).toBe(200);
  });

  test('CA-F01-04.5: sin la contraseña actual, lo indica en su campo', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, conexion, recursos, ip);

    const respuesta = await cambiarClave(app, ana.cookie, { actual: '', nueva: CLAVE_NUEVA }, ip);

    comprobarDatosNoValidos(respuesta, [
      { campo: 'claveActual', mensaje: MENSAJE_CLAVE_ACTUAL_VACIA },
    ]);
  });

  test('D-F01-06: la cuarta petición de cambio de contraseña en 10 s se rechaza con 429, aunque sea correcta', async () => {
    const { app } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await registrarAna(app, conexion, recursos, ip);
    for (let intento = 1; intento <= 3; intento += 1) {
      const fallido = await cambiarClave(
        app,
        ana.cookie,
        { actual: CLAVE_INCORRECTA, nueva: CLAVE_NUEVA },
        ip,
      );
      expect(fallido.statusCode, `intento ${intento}`).toBe(400);
    }

    const cuarto = await cambiarClave(
      app,
      ana.cookie,
      { actual: CLAVE_ANA, nueva: CLAVE_NUEVA },
      ip,
    );

    comprobarError(cuarto, 429, {
      codigo: 'DEMASIADOS_INTENTOS',
      mensaje: 'Demasiados intentos. Vuelve a intentarlo más tarde',
    });
    expect((await iniciarSesion(app, ana.email, CLAVE_ANA, ip)).statusCode).toBe(200);
  });
});

describe('RF-F01-07 · las cuentas de demo no se pueden modificar', () => {
  test.each([
    ['nombre válido', RUTA_ACTUALIZAR_USUARIO, { name: 'Ana María' }],
    ['nombre no válido', RUTA_ACTUALIZAR_USUARIO, { name: '' }],
    ['campo no admitido', RUTA_ACTUALIZAR_USUARIO, { name: 'Ana María', image: 'x' }],
    [
      'contraseña válida',
      RUTA_CAMBIO_CLAVE,
      { currentPassword: CLAVE_ANA, newPassword: CLAVE_NUEVA },
    ],
    ['contraseña no válida', RUTA_CAMBIO_CLAVE, { currentPassword: '', newPassword: 'corta' }],
  ])(
    'CA-F01-07.2: rechaza el cambio en una cuenta de demo, no cambia nada y la sesión sigue (%s)',
    async (_caso, url, cuerpo) => {
      const { app } = crearAppDePrueba();
      const ip = nuevaIp();
      const ana = await registrarAna(app, conexion, recursos, ip);
      await conexion.bd.update(user).set({ esDemo: true }).where(eq(user.id, ana.id));
      const antes = await obtenerCuenta(ana.id);
      expect(antes.esDemo).toBe(true);

      const respuesta = await enviarConSesion(app, url, ana.cookie, cuerpo, ip);

      comprobarError(respuesta, 403, {
        codigo: 'CUENTA_DEMO',
        mensaje: 'Las cuentas de demo no se pueden modificar',
      });
      expect(await obtenerCuenta(ana.id)).toEqual(antes);
      expect(await obtenerSesion(app, ana.cookie, ip)).toMatchObject({ user: { name: 'Ana' } });
      expect((await iniciarSesion(app, ana.email, CLAVE_ANA, ip)).statusCode).toBe(200);
    },
  );
});

describe('RNF-F01-04 y RNF-F01-01 · sesión y contraseñas', () => {
  test.each([
    ['cambiar el nombre, datos válidos', RUTA_ACTUALIZAR_USUARIO, { name: 'Ana María' }],
    ['cambiar el nombre, datos no válidos', RUTA_ACTUALIZAR_USUARIO, { name: '', image: 'x' }],
    [
      'cambiar la contraseña, datos válidos',
      RUTA_CAMBIO_CLAVE,
      { currentPassword: CLAVE_ANA, newPassword: CLAVE_NUEVA },
    ],
    [
      'cambiar la contraseña, datos no válidos',
      RUTA_CAMBIO_CLAVE,
      { currentPassword: '', newPassword: 'corta' },
    ],
  ])('RNF-F01-04: sin sesión responde 401 NO_AUTENTICADO (%s)', async (_caso, url, cuerpo) => {
    const { app } = crearAppDePrueba();

    const respuesta = await app.inject({
      method: 'POST',
      url,
      headers: { origin: ORIGEN_WEB, 'x-forwarded-for': nuevaIp() },
      payload: cuerpo,
    });

    comprobarError(respuesta, 401, {
      codigo: 'NO_AUTENTICADO',
      mensaje: 'Inicia sesión para continuar',
    });
  });

  test('RNF-F01-01: el cambio de contraseña no deja la anterior ni la nueva en las respuestas ni en el log', async () => {
    const { app, lineas, registros } = crearAppDePrueba();
    const ip = nuevaIp();
    const ana = await iniciarSesionAna(app, conexion, recursos, ip);

    const rechazado = await cambiarClave(
      app,
      ana.cookie,
      { actual: CLAVE_INCORRECTA, nueva: CLAVE_NUEVA },
      ip,
    );
    const aceptado = await cambiarClave(
      app,
      ana.cookie,
      { actual: CLAVE_ANA, nueva: CLAVE_NUEVA },
      ip,
    );

    expect([rechazado.statusCode, aceptado.statusCode]).toEqual([400, 200]);
    await vi.waitFor(() =>
      expect(
        registros().filter((r) => r.msg === 'peticion atendida' && r.ruta === RUTA_CAMBIO_CLAVE),
      ).toHaveLength(2),
    );
    const salida = [rechazado.body, aceptado.body, ...lineas].join('\n');
    for (const clave of [CLAVE_ANA, CLAVE_INCORRECTA, CLAVE_NUEVA]) {
      expect(salida).not.toContain(clave);
    }
  });
});
