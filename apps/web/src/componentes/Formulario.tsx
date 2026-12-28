import { useEnvioFormulario, type ValoresFormulario } from '../servicios/envio-formulario.ts';
import type { ResultadoEnvio } from '../servicios/sesion.ts';
import type { ResultadoValidacion } from '../servicios/validacion.ts';
import estilosBoton from './Boton.module.css';
import { CampoFormulario, type DefinicionCampo } from './CampoFormulario.tsx';
import estilos from './Formulario.module.css';

/** Qué ocurre tras un envío correcto: se sale de la página o el usuario se queda en ella. */
type TrasEnviar =
  | { alEnviar: () => void; mensajeExito?: never }
  | { /** Confirmación que se muestra y se anuncia. */ mensajeExito: string; alEnviar?: never };

/**
 * Formulario accesible con una lista de campos (RNF-F01-06, D-F01-13). El envío, el foco y lo que ocurre después están en
 * `useEnvioFormulario`; aquí, lo que se ve. Con `mensajeExito`, el usuario se queda en la página (CA-F01-04.6).
 */
export function Formulario<Datos>({
  campos,
  valoresIniciales = {},
  cuenta,
  textoBoton,
  validar,
  enviar,
  alEnviar,
  mensajeExito,
}: {
  campos: readonly DefinicionCampo[];
  /** Por nombre de campo. */
  valoresIniciales?: Readonly<Record<string, string>>;
  /** Email de la cuenta, solo para que el gestor de contraseñas sepa cuál actualizar. */
  cuenta?: string;
  textoBoton: string;
  validar: (valores: ValoresFormulario) => ResultadoValidacion<Datos>;
  enviar: (datos: Datos) => Promise<ResultadoEnvio>;
} & TrasEnviar) {
  const {
    formulario,
    alPulsar,
    estaEnviando,
    fallo,
    erroresDelResumen,
    buscarError,
    esExitoVisible,
    guardados,
  } = useEnvioFormulario({ validar, enviar, alEnviar });

  return (
    <form
      ref={formulario}
      noValidate
      className={estilos.formulario}
      onSubmit={(evento) => void alPulsar(evento)}
    >
      <div role="alert" className={estilos.resumen}>
        {fallo === null ? null : <p>{fallo.mensaje}</p>}
        {erroresDelResumen.length === 0 ? null : (
          <ul>
            {erroresDelResumen.map(({ campo, mensaje }) => (
              <li key={campo}>
                {campos.find(({ nombre }) => nombre === campo)?.etiqueta ?? campo}: {mensaje}
              </li>
            ))}
          </ul>
        )}
      </div>
      {/* Sin `name`, no entra en el envío. `hidden` lo quita de la vista, del tabulador y del lector de pantalla. */}
      {cuenta === undefined ? null : (
        <input type="email" autoComplete="username" value={cuenta} readOnly hidden />
      )}
      {campos.map((campo) => (
        <CampoFormulario
          key={campo.nombre}
          {...campo}
          valorInicial={valoresIniciales[campo.nombre]}
          error={buscarError(campo.nombre)}
        />
      ))}
      <div className={estilos.acciones}>
        {/* No se deshabilita durante el envío: perdería el foco (C-15). */}
        <button type="submit" className={estilosBoton.boton}>
          {estaEnviando ? 'Enviando…' : textoBoton}
        </button>
        <div className={estilos.linea}>
          {/* La misma región siempre. La confirmación sí se ve, y es un elemento nuevo cada vez: así se anuncia aunque se repita. */}
          <p role="status" className={esExitoVisible ? estilos.confirmacion : estilos.soloLector}>
            {estaEnviando ? 'Enviando…' : null}
            {esExitoVisible ? <span key={guardados}>{mensajeExito}</span> : null}
          </p>
        </div>
      </div>
    </form>
  );
}
