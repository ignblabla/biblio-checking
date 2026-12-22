import { crearConexionBd } from '../bd/conexion.ts';
import type { Config } from '../config.ts';
import { crearAuth, type LogAuth } from './auth.ts';

/**
 * Instancia de Better Auth solo para su CLI (`pnpm --filter api bd:generar-auth`, D-F01-01), que necesita un
 * archivo que exporte `auth`. Valores de relleno: no son secretos y nunca se conecta con la BD (la CLI solo lee
 * la configuración para generar el esquema). La aplicación no importa este archivo.
 */
const CONFIG_DE_RELLENO: Config = {
  urlBd: 'postgres://relleno:relleno@localhost:5432/relleno',
  puerto: 3000,
  entorno: 'development',
  nivelLog: 'silent',
  version: 'local',
  secretoAuth: 'relleno-solo-para-la-cli-de-better-auth',
  urlPublica: 'http://localhost:5173',
  cabeceraIpCliente: 'x-forwarded-for',
  esModoDemo: false,
  claveDemoEstudiante: null,
  claveDemoAdministrador: null,
};

/** La CLI no necesita los logs de la librería. */
const LOG_SILENCIOSO: LogAuth = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

export const auth = crearAuth(
  CONFIG_DE_RELLENO,
  crearConexionBd(CONFIG_DE_RELLENO.urlBd),
  LOG_SILENCIOSO,
);
