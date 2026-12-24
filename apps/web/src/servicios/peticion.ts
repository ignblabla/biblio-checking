/** Límite de las consultas, `GET` (C-10, C-19): el mismo que el de la consulta de salud. */
export const LIMITE_CONSULTA_MS = 6000;
/** Límite de los envíos (C-14): más amplio, porque uno cortado puede haberse completado. */
export const LIMITE_ENVIO_MS = 15_000;

export const MENSAJE_SIN_CONEXION = 'No se puede conectar con el servidor';

/**
 * `fetch` con límite de tiempo, que incluye leer el cuerpo (D-F01-12). Lo usan las consultas propias y el cliente de
 * Better Auth, que no tiene límite e ignora su opción `timeout` al consultar la sesión. Se cancela con una señal propia:
 * si se usara la del cliente, este creería que otra consulta ha sustituido a la actual y nunca saldría de "comprobando".
 */
export async function fetchConLimite(
  url: string | URL | Request,
  opciones: RequestInit = {},
): Promise<Response> {
  const metodo = opciones.method ?? (url instanceof Request ? url.method : 'GET');
  const limite = metodo.toUpperCase() === 'GET' ? LIMITE_CONSULTA_MS : LIMITE_ENVIO_MS;

  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), limite);
  const senales = [controlador.signal, ...(opciones.signal ? [opciones.signal] : [])];
  try {
    const respuesta = await fetch(url, { ...opciones, signal: AbortSignal.any(senales) });
    const cuerpo = await respuesta.text();
    return new Response(cuerpo === '' ? null : cuerpo, {
      status: respuesta.status,
      statusText: respuesta.statusText,
      headers: respuesta.headers,
    });
  } finally {
    clearTimeout(temporizador);
  }
}
