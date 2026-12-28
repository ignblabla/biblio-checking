import { randomUUID } from 'node:crypto';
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
import { conBibliotecaRetenida, LIMITE_CON_BLOQUEO_MS } from '../../pruebas/bloqueos.ts';
import { abrirDia, crearSala } from '../../pruebas/catalogo-de-prueba.ts';
import { ORIGEN_WEB, URL_BD_LOCAL } from '../../pruebas/config-de-prueba.ts';
import { RUTA_ADMINISTRACION } from './ruta.ts';

// Matriz de permisos de la administración (CA-RNF-F02-01.1): cada operación con cada actor.

/** Identificadores de "Sur" y de algo que contiene. El puesto está habilitado. */
type Sur = { id: string; idSala: string; idPuesto: string };

type Operacion = {
  metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Tal como se declara en el módulo, sin el prefijo. */
  ruta: string;
  formarRuta: (sur: Sur) => string;
  /** Un cuerpo con el que la operación cambia algo, y otro con un dato no válido. Solo si la operación lleva cuerpo. */
  cuerpos?: { valido: object; noValido: object };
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
  {
    metodo: 'PUT',
    ruta: '/bibliotecas/:id/horario',
    formarRuta: ({ id }) => `/bibliotecas/${id}/horario`,
    // "Sur" abre solo el lunes: abrir solo el martes sí cambia algo.
    cuerpos: {
      valido: [{ dia: 2, apertura: '09:00', cierre: '14:00' }],
      noValido: [{ dia: 2, apertura: '10:00', cierre: '10:00' }],
    },
    sinAsignacion: 404,
    conAsignacion: 204,
  },
  {
    metodo: 'POST',
    ruta: '/bibliotecas/:id/salas',
    formarRuta: ({ id }) => `/bibliotecas/${id}/salas`,
    cuerpos: { valido: { nombre: 'Sala nueva' }, noValido: { nombre: '' } },
    sinAsignacion: 404,
    conAsignacion: 201,
  },
  {
    metodo: 'PATCH',
    ruta: '/bibliotecas/:id/salas/:idSala',
    formarRuta: ({ id, idSala }) => `/bibliotecas/${id}/salas/${idSala}`,
    cuerpos: { valido: { nombre: 'Sala nueva' }, noValido: { nombre: '' } },
    sinAsignacion: 404,
    conAsignacion: 204,
  },
  {
    metodo: 'DELETE',
    ruta: '/bibliotecas/:id/salas/:idSala',
    formarRuta: ({ id, idSala }) => `/bibliotecas/${id}/salas/${idSala}`,
    sinAsignacion: 404,
    conAsignacion: 204,
  },
  {
    metodo: 'POST',
    ruta: '/bibliotecas/:id/salas/:idSala/puestos',
    formarRuta: ({ id, idSala }) => `/bibliotecas/${id}/salas/${idSala}/puestos`,
    cuerpos: {
      valido: { fila: 'B', primero: 1, ultimo: 2 },
      noValido: { fila: 'Ñ', primero: 1, ultimo: 2 },
    },
    sinAsignacion: 404,
    conAsignacion: 201,
  },
  {
    metodo: 'PATCH',
    ruta: '/bibliotecas/:id/salas/:idSala/puestos/:idPuesto',
    formarRuta: ({ id, idSala, idPuesto }) =>
      `/bibliotecas/${id}/salas/${idSala}/puestos/${idPuesto}`,
    // El puesto está habilitado: deshabilitarlo sí cambia algo.
    cuerpos: { valido: { habilitado: false }, noValido: { habilitado: 'no' } },
    sinAsignacion: 404,
    conAsignacion: 204,
  },
  {
    metodo: 'DELETE',
    ruta: '/bibliotecas/:id/salas/:idSala/puestos/:idPuesto',
    formarRuta: ({ id, idSala, idPuesto }) =>
      `/bibliotecas/${id}/salas/${idSala}/puestos/${idPuesto}`,
    sinAsignacion: 404,
    conAsignacion: 204,
  },
];

const CONSULTAS = OPERACIONES.filter(({ metodo }) => metodo === 'GET');
/** Todas las que cambian datos. */
const CAMBIOS = OPERACIONES.filter(({ metodo }) => metodo !== 'GET');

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

type OpcionesPeticion = {
  cookie?: string | undefined;
  /** Cabecera `Origin`; `null` para no enviarla. Por defecto, la de la web si la operación cambia datos. */
  origen?: string | null;
  metodo?: Operacion['metodo'] | 'HEAD';
  /** Por defecto, el cuerpo válido de la operación. */
  cuerpo?: object | undefined;
};

/** `async` a propósito: `inject` no envía nada hasta que alguien espera su resultado. */
async function pedir(
  app: FastifyInstance,
  operacion: Operacion,
  sur: Sur,
  opciones: OpcionesPeticion = {},
) {
  const { cookie, metodo = operacion.metodo, cuerpo = operacion.cuerpos?.valido } = opciones;
  const { origen = operacion.metodo === 'GET' ? null : ORIGEN_WEB } = opciones;
  return app.inject({
    method: metodo,
    url: `${RUTA_ADMINISTRACION}${operacion.formarRuta(sur)}`,
    headers: {
      ...(cookie === undefined ? {} : { cookie }),
      ...(origen === null ? {} : { origin: origen }),
    },
    ...(cuerpo === undefined ? {} : { payload: cuerpo }),
  });
}

