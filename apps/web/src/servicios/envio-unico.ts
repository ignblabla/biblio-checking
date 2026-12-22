/** Envía una petición, o devuelve `null` sin hacer nada si ya hay otra en curso o una que terminó bien. */
export type EnvioUnico = <Resultado extends { esCorrecto: boolean }>(
  peticion: () => Promise<Resultado>,
) => Promise<Resultado | null>;

/**
 * Bloqueo de los envíos repetidos (CA-RNF-F01-07.2, D-F01-13). Es una variable, no un estado de React: se activa en la
 * misma llamada, así que dos envíos seguidos no pueden verlo libre. Si el envío falla, se libera; si es correcto, sigue
 * bloqueado, porque la página va a cambiar. Cada formulario crea el suyo.
 */
export function crearEnvioUnico(): EnvioUnico {
  let esBloqueado = false;

  return async (peticion) => {
    if (esBloqueado) return null;
    esBloqueado = true;
    let esCorrecto = false;
    try {
      const resultado = await peticion();
      esCorrecto = resultado.esCorrecto;
      return resultado;
    } finally {
      esBloqueado = esCorrecto;
    }
  };
}
