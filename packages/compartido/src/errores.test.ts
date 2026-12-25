import { expect, test } from 'vitest';
import { CodigoError, RespuestaError } from './errores.ts';

const idPeticion = '3f2b8c1e-9d4a-4e6b-8a7c-5d0e1f2a3b4c';
const campos = [{ campo: 'clave', mensaje: 'Debe tener al menos 15 caracteres' }];
const datosNoValidos = {
  error: { codigo: 'DATOS_NO_VALIDOS', mensaje: 'Revisa los datos marcados', idPeticion, campos },
};

function esValida(cuerpo: unknown): boolean {
  return RespuestaError.safeParse(cuerpo).success;
}

test('RNF-F00-07 · contrato: acepta los errores de F00 sin campos', () => {
  for (const [codigo, mensaje] of [
    ['NO_ENCONTRADO', 'Recurso no encontrado'],
    ['PETICION_NO_VALIDA', 'Petición no válida'],
    ['ERROR_INTERNO', 'Error interno del servidor'],
  ]) {
    const cuerpo = { error: { codigo, mensaje, idPeticion } };
    expect(RespuestaError.parse(cuerpo)).toEqual(cuerpo);
  }
});

test('D-F01-15 · contrato: acepta todos los códigos de F01 del plan §5', () => {
  expect(CodigoError.options).toEqual([
    'NO_ENCONTRADO',
    'PETICION_NO_VALIDA',
    'ERROR_INTERNO',
    'DATOS_NO_VALIDOS',
    'EMAIL_YA_REGISTRADO',
    'CREDENCIALES_INCORRECTAS',
    'CLAVE_ACTUAL_INCORRECTA',
    'NO_AUTENTICADO',
    'PROHIBIDO',
    'DEMASIADOS_INTENTOS',
    'CUENTA_DEMO',
    'SALA_REPETIDA',
    'LIMITE_SALAS',
    'PUESTO_REPETIDO',
  ]);
  for (const codigo of CodigoError.options.filter((c) => c !== 'DATOS_NO_VALIDOS')) {
    expect(esValida({ error: { codigo, mensaje: 'Mensaje', idPeticion } })).toBe(true);
  }
});

test('D-F01-10 · contrato: DATOS_NO_VALIDOS exige campos no vacía con campo y mensaje', () => {
  expect(RespuestaError.parse(datosNoValidos)).toEqual(datosNoValidos);
  const { codigo, mensaje } = datosNoValidos.error;
  expect(esValida({ error: { codigo, mensaje, idPeticion } })).toBe(false);
  expect(esValida({ error: { ...datosNoValidos.error, campos: [] } })).toBe(false);
  expect(esValida({ error: { ...datosNoValidos.error, campos: [{ campo: 'clave' }] } })).toBe(
    false,
  );
  expect(esValida({ error: { ...datosNoValidos.error, campos: [{ mensaje: 'x' }] } })).toBe(false);
  expect(
    esValida({ error: { ...datosNoValidos.error, campos: [{ campo: '', mensaje: 'x' }] } }),
  ).toBe(false);
  expect(
    esValida({ error: { ...datosNoValidos.error, campos: [{ ...campos[0], extra: 1 }] } }),
  ).toBe(false);
});

test('D-F01-10 · contrato: rechaza campos con un código distinto de DATOS_NO_VALIDOS', () => {
  for (const codigo of ['NO_ENCONTRADO', 'EMAIL_YA_REGISTRADO', 'PETICION_NO_VALIDA']) {
    expect(esValida({ error: { codigo, mensaje: 'Mensaje', idPeticion, campos } })).toBe(false);
  }
});

test('RNF-F00-07 · contrato: rechaza códigos desconocidos, campos que faltan y campos de más', () => {
  const base = { codigo: 'NO_ENCONTRADO', mensaje: 'Recurso no encontrado', idPeticion };
  expect(esValida({ error: { ...base, codigo: 'DESCONOCIDO' } })).toBe(false);
  expect(esValida({ error: { ...base, codigo: 'no_encontrado' } })).toBe(false);
  expect(esValida({ error: { codigo: base.codigo, mensaje: base.mensaje } })).toBe(false);
  expect(esValida({ error: { codigo: base.codigo, idPeticion } })).toBe(false);
  expect(esValida({ error: { ...base, mensaje: '' } })).toBe(false);
  expect(esValida({ error: { ...base, traza: 'at x.ts:1' } })).toBe(false);
  expect(esValida({ error: base, detalle: 'x' })).toBe(false);
  expect(esValida(base)).toBe(false);
});
