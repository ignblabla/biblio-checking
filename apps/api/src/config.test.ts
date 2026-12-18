import { describe, expect, test } from 'vitest';
import { ErrorConfig, obtenerConfig, obtenerVersion } from './config.ts';

const URL_BD = 'postgres://sitiolibre:sitiolibre@localhost:5432/sitiolibre';
const COMMIT = '0123456789abcdef0123456789abcdef01234567';

/** Ejecuta `obtenerConfig` esperando un `ErrorConfig` y devuelve su mensaje. */
function mensajeDeError(variables: Record<string, string | undefined>): string {
  try {
    obtenerConfig(variables);
  } catch (error) {
    expect(error).toBeInstanceOf(ErrorConfig);
    return (error as ErrorConfig).message;
  }
  throw new Error('obtenerConfig debía lanzar ErrorConfig');
}

describe('validación de las variables de entorno', () => {
  test('CA-RNF-F00-05.1: sin DATABASE_URL lanza ErrorConfig que nombra la variable y no muestra los valores de las demás', () => {
    const mensaje = mensajeDeError({
      PORT: '4321',
      NODE_ENV: 'production',
      LOG_LEVEL: 'debug',
      RENDER_GIT_COMMIT: COMMIT,
    });
    expect(mensaje).toContain('DATABASE_URL');
    for (const valor of ['4321', 'production', 'debug', COMMIT, COMMIT.slice(0, 7)]) {
      expect(mensaje).not.toContain(valor);
    }
  });

  test('CA-RNF-F00-05.1: un error en otra variable no muestra DATABASE_URL', () => {
    const contrasena = 'Zq7-contrasena-unica-91x';
    const url = `postgres://sitiolibre:${contrasena}@localhost:5432/sitiolibre`;
    const mensaje = mensajeDeError({ DATABASE_URL: url, PORT: 'abc' });
    expect(mensaje).toContain('PORT');
    expect(mensaje).not.toContain('DATABASE_URL');
    expect(mensaje).not.toContain(url);
    expect(mensaje).not.toContain(contrasena);
  });

  test('CA-RNF-F00-05.1: DATABASE_URL vacía cuenta como ausente', () => {
    expect(mensajeDeError({ DATABASE_URL: '' })).toContain('DATABASE_URL');
  });

  test('RNF-F00-05: DATABASE_URL sin esquema postgres es un error que no muestra su valor', () => {
    for (const valor of [
      'mysql://usuario:secreto@servidor-bd:3306/sitiolibre',
      'texto-secreto',
      'postgres://',
    ]) {
      const mensaje = mensajeDeError({ DATABASE_URL: valor });
      expect(mensaje).toContain('DATABASE_URL');
      expect(mensaje).not.toContain('secreto');
      expect(mensaje).not.toContain('servidor-bd');
    }
  });

  test('RNF-F00-05: acepta los esquemas postgres:// y postgresql://', () => {
    expect(obtenerConfig({ DATABASE_URL: URL_BD }).urlBd).toBe(URL_BD);
    const conPostgresql =
      'postgresql://usuario:clave@ep-ejemplo.eu-central-1.aws.neon.tech/sitiolibre?sslmode=require';
    expect(obtenerConfig({ DATABASE_URL: conPostgresql }).urlBd).toBe(conPostgresql);
  });

  test('RNF-F00-05: PORT fuera de rango o no numérico es un error que nombra PORT', () => {
    for (const valor of ['0', '65536', 'abc', '3.5', '-1', '80a']) {
      const mensaje = mensajeDeError({ DATABASE_URL: URL_BD, PORT: valor });
      expect(mensaje).toContain('PORT');
      expect(mensaje).not.toContain(valor);
    }
  });

  test('RNF-F00-05: PORT acepta los límites 1 y 65535', () => {
    expect(obtenerConfig({ DATABASE_URL: URL_BD, PORT: '1' }).puerto).toBe(1);
    expect(obtenerConfig({ DATABASE_URL: URL_BD, PORT: '65535' }).puerto).toBe(65535);
  });

  test('RNF-F00-05: NODE_ENV y LOG_LEVEL fuera de la lista son errores que nombran la variable', () => {
    const conEntorno = mensajeDeError({ DATABASE_URL: URL_BD, NODE_ENV: 'staging' });
    expect(conEntorno).toContain('NODE_ENV');
    expect(conEntorno).not.toContain('staging');

    const conNivel = mensajeDeError({ DATABASE_URL: URL_BD, LOG_LEVEL: 'verboso' });
    expect(conNivel).toContain('LOG_LEVEL');
    expect(conNivel).not.toContain('verboso');
  });

  test('RNF-F00-05: acepta todos los valores de la lista de NODE_ENV y LOG_LEVEL', () => {
    for (const entorno of ['development', 'production', 'test'] as const) {
      expect(obtenerConfig({ DATABASE_URL: URL_BD, NODE_ENV: entorno }).entorno).toBe(entorno);
    }
    for (const nivel of ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const) {
      expect(obtenerConfig({ DATABASE_URL: URL_BD, LOG_LEVEL: nivel }).nivelLog).toBe(nivel);
    }
  });

  test('RNF-F00-05: con solo DATABASE_URL usa los valores por defecto (3000, development, info, local)', () => {
    expect(obtenerConfig({ DATABASE_URL: URL_BD })).toEqual({
      urlBd: URL_BD,
      puerto: 3000,
      entorno: 'development',
      nivelLog: 'info',
      version: 'local',
    });
  });

  test('RNF-F00-05: una opcional vacía toma su valor por defecto', () => {
    expect(
      obtenerConfig({
        DATABASE_URL: URL_BD,
        PORT: '',
        NODE_ENV: '',
        LOG_LEVEL: '',
        RENDER_GIT_COMMIT: '',
      }),
    ).toEqual({
      urlBd: URL_BD,
      puerto: 3000,
      entorno: 'development',
      nivelLog: 'info',
      version: 'local',
    });
  });

  test('RNF-F00-05: usa los valores indicados en lugar de los de por defecto', () => {
    expect(
      obtenerConfig({
        DATABASE_URL: URL_BD,
        PORT: '8080',
        NODE_ENV: 'production',
        LOG_LEVEL: 'warn',
      }),
    ).toEqual({
      urlBd: URL_BD,
      puerto: 8080,
      entorno: 'production',
      nivelLog: 'warn',
      version: 'local',
    });
  });

  test('RNF-F00-05: varias variables no válidas se nombran todas', () => {
    const mensaje = mensajeDeError({ PORT: 'abc', NODE_ENV: 'staging', LOG_LEVEL: 'verboso' });
    for (const nombre of ['DATABASE_URL', 'PORT', 'NODE_ENV', 'LOG_LEVEL']) {
      expect(mensaje).toContain(nombre);
    }
  });

  test('RNF-F00-05: ignora las variables de entorno que no son de la configuración', () => {
    expect(() =>
      obtenerConfig({ DATABASE_URL: URL_BD, PATH: '/usr/bin', OTRA: 'x' }),
    ).not.toThrow();
  });
});

