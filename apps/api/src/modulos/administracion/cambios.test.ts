import { eq } from 'drizzle-orm';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { crearConexionBd, type ConexionBd } from '../../bd/conexion.ts';
import { sala } from '../../bd/esquema.ts';
import {
  asignarBiblioteca,
  crearRecursosDePrueba,
  registrarAdministrador,
} from '../../pruebas/auth-de-prueba.ts';
import { conBibliotecaRetenida, LIMITE_CON_BLOQUEO_MS } from '../../pruebas/bloqueos.ts';
import { crearSala } from '../../pruebas/catalogo-de-prueba.ts';
import { ORIGEN_WEB, URL_BD_LOCAL } from '../../pruebas/config-de-prueba.ts';
import { RUTA_ADMINISTRACION } from './ruta.ts';

// El bloqueo común de los cambios (D-F02-03). Que lo respeten **todas** las operaciones se comprueba en
// `permisos.test.ts`, con la lista de operaciones.

const RUTA_BIBLIOTECAS = `${RUTA_ADMINISTRACION}/bibliotecas`;

let conexion: ConexionBd;
/** Apps, emails, IP y bibliotecas que crean los tests de este archivo: se limpian al terminar cada uno. */
const recursos = crearRecursosDePrueba();
const { crearAppDePrueba, nuevaIp } = recursos;

beforeAll(() => {
  conexion = crearConexionBd(URL_BD_LOCAL);
});

afterEach(async () => {
  await recursos.limpiar(conexion);
});

afterAll(async () => {
  await conexion.pool.end();
});

/** Registra a un administrador con las bibliotecas indicadas y devuelve su cookie. */
async function crearAdministrador(app: FastifyInstance, ...ids: string[]): Promise<string> {
  const { id, cookie } = await registrarAdministrador(app, conexion, recursos, nuevaIp());
  for (const bibliotecaId of ids) await asignarBiblioteca(conexion, id, bibliotecaId);
  return cookie;
}

/** `async` a propósito: `inject` no envía nada hasta que alguien espera su resultado. */
async function pedirSala(
  app: FastifyInstance,
  bibliotecaId: string,
  cookie: string,
  nombre: string,
): Promise<LightMyRequestResponse> {
  return app.inject({
    method: 'POST',
    url: `${RUTA_BIBLIOTECAS}/${bibliotecaId}/salas`,
    headers: { cookie, origin: ORIGEN_WEB },
    payload: { nombre },
  });
}

async function consultar(app: FastifyInstance, ruta: string, cookie: string) {
  return app.inject({ method: 'GET', url: `${RUTA_BIBLIOTECAS}${ruta}`, headers: { cookie } });
}

async function listarNombres(bibliotecaId: string): Promise<string[]> {
  const salas = await conexion.bd.select().from(sala).where(eq(sala.bibliotecaId, bibliotecaId));
  return salas.map(({ nombre }) => nombre);
}

const TITULO_BLOQUEO = 'RNF-F02-03 · los cambios de una biblioteca van de uno en uno (D-F02-03)';

// Todos los tests del grupo retienen una biblioteca.
describe(TITULO_BLOQUEO, { timeout: LIMITE_CON_BLOQUEO_MS }, () => {
  test('D-F02-03: un cambio espera mientras otra transacción retiene la biblioteca, y después termina', async () => {
    const { app } = crearAppDePrueba();
    const central = await recursos.crearBiblioteca(conexion, 'Central');
    const cookie = await crearAdministrador(app, central.id);

    const peticion = await conBibliotecaRetenida(conexion, central.id, async (retenida) => {
      const enviada = pedirSala(app, central.id, cookie, 'Sala Azul');
      expect(await retenida.observar(enviada)).toBe('espera');
      expect(await listarNombres(central.id)).toEqual([]);
      // En un objeto: devolver la promesa sola haría esperar a la petición antes de soltar la biblioteca.
      return { enviada };
    });

    expect((await peticion.enviada).statusCode).toBe(201);
    expect(await listarNombres(central.id)).toEqual(['Sala Azul']);
  });

  test('D-F02-03: con "Central" retenida, un cambio en "Norte" y las consultas de "Central" no esperan', async () => {
    const { app } = crearAppDePrueba();
    const central = await recursos.crearBiblioteca(conexion, 'Central');
    const norte = await recursos.crearBiblioteca(conexion, 'Norte');
    const azul = await crearSala(conexion, central.id, 'Sala Azul');
    const cookie = await crearAdministrador(app, central.id, norte.id);

    await conBibliotecaRetenida(conexion, central.id, async (retenida) => {
      const enNorte = pedirSala(app, norte.id, cookie, 'Sala Azul');
      expect(await retenida.observar(enNorte)).toBe('responde');
      expect((await enNorte).statusCode).toBe(201);

      for (const ruta of ['', `/${central.id}`, `/${central.id}/salas/${azul.id}`]) {
        const consulta = consultar(app, ruta, cookie);
        expect(await retenida.observar(consulta), ruta).toBe('responde');
        expect((await consulta).statusCode, ruta).toBe(200);
      }
    });
  });

  /**
   * Dos administradores de la misma biblioteca crean una sala a la vez. La biblioteca se suelta cuando las **dos**
   * peticiones están detenidas: así coinciden siempre, y no por suerte (D-F02-19).
   */
  async function crearALaVez(bibliotecaId: string, nombres: [string, string]) {
    const { app } = crearAppDePrueba();
    const cookies = [
      await crearAdministrador(app, bibliotecaId),
      await crearAdministrador(app, bibliotecaId),
    ];
    const { enviadas } = await conBibliotecaRetenida(conexion, bibliotecaId, async (retenida) => {
      const peticiones = cookies.map((cookie, posicion) =>
        pedirSala(app, bibliotecaId, cookie, nombres[posicion] ?? ''),
      );
      await retenida.esperarDetenidas(2);
      return { enviadas: peticiones };
    });
    const respuestas = await Promise.all(enviadas);
    return respuestas.toSorted((una, otra) => una.statusCode - otra.statusCode);
  }

  test('CA-RNF-F02-03.1: dos administradores crean a la vez una sala con el mismo nombre y solo se crea una', async () => {
    const central = await recursos.crearBiblioteca(conexion, 'Central');

    const [creada, rechazada] = await crearALaVez(central.id, ['Sala Azul', 'sala azul']);

    expect(creada?.statusCode).toBe(201);
    expect(rechazada?.statusCode).toBe(409);
    expect(rechazada?.json()).toMatchObject({
      error: {
        codigo: 'SALA_REPETIDA',
        mensaje: 'Ya existe una sala con ese nombre en esta biblioteca',
      },
    });
    expect(await listarNombres(central.id)).toHaveLength(1);
  });

  test('CA-RNF-F02-03.4: con 49 salas, dos creaciones a la vez dejan 50 y la otra se rechaza', async () => {
    const central = await recursos.crearBiblioteca(conexion, 'Central');
    await conexion.bd.insert(sala).values(
      Array.from({ length: 49 }, (_, posicion) => ({
        bibliotecaId: central.id,
        nombre: `Sala ${posicion + 1}`,
      })),
    );

    const [creada, rechazada] = await crearALaVez(central.id, ['Sala Azul', 'Sala Verde']);

    expect(creada?.statusCode).toBe(201);
    expect(rechazada?.statusCode).toBe(409);
    expect(rechazada?.json()).toMatchObject({
      error: {
        codigo: 'LIMITE_SALAS',
        mensaje: 'Una biblioteca admite 50 salas como máximo',
      },
    });
    expect(await listarNombres(central.id)).toHaveLength(50);
  });
});
