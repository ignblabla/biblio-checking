import { Horario } from 'compartido/catalogo';
import { eq } from 'drizzle-orm';
import { horarioDia } from '../../bd/esquema.ts';
import { type CambioEnCurso, validarDatos } from './cambios.ts';

/**
 * Sustituye el horario de los siete días (RF-F02-06). Llegan solo los días que abre: los demás quedan sin fila, es decir,
 * cerrados (D-F02-01). Con algún día no válido no se borra nada.
 */
export async function actualizarHorario(
  cambio: CambioEnCurso,
  cuerpo: unknown,
): Promise<undefined> {
  const dias = validarDatos(Horario, cuerpo);
  const { bd, bibliotecaId } = cambio;
  await bd.delete(horarioDia).where(eq(horarioDia.bibliotecaId, bibliotecaId));
  // Cerrada los siete días: Drizzle no admite insertar una lista vacía.
  if (dias.length === 0) return;
  await bd.insert(horarioDia).values(
    dias.map(({ dia, apertura, cierre }) => ({
      bibliotecaId,
      dia,
      horaApertura: apertura,
      horaCierre: cierre,
    })),
  );
}
