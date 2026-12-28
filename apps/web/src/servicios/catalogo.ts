import { Biblioteca, DetalleBiblioteca, DetalleSala } from 'compartido/administracion';
import { RespuestaError } from 'compartido/errores';
import { esRechazoDeSesion } from './administracion.ts';
import { fetchConLimite } from './peticion.ts';
import { repetirConsultaSesion } from './sesion.ts';

export type ResultadoConsulta<Recurso> =
  | { estado: 'encontrado'; datos: Recurso }
  | { estado: 'no_encontrado' }
  | { estado: 'sin_conexion' };

/** Lo único que se usa de un esquema compartido. */
type Esquema<Recurso> = {
  safeParse(valor: unknown): { success: true; data: Recurso } | { success: false };
};

const esId = (texto: string) => Biblioteca.shape.id.safeParse(texto).success;

/** El recurso es ajeno o no existe. Se mira el código, no el número: un proxy también puede responder 404. */
function esNoEncontrado(cuerpo: unknown): boolean {
  const respuesta = RespuestaError.safeParse(cuerpo);
  return respuesta.success && respuesta.data.error.codigo === 'NO_ENCONTRADO';
}

/**
 * Consulta un recurso del catálogo (D-F02-21). Nunca rechaza. Si la API rechaza la petición por la sesión o el rol, antes
 * se vuelve a consultar la sesión, como en `listarBibliotecas`: si han cambiado, `RutaProtegida` retira la página.
 */
async function consultar<Recurso>(
  ruta: string,
  esquema: Esquema<Recurso>,
): Promise<ResultadoConsulta<Recurso>> {
  try {
    const respuesta = await fetchConLimite(ruta);
    const cuerpo: unknown = await respuesta.json();
    if (respuesta.ok) {
      const recurso = esquema.safeParse(cuerpo);
      return recurso.success
        ? { estado: 'encontrado', datos: recurso.data }
        : { estado: 'sin_conexion' };
    }
    if (esNoEncontrado(cuerpo)) return { estado: 'no_encontrado' };
    if (esRechazoDeSesion(cuerpo)) await repetirConsultaSesion();
    return { estado: 'sin_conexion' };
  } catch {
    // Error de red, tiempo agotado (aborto) o cuerpo que no es JSON.
    return { estado: 'sin_conexion' };
  }
}

/**
 * Una biblioteca con su horario y sus salas (RF-F02-01). Un id que no es un UUID no se pide: si es muy largo, la API no
 * responde 404, y parecería que no hay conexión (D-F02-21).
 */
export async function obtenerBiblioteca(id: string): Promise<ResultadoConsulta<DetalleBiblioteca>> {
  if (!esId(id)) return { estado: 'no_encontrado' };
  return consultar(`/api/administracion/bibliotecas/${id}`, DetalleBiblioteca);
}

/** Una sala con sus puestos (RF-F02-04). Los ids, como en `obtenerBiblioteca`. */
export async function obtenerSala(
  id: string,
  idSala: string,
): Promise<ResultadoConsulta<DetalleSala>> {
  if (!esId(id) || !esId(idSala)) return { estado: 'no_encontrado' };
  return consultar(`/api/administracion/bibliotecas/${id}/salas/${idSala}`, DetalleSala);
}
