import { z } from 'zod';

/** Códigos de error de la API: los de F00 (su plan, §4), los de F01 (su plan, §5; D-F01-15) y los de F02 (su plan, §5). */
export const CodigoError = z.enum([
  'NO_ENCONTRADO',
  'PETICION_NO_VALIDA',
  'ERROR_INTERNO',
  'DATOS_NO_VALIDOS',
  'EMAIL_YA_REGISTRADO',
  'CREDENCIALES_INCORRECTAS',
  'CLAVE_ACTUAL_INCORRECTA',
  'NO_AUTENTICADO',
  'PROHIBIDO',
  'DEMASIADOS_INTENTOS',
  'CUENTA_DEMO',
  'SALA_REPETIDA',
  'LIMITE_SALAS',
  'PUESTO_REPETIDO',
]);

export type CodigoError = z.infer<typeof CodigoError>;

/** Error de un campo concreto, dentro de `DATOS_NO_VALIDOS` (D-F01-10). */
export const CampoError = z.strictObject({
  campo: z.string().min(1),
  mensaje: z.string().min(1),
});

export type CampoError = z.infer<typeof CampoError>;

const datosComunes = {
  mensaje: z.string().min(1),
  idPeticion: z.string().min(1),
};

/**
 * Formato uniforme de error de la API (RNF-F00-07, D-F01-10, D-F01-15): `campos` es obligatoria y no
 * vacía con `DATOS_NO_VALIDOS`, y no se admite con ningún otro código.
 */
export const RespuestaError = z.strictObject({
  error: z.discriminatedUnion('codigo', [
    z.strictObject({
      codigo: z.literal('DATOS_NO_VALIDOS'),
      ...datosComunes,
      campos: z.array(CampoError).min(1),
    }),
    z.strictObject({
      codigo: CodigoError.exclude(['DATOS_NO_VALIDOS']),
      ...datosComunes,
    }),
  ]),
});

export type RespuestaError = z.infer<typeof RespuestaError>;
