import { describe, expect, it } from 'vitest';
import {
  describirCambioPuesto,
  describirEliminacionSala,
  describirEstadoPuesto,
  describirHorario,
  describirPuestos,
} from './textos-catalogo.ts';

describe('describirEstadoPuesto', () => {
  it.each([
    [true, 'Está habilitado.'],
    [false, 'Está deshabilitado.'],
  ])('D-F02-23: habilitado %s → "%s"', (habilitado, texto) => {
    expect(describirEstadoPuesto(habilitado)).toBe(texto);
  });
});

describe('describirCambioPuesto', () => {
  it.each([
    ['habilitado', 'Puesto A-05 habilitado'],
    ['deshabilitado', 'Puesto A-05 deshabilitado'],
    ['eliminado', 'Puesto A-05 eliminado'],
  ] as const)('D-F02-23: %s → "%s"', (cambio, texto) => {
    expect(describirCambioPuesto({ fila: 'A', numero: 5 }, cambio)).toBe(texto);
  });
});

describe('describirEliminacionSala', () => {
  it.each([
    [0, 'No tiene puestos. No se puede deshacer.'],
    [1, 'Se eliminará también su puesto. No se puede deshacer.'],
    [2, 'Se eliminarán también sus 2 puestos. No se puede deshacer.'],
    [12, 'Se eliminarán también sus 12 puestos. No se puede deshacer.'],
  ])('CA-F02-05.2: con %i puestos → "%s"', (puestos, texto) => {
    expect(describirEliminacionSala(puestos)).toBe(texto);
  });
});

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
