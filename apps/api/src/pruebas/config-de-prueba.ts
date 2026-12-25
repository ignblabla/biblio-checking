/**
 * Configuración compartida por los tests de la API. Solo la importan archivos `*.test.ts` y otros módulos de
 * `src/pruebas/`: nunca el código de la aplicación.
 */
import type { Config } from '../config.ts';

/**
 * PostgreSQL de Docker (docker-compose.yml). URL fija a propósito: nunca `DATABASE_URL`, para que los tests no apunten
 * a Neon por error (D-F00-18).
 */
export const URL_BD_LOCAL = 'postgres://sitiolibre:sitiolibre@localhost:5432/sitiolibre';

/** Origen de la web: el de confianza de Better Auth (D-F01-08). */
export const ORIGEN_WEB = 'http://localhost:5173';

/** Datos obligatorios de una biblioteca, aparte de su nombre, para los tests en los que da igual cuáles sean. */
export const DATOS_BIBLIOTECA = {
  direccion: 'Calle de Prueba, 1',
  zonaHoraria: 'Europe/Madrid',
};

/**
 * Configuración de los tests, con los `cambios` indicados. Devuelve un objeto nuevo en cada llamada y no lee ninguna
 * variable de entorno.
 */
export function crearConfigDePrueba(cambios: Partial<Config> = {}): Config {
  return {
    urlBd: URL_BD_LOCAL,
    puerto: 3000,
    entorno: 'test',
    nivelLog: 'info',
    version: 'local',
    secretoAuth: 'secreto-de-prueba-para-los-tests-de-la-api',
    urlPublica: ORIGEN_WEB,
    cabeceraIpCliente: 'x-forwarded-for',
    esModoDemo: false,
    claveDemoEstudiante: null,
    claveDemoAdministrador: null,
    ...cambios,
  };
}
