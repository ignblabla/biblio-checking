import { Horario } from 'compartido/catalogo';
import type { ValoresFormulario } from './envio-formulario.ts';
import { DIAS } from './textos-catalogo.ts';
import { type ResultadoValidacion, validarFormulario } from './validacion.ts';

// Formulario para cambiar el horario (RF-F02-06, D-F02-24). Campos del día N, de 1 (lunes) a 7 (domingo): `abre-N`,
// `apertura-N` y `dia-N`, que es la hora de cierre. El último se llama como los errores de la API.

/** De 00:00 a 24:00, de media en media hora. */
const HORAS = Array.from(
  { length: 49 },
  (_, medias) =>
    `${String(Math.floor(medias / 2)).padStart(2, '0')}:${medias % 2 === 0 ? '00' : '30'}`,
);

export const HORAS_APERTURA: readonly string[] = HORAS.slice(0, -1);
export const HORAS_CIERRE: readonly string[] = HORAS.slice(1);

/** Lo que se propone al marcar "Abre" en un día que estaba cerrado. */
export const PERIODO_PROPUESTO = { apertura: '08:00', cierre: '21:00' };

/** Solo entran los días marcados: las listas de los demás, aunque ocultas, también tienen horas. */
export const validarHorario = (valores: ValoresFormulario): ResultadoValidacion<Horario> =>
  validarFormulario(
    Horario,
    DIAS.map((_, posicion) => posicion + 1)
      .filter((dia) => valores[`abre-${dia}`] !== undefined)
      .map((dia) => ({
        dia,
        apertura: valores[`apertura-${dia}`],
        cierre: valores[`dia-${dia}`],
      })),
  );
