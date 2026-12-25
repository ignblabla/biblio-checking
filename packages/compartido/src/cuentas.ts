import { z } from 'zod';

/** Longitudes de RF-F01-01, contadas en puntos de código Unicode (D-F01-15). */
export const LONGITUD_MINIMA_CLAVE = 15;
export const LONGITUD_MAXIMA_CLAVE = 128;
export const LONGITUD_MAXIMA_NOMBRE = 100;

export const MENSAJE_EMAIL_NO_VALIDO = 'Escribe un email válido';
export const MENSAJE_NOMBRE_VACIO = 'Escribe tu nombre';
export const MENSAJE_NOMBRE_LARGO = `Debe tener como máximo ${LONGITUD_MAXIMA_NOMBRE} caracteres`;
export const MENSAJE_CLAVE_CORTA = `Debe tener al menos ${LONGITUD_MINIMA_CLAVE} caracteres`;
export const MENSAJE_CLAVE_LARGA = `Debe tener como máximo ${LONGITUD_MAXIMA_CLAVE} caracteres`;
export const MENSAJE_CLAVE_ACTUAL_VACIA = 'Escribe tu contraseña actual';
export const MENSAJE_CLAVE_VACIA = 'Escribe tu contraseña';

/** Número de caracteres contando cada punto de código Unicode como uno (un emoji simple = 1). */
export function contarCaracteres(texto: string): number {
  return Array.from(texto).length;
}

/** Rol de un usuario (D-F01-02). */
export const Rol = z.enum(['estudiante', 'administrador']);

export type Rol = z.infer<typeof Rol>;

/** Email: se recorta, pero no se pasa a minúsculas (Q-F01-02, D-F01-15). */
const email = z
  .string({ error: MENSAJE_EMAIL_NO_VALIDO })
  .trim()
  .pipe(z.email({ error: MENSAJE_EMAIL_NO_VALIDO }));

/** Nombre: de 1 a 100 caracteres tras recortar los espacios (RF-F01-01). */
const nombre = z
  .string({ error: MENSAJE_NOMBRE_VACIO })
  .trim()
  .refine((texto) => contarCaracteres(texto) >= 1, { error: MENSAJE_NOMBRE_VACIO })
  .refine((texto) => contarCaracteres(texto) <= LONGITUD_MAXIMA_NOMBRE, {
    error: MENSAJE_NOMBRE_LARGO,
  });

/** Clave: de 15 a 128 caracteres, sin reglas de composición ni recorte (RF-F01-01). */
const clave = z
  .string({ error: MENSAJE_CLAVE_CORTA })
  .refine((texto) => contarCaracteres(texto) >= LONGITUD_MINIMA_CLAVE, {
    error: MENSAJE_CLAVE_CORTA,
  })
  .refine((texto) => contarCaracteres(texto) <= LONGITUD_MAXIMA_CLAVE, {
    error: MENSAJE_CLAVE_LARGA,
  });

/** Datos del registro (RF-F01-01). No estricto: ignora campos de más, como `rol` (CA-F01-01.6). */
export const DatosRegistro = z.object({ email, nombre, clave });

export type DatosRegistro = z.infer<typeof DatosRegistro>;

/**
 * Datos del inicio de sesión (CA-F01-02.7, D-F01-15). Lo usa solo la web, para asociar cada error a su campo. La clave
 * solo no puede estar vacía: su longitud no se comprueba, porque una incorrecta ya tiene su propio mensaje.
 */
export const DatosInicioSesion = z.object({
  email,
  clave: z.string({ error: MENSAJE_CLAVE_VACIA }).min(1, { error: MENSAJE_CLAVE_VACIA }),
});

export type DatosInicioSesion = z.infer<typeof DatosInicioSesion>;

/** Cambio de nombre en el perfil: mismas reglas que en el registro (CA-F01-04.2). */
export const CambioNombre = z.object({ nombre });

export type CambioNombre = z.infer<typeof CambioNombre>;

/** Cambio de contraseña en el perfil: la nueva, con las reglas del registro (CA-F01-04.5). */
export const CambioClave = z.object({
  claveActual: z
    .string({ error: MENSAJE_CLAVE_ACTUAL_VACIA })
    .min(1, { error: MENSAJE_CLAVE_ACTUAL_VACIA }),
  claveNueva: clave,
});

export type CambioClave = z.infer<typeof CambioClave>;

/** Datos de acceso de una cuenta de demo, en `GET /api/cuentas-demo` (plan de F01, §5; D-F01-14). */
export const CuentaDemo = z.strictObject({
  rol: Rol,
  email: z.email(),
  clave: z.string().min(1),
});

export type CuentaDemo = z.infer<typeof CuentaDemo>;
