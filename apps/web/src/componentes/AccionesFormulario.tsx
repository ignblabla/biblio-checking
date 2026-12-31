import estilosBoton from './Boton.module.css';
import estilos from './Formulario.module.css';

/** El botón de envío de un formulario y la región que anuncia el envío y su confirmación. */
export function AccionesFormulario({
  textoBoton,
  estaEnviando,
  confirmacion = null,
}: {
  textoBoton: string;
  estaEnviando: boolean;
  /** Solo si el usuario se queda en la página. `clave`: distinta en cada envío correcto. */
  confirmacion?: { mensaje: string | undefined; clave: number } | null;
}) {
  return (
    <div className={estilos.acciones}>
      {/* No se deshabilita durante el envío: perdería el foco (C-15). */}
      <button type="submit" className={estilosBoton.boton}>
        {estaEnviando ? 'Enviando…' : textoBoton}
      </button>
      <div className={estilos.linea}>
        {/* La misma región siempre. La confirmación sí se ve, y es un elemento nuevo cada vez: así se anuncia aunque se repita. */}
        <p
          role="status"
          className={confirmacion === null ? estilos.soloLector : estilos.confirmacion}
        >
          {estaEnviando ? 'Enviando…' : null}
          {confirmacion === null ? null : (
            <span key={confirmacion.clave}>{confirmacion.mensaje}</span>
          )}
        </p>
      </div>
    </div>
  );
}
