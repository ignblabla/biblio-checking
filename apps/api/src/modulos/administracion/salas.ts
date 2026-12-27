import { DetalleSala } from 'compartido/administracion';
import { DatosSala } from 'compartido/catalogo';
import { and, eq } from 'drizzle-orm';
import { sala } from '../../bd/esquema.ts';
import {
  type CambioEnCurso,
  crearErrorNoEncontrado,
  ErrorCambio,
  validarDatos,
} from './cambios.ts';

/** Máximo de salas de una biblioteca (RF-F02-02, C-01). Lo garantiza el bloqueo de la biblioteca (D-F02-03). */
const MAXIMO_SALAS = 50;

const MENSAJE_LIMITE_SALAS = `Una biblioteca admite ${MAXIMO_SALAS} salas como máximo`;
const MENSAJE_SALA_REPETIDA = 'Ya existe una sala con ese nombre en esta biblioteca';

/** Código de PostgreSQL de una restricción única incumplida, y el índice del nombre de sala (D-F02-09). */
const VIOLACION_UNICIDAD = '23505';
const INDICE_NOMBRE_SALA = 'sala_biblioteca_nombre_unico';

/** Drizzle envuelve el error de PostgreSQL: el código y la restricción están en `cause`. */
function esNombreRepetido(error: unknown): boolean {
  const causa: unknown = error instanceof Error ? error.cause : undefined;
  return (
    causa instanceof Error &&
    'code' in causa &&
    causa.code === VIOLACION_UNICIDAD &&
    'constraint' in causa &&
    causa.constraint === INDICE_NOMBRE_SALA
  );
}

/** Guarda un nombre de sala. Solo traduce el nombre repetido; cualquier otro error sigue siendo inesperado. */
async function guardarNombre<T>(guardar: () => Promise<T>): Promise<T> {
  try {
    return await guardar();
  } catch (error) {
    if (!esNombreRepetido(error)) throw error;
    throw new ErrorCambio({ estado: 409, codigo: 'SALA_REPETIDA', mensaje: MENSAJE_SALA_REPETIDA });
  }
}

/** Id de una sala **de la biblioteca del cambio** (D-F02-05). Si no es de ella, no existe o no es un UUID, el mismo 404. */
export async function exigirSala(cambio: CambioEnCurso, idSala: unknown): Promise<string> {
  const id = DetalleSala.shape.id.safeParse(idSala);
  if (!id.success) throw crearErrorNoEncontrado();
  const [encontrada] = await cambio.bd
    .select({ id: sala.id })
    .from(sala)
    .where(and(eq(sala.id, id.data), eq(sala.bibliotecaId, cambio.bibliotecaId)));
  if (encontrada === undefined) throw crearErrorNoEncontrado();
  return encontrada.id;
}

/** Crea una sala sin puestos (CA-F02-02.1). El máximo se mira antes que el nombre repetido (D-F02-19). */
export async function crearSala(cambio: CambioEnCurso, cuerpo: unknown): Promise<{ id: string }> {
  const { nombre } = validarDatos(DatosSala, cuerpo);
  const { bd, bibliotecaId } = cambio;
  if ((await bd.$count(sala, eq(sala.bibliotecaId, bibliotecaId))) >= MAXIMO_SALAS) {
    throw new ErrorCambio({ estado: 409, codigo: 'LIMITE_SALAS', mensaje: MENSAJE_LIMITE_SALAS });
  }
  const [creada] = await guardarNombre(() =>
    bd.insert(sala).values({ bibliotecaId, nombre }).returning({ id: sala.id }),
  );
  if (creada === undefined) throw new Error('no se ha creado la sala');
  return creada;
}

/** Cambia el nombre de una sala, que conserva sus puestos (CA-F02-02.4). */
export async function renombrarSala(
  cambio: CambioEnCurso,
  idSala: unknown,
  cuerpo: unknown,
): Promise<undefined> {
  const id = await exigirSala(cambio, idSala);
  const { nombre } = validarDatos(DatosSala, cuerpo);
  await guardarNombre(() => cambio.bd.update(sala).set({ nombre }).where(eq(sala.id, id)));
}

/** Elimina una sala; la BD elimina sus puestos en cascada (CA-F02-05.2). */
export async function eliminarSala(cambio: CambioEnCurso, idSala: unknown): Promise<undefined> {
  const id = await exigirSala(cambio, idSala);
  await cambio.bd.delete(sala).where(eq(sala.id, id));
}
