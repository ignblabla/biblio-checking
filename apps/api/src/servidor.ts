import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { construirApp } from './app.ts';
import { type Config, ErrorConfig, obtenerConfig } from './config.ts';
import { ErrorWeb } from './plugins/web.ts';

// D-F00-13 / D-F00-17: carga el .env de la raíz solo si existe (en Render no hay), sin sobrescribir
// variables ya definidas. La ruta se resuelve desde este archivo, no desde el directorio de trabajo.
const RUTA_ENV = resolve(import.meta.dirname, '../../../.env');
if (existsSync(RUTA_ENV)) {
  process.loadEnvFile(RUTA_ENV);
}

let config: Config;
try {
  config = obtenerConfig(process.env);
} catch (error) {
  if (error instanceof ErrorConfig) {
    // El mensaje solo nombra variables, nunca valores (CA-RNF-F00-05.1).
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
  throw error;
}

// D-F00-17: Render exige 0.0.0.0; en local no se expone la API a la red.
const HOST = config.entorno === 'production' ? '0.0.0.0' : 'localhost';

let app: FastifyInstance;
try {
  app = construirApp(config);
} catch (error) {
  if (error instanceof ErrorWeb) {
    // D-F00-21: en producción, la API no arranca sin la web compilada.
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
  throw error;
}

for (const senal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(senal, () => {
    app.log.info({ senal }, 'cerrando la API');
    app.close().catch((error: unknown) => {
      app.log.error({ err: error }, 'error al cerrar la API');
      process.exitCode = 1;
    });
  });
}

try {
  await app.listen({ port: config.puerto, host: HOST });
} catch (error) {
  app.log.error({ err: error }, 'la API no ha podido arrancar');
  process.exit(1);
}
