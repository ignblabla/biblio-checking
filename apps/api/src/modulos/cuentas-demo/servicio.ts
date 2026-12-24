import type { CuentaDemo, Rol } from 'compartido/cuentas';

/**
 * Cuentas de demo (D-F01-11): las crea `bd:datos-iniciales` y las muestra `GET /api/cuentas-demo`. El dominio `.example`
 * está reservado: nunca es el email de una persona. En minúsculas, como los guarda Better Auth.
 */
export const CUENTAS_DEMO: ReadonlyArray<{ rol: Rol; email: string; nombre: string }> = [
  { rol: 'estudiante', email: 'estudiante@sitiolibre.example', nombre: 'Estudiante de demo' },
  {
    rol: 'administrador',
    email: 'administrador@sitiolibre.example',
    nombre: 'Administrador de demo',
  },
];

/** Datos de acceso de las cuentas de demo, con las claves de la configuración. */
export function listarCuentasDemo(claves: Record<Rol, string>): CuentaDemo[] {
  return CUENTAS_DEMO.map(({ rol, email }) => ({ rol, email, clave: claves[rol] }));
}
