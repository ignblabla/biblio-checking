import { CuentaDemo } from 'compartido/cuentas';
import type { FastifyInstance } from 'fastify';
import { type Config, obtenerClavesDemo } from '../../config.ts';
import { listarCuentasDemo } from './servicio.ts';

const RUTA_CUENTAS_DEMO = '/api/cuentas-demo';

/**
 * Datos de acceso de las cuentas de demo (CA-F01-07.1, D-F01-14). Pública, pero solo existe con `MODO_DEMO=true`: si no,
 * no se registra y responde el 404 uniforme (CA-F01-07.3).
 */
export function registrarCuentasDemo(app: FastifyInstance, config: Config): void {
  if (!config.esModoDemo) return;
  const cuentas = listarCuentasDemo(obtenerClavesDemo(config)).map((cuenta) =>
    CuentaDemo.parse(cuenta),
  );
  app.get(RUTA_CUENTAS_DEMO, async () => cuentas);
}
