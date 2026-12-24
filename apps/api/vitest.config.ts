import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Ningún test de la API puede escribir en la consola (D-F01-10).
    setupFiles: ['src/pruebas/preparar-tests.ts'],
  },
});
