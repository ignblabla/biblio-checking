import { describe, expect, test } from 'vitest';
import type { z } from 'zod';
import {
  DatosHabilitado,
  DatosPuestos,
  DatosSala,
  formarCodigoPuesto,
  Horario,
} from './catalogo.ts';

const EMOJI = '😀'; // un punto de código, dos unidades UTF-16

const NOMBRE_VACIO = 'Escribe el nombre de la sala';
const NOMBRE_LARGO = 'Debe tener como máximo 60 caracteres';
const FILA_NO_VALIDA = 'Escribe una sola letra de la A a la Z, sin la Ñ';
const NUMERO_NO_VALIDO = 'Debe ser un número entero del 1 al 30';
const ULTIMO_MENOR = 'Debe ser igual o mayor que el primero';
const INTERVALO = 'Las horas van de 30 en 30 minutos';
const CIERRE_NO_POSTERIOR = 'La hora de cierre debe ser posterior a la de apertura';

/** Errores como `[ruta completa, mensaje]`, o `undefined` si el esquema acepta el valor. */
function listarErrores(esquema: z.ZodType, valor: unknown): [PropertyKey[], string][] | undefined {
  const resultado = esquema.safeParse(valor);
  return resultado.success
    ? undefined
    : resultado.error.issues.map(({ path, message }) => [path, message]);
}

describe('DatosSala', () => {
  test('CA-F02-02.3 · esquema: rechaza un nombre vacío, solo con espacios o que falta', () => {
    for (const nombre of ['', '   ', '\t\n ', undefined, null, 5]) {
      expect(listarErrores(DatosSala, { nombre })).toEqual([[['nombre'], NOMBRE_VACIO]]);
    }
  });

  test('CA-F02-02.3 · esquema: acepta 60 caracteres, también con espacios alrededor, y rechaza 61', () => {
    const nombre = 'a'.repeat(60);
    expect(DatosSala.parse({ nombre })).toEqual({ nombre });
    expect(DatosSala.parse({ nombre: `  ${nombre} ` })).toEqual({ nombre });
    expect(listarErrores(DatosSala, { nombre: 'a'.repeat(61) })).toEqual([
      [['nombre'], NOMBRE_LARGO],
    ]);
  });

  test('CA-F02-02.3 · esquema: cada carácter Unicode cuenta como uno', () => {
    expect(listarErrores(DatosSala, { nombre: EMOJI.repeat(60) })).toBeUndefined();
    expect(listarErrores(DatosSala, { nombre: EMOJI.repeat(61) })).toEqual([
      [['nombre'], NOMBRE_LARGO],
    ]);
  });

  test('CA-F02-02.3 · esquema: rechaza el carácter nulo y admite los demás (C-03)', () => {
    for (const nombre of ['Sala\u0000Azul', '\u0000']) {
      expect(listarErrores(DatosSala, { nombre })).toEqual([
        [['nombre'], 'Contiene un carácter no admitido'],
      ]);
    }
    for (const nombre of ['Sala\tAzul', 'Sala\u0001Azul', 'Sala Técnica nº 2 (ñ)']) {
      expect(DatosSala.parse({ nombre })).toEqual({ nombre });
    }
  });

  test('RF-F02-02 · esquema: conserva las mayúsculas e ignora los campos de más', () => {
    expect(DatosSala.parse({ nombre: ' Sala Azul ', id: 'x' })).toEqual({ nombre: 'Sala Azul' });
  });
});

