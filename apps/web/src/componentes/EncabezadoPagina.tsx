import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { esPrimeraCarga } from '../servicios/navegacion.ts';

const NOMBRE_APLICACION = 'SitioLibre';

/**
 * Encabezado principal de cada página (CA-RNF-F01-06.2, D-F01-13). Fija el título del navegador y, al cambiar de ruta,
 * recibe el foco para que el lector de pantalla anuncie la página nueva. `tabIndex={-1}`: se puede enfocar desde aquí,
 * pero no es una parada del tabulador. El efecto depende solo de la ubicación, así que un envío rechazado, que no cambia
 * de ruta, no le devuelve el foco.
 */
export function EncabezadoPagina({ titulo }: { titulo: string }) {
  const encabezado = useRef<HTMLHeadingElement>(null);
  const { key } = useLocation();

  useEffect(() => {
    document.title =
      titulo === NOMBRE_APLICACION ? NOMBRE_APLICACION : `${titulo} · ${NOMBRE_APLICACION}`;
  }, [titulo]);

  useEffect(() => {
    if (!esPrimeraCarga()) {
      encabezado.current?.focus();
    }
  }, [key]);

  return (
    <h1 ref={encabezado} tabIndex={-1}>
      {titulo}
    </h1>
  );
}
