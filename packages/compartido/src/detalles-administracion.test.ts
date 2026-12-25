import { describe, expect, test } from 'vitest';
import type { z } from 'zod';
import { DetalleBiblioteca, DetalleSala } from './administracion.ts';

const central = { id: '0b7c6f2e-4f1d-4c3a-9e8b-1a2b3c4d5e6f', nombre: 'Central' };
const idSala = '5d1e2f3a-6b7c-4d8e-9f0a-b1c2d3e4f5a6';
const idPuesto = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

function esValido(esquema: z.ZodType, valor: unknown): boolean {
  return esquema.safeParse(valor).success;
}

/** Comprueba que cada campo es obligatorio y que no se admite ninguno de más. */
function comprobarCampos(esquema: z.ZodType, valido: Record<string, unknown>): void {
  expect(esquema.parse(valido)).toEqual(valido);
  for (const campo of Object.keys(valido)) {
    const resto = Object.fromEntries(Object.entries(valido).filter(([nombre]) => nombre !== campo));
    expect(esValido(esquema, resto), `sin ${campo}`).toBe(false);
  }
  expect(esValido(esquema, { ...valido, extra: 1 })).toBe(false);
}

describe('DetalleBiblioteca', () => {
  const lunes = { dia: 1, apertura: '08:00', cierre: '21:00' };
  const sala = { id: idSala, nombre: 'Sala Azul', puestos: 12, habilitados: 10 };
  const detalle = {
    ...central,
    direccion: 'Calle Mayor, 1',
    zonaHoraria: 'Europe/Madrid',
    esDemo: false,
    horario: [lunes],
    salas: [sala],
  };

  test('RF-F02-01 · contrato: exige todos los campos del plan §5, sin campos de más', () => {
    comprobarCampos(DetalleBiblioteca, detalle);
    for (const cambio of [{ id: 'x' }, { nombre: '' }, { direccion: '' }, { zonaHoraria: '' }]) {
      expect(esValido(DetalleBiblioteca, { ...detalle, ...cambio })).toBe(false);
    }
  });

  test('CA-F02-01.3 · contrato: admite una biblioteca sin salas ni horario', () => {
    const vacia = { ...detalle, horario: [], salas: [] };
    expect(DetalleBiblioteca.parse(vacia)).toEqual(vacia);
  });

  test('CA-F02-01.2 · contrato: cada sala lleva sus dos recuentos, enteros desde 0', () => {
    const conSala = (cambio: object) => ({ ...detalle, salas: [{ ...sala, ...cambio }] });
    expect(esValido(DetalleBiblioteca, conSala({ puestos: 0, habilitados: 0 }))).toBe(true);
    for (const cambio of [
      { puestos: -1 },
      { habilitados: 1.5 },
      { habilitados: undefined },
      { extra: 1 },
    ]) {
      expect(esValido(DetalleBiblioteca, conSala(cambio))).toBe(false);
    }
  });

  test('RF-F02-06 · contrato: el horario cumple las mismas reglas que al guardarlo, sin campos de más', () => {
    for (const horario of [
      [{ ...lunes, apertura: '08:00:00' }],
      [{ ...lunes, cierre: '08:00' }],
      [{ ...lunes, dia: 8 }],
      [{ ...lunes, extra: 1 }],
      [lunes, lunes],
    ]) {
      expect(esValido(DetalleBiblioteca, { ...detalle, horario })).toBe(false);
    }
  });
});

describe('DetalleSala', () => {
  const puesto = { id: idPuesto, fila: 'A', numero: 1, habilitado: true };
  const detalle = {
    id: idSala,
    nombre: 'Sala Azul',
    biblioteca: central,
    esDemo: false,
    puestos: [puesto],
  };

  test('RF-F02-04 · contrato: exige todos los campos del plan §5, sin campos de más', () => {
    comprobarCampos(DetalleSala, detalle);
    expect(esValido(DetalleSala, { ...detalle, puestos: [] })).toBe(true);
    expect(esValido(DetalleSala, { ...detalle, biblioteca: { id: central.id } })).toBe(false);
  });

  test('RF-F02-04 · contrato: cada puesto lleva la fila en mayúscula, un número del 1 al 30 y su estado', () => {
    const conPuesto = (cambio: object) => ({ ...detalle, puestos: [{ ...puesto, ...cambio }] });
    expect(esValido(DetalleSala, conPuesto({ numero: 30, habilitado: false }))).toBe(true);
    for (const cambio of [
      { fila: 'a' },
      { fila: 'Ñ' },
      { numero: 0 },
      { numero: 31 },
      { habilitado: 'true' },
      { codigo: 'A-01' },
    ]) {
      expect(esValido(DetalleSala, conPuesto(cambio))).toBe(false);
    }
  });
});