describe('versión desplegada', () => {
  test('CA-F00-01.4: con RENDER_GIT_COMMIT de 40 caracteres, la versión son sus 7 primeros', () => {
    expect(obtenerVersion(COMMIT)).toBe('0123456');
    expect(obtenerVersion('abc1234def5678abc1234def5678abc1234def56')).toBe('abc1234');
  });

  test('CA-F00-01.4: sin RENDER_GIT_COMMIT, vacía o solo con espacios, la versión es local', () => {
    expect(obtenerVersion(undefined)).toBe('local');
    expect(obtenerVersion('')).toBe('local');
    expect(obtenerVersion(' ')).toBe('local');
    expect(obtenerVersion(' \t\n ')).toBe('local');
  });

  test('CA-F00-01.4: límites de longitud (6, 7 y 8 caracteres)', () => {
    expect(obtenerVersion('abc123')).toBe('abc123');
    expect(obtenerVersion('abc1234')).toBe('abc1234');
    expect(obtenerVersion('abc12345')).toBe('abc1234');
  });

  test('CA-F00-01.4: recorta los espacios antes de tomar los 7 caracteres', () => {
    expect(obtenerVersion('  abc1234def  ')).toBe('abc1234');
  });

  test('CA-F00-01.4: obtenerConfig incluye la versión calculada', () => {
    expect(obtenerConfig({ DATABASE_URL: URL_BD, RENDER_GIT_COMMIT: COMMIT }).version).toBe(
      '0123456',
    );
    expect(obtenerConfig({ DATABASE_URL: URL_BD }).version).toBe('local');
    expect(obtenerConfig({ DATABASE_URL: URL_BD, RENDER_GIT_COMMIT: '   ' }).version).toBe('local');
  });
});
