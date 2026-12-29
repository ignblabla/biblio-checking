import { describe, expect, it } from 'vitest';
import { validarPuestos } from './formulario-puestos.ts';

const NUMERO_NO_VALIDO = 'Debe ser un número entero del 1 al 30';
const FILA_NO_VALIDA = 'Escribe una sola letra de la A a la Z, sin la Ñ';

const CORRECTOS = { fila: 'A', primero: '1', ultimo: '12' };

describe('validarPuestos', () => {
  it('CA-F02-03.1: convierte los números y conserva la fila', () => {
    expect(validarPuestos(CORRECTOS)).toEqual({
      esValido: true,
      datos: { fila: 'A', primero: 1, ultimo: 12 },
    });
  });

  it.each([
    ['a', 'A'],
    [' a ', 'A'],
    ['Z', 'Z'],
  ])('CA-F02-03.2: la fila "%s" es la fila %s', (fila, esperada) => {
    expect(validarPuestos({ ...CORRECTOS, fila })).toMatchObject({ datos: { fila: esperada } });
  });

  it.each([
    ['1', 1],
    [' 5 ', 5],
    ['05', 5],
    ['30', 30],
  ])('CA-F02-03.4: el número "%s" es %i', (texto, numero) => {
    expect(validarPuestos({ ...CORRECTOS, primero: texto, ultimo: texto })).toMatchObject({
      datos: { primero: numero, ultimo: numero },
    });
  });

  it.each(['', '  ', '1,5', '1.5', '1e1', '-1', '+5', '0x5', '1 2', '٥', 'cinco', '0', '31'])(
    'CA-F02-03.4: "%s" no es un número válido, y se indica en su campo',
    (texto) => {
      expect(validarPuestos({ ...CORRECTOS, primero: texto })).toEqual({
        esValido: false,
        campos: [{ campo: 'primero', mensaje: NUMERO_NO_VALIDO }],
      });
      expect(validarPuestos({ ...CORRECTOS, ultimo: texto })).toEqual({
        esValido: false,
        campos: [{ campo: 'ultimo', mensaje: NUMERO_NO_VALIDO }],
      });
    },
  );

  it.each(['', ' ', 'AB', 'Ñ', 'ñ', '1', 'Á'])(
    'CA-F02-03.4: la fila "%s" no es válida, y se indica en su campo',
    (fila) => {
      expect(validarPuestos({ ...CORRECTOS, fila })).toEqual({
        esValido: false,
        campos: [{ campo: 'fila', mensaje: FILA_NO_VALIDA }],
      });
    },
  );

  it('CA-F02-03.4: sin nada escrito se indican los tres campos, y con el primero mayor que el último, el último', () => {
    expect(validarPuestos({})).toEqual({
      esValido: false,
      campos: [
        { campo: 'fila', mensaje: FILA_NO_VALIDA },
        { campo: 'primero', mensaje: NUMERO_NO_VALIDO },
        { campo: 'ultimo', mensaje: NUMERO_NO_VALIDO },
      ],
    });
    expect(validarPuestos({ ...CORRECTOS, primero: '13' })).toEqual({
      esValido: false,
      campos: [{ campo: 'ultimo', mensaje: 'Debe ser igual o mayor que el primero' }],
    });
  });
});
