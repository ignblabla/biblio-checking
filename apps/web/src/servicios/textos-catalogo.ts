import type { DetalleBiblioteca } from 'compartido/administracion';
import { formarCodigoPuesto } from 'compartido/catalogo';
import type { Dato } from '../componentes/Datos.tsx';

// Textos del catálogo (D-F02-21).

export const AVISO_DEMO =
  'Esta es una demo: el catálogo se restablece solo, como mucho una hora después de un cambio.';

/** De 1 (lunes) a 7 (domingo), como en ISO 8601. */
export const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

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

export const NO_SE_PUEDE_DESHACER = 'No se puede deshacer.';

/** Lo que se pierde al eliminar una sala, según sus puestos (CA-F02-05.2, D-F02-22). */
export function describirEliminacionSala(puestos: number): string {
  if (puestos === 0) return `No tiene puestos. ${NO_SE_PUEDE_DESHACER}`;
  return puestos === 1
    ? `Se eliminará también su puesto. ${NO_SE_PUEDE_DESHACER}`
    : `Se eliminarán también sus ${puestos} puestos. ${NO_SE_PUEDE_DESHACER}`;
}

/** Estado de un puesto en su cuadro (D-F02-23). */
export function describirEstadoPuesto(habilitado: boolean): string {
  return habilitado ? 'Está habilitado.' : 'Está deshabilitado.';
}

/** Aviso de lo que ha pasado con un puesto, como "Puesto A-05 eliminado" (D-F02-23). */
export function describirCambioPuesto(
  { fila, numero }: { fila: string; numero: number },
  cambio: 'habilitado' | 'deshabilitado' | 'eliminado',
): string {
  return `Puesto ${formarCodigoPuesto(fila, numero)} ${cambio}`;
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
