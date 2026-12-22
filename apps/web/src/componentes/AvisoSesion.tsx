import { useLayoutEffect, useRef } from 'react';
import { type EstadoSesion, MENSAJE_SIN_CONEXION } from '../servicios/sesion.ts';

/**
 * Si el botón desaparece mientras tiene el foco (se ha recuperado la conexión), lo pasa al encabezado de la página: si
 * no, el foco se perdería. La limpieza de un efecto de `useLayoutEffect` se ejecuta antes de quitar el botón del documento.
 */
function BotonReintentar({ alPulsar }: { alPulsar: (() => void) | undefined }) {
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
    <button ref={boton} type="button" onClick={alPulsar}>
      Reintentar
    </button>
  );
}

/**
 * Lo que se ve cuando no se sabe si hay sesión (CA-F01-05.5): "Comprobando la sesión…" o, si no se puede conectar, el
 * mensaje y "Reintentar". El botón sigue en la página durante el reintento, para que no pierda el foco.
 */
export function AvisoSesion({
  sesion,
  reintentar,
}: {
  sesion: Extract<EstadoSesion, { estado: 'comprobando' | 'error' }>;
  reintentar: () => void;
}) {
  const esError = sesion.estado === 'error';
  const estaComprobando = !esError || sesion.esReintentando;

  return (
    <>
      <p role="status">{estaComprobando ? 'Comprobando la sesión…' : MENSAJE_SIN_CONEXION}</p>
      {esError ? <BotonReintentar alPulsar={estaComprobando ? undefined : reintentar} /> : null}
    </>
  );
}
