import {
  type MouseEvent,
  type SyntheticEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { crearEnvioUnico } from '../servicios/envio-unico.ts';
import type { ResultadoEnvio } from '../servicios/sesion.ts';
import estilosBoton from './Boton.module.css';
import estilos from './CuadroConfirmacion.module.css';
import estilosFormulario from './Formulario.module.css';

/**
 * Al abrirse, el cuadro no atiende al ratón ni al toque durante este tiempo (D-F02-23). El segundo clic de un doble clic cae
 * en lo que acaba de aparecer debajo, y no todos los móviles lo cuentan como segundo (`detail`). 500 ms es lo que Windows
 * espera como máximo, si no se cambia, entre los dos clics. Se miden con el reloj de la página (`performance.now()`).
 */
const ESPERA_TRAS_ABRIR_MS = 500;

/**
 * Pide confirmación antes de eliminar algo (RF-F02-05, D-F02-14, D-F02-22), o muestra las acciones de un puesto (D-F02-23):
 * la principal, que se envía desde aquí, y si hay otra, `accionSecundaria`, que no envía nada. Está abierto mientras está en la
 * página: quien lo usa lo retira en `alCancelar`, y ahí devuelve el foco al botón que lo abrió.
 *
 * Mientras se envía no se puede cerrar. Si el envío falla, el mensaje sale aquí y se reintenta con el mismo botón. Si es
 * correcto, sigue en "Enviando…" hasta que `enviar` cambie la página.
 */
export function CuadroConfirmacion({
  titulo,
  texto,
  textoConfirmar,
  enviar,
  accionSecundaria,
  alCancelar,
}: {
  titulo: string;
  texto: string;
  /** Dice lo que hace: "Eliminar sala". */
  textoConfirmar: string;
  enviar: () => Promise<ResultadoEnvio>;
  /** Tercer botón. Durante el envío no hace nada, como "Cancelar". */
  accionSecundaria?: { texto: string; alPulsar: () => void };
  alCancelar: () => void;
}) {
  const id = useId();
  const cuadro = useRef<HTMLDialogElement>(null);
  const botonCancelar = useRef<HTMLButtonElement>(null);
  const botonConfirmar = useRef<HTMLButtonElement>(null);
  const instanteApertura = useRef(0);
  const [enviarUnaVez] = useState(() => crearEnvioUnico());
  const [estaEnviando, setEstaEnviando] = useState(false);
  const [mensajeFallo, setMensajeFallo] = useState('');

  useLayoutEffect(() => {
    const elemento = cuadro.current;
    elemento?.showModal();
    instanteApertura.current = performance.now();
    // Así, Intro no elimina nada sin querer.
    botonCancelar.current?.focus();
    return () => elemento?.close();
  }, []);

  /**
   * El segundo clic de un doble clic, o el segundo toque, no llega a ningún botón, tampoco a "Cancelar" (D-F02-23). Al bajar el
   * botón del ratón, además, no mueve el foco: en "Eliminar puesto", el Intro siguiente eliminaría.
   */
  function ignorarSegundoClic(evento: MouseEvent): void {
    // Sin puntero: con el teclado o con un lector de pantalla. Nunca se ignora.
    if (evento.detail === 0) return;
    const esSegundo = evento.detail > 1;
    const esReciente = performance.now() - instanteApertura.current < ESPERA_TRAS_ABRIR_MS;
    if (!esSegundo && !esReciente) return;
    evento.stopPropagation();
    evento.preventDefault();
  }

  async function confirmar(): Promise<void> {
    const resultado = await enviarUnaVez(() => {
      setMensajeFallo('');
      setEstaEnviando(true);
      return enviar();
    });
    if (resultado === null || resultado.esCorrecto) return;
    setEstaEnviando(false);
    setMensajeFallo(resultado.mensaje);
  }

  function impedirCierre(evento: SyntheticEvent): void {
    if (estaEnviando) evento.preventDefault();
  }

  /** Con "Cancelar" o con Escape. */
  function alCerrarse(): void {
    // En desarrollo, StrictMode lo cierra y lo vuelve a abrir: el evento llega con el cuadro abierto.
    if (cuadro.current === null || cuadro.current.open) return;
    if (estaEnviando) {
      // El navegador puede cerrarlo aunque se le impida: no todos conocen `closedby`.
      cuadro.current.showModal();
      botonConfirmar.current?.focus();
      return;
    }
    alCancelar();
  }

  return (
    <dialog
      ref={cuadro}
      closedby={estaEnviando ? 'none' : 'closerequest'}
      aria-labelledby={`${id}-titulo`}
      aria-describedby={`${id}-texto`}
      className={estilos.cuadro}
      onMouseDownCapture={ignorarSegundoClic}
      onClickCapture={ignorarSegundoClic}
      onCancel={impedirCierre}
      onClose={alCerrarse}
    >
      <h2 id={`${id}-titulo`} className={estilos.titulo}>
        {titulo}
      </h2>
      <p id={`${id}-texto`} className={estilos.texto}>
        {texto}
      </p>
      <div role="alert" className={estilosFormulario.resumen}>
        {mensajeFallo === '' ? null : <p>{mensajeFallo}</p>}
      </div>
      <div className={estilos.acciones}>
        {/* Ninguno se deshabilita durante el envío: perdería el foco (C-15 de F01). */}
        <button
          ref={botonCancelar}
          type="button"
          aria-disabled={estaEnviando ? true : undefined}
          className={`${estilosBoton.boton} ${estilosBoton.secundario}`}
          onClick={() => {
            if (!estaEnviando) cuadro.current?.close();
          }}
        >
          Cancelar
        </button>
        <button
          ref={botonConfirmar}
          type="button"
          className={estilosBoton.boton}
          onClick={() => void confirmar()}
        >
          {estaEnviando ? 'Enviando…' : textoConfirmar}
        </button>
        {accionSecundaria === undefined ? null : (
          <button
            type="button"
            aria-disabled={estaEnviando ? true : undefined}
            className={`${estilosBoton.boton} ${estilosBoton.secundario}`}
            onClick={() => {
              if (!estaEnviando) accionSecundaria.alPulsar();
            }}
          >
            {accionSecundaria.texto}
          </button>
        )}
      </div>
      <p role="status" className={estilosFormulario.soloLector}>
        {estaEnviando ? 'Enviando…' : null}
      </p>
    </dialog>
  );
}
