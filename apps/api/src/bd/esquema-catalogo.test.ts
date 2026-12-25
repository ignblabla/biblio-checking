import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { type BdTemporal, crearBdTemporal } from '../pruebas/bd-temporal.ts';
import { DATOS_BIBLIOTECA } from '../pruebas/config-de-prueba.ts';
import {
  esperarViolacion,
  VIOLACION_CHECK,
  VIOLACION_CLAVE_AJENA,
  VIOLACION_NULO,
  VIOLACION_UNICIDAD,
} from '../pruebas/restricciones.ts';
import { biblioteca, horarioDia, puesto, restablecimientoDemo, sala } from './esquema.ts';

// Restricciones de las tablas del catálogo (plan de F02, §4). Se inserta sin pasar por los esquemas de `compartido`: la
// BD debe rechazar cada caso aunque el código se equivoque.

/** Margen para crear la BD temporal. */
const LIMITE_MS = 30_000;

let temporal: BdTemporal;
/** Biblioteca y sala que existen al empezar cada test. */
let bibliotecaId: string;
let salaId: string;

beforeAll(async () => {
  temporal = await crearBdTemporal();
}, LIMITE_MS);

beforeEach(async () => {
  await temporal.vaciar();
  bibliotecaId = await crearBiblioteca('Central');
  salaId = await crearSala('Sala Ámbar');
});

afterAll(async () => {
  await temporal.eliminar();
}, LIMITE_MS);

async function crearBiblioteca(nombre: string): Promise<string> {
  const [creada] = await temporal.conexion.bd
    .insert(biblioteca)
    .values({ ...DATOS_BIBLIOTECA, nombre })
    .returning();
  if (creada === undefined) throw new Error('no se ha creado la biblioteca');
  return creada.id;
}

async function crearSala(nombre: string, idBiblioteca = bibliotecaId): Promise<string> {
  const [creada] = await temporal.conexion.bd
    .insert(sala)
    .values({ bibliotecaId: idBiblioteca, nombre })
    .returning();
  if (creada === undefined) throw new Error('no se ha creado la sala');
  return creada.id;
}

async function crearPuesto(fila: string, numero: number, idSala = salaId) {
  const [creado] = await temporal.conexion.bd
    .insert(puesto)
    .values({ salaId: idSala, fila, numero })
    .returning();
  return creado;
}

async function abrirDia(dia: number, horaApertura: string, horaCierre: string) {
  const [creado] = await temporal.conexion.bd
    .insert(horarioDia)
    .values({ bibliotecaId, dia, horaApertura, horaCierre })
    .returning();
  return creado;
}

describe('RF-F02-01 · biblioteca', () => {
  test('D-F02-07 · §4 · biblioteca: no tiene el catálogo inicial por defecto', async () => {
    const [creada] = await temporal.conexion.bd.select().from(biblioteca);
    expect(creada).toMatchObject({ ...DATOS_BIBLIOTECA, tieneCatalogoInicial: false });
  });

  test.each([
    ['vacía', ''],
    ['con solo espacios', '   '],
  ])('RF-F02-01 · §4 · biblioteca: rechaza una dirección %s', async (_caso, direccion) => {
    await esperarViolacion(
      temporal.conexion.bd
        .insert(biblioteca)
        .values({ ...DATOS_BIBLIOTECA, nombre: 'Norte', direccion })
        .execute(),
      VIOLACION_CHECK,
      'biblioteca_direccion_no_vacia',
    );
  });

  test.each([
    ['dirección', 'direccion', sql`null, 'Europe/Madrid'`],
    ['zona horaria', 'zona_horaria', sql`'Calle de Prueba, 1', null`],
  ])('RF-F02-01 · §4 · biblioteca: rechaza una sin %s', async (_caso, columna, valores) => {
    const error: unknown = await temporal.conexion.bd
      .execute(
        sql`insert into biblioteca (nombre, direccion, zona_horaria) values ('Norte', ${valores})`,
      )
      .then(
        () => undefined,
        (motivo: unknown) => motivo,
      );
    // Un NOT NULL no tiene nombre de restricción en el error, sino la columna.
    expect(error).toMatchObject({ cause: { code: VIOLACION_NULO, column: columna } });
  });
});

