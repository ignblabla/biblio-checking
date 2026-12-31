import { Horario } from 'compartido/catalogo';
import { describe, expect, it } from 'vitest';
import {
  HORAS_APERTURA,
  HORAS_CIERRE,
  PERIODO_PROPUESTO,
  validarHorario,
} from './formulario-horario.ts';

const CIERRE_NO_POSTERIOR = 'La hora de cierre debe ser posterior a la de apertura';

/** Lo que envía el formulario: las listas de todos los días, también las ocultas, y solo las casillas marcadas. */
function rellenar(abiertos: Record<number, readonly [string, string]>): Record<string, string> {
  const valores: Record<string, string> = {};
  for (let dia = 1; dia <= 7; dia += 1) {
    const [apertura, cierre] = abiertos[dia] ?? ['08:00', '21:00'];
    if (abiertos[dia] !== undefined) valores[`abre-${dia}`] = 'on';
    valores[`apertura-${dia}`] = apertura;
    valores[`dia-${dia}`] = cierre;
  }
  return valores;
}

describe('validarHorario', () => {
  it('CA-F02-06.1: solo se envían los días marcados, aunque los demás tengan horas', () => {
    expect(validarHorario(rellenar({ 1: ['08:00', '21:00'], 6: ['09:00', '14:00'] }))).toEqual({
      esValido: true,
      datos: [
        { dia: 1, apertura: '08:00', cierre: '21:00' },
        { dia: 6, apertura: '09:00', cierre: '14:00' },
      ],
    });
  });

  it('CA-F02-06.1: con los siete días sin marcar se envía una lista vacía, y con los siete marcados, los siete', () => {
    expect(validarHorario(rellenar({}))).toEqual({ esValido: true, datos: [] });

    const todos = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((dia) => [dia, ['09:00', '24:00']]));
    expect(validarHorario(rellenar(todos as Record<number, [string, string]>))).toMatchObject({
      datos: [1, 2, 3, 4, 5, 6, 7].map((dia) => ({ dia, apertura: '09:00', cierre: '24:00' })),
    });
  });

  it.each([
    ['10:00', '10:00'],
    ['10:00', '09:30'],
  ])('CA-F02-06.2: el martes de %s a %s se rechaza en el campo de su día', (apertura, cierre) => {
    expect(validarHorario(rellenar({ 1: ['08:00', '21:00'], 2: [apertura, cierre] }))).toEqual({
      esValido: false,
      campos: [{ campo: 'dia-2', mensaje: CIERRE_NO_POSTERIOR }],
    });
  });

  it('CA-F02-06.2: de 10:00 a 10:30 se acepta, y las horas de un día sin marcar no se comprueban', () => {
    expect(validarHorario(rellenar({ 2: ['10:00', '10:30'] }))).toMatchObject({ esValido: true });
    const conDiaCerrado = { ...rellenar({}), 'apertura-3': '10:00', 'dia-3': '09:00' };
    expect(validarHorario(conDiaCerrado)).toEqual({ esValido: true, datos: [] });
  });
});

describe('horas de las listas', () => {
  it('CA-F02-06.3: la apertura va de 00:00 a 23:30, sin las 24:00, y el cierre, de 00:30 a 24:00', () => {
    expect(HORAS_APERTURA).toHaveLength(48);
    expect(HORAS_APERTURA.slice(0, 3)).toEqual(['00:00', '00:30', '01:00']);
    expect(HORAS_APERTURA.at(-1)).toBe('23:30');
    expect(HORAS_APERTURA).not.toContain('24:00');

    expect(HORAS_CIERRE).toHaveLength(48);
    expect(HORAS_CIERRE.slice(0, 3)).toEqual(['00:30', '01:00', '01:30']);
    expect(HORAS_CIERRE.at(-1)).toBe('24:00');
    expect(HORAS_CIERRE).not.toContain('00:00');
  });

  it('CA-F02-06.4: todas cumplen las reglas compartidas', () => {
    // Sin esto, con una lista vacía no se comprobaría nada.
    expect(HORAS_APERTURA.length + HORAS_CIERRE.length).toBe(96);
    for (const apertura of HORAS_APERTURA) {
      expect(Horario.safeParse([{ dia: 1, apertura, cierre: '24:00' }]).success, apertura).toBe(
        true,
      );
    }
    for (const cierre of HORAS_CIERRE) {
      expect(Horario.safeParse([{ dia: 1, apertura: '00:00', cierre }]).success, cierre).toBe(true);
    }
  });

  it('D-F02-24: un día que estaba cerrado propone de 08:00 a 21:00, y las dos están en su lista', () => {
    expect(PERIODO_PROPUESTO).toEqual({ apertura: '08:00', cierre: '21:00' });
    expect(HORAS_APERTURA).toContain('08:00');
    expect(HORAS_CIERRE).toContain('21:00');
  });
});
