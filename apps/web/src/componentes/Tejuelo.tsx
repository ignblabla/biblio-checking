import type { ReactNode } from 'react';
import estilos from './Tejuelo.module.css';

/**
 * Código o nombre corto con el aspecto de la signatura de un libro (RF-F10-01). Solo es presentación. Los puestos son botones
 * con las clases de este mismo estilo (`PuestosSala`).
 */
export function Tejuelo({ children }: { children: ReactNode }) {
  return <span className={estilos.tejuelo}>{children}</span>;
}
