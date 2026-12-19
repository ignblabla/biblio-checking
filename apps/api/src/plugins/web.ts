import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Config } from '../config.ts';

/** Carpeta de la web compilada (`apps/web/dist`), resuelta desde este archivo. */
export const RUTA_WEB = resolve(import.meta.dirname, '../../../web/dist');

/** Página que carga la SPA. */
export const ARCHIVO_INDICE = 'index.html';

/** La web no está compilada y el entorno la exige (D-F00-21). */
export class ErrorWeb extends Error {
  override name = 'ErrorWeb';
}

/**
 * Sirve los archivos de la web compilada en el mismo origen que la API (D-F00-07, D-F00-21) y devuelve
 * si la web está disponible. Si falta `index.html`: en producción lanza `ErrorWeb`; en los demás
 * entornos lo avisa en el log y no sirve nada.
 */
export function registrarWeb(
  app: FastifyInstance,
  rutaWeb: string,
  entorno: Config['entorno'],
): boolean {
  if (!existsSync(join(rutaWeb, ARCHIVO_INDICE))) {
    if (entorno === 'production') {
      throw new ErrorWeb(
        'La web no está compilada: falta index.html. Ejecuta "pnpm build" antes de arrancar.',
      );
    }
    app.log.warn('la web no esta compilada: solo se sirve la API (ejecuta "pnpm build")');
    return false;
  }
  // Con `wildcard: false` hay una ruta por archivo: las de /api nunca pasan por aquí.
  app.register(fastifyStatic, { root: rutaWeb, wildcard: false });
  return true;
}

/**
 * Indica si a una petición sin ruta le corresponde la SPA (D-F00-21): un `GET` fuera de `/api` y de
 * `/assets/`. Un archivo de `/assets/` que no existe (p. ej. de una versión anterior) debe dar 404, no HTML.
 */
export function esRutaDeLaWeb(request: FastifyRequest): boolean {
  const [ruta = ''] = request.url.split('?', 1);
  const esApi = ruta === '/api' || ruta.startsWith('/api/');
  return request.method === 'GET' && !esApi && !ruta.startsWith('/assets/');
}
