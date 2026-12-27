import { randomUUID } from 'node:crypto';
import { RespuestaError } from 'compartido/errores';
import { fastify, type FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { crearAuth } from '../../auth/auth.ts';
import { crearConexionBd, type ConexionBd } from '../../bd/conexion.ts';
import {
  asignarBiblioteca,
  crearRecursosDePrueba,
  registrarAdministrador,
  registrarAna,
} from '../../pruebas/auth-de-prueba.ts';
import {
  crearConfigDePrueba,
  DATOS_BIBLIOTECA,
  URL_BD_LOCAL,
} from '../../pruebas/config-de-prueba.ts';
import { moduloAdministracion, RUTA_ADMINISTRACION } from './ruta.ts';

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

function pedir(app: FastifyInstance, url: string, cookie?: string) {
  return app.inject({ method: 'GET', url, headers: cookie === undefined ? {} : { cookie } });
}

/** Detalle completo de una biblioteca recién creada, sin horario ni salas (plan de F02, §5). */
function crearDetalleVacio(biblioteca: { id: string; nombre: string }) {
  return { ...biblioteca, ...DATOS_BIBLIOTECA, esDemo: false, horario: [], salas: [] };
}

describe('RF-F01-06 · bibliotecas asignadas del administrador', () => {
  test('CA-F01-06.1: Javier ve Central y Norte, que tiene asignadas, y no ve Sur', async () => {
    const { app } = crearAppDePrueba();
    const javier = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    const central = await recursos.crearBiblioteca(conexion, 'Central');
    const norte = await recursos.crearBiblioteca(conexion, 'Norte');
    const sur = await recursos.crearBiblioteca(conexion, 'Sur');
    // Sur es de otro administrador: la lista debe filtrar por usuario, no por "tiene alguna asignación".
    const otro = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    await asignarBiblioteca(conexion, otro.id, sur.id);
    await asignarBiblioteca(conexion, javier.id, norte.id);
    await asignarBiblioteca(conexion, javier.id, central.id);

    const lista = await pedir(app, RUTA_BIBLIOTECAS, javier.cookie);
    const detalle = await pedir(app, `${RUTA_BIBLIOTECAS}/${central.id}`, javier.cookie);

    expect(lista.statusCode).toBe(200);
    expect(lista.json()).toEqual([central, norte]);
    expect(detalle.statusCode).toBe(200);
    expect(detalle.json()).toEqual(crearDetalleVacio(central));
  });

  test('CA-F01-06.1: la lista se ordena con las reglas del español (Nube antes que Ñora)', async () => {
    const { app } = crearAppDePrueba();
    const javier = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    // Con el orden por defecto de la BD de Docker (en_US.utf8), Ñora iría antes.
    const nora = await recursos.crearBiblioteca(conexion, 'Ñora');
    const nube = await recursos.crearBiblioteca(conexion, 'Nube');
    await asignarBiblioteca(conexion, javier.id, nora.id);
    await asignarBiblioteca(conexion, javier.id, nube.id);

    const respuesta = await pedir(app, RUTA_BIBLIOTECAS, javier.cookie);

    expect(respuesta.json()).toEqual([nube, nora]);
  });

  test('CA-F01-06.2: una biblioteca ajena, una inexistente y un id que no es un UUID reciben la misma respuesta', async () => {
    const { app } = crearAppDePrueba();
    const javier = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    const sur = await recursos.crearBiblioteca(conexion, 'Sur');
    // Asignada a otro: sin ninguna asignación, la consulta no la encontraría aunque faltara el filtro por usuario.
    const otro = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    await asignarBiblioteca(conexion, otro.id, sur.id);

    for (const id of [sur.id, randomUUID(), 'abc']) {
      const respuesta = await pedir(app, `${RUTA_BIBLIOTECAS}/${id}`, javier.cookie);

      expect(respuesta.statusCode, id).toBe(404);
      expect(respuesta.json()).toEqual({
        error: {
          codigo: 'NO_ENCONTRADO',
          mensaje: 'Recurso no encontrado',
          idPeticion: respuesta.headers['x-request-id'],
        },
      });
    }
  });

  test('CA-F01-06.3: un administrador sin asignaciones recibe una lista vacía', async () => {
    const { app } = crearAppDePrueba();
    const javier = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    await recursos.crearBiblioteca(conexion, 'Sur');

    const respuesta = await pedir(app, RUTA_BIBLIOTECAS, javier.cookie);

    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toEqual([]);
  });
});

describe('RNF-F01-04 · autorización en el servidor', () => {
  type TipoUsuario =
    'visitante' | 'estudiante' | 'administrador con asignación' | 'administrador sin asignación';

  /** Crea el usuario y, si procede, su asignación. Devuelve su cookie; `undefined` para el visitante. */
  async function crearUsuario(
    app: FastifyInstance,
    tipo: TipoUsuario,
    bibliotecaId: string,
  ): Promise<string | undefined> {
    if (tipo === 'visitante') return undefined;
    if (tipo === 'estudiante') {
      const ana = await registrarAna(app, conexion, recursos, nuevaIp());
      // Dato incoherente a propósito: aun con asignación, el rol se comprueba antes que el recurso.
      await asignarBiblioteca(conexion, ana.id, bibliotecaId);
      return ana.cookie;
    }
    const javier = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    if (tipo === 'administrador con asignación') {
      await asignarBiblioteca(conexion, javier.id, bibliotecaId);
    }
    return javier.cookie;
  }

  const NO_AUTENTICADO = { estado: 401, codigo: 'NO_AUTENTICADO' };
  const PROHIBIDO = { estado: 403, codigo: 'PROHIBIDO' };
  const NO_ENCONTRADO = { estado: 404, codigo: 'NO_ENCONTRADO' };
  const DATOS = { estado: 200, codigo: undefined };

  test.each([
    ['visitante', NO_AUTENTICADO, NO_AUTENTICADO],
    ['estudiante', PROHIBIDO, PROHIBIDO],
    ['administrador con asignación', DATOS, NO_ENCONTRADO],
    ['administrador sin asignación', NO_ENCONTRADO, NO_ENCONTRADO],
  ] as const)(
    'CA-RNF-F01-04.1: %s × biblioteca asignada, no asignada, inexistente y "abc"',
    async (tipo, conLaAsignada, conLasDemas) => {
      const { app } = crearAppDePrueba();
      const asignada = await recursos.crearBiblioteca(conexion, 'Central');
      const noAsignada = await recursos.crearBiblioteca(conexion, 'Sur');
      const cookie = await crearUsuario(app, tipo, asignada.id);
      // Otro administrador tiene las dos: "no asignada" significa "ajena", no "sin ninguna asignación".
      const otro = await registrarAdministrador(app, conexion, recursos, nuevaIp());
      await asignarBiblioteca(conexion, otro.id, asignada.id);
      await asignarBiblioteca(conexion, otro.id, noAsignada.id);

      const casos = [
        { caso: 'asignada', id: asignada.id, esperado: conLaAsignada },
        { caso: 'no asignada', id: noAsignada.id, esperado: conLasDemas },
        { caso: 'inexistente', id: randomUUID(), esperado: conLasDemas },
        { caso: 'abc', id: 'abc', esperado: conLasDemas },
      ];
      for (const { caso, id, esperado } of casos) {
        const respuesta = await pedir(app, `${RUTA_BIBLIOTECAS}/${id}`, cookie);

        expect(respuesta.statusCode, caso).toBe(esperado.estado);
        if (esperado.codigo === undefined) {
          expect(respuesta.json(), caso).toEqual(crearDetalleVacio(asignada));
        } else {
          expect(RespuestaError.parse(respuesta.json()).error.codigo, caso).toBe(esperado.codigo);
        }
      }
    },
  );

  test('RNF-F01-04: una ruta añadida al módulo sin preHandler propios exige sesión y rol (D-F01-09)', async () => {
    const { app } = crearAppDePrueba();
    const ana = await registrarAna(app, conexion, recursos, nuevaIp());
    const javier = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    const conRutaNueva = fastify();
    const auth = crearAuth(crearConfigDePrueba(), conexion, conRutaNueva.log);
    conRutaNueva.register(
      async (modulo) => {
        moduloAdministracion(modulo, conexion, auth, false, crearConfigDePrueba().urlPublica);
        modulo.get('/ruta-de-prueba', async () => ({ esRutaNueva: true }));
      },
      { prefix: RUTA_ADMINISTRACION },
    );

    try {
      const url = `${RUTA_ADMINISTRACION}/ruta-de-prueba`;
      expect((await pedir(conRutaNueva, url)).statusCode).toBe(401);
      expect((await pedir(conRutaNueva, url, ana.cookie)).statusCode).toBe(403);
      // Control: la ruta existe y responde a quien tiene permiso.
      const permitida = await pedir(conRutaNueva, url, javier.cookie);
      expect(permitida.statusCode).toBe(200);
      expect(permitida.json()).toEqual({ esRutaNueva: true });
    } finally {
      await conRutaNueva.close();
    }
  });
});
