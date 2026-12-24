import { describe, expect, test } from 'vitest';
import { ErrorConfig, obtenerClavesDemo, obtenerConfig, obtenerVersion } from './config.ts';

const URL_BD = 'postgres://sitiolibre:sitiolibre@localhost:5432/sitiolibre';
const COMMIT = '0123456789abcdef0123456789abcdef01234567';
/** Valor de prueba, no es un secreto real. */
const SECRETO_AUTH = 'Wm4-secreto-de-prueba-para-los-tests-27k';
/** Variables obligatorias, con valores válidos. */
const MINIMAS = { DATABASE_URL: URL_BD, BETTER_AUTH_SECRET: SECRETO_AUTH };
const CLAVES_DEMO = {
  CLAVE_DEMO_ESTUDIANTE: 'Kp3-clave-de-estudiante',
  CLAVE_DEMO_ADMINISTRADOR: 'Rv8-clave-de-administrador',
};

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
      BETTER_AUTH_SECRET: SECRETO_AUTH,
    });
    expect(mensaje).toContain('DATABASE_URL');
    for (const valor of ['4321', 'production', 'debug', COMMIT, COMMIT.slice(0, 7), SECRETO_AUTH]) {
      expect(mensaje).not.toContain(valor);
    }
  });

  test('CA-RNF-F00-05.1: sin BETTER_AUTH_SECRET, o vacía, lanza ErrorConfig que nombra solo esa variable', () => {
    for (const secreto of [undefined, '']) {
      const mensaje = mensajeDeError({ ...MINIMAS, BETTER_AUTH_SECRET: secreto, PORT: '4321' });
      expect(mensaje).toContain('BETTER_AUTH_SECRET');
      for (const texto of ['DATABASE_URL', 'PORT', URL_BD, '4321']) {
        expect(mensaje).not.toContain(texto);
      }
    }
  });

  test('CA-RNF-F00-05.1: un error en otra variable no muestra BETTER_AUTH_SECRET', () => {
    const mensaje = mensajeDeError({ ...MINIMAS, PORT: 'abc' });
    expect(mensaje).toContain('PORT');
    expect(mensaje).not.toContain('BETTER_AUTH_SECRET');
    expect(mensaje).not.toContain(SECRETO_AUTH);
  });

  test('CA-RNF-F00-05.1: un error en otra variable no muestra DATABASE_URL', () => {
    const contrasena = 'Zq7-contrasena-unica-91x';
    const url = `postgres://sitiolibre:${contrasena}@localhost:5432/sitiolibre`;
    const mensaje = mensajeDeError({ ...MINIMAS, DATABASE_URL: url, PORT: 'abc' });
    expect(mensaje).toContain('PORT');
    expect(mensaje).not.toContain('DATABASE_URL');
    expect(mensaje).not.toContain(url);
    expect(mensaje).not.toContain(contrasena);
  });

  test('CA-RNF-F00-05.1: DATABASE_URL vacía cuenta como ausente', () => {
    expect(mensajeDeError({ ...MINIMAS, DATABASE_URL: '' })).toContain('DATABASE_URL');
  });

  test('RNF-F00-05: DATABASE_URL sin esquema postgres es un error que no muestra su valor', () => {
    for (const valor of [
      'mysql://usuario:secreto@servidor-bd:3306/sitiolibre',
      'texto-secreto',
      'postgres://',
    ]) {
      const mensaje = mensajeDeError({ ...MINIMAS, DATABASE_URL: valor });
      expect(mensaje).toContain('DATABASE_URL');
      expect(mensaje).not.toContain('secreto');
      expect(mensaje).not.toContain('servidor-bd');
    }
  });

  test('RNF-F00-05: acepta los esquemas postgres:// y postgresql://', () => {
    expect(obtenerConfig({ ...MINIMAS }).urlBd).toBe(URL_BD);
    const conPostgresql =
      'postgresql://usuario:clave@ep-ejemplo.eu-central-1.aws.neon.tech/sitiolibre?sslmode=require';
    expect(obtenerConfig({ ...MINIMAS, DATABASE_URL: conPostgresql }).urlBd).toBe(conPostgresql);
  });

  test('RNF-F00-05: PORT fuera de rango o no numérico es un error que nombra PORT', () => {
    for (const valor of ['0', '65536', 'abc', '3.5', '-1', '80a']) {
      const mensaje = mensajeDeError({ ...MINIMAS, PORT: valor });
      expect(mensaje).toContain('PORT');
      expect(mensaje).not.toContain(valor);
    }
  });

  test('RNF-F00-05: PORT acepta los límites 1 y 65535', () => {
    expect(obtenerConfig({ ...MINIMAS, PORT: '1' }).puerto).toBe(1);
    expect(obtenerConfig({ ...MINIMAS, PORT: '65535' }).puerto).toBe(65535);
  });

  test('RNF-F00-05: NODE_ENV y LOG_LEVEL fuera de la lista son errores que nombran la variable', () => {
    const conEntorno = mensajeDeError({ ...MINIMAS, NODE_ENV: 'staging' });
    expect(conEntorno).toContain('NODE_ENV');
    expect(conEntorno).not.toContain('staging');

    const conNivel = mensajeDeError({ ...MINIMAS, LOG_LEVEL: 'verboso' });
    expect(conNivel).toContain('LOG_LEVEL');
    expect(conNivel).not.toContain('verboso');
  });

  test('RNF-F00-05: acepta todos los valores de la lista de NODE_ENV y LOG_LEVEL', () => {
    for (const entorno of ['development', 'production', 'test'] as const) {
      expect(obtenerConfig({ ...MINIMAS, NODE_ENV: entorno }).entorno).toBe(entorno);
    }
    for (const nivel of ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const) {
      expect(obtenerConfig({ ...MINIMAS, LOG_LEVEL: nivel }).nivelLog).toBe(nivel);
    }
  });

  test('RNF-F00-05: BETTER_AUTH_SECRET exige 32 caracteres y no muestra el valor rechazado', () => {
    const secreto32 = 'Hj8-'.repeat(8);
    const secreto31 = secreto32.slice(0, 31);
    const mensaje = mensajeDeError({ ...MINIMAS, BETTER_AUTH_SECRET: secreto31 });
    expect(mensaje).toContain('BETTER_AUTH_SECRET');
    expect(mensaje).not.toContain(secreto31);
    expect(obtenerConfig({ ...MINIMAS, BETTER_AUTH_SECRET: secreto32 }).secretoAuth).toBe(
      secreto32,
    );
  });

  test('RNF-F01-03: URL_PUBLICA acepta un origen http o https, con o sin puerto', () => {
    for (const origen of [
      'http://localhost:5173',
      'http://localhost',
      'https://sitiolibre.onrender.com',
      'https://sitiolibre.onrender.com:8443',
    ]) {
      expect(obtenerConfig({ ...MINIMAS, URL_PUBLICA: origen }).urlPublica).toBe(origen);
    }
  });

  test.each([
    ['otro esquema', 'ftp://ejemplo.test'],
    ['sin esquema', 'ejemplo.test'],
    ['sin servidor', 'https://'],
    ['barra final', 'https://ejemplo.test/'],
    ['ruta', 'https://ejemplo.test/ruta'],
    ['parámetros', 'https://ejemplo.test?a=1'],
    ['fragmento', 'https://ejemplo.test#a'],
    ['credenciales', 'https://usuario:clave@ejemplo.test'],
    ['espacio inicial', ' https://ejemplo.test'],
    ['espacio final', 'https://ejemplo.test '],
    ['mayúsculas', 'https://Ejemplo.test'],
    ['comodín', 'https://*.ejemplo.test'],
    ['puerto fuera de rango', 'https://ejemplo.test:65536'],
  ])(
    'RNF-F01-03: URL_PUBLICA que no es un origen exacto es un error que no muestra su valor (%s)',
    (_caso, valor) => {
      const mensaje = mensajeDeError({ ...MINIMAS, URL_PUBLICA: valor });
      expect(mensaje).toContain('URL_PUBLICA');
      expect(mensaje).not.toContain(valor);
    },
  );

  test('RNF-F00-05: CABECERA_IP_CLIENTE acepta nombres en minúsculas, con cifras y guiones', () => {
    for (const cabecera of ['x-forwarded-for', 'true-client-ip', 'forwarded', 'x-ip-2']) {
      expect(obtenerConfig({ ...MINIMAS, CABECERA_IP_CLIENTE: cabecera }).cabeceraIpCliente).toBe(
        cabecera,
      );
    }
  });

  test('RNF-F00-05: CABECERA_IP_CLIENTE no válida es un error que no muestra su valor', () => {
    for (const valor of ['X-Real-IP', 'x real ip', 'x-real-ip:', '-x-ip', 'x-ip-', 'x--ip', ' ']) {
      const mensaje = mensajeDeError({ ...MINIMAS, CABECERA_IP_CLIENTE: valor });
      expect(mensaje).toContain('CABECERA_IP_CLIENTE');
      if (valor !== ' ') {
        expect(mensaje).not.toContain(valor);
      }
    }
  });

  test('RNF-F00-05: MODO_DEMO solo acepta true y false, y los convierte en booleano', () => {
    expect(obtenerConfig({ ...MINIMAS, ...CLAVES_DEMO, MODO_DEMO: 'true' }).esModoDemo).toBe(true);
    expect(obtenerConfig({ ...MINIMAS, MODO_DEMO: 'false' }).esModoDemo).toBe(false);
    for (const valor of ['TRUE', '1', 'si', 'true ']) {
      const mensaje = mensajeDeError({ ...MINIMAS, MODO_DEMO: valor });
      expect(mensaje).toContain('MODO_DEMO');
      expect(mensaje).not.toContain(valor);
    }
  });

  test('RNF-F00-05: con solo las variables obligatorias usa los valores por defecto', () => {
    expect(obtenerConfig({ ...MINIMAS })).toEqual({
      urlBd: URL_BD,
      puerto: 3000,
      entorno: 'development',
      nivelLog: 'info',
      version: 'local',
      secretoAuth: SECRETO_AUTH,
      urlPublica: 'http://localhost:5173',
      cabeceraIpCliente: 'x-forwarded-for',
      esModoDemo: false,
      claveDemoEstudiante: null,
      claveDemoAdministrador: null,
    });
  });

  test('RNF-F00-05: una opcional vacía toma su valor por defecto', () => {
    expect(
      obtenerConfig({
        ...MINIMAS,
        PORT: '',
        NODE_ENV: '',
        LOG_LEVEL: '',
        RENDER_GIT_COMMIT: '',
        URL_PUBLICA: '',
        CABECERA_IP_CLIENTE: '',
        MODO_DEMO: '',
        CLAVE_DEMO_ESTUDIANTE: '',
        CLAVE_DEMO_ADMINISTRADOR: '',
      }),
    ).toEqual({
      urlBd: URL_BD,
      puerto: 3000,
      entorno: 'development',
      nivelLog: 'info',
      version: 'local',
      secretoAuth: SECRETO_AUTH,
      urlPublica: 'http://localhost:5173',
      cabeceraIpCliente: 'x-forwarded-for',
      esModoDemo: false,
      claveDemoEstudiante: null,
      claveDemoAdministrador: null,
    });
  });

  test('RNF-F00-05: usa los valores indicados en lugar de los de por defecto', () => {
    expect(
      obtenerConfig({
        ...MINIMAS,
        PORT: '8080',
        NODE_ENV: 'production',
        LOG_LEVEL: 'warn',
        URL_PUBLICA: 'https://sitiolibre.onrender.com',
        CABECERA_IP_CLIENTE: 'true-client-ip',
        MODO_DEMO: 'true',
        ...CLAVES_DEMO,
      }),
    ).toEqual({
      urlBd: URL_BD,
      puerto: 8080,
      entorno: 'production',
      nivelLog: 'warn',
      version: 'local',
      secretoAuth: SECRETO_AUTH,
      urlPublica: 'https://sitiolibre.onrender.com',
      cabeceraIpCliente: 'true-client-ip',
      esModoDemo: true,
      claveDemoEstudiante: CLAVES_DEMO.CLAVE_DEMO_ESTUDIANTE,
      claveDemoAdministrador: CLAVES_DEMO.CLAVE_DEMO_ADMINISTRADOR,
    });
  });

  test('D-F01-11: con MODO_DEMO=true, nombra las claves de demo que faltan o están vacías, y solo esas', () => {
    const { CLAVE_DEMO_ESTUDIANTE, CLAVE_DEMO_ADMINISTRADOR } = CLAVES_DEMO;
    const base = { ...MINIMAS, MODO_DEMO: 'true' };
    for (const ausente of [undefined, '']) {
      const sinEstudiante = mensajeDeError({
        ...base,
        CLAVE_DEMO_ESTUDIANTE: ausente,
        CLAVE_DEMO_ADMINISTRADOR,
      });
      expect(sinEstudiante).toContain('CLAVE_DEMO_ESTUDIANTE');
      expect(sinEstudiante).not.toContain('CLAVE_DEMO_ADMINISTRADOR');
      expect(sinEstudiante).not.toContain(CLAVE_DEMO_ADMINISTRADOR);

      const sinAdministrador = mensajeDeError({
        ...base,
        CLAVE_DEMO_ESTUDIANTE,
        CLAVE_DEMO_ADMINISTRADOR: ausente,
      });
      expect(sinAdministrador).toContain('CLAVE_DEMO_ADMINISTRADOR');
      expect(sinAdministrador).not.toContain('CLAVE_DEMO_ESTUDIANTE');
      expect(sinAdministrador).not.toContain(CLAVE_DEMO_ESTUDIANTE);
    }
    // Un error en otra variable no oculta las que faltan.
    const conOtroError = mensajeDeError({ ...base, PORT: 'abc' });
    for (const nombre of ['PORT', 'CLAVE_DEMO_ESTUDIANTE', 'CLAVE_DEMO_ADMINISTRADOR']) {
      expect(conOtroError).toContain(nombre);
    }
  });

  test('D-F01-11: con MODO_DEMO=false, las claves de demo pueden faltar y se leen si están', () => {
    const base = { ...MINIMAS, MODO_DEMO: 'false' };
    const sinClaves = obtenerConfig(base);
    expect(sinClaves).toMatchObject({ claveDemoEstudiante: null, claveDemoAdministrador: null });
    // Quien las necesita las exige igualmente (bd:datos-iniciales).
    expect(() => obtenerClavesDemo(sinClaves)).toThrow(
      /CLAVE_DEMO_ESTUDIANTE, CLAVE_DEMO_ADMINISTRADOR$/,
    );
    expect(obtenerClavesDemo(obtenerConfig({ ...base, ...CLAVES_DEMO }))).toEqual({
      estudiante: CLAVES_DEMO.CLAVE_DEMO_ESTUDIANTE,
      administrador: CLAVES_DEMO.CLAVE_DEMO_ADMINISTRADOR,
    });
  });

  test.each(['true', 'false'])(
    'D-F01-11: con MODO_DEMO=%s, las claves de demo tienen de 15 a 128 caracteres y no se muestran',
    (modoDemo) => {
      const base = { ...MINIMAS, ...CLAVES_DEMO, MODO_DEMO: modoDemo };
      for (const nombre of ['CLAVE_DEMO_ESTUDIANTE', 'CLAVE_DEMO_ADMINISTRADOR']) {
        for (const longitud of [15, 128]) {
          expect(() => obtenerConfig({ ...base, [nombre]: 'ñ'.repeat(longitud) })).not.toThrow();
        }
        for (const longitud of [14, 129]) {
          const mensaje = mensajeDeError({ ...base, [nombre]: 'ñ'.repeat(longitud) });
          expect(mensaje).toContain(nombre);
          expect(mensaje).not.toContain('ñ');
        }
      }
    },
  );

  test('RNF-F00-05: varias variables no válidas se nombran todas', () => {
    const mensaje = mensajeDeError({
      PORT: 'abc',
      NODE_ENV: 'staging',
      LOG_LEVEL: 'verboso',
      URL_PUBLICA: 'sin-esquema',
      CABECERA_IP_CLIENTE: 'X-IP',
      MODO_DEMO: 'si',
    });
    for (const nombre of [
      'DATABASE_URL',
      'PORT',
      'NODE_ENV',
      'LOG_LEVEL',
      'BETTER_AUTH_SECRET',
      'URL_PUBLICA',
      'CABECERA_IP_CLIENTE',
      'MODO_DEMO',
    ]) {
      expect(mensaje).toContain(nombre);
    }
  });

  test('RNF-F00-05: ignora las variables de entorno que no son de la configuración', () => {
    expect(() => obtenerConfig({ ...MINIMAS, PATH: '/usr/bin', OTRA: 'x' })).not.toThrow();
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
    expect(obtenerConfig({ ...MINIMAS, RENDER_GIT_COMMIT: COMMIT }).version).toBe('0123456');
    expect(obtenerConfig({ ...MINIMAS }).version).toBe('local');
    expect(obtenerConfig({ ...MINIMAS, RENDER_GIT_COMMIT: '   ' }).version).toBe('local');
  });
});
