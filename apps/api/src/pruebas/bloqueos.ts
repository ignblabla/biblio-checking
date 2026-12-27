/**
 * Helpers para demostrar el bloqueo de los cambios (D-F02-03, D-F02-19) sin pausas de tiempo fijo: se retiene una
 * biblioteca desde otra transacción y se pregunta a PostgreSQL quién espera. Solo los importan archivos `*.test.ts`: nunca
 * el código de la aplicación.
 */
import { vi } from 'vitest';
import type { ConexionBd } from '../bd/conexion.ts';

/** Cada cuánto se pregunta, y cuándo se deja de preguntar si no ocurre lo que se busca. */
const OPCIONES_ESPERA = { interval: 20, timeout: 4000 };

/**
 * Límite de los tests que usan `conBibliotecaRetenida`. La espera se rinde a los 4 s, y el límite por defecto de Vitest,
 * 5 s, incluye también el registro de los usuarios: sin el bloqueo, saldría "Test timed out" en lugar del mensaje de la
 * espera, que dice qué ha fallado.
 */
export const LIMITE_CON_BLOQUEO_MS = 15_000;

/** Lo que se puede observar mientras una biblioteca está retenida. */
export type BibliotecaRetenida = {
  /** Espera hasta que la petición termina (`responde`) o queda detenida por el bloqueo (`espera`). */
  observar(peticion: Promise<unknown>): Promise<'responde' | 'espera'>;
  /** Espera hasta que hay exactamente `cantidad` conexiones detenidas por el bloqueo. */
  esperarDetenidas(cantidad: number): Promise<void>;
};

/**
 * Conexiones detenidas por la del proceso `pid`, también en cadena: la segunda petición puede esperar a la primera, y no
 * directamente a quien retiene la biblioteca.
 */
async function contarDetenidas({ pool }: ConexionBd, pid: number): Promise<number> {
  const { rows } = await pool.query<{ cantidad: number }>(
    `with recursive detenida as (
       select pid from pg_stat_activity where $1 = any(pg_blocking_pids(pid))
       union
       select actividad.pid from pg_stat_activity actividad
       join detenida on detenida.pid = any(pg_blocking_pids(actividad.pid))
     )
     select count(*)::int as cantidad from detenida`,
    [pid],
  );
  return rows[0]?.cantidad ?? 0;
}

/**
 * Ejecuta `accion` mientras otra transacción retiene la biblioteca. La suelta al terminar, también si `accion` falla: las
 * peticiones detenidas pueden acabar y la limpieza del test no se queda esperando.
 *
 * El bloqueo es `for no key update`, el mismo que usa la aplicación, y **nunca** `for update`. Al insertar una sala, su
 * clave ajena pide `for key share` sobre la biblioteca, que choca con `for update`: la petición esperaría aunque la
 * aplicación no bloqueara nada, y el test pasaría sin demostrar el bloqueo. Con `for no key update` no choca, así que solo
 * espera quien pide el bloqueo de verdad.
 */
export async function conBibliotecaRetenida<T>(
  conexion: ConexionBd,
  bibliotecaId: string,
  accion: (retenida: BibliotecaRetenida) => Promise<T>,
): Promise<T> {
  const cliente = await conexion.pool.connect();
  try {
    await cliente.query('begin');
    const { rows } = await cliente.query<{ pid: number }>(
      'select pg_backend_pid() as pid from biblioteca where id = $1 for no key update',
      [bibliotecaId],
    );
    const pid = rows[0]?.pid;
    if (pid === undefined) throw new Error('no existe la biblioteca que se quiere retener');

    return await accion({
      async observar(peticion) {
        let esTerminada = false;
        const anotar = () => {
          esTerminada = true;
        };
        peticion.then(anotar, anotar);
        return vi.waitFor(async () => {
          if (esTerminada) return 'responde';
          if ((await contarDetenidas(conexion, pid)) > 0) return 'espera';
          throw new Error('la petición ni responde ni espera al bloqueo');
        }, OPCIONES_ESPERA);
      },
      async esperarDetenidas(cantidad) {
        await vi.waitFor(async () => {
          const detenidas = await contarDetenidas(conexion, pid);
          if (detenidas !== cantidad) {
            throw new Error(`hay ${detenidas} peticiones detenidas, y no ${cantidad}`);
          }
        }, OPCIONES_ESPERA);
      },
    });
  } finally {
    await cliente.query('rollback');
    cliente.release();
  }
}
