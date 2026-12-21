import type { BetterAuthOptions } from 'better-auth';
import { getIP } from 'better-auth/api';
import type { Config } from '../config.ts';

/** Opciones de IP de Better Auth (`advanced.ipAddress`): la cabecera con la IP real (D-F01-07). */
export type OpcionesIpCliente = NonNullable<
  NonNullable<BetterAuthOptions['advanced']>['ipAddress']
>;

/**
 * Opciones con las que Better Auth calcula la IP del cliente (D-F01-07). Las usan su limitador de registros
 * (D-F01-06) y `obtenerIpCliente`, para que los dos lleguen siempre a la misma IP.
 */
export function opcionesIpCliente(config: Config): OpcionesIpCliente {
  return { ipAddressHeaders: [config.cabeceraIpCliente] };
}

/**
 * IP del cliente de una petición (D-F01-07): la misma que calcula Better Auth, porque usa su propia función con las
 * mismas opciones. `null` si no hay una IP fiable (en desarrollo y en los tests, Better Auth devuelve `127.0.0.1`).
 */
export function obtenerIpCliente(cabeceras: Headers, config: Config): string | null {
  return getIP(cabeceras, { advanced: { ipAddress: opcionesIpCliente(config) } });
}