describe('RNF-F02-03 · sala', () => {
  test.each([
    ['1 carácter', 'a'],
    ['60 caracteres', 'a'.repeat(60)],
    ['60 emojis, que son 60 caracteres', '😀'.repeat(60)],
  ])('CA-F02-02.3 · §4 · sala: acepta un nombre de %s', async (_caso, nombre) => {
    await crearSala(nombre);
    const guardadas = await temporal.conexion.bd.select().from(sala).where(eq(sala.nombre, nombre));
    expect(guardadas).toHaveLength(1);
  });

  test.each([
    ['vacío', '', 'sala_nombre_longitud'],
    ['de 61 caracteres', 'a'.repeat(61), 'sala_nombre_longitud'],
    ['con un espacio delante', ' Sala Azul', 'sala_nombre_sin_espacios'],
    ['con un espacio detrás', 'Sala Azul ', 'sala_nombre_sin_espacios'],
  ])('CA-F02-02.3 · §4 · sala: rechaza un nombre %s', async (_caso, nombre, restriccion) => {
    await esperarViolacion(crearSala(nombre), VIOLACION_CHECK, restriccion);
  });

  test.each([
    ['igual', 'Sala Ámbar'],
    ['que solo cambia las mayúsculas', 'SALA ÁMBAR'],
  ])(
    'CA-F02-02.2 · §4 · sala: rechaza un nombre repetido en la biblioteca, %s',
    async (_caso, nombre) => {
      await esperarViolacion(crearSala(nombre), VIOLACION_UNICIDAD, 'sala_biblioteca_nombre_unico');
    },
  );

  test('CA-F02-02.2 · §4 · sala: acepta el mismo nombre en otra biblioteca, y uno que cambia una tilde', async () => {
    await crearSala('Sala Ámbar', await crearBiblioteca('Norte'));
    await crearSala('Sala Ambar');
    expect(await temporal.conexion.bd.$count(sala)).toBe(3);
  });

  test('D-F02-09: el índice fija las reglas del idioma, sin depender de cómo se creó la BD', async () => {
    const { rows } = await temporal.conexion.bd.execute<{ definicion: string }>(
      sql`select pg_get_indexdef('sala_biblioteca_nombre_unico'::regclass) as definicion`,
    );
    expect(rows[0]?.definicion).toContain('COLLATE "es-x-icu"');
  });
});

describe('RNF-F02-03 · puesto', () => {
  test.each([
    ['A', 1],
    ['Z', 30],
  ])('CA-F02-03.4 · §4 · puesto: acepta %s-%i, habilitado', async (fila, numero) => {
    expect(await crearPuesto(fila, numero)).toMatchObject({ fila, numero, habilitado: true });
  });

  test.each(['', 'a', 'Ñ', 'Á', '1', 'AA', 'A\n'])(
    'CA-F02-03.4 · §4 · puesto: rechaza la fila %j',
    async (fila) => {
      await esperarViolacion(crearPuesto(fila, 1), VIOLACION_CHECK, 'puesto_fila_valida');
    },
  );

  test.each([0, 31])('CA-F02-03.4 · §4 · puesto: rechaza el número %i', async (numero) => {
    await esperarViolacion(crearPuesto('A', numero), VIOLACION_CHECK, 'puesto_numero_valido');
  });

  test('CA-F02-03.3 · §4 · puesto: rechaza un código repetido en la sala', async () => {
    await crearPuesto('A', 1);
    await esperarViolacion(
      crearPuesto('A', 1),
      VIOLACION_UNICIDAD,
      'puesto_sala_fila_numero_unico',
    );
  });

  test('CA-F02-03.5 · §4 · puesto: acepta el mismo código en otra sala', async () => {
    await crearPuesto('A', 1);
    await crearPuesto('A', 1, await crearSala('Sala Verde'));
    expect(await temporal.conexion.bd.$count(puesto)).toBe(2);
  });
});

