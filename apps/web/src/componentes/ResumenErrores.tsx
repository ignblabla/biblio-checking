import type { CampoError } from 'compartido/errores';
import estilos from './Formulario.module.css';

/**
 * Resumen de los errores de un envío, encima de los campos. La región está siempre en la página, vacía si no hay errores:
 * así el lector de pantalla los anuncia cuando llegan.
 */
export function ResumenErrores({
  mensaje,
  errores,
  obtenerEtiqueta,
}: {
  /** Mensaje general del fallo. */
  mensaje: string | undefined;
  /** Errores de los campos que el mensaje general no dice ya. */
  errores: readonly CampoError[];
  /** Nombre visible de un campo. */
  obtenerEtiqueta: (campo: string) => string | undefined;
}) {
  return (
    <div role="alert" className={estilos.resumen}>
      {mensaje === undefined ? null : <p>{mensaje}</p>}
      {errores.length === 0 ? null : (
        <ul>
          {errores.map(({ campo, mensaje: motivo }) => (
            <li key={campo}>
              {obtenerEtiqueta(campo) ?? campo}: {motivo}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
