import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/** Puerto propio de los E2E (D-F00-22): pueden ejecutarse con `pnpm dev` en marcha. */
const PUERTO_E2E = 3100;
const URL_E2E = `http://localhost:${PUERTO_E2E}`;

// La web se compila en el script `e2e`, no aquí: con NODE_ENV=development, Vite generaría la versión
// de desarrollo de React.
export default defineConfig({
  testDir: import.meta.dirname,
  // En CI, un `test.only` olvidado hace fallar la ejecución en lugar de dejar el check en verde (D-F00-24).
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: URL_E2E },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // Primero borra y crea la BD de los E2E (D-F01-16). Si PostgreSQL está parado, los tests no empiezan.
    command: 'pnpm --filter api bd:preparar-e2e && pnpm --filter api start',
    cwd: resolve(import.meta.dirname, '..'),
    url: URL_E2E,
    // Nunca se prueba un servidor ya abierto: si el puerto está ocupado, falla. Playwright lo mira antes de ejecutar
    // `command`, así que tampoco borra la BD de otra ejecución en curso.
    reuseExistingServer: false,
    // La API escribe sus logs en la salida estándar: sin esto no se vería por qué no arranca.
    stdout: 'pipe',
    // Valores fijos: tienen prioridad sobre el .env (D-F00-13). La BD es siempre la de los E2E, en el PostgreSQL de Docker:
    // `bd:preparar-e2e` falla si DATABASE_URL es otra.
    env: {
      DATABASE_URL: 'postgres://sitiolibre:sitiolibre@localhost:5432/sitiolibre_e2e',
      PORT: String(PUERTO_E2E),
      NODE_ENV: 'development',
      LOG_LEVEL: 'warn',
      RENDER_GIT_COMMIT: '',
      // Valor de prueba, no es un secreto.
      BETTER_AUTH_SECRET: 'secreto-de-prueba-para-los-tests-e2e',
      URL_PUBLICA: URL_E2E,
      CABECERA_IP_CLIENTE: 'x-forwarded-for',
      MODO_DEMO: 'true',
      // Claves propias de los tests, no las del .env.
      CLAVE_DEMO_ESTUDIANTE: 'clave-e2e-del-estudiante-de-demo',
      CLAVE_DEMO_ADMINISTRADOR: 'clave-e2e-del-administrador-de-demo',
      // Variables que leen por su cuenta Better Auth y pg. Vacías cuentan como ausentes, y así no entran las del .env.
      BETTER_AUTH_TRUSTED_ORIGINS: '',
      BETTER_AUTH_SECRETS: '',
      BETTER_AUTH_TELEMETRY: '',
      TEST: '',
      PGSSLMODE: '',
      PGOPTIONS: '',
      PGBINARY: '',
      PGAPPNAME: '',
      PGREPLICATION: '',
      PGCLIENT_ENCODING: '',
      PGSSLNEGOTIATION: '',
      NODE_PG_FORCE_NATIVE: '',
    },
  },
});
