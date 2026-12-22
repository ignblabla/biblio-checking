import { type CSSProperties, type SubmitEvent, useEffect, useRef, useState } from 'react';
import { crearEnvioUnico } from '../servicios/envio-unico.ts';
import type { ResultadoEnvio } from '../servicios/sesion.ts';
import type { ResultadoValidacion } from '../servicios/validacion.ts';
import { CampoFormulario, type DefinicionCampo } from './CampoFormulario.tsx';

const MENSAJE_DATOS_NO_VALIDOS = 'Revisa los datos marcados';

/** Fuera de la vista, pero no para los lectores de pantalla: el botón ya muestra el mismo texto. */
const SOLO_LECTOR: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
};

type Fallo = Extract<ResultadoEnvio, { esCorrecto: false }>;

/**
 * Formulario accesible (RNF-F01-06, RNF-F01-07, D-F01-13). El botón y la tecla Intro pasan por el mismo `onSubmit`, así
 * que comparten el bloqueo de envíos repetidos. Tras un envío correcto sigue en "Enviando…" hasta que se cambia de página.
 */
export function Formulario<Datos>({
  campos,
  textoBoton,
  validar,
  enviar,
  alEnviar,
}: {
  campos: readonly DefinicionCampo[];
  textoBoton: string;
  validar: (valores: unknown) => ResultadoValidacion<Datos>;
  enviar: (datos: Datos) => Promise<ResultadoEnvio>;
  /** Se llama tras un envío correcto. */
  alEnviar: () => void;
}) {
  const formulario = useRef<HTMLFormElement>(null);
  const [enviarUnaVez] = useState(crearEnvioUnico);
  const [estaEnviando, setEstaEnviando] = useState(false);
  const [fallo, setFallo] = useState<Fallo | null>(null);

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
      return procesar(valores);
    });
    if (resultado === null) return;
    if (resultado.esCorrecto) {
      alEnviar();
      return;
    }
    setEstaEnviando(false);
    setFallo(resultado);
  }

  // Si el único error ya es el mensaje general (email repetido), no se repite en la lista.
  const erroresDelResumen = (fallo?.campos ?? []).filter(
    ({ mensaje }) => mensaje !== fallo?.mensaje,
  );

  return (
    <form ref={formulario} noValidate onSubmit={(evento) => void alPulsar(evento)}>
      <div role="alert">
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
      {campos.map((campo) => (
        <CampoFormulario key={campo.nombre} {...campo} error={buscarError(fallo, campo.nombre)} />
      ))}
      {/* No se deshabilita durante el envío: perdería el foco (C-15). */}
      <button type="submit">{estaEnviando ? 'Enviando…' : textoBoton}</button>
      <p role="status" style={SOLO_LECTOR}>
        {estaEnviando ? 'Enviando…' : ''}
      </p>
    </form>
  );
}

function buscarError(fallo: Fallo | null, nombre: string): string | undefined {
  return fallo?.campos.find(({ campo }) => campo === nombre)?.mensaje;
}
