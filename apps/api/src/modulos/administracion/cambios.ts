/**
 * La base de todos los cambios del catálogo (D-F02-03): una transacción que bloquea la biblioteca y comprueba que está
 * asignada al administrador. Una ruta que cambia datos solo se declara con `crearDefinirCambio`.
 */
import { Biblioteca } from 'compartido/administracion';
import type { CampoError } from 'compartido/errores';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { obtenerUsuario } from '../../auth/autorizacion.ts';
import type { ConexionBd } from '../../bd/conexion.ts';
import { asignacion, biblioteca } from '../../bd/esquema.ts';
import {
  CODIGO_NO_ENCONTRADO,
  CODIGO_PETICION_NO_VALIDA,
  type CodigoErrorSinCampos,
  crearCampos,
  crearRespuestaDatosNoValidos,
  crearRespuestaError,
  MENSAJE_NO_ENCONTRADO,
  MENSAJE_PETICION_NO_VALIDA,
} from '../../plugins/errores.ts';
import type { Restablecimiento } from './restablecimiento.ts';

type Transaccion = Parameters<Parameters<ConexionBd['bd']['transaction']>[0]>[0];

/**
 * Prueba de que la biblioteca está bloqueada y asignada a quien hace el cambio. Las operaciones la reciben en lugar de la
 * conexión. Solo se exporta su tipo, y el campo privado impide imitarla: nadie más puede crear una.
 */
class CambioEnCurso {
  readonly #bd: Transaccion;
  readonly bibliotecaId: string;

  constructor(bd: Transaccion, bibliotecaId: string) {
    this.#bd = bd;
    this.bibliotecaId = bibliotecaId;
  }

  /** La transacción que tiene el bloqueo. */
  get bd(): Transaccion {
    return this.#bd;
  }
}

export type { CambioEnCurso };

type Rechazo =
  | { estado: number; codigo: CodigoErrorSinCampos; mensaje: string }
  | { estado: number; codigo: 'DATOS_NO_VALIDOS'; campos: CampoError[] };

/** Un cambio rechazado por una regla. Se lanza, y no se devuelve, para que la transacción se deshaga (D-F02-06). */
export class ErrorCambio extends Error {
  readonly rechazo: Rechazo;

  constructor(rechazo: Rechazo) {
    super(rechazo.codigo);
    this.name = 'ErrorCambio';
    this.rechazo = rechazo;
  }
}

/** El mismo rechazo para un recurso ajeno, uno que no existe y un id que no es un UUID (RNF-F02-01). */
export function crearErrorNoEncontrado(): ErrorCambio {
  return new ErrorCambio({
    estado: 404,
    codigo: CODIGO_NO_ENCONTRADO,
    mensaje: MENSAJE_NO_ENCONTRADO,
  });
}

/**
 * Valida el cuerpo con un esquema compartido. Se llama dentro de la operación, con el recurso ya encontrado: el orden es
 * recurso → datos (plan de F02, §5). Si ningún error pertenece a un campo → `PETICION_NO_VALIDA` (D-F02-18, D-F02-19).
 */
export function validarDatos<T>(esquema: z.ZodType<T>, cuerpo: unknown): T {
  const resultado = esquema.safeParse(cuerpo);
  if (resultado.success) return resultado.data;
  const campos = crearCampos(resultado.error);
  throw new ErrorCambio(
    campos.length > 0
      ? { estado: 400, codigo: 'DATOS_NO_VALIDOS', campos }
      : { estado: 400, codigo: CODIGO_PETICION_NO_VALIDA, mensaje: MENSAJE_PETICION_NO_VALIDA },
  );
}

/**
 * Ejecuta una operación con la biblioteca bloqueada: los cambios de una misma biblioteca van de uno en uno, y los de
 * bibliotecas distintas no se esperan. La consulta que bloquea es la que comprueba la asignación.
 *
 * En la demo, después se bloquea la fila de `restablecimiento_demo`, siempre en ese orden (D-F02-20): allí los cambios
 * van todos de uno en uno.
 *
 * `read committed` es necesario: tras esperar, las consultas de la operación deben ver lo que guardó el cambio anterior.
 */
async function ejecutarCambio<T>(
  conexion: ConexionBd,
  restablecimiento: Restablecimiento | undefined,
  administradorId: string,
  idBiblioteca: unknown,
  operacion: (cambio: CambioEnCurso) => Promise<T>,
): Promise<T> {
  const id = Biblioteca.shape.id.safeParse(idBiblioteca);
  if (!id.success) throw crearErrorNoEncontrado();
  return conexion.bd.transaction(
    async (tx) => {
      const [bloqueada] = await tx
        .select({ id: biblioteca.id })
        .from(biblioteca)
        .innerJoin(asignacion, eq(asignacion.bibliotecaId, biblioteca.id))
        .where(and(eq(asignacion.administradorId, administradorId), eq(biblioteca.id, id.data)))
        .for('no key update', { of: biblioteca });
      if (bloqueada === undefined) throw crearErrorNoEncontrado();
      await restablecimiento?.anotarCambio(tx);
      return operacion(new CambioEnCurso(tx, bloqueada.id));
    },
    { isolationLevel: 'read committed' },
  );
}

function responderRechazo(
  { rechazo }: ErrorCambio,
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  return reply
    .code(rechazo.estado)
    .send(
      rechazo.codigo === 'DATOS_NO_VALIDOS'
        ? crearRespuestaDatosNoValidos(request, rechazo.campos)
        : crearRespuestaError(request, rechazo.codigo, rechazo.mensaje),
    );
}

/** Lo que una operación recibe de la petición, sin validar: el cuerpo lo valida ella con `validarDatos`. */
type PeticionCambio = { params: Record<string, string>; cuerpo: unknown };

/**
 * Crea la función que declara las rutas que cambian datos. La ruta empieza siempre por la biblioteca, que se bloquea
 * antes de la operación. Si la operación devuelve algo, la respuesta es `201` con ese cuerpo; si no, `204`.
 *
 * Un `ErrorCambio` se responde como rechazo. Cualquier otro error sigue hasta el manejador común: `500`, con el log de
 * lista cerrada (D-F00-06).
 *
 * `restablecimiento` solo existe en la demo (D-F02-06).
 */
export function crearDefinirCambio(
  modulo: FastifyInstance,
  conexion: ConexionBd,
  restablecimiento: Restablecimiento | undefined,
) {
  return function definirCambio(
    metodo: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    ruta: `/bibliotecas/:id${string}`,
    operacion: (cambio: CambioEnCurso, peticion: PeticionCambio) => Promise<object | undefined>,
  ): void {
    modulo.route<{ Params: Record<string, string> }>({
      method: metodo,
      url: ruta,
      handler: async (request, reply) => {
        const { params, body: cuerpo } = request;
        try {
          const creado = await ejecutarCambio(
            conexion,
            restablecimiento,
            obtenerUsuario(request).id,
            params.id,
            (cambio) => operacion(cambio, { params, cuerpo }),
          );
          return creado === undefined ? reply.code(204).send() : reply.code(201).send(creado);
        } catch (error) {
          if (error instanceof ErrorCambio) return responderRechazo(error, request, reply);
          throw error;
        }
      },
    });
  };
}