describe('DatosPuestos', () => {
  const validos = { fila: 'A', primero: 1, ultimo: 12 };

  test('RF-F02-03 · esquema: acepta la fila en minúscula y la devuelve en mayúscula', () => {
    expect(DatosPuestos.parse(validos)).toEqual(validos);
    expect(DatosPuestos.parse({ ...validos, fila: 'a' })).toEqual(validos);
    expect(DatosPuestos.parse({ ...validos, fila: 'z' }).fila).toBe('Z');
  });

  test('CA-F02-03.4 · esquema: rechaza una fila que no es una sola letra de la A a la Z', () => {
    // La mayúscula de "ı" es "I", y la de "ſ", "S".
    for (const fila of ['Ñ', 'ñ', 'Á', 'ı', 'ſ', 'AB', '1', '', ' ', ' A', 'A\n', undefined, 1]) {
      expect(listarErrores(DatosPuestos, { ...validos, fila })).toEqual([
        [['fila'], FILA_NO_VALIDA],
      ]);
    }
  });

  test('CA-F02-03.4 · esquema: acepta los números 1 y 30, y rechaza 0 y 31 en su campo', () => {
    expect(listarErrores(DatosPuestos, { ...validos, primero: 1, ultimo: 30 })).toBeUndefined();
    expect(listarErrores(DatosPuestos, { ...validos, primero: 0 })).toEqual([
      [['primero'], NUMERO_NO_VALIDO],
    ]);
    expect(listarErrores(DatosPuestos, { ...validos, ultimo: 31 })).toEqual([
      [['ultimo'], NUMERO_NO_VALIDO],
    ]);
  });

  test('CA-F02-03.4 · esquema: rechaza lo que no es un número entero, también un número escrito como texto', () => {
    for (const numero of [1.5, '5', '', Number.NaN, null, undefined]) {
      expect(listarErrores(DatosPuestos, { ...validos, primero: numero })).toEqual([
        [['primero'], NUMERO_NO_VALIDO],
      ]);
      expect(listarErrores(DatosPuestos, { ...validos, ultimo: numero })).toEqual([
        [['ultimo'], NUMERO_NO_VALIDO],
      ]);
    }
  });

  test('CA-F02-03.4 · esquema: rechaza el primero mayor que el último, en el campo ultimo, y acepta del 30 al 30', () => {
    expect(listarErrores(DatosPuestos, { fila: 'A', primero: 5, ultimo: 4 })).toEqual([
      [['ultimo'], ULTIMO_MENOR],
    ]);
    expect(DatosPuestos.parse({ fila: 'A', primero: 30, ultimo: 30 })).toEqual({
      fila: 'A',
      primero: 30,
      ultimo: 30,
    });
  });

  test('CA-F02-03.4 · esquema: indica a la vez la fila y el rango incorrectos', () => {
    // Sin fila, Zod no llegaría a comparar los números si no se le dijera cuándo hacerlo.
    for (const fila of ['Ñ', undefined]) {
      expect(listarErrores(DatosPuestos, { fila, primero: 5, ultimo: 2 })).toEqual([
        [['fila'], FILA_NO_VALIDA],
        [['ultimo'], ULTIMO_MENOR],
      ]);
    }
  });
});

describe('DatosHabilitado', () => {
  test('CA-F02-04.2, CA-F02-04.3 · esquema: acepta verdadero y falso, e ignora los campos de más', () => {
    expect(DatosHabilitado.parse({ habilitado: false })).toEqual({ habilitado: false });
    expect(DatosHabilitado.parse({ habilitado: true, fila: 'B' })).toEqual({ habilitado: true });
  });

  test('RF-F02-04 · esquema: rechaza lo que no es un booleano, también si falta', () => {
    for (const habilitado of ['false', 'true', '', 0, 1, null, undefined]) {
      expect(listarErrores(DatosHabilitado, { habilitado })).toEqual([
        [['habilitado'], 'Indica si el puesto está habilitado'],
      ]);
    }
  });
});

test('RF-F02-03 · formarCodigoPuesto: la fila, un guion y el número con dos cifras', () => {
  expect(formarCodigoPuesto('A', 1)).toBe('A-01');
  expect(formarCodigoPuesto('A', 9)).toBe('A-09');
  expect(formarCodigoPuesto('B', 12)).toBe('B-12');
  expect(formarCodigoPuesto('Z', 30)).toBe('Z-30');
});

