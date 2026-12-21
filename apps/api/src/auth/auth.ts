import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import type { ConexionBd } from '../bd/conexion.ts';
import * as esquema from '../bd/esquema.ts';
import type { Config } from '../config.ts';

/** Una sesión sin usar caduca a los 7 días (RF-F01-03, D-F01-04). En segundos, como espera Better Auth. */
const DURACION_SESION_S = 7 * 24 * 60 * 60;
/** La sesión se prolonga como mucho una vez por hora (C-03 de la spec, D-F01-04). */
const INTERVALO_PROLONGACION_SESION_S = 60 * 60;

/**
 * Configuración de Better Auth (plan de F01, D-F01-01, D-F01-02 y D-F01-04). Mínima en T-F01-03: el registro,
 * el inicio de sesión, los límites y los hooks se añaden en las tareas siguientes.
 */
export function crearAuth(config: Config, conexion: ConexionBd) {
  return betterAuth({
    secret: config.secretoAuth,
    database: drizzleAdapter(conexion.bd, { provider: 'pg', schema: esquema }),
    user: {
      // D-F01-02: `input: false` impide que el usuario los envíe (p. ej., elegir el rol al registrarse).
      additionalFields: {
        rol: {
          type: ['estudiante', 'administrador'],
          required: true,
          defaultValue: 'estudiante',
          input: false,
        },
        esDemo: {
          type: 'boolean',
          required: true,
          defaultValue: false,
          input: false,
        },
      },
    },
    session: {
      expiresIn: DURACION_SESION_S,
      updateAge: INTERVALO_PROLONGACION_SESION_S,
      // Sin caché en la cookie: una sesión revocada deja de valer al momento (CA-F01-04.3).
      cookieCache: { enabled: false },
    },
    // En la BD, para que la CLI genere `rate_limit` (D-F01-06). Las reglas se fijan en T-F01-04.
    rateLimit: { storage: 'database' },
    telemetry: { enabled: false },
  });
}
