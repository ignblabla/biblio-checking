/**
 * Helpers compartidos por los tests del catálogo (F02). Solo los importan archivos `*.test.ts`: nunca el código de la
 * aplicación. Lo que crean se borra en cascada con su biblioteca, que limpia `crearRecursosDePrueba()`.
 */
import type { ConexionBd } from '../bd/conexion.ts';
import { horarioDia, puesto, sala } from '../bd/esquema.ts';

type PuestoDePrueba = { fila: string; numero: number; habilitado?: boolean };

/** Crea una sala con sus puestos, en el orden recibido. Devuelve su id, su nombre y los puestos creados. */
export async function crearSala(
  { bd }: ConexionBd,
  bibliotecaId: string,
  nombre: string,
  puestos: PuestoDePrueba[] = [],
) {
  const [creada] = await bd
    .insert(sala)
    .values({ bibliotecaId, nombre })
    .returning({ id: sala.id, nombre: sala.nombre });
  if (creada === undefined) throw new Error('no se ha creado la sala');
  const creados =
    puestos.length === 0
      ? []
      : await bd
          .insert(puesto)
          .values(puestos.map((datos) => ({ ...datos, salaId: creada.id })))
          .returning({
            id: puesto.id,
            fila: puesto.fila,
            numero: puesto.numero,
            habilitado: puesto.habilitado,
          });
  return { ...creada, puestos: creados };
}

/** Abre un día, de 1 (lunes) a 7 (domingo), con horas `HH:MM`. */
export async function abrirDia(
  { bd }: ConexionBd,
  bibliotecaId: string,
  dia: number,
  horaApertura: string,
  horaCierre: string,
): Promise<void> {
  await bd.insert(horarioDia).values({ bibliotecaId, dia, horaApertura, horaCierre });
}
