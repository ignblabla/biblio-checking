import { expect, test } from 'vitest';
import { Biblioteca, ListaBibliotecas } from './administracion.ts';

const central = { id: '0b7c6f2e-4f1d-4c3a-9e8b-1a2b3c4d5e6f', nombre: 'Central' };
const norte = { id: '5d1e2f3a-6b7c-4d8e-9f0a-b1c2d3e4f5a6', nombre: 'Norte' };

test('RF-F01-06 · contrato: Biblioteca exige id uuid y nombre no vacío, sin campos de más', () => {
  expect(Biblioteca.parse(central)).toEqual(central);
  expect(Biblioteca.safeParse({ ...central, id: 'central' }).success).toBe(false);
  expect(Biblioteca.safeParse({ ...central, id: 1 }).success).toBe(false);
  expect(Biblioteca.safeParse({ ...central, nombre: '' }).success).toBe(false);
  expect(Biblioteca.safeParse({ id: central.id }).success).toBe(false);
  expect(Biblioteca.safeParse({ nombre: central.nombre }).success).toBe(false);
  expect(Biblioteca.safeParse({ ...central, zonaHoraria: 'Europe/Madrid' }).success).toBe(false);
});

test('CA-F01-06.3 · contrato: ListaBibliotecas acepta una lista vacía', () => {
  expect(ListaBibliotecas.parse([])).toEqual([]);
});

test('CA-F01-06.1 · contrato: ListaBibliotecas acepta varias bibliotecas y rechaza una no válida', () => {
  expect(ListaBibliotecas.parse([central, norte])).toEqual([central, norte]);
  expect(ListaBibliotecas.safeParse([central, { ...norte, nombre: '' }]).success).toBe(false);
  expect(ListaBibliotecas.safeParse(central).success).toBe(false);
});
