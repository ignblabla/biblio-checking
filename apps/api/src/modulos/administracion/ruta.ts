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
import { crearComprobarOrigen } from '../../auth/origen.ts';
import type { ConexionBd } from '../../bd/conexion.ts';
import {
  CODIGO_NO_ENCONTRADO,
  crearRespuestaError,
  MENSAJE_NO_ENCONTRADO,
} from '../../plugins/errores.ts';
import { crearDefinirCambio } from './cambios.ts';
import { actualizarHorario } from './horario.ts';
import { actualizarPuesto, crearPuestos, eliminarPuesto } from './puestos.ts';
import { crearRestablecimiento } from './restablecimiento.ts';
import { crearSala, eliminarSala, renombrarSala } from './salas.ts';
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
 * Rutas de la administración (RF-F01-06, RF-F02-01 a RF-F02-06). El origen de los cambios (D-F02-04), la sesión y el rol
 * se comprueban **una vez para todo el módulo** (D-F01-09): una ruta nueva añadida aquí nace protegida. `modulo` debe ser
 * una instancia encapsulada (`register`): en la raíz, los ganchos afectarían a toda la API.
 *
 * Las rutas que cambian datos se declaran con `definirCambio`, que además bloquea la biblioteca y comprueba su asignación
 * (D-F02-03).
 *
 * En la demo, cada petición restablece antes el catálogo si ha pasado una hora desde el primer cambio (D-F02-06). `ahora`
 * es el reloj de ese plazo.
 *
 * Los identificadores se validan en cada ruta, y no con un esquema, porque Fastify lo comprobaría antes que la sesión y
 * el rol.
 */
export function moduloAdministracion(
  modulo: FastifyInstance,
  conexion: ConexionBd,
  auth: AuthSesion,
  esModoDemo: boolean,
  urlPublica: string,
  ahora: () => Date = () => new Date(),
): void {
  modulo.decorateRequest('usuario', null);
  modulo.addHook('onRequest', crearComprobarOrigen(urlPublica));
  modulo.addHook('preHandler', crearRequerirSesion(auth));
  modulo.addHook('preHandler', requerirRol('administrador'));

  const restablecimiento = esModoDemo ? crearRestablecimiento(conexion, ahora) : undefined;
  if (restablecimiento !== undefined) {
    modulo.addHook('preHandler', async () => {
      await restablecimiento.restablecerSiVence();
    });
  }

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

  const definirCambio = crearDefinirCambio(modulo, conexion, restablecimiento);

  definirCambio('PUT', '/bibliotecas/:id/horario', (cambio, { cuerpo }) =>
    actualizarHorario(cambio, cuerpo),
  );

  definirCambio('POST', '/bibliotecas/:id/salas', (cambio, { cuerpo }) =>
    crearSala(cambio, cuerpo),
  );
  definirCambio('PATCH', '/bibliotecas/:id/salas/:idSala', (cambio, { params, cuerpo }) =>
    renombrarSala(cambio, params.idSala, cuerpo),
  );
  definirCambio('DELETE', '/bibliotecas/:id/salas/:idSala', (cambio, { params }) =>
    eliminarSala(cambio, params.idSala),
  );

  definirCambio('POST', '/bibliotecas/:id/salas/:idSala/puestos', (cambio, { params, cuerpo }) =>
    crearPuestos(cambio, params.idSala, cuerpo),
  );
  definirCambio(
    'PATCH',
    '/bibliotecas/:id/salas/:idSala/puestos/:idPuesto',
    (cambio, { params, cuerpo }) =>
      actualizarPuesto(cambio, params.idSala, params.idPuesto, cuerpo),
  );
  definirCambio(
    'DELETE',
    '/bibliotecas/:id/salas/:idSala/puestos/:idPuesto',
    (cambio, { params }) => eliminarPuesto(cambio, params.idSala, params.idPuesto),
  );
}

/** Monta el módulo en la app, encapsulado y con su prefijo. */
export function registrarAdministracion(
  app: FastifyInstance,
  conexion: ConexionBd,
  auth: AuthSesion,
  esModoDemo: boolean,
  urlPublica: string,
  ahora?: () => Date,
): void {
  app.register(
    async (modulo) => {
      moduloAdministracion(modulo, conexion, auth, esModoDemo, urlPublica, ahora);
    },
    { prefix: RUTA_ADMINISTRACION },
  );
}
