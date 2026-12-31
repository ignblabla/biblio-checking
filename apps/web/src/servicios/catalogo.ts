import { Biblioteca, DetalleBiblioteca, DetalleSala } from 'compartido/administracion';
import type { DatosHabilitado, DatosPuestos, DatosSala, Horario } from 'compartido/catalogo';
import { type CodigoError, RespuestaError } from 'compartido/errores';
import { esRechazoDeSesion } from './administracion.ts';
import { fetchConLimite } from './peticion.ts';
import { interpretarError, repetirConsultaSesion, type ResultadoEnvio } from './sesion.ts';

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

// --- Cambios --------------------------------------------------------------------------------------------------------

/** Resultado de un cambio. `codigo` es `null` si no ha habido respuesta de la API: no se sabe si se ha guardado. */
export type ResultadoCambio =
  | Extract<ResultadoEnvio, { esCorrecto: true }>
  | (Extract<ResultadoEnvio, { esCorrecto: false }> & { codigo: CodigoError | null });

/**
 * Envía un cambio del catálogo (D-F02-17, D-F02-22). Nunca rechaza. Los 15 segundos los pone `fetchConLimite`. Sin cuerpo no
 * lleva `Content-Type`: Fastify rechazaría la petición con un 400. Un rechazo de la sesión o del rol, como en `consultar`.
 */
async function enviarCambio(
  metodo: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  ruta: string,
  cuerpo?: object,
): Promise<ResultadoCambio> {
  let error: RespuestaError['error'] | null = null;
  try {
    const respuesta = await fetchConLimite(ruta, {
      method: metodo,
      ...(cuerpo === undefined
        ? {}
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) }),
    });
    if (respuesta.ok) return { esCorrecto: true };
    const rechazo: unknown = await respuesta.json();
    if (esRechazoDeSesion(rechazo)) await repetirConsultaSesion();
    error = RespuestaError.safeParse(rechazo).data?.error ?? null;
  } catch {
    // Error de red, tiempo agotado (aborto) o cuerpo que no es JSON: no hay error de la API.
  }
  return { ...interpretarError(error), codigo: error?.codigo ?? null };
}

/** Crea una sala sin puestos (CA-F02-02.1). */
export function crearSala(id: string, { nombre }: DatosSala): Promise<ResultadoCambio> {
  return enviarCambio('POST', `/api/administracion/bibliotecas/${id}/salas`, { nombre });
}

/** Cambia el nombre de una sala (CA-F02-02.4). */
export function renombrarSala(
  id: string,
  idSala: string,
  { nombre }: DatosSala,
): Promise<ResultadoCambio> {
  return enviarCambio('PATCH', `/api/administracion/bibliotecas/${id}/salas/${idSala}`, { nombre });
}

/** Elimina una sala y sus puestos (CA-F02-05.2). */
export function eliminarSala(id: string, idSala: string): Promise<ResultadoCambio> {
  return enviarCambio('DELETE', `/api/administracion/bibliotecas/${id}/salas/${idSala}`);
}

/** Guarda el horario de los siete días: solo lleva los que abre (CA-F02-06.1). */
export function actualizarHorario(id: string, horario: Horario): Promise<ResultadoCambio> {
  return enviarCambio('PUT', `/api/administracion/bibliotecas/${id}/horario`, horario);
}

/** Añade a una sala los puestos de una fila, todos o ninguno (CA-F02-03.1, CA-F02-03.3). */
export function crearPuestos(
  id: string,
  idSala: string,
  { fila, primero, ultimo }: DatosPuestos,
): Promise<ResultadoCambio> {
  return enviarCambio('POST', `/api/administracion/bibliotecas/${id}/salas/${idSala}/puestos`, {
    fila,
    primero,
    ultimo,
  });
}

/** Deshabilita un puesto o vuelve a habilitarlo (CA-F02-04.2, CA-F02-04.3). */
export function actualizarPuesto(
  id: string,
  idSala: string,
  idPuesto: string,
  { habilitado }: DatosHabilitado,
): Promise<ResultadoCambio> {
  return enviarCambio(
    'PATCH',
    `/api/administracion/bibliotecas/${id}/salas/${idSala}/puestos/${idPuesto}`,
    { habilitado },
  );
}

/** Elimina un puesto (CA-F02-05.1). */
export function eliminarPuesto(
  id: string,
  idSala: string,
  idPuesto: string,
): Promise<ResultadoCambio> {
  return enviarCambio(
    'DELETE',
    `/api/administracion/bibliotecas/${id}/salas/${idSala}/puestos/${idPuesto}`,
  );
}
