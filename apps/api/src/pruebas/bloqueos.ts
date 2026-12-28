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

/** Lo que se puede observar mientras otra transacción sigue abierta. */
export type TransaccionAbierta = {
  /** Espera hasta que la petición termina (`responde`) o queda detenida por la transacción (`espera`). */
  observar(peticion: Promise<unknown>): Promise<'responde' | 'espera'>;
  /** Espera hasta que hay exactamente `cantidad` conexiones detenidas por la transacción. */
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

/** Observa a quién detiene la transacción abierta en el proceso `pid`. */
function crearObservador(conexion: ConexionBd, pid: number): TransaccionAbierta {
  return {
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
  };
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
  accion: (retenida: TransaccionAbierta) => Promise<T>,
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

    return await accion(crearObservador(conexion, pid));
  } finally {
    await cliente.query('rollback');
    cliente.release();
  }
}

/**
 * Ejecuta `accion` mientras otra transacción ha ejecutado las `sentencias` sin confirmarlas: retiene lo que bloquean, y
 * nadie ve lo que cambian. La confirma al terminar; si `accion` falla, la deshace.
 *
 * Una sentencia `lock table` detiene también a otros archivos de test: solo en una BD temporal.
 */
export async function conTransaccionAbierta<T>(
  conexion: ConexionBd,
  sentencias: readonly { texto: string; parametros?: unknown[] }[],
  accion: (abierta: TransaccionAbierta) => Promise<T>,
): Promise<T> {
  const cliente = await conexion.pool.connect();
  try {
    const { rows } = await cliente.query<{ pid: number }>('select pg_backend_pid() as pid');
    const pid = rows[0]?.pid;
    if (pid === undefined) throw new Error('no se conoce el proceso de la transacción');
    await cliente.query('begin');
    for (const { texto, parametros } of sentencias) await cliente.query(texto, parametros);

    const resultado = await accion(crearObservador(conexion, pid));
    await cliente.query('commit');
    return resultado;
  } catch (error) {
    await cliente.query('rollback');
    throw error;
  } finally {
    cliente.release();
  }
}

/**
 * Ejecuta `accion` mientras otra transacción ha añadido a la sala la fila A, del 1 a `ultimo`, sin confirmarla. La confirma
 * al terminar; si `accion` falla, la deshace.
 *
 * Esta transacción **no** bloquea la biblioteca. Una petición que añada los mismos puestos supera el bloqueo de D-F02-03 y
 * solo puede detenerla la restricción única: demuestra que la BD impediría los repetidos aunque faltara el bloqueo.
 */
export async function conPuestosSinConfirmar<T>(
  conexion: ConexionBd,
  salaId: string,
  ultimo: number,
  accion: (abierta: TransaccionAbierta) => Promise<T>,
): Promise<T> {
  const cliente = await conexion.pool.connect();
  try {
    await cliente.query('begin');
    await cliente.query(
      `insert into puesto (sala_id, fila, numero)
       select $1, 'A', numero from generate_series(1, $2::int) as numero`,
      [salaId, ultimo],
    );
    const { rows } = await cliente.query<{ pid: number }>('select pg_backend_pid() as pid');
    const pid = rows[0]?.pid;
    if (pid === undefined) throw new Error('no se conoce el proceso de la transacción');

    const resultado = await accion(crearObservador(conexion, pid));
    await cliente.query('commit');
    return resultado;
  } catch (error) {
    await cliente.query('rollback');
    throw error;
  } finally {
    cliente.release();
  }
}
