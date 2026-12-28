import { describe, expect, it } from 'vitest';
import { describirHorario, describirPuestos } from './textos-catalogo.ts';

describe('describirPuestos', () => {
  it.each([
    [0, 0, 'Sin puestos'],
    [1, 0, '1 puesto, 0 habilitados'],
    [1, 1, '1 puesto, 1 habilitado'],
    [2, 1, '2 puestos, 1 habilitado'],
    [12, 10, '12 puestos, 10 habilitados'],
  ])('CA-F02-01.2: %i puestos, %i habilitados → "%s"', (puestos, habilitados, texto) => {
    expect(describirPuestos({ puestos, habilitados })).toBe(texto);
  });
});

describe('describirHorario', () => {
  it('CA-F02-01.1: describe los siete días, de lunes a domingo, también los cerrados', () => {
    const horario = [
      { dia: 1, apertura: '08:00', cierre: '21:00' },
      { dia: 6, apertura: '00:00', cierre: '24:00' },
    ];
    expect(describirHorario(horario)).toEqual([
      { nombre: 'Lunes', valor: 'De 08:00 a 21:00' },
      { nombre: 'Martes', valor: 'Cerrado' },
      { nombre: 'Miércoles', valor: 'Cerrado' },
      { nombre: 'Jueves', valor: 'Cerrado' },
      { nombre: 'Viernes', valor: 'Cerrado' },
      { nombre: 'Sábado', valor: 'De 00:00 a 24:00' },
      { nombre: 'Domingo', valor: 'Cerrado' },
    ]);
  });

  it('RF-F02-06: sin horario, está cerrada los siete días', () => {
    expect(describirHorario([]).map(({ valor }) => valor)).toEqual(Array(7).fill('Cerrado'));
  });
});
