import { z } from 'zod';
import { Fila, Horario, NumeroPuesto } from './catalogo.ts';

/** Biblioteca vista desde la administración: solo su nombre en F01 (plan de F01, §4 y §5). */
export const Biblioteca = z.strictObject({
  id: z.uuid(),
  nombre: z.string().min(1),
});

export type Biblioteca = z.infer<typeof Biblioteca>;

/** Cuerpo de `GET /api/administracion/bibliotecas`: vacía si no hay asignaciones (CA-F01-06.3). */
export const ListaBibliotecas = z.array(Biblioteca);

export type ListaBibliotecas = z.infer<typeof ListaBibliotecas>;

/** Horario en una respuesta: estricto, y con las mismas reglas que al guardarlo (RF-F02-06). */
const horario = z
  .array(z.strictObject({ dia: z.int(), apertura: z.string(), cierre: z.string() }))
  .refine((dias) => Horario.safeParse(dias).success);

/** Sala dentro de su biblioteca, con cuántos puestos tiene y cuántos están habilitados (CA-F02-01.2). */
const ResumenSala = z.strictObject({
  id: z.uuid(),
  nombre: z.string().min(1),
  puestos: z.int().min(0),
  habilitados: z.int().min(0),
});

/** Cuerpo de `GET /api/administracion/bibliotecas/:id` (RF-F02-01; plan de F02, §5). */
export const DetalleBiblioteca = z.strictObject({
  id: z.uuid(),
  nombre: z.string().min(1),
  direccion: z.string().min(1),
  zonaHoraria: z.string().min(1),
  esDemo: z.boolean(),
  horario,
  salas: z.array(ResumenSala),
});

export type DetalleBiblioteca = z.infer<typeof DetalleBiblioteca>;

/** Cuerpo de `GET /api/administracion/bibliotecas/:id/salas/:idSala` (RF-F02-04; plan de F02, §5). */
export const DetalleSala = z.strictObject({
  id: z.uuid(),
  nombre: z.string().min(1),
  biblioteca: Biblioteca,
  esDemo: z.boolean(),
  puestos: z.array(
    z.strictObject({ id: z.uuid(), fila: Fila, numero: NumeroPuesto, habilitado: z.boolean() }),
  ),
});

export type DetalleSala = z.infer<typeof DetalleSala>;
