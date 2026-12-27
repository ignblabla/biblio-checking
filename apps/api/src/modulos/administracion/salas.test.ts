import { asc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { puesto, sala } from '../../bd/esquema.ts';
import {
  asignarBiblioteca,
  crearRecursosDePrueba,
  registrarAdministrador,
} from '../../pruebas/auth-de-prueba.ts';
import { type BdTemporal, crearBdTemporal } from '../../pruebas/bd-temporal.ts';
import { crearSala } from '../../pruebas/catalogo-de-prueba.ts';
import { crearConfigDePrueba, ORIGEN_WEB } from '../../pruebas/config-de-prueba.ts';
import { RUTA_ADMINISTRACION } from './ruta.ts';

// Crear, renombrar y eliminar salas. En una BD temporal: los fallos de la BD se provocan cambiando sus restricciones.

/** Margen para crear y borrar la BD temporal. */
const LIMITE_MS = 30_000;

let temporal: BdTemporal;
const recursos = crearRecursosDePrueba();

beforeAll(async () => {
  temporal = await crearBdTemporal();
}, LIMITE_MS);

afterEach(() => recursos.limpiar(temporal.conexion));

afterAll(() => temporal.eliminar(), LIMITE_MS);

function crearApp() {
  return recursos.crearAppDePrueba(crearConfigDePrueba({ urlBd: temporal.urlBd }));
}

type Metodo = 'POST' | 'PATCH' | 'DELETE';

/**
 * Registra a un administrador con "Central" y "Norte". `enviar` hace una petición suya desde la web. El cuerpo va siempre
 * como JSON, también un texto o `null`: `inject` enviaría un texto sin `Content-Type`, y Fastify respondería 415 antes de
 * llegar a la validación. `undefined` es sin cuerpo.
 */
async function crearJavier(app: FastifyInstance) {
  const { conexion } = temporal;
  const { id, cookie } = await registrarAdministrador(app, conexion, recursos, recursos.nuevaIp());
  const central = await recursos.crearBiblioteca(conexion, 'Central');
  const norte = await recursos.crearBiblioteca(conexion, 'Norte');
  await asignarBiblioteca(conexion, id, central.id);
  await asignarBiblioteca(conexion, id, norte.id);
  const enviar = (metodo: Metodo, ruta: string, cuerpo?: unknown) =>
    app.inject({
      method: metodo,
      url: `${RUTA_ADMINISTRACION}/bibliotecas/${ruta}`,
      headers: {
        cookie,
        origin: ORIGEN_WEB,
        ...(cuerpo === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(cuerpo === undefined ? {} : { payload: JSON.stringify(cuerpo) }),
    });
  return { central, norte, enviar };
}

/** Salas de una biblioteca en la BD, por nombre. */
function leerSalas(bibliotecaId: string) {
  return temporal.conexion.bd
    .select({ id: sala.id, nombre: sala.nombre })
    .from(sala)
    .where(eq(sala.bibliotecaId, bibliotecaId))
    .orderBy(asc(sala.nombre));
}

function leerPuestos(salaId: string) {
  return temporal.conexion.bd
    .select()
    .from(puesto)
    .where(eq(puesto.salaId, salaId))
    .orderBy(asc(puesto.id));
}

const DOCE_PUESTOS = Array.from({ length: 12 }, (_, posicion) => ({
  fila: 'A',
  numero: posicion + 1,
  habilitado: posicion !== 4,
}));

async function llenarBiblioteca(bibliotecaId: string, cantidad: number): Promise<void> {
  await temporal.conexion.bd.insert(sala).values(
    Array.from({ length: cantidad }, (_, posicion) => ({
      bibliotecaId,
      nombre: `Sala ${posicion + 1}`,
    })),
  );
}

const SALA_REPETIDA = {
  error: {
    codigo: 'SALA_REPETIDA',
    mensaje: 'Ya existe una sala con ese nombre en esta biblioteca',
  },
};

const LIMITE_SALAS = {
  error: { codigo: 'LIMITE_SALAS', mensaje: 'Una biblioteca admite 50 salas como máximo' },
};

describe('RF-F02-02 · crear salas', () => {
  test('CA-F02-02.1: crea la sala sin puestos y devuelve su id', async () => {
    const { app } = crearApp();
    const { central, norte, enviar } = await crearJavier(app);

    const respuesta = await enviar('POST', `${central.id}/salas`, { nombre: 'Sala Azul' });

    expect(respuesta.statusCode).toBe(201);
    const [creada, ...otras] = await leerSalas(central.id);
    expect(otras).toEqual([]);
    expect(creada?.nombre).toBe('Sala Azul');
    expect(respuesta.json()).toEqual({ id: creada?.id });
    expect(await leerPuestos(creada?.id ?? '')).toEqual([]);
    expect(await leerSalas(norte.id)).toEqual([]);
  });

  test('CA-F02-02.2: " sala azul " choca con "Sala Azul" en "Central", y en "Norte" se crea sin los espacios', async () => {
    const { app } = crearApp();
    const { central, norte, enviar } = await crearJavier(app);
    const azul = await crearSala(temporal.conexion, central.id, 'Sala Azul');

    const enCentral = await enviar('POST', `${central.id}/salas`, { nombre: ' sala azul ' });
    const enNorte = await enviar('POST', `${norte.id}/salas`, { nombre: ' sala azul ' });

    expect(enCentral.statusCode).toBe(409);
    expect(enCentral.json()).toMatchObject(SALA_REPETIDA);
    expect(await leerSalas(central.id)).toEqual([{ id: azul.id, nombre: 'Sala Azul' }]);
    expect(enNorte.statusCode).toBe(201);
    expect(await leerSalas(norte.id)).toMatchObject([{ nombre: 'sala azul' }]);
  });

  test('CA-F02-02.6: con 49 salas se crea una más, y la siguiente se rechaza', async () => {
    const { app } = crearApp();
    const { central, norte, enviar } = await crearJavier(app);
    await llenarBiblioteca(central.id, 49);
    // Las salas de otra biblioteca no cuentan.
    await llenarBiblioteca(norte.id, 5);

    const cincuenta = await enviar('POST', `${central.id}/salas`, { nombre: 'Sala Azul' });
    const cincuentaYUna = await enviar('POST', `${central.id}/salas`, { nombre: 'Sala Verde' });

    expect(cincuenta.statusCode).toBe(201);
    expect(cincuentaYUna.statusCode).toBe(409);
    expect(cincuentaYUna.json()).toMatchObject(LIMITE_SALAS);
    expect(await leerSalas(central.id)).toHaveLength(50);
  });

  test('D-F02-19: con 50 salas y un nombre repetido, se indica el máximo y no el nombre', async () => {
    const { app } = crearApp();
    const { central, enviar } = await crearJavier(app);
    await llenarBiblioteca(central.id, 50);

    const respuesta = await enviar('POST', `${central.id}/salas`, { nombre: 'Sala 1' });

    expect(respuesta.statusCode).toBe(409);
    expect(respuesta.json()).toMatchObject(LIMITE_SALAS);
  });
});

describe('RF-F02-02 · nombre no válido, al crear y al renombrar', () => {
  /** "Central" con la sala "Sala Azul", y la petición que la renombra o que crea otra. */
  async function preparar(accion: 'crear' | 'renombrar') {
    const { app } = crearApp();
    const { central, enviar } = await crearJavier(app);
    const azul = await crearSala(temporal.conexion, central.id, 'Sala Azul');
    const guardar = (cuerpo?: unknown) =>
      accion === 'crear'
        ? enviar('POST', `${central.id}/salas`, cuerpo)
        : enviar('PATCH', `${central.id}/salas/${azul.id}`, cuerpo);
    return { central, azul, guardar };
  }

  describe.each(['crear', 'renombrar'] as const)('%s', (accion) => {
    test.each([
      ['vacío', { nombre: '' }, 'Escribe el nombre de la sala'],
      ['con solo espacios', { nombre: '   ' }, 'Escribe el nombre de la sala'],
      ['de 61 caracteres', { nombre: 'a'.repeat(61) }, 'Debe tener como máximo 60 caracteres'],
      ['con el carácter nulo', { nombre: 'Sala\u0000' }, 'Contiene un carácter no admitido'],
      ['ausente', {}, 'Escribe el nombre de la sala'],
    ])(`CA-F02-02.3 (${accion}): rechaza un nombre %s`, async (_caso, cuerpo, mensaje) => {
      const { central, azul, guardar } = await preparar(accion);

      const respuesta = await guardar(cuerpo);

      expect(respuesta.statusCode).toBe(400);
      expect(respuesta.json()).toEqual({
        error: {
          codigo: 'DATOS_NO_VALIDOS',
          mensaje: 'Revisa los datos marcados',
          idPeticion: respuesta.headers['x-request-id'],
          campos: [{ campo: 'nombre', mensaje }],
        },
      });
      expect(await leerSalas(central.id)).toEqual([{ id: azul.id, nombre: 'Sala Azul' }]);
    });

    test(`CA-F02-02.3 (${accion}): acepta un nombre de 60 caracteres`, async () => {
      const { central, guardar } = await preparar(accion);
      const nombre = 'a'.repeat(60);

      expect((await guardar({ nombre })).statusCode).toBe(accion === 'crear' ? 201 : 204);

      expect((await leerSalas(central.id)).map((guardada) => guardada.nombre)).toContain(nombre);
    });

    test.each([
      ['ausente', undefined],
      ['que es una lista', [{ nombre: 'Sala Verde' }]],
      ['que es un texto', 'Sala Verde'],
      ['null', null],
    ])(`D-F02-19 (${accion}): un cuerpo %s responde PETICION_NO_VALIDA`, async (_caso, cuerpo) => {
      const { central, azul, guardar } = await preparar(accion);

      const respuesta = await guardar(cuerpo);

      expect(respuesta.statusCode).toBe(400);
      expect(respuesta.json()).toMatchObject({ error: { codigo: 'PETICION_NO_VALIDA' } });
      expect(await leerSalas(central.id)).toEqual([{ id: azul.id, nombre: 'Sala Azul' }]);
    });
  });
});

describe('RF-F02-02 · renombrar salas', () => {
  test('CA-F02-02.4: cambia el nombre y conserva los 12 puestos; con el de otra sala se rechaza', async () => {
    const { app } = crearApp();
    const { central, enviar } = await crearJavier(app);
    const azul = await crearSala(temporal.conexion, central.id, 'Sala Azul', DOCE_PUESTOS);
    const verde = await crearSala(temporal.conexion, central.id, 'Sala Verde');
    const ruta = `${central.id}/salas/${azul.id}`;
    const puestos = await leerPuestos(azul.id);
    expect(puestos).toHaveLength(12);

    const aceptada = await enviar('PATCH', ruta, { nombre: 'Sala Norte' });
    const rechazada = await enviar('PATCH', ruta, { nombre: 'sala verde' });

    expect(aceptada.statusCode).toBe(204);
    expect(aceptada.body).toBe('');
    expect(rechazada.statusCode).toBe(409);
    expect(rechazada.json()).toMatchObject(SALA_REPETIDA);
    expect(await leerSalas(central.id)).toEqual([
      { id: azul.id, nombre: 'Sala Norte' },
      { id: verde.id, nombre: 'Sala Verde' },
    ]);
    expect(await leerPuestos(azul.id)).toEqual(puestos);
  });

  test('CA-F02-02.5: acepta un cambio que solo afecta a las mayúsculas', async () => {
    const { app } = crearApp();
    const { central, enviar } = await crearJavier(app);
    const azul = await crearSala(temporal.conexion, central.id, 'sala azul');

    const respuesta = await enviar('PATCH', `${central.id}/salas/${azul.id}`, {
      nombre: 'Sala Azul',
    });

    expect(respuesta.statusCode).toBe(204);
    expect(await leerSalas(central.id)).toEqual([{ id: azul.id, nombre: 'Sala Azul' }]);
  });
});

describe('RF-F02-05 · eliminar salas', () => {
  test('CA-F02-05.2 (API): elimina la sala y sus 12 puestos, y nada de las demás', async () => {
    const { app } = crearApp();
    const { central, enviar } = await crearJavier(app);
    const azul = await crearSala(temporal.conexion, central.id, 'Sala Azul', DOCE_PUESTOS);
    const verde = await crearSala(temporal.conexion, central.id, 'Sala Verde', DOCE_PUESTOS);

    const respuesta = await enviar('DELETE', `${central.id}/salas/${azul.id}`);

    expect(respuesta.statusCode).toBe(204);
    expect(await leerSalas(central.id)).toEqual([{ id: verde.id, nombre: 'Sala Verde' }]);
    expect(await leerPuestos(azul.id)).toEqual([]);
    expect(await leerPuestos(verde.id)).toHaveLength(12);
  });

  test('CA-F02-05.4 (API): renombrar o eliminar una sala ya eliminada responde NO_ENCONTRADO', async () => {
    const { app } = crearApp();
    const { central, enviar } = await crearJavier(app);
    const azul = await crearSala(temporal.conexion, central.id, 'Sala Azul');
    const ruta = `${central.id}/salas/${azul.id}`;
    expect((await enviar('DELETE', ruta)).statusCode).toBe(204);

    for (const respuesta of [
      await enviar('PATCH', ruta, { nombre: 'Sala Norte' }),
      // Recurso → datos: tampoco se dice que el nombre no es válido.
      await enviar('PATCH', ruta, { nombre: '' }),
      await enviar('DELETE', ruta),
    ]) {
      expect(respuesta.statusCode).toBe(404);
      expect(respuesta.json()).toMatchObject({ error: { codigo: 'NO_ENCONTRADO' } });
    }
    expect(await leerSalas(central.id)).toEqual([]);
  });
});

describe('RNF-F02-01 · cada sala se busca con su biblioteca (D-F02-05)', () => {
  test('CA-RNF-F02-01.2: por la dirección de "Central" no se cambia una sala de "Sur" ni de "Norte"', async () => {
    const { app } = crearApp();
    const { conexion } = temporal;
    const { central, norte, enviar } = await crearJavier(app);
    // "Sur" es de otro administrador, no de nadie. "Norte" también es de Javier: ahí la asignación no protege.
    const sur = await recursos.crearBiblioteca(conexion, 'Sur');
    const otro = await registrarAdministrador(app, conexion, recursos, recursos.nuevaIp());
    await asignarBiblioteca(conexion, otro.id, sur.id);
    const salaSur = await crearSala(conexion, sur.id, 'Sala única');
    const altillo = await crearSala(conexion, norte.id, 'Altillo');

    for (const idSala of [salaSur.id, altillo.id, 'abc']) {
      const ruta = `${central.id}/salas/${idSala}`;
      expect((await enviar('PATCH', ruta, { nombre: 'Otra' })).statusCode, idSala).toBe(404);
      expect((await enviar('DELETE', ruta)).statusCode, idSala).toBe(404);
    }

    expect(await leerSalas(sur.id)).toEqual([{ id: salaSur.id, nombre: 'Sala única' }]);
    expect(await leerSalas(norte.id)).toEqual([{ id: altillo.id, nombre: 'Altillo' }]);
    // Control: por su propia dirección, la de "Norte" sí se puede cambiar.
    const propia = await enviar('PATCH', `${norte.id}/salas/${altillo.id}`, { nombre: 'Otra' });
    expect(propia.statusCode).toBe(204);
  });
});

describe('RNF-F01-05 · un error inesperado de la BD', () => {
  const NOMBRE = 'Sala-Reconocible-Zx93';

  test.each([
    [
      'otra restricción',
      '23514',
      `alter table sala add constraint fallo_de_prueba check (nombre <> '${NOMBRE}') not valid`,
      'alter table sala drop constraint fallo_de_prueba',
    ],
    [
      'otro índice único',
      '23505',
      'create unique index fallo_de_prueba on sala (nombre)',
      'drop index fallo_de_prueba',
    ],
  ])(
    'RNF-F01-05: %s (%s) responde 500, sin el nombre de la sala en el log ni en la respuesta',
    async (_caso, codigo, romper, reparar) => {
      const { app, lineas, registros } = crearApp();
      const { conexion } = temporal;
      const { central, norte, enviar } = await crearJavier(app);
      // En otra biblioteca: el índice del nombre de sala lo admite, y el de prueba no.
      await crearSala(conexion, norte.id, NOMBRE);

      await conexion.pool.query(romper);
      let respuesta;
      let original: unknown;
      try {
        respuesta = await enviar('POST', `${central.id}/salas`, { nombre: NOMBRE });
        // Control: el mismo fallo, sin pasar por la API, lleva el nombre dentro.
        original = await crearSala(conexion, central.id, NOMBRE).catch((error: unknown) => error);
      } finally {
        await conexion.pool.query(reparar);
      }

      expect(original).toMatchObject({ cause: { code: codigo } });
      expect(original instanceof Error ? original.message : '').toContain(NOMBRE);

      const idPeticion = respuesta.headers['x-request-id'];
      expect(respuesta.statusCode).toBe(500);
      expect(respuesta.json()).toEqual({
        error: { codigo: 'ERROR_INTERNO', mensaje: 'Error interno del servidor', idPeticion },
      });
      // El último registro de la petición se escribe después de que `inject` devuelva la respuesta.
      const dePeticion = () => registros().filter((r) => r.idPeticion === idPeticion);
      await vi.waitFor(() =>
        expect(dePeticion().some((r) => r.msg === 'peticion atendida')).toBe(true),
      );
      expect(lineas.join('')).not.toContain(NOMBRE);
      // Para diagnosticar, el log sí lleva el código de PostgreSQL.
      expect(dePeticion().filter((r) => r.level === 50)).toMatchObject([
        { err: { causa: { codigo } } },
      ]);
      expect(await leerSalas(central.id)).toEqual([]);
    },
  );
});
