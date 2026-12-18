import { existsSync } from 'node:fs';
import { defineConfig } from 'drizzle-kit';
import { obtenerConfig } from './src/config.ts';

// D-F00-13: carga el .env de la raíz solo si existe (en Render no hay) y sin sobrescribir variables ya definidas.
// Los scripts de pnpm se ejecutan desde apps/api, así que la raíz está dos niveles arriba.
const RUTA_ENV = '../../.env';
if (existsSync(RUTA_ENV)) {
  process.loadEnvFile(RUTA_ENV);
}

const config = obtenerConfig(process.env);

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/bd/esquema.ts',
  out: './drizzle',
  dbCredentials: { url: config.urlBd },
});
