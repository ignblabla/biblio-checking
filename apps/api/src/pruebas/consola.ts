/**
 * Vigila la consola en todos los tests de la API (D-F01-10): el código escribe en el log de Fastify, nunca en la consola,
 * donde una librería podría dejar datos del usuario. Lo activa `preparar-tests.ts`; no hay lista de excepciones.
 * No ve lo que se escriba directamente en `process.stdout` o `process.stderr`.
 */
import { format } from 'node:util';

const METODOS = ['debug', 'dir', 'error', 'info', 'log', 'table', 'trace', 'warn'] as const;

const escrito: string[] = [];

/** Sustituye los métodos de `console` que escriben: guardan el texto en lugar de mostrarlo. */
export function vigilarConsola(): void {
  for (const metodo of METODOS) {
    console[metodo] = (...argumentos: unknown[]) => {
      escrito.push(`console.${metodo}: ${format(...argumentos)}`);
    };
  }
}

/** Falla, mostrando el texto, si algo ha escrito en la consola desde la última comprobación. */
export function comprobarConsola(): void {
  const textos = escrito.splice(0);
  if (textos.length > 0) {
    throw new Error(`se ha escrito en la consola en lugar de en el log:\n${textos.join('\n')}`);
  }
}
