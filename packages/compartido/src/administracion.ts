import { z } from 'zod';

/** Biblioteca vista desde la administración: solo su nombre en F01 (plan de F01, §4 y §5). */
export const Biblioteca = z.strictObject({
  id: z.uuid(),
  nombre: z.string().min(1),
});

export type Biblioteca = z.infer<typeof Biblioteca>;

/** Cuerpo de `GET /api/administracion/bibliotecas`: vacía si no hay asignaciones (CA-F01-06.3). */
export const ListaBibliotecas = z.array(Biblioteca);

export type ListaBibliotecas = z.infer<typeof ListaBibliotecas>;