/** Crea "Sur" con horario, una sala y dos puestos. */
async function crearSur(): Promise<Sur> {
  const { id } = await recursos.crearBiblioteca(conexion, 'Sur');
  await abrirDia(conexion, id, 1, '10:00', '20:00');
  const { id: idSala, puestos } = await crearSala(conexion, id, 'Sala única', [
    { fila: 'A', numero: 1 },
    { fila: 'A', numero: 2, habilitado: false },
  ]);
  const idPuesto = puestos.find(({ habilitado }) => habilitado)?.id;
  if (idPuesto === undefined) throw new Error('no se ha creado el puesto habilitado');
  return { id, idSala, idPuesto };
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
        const respuesta = await pedir(app, operacion, sur, { cookie, metodo: method });

        expect(respuesta.statusCode, method).toBe(esperado);
        // Una respuesta a `HEAD` no tiene cuerpo.
        if (method !== 'HEAD' && esperado >= 400) {
          expect(respuesta.json()).toMatchObject({ error: { codigo: CODIGOS_ERROR[esperado] } });
        }
      }

      if (actor !== 'administrador con la biblioteca' || operacion.metodo === 'GET') {
        expect(await leerCatalogo(sur.id)).toEqual(antes);
      } else {
        // Con permiso, la misma petición sí cambia algo: las demás no se quedan sin efecto por otro motivo.
        expect(await leerCatalogo(sur.id)).not.toEqual(antes);
      }
    });
  }

  for (const operacion of CAMBIOS) {
    const noValido = operacion.cuerpos?.noValido;
    if (noValido === undefined) continue;
    test(`CA-RNF-F02-01.1 (recurso → datos): ${operacion.metodo} ${operacion.ruta} con datos no válidos`, async () => {
      const { app } = crearAppDePrueba();
      const sur = await crearSur();
      const propietario = await crearActor(app, 'administrador con la biblioteca', sur.id);
      const ajeno = await crearActor(app, 'administrador sin la biblioteca', sur.id);
      const antes = await leerCatalogo(sur.id);

      const deAjeno = await pedir(app, operacion, sur, { cookie: ajeno, cuerpo: noValido });
      const dePropietario = await pedir(app, operacion, sur, {
        cookie: propietario,
        cuerpo: noValido,
      });

      expect(deAjeno.statusCode).toBe(404);
      expect(deAjeno.json()).toMatchObject({ error: { codigo: 'NO_ENCONTRADO' } });
      // Control: los datos no son válidos, y a quien tiene la biblioteca se le dice.
      expect(dePropietario.statusCode).toBe(400);
      expect(dePropietario.json()).toMatchObject({ error: { codigo: 'DATOS_NO_VALIDOS' } });
      expect(await leerCatalogo(sur.id)).toEqual(antes);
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

const OTRO_SITIO = 'https://otro-sitio.ejemplo';

describe('RNF-F02-02 · origen de los cambios (D-F02-04)', () => {
  for (const operacion of CAMBIOS) {
    test(`CA-RNF-F02-02.1: ${operacion.metodo} ${operacion.ruta} desde otro sitio, sin origen o con "null" se rechaza y nada cambia`, async () => {
      const { app } = crearAppDePrueba();
      const sur = await crearSur();
      const cookie = await crearActor(app, 'administrador con la biblioteca', sur.id);
      const antes = await leerCatalogo(sur.id);
      expect(antes.salas).toHaveLength(1);

      for (const origen of [OTRO_SITIO, null, 'null', `${ORIGEN_WEB}.otro-sitio.ejemplo`]) {
        const respuesta = await pedir(app, operacion, sur, { cookie, origen });

        expect(respuesta.statusCode, String(origen)).toBe(403);
        expect(respuesta.json()).toMatchObject({
          error: { codigo: 'PETICION_NO_VALIDA', mensaje: 'Petición no válida' },
        });
        expect(await leerCatalogo(sur.id), String(origen)).toEqual(antes);
      }

      // Control: solo faltaba el origen de la web.
      const correcta = await pedir(app, operacion, sur, { cookie, origen: ORIGEN_WEB });
      expect(correcta.statusCode).toBe(operacion.conAsignacion);
      expect(await leerCatalogo(sur.id)).not.toEqual(antes);
    });

    test(`D-F02-04: ${operacion.metodo} ${operacion.ruta} comprueba el origen antes que la sesión`, async () => {
      const { app } = crearAppDePrueba();
      const sur = await crearSur();

      const respuesta = await pedir(app, operacion, sur, { origen: OTRO_SITIO });

      expect(respuesta.statusCode).toBe(403);
      expect(respuesta.json()).toMatchObject({ error: { codigo: 'PETICION_NO_VALIDA' } });
    });
  }

  for (const operacion of CONSULTAS) {
    test(`D-F02-04: ${operacion.metodo} ${operacion.ruta} no exige origen`, async () => {
      const { app } = crearAppDePrueba();
      const sur = await crearSur();
      const cookie = await crearActor(app, 'administrador con la biblioteca', sur.id);

      for (const metodo of listarMetodos(operacion)) {
        for (const origen of [null, 'null', OTRO_SITIO]) {
          const respuesta = await pedir(app, operacion, sur, { cookie, origen, metodo });
          expect(respuesta.statusCode, `${metodo} ${String(origen)}`).toBe(200);
        }
      }
    });
  }

  test('D-F02-19: un cuerpo que no se puede leer se rechaza después del origen y antes de la sesión, igual para cualquier biblioteca', async () => {
    const { app } = crearAppDePrueba();
    const sur = await crearSur();
    const central = await recursos.crearBiblioteca(conexion, 'Central');
    const javier = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    await asignarBiblioteca(conexion, javier.id, central.id);
    const otro = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    await asignarBiblioteca(conexion, otro.id, sur.id);
    const enviarRoto = (bibliotecaId: string, origin: string, cookie?: string) =>
      app.inject({
        method: 'POST',
        url: `${RUTA_ADMINISTRACION}/bibliotecas/${bibliotecaId}/salas`,
        headers: {
          origin,
          'content-type': 'application/json',
          ...(cookie === undefined ? {} : { cookie }),
        },
        payload: '{"nombre": ',
      });

    const deOtroSitio = await enviarRoto(central.id, OTRO_SITIO, javier.cookie);
    expect(deOtroSitio.statusCode).toBe(403);

    for (const [id, cookie] of [
      [central.id, javier.cookie],
      [sur.id, javier.cookie],
      [randomUUID(), javier.cookie],
      [central.id, undefined],
    ] as const) {
      const respuesta = await enviarRoto(id, ORIGEN_WEB, cookie);
      expect(respuesta.statusCode).toBe(400);
      expect(respuesta.json()).toEqual({
        error: {
          codigo: 'PETICION_NO_VALIDA',
          mensaje: 'Petición no válida',
          idPeticion: respuesta.headers['x-request-id'],
        },
      });
    }
  });

  test('D-F02-19: un tipo no admitido responde 415 y un cuerpo demasiado grande 413, antes de la sesión y sin cambiar nada', async () => {
    const { app } = crearAppDePrueba();
    const sur = await crearSur();
    const antes = await leerCatalogo(sur.id);
    await app.ready();
    const { bodyLimit } = app.initialConfig;
    if (bodyLimit === undefined) throw new Error('no se conoce el límite del cuerpo');

    for (const { tipo, cuerpo, esperado } of [
      { tipo: 'application/x-www-form-urlencoded', cuerpo: 'nombre=Sala+nueva', esperado: 415 },
      // El nombre ya ocupa el límite: con el resto del JSON, lo supera.
      {
        tipo: 'application/json',
        cuerpo: JSON.stringify({ nombre: 'a'.repeat(bodyLimit) }),
        esperado: 413,
      },
    ]) {
      const respuesta = await app.inject({
        method: 'POST',
        url: `${RUTA_ADMINISTRACION}/bibliotecas/${sur.id}/salas`,
        headers: { origin: ORIGEN_WEB, 'content-type': tipo },
        payload: cuerpo,
      });

      expect(respuesta.statusCode, tipo).toBe(esperado);
      expect(respuesta.json(), tipo).toEqual({
        error: {
          codigo: 'PETICION_NO_VALIDA',
          mensaje: 'Petición no válida',
          idPeticion: respuesta.headers['x-request-id'],
        },
      });
      expect(await leerCatalogo(sur.id), tipo).toEqual(antes);
    }
  });
});

const TITULO_BLOQUEO = 'RNF-F02-03 · ninguna operación se salta el bloqueo (D-F02-03)';

// Todos los tests del grupo retienen una biblioteca.
describe(TITULO_BLOQUEO, { timeout: LIMITE_CON_BLOQUEO_MS }, () => {
  for (const operacion of CAMBIOS) {
    test(`D-F02-03: ${operacion.metodo} ${operacion.ruta} espera mientras otra transacción retiene la biblioteca`, async () => {
      const { app } = crearAppDePrueba();
      const sur = await crearSur();
      const cookie = await crearActor(app, 'administrador con la biblioteca', sur.id);
      const antes = await leerCatalogo(sur.id);

      const { enviada } = await conBibliotecaRetenida(conexion, sur.id, async (retenida) => {
        const peticion = pedir(app, operacion, sur, { cookie });
        expect(await retenida.observar(peticion)).toBe('espera');
        expect(await leerCatalogo(sur.id)).toEqual(antes);
        // En un objeto: devolver la promesa sola haría esperar a la petición antes de soltar la biblioteca.
        return { enviada: peticion };
      });

      expect((await enviada).statusCode).toBe(operacion.conAsignacion);
      expect(await leerCatalogo(sur.id)).not.toEqual(antes);
    });
  }
});
