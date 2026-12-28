/**
 * Restablecimiento del catálogo de demo una hora después del primer cambio (RF-F02-07, D-F02-06, D-F02-20). Solo se crea
 * con `MODO_DEMO=true`: sin él, nada lee ni escribe `restablecimiento_demo`.
 */
import { and, eq, inArray } from 'drizzle-orm';
import {
  BIBLIOTECAS_INICIALES,
  cargarCatalogo,
  prepararBiblioteca,
} from '../../bd/catalogo-inicial.ts';
import type { ConexionBd } from '../../bd/conexion.ts';
import {
  asignacion,
  biblioteca,
  horarioDia,
  restablecimientoDemo,
  sala,
  user,
} from '../../bd/esquema.ts';

/** Tiempo desde el primer cambio hasta el restablecimiento (P-04). */
const PLAZO_MS = 60 * 60 * 1000;

/** Lo que se usa de una transacción. */
type Transaccion = Pick<ConexionBd['bd'], 'select' | 'insert' | 'update' | 'delete'>;

export type Restablecimiento = ReturnType<typeof crearRestablecimiento>;

/** A los 60 minutos exactos ya ha vencido (CA-F02-07.3). */
function haVencido(primerCambio: Date | null, instante: Date): boolean {
  return primerCambio !== null && instante.getTime() - primerCambio.getTime() >= PLAZO_MS;
}

/** Bloquea la única fila de `restablecimiento_demo` hasta el final de la transacción y devuelve su hora. */
async function bloquearPrimerCambio(tx: Transaccion): Promise<Date | null> {
  const [fila] = await tx
    .select({ primerCambio: restablecimientoDemo.primerCambio })
    .from(restablecimientoDemo)
    .for('update');
  if (fila === undefined) throw new Error('falta la fila de restablecimiento_demo');
  return fila.primerCambio;
}

async function guardarPrimerCambio(tx: Transaccion, primerCambio: Date | null): Promise<void> {
  await tx.update(restablecimientoDemo).set({ primerCambio });
}

/**
 * Crea el restablecimiento. `ahora` se consulta siempre **después** de conseguir el bloqueo: mientras se espera, la hora
 * puede cumplirse. Nunca se usa `now()` de PostgreSQL (D-F02-08).
 */
export function crearRestablecimiento({ bd }: ConexionBd, ahora: () => Date) {
  const catalogos = new Map(
    BIBLIOTECAS_INICIALES.map(prepararBiblioteca).map(({ nombre, catalogo }) => [nombre, catalogo]),
  );

  /**
   * Devuelve a su catálogo inicial las bibliotecas del administrador de demo, y solo esas (D-F02-07). Necesita la fila
   * bloqueada. No bloquea las bibliotecas: un cambio que tenga una y espere la fila provocaría un bloqueo mutuo
   * (D-F02-20).
   */
  async function restablecer(tx: Transaccion): Promise<void> {
    const bibliotecas = await tx
      .select({ id: biblioteca.id, nombre: biblioteca.nombre })
      .from(biblioteca)
      .innerJoin(asignacion, eq(asignacion.bibliotecaId, biblioteca.id))
      .innerJoin(user, eq(user.id, asignacion.administradorId))
      .where(
        and(
          eq(user.esDemo, true),
          eq(user.rol, 'administrador'),
          // Una biblioteca sin catálogo inicial no se toca: no habría nada que devolverle.
          inArray(biblioteca.nombre, [...catalogos.keys()]),
        ),
      );
    for (const { id, nombre } of bibliotecas) {
      const catalogo = catalogos.get(nombre);
      if (catalogo === undefined) continue;
      // Los puestos se eliminan en cascada.
      await tx.delete(sala).where(eq(sala.bibliotecaId, id));
      await tx.delete(horarioDia).where(eq(horarioDia.bibliotecaId, id));
      await cargarCatalogo(tx, id, catalogo);
    }
  }

  return {
    /**
     * Antes de atender cualquier petición de la administración. La primera lectura no bloquea: casi siempre basta con
     * ella. Si ha vencido, se vuelve a mirar con la fila bloqueada, por si otra petición acaba de restablecer.
     *
     * `read committed` es necesario en las dos funciones: tras esperar, deben ver lo que guardó quien tenía la fila.
     */
    async restablecerSiVence(): Promise<void> {
      const [fila] = await bd
        .select({ primerCambio: restablecimientoDemo.primerCambio })
        .from(restablecimientoDemo);
      if (fila === undefined) throw new Error('falta la fila de restablecimiento_demo');
      if (!haVencido(fila.primerCambio, ahora())) return;
      await bd.transaction(
        async (tx) => {
          const primerCambio = await bloquearPrimerCambio(tx);
          if (!haVencido(primerCambio, ahora())) return;
          await restablecer(tx);
          await guardarPrimerCambio(tx, null);
        },
        { isolationLevel: 'read committed' },
      );
    },

    /**
     * Dentro de la transacción de un cambio, con la biblioteca ya bloqueada y antes de tocar el catálogo. Anota la hora si
     * es el primer cambio, y restablece antes si la hora se ha cumplido mientras esperaba. Si el cambio se rechaza, la
     * transacción deshace las dos cosas.
     */
    async anotarCambio(tx: Transaccion): Promise<void> {
      const primerCambio = await bloquearPrimerCambio(tx);
      const instante = ahora();
      const esVencido = haVencido(primerCambio, instante);
      if (esVencido) await restablecer(tx);
      // Un segundo cambio no alarga el plazo.
      if (esVencido || primerCambio === null) await guardarPrimerCambio(tx, instante);
    },
  };
}
