import { RespuestaSalud } from 'compartido/salud';
import type { FastifyInstance } from 'fastify';
import type { ConexionBd } from '../../bd/conexion.ts';
import { comprobarSalud } from './servicio.ts';

/**
 * Registra `GET /api/salud` (RF-F00-01, plan de F00 §4): `200` si todo está operativo y `503` si la base
 * de datos no está disponible. El `503` se construye aquí de forma explícita: una excepción acabaría
 * como `500 ERROR_INTERNO`. Se registra en la instancia raíz, como `registrarErrores`.
 */
export function registrarRutaSalud(
  app: FastifyInstance,
  conexion: ConexionBd,
  version: string,
): void {
  app.get('/api/salud', async (request, reply) => {
    // El cuerpo se valida con el contrato compartido antes de enviarlo (plan de F00 §4).
    const respuesta = RespuestaSalud.parse(await comprobarSalud(conexion, version, request.log));
    return reply.code(respuesta.estado === 'ok' ? 200 : 503).send(respuesta);
  });
}
