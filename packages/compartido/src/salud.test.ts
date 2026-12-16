import { expect, test } from 'vitest';
import { RespuestaSalud } from './salud.ts';

const operativo = { estado: 'ok', bd: 'ok', version: 'abc1234' };
const degradado = { estado: 'degradado', bd: 'error', version: 'abc1234' };

function esValida(cuerpo: unknown): boolean {
  return RespuestaSalud.safeParse(cuerpo).success;
}

test('RF-F00-01 · contrato: acepta el cuerpo con estado "ok" y bd "ok"', () => {
  expect(RespuestaSalud.parse(operativo)).toEqual(operativo);
});

test('RF-F00-01 · contrato: acepta el cuerpo con estado "degradado" y bd "error"', () => {
  expect(RespuestaSalud.parse(degradado)).toEqual(degradado);
});

test('RF-F00-01 · contrato: exige la versión como texto', () => {
  expect(esValida({ estado: 'ok', bd: 'ok' })).toBe(false);
  expect(esValida({ estado: 'degradado', bd: 'error' })).toBe(false);
  expect(esValida({ ...operativo, version: 1234 })).toBe(false);
  expect(esValida({ ...degradado, version: null })).toBe(false);
});

test('RF-F00-01 · contrato: rechaza una versión vacía', () => {
  expect(esValida({ ...operativo, version: '' })).toBe(false);
  expect(esValida({ ...degradado, version: '' })).toBe(false);
});

test('RF-F00-01 · contrato: rechaza valores desconocidos de estado y de bd', () => {
  expect(esValida({ ...operativo, estado: 'desconocido' })).toBe(false);
  expect(esValida({ ...operativo, bd: 'desconocido' })).toBe(false);
  expect(esValida({ ...degradado, bd: 'desconocido' })).toBe(false);
});

test('RF-F00-01 · contrato: rechaza combinaciones incoherentes de estado y bd', () => {
  expect(esValida({ ...operativo, bd: 'error' })).toBe(false);
  expect(esValida({ ...degradado, bd: 'ok' })).toBe(false);
});

test('RF-F00-01 · contrato: rechaza campos de más', () => {
  expect(esValida({ ...operativo, detalle: 'x' })).toBe(false);
  expect(esValida({ ...degradado, detalle: 'x' })).toBe(false);
});
