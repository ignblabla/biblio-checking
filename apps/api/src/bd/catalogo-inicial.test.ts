import { describe, expect, test } from 'vitest';
import {
  BIBLIOTECAS_INICIALES,
  type BibliotecaInicial,
  prepararBiblioteca,
} from './catalogo-inicial.ts';

/** Biblioteca válida, con los `cambios` indicados. */
function crearDatos(cambios: Partial<BibliotecaInicial> = {}): BibliotecaInicial {
  return {
    nombre: 'Central',
    direccion: 'Calle de Prueba, 1',
    zonaHoraria: 'Europe/Madrid',
    horario: [{ dia: 1, apertura: '08:00', cierre: '21:00' }],
    salas: [crearSala()],
    ...cambios,
  };
}

function crearSala(cambios: Partial<BibliotecaInicial['salas'][number]> = {}) {
  return {
    nombre: 'Sala Azul',
    filas: [{ fila: 'A', primero: 1, ultimo: 3 }],
    deshabilitados: ['A-02'],
    ...cambios,
  };
}

describe('RNF-F02-02 · los datos iniciales cumplen las reglas del catálogo', () => {
  test('RNF-F02-02: los datos del repositorio son válidos', () => {
    expect(BIBLIOTECAS_INICIALES.map(({ nombre }) => nombre)).toEqual(['Central', 'Norte', 'Sur']);
    expect(() => BIBLIOTECAS_INICIALES.map(prepararBiblioteca)).not.toThrow();
  });

  test('RNF-F02-02: convierte las filas en puestos y deshabilita los indicados (control)', () => {
    expect(prepararBiblioteca(crearDatos()).catalogo).toEqual({
      horario: [{ dia: 1, apertura: '08:00', cierre: '21:00' }],
      salas: [
        {
          nombre: 'Sala Azul',
          puestos: [
            { fila: 'A', numero: 1, habilitado: true },
            { fila: 'A', numero: 2, habilitado: false },
            { fila: 'A', numero: 3, habilitado: true },
          ],
        },
      ],
    });
  });

  test.each([
    [
      'un nombre de sala de 61 caracteres',
      crearDatos({ salas: [crearSala({ nombre: 'a'.repeat(61) })] }),
      'Debe tener como máximo 60 caracteres',
    ],
    [
      'el puesto 31',
      crearDatos({ salas: [crearSala({ filas: [{ fila: 'A', primero: 1, ultimo: 31 }] })] }),
      'Debe ser un número entero del 1 al 30',
    ],
    [
      'un horario a las 08:15',
      crearDatos({ horario: [{ dia: 1, apertura: '08:15', cierre: '21:00' }] }),
      'Las horas van de 30 en 30 minutos',
    ],
    [
      'un puesto deshabilitado que no existe',
      crearDatos({ salas: [crearSala({ deshabilitados: ['A-02', 'A-04'] })] }),
      'Puestos deshabilitados que no existen: A-04',
    ],
  ])('RNF-F02-02: rechaza %s', (_caso, datos, motivo) => {
    expect(() => prepararBiblioteca(datos)).toThrow(motivo);
  });

  test.each([
    ['que no existe', 'Europe/Sevilla'],
    ['en minúsculas', 'europe/madrid'],
    ['que es un desfase', '+01:00'],
    ['vacía', ''],
  ])('RF-F02-01 · §4: rechaza una zona horaria %s', (_caso, zonaHoraria) => {
    expect(() => prepararBiblioteca(crearDatos({ zonaHoraria }))).toThrow('Zona horaria no válida');
  });
});
