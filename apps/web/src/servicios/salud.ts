import { RespuestaSalud } from 'compartido/salud';

/** Límite de la consulta de salud en la web: por encima de los 5 s del servidor (plan de F00 §6). */
export const LIMITE_SALUD_MS = 6000;

/** Código HTTP que corresponde a cada valor de `estado` en el contrato (plan de F00 §4). */
const CODIGO_POR_ESTADO = { ok: 200, degradado: 503 } as const;

/**
 * Consulta `GET /api/salud` (RF-F00-02, D-F00-19). Devuelve la respuesta solo si el cuerpo cumple
 * `RespuestaSalud` y el código HTTP es el de su `estado` (`200` + `ok`, `503` + `degradado`).
 * Cualquier otra combinación, un error de red o no recibir respuesta en `LIMITE_SALUD_MS` devuelve `null`.
 * Nunca rechaza.
 */
export async function obtenerSalud(): Promise<RespuestaSalud | null> {
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), LIMITE_SALUD_MS);
  try {
    const respuesta = await fetch('/api/salud', { signal: controlador.signal });
    const cuerpo: unknown = await respuesta.json();
    const resultado = RespuestaSalud.safeParse(cuerpo);
    if (!resultado.success) {
      return null;
    }
    return CODIGO_POR_ESTADO[resultado.data.estado] === respuesta.status ? resultado.data : null;
  } catch {
    // Error de red, tiempo agotado (aborto) o cuerpo que no es JSON.
    return null;
  } finally {
    clearTimeout(temporizador);
  }
}
