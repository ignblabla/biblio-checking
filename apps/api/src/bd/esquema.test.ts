import { randomUUID } from 'node:crypto';
import { eq, sql, TransactionRollbackError } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { crearConexionBd, type ConexionBd } from './conexion.ts';
import { asignacion, biblioteca, intentoInicioSesion, user } from './esquema.ts';

/** PostgreSQL de Docker. URL fija a propósito: nunca `DATABASE_URL` (D-F00-18). */
const URL_BD_LOCAL = 'postgres://sitiolibre:sitiolibre@localhost:5432/sitiolibre';

/** Códigos de error de PostgreSQL. */
const VIOLACION_UNICIDAD = '23505';
const VIOLACION_CHECK = '23514';

type Transaccion = Parameters<Parameters<ConexionBd['bd']['transaction']>[0]>[0];

let conexion: ConexionBd;

beforeAll(() => {
  conexion = crearConexionBd(URL_BD_LOCAL);
});

afterAll(async () => {
  await conexion.pool.end();
});

/**
 * Ejecuta `cuerpo` en una transacción y la deshace siempre: los tests no dejan datos en la BD.
 * Si `cuerpo` lanza un error, la transacción se deshace y el error se propaga.
 */
async function enTransaccionDeshecha(cuerpo: (tx: Transaccion) => Promise<void>): Promise<void> {
  try {
    await conexion.bd.transaction(async (tx) => {
      await cuerpo(tx);
      tx.rollback();
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError)) throw error;
  }
}

/** Comprueba que la promesa falla por la restricción indicada, con su código de PostgreSQL. */
async function esperarViolacion(
  promesa: Promise<unknown>,
  codigo: string,
  restriccion: string,
): Promise<void> {
  const error: unknown = await promesa.then(
    () => undefined,
    (motivo: unknown) => motivo,
  );
  expect(error, 'la operación debía fallar').toBeInstanceOf(Error);
  // Drizzle envuelve el error de pg: el código y la restricción están en `cause`.
  const causa = error instanceof Error ? error.cause : undefined;
  expect(causa).toMatchObject({ code: codigo, constraint: restriccion });
}

/** Datos únicos en cada llamada: no chocan con lo que haya en la BD local. */
function nuevoUsuario() {
  const id = randomUUID();
  return { id, name: 'Usuario de prueba', email: `${id}@ejemplo.es` };
}

function nuevoNombreBiblioteca(): string {
  return `Biblioteca de prueba ${randomUUID()}`;
}

describe('RF-F01-06 · biblioteca', () => {
  test('RF-F01-06 · §4 · biblioteca: acepta una biblioteca con nombre (control)', async () => {
    await enTransaccionDeshecha(async (tx) => {
      const [creada] = await tx
        .insert(biblioteca)
        .values({ nombre: nuevoNombreBiblioteca() })
        .returning();
      expect(creada?.id).toMatch(/^[0-9a-f-]{36}$/);
    });
  });

  test('RF-F01-06 · §4 · biblioteca: rechaza un nombre repetido', async () => {
    const nombre = nuevoNombreBiblioteca();
    await esperarViolacion(
      enTransaccionDeshecha(async (tx) => {
        await tx.insert(biblioteca).values({ nombre });
        await tx.insert(biblioteca).values({ nombre });
      }),
      VIOLACION_UNICIDAD,
      'biblioteca_nombre_unico',
    );
  });

  test.each([
    ['vacío', ''],
    ['con solo espacios', '   '],
  ])('RF-F01-06 · §4 · biblioteca: rechaza un nombre %s', async (_caso, nombre) => {
    await esperarViolacion(
      enTransaccionDeshecha(async (tx) => {
        await tx.insert(biblioteca).values({ nombre });
      }),
      VIOLACION_CHECK,
      'biblioteca_nombre_no_vacio',
    );
  });
});

describe('RF-F01-06 · asignacion', () => {
  test('RF-F01-06 · §4 · asignacion: acepta una asignación (control)', async () => {
    await enTransaccionDeshecha(async (tx) => {
      const usuario = nuevoUsuario();
      await tx.insert(user).values({ ...usuario, rol: 'administrador' });
      const [creada] = await tx
        .insert(biblioteca)
        .values({ nombre: nuevoNombreBiblioteca() })
        .returning();
      if (creada === undefined) throw new Error('no se ha creado la biblioteca');
      await tx.insert(asignacion).values({ administradorId: usuario.id, bibliotecaId: creada.id });
      expect(
        await tx.select().from(asignacion).where(eq(asignacion.administradorId, usuario.id)),
      ).toHaveLength(1);
    });
  });

  test('RF-F01-06 · §4 · asignacion: rechaza una asignación repetida', async () => {
    await esperarViolacion(
      enTransaccionDeshecha(async (tx) => {
        const usuario = nuevoUsuario();
        await tx.insert(user).values({ ...usuario, rol: 'administrador' });
        const [creada] = await tx
          .insert(biblioteca)
          .values({ nombre: nuevoNombreBiblioteca() })
          .returning();
        if (creada === undefined) throw new Error('no se ha creado la biblioteca');
        const fila = { administradorId: usuario.id, bibliotecaId: creada.id };
        await tx.insert(asignacion).values(fila);
        await tx.insert(asignacion).values(fila);
      }),
      VIOLACION_UNICIDAD,
      'asignacion_administrador_id_biblioteca_id_pk',
    );
  });

  test('RF-F01-06 · §4 · asignacion: se borra en cascada al borrar la biblioteca o el usuario', async () => {
    await enTransaccionDeshecha(async (tx) => {
      const usuario = nuevoUsuario();
      await tx.insert(user).values({ ...usuario, rol: 'administrador' });
      const creadas = await tx
        .insert(biblioteca)
        .values([{ nombre: nuevoNombreBiblioteca() }, { nombre: nuevoNombreBiblioteca() }])
        .returning();
      await tx
        .insert(asignacion)
        .values(creadas.map((b) => ({ administradorId: usuario.id, bibliotecaId: b.id })));
      const contarAsignaciones = async () =>
        (await tx.select().from(asignacion).where(eq(asignacion.administradorId, usuario.id)))
          .length;
      expect(await contarAsignaciones()).toBe(2);

      const [primera] = creadas;
      if (primera === undefined) throw new Error('no se han creado las bibliotecas');
      await tx.delete(biblioteca).where(eq(biblioteca.id, primera.id));
      expect(await contarAsignaciones()).toBe(1);

      await tx.delete(user).where(eq(user.id, usuario.id));
      expect(await contarAsignaciones()).toBe(0);
    });
  });
});

