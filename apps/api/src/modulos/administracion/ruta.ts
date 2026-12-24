import { Biblioteca, ListaBibliotecas } from 'compartido/administracion';
import type { FastifyInstance } from 'fastify';
import {
  type AuthSesion,
  crearRequerirSesion,
  obtenerUsuario,
  requerirRol,
} from '../../auth/autorizacion.ts';
import type { ConexionBd } from '../../bd/conexion.ts';
import {
  CODIGO_NO_ENCONTRADO,
  crearRespuestaError,
  MENSAJE_NO_ENCONTRADO,
} from '../../plugins/errores.ts';
import { listarBibliotecas, obtenerBiblioteca } from './servicio.ts';

/** Prefijo de las rutas de la administración (plan de F01, §5). */
export const RUTA_ADMINISTRACION = '/api/administracion';

/**
 * Rutas de la administración (RF-F01-06). La sesión y el rol se exigen **una vez para todo el módulo** (D-F01-09): una
 * ruta nueva añadida aquí nace protegida. `modulo` debe ser una instancia encapsulada (`register`): en la raíz, los dos
 * `preHandler` afectarían a toda la API.
 */
export function moduloAdministracion(
  modulo: FastifyInstance,
  conexion: ConexionBd,
  auth: AuthSesion,
): void {
  modulo.decorateRequest('usuario', null);
  modulo.addHook('preHandler', crearRequerirSesion(auth));
  modulo.addHook('preHandler', requerirRol('administrador'));

  modulo.get('/bibliotecas', async (request) =>
    ListaBibliotecas.parse(await listarBibliotecas(conexion, obtenerUsuario(request).id)),
  );

  modulo.get<{ Params: { id: string } }>('/bibliotecas/:id', async (request, reply) => {
    // Se valida aquí, y no con un esquema de la ruta, porque Fastify lo comprobaría antes que la sesión y el rol.
    const id = Biblioteca.shape.id.safeParse(request.params.id);
    const encontrada = id.success
      ? await obtenerBiblioteca(conexion, obtenerUsuario(request).id, id.data)
      : undefined;
    if (encontrada === undefined) {
      return reply
        .code(404)
        .send(crearRespuestaError(request, CODIGO_NO_ENCONTRADO, MENSAJE_NO_ENCONTRADO));
    }
    return Biblioteca.parse(encontrada);
  });
}

/** Monta el módulo en la app, encapsulado y con su prefijo. */
export function registrarAdministracion(
  app: FastifyInstance,
  conexion: ConexionBd,
  auth: AuthSesion,
): void {
  app.register(
    async (modulo) => {
      moduloAdministracion(modulo, conexion, auth);
    },
    { prefix: RUTA_ADMINISTRACION },
  );
}
