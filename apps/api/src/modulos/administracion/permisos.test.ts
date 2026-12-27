import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { crearConexionBd, type ConexionBd } from '../../bd/conexion.ts';
import { biblioteca, horarioDia, puesto, sala } from '../../bd/esquema.ts';
import {
  asignarBiblioteca,
  crearRecursosDePrueba,
  registrarAdministrador,
  registrarAna,
} from '../../pruebas/auth-de-prueba.ts';
import { abrirDia, crearSala } from '../../pruebas/catalogo-de-prueba.ts';
import { URL_BD_LOCAL } from '../../pruebas/config-de-prueba.ts';
import { RUTA_ADMINISTRACION } from './ruta.ts';

// Matriz de permisos de la administración (CA-RNF-F02-01.1): cada operación con cada actor.

/** Identificadores de "Sur" y de algo que contiene. */
type Sur = { id: string; idSala: string };

type Operacion = {
  metodo: 'GET';
  /** Tal como se declara en el módulo, sin el prefijo. */
  ruta: string;
  formarRuta: (sur: Sur) => string;
  /** Código para un administrador sin "Sur" asignada. */
  sinAsignacion: number;
  /** Código para el administrador de "Sur". */
  conAsignacion: number;
};

/** **Todas** las operaciones de la administración. Una ruta nueva del módulo que no esté aquí hace fallar el test. */
const OPERACIONES: Operacion[] = [
  {
    metodo: 'GET',
    ruta: '/bibliotecas',
    formarRuta: () => '/bibliotecas',
    // No actúa sobre una biblioteca: responde con las asignadas. Que "Sur" no esté se comprueba aparte.
    sinAsignacion: 200,
    conAsignacion: 200,
  },
  {
    metodo: 'GET',
    ruta: '/bibliotecas/:id',
    formarRuta: ({ id }) => `/bibliotecas/${id}`,
    sinAsignacion: 404,
    conAsignacion: 200,
  },
  {
    metodo: 'GET',
    ruta: '/bibliotecas/:id/salas/:idSala',
    formarRuta: ({ id, idSala }) => `/bibliotecas/${id}/salas/${idSala}`,
    sinAsignacion: 404,
    conAsignacion: 200,
  },
];

/** Fastify añade a cada `GET` una ruta `HEAD`: también se puede pedir, así que también se declara y se prueba. */
function listarMetodos({ metodo }: Operacion) {
  return metodo === 'GET' ? (['GET', 'HEAD'] as const) : [metodo];
}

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

/**
 * Rutas que registra de verdad el módulo de administración, como `GET /bibliotecas`. Fastify carga en `ready` los
 * módulos de `register`, así que un gancho añadido antes los ve todos.
 */
async function listarRutasReales(app: FastifyInstance): Promise<string[]> {
  const rutas: string[] = [];
  app.addHook('onRoute', ({ method, url }) => {
    if (!url.startsWith(RUTA_ADMINISTRACION)) return;
    for (const metodo of [method].flat()) {
      rutas.push(`${metodo} ${url.slice(RUTA_ADMINISTRACION.length)}`);
    }
  });
  await app.ready();
  return rutas;
}

/** Crea "Sur" con horario, una sala y dos puestos. */
async function crearSur(): Promise<Sur> {
  const { id } = await recursos.crearBiblioteca(conexion, 'Sur');
  await abrirDia(conexion, id, 1, '10:00', '20:00');
  const { id: idSala } = await crearSala(conexion, id, 'Sala única', [
    { fila: 'A', numero: 1 },
    { fila: 'A', numero: 2, habilitado: false },
  ]);
  return { id, idSala };
}

/** Todo lo que hay en la BD de una biblioteca: para comprobar que una petición rechazada no cambia nada. */
async function leerCatalogo(bibliotecaId: string) {
  const { bd } = conexion;
  return {
    bibliotecas: await bd.select().from(biblioteca).where(eq(biblioteca.id, bibliotecaId)),
    horario: await bd
      .select()
      .from(horarioDia)
      .where(eq(horarioDia.bibliotecaId, bibliotecaId))
      .orderBy(horarioDia.dia),
    salas: await bd.select().from(sala).where(eq(sala.bibliotecaId, bibliotecaId)).orderBy(sala.id),
    puestos: await bd
      .select({ puesto })
      .from(puesto)
      .innerJoin(sala, eq(sala.id, puesto.salaId))
      .where(eq(sala.bibliotecaId, bibliotecaId))
      .orderBy(puesto.id),
  };
}

const ACTORES = [
  'visitante',
  'estudiante',
  'administrador sin la biblioteca',
  'administrador con la biblioteca',
] as const;

type Actor = (typeof ACTORES)[number];

