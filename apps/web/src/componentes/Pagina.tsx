import type { ReactNode } from 'react';
import estilos from './Pagina.module.css';

/** Contenido principal de una página: la zona blanca sobre el fondo gris (spec de F10 §4 y §7). */
export function Pagina({ children }: { children: ReactNode }) {
  return <main className={estilos.pagina}>{children}</main>;
}
