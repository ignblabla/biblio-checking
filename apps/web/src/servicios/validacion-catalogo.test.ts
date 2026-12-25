import { DatosPuestos, DatosSala, Horario } from 'compartido/catalogo';
import { describe, expect, it } from 'vitest';
import { validarFormulario } from './validacion.ts';

const LUNES = { dia: 1, apertura: '08:00', cierre: '21:00' };
const DOMINGO = { dia: 7, apertura: '10:00', cierre: '14:00' };

describe('validarFormulario con las reglas del catálogo (D-F02-18)', () => {
  it('CA-F02-06.2 y CA-F02-06.4: el error de cada día del horario conserva su campo', () => {
    const horario = [
      { ...LUNES, apertura: '08:15' },
      { ...DOMINGO, cierre: '10:00' },
    ];
    expect(validarFormulario(Horario, horario)).toEqual({
      esValido: false,
      campos: [
        { campo: 'dia-1', mensaje: 'Las horas van de 30 en 30 minutos' },
        { campo: 'dia-7', mensaje: 'La hora de cierre debe ser posterior a la de apertura' },
      ],
    });
  });

  it('D-F02-18: un día repetido se indica en su campo', () => {
    expect(validarFormulario(Horario, [LUNES, DOMINGO, LUNES])).toEqual({
      esValido: false,
      campos: [{ campo: 'dia-1', mensaje: 'Este día está repetido' }],
    });
  });

  it('D-F02-18: un error que no es de ningún día se rechaza sin campos', () => {
    expect(validarFormulario(Horario, [{ ...LUNES, dia: 8 }])).toEqual({
      esValido: false,
      campos: [],
    });
  });

  it('RF-F02-06: devuelve los días de un horario válido', () => {
    expect(validarFormulario(Horario, [LUNES, DOMINGO])).toEqual({
      esValido: true,
      datos: [LUNES, DOMINGO],
    });
  });

  it('CA-F02-02.3 y CA-F02-03.4: los errores de la sala y de los puestos conservan su campo', () => {
    expect(validarFormulario(DatosSala, { nombre: ' ' })).toEqual({
      esValido: false,
      campos: [{ campo: 'nombre', mensaje: 'Escribe el nombre de la sala' }],
    });
    expect(validarFormulario(DatosPuestos, { fila: 'Ñ', primero: 5, ultimo: 2 })).toEqual({
      esValido: false,
      campos: [
        { campo: 'fila', mensaje: 'Escribe una sola letra de la A a la Z, sin la Ñ' },
        { campo: 'ultimo', mensaje: 'Debe ser igual o mayor que el primero' },
      ],
    });
  });
});
