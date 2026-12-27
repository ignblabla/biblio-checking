import {
  Biblioteca,
  DetalleBiblioteca,
  DetalleSala,
  ListaBibliotecas,
} from 'compartido/administracion';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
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
import { listarBibliotecas, obtenerBiblioteca, obtenerSala } from './servicio.ts';

/** Prefijo de las rutas de la administración (plan de F01, §5). */
export const RUTA_ADMINISTRACION = '/api/administracion';

/** La misma respuesta para un recurso ajeno, uno que no existe y un id que no es un UUID (RNF-F02-01). */
function responderNoEncontrado(request: FastifyRequest, reply: FastifyReply): FastifyReply {
  return reply
    .code(404)
    .send(crearRespuestaError(request, CODIGO_NO_ENCONTRADO, MENSAJE_NO_ENCONTRADO));
}

/**
 * Rutas de la administración (RF-F01-06, RF-F02-01). La sesión y el rol se exigen **una vez para todo el módulo**
 * (D-F01-09): una ruta nueva añadida aquí nace protegida. `modulo` debe ser una instancia encapsulada (`register`): en
 * la raíz, los dos `preHandler` afectarían a toda la API.
 *
 * Los identificadores se validan en cada ruta, y no con un esquema, porque Fastify lo comprobaría antes que la sesión y
 * el rol.
 */
export function moduloAdministracion(
  modulo: FastifyInstance,
  conexion: ConexionBd,
  auth: AuthSesion,
  esModoDemo: boolean,
): void {
  modulo.decorateRequest('usuario', null);
  modulo.addHook('preHandler', crearRequerirSesion(auth));
  modulo.addHook('preHandler', requerirRol('administrador'));

  modulo.get('/bibliotecas', async (request) =>
    ListaBibliotecas.parse(await listarBibliotecas(conexion, obtenerUsuario(request).id)),
  );

  modulo.get<{ Params: { id: string } }>('/bibliotecas/:id', async (request, reply) => {
    const id = Biblioteca.shape.id.safeParse(request.params.id);
    const encontrada = id.success
      ? await obtenerBiblioteca(conexion, obtenerUsuario(request).id, id.data)
      : undefined;
    if (encontrada === undefined) return responderNoEncontrado(request, reply);
    return DetalleBiblioteca.parse({ ...encontrada, esDemo: esModoDemo });
  });

  modulo.get<{ Params: { id: string; idSala: string } }>(
    '/bibliotecas/:id/salas/:idSala',
    async (request, reply) => {
      const id = Biblioteca.shape.id.safeParse(request.params.id);
      const idSala = DetalleSala.shape.id.safeParse(request.params.idSala);
      const encontrada =
        id.success && idSala.success
          ? await obtenerSala(conexion, obtenerUsuario(request).id, id.data, idSala.data)
          : undefined;
      if (encontrada === undefined) return responderNoEncontrado(request, reply);
      return DetalleSala.parse({ ...encontrada, esDemo: esModoDemo });
    },
  );
}

/** Monta el módulo en la app, encapsulado y con su prefijo. */
export function registrarAdministracion(
  app: FastifyInstance,
  conexion: ConexionBd,
  auth: AuthSesion,
  esModoDemo: boolean,
): void {
  app.register(
    async (modulo) => {
      moduloAdministracion(modulo, conexion, auth, esModoDemo);
    },
    { prefix: RUTA_ADMINISTRACION },
  );
}
