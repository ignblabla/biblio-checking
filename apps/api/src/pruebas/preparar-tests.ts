/**
 * Preparación común de todos los archivos de test de la API (`setupFiles` de `vitest.config.ts`). Vitest ejecuta los
 * `after…` en orden inverso al de registro: estos van los últimos, con las apps de cada archivo ya cerradas.
 */
import { afterAll, afterEach } from 'vitest';
import { comprobarConsola, vigilarConsola } from './consola.ts';

vigilarConsola();
afterEach(comprobarConsola);
// Lo escrito fuera de un test, p. ej. en el `afterAll` de un archivo.
afterAll(comprobarConsola);
