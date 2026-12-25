/** Comprobación de las restricciones de la BD. Solo la importan archivos `*.test.ts`: nunca el código de la aplicación. */
import { expect } from 'vitest';

/** Códigos de error de PostgreSQL. */
export const VIOLACION_NULO = '23502';
export const VIOLACION_CLAVE_AJENA = '23503';
export const VIOLACION_UNICIDAD = '23505';
export const VIOLACION_CHECK = '23514';

/** Comprueba que la promesa falla por la restricción indicada, con su código de PostgreSQL. */
export async function esperarViolacion(
  promesa: Promise<unknown>,
  codigo: string,
  restriccion: string,
): Promise<void> {
  const error: unknown = await promesa.then(
    () => undefined,
    (motivo: unknown) => motivo,
  );
  expect(error, 'la operación debía fallar').toBeInstanceOf(Error);
  // Drizzle envuelve el error de pg: el código y la restricción están en `cause`.
  const causa = error instanceof Error ? error.cause : undefined;
  expect(causa).toMatchObject({ code: codigo, constraint: restriccion });
}