describe('RF-F01-01 y D-F01-02 · user', () => {
  test('D-F01-02 · §4 · user: rol estudiante y es_demo false por defecto', async () => {
    await enTransaccionDeshecha(async (tx) => {
      const [creado] = await tx.insert(user).values(nuevoUsuario()).returning();
      expect(creado).toMatchObject({ rol: 'estudiante', esDemo: false });
    });
  });

  test('D-F01-02 · §4 · user.rol: rechaza un rol no válido', async () => {
    await esperarViolacion(
      enTransaccionDeshecha(async (tx) => {
        // Se salta el tipo de Drizzle a propósito: la BD debe rechazarlo aunque el código se equivoque.
        await tx.execute(
          sql`insert into "user" (id, name, email, updated_at, rol)
              values (${randomUUID()}, 'Usuario de prueba', ${`${randomUUID()}@ejemplo.es`}, now(), 'superadministrador')`,
        );
      }),
      VIOLACION_CHECK,
      'user_rol_valido',
    );
  });

  test('RF-F01-01 · §4 · user.email: rechaza un email repetido', async () => {
    await esperarViolacion(
      enTransaccionDeshecha(async (tx) => {
        const primero = nuevoUsuario();
        await tx.insert(user).values(primero);
        await tx.insert(user).values({ ...nuevoUsuario(), email: primero.email });
      }),
      VIOLACION_UNICIDAD,
      'user_email_unique',
    );
  });
});

describe('D-F01-05 · intento_inicio_sesion', () => {
  test('D-F01-05 · §4 · intento_inicio_sesion: acepta 1 fallo (control)', async () => {
    await enTransaccionDeshecha(async (tx) => {
      await tx
        .insert(intentoInicioSesion)
        .values({ clave: randomUUID(), fallos: 1, primerFallo: new Date() });
    });
  });

  test('D-F01-05 · §4 · intento_inicio_sesion: rechaza fallos menores que 1', async () => {
    await esperarViolacion(
      enTransaccionDeshecha(async (tx) => {
        await tx
          .insert(intentoInicioSesion)
          .values({ clave: randomUUID(), fallos: 0, primerFallo: new Date() });
      }),
      VIOLACION_CHECK,
      'intento_inicio_sesion_fallos_positivo',
    );
  });
});

/**
 * Retoques a mano de `esquema-auth.ts` (D-F01-01). Si alguien lo regenera con la CLI y pierde un retoque,
 * la migración que genere cambiará la BD y estos tests fallarán.
 */
describe('D-F01-01 · retoques del esquema generado', () => {
  /** Columnas de fecha de las tablas de Better Auth, según el esquema generado. */
  const COLUMNAS_FECHA_AUTH = [
    'account.access_token_expires_at',
    'account.created_at',
    'account.refresh_token_expires_at',
    'account.updated_at',
    'session.created_at',
    'session.expires_at',
    'session.updated_at',
    'user.created_at',
    'user.updated_at',
    'verification.created_at',
    'verification.expires_at',
    'verification.updated_at',
  ];

  test('D-F01-01 · retoques: ninguna columna de fecha de la BD es timestamp sin zona horaria', async () => {
    const { rows } = await conexion.pool.query<{ columna: string; tipo: string }>(
      `select table_name || '.' || column_name as columna, data_type as tipo
         from information_schema.columns
        where table_schema = 'public' and data_type like 'timestamp%'
        order by 1`,
    );

    // Sin zona horaria, en ninguna tabla (las propias incluidas).
    expect(rows.filter((fila) => fila.tipo !== 'timestamp with time zone')).toEqual([]);
    // Y la consulta ve de verdad las columnas de Better Auth: una lista vacía no puede dar un falso verde.
    const columnas = rows.map((fila) => fila.columna);
    expect(columnas).toEqual(expect.arrayContaining(COLUMNAS_FECHA_AUTH));
  });

  test('D-F01-01 · retoques: existe el CHECK user_rol_valido con los dos roles', async () => {
    const { rows } = await conexion.pool.query<{ tipo: string; definicion: string }>(
      `select contype as tipo, pg_get_constraintdef(oid) as definicion
         from pg_constraint
        where conname = 'user_rol_valido' and conrelid = 'public."user"'::regclass`,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.tipo).toBe('c');
    expect(rows[0]?.definicion).toContain("'estudiante'");
    expect(rows[0]?.definicion).toContain("'administrador'");
  });
});
