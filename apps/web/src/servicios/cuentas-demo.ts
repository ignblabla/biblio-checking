import { CuentaDemo } from 'compartido/cuentas';
import { fetchConLimite } from './peticion.ts';

/**
 * Datos de acceso de las cuentas de demo (CA-F01-07.1). Devuelve una lista vacía si no hay nada que mostrar: fuera de la
 * demo la API responde 404 (CA-F01-07.3), y un fallo o unos datos no válidos tampoco se muestran (CA-F01-07.4, C-20).
 * Nunca rechaza.
 */
export async function listarCuentasDemo(): Promise<CuentaDemo[]> {
  try {
    const respuesta = await fetchConLimite('/api/cuentas-demo');
    if (!respuesta.ok) return [];
    const cuerpo: unknown = await respuesta.json();
    // Una sola cuenta no válida descarta la lista: `parse` lanza un error.
    return Array.isArray(cuerpo) ? cuerpo.map((cuenta) => CuentaDemo.parse(cuenta)) : [];
  } catch {
    // Error de red, tiempo agotado (aborto), cuerpo que no es JSON o datos no válidos.
    return [];
  }
}
