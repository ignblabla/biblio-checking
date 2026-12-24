import { type SubmitEvent, useEffect, useRef, useState } from 'react';
import { crearEnvioUnico } from '../servicios/envio-unico.ts';
import type { ResultadoEnvio } from '../servicios/sesion.ts';
import type { ResultadoValidacion } from '../servicios/validacion.ts';
import estilosBoton from './Boton.module.css';
import { CampoFormulario, type DefinicionCampo } from './CampoFormulario.tsx';
import estilos from './Formulario.module.css';

const MENSAJE_DATOS_NO_VALIDOS = 'Revisa los datos marcados';

type Fallo = Extract<ResultadoEnvio, { esCorrecto: false }>;

/** Qué ocurre tras un envío correcto: se sale de la página o el usuario se queda en ella. */
type TrasEnviar =
  | { alEnviar: () => void; mensajeExito?: never }
  | { /** Confirmación que se muestra y se anuncia. */ mensajeExito: string; alEnviar?: never };

/**
 * Formulario accesible (RNF-F01-06, RNF-F01-07, D-F01-13). El botón y la tecla Intro pasan por el mismo `onSubmit`, así
 * que comparten el bloqueo de envíos repetidos. Tras un envío correcto:
 * - con `alEnviar`, sigue en "Enviando…" hasta que se cambia de página;
 * - con `mensajeExito`, el usuario se queda (CA-F01-04.6): se puede volver a enviar, los campos vuelven a su valor inicial
 *   (las contraseñas, vacías) y el foco no se mueve.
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
  /** Por nombre de campo. Aparte de `campos`, que no debe cambiar: si cambiara, el foco volvería al campo con error. */
  valoresIniciales?: Readonly<Record<string, string>>;
  /** Email de la cuenta, solo para que el gestor de contraseñas sepa cuál actualizar. */
  cuenta?: string;
  textoBoton: string;
  validar: (valores: unknown) => ResultadoValidacion<Datos>;
  enviar: (datos: Datos) => Promise<ResultadoEnvio>;
} & TrasEnviar) {
  const formulario = useRef<HTMLFormElement>(null);
  const [enviarUnaVez] = useState(() =>
    crearEnvioUnico({ esRepetible: mensajeExito !== undefined }),
  );
  const [estaEnviando, setEstaEnviando] = useState(false);
  const [fallo, setFallo] = useState<Fallo | null>(null);
  /** Envíos correctos hasta ahora: da una `key` distinta a cada confirmación. */
  const [guardados, setGuardados] = useState(0);
  const [esExitoVisible, setEsExitoVisible] = useState(false);

  // Después de pintar los errores: el lector de pantalla lee el campo enfocado con su error ya asociado.
  useEffect(() => {
    const erroneo = campos.find(({ nombre }) => buscarError(fallo, nombre) !== undefined);
    const elemento = erroneo && formulario.current?.elements.namedItem(erroneo.nombre);
    if (elemento instanceof HTMLElement) {
      elemento.focus();
    }
  }, [fallo, campos]);

  async function procesar(valores: unknown): Promise<ResultadoEnvio> {
    const validacion = validar(valores);
    if (!validacion.esValido) {
      return { esCorrecto: false, mensaje: MENSAJE_DATOS_NO_VALIDOS, campos: validacion.campos };
    }
    setEstaEnviando(true);
    return enviar(validacion.datos);
  }

  async function alPulsar(evento: SubmitEvent<HTMLFormElement>): Promise<void> {
    evento.preventDefault();
    const valores = Object.fromEntries(new FormData(evento.currentTarget));
    const resultado = await enviarUnaVez(() => {
      setFallo(null);
      setEsExitoVisible(false);
      return procesar(valores);
    });
    if (resultado === null) return;
    if (resultado.esCorrecto && alEnviar !== undefined) {
      alEnviar();
      return;
    }
    setEstaEnviando(false);
    if (!resultado.esCorrecto) {
      setFallo(resultado);
      return;
    }
    formulario.current?.reset();
    setGuardados((anteriores) => anteriores + 1);
    setEsExitoVisible(true);
  }

  // Si el único error ya es el mensaje general (email repetido), no se repite en la lista.
  const erroresDelResumen = (fallo?.campos ?? []).filter(
    ({ mensaje }) => mensaje !== fallo?.mensaje,
  );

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
          error={buscarError(fallo, campo.nombre)}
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

function buscarError(fallo: Fallo | null, nombre: string): string | undefined {
  return fallo?.campos.find(({ campo }) => campo === nombre)?.mensaje;
}
