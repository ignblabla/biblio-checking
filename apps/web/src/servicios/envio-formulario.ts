import type { CampoError } from 'compartido/errores';
import { type RefObject, type SubmitEvent, useEffect, useRef, useState } from 'react';
import { crearEnvioUnico } from './envio-unico.ts';
import type { ResultadoEnvio } from './sesion.ts';
import type { ResultadoValidacion } from './validacion.ts';

const MENSAJE_DATOS_NO_VALIDOS = 'Revisa los datos marcados';

type Fallo = Extract<ResultadoEnvio, { esCorrecto: false }>;

/** Lo escrito en un formulario, por nombre de campo. Una casilla sin marcar no aparece. */
export type ValoresFormulario = Readonly<Record<string, FormDataEntryValue>>;

/**
 * Envío de un formulario, sin su aspecto (RNF-F01-07, D-F01-13, D-F02-16). El botón y la tecla Intro pasan por el mismo
 * `alPulsar`, así que comparten el bloqueo de envíos repetidos. Tras un envío correcto:
 * - con `alEnviar`, sigue en "Enviando…" hasta que se cambia de página;
 * - sin él, el usuario se queda (CA-F01-04.6): se puede volver a enviar, los campos vuelven a su valor inicial (las
 *   contraseñas, vacías) y el foco no se mueve.
 *
 * Los 15 segundos los pone la petición de `enviar`, no el hook (`fetchConLimite`).
 */
export function useEnvioFormulario<Datos>({
  validar,
  enviar,
  alEnviar,
}: {
  validar: (valores: ValoresFormulario) => ResultadoValidacion<Datos>;
  enviar: (datos: Datos) => Promise<ResultadoEnvio>;
  alEnviar?: (() => void) | undefined;
}): {
  /** Para el `ref` del `<form>`. */
  formulario: RefObject<HTMLFormElement | null>;
  /** Para el `onSubmit` del `<form>`. */
  alPulsar: (evento: SubmitEvent<HTMLFormElement>) => Promise<void>;
  estaEnviando: boolean;
  fallo: Fallo | null;
  /** Errores de los campos, sin el que ya es el mensaje general. */
  erroresDelResumen: readonly CampoError[];
  buscarError: (campo: string) => string | undefined;
  esExitoVisible: boolean;
  /** Envíos correctos hasta ahora: da una `key` distinta a cada confirmación. */
  guardados: number;
} {
  const formulario = useRef<HTMLFormElement>(null);
  const [enviarUnaVez] = useState(() => crearEnvioUnico({ esRepetible: alEnviar === undefined }));
  const [estaEnviando, setEstaEnviando] = useState(false);
  const [fallo, setFallo] = useState<Fallo | null>(null);
  const [guardados, setGuardados] = useState(0);
  const [esExitoVisible, setEsExitoVisible] = useState(false);

  // Después de pintar los errores: el lector de pantalla lee el campo enfocado con su error ya asociado. Los controles van
  // en el orden de la página, así que el primero con error es el primero que ve el usuario.
  useEffect(() => {
    const controles = [...(formulario.current?.elements ?? [])];
    const erroneo = controles.find(
      (control) => buscarErrorEn(fallo, control.getAttribute('name')) !== undefined,
    );
    if (erroneo instanceof HTMLElement) {
      erroneo.focus();
    }
  }, [fallo]);

  async function procesar(valores: ValoresFormulario): Promise<ResultadoEnvio> {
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

  return {
    formulario,
    alPulsar,
    estaEnviando,
    fallo,
    // Si el único error ya es el mensaje general (email repetido), no se repite en la lista.
    erroresDelResumen: (fallo?.campos ?? []).filter(({ mensaje }) => mensaje !== fallo?.mensaje),
    buscarError: (campo) => buscarErrorEn(fallo, campo),
    esExitoVisible,
    guardados,
  };
}

function buscarErrorEn(fallo: Fallo | null, nombre: string | null): string | undefined {
  return fallo?.campos.find(({ campo }) => campo === nombre)?.mensaje;
}
