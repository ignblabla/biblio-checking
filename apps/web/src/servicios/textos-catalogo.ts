import type { DetalleBiblioteca } from 'compartido/administracion';
import type { Dato } from '../componentes/Datos.tsx';

// Textos del catálogo (D-F02-21).

export const AVISO_DEMO =
  'Esta es una demo: el catálogo se restablece solo, como mucho una hora después de un cambio.';

/** De 1 (lunes) a 7 (domingo), como en ISO 8601. */
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Los siete días, con su periodo de apertura o "Cerrado". Las horas se muestran tal como llegan, sin convertirlas. */
export function describirHorario(horario: DetalleBiblioteca['horario']): Dato[] {
  return DIAS.map((nombre, posicion) => {
    const periodo = horario.find(({ dia }) => dia === posicion + 1);
    return {
      nombre,
      valor: periodo === undefined ? 'Cerrado' : `De ${periodo.apertura} a ${periodo.cierre}`,
    };
  });
}

/** Cuántos puestos tiene una sala y cuántos están habilitados (CA-F02-01.2). */
export function describirPuestos({
  puestos,
  habilitados,
}: {
  puestos: number;
  habilitados: number;
}): string {
  if (puestos === 0) return 'Sin puestos';
  const total = puestos === 1 ? '1 puesto' : `${puestos} puestos`;
  return `${total}, ${habilitados} ${habilitados === 1 ? 'habilitado' : 'habilitados'}`;
}
