import type { DetalleBiblioteca, DetalleSala, ListaBibliotecas } from 'compartido/administracion';
import { and, count, eq, sql } from 'drizzle-orm';
import type { ConexionBd } from '../../bd/conexion.ts';
import { asignacion, biblioteca, horarioDia, puesto, sala } from '../../bd/esquema.ts';

/** Lo único que necesita una consulta: una conexión o una transacción. */
type Lector = Pick<ConexionBd['bd'], 'select'>;

/** Datos de una biblioteca en la lista de la administración (plan de F01, §5). */
const COLUMNAS = { id: biblioteca.id, nombre: biblioteca.nombre };

/**
 * Bibliotecas asignadas al administrador, y solo esas (RF-F01-06), ordenadas por nombre con las reglas del español: el
 * orden no depende de la configuración de cada BD (plan de F01, §5).
 */
export async function listarBibliotecas(
  conexion: ConexionBd,
  administradorId: string,
): Promise<ListaBibliotecas> {
  return conexion.bd
    .select(COLUMNAS)
    .from(biblioteca)
    .innerJoin(asignacion, eq(asignacion.bibliotecaId, biblioteca.id))
    .where(eq(asignacion.administradorId, administradorId))
    .orderBy(sql`${biblioteca.nombre} collate "es-x-icu"`);
}

/** Hora de PostgreSQL (`08:00:00`) con el formato del contrato (`08:00`; plan de F02, §5). */
function formatearHora(hora: string): string {
  return hora.slice(0, 5);
}

/** Días que abre una biblioteca, de lunes a domingo (RF-F02-06). */
async function listarHorario(
  bd: Lector,
  bibliotecaId: string,
): Promise<DetalleBiblioteca['horario']> {
  const dias = await bd
    .select()
    .from(horarioDia)
    .where(eq(horarioDia.bibliotecaId, bibliotecaId))
    .orderBy(horarioDia.dia);
  return dias.map(({ dia, horaApertura, horaCierre }) => ({
    dia,
    apertura: formatearHora(horaApertura),
    cierre: formatearHora(horaCierre),
  }));
}

/** Salas de una biblioteca con sus recuentos de puestos (CA-F02-01.2), ordenadas con las reglas del español. */
async function listarSalas(bd: Lector, bibliotecaId: string): Promise<DetalleBiblioteca['salas']> {
  return bd
    .select({
      id: sala.id,
      nombre: sala.nombre,
      puestos: count(puesto.id),
      habilitados: sql`count(*) filter (where ${puesto.habilitado})`.mapWith(Number),
    })
    .from(sala)
    .leftJoin(puesto, eq(puesto.salaId, sala.id))
    .where(eq(sala.bibliotecaId, bibliotecaId))
    .groupBy(sala.id)
    .orderBy(sql`${sala.nombre} collate "es-x-icu"`);
}

/**
 * Biblioteca asignada al administrador, con su horario y sus salas (RF-F02-01), o `undefined` si es ajena **o** no
 * existe: una sola consulta lo decide, para no poder distinguir los dos casos (CA-F01-06.2, D-F01-09). `bibliotecaId`
 * debe ser un UUID: con otro texto, PostgreSQL falla.
 *
 * `repeatable read` lee las tres consultas como una sola foto, sin bloquear a nadie: nunca mezcla el horario de antes de
 * un cambio con las salas de después (C-05, D-F02-20).
 */
export async function obtenerBiblioteca(
  conexion: ConexionBd,
  administradorId: string,
  bibliotecaId: string,
): Promise<Omit<DetalleBiblioteca, 'esDemo'> | undefined> {
  return conexion.bd.transaction(
    async (tx) => {
      const [encontrada] = await tx
        .select({
          ...COLUMNAS,
          direccion: biblioteca.direccion,
          zonaHoraria: biblioteca.zonaHoraria,
        })
        .from(biblioteca)
        .innerJoin(asignacion, eq(asignacion.bibliotecaId, biblioteca.id))
        .where(
          and(eq(asignacion.administradorId, administradorId), eq(biblioteca.id, bibliotecaId)),
        );
      if (encontrada === undefined) return undefined;
      return {
        ...encontrada,
        horario: await listarHorario(tx, bibliotecaId),
        salas: await listarSalas(tx, bibliotecaId),
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}

/**
 * Sala con sus puestos, por fila y número (RF-F02-04), o `undefined` si no existe **en esa biblioteca** o la biblioteca
 * es ajena. Se busca con toda su ruta (D-F02-05), y en una sola consulta: una sala que se elimina a la vez no aparece
 * como si existiera sin puestos. Los dos identificadores deben ser UUID.
 */
export async function obtenerSala(
  conexion: ConexionBd,
  administradorId: string,
  bibliotecaId: string,
  salaId: string,
): Promise<Omit<DetalleSala, 'esDemo'> | undefined> {
  const filas = await conexion.bd
    .select({
      id: sala.id,
      nombre: sala.nombre,
      biblioteca: COLUMNAS,
      puesto: {
        id: puesto.id,
        fila: puesto.fila,
        numero: puesto.numero,
        habilitado: puesto.habilitado,
      },
    })
    .from(sala)
    .innerJoin(biblioteca, eq(biblioteca.id, sala.bibliotecaId))
    .innerJoin(asignacion, eq(asignacion.bibliotecaId, biblioteca.id))
    .leftJoin(puesto, eq(puesto.salaId, sala.id))
    .where(
      and(
        eq(asignacion.administradorId, administradorId),
        eq(biblioteca.id, bibliotecaId),
        eq(sala.id, salaId),
      ),
    )
    .orderBy(puesto.fila, puesto.numero);
  const [primera] = filas;
  if (primera === undefined) return undefined;
  return {
    id: primera.id,
    nombre: primera.nombre,
    biblioteca: primera.biblioteca,
    // Una sala sin puestos da una sola fila, con el puesto a nulo.
    puestos: filas.flatMap((fila) => fila.puesto ?? []),
  };
}