describe('RF-F02-06 · horario_dia', () => {
  test.each([
    [1, '10:00', '10:30'],
    [7, '00:00', '24:00'],
  ])('RF-F02-06 · §4 · horario_dia: acepta el día %i de %s a %s', async (dia, apertura, cierre) => {
    expect(await abrirDia(dia, apertura, cierre)).toMatchObject({
      dia,
      horaApertura: `${apertura}:00`,
      horaCierre: `${cierre}:00`,
    });
  });

  test.each([
    ['CA-F02-06.2', 1, '10:00', '10:00', 'horario_dia_cierre_posterior'],
    ['CA-F02-06.2', 1, '10:00', '09:30', 'horario_dia_cierre_posterior'],
    ['CA-F02-06.3', 1, '24:00', '24:00', 'horario_dia_cierre_posterior'],
    ['CA-F02-06.4', 1, '08:15', '21:00', 'horario_dia_intervalos'],
    ['CA-F02-06.4', 1, '08:00', '20:45', 'horario_dia_intervalos'],
    ['CA-F02-06.4', 1, '08:00:01', '21:00', 'horario_dia_intervalos'],
    ['RF-F02-06', 0, '08:00', '21:00', 'horario_dia_dia_valido'],
    ['RF-F02-06', 8, '08:00', '21:00', 'horario_dia_dia_valido'],
  ])(
    '%s · §4 · horario_dia: rechaza el día %i de %s a %s',
    async (_id, dia, apertura, cierre, restriccion) => {
      await esperarViolacion(abrirDia(dia, apertura, cierre), VIOLACION_CHECK, restriccion);
    },
  );

  test('RF-F02-06 · §4 · horario_dia: rechaza un segundo periodo el mismo día', async () => {
    await abrirDia(1, '08:00', '14:00');
    await esperarViolacion(
      abrirDia(1, '16:00', '21:00'),
      VIOLACION_UNICIDAD,
      'horario_dia_biblioteca_id_dia_pk',
    );
  });
});

describe('RNF-F02-03 · claves ajenas', () => {
  /** Id con forma de UUID que no es de nadie. */
  const ID_INEXISTENTE = '00000000-0000-4000-8000-000000000000';

  test('RNF-F02-03 · §4: no hay puestos sin sala ni salas sin biblioteca', async () => {
    await esperarViolacion(
      crearPuesto('A', 1, ID_INEXISTENTE),
      VIOLACION_CLAVE_AJENA,
      'puesto_sala_id_sala_id_fk',
    );
    await esperarViolacion(
      crearSala('Sala Verde', ID_INEXISTENTE),
      VIOLACION_CLAVE_AJENA,
      'sala_biblioteca_id_biblioteca_id_fk',
    );
  });

  test('CA-F02-05.2 · §4: al borrar una sala se borran sus puestos, y no los de otra', async () => {
    const { bd } = temporal.conexion;
    const verde = await crearSala('Sala Verde');
    await crearPuesto('A', 1);
    await crearPuesto('A', 1, verde);

    await bd.delete(sala).where(eq(sala.id, salaId));

    expect(await bd.select().from(puesto)).toMatchObject([{ salaId: verde }]);
  });

  test('RNF-F02-03 · §4: al borrar una biblioteca se borran sus salas, sus puestos y su horario', async () => {
    const { bd } = temporal.conexion;
    await crearPuesto('A', 1);
    await abrirDia(1, '08:00', '21:00');

    await bd.delete(biblioteca).where(eq(biblioteca.id, bibliotecaId));

    expect(await bd.$count(sala)).toBe(0);
    expect(await bd.$count(puesto)).toBe(0);
    expect(await bd.$count(horarioDia)).toBe(0);
  });
});

describe('RF-F02-07 · restablecimiento_demo', () => {
  test('RF-F02-07 · §4 · restablecimiento_demo: la migración deja una fila, sin cambios pendientes', async () => {
    expect(await temporal.conexion.bd.select().from(restablecimientoDemo)).toEqual([
      { id: true, primerCambio: null },
    ]);
  });

  test.each([
    [true, VIOLACION_UNICIDAD, 'restablecimiento_demo_pkey'],
    [false, VIOLACION_CHECK, 'restablecimiento_demo_fila_unica'],
  ])(
    'RF-F02-07 · §4 · restablecimiento_demo: rechaza otra fila con id %s',
    async (id, codigo, restriccion) => {
      await esperarViolacion(
        temporal.conexion.bd.insert(restablecimientoDemo).values({ id }).execute(),
        codigo,
        restriccion,
      );
    },
  );
});
