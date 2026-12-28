import { ListaBibliotecas } from 'compartido/administracion';
import { RespuestaError } from 'compartido/errores';
import { fetchConLimite } from './peticion.ts';
import { repetirConsultaSesion } from './sesion.ts';

/** La API ha rechazado la petición porque la sesión o el rol ya no son los que conoce la web. */
export function esRechazoDeSesion(cuerpo: unknown): boolean {
  const respuesta = RespuestaError.safeParse(cuerpo);
  if (!respuesta.success) return false;
  const { codigo } = respuesta.data.error;
  return codigo === 'NO_AUTENTICADO' || codigo === 'PROHIBIDO';
}

/**
 * Bibliotecas asignadas al administrador (RF-F01-06), o `null` si no se han podido obtener (CA-F01-06.4). Nunca rechaza.
 * Si la API rechaza la petición por la sesión o el rol, antes se vuelve a consultar la sesión, una sola vez: si han
 * cambiado, `RutaProtegida` retira la página (CA-F01-06.5). Se mira el código, no el número (D-F01-12).
 */
export async function listarBibliotecas(): Promise<ListaBibliotecas | null> {
  try {
    const respuesta = await fetchConLimite('/api/administracion/bibliotecas');
    const cuerpo: unknown = await respuesta.json();
    if (respuesta.ok) {
      const bibliotecas = ListaBibliotecas.safeParse(cuerpo);
      return bibliotecas.success ? bibliotecas.data : null;
    }
    if (esRechazoDeSesion(cuerpo)) await repetirConsultaSesion();
    return null;
  } catch {
    // Error de red, tiempo agotado (aborto) o cuerpo que no es JSON.
    return null;
  }
}
