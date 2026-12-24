import { fastify } from 'fastify';
import { describe, expect, test } from 'vitest';
import { registrarErrores } from '../plugins/errores.ts';
import { ORIGEN_WEB } from '../pruebas/config-de-prueba.ts';
import { montarAuth, quitarTokenSesion, traducirErrorAuth } from './montar-auth.ts';

describe('RNF-F01-02 · token de sesión fuera del cuerpo (C-07, D-F01-10)', () => {
  const user = { id: 'u1', name: 'Ana' };

  test.each([
    ['token', { token: 'secreto', user }, { user }],
    [
      'session.token',
      { session: { id: 's1', token: 'secreto', expiresAt: 'x' }, user },
      { session: { id: 's1', expiresAt: 'x' }, user },
    ],
    [
      'token y session.token',
      { token: 'secreto', session: { id: 's1', token: 'secreto' } },
      { session: { id: 's1' } },
    ],
    ['nada si es null (sin sesión)', null, null],
    ['nada si no hay token', { status: true }, { status: true }],
  ])(
    'CA-RNF-F01-02.1: quitarTokenSesion quita %s y conserva lo demás',
    (_caso, cuerpo, esperado) => {
      expect(quitarTokenSesion(cuerpo)).toEqual(esperado);
    },
  );

  test('D-F01-10: una respuesta correcta que no es JSON se convierte en el 500 uniforme, sin su texto ni su cookie', async () => {
    const app = fastify();
    registrarErrores(app, false);
    const auth = {
      handler: async () =>
        new Response('token=secreto', { headers: { 'set-cookie': 'sesion=secreto' } }),
    };
    montarAuth(app, auth, ORIGEN_WEB);

    const respuesta = await app.inject({ method: 'GET', url: '/api/auth/get-session' });
    await app.close();

    expect(respuesta.statusCode).toBe(500);
    expect(respuesta.json()).toMatchObject({ error: { codigo: 'ERROR_INTERNO' } });
    expect(respuesta.body).not.toContain('secreto');
    expect(respuesta.headers['set-cookie']).toBeUndefined();
  });
});

describe('traducirErrorAuth (D-F01-10, Q-F01-04)', () => {
  test('D-F01-10: USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL se traduce a 409 EMAIL_YA_REGISTRADO', () => {
    expect(
      traducirErrorAuth(422, {
        code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL',
        message: 'User already exists. Use another email.',
      }),
    ).toEqual({
      estado: 409,
      codigo: 'EMAIL_YA_REGISTRADO',
      mensaje: 'Ya existe una cuenta con ese email',
    });
  });

  test('D-F01-10: INVALID_EMAIL_OR_PASSWORD se traduce a 401 CREDENCIALES_INCORRECTAS', () => {
    expect(
      traducirErrorAuth(401, {
        code: 'INVALID_EMAIL_OR_PASSWORD',
        message: 'Invalid email or password',
      }),
    ).toEqual({
      estado: 401,
      codigo: 'CREDENCIALES_INCORRECTAS',
      mensaje: 'Email o contraseña incorrectos',
    });
  });

  test('D-F01-10: INVALID_PASSWORD se traduce a 400 CLAVE_ACTUAL_INCORRECTA', () => {
    expect(
      traducirErrorAuth(400, { code: 'INVALID_PASSWORD', message: 'Invalid password' }),
    ).toEqual({
      estado: 400,
      codigo: 'CLAVE_ACTUAL_INCORRECTA',
      mensaje: 'La contraseña actual no es correcta',
    });
  });

  test('D-F01-10: UNAUTHORIZED se traduce a 401 NO_AUTENTICADO', () => {
    expect(traducirErrorAuth(401, { code: 'UNAUTHORIZED', message: 'Unauthorized' })).toEqual({
      estado: 401,
      codigo: 'NO_AUTENTICADO',
      mensaje: 'Inicia sesión para continuar',
    });
  });

  test('D-F01-10: un 429 sin código (limitador de Better Auth) se traduce a DEMASIADOS_INTENTOS', () => {
    expect(
      traducirErrorAuth(429, { message: 'Too many requests. Please try again later.' }),
    ).toEqual({
      estado: 429,
      codigo: 'DEMASIADOS_INTENTOS',
      mensaje: 'Demasiados intentos. Vuelve a intentarlo más tarde',
    });
  });

  test('D-F01-10: DATOS_NO_VALIDOS del hook propio pasa con sus campos', () => {
    const campos = [{ campo: 'clave', mensaje: 'Debe tener al menos 15 caracteres' }];
    expect(traducirErrorAuth(400, { code: 'DATOS_NO_VALIDOS', message: 'x', campos })).toEqual({
      estado: 400,
      codigo: 'DATOS_NO_VALIDOS',
      mensaje: 'Revisa los datos marcados',
      campos,
    });
  });

  test('D-F01-10: DATOS_NO_VALIDOS sin campos válidos sigue la regla general', () => {
    expect(traducirErrorAuth(400, { code: 'DATOS_NO_VALIDOS', campos: [] })).toEqual({
      estado: 400,
      codigo: 'PETICION_NO_VALIDA',
      mensaje: 'Petición no válida',
    });
  });

  test('D-F01-10: un código no previsto 4xx responde PETICION_NO_VALIDA con su código HTTP', () => {
    expect(traducirErrorAuth(403, { code: 'INVALID_ORIGIN', message: 'Invalid origin' })).toEqual({
      estado: 403,
      codigo: 'PETICION_NO_VALIDA',
      mensaje: 'Petición no válida',
    });
    expect(traducirErrorAuth(422, { code: 'FAILED_TO_CREATE_USER' })).toEqual({
      estado: 422,
      codigo: 'PETICION_NO_VALIDA',
      mensaje: 'Petición no válida',
    });
  });

  test('D-F01-10: un 5xx responde 500 ERROR_INTERNO', () => {
    for (const estado of [500, 502, 503]) {
      expect(traducirErrorAuth(estado, { code: 'FAILED_TO_CREATE_USER' })).toEqual({
        estado: 500,
        codigo: 'ERROR_INTERNO',
        mensaje: 'Error interno del servidor',
      });
    }
  });

  test('D-F01-10: un cuerpo vacío o que no es un objeto JSON sigue la regla general', () => {
    for (const cuerpo of [undefined, 'Not Found', null, ['x']]) {
      expect(traducirErrorAuth(404, cuerpo)).toEqual({
        estado: 404,
        codigo: 'PETICION_NO_VALIDA',
        mensaje: 'Petición no válida',
      });
      expect(traducirErrorAuth(500, cuerpo).codigo).toBe('ERROR_INTERNO');
    }
  });
});
