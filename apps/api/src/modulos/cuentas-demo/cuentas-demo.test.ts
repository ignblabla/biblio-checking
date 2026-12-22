import { CuentaDemo } from 'compartido/cuentas';
import { RespuestaError } from 'compartido/errores';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { z } from 'zod';
import { cargarDatosIniciales } from '../../bd/datos-iniciales.ts';
import {
  crearRecursosDePrueba,
  iniciarSesion,
  obtenerCookieSesion,
} from '../../pruebas/auth-de-prueba.ts';
import { type BdTemporal, crearBdTemporal } from '../../pruebas/bd-temporal.ts';
import { crearConfigDePrueba } from '../../pruebas/config-de-prueba.ts';

/** Literal a propósito: la ruta es parte del contrato (plan de F01, §5). */
const RUTA_CUENTAS_DEMO = '/api/cuentas-demo';
/** Valores de prueba, no son secretos. */
const CLAVE_ESTUDIANTE = 'clave de prueba del estudiante';
const CLAVE_ADMINISTRADOR = 'clave de prueba del administrador';
const CUENTAS = [
  { rol: 'estudiante', email: 'estudiante@sitiolibre.example', clave: CLAVE_ESTUDIANTE },
  { rol: 'administrador', email: 'administrador@sitiolibre.example', clave: CLAVE_ADMINISTRADOR },
];
const LIMITE_MS = 30_000;

/** BD con los datos iniciales cargados: nunca la de desarrollo. */
let temporal: BdTemporal;
const recursos = crearRecursosDePrueba();

/** Las dos claves están definidas siempre: así, el 404 solo puede deberse a `MODO_DEMO`. */
function crearConfig(esModoDemo: boolean) {
  return crearConfigDePrueba({
    urlBd: temporal.urlBd,
    esModoDemo,
    claveDemoEstudiante: CLAVE_ESTUDIANTE,
    claveDemoAdministrador: CLAVE_ADMINISTRADOR,
  });
}

beforeAll(async () => {
  temporal = await crearBdTemporal();
  await cargarDatosIniciales(crearConfig(true), temporal.conexion);
}, LIMITE_MS);

afterEach(async () => {
  await recursos.limpiar(temporal.conexion);
});

afterAll(async () => {
  await temporal.eliminar();
}, LIMITE_MS);

describe('RF-F01-07 · cuentas de demo', () => {
  test('CA-F01-07.1: con MODO_DEMO=true, muestra las dos cuentas, se entra con cada una y el administrador tiene bibliotecas', async () => {
    const { app } = recursos.crearAppDePrueba(crearConfig(true));

    const respuesta = await app.inject({ method: 'GET', url: RUTA_CUENTAS_DEMO });

    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toEqual(CUENTAS);
    // Se entra con los datos que devuelve la API, no con los de este archivo.
    const cookies = new Map<string, string>();
    for (const { rol, email, clave } of z.array(CuentaDemo).parse(respuesta.json())) {
      const inicio = await iniciarSesion(app, email, clave, recursos.nuevaIp());
      expect(inicio.statusCode, rol).toBe(200);
      expect(inicio.json(), rol).toMatchObject({ user: { email, rol } });
      cookies.set(rol, obtenerCookieSesion(inicio));
    }
    const bibliotecas = await app.inject({
      method: 'GET',
      url: '/api/administracion/bibliotecas',
      headers: { cookie: cookies.get('administrador') ?? '' },
    });
    expect(bibliotecas.json()).toMatchObject([{ nombre: 'Central' }, { nombre: 'Norte' }]);
  });

  test('CA-F01-07.3: con MODO_DEMO=false, los datos de acceso no se muestran (404) pero se puede entrar', async () => {
    const { app } = recursos.crearAppDePrueba(crearConfig(false));

    const respuesta = await app.inject({ method: 'GET', url: RUTA_CUENTAS_DEMO });

    expect(respuesta.statusCode).toBe(404);
    expect(RespuestaError.parse(respuesta.json()).error.codigo).toBe('NO_ENCONTRADO');
    for (const { rol, email, clave } of CUENTAS) {
      const inicio = await iniciarSesion(app, email, clave, recursos.nuevaIp());
      expect(inicio.statusCode, rol).toBe(200);
    }
  });
});
