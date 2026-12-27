import { DetalleSala } from 'compartido/administracion';
import { DatosHabilitado, DatosPuestos, formarCodigoPuesto } from 'compartido/catalogo';
import { and, eq } from 'drizzle-orm';
import { puesto } from '../../bd/esquema.ts';
import {
  type CambioEnCurso,
  crearErrorNoEncontrado,
  ErrorCambio,
  validarDatos,
} from './cambios.ts';
import { exigirSala } from './salas.ts';

/** Cuántos puestos repetidos se nombran en el mensaje; los demás solo se cuentan (plan de F02, §5). */
const MAXIMO_CODIGOS_EN_MENSAJE = 5;

const IdPuesto = DetalleSala.shape.puestos.element.shape.id;

/** Como "Ya existen estos puestos: A-12". `codigos` va en orden y no está vacía. */
function crearMensajePuestoRepetido(codigos: string[]): string {
  const nombrados = codigos.slice(0, MAXIMO_CODIGOS_EN_MENSAJE).join(', ');
  const restantes = codigos.length - MAXIMO_CODIGOS_EN_MENSAJE;
  return `Ya existen estos puestos: ${nombrados}${restantes > 0 ? ` y ${restantes} más` : ''}`;
}

/**
 * Id de un puesto **de esa sala, y de la biblioteca del cambio** (D-F02-05). Si no es de ellas, no existe o no es un UUID,
 * el mismo 404.
 */
async function exigirPuesto(
  cambio: CambioEnCurso,
  idSala: unknown,
  idPuesto: unknown,
): Promise<string> {
  const salaId = await exigirSala(cambio, idSala);
  const id = IdPuesto.safeParse(idPuesto);
  if (!id.success) throw crearErrorNoEncontrado();
  const [encontrado] = await cambio.bd
    .select({ id: puesto.id })
    .from(puesto)
    .where(and(eq(puesto.id, id.data), eq(puesto.salaId, salaId)));
  if (encontrado === undefined) throw crearErrorNoEncontrado();
  return encontrado.id;
}

/**
 * Añade a una sala los puestos de una fila, todos o ninguno (RF-F02-03, D-F02-10). La BD omite los que ya existen y
 * devuelve los que ha creado: si falta alguno, el error deshace la transacción y tampoco quedan los demás.
 */
export async function crearPuestos(
  cambio: CambioEnCurso,
  idSala: unknown,
  cuerpo: unknown,
): Promise<{ creados: number }> {
  const salaId = await exigirSala(cambio, idSala);
  const { fila, primero, ultimo } = validarDatos(DatosPuestos, cuerpo);
  const numeros = Array.from({ length: ultimo - primero + 1 }, (_, posicion) => primero + posicion);
  const creados = await cambio.bd
    .insert(puesto)
    .values(numeros.map((numero) => ({ salaId, fila, numero })))
    // Solo esa restricción: incumplir cualquier otra sigue siendo un error inesperado.
    .onConflictDoNothing({ target: [puesto.salaId, puesto.fila, puesto.numero] })
    .returning({ numero: puesto.numero });
  const numerosCreados = new Set(creados.map(({ numero }) => numero));
  // Se recorren los pedidos, que van en orden: `returning` no garantiza ninguno.
  const repetidos = numeros.filter((numero) => !numerosCreados.has(numero));
  if (repetidos.length > 0) {
    throw new ErrorCambio({
      estado: 409,
      codigo: 'PUESTO_REPETIDO',
      mensaje: crearMensajePuestoRepetido(
        repetidos.map((numero) => formarCodigoPuesto(fila, numero)),
      ),
    });
  }
  return { creados: creados.length };
}

/** Deshabilita un puesto o vuelve a habilitarlo. Si ya estaba así, también termina bien (CA-F02-04.4). */
export async function actualizarPuesto(
  cambio: CambioEnCurso,
  idSala: unknown,
  idPuesto: unknown,
  cuerpo: unknown,
): Promise<undefined> {
  const id = await exigirPuesto(cambio, idSala, idPuesto);
  const { habilitado } = validarDatos(DatosHabilitado, cuerpo);
  await cambio.bd.update(puesto).set({ habilitado }).where(eq(puesto.id, id));
}

/** Elimina un puesto; los demás conservan su código (CA-F02-05.1). */
export async function eliminarPuesto(
  cambio: CambioEnCurso,
  idSala: unknown,
  idPuesto: unknown,
): Promise<undefined> {
  const id = await exigirPuesto(cambio, idSala, idPuesto);
  await cambio.bd.delete(puesto).where(eq(puesto.id, id));
}
