import { afterAll, describe, expect, test } from 'vitest';
import { crearConexionBd } from '../bd/conexion.ts';
import type { Config } from '../config.ts';
import { crearAuth, type LogAuth } from './auth.ts';
import { obtenerIpCliente, opcionesIpCliente } from './ip-cliente.ts';

const CONFIG: Config = {
  urlBd: 'postgres://sitiolibre:sitiolibre@localhost:5432/sitiolibre',
  puerto: 3000,
  entorno: 'test',
  nivelLog: 'silent',
  version: 'local',
  secretoAuth: 'secreto-de-prueba-para-los-tests-de-la-api',
  urlPublica: 'http://localhost:5173',
  cabeceraIpCliente: 'x-forwarded-for',
  esModoDemo: false,
};

const CONFIG_OTRA_CABECERA: Config = { ...CONFIG, cabeceraIpCliente: 'x-ip-real' };

const LOG_SILENCIOSO: LogAuth = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

// No conecta hasta la primera consulta: estos tests no la usan.
const conexion = crearConexionBd(CONFIG.urlBd);

afterAll(async () => {
  await conexion.pool.end();
});

describe('obtenerIpCliente (D-F01-07)', () => {
  test('D-F01-07: lee la IP de la cabecera configurada', () => {
    expect(obtenerIpCliente(new Headers({ 'x-forwarded-for': '203.0.113.7' }), CONFIG)).toBe(
      '203.0.113.7',
    );
    expect(
      obtenerIpCliente(new Headers({ 'x-ip-real': '198.51.100.4' }), CONFIG_OTRA_CABECERA),
    ).toBe('198.51.100.4');
  });

  test('D-F01-07: ignora las cabeceras que no son la configurada', () => {
    const ip = obtenerIpCliente(
      new Headers({ 'x-forwarded-for': '203.0.113.9' }),
      CONFIG_OTRA_CABECERA,
    );
    expect(ip).not.toBe('203.0.113.9');
  });

  test('D-F01-07: Better Auth usa las mismas opciones de IP que obtenerIpCliente', () => {
    for (const config of [CONFIG, CONFIG_OTRA_CABECERA]) {
      const auth = crearAuth(config, conexion, LOG_SILENCIOSO);
      expect(auth.options.advanced?.ipAddress).toEqual(opcionesIpCliente(config));
    }
  });
});
