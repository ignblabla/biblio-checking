import { z } from 'zod';

/** Cuerpo de `GET /api/salud`: solo son válidas las dos combinaciones del contrato (plan de F00, §4). */
export const RespuestaSalud = z.discriminatedUnion('estado', [
  z.strictObject({
    estado: z.literal('ok'),
    bd: z.literal('ok'),
    version: z.string().min(1),
  }),
  z.strictObject({
    estado: z.literal('degradado'),
    bd: z.literal('error'),
    version: z.string().min(1),
  }),
]);

export type RespuestaSalud = z.infer<typeof RespuestaSalud>;