/** Crea al actor y devuelve su cookie; `undefined` para el visitante. */
async function crearActor(
  app: FastifyInstance,
  actor: Actor,
  surId: string,
): Promise<string | undefined> {
  if (actor === 'visitante') return undefined;
  if (actor === 'estudiante') {
    const ana = await registrarAna(app, conexion, recursos, nuevaIp());
    // Dato incoherente a propósito: aun con asignación, el rol se comprueba antes que el recurso.
    await asignarBiblioteca(conexion, ana.id, surId);
    return ana.cookie;
  }
  const javier = await registrarAdministrador(app, conexion, recursos, nuevaIp());
  if (actor === 'administrador con la biblioteca') {
    await asignarBiblioteca(conexion, javier.id, surId);
  } else {
    // Tiene otra: "ajena" no es lo mismo que "no tener ninguna".
    const central = await recursos.crearBiblioteca(conexion, 'Central');
    await asignarBiblioteca(conexion, javier.id, central.id);
  }
  return javier.cookie;
}

function obtenerCodigoEsperado(operacion: Operacion, actor: Actor): number {
  switch (actor) {
    case 'visitante':
      return 401;
    case 'estudiante':
      return 403;
    case 'administrador sin la biblioteca':
      return operacion.sinAsignacion;
    case 'administrador con la biblioteca':
      return operacion.conAsignacion;
  }
}

const CODIGOS_ERROR: Record<number, string> = {
  401: 'NO_AUTENTICADO',
  403: 'PROHIBIDO',
  404: 'NO_ENCONTRADO',
};

describe('RNF-F02-01 · autorización sobre recursos', () => {
  test('CA-RNF-F02-01.1 (rutas): la lista de operaciones tiene exactamente las rutas del módulo', async () => {
    const { app } = crearAppDePrueba();

    const reales = await listarRutasReales(app);

    const declaradas = OPERACIONES.flatMap((operacion) =>
      listarMetodos(operacion).map((metodo) => `${metodo} ${operacion.ruta}`),
    );
    expect(reales.toSorted()).toEqual(declaradas.toSorted());
  });

  const casos = OPERACIONES.flatMap((operacion) => ACTORES.map((actor) => ({ operacion, actor })));

  // Un bucle, y no `test.each`: Vitest recorta los títulos largos y no se vería qué actor falla.
  for (const { operacion, actor } of casos) {
    const titulo = `${operacion.metodo} ${operacion.ruta} × ${actor}`;
    test(`CA-RNF-F02-01.1 (matriz): ${titulo}`, async () => {
      const { app } = crearAppDePrueba();
      const sur = await crearSur();
      // "Sur" siempre es de otro administrador: "ajena" significa que pertenece a otro, no que no sea de nadie.
      const otro = await registrarAdministrador(app, conexion, recursos, nuevaIp());
      await asignarBiblioteca(conexion, otro.id, sur.id);
      const cookie = await crearActor(app, actor, sur.id);
      const esperado = obtenerCodigoEsperado(operacion, actor);
      const antes = await leerCatalogo(sur.id);
      // Control: la lectura encuentra lo que después no debe cambiar.
      expect(Object.values(antes).map((filas) => filas.length)).toEqual([1, 1, 1, 2]);

      for (const method of listarMetodos(operacion)) {
        const respuesta = await app.inject({
          method,
          url: `${RUTA_ADMINISTRACION}${operacion.formarRuta(sur)}`,
          headers: cookie === undefined ? {} : { cookie },
        });

        expect(respuesta.statusCode, method).toBe(esperado);
        // Una respuesta a `HEAD` no tiene cuerpo.
        if (method !== 'HEAD' && esperado >= 400) {
          expect(respuesta.json()).toMatchObject({ error: { codigo: CODIGOS_ERROR[esperado] } });
        }
      }

      if (actor !== 'administrador con la biblioteca') {
        expect(await leerCatalogo(sur.id)).toEqual(antes);
      }
    });
  }

  test('CA-RNF-F02-01.1: la lista de bibliotecas solo incluye "Sur" para quien la tiene asignada', async () => {
    const { app } = crearAppDePrueba();
    const sur = await crearSur();
    const listarIds = async (actor: Actor) => {
      const cookie = await crearActor(app, actor, sur.id);
      const respuesta = await app.inject({
        method: 'GET',
        url: `${RUTA_ADMINISTRACION}/bibliotecas`,
        headers: cookie === undefined ? {} : { cookie },
      });
      return respuesta.json<{ id: string }[]>().map(({ id }) => id);
    };

    expect(await listarIds('administrador con la biblioteca')).toEqual([sur.id]);
    const sinSur = await listarIds('administrador sin la biblioteca');
    expect(sinSur).toHaveLength(1);
    expect(sinSur).not.toContain(sur.id);
  });
});
