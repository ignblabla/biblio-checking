import { asc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { crearConexionBd, type ConexionBd } from '../../bd/conexion.ts';
import { puesto } from '../../bd/esquema.ts';
import {
  asignarBiblioteca,
  crearRecursosDePrueba,
  registrarAdministrador,
} from '../../pruebas/auth-de-prueba.ts';
import {
  conBibliotecaRetenida,
  conPuestosSinConfirmar,
  LIMITE_CON_BLOQUEO_MS,
} from '../../pruebas/bloqueos.ts';
import { crearSala } from '../../pruebas/catalogo-de-prueba.ts';
import { ORIGEN_WEB, URL_BD_LOCAL } from '../../pruebas/config-de-prueba.ts';
import { RUTA_ADMINISTRACION } from './ruta.ts';

// Añadir, deshabilitar y eliminar puestos. Los permisos, el origen y el bloqueo de estas rutas se comprueban en
// `permisos.test.ts`, con la lista de operaciones.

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

type Metodo = 'GET' | 'POST' | 'PATCH' | 'DELETE';

/**
 * Registra a un administrador con las bibliotecas indicadas. `enviar` hace una petición suya desde la web. El cuerpo va
 * siempre como JSON, también un texto o `null`; `undefined` es sin cuerpo.
 */
async function crearAdministrador(app: FastifyInstance, ...ids: string[]) {
  const { id, cookie } = await registrarAdministrador(app, conexion, recursos, nuevaIp());
  for (const bibliotecaId of ids) await asignarBiblioteca(conexion, id, bibliotecaId);
  // `async` a propósito: `inject` no envía nada hasta que alguien espera su resultado.
  return async function enviar(metodo: Metodo, ruta: string, cuerpo?: unknown) {
    return app.inject({
      method: metodo,
      url: `${RUTA_ADMINISTRACION}/bibliotecas/${ruta}`,
      headers: {
        cookie,
        origin: ORIGEN_WEB,
        ...(cuerpo === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(cuerpo === undefined ? {} : { payload: JSON.stringify(cuerpo) }),
    });
  };
}

/** Puestos de la fila A con los números indicados, habilitados. */
function crearFilaA(...numeros: number[]) {
  return numeros.map((numero) => ({ fila: 'A', numero }));
}

const DOCE = Array.from({ length: 12 }, (_, posicion) => posicion + 1);

/** "Central", de Javier, con la "Sala Azul" y los puestos de la fila A indicados. */
async function prepararSalaAzul(...numeros: number[]) {
  const { app } = crearAppDePrueba();
  const central = await recursos.crearBiblioteca(conexion, 'Central');
  const enviar = await crearAdministrador(app, central.id);
  const azul = await crearSala(conexion, central.id, 'Sala Azul', crearFilaA(...numeros));
  const rutaSala = `${central.id}/salas/${azul.id}`;
  const rutaPuestos = `${rutaSala}/puestos`;
  /** Ruta de un puesto de la fila A creado aquí. */
  const formarRutaPuesto = (numero: number) => {
    const id = azul.puestos.find((creado) => creado.numero === numero)?.id;
    if (id === undefined) throw new Error(`no existe el puesto ${numero}`);
    return `${rutaPuestos}/${id}`;
  };
  return { app, central, azul, enviar, rutaSala, rutaPuestos, formarRutaPuesto };
}

/** Puestos de una sala en la BD, por fila y número. */
function leerPuestos(salaId: string) {
  return conexion.bd
    .select()
    .from(puesto)
    .where(eq(puesto.salaId, salaId))
    .orderBy(asc(puesto.fila), asc(puesto.numero));
}

async function leerNumeros(salaId: string): Promise<number[]> {
  return (await leerPuestos(salaId)).map(({ numero }) => numero);
}

function crearErrorRepetidos(codigos: string) {
  return {
    error: { codigo: 'PUESTO_REPETIDO', mensaje: `Ya existen estos puestos: ${codigos}` },
  };
}

describe('RF-F02-03 · añadir puestos por filas', () => {
  test('CA-F02-03.1: añade la fila A, del 1 al 12, con todos los puestos habilitados', async () => {
    const { azul, enviar, rutaPuestos } = await prepararSalaAzul();

    const respuesta = await enviar('POST', rutaPuestos, { fila: 'A', primero: 1, ultimo: 12 });

    expect(respuesta.statusCode).toBe(201);
    expect(respuesta.json()).toEqual({ creados: 12 });
    const puestos = await leerPuestos(azul.id);
    expect(puestos).toHaveLength(12);
    expect(puestos).toMatchObject(DOCE.map((numero) => ({ fila: 'A', numero, habilitado: true })));
  });

  test('CA-F02-03.2: la fila "a", del 13 al 15, amplía la fila A', async () => {
    const { azul, enviar, rutaPuestos } = await prepararSalaAzul(...DOCE);
    const antes = await leerPuestos(azul.id);

    const respuesta = await enviar('POST', rutaPuestos, { fila: 'a', primero: 13, ultimo: 15 });

    expect(respuesta.statusCode).toBe(201);
    expect(respuesta.json()).toEqual({ creados: 3 });
    const despues = await leerPuestos(azul.id);
    expect(despues.slice(0, 12)).toEqual(antes);
    expect(despues.slice(12)).toMatchObject(
      [13, 14, 15].map((numero) => ({ fila: 'A', numero, habilitado: true })),
    );
    expect(despues).toHaveLength(15);
  });

  test('CA-F02-03.3: si A-12 ya existe, del 12 al 14 se rechaza y no se crean ni A-13 ni A-14', async () => {
    const { azul, enviar, rutaPuestos } = await prepararSalaAzul(...DOCE);
    const antes = await leerPuestos(azul.id);

    const respuesta = await enviar('POST', rutaPuestos, { fila: 'A', primero: 12, ultimo: 14 });

    expect(respuesta.statusCode).toBe(409);
    expect(respuesta.json()).toMatchObject(crearErrorRepetidos('A-12'));
    expect(await leerPuestos(azul.id)).toEqual(antes);
    // Control: sin el repetido, los otros dos sí se pueden crear.
    const sinRepetido = await enviar('POST', rutaPuestos, { fila: 'A', primero: 13, ultimo: 14 });
    expect(sinRepetido.statusCode).toBe(201);
  });

  // Los que ya existen se crean en desorden, y se piden también otros que no existen.
  test.each([
    { existentes: [7], codigos: 'A-07' },
    { existentes: [9, 2, 11, 4, 6], codigos: 'A-02, A-04, A-06, A-09, A-11' },
    { existentes: [9, 2, 11, 4, 12, 6], codigos: 'A-02, A-04, A-06, A-09, A-11 y 1 más' },
  ])(
    'CA-F02-03.3 (mensaje): lista en orden los repetidos: $codigos',
    async ({ existentes, codigos }) => {
      const { azul, enviar, rutaPuestos } = await prepararSalaAzul(...existentes);
      const antes = await leerPuestos(azul.id);

      const respuesta = await enviar('POST', rutaPuestos, { fila: 'a', primero: 1, ultimo: 30 });

      expect(respuesta.statusCode).toBe(409);
      expect(respuesta.json()).toMatchObject(crearErrorRepetidos(codigos));
      expect(await leerPuestos(azul.id)).toEqual(antes);
    },
  );

  test.each([
    ['la fila Ñ', { fila: 'Ñ' }, 'fila', 'Escribe una sola letra de la A a la Z, sin la Ñ'],
    ['el número 0', { primero: 0 }, 'primero', 'Debe ser un número entero del 1 al 30'],
    ['el número 31', { ultimo: 31 }, 'ultimo', 'Debe ser un número entero del 1 al 30'],
    ['un número como texto', { ultimo: '12' }, 'ultimo', 'Debe ser un número entero del 1 al 30'],
    [
      'el primero mayor que el último',
      { primero: 5, ultimo: 4 },
      'ultimo',
      'Debe ser igual o mayor que el primero',
    ],
  ])('CA-F02-03.4: rechaza %s en su campo', async (_caso, cambio, campo, mensaje) => {
    const { azul, enviar, rutaPuestos } = await prepararSalaAzul();
    const cuerpo = { fila: 'A', primero: 1, ultimo: 12, ...cambio };

    const respuesta = await enviar('POST', rutaPuestos, cuerpo);

    expect(respuesta.statusCode).toBe(400);
    expect(respuesta.json()).toMatchObject({
      error: { codigo: 'DATOS_NO_VALIDOS', campos: [{ campo, mensaje }] },
    });
    expect(await leerPuestos(azul.id)).toEqual([]);
  });

  test('CA-F02-03.4: del 30 al 30 crea A-30', async () => {
    const { azul, enviar, rutaPuestos } = await prepararSalaAzul();

    const respuesta = await enviar('POST', rutaPuestos, { fila: 'A', primero: 30, ultimo: 30 });

    expect(respuesta.statusCode).toBe(201);
    expect(respuesta.json()).toEqual({ creados: 1 });
    expect(await leerPuestos(azul.id)).toMatchObject([{ fila: 'A', numero: 30 }]);
  });

  test('CA-F02-03.5: otra sala de la misma biblioteca puede tener su propio A-01', async () => {
    const { central, azul, enviar } = await prepararSalaAzul(1);
    const verde = await crearSala(conexion, central.id, 'Sala Verde');
    const antes = await leerPuestos(azul.id);

    const respuesta = await enviar('POST', `${central.id}/salas/${verde.id}/puestos`, {
      fila: 'A',
      primero: 1,
      ultimo: 2,
    });

    expect(respuesta.statusCode).toBe(201);
    expect(await leerNumeros(verde.id)).toEqual([1, 2]);
    expect(await leerPuestos(azul.id)).toEqual(antes);
  });

  test('CA-F02-03.6: A-05 eliminado se vuelve a añadir, habilitado y entre A-04 y A-06', async () => {
    const { enviar, rutaSala, rutaPuestos, formarRutaPuesto } = await prepararSalaAzul(...DOCE);
    expect((await enviar('DELETE', formarRutaPuesto(5))).statusCode).toBe(204);

    const respuesta = await enviar('POST', rutaPuestos, { fila: 'A', primero: 5, ultimo: 5 });

    expect(respuesta.statusCode).toBe(201);
    const { puestos } = (await enviar('GET', rutaSala)).json<{ puestos: object[] }>();
    expect(puestos).toHaveLength(12);
    expect(puestos.slice(3, 6)).toMatchObject(
      [4, 5, 6].map((numero) => ({ fila: 'A', numero, habilitado: true })),
    );
  });

  test('CA-F02-05.4 (API): añadir puestos a una sala ya eliminada responde NO_ENCONTRADO', async () => {
    const { azul, enviar, rutaSala, rutaPuestos } = await prepararSalaAzul();
    expect((await enviar('DELETE', rutaSala)).statusCode).toBe(204);

    const respuesta = await enviar('POST', rutaPuestos, { fila: 'A', primero: 1, ultimo: 12 });

    expect(respuesta.statusCode).toBe(404);
    expect(respuesta.json()).toMatchObject({ error: { codigo: 'NO_ENCONTRADO' } });
    expect(await leerPuestos(azul.id)).toEqual([]);
  });
});

describe('RF-F02-04 · deshabilitar y habilitar un puesto', () => {
  test('CA-F02-04.2, CA-F02-04.3 (API): deshabilitar A-05 baja el recuento en uno, y habilitarlo lo devuelve', async () => {
    const { central, azul, enviar, formarRutaPuesto } = await prepararSalaAzul(...DOCE);
    const antes = await leerPuestos(azul.id);
    const leerRecuento = async () => (await enviar('GET', central.id)).json();
    expect(await leerRecuento()).toMatchObject({ salas: [{ puestos: 12, habilitados: 12 }] });

    const deshabilitar = await enviar('PATCH', formarRutaPuesto(5), { habilitado: false });

    expect(deshabilitar.statusCode).toBe(204);
    expect(deshabilitar.body).toBe('');
    // Solo cambia ese puesto, que conserva su id y su código.
    expect(await leerPuestos(azul.id)).toEqual(
      antes.map((anterior) => ({ ...anterior, habilitado: anterior.numero !== 5 })),
    );
    expect(await leerRecuento()).toMatchObject({ salas: [{ puestos: 12, habilitados: 11 }] });

    const habilitar = await enviar('PATCH', formarRutaPuesto(5), { habilitado: true });

    expect(habilitar.statusCode).toBe(204);
    expect(await leerPuestos(azul.id)).toEqual(antes);
    expect(await leerRecuento()).toMatchObject({ salas: [{ puestos: 12, habilitados: 12 }] });
  });

  test('CA-F02-04.4: deshabilitar un puesto ya deshabilitado termina bien y no cambia nada', async () => {
    const { azul, enviar, formarRutaPuesto } = await prepararSalaAzul(4, 5);
    const cuerpo = { habilitado: false };
    expect((await enviar('PATCH', formarRutaPuesto(5), cuerpo)).statusCode).toBe(204);
    const antes = await leerPuestos(azul.id);
    expect(antes).toMatchObject([{ habilitado: true }, { habilitado: false }]);

    const repetida = await enviar('PATCH', formarRutaPuesto(5), cuerpo);

    expect(repetida.statusCode).toBe(204);
    expect(await leerPuestos(azul.id)).toEqual(antes);
  });

  test.each([
    ['ausente', {}],
    ['que no es un booleano', { habilitado: 'false' }],
  ])('RF-F02-04: rechaza un valor %s en su campo', async (_caso, cuerpo) => {
    const { azul, enviar, formarRutaPuesto } = await prepararSalaAzul(5);
    const antes = await leerPuestos(azul.id);

    const respuesta = await enviar('PATCH', formarRutaPuesto(5), cuerpo);

    expect(respuesta.statusCode).toBe(400);
    expect(respuesta.json()).toMatchObject({
      error: {
        codigo: 'DATOS_NO_VALIDOS',
        campos: [{ campo: 'habilitado', mensaje: 'Indica si el puesto está habilitado' }],
      },
    });
    expect(await leerPuestos(azul.id)).toEqual(antes);
  });
});

describe('RF-F02-05 · eliminar un puesto', () => {
  test('CA-F02-05.1 (API): elimina A-05 y los demás conservan su código', async () => {
    const { azul, enviar, formarRutaPuesto } = await prepararSalaAzul(...DOCE);
    const antes = await leerPuestos(azul.id);

    const respuesta = await enviar('DELETE', formarRutaPuesto(5));

    expect(respuesta.statusCode).toBe(204);
    const despues = await leerPuestos(azul.id);
    expect(despues).toHaveLength(11);
    expect(despues).toEqual(antes.filter(({ numero }) => numero !== 5));
  });

  test('CA-F02-05.4 (API): cambiar o eliminar un puesto ya eliminado responde NO_ENCONTRADO', async () => {
    const { azul, enviar, formarRutaPuesto } = await prepararSalaAzul(4, 5);
    expect((await enviar('DELETE', formarRutaPuesto(5))).statusCode).toBe(204);

    for (const respuesta of [
      await enviar('PATCH', formarRutaPuesto(5), { habilitado: false }),
      // Recurso → datos: tampoco se dice que el valor no es válido.
      await enviar('PATCH', formarRutaPuesto(5), {}),
      await enviar('DELETE', formarRutaPuesto(5)),
    ]) {
      expect(respuesta.statusCode).toBe(404);
      expect(respuesta.json()).toMatchObject({ error: { codigo: 'NO_ENCONTRADO' } });
    }
    expect(await leerNumeros(azul.id)).toEqual([4]);
  });
});

describe('RNF-F02-02 · un cuerpo que no es un objeto', () => {
  test.each([
    ['ausente', undefined],
    ['que es una lista', [{ fila: 'A', primero: 1, ultimo: 2, habilitado: false }]],
    ['que es un texto', 'A'],
    ['null', null],
  ])('D-F02-19: un cuerpo %s responde PETICION_NO_VALIDA', async (_caso, cuerpo) => {
    const { azul, enviar, rutaPuestos, formarRutaPuesto } = await prepararSalaAzul(5);
    const antes = await leerPuestos(azul.id);

    for (const respuesta of [
      await enviar('POST', rutaPuestos, cuerpo),
      await enviar('PATCH', formarRutaPuesto(5), cuerpo),
    ]) {
      expect(respuesta.statusCode).toBe(400);
      expect(respuesta.json()).toMatchObject({ error: { codigo: 'PETICION_NO_VALIDA' } });
    }
    expect(await leerPuestos(azul.id)).toEqual(antes);
  });
});

describe('RNF-F02-01 · cada puesto se busca con su sala y su biblioteca (D-F02-05)', () => {
  test('CA-RNF-F02-01.2: por la dirección de "Sala Azul" no se cambia un puesto de otra sala, de "Norte" ni de "Sur"', async () => {
    const { app } = crearAppDePrueba();
    const central = await recursos.crearBiblioteca(conexion, 'Central');
    const norte = await recursos.crearBiblioteca(conexion, 'Norte');
    const sur = await recursos.crearBiblioteca(conexion, 'Sur');
    const enviar = await crearAdministrador(app, central.id, norte.id);
    // "Sur" es de otro administrador, no de nadie.
    await crearAdministrador(app, sur.id);
    const azul = await crearSala(conexion, central.id, 'Sala Azul', crearFilaA(1));
    // En "Sala Verde" y en "Altillo", que también son de Javier, la asignación no protege.
    const verde = await crearSala(conexion, central.id, 'Sala Verde', crearFilaA(1));
    const altillo = await crearSala(conexion, norte.id, 'Altillo', crearFilaA(1));
    const unica = await crearSala(conexion, sur.id, 'Sala única', crearFilaA(1));
    const salas = [azul, verde, altillo, unica];
    const leerTodos = () => Promise.all(salas.map(({ id }) => leerPuestos(id)));
    const antes = await leerTodos();

    const idsAjenos = [verde, altillo, unica].flatMap(({ puestos }) => puestos.map(({ id }) => id));
    expect(idsAjenos).toHaveLength(3);
    const rutas = [
      ...[...idsAjenos, 'abc'].map((id) => `${central.id}/salas/${azul.id}/puestos/${id}`),
      // El puesto sí es de esa sala, pero la sala no es de "Central".
      `${central.id}/salas/${altillo.id}/puestos/${altillo.puestos[0]?.id}`,
      `${central.id}/salas/${unica.id}/puestos/${unica.puestos[0]?.id}`,
    ];
    for (const ruta of rutas) {
      const cambiar = await enviar('PATCH', ruta, { habilitado: false });
      expect(cambiar.statusCode, ruta).toBe(404);
      expect((await enviar('DELETE', ruta)).statusCode, ruta).toBe(404);
    }
    // Tampoco se añaden puestos a una sala de otra biblioteca.
    for (const { id } of [altillo, unica]) {
      const anadir = await enviar('POST', `${central.id}/salas/${id}/puestos`, {
        fila: 'B',
        primero: 1,
        ultimo: 2,
      });
      expect(anadir.statusCode).toBe(404);
    }

    expect(await leerTodos()).toEqual(antes);
    // Control: por su propia dirección, el de "Sala Verde" sí se puede cambiar.
    const propia = `${central.id}/salas/${verde.id}/puestos/${verde.puestos[0]?.id}`;
    expect((await enviar('PATCH', propia, { habilitado: false })).statusCode).toBe(204);
    expect(await leerPuestos(verde.id)).toMatchObject([{ habilitado: false }]);
  });
});

const TITULO_SIMULTANEAS = 'RNF-F02-03 · dos peticiones a la vez para los mismos puestos';
const CINCO = { fila: 'A', primero: 1, ultimo: 5 };
const CINCO_REPETIDOS = crearErrorRepetidos('A-01, A-02, A-03, A-04, A-05');

// Todos los tests del grupo retienen una petición.
describe(TITULO_SIMULTANEAS, { timeout: LIMITE_CON_BLOQUEO_MS }, () => {
  test('CA-RNF-F02-03.2 (bloqueo): dos administradores añaden a la vez la fila A, del 1 al 5, y solo se crea una vez', async () => {
    const { app, central, azul, enviar, rutaPuestos } = await prepararSalaAzul();
    const enviarOtro = await crearAdministrador(app, central.id);

    // La biblioteca se suelta con las **dos** peticiones detenidas: así coinciden siempre (D-F02-19).
    const { enviadas } = await conBibliotecaRetenida(conexion, central.id, async (retenida) => {
      const peticiones = [enviar, enviarOtro].map((pedir) => pedir('POST', rutaPuestos, CINCO));
      await retenida.esperarDetenidas(2);
      return { enviadas: peticiones };
    });
    const [creada, rechazada] = (await Promise.all(enviadas)).toSorted(
      (una, otra) => una.statusCode - otra.statusCode,
    );

    expect(creada?.statusCode).toBe(201);
    expect(creada?.json()).toEqual({ creados: 5 });
    expect(rechazada?.statusCode).toBe(409);
    expect(rechazada?.json()).toMatchObject(CINCO_REPETIDOS);
    expect(await leerNumeros(azul.id)).toEqual([1, 2, 3, 4, 5]);
  });

  test('CA-RNF-F02-03.2 (restricción única): sin contar con el bloqueo, la BD detiene la petición y no hay repetidos', async () => {
    const { azul, enviar, rutaPuestos } = await prepararSalaAzul();

    const { enviada } = await conPuestosSinConfirmar(conexion, azul.id, 5, async (abierta) => {
      const peticion = enviar('POST', rutaPuestos, CINCO);
      expect(await abierta.observar(peticion)).toBe('espera');
      // La otra transacción no ha confirmado: la petición no puede ver sus puestos.
      expect(await leerNumeros(azul.id)).toEqual([]);
      // En un objeto: devolver la promesa sola haría esperar a la petición antes de confirmar.
      return { enviada: peticion };
    });
    const respuesta = await enviada;

    expect(respuesta.statusCode).toBe(409);
    expect(respuesta.json()).toMatchObject(CINCO_REPETIDOS);
    expect(await leerNumeros(azul.id)).toEqual([1, 2, 3, 4, 5]);
  });
});
