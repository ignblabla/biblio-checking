import type { Biblioteca, ListaBibliotecas } from 'compartido/administracion';
import { and, eq, sql } from 'drizzle-orm';
import type { ConexionBd } from '../../bd/conexion.ts';
import { asignacion, biblioteca } from '../../bd/esquema.ts';

/** Datos de una biblioteca que ve la administración en F01 (plan de F01, §5). */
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

/**
 * Biblioteca asignada al administrador, o `undefined` si es ajena **o** no existe: una sola consulta, para no poder
 * distinguir los dos casos (CA-F01-06.2, D-F01-09). `bibliotecaId` debe ser un UUID: con otro texto, PostgreSQL falla.
 */
export async function obtenerBiblioteca(
  conexion: ConexionBd,
  administradorId: string,
  bibliotecaId: string,
): Promise<Biblioteca | undefined> {
  const [fila] = await conexion.bd
    .select(COLUMNAS)
    .from(biblioteca)
    .innerJoin(asignacion, eq(asignacion.bibliotecaId, biblioteca.id))
    .where(and(eq(asignacion.administradorId, administradorId), eq(biblioteca.id, bibliotecaId)));
  return fila;
}
