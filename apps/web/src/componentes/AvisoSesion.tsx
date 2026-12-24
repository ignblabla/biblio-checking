import { MENSAJE_SIN_CONEXION } from '../servicios/peticion.ts';
import type { EstadoSesion } from '../servicios/sesion.ts';
import { BotonReintentar } from './BotonReintentar.tsx';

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
