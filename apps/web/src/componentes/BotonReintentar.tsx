import { useLayoutEffect, useRef } from 'react';
import estilos from './Boton.module.css';

/**
 * Botón "Reintentar" de una consulta fallida. Sigue en la página durante el reintento, con `alPulsar` sin definir, para no
 * perder el foco. Si desaparece mientras lo tiene (se ha recuperado la conexión), lo pasa al encabezado de la página. La
 * limpieza de un efecto de `useLayoutEffect` se ejecuta antes de quitar el botón del documento.
 */
export function BotonReintentar({ alPulsar }: { alPulsar: (() => void) | undefined }) {
  const boton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const elemento = boton.current;
    return () => {
      if (elemento !== null && elemento === document.activeElement) {
        document.querySelector<HTMLElement>('main h1')?.focus();
      }
    };
  }, []);

  return (
    <button ref={boton} type="button" className={estilos.boton} onClick={alPulsar}>
      Reintentar
    </button>
  );
}