describe('Horario', () => {
  /** Errores de un horario con un solo día, el martes. */
  function erroresMartes(apertura: unknown, cierre: unknown) {
    return listarErrores(Horario, [{ dia: 2, apertura, cierre }]);
  }

  test('RF-F02-06 · esquema: acepta los siete días, solo algunos o ninguno, e ignora los campos de más', () => {
    const semana = [1, 2, 3, 4, 5, 6, 7].map((dia) => ({
      dia,
      apertura: '08:00',
      cierre: '21:00',
    }));
    expect(Horario.parse(semana)).toEqual(semana);
    expect(Horario.parse(semana.slice(0, 5))).toEqual(semana.slice(0, 5));
    expect(Horario.parse([])).toEqual([]);
    expect(Horario.parse([{ ...semana[0], extra: 1 }])).toEqual([semana[0]]);
  });

  test('CA-F02-06.2 · esquema: rechaza en su día un cierre igual o anterior a la apertura, y acepta 30 minutos', () => {
    for (const cierre of ['10:00', '09:30']) {
      expect(erroresMartes('10:00', cierre)).toEqual([[['dia-2'], CIERRE_NO_POSTERIOR]]);
    }
    expect(erroresMartes('10:00', '10:30')).toBeUndefined();
  });

  test('CA-F02-06.3 · esquema: acepta 24:00 como cierre y no como apertura', () => {
    expect(erroresMartes('08:00', '24:00')).toBeUndefined();
    expect(erroresMartes('00:00', '24:00')).toBeUndefined();
    expect(erroresMartes('23:30', '24:00')).toBeUndefined();
    expect(erroresMartes('24:00', '24:00')).toEqual([
      [['dia-2'], 'La hora de apertura no puede ser las 24:00'],
    ]);
  });

  test('CA-F02-06.4 · esquema: las horas van de 30 en 30 minutos', () => {
    expect(erroresMartes('08:15', '21:00')).toEqual([[['dia-2'], INTERVALO]]);
    expect(erroresMartes('08:00', '20:45')).toEqual([[['dia-2'], INTERVALO]]);
    expect(erroresMartes('08:29', '21:00')).toEqual([[['dia-2'], INTERVALO]]);
    expect(erroresMartes('08:30', '20:30')).toBeUndefined();
  });

  test('RF-F02-06 · esquema: rechaza lo que no es una hora, indicando si es la apertura o el cierre', () => {
    for (const hora of ['24:30', '25:00', '8:00', '08:60', '08:00:00', '', 'abc', 800, undefined]) {
      expect(erroresMartes(hora, '21:00')).toEqual([
        [['dia-2'], 'La hora de apertura no es válida'],
      ]);
      expect(erroresMartes('08:00', hora)).toEqual([[['dia-2'], 'La hora de cierre no es válida']]);
    }
  });

  test('D-F02-18 · esquema: rechaza un día repetido en el campo de ese día', () => {
    const martes = { dia: 2, apertura: '08:00', cierre: '14:00' };
    const tarde = { dia: 2, apertura: '16:00', cierre: '20:00' };
    expect(listarErrores(Horario, [martes, tarde])).toEqual([
      [['dia-2'], 'Este día está repetido'],
    ]);
  });

  test('D-F02-18 · esquema: indica a la vez todos los días no válidos', () => {
    expect(
      listarErrores(Horario, [
        { dia: 1, apertura: '08:15', cierre: '21:00' },
        { dia: 3, apertura: '08:00', cierre: '21:00' },
        { dia: 7, apertura: '10:00', cierre: '10:00' },
      ]),
    ).toEqual([
      [['dia-1'], INTERVALO],
      [['dia-7'], CIERRE_NO_POSTERIOR],
    ]);
  });

  test('D-F02-18 · esquema: lo que no pertenece a ningún día se rechaza sin campo', () => {
    const horas = { apertura: '08:00', cierre: '21:00' };
    const sinCampo = [[[], 'El horario no es válido']];
    for (const cuerpo of [undefined, null, {}, 'lunes', { dia: 1, ...horas }]) {
      expect(listarErrores(Horario, cuerpo)).toEqual(sinCampo);
    }
    for (const dia of [0, 8, 1.5, '1', null, undefined]) {
      expect(listarErrores(Horario, [{ dia, ...horas }])).toEqual(sinCampo);
    }
    expect(listarErrores(Horario, [null])).toEqual(sinCampo);
  });
});
