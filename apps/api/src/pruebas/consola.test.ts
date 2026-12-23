import { describe, expect, test } from 'vitest';
import { comprobarConsola } from './consola.ts';

describe('vigilancia de la consola (D-F01-10)', () => {
  test.each(['debug', 'dir', 'error', 'info', 'log', 'table', 'trace', 'warn'] as const)(
    'D-F01-10: escribir con console.%s hace fallar la comprobación, que muestra el texto',
    (metodo) => {
      console[metodo]('texto de prueba');

      expect(() => comprobarConsola()).toThrow(`console.${metodo}: texto de prueba`);
      // Lo ya comprobado no hace fallar al test siguiente.
      expect(() => comprobarConsola()).not.toThrow();
    },
  );

  // `test.fails` exige que el test falle: aquí solo puede hacerlo el `afterEach` de `preparar-tests.ts`.
  test.fails('D-F01-10: un test que escribe en la consola falla sin hacer nada más', () => {
    console.error('texto de prueba');
  });
});
