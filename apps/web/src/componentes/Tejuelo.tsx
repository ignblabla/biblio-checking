import type { ReactNode } from 'react';
import estilos from './Tejuelo.module.css';

/**
 * Código o nombre corto con el aspecto de la signatura de un libro (RF-F10-01). Solo es presentación: el borde discontinuo
 * de un puesto deshabilitado acompaña siempre a un texto que lo dice (D-F02-13).
 */
export function Tejuelo({
  esDiscontinuo = false,
  children,
}: {
  esDiscontinuo?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={esDiscontinuo ? `${estilos.tejuelo} ${estilos.discontinuo}` : estilos.tejuelo}>
      {children}
    </span>
  );
}
