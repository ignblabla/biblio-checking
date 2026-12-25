import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { type AddressInfo, connect, createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import { type BdTemporal, crearBdTemporal } from '../pruebas/bd-temporal.ts';
import { crearConfigDePrueba, DATOS_BIBLIOTECA } from '../pruebas/config-de-prueba.ts';
import { cargarDatosIniciales } from './datos-iniciales.ts';
import { asignacion, biblioteca, horarioDia, puesto, sala } from './esquema.ts';
import { describirFallo } from './migrar.ts';

const RUTA_API = resolve(import.meta.dirname, '../..');
const RUTA_SCRIPT = resolve(import.meta.dirname, 'migrar.ts');
const RUTA_MIGRACIONES = join(RUTA_API, 'drizzle');
const RUTA_DRIZZLE_KIT = join(RUTA_API, 'node_modules/drizzle-kit/bin.cjs');

const CONTRASENA = 'Zq7-contrasena-unica-91x';
/** Valor de prueba: en la CI no hay .env del que leerlo. */
const SECRETO_AUTH = 'secreto-de-prueba-para-los-tests-de-la-api';
/** Margen para crear la BD temporal y arrancar varios procesos de Node. */
const LIMITE_MS = 60_000;

/** Tablas que crean las migraciones, por orden alfabético. */
const TABLAS = [
  'account',
  'asignacion',
  'biblioteca',
  'horario_dia',
  'intento_inicio_sesion',
  'puesto',
  'rate_limit',
  'restablecimiento_demo',
  'sala',
  'session',
  'user',
  'verification',
];

type Diario = { entries: { when: number }[] };

/** Fechas de las migraciones del repositorio, en orden: es lo que guarda la tabla de control. */
const { entries: MIGRACIONES } = JSON.parse(
  readFileSync(join(RUTA_MIGRACIONES, 'meta/_journal.json'), 'utf8'),
) as Diario;

/** Ejecuta un proceso de Node y espera a que termine. */
async function ejecutar(
  argumentos: string[],
  cwd: string,
  variables: Record<string, string> = {},
): Promise<{ codigo: number | null; salida: string }> {
  const proceso = spawn(process.execPath, argumentos, {
    cwd,
    env: { ...process.env, ...variables },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let salida = '';
  proceso.stdout.on('data', (datos: Buffer) => (salida += datos.toString()));
  proceso.stderr.on('data', (datos: Buffer) => (salida += datos.toString()));
  const codigo = await new Promise<number | null>((resolver, rechazar) => {
    proceso.on('error', rechazar);
    proceso.on('close', resolver);
  });
  return { codigo, salida };
}

/**
 * Ejecuta el script como proceso real, desde otra carpeta: no depende del directorio de trabajo. Estas variables tienen
 * prioridad sobre el .env (D-F00-13).
 */
function ejecutarMigrar(urlBd: string, secreto = SECRETO_AUTH) {
  return ejecutar([RUTA_SCRIPT], tmpdir(), {
    DATABASE_URL: urlBd,
    BETTER_AUTH_SECRET: secreto,
    MODO_DEMO: 'false',
  });
}

/** Migra con el `drizzle-kit migrate` real: solo las primeras `cantidad` migraciones, desde una copia recortada. */
async function migrarConDrizzleKit(urlBd: string, cantidad: number): Promise<void> {
  const carpeta = mkdtempSync(join(tmpdir(), 'sitiolibre-migrar-'));
  try {
    const out = join(carpeta, 'drizzle');
    cpSync(RUTA_MIGRACIONES, out, { recursive: true });
    const rutaDiario = join(out, 'meta/_journal.json');
    const diario = JSON.parse(readFileSync(rutaDiario, 'utf8')) as Diario;
    diario.entries = diario.entries.slice(0, cantidad);
    writeFileSync(rutaDiario, JSON.stringify(diario));
    // La misma configuración que tenía `bd:migrar`: sin `migrations`, con la tabla de control por defecto.
    const rutaConfig = join(carpeta, 'drizzle.config.json');
    writeFileSync(
      rutaConfig,
      JSON.stringify({ dialect: 'postgresql', out, dbCredentials: { url: urlBd } }),
    );
    const { codigo, salida } = await ejecutar(
      [RUTA_DRIZZLE_KIT, 'migrate', `--config=${rutaConfig}`],
      RUTA_API,
    );
    expect(codigo, salida).toBe(0);
  } finally {
    rmSync(carpeta, { recursive: true });
  }
}

/** Crea una BD temporal, se la pasa a `cuerpo` y la borra al terminar. */
async function conBdTemporal(
  opciones: { esMigrada: boolean },
  cuerpo: (temporal: BdTemporal) => Promise<void>,
): Promise<void> {
  const temporal = await crearBdTemporal(opciones);
  try {
    await cuerpo(temporal);
  } finally {
    await temporal.eliminar();
  }
}

/** Todas las tablas que no son de PostgreSQL, con su esquema: así se vería también otra tabla de control. */
async function listarTablas({ conexion }: BdTemporal): Promise<string[]> {
  const { rows } = await conexion.bd.execute<{ nombre: string }>(
    sql`select schemaname || '.' || tablename as nombre from pg_tables
      where schemaname not in ('pg_catalog', 'information_schema')`,
  );
  return rows.map(({ nombre }) => nombre).sort();
}

const TODAS_LAS_TABLAS = [
  'drizzle.__drizzle_migrations',
  ...TABLAS.map((tabla) => `public.${tabla}`),
];

/** Filas completas de la tabla de control de drizzle-kit, en el orden en que se aplicaron. */
async function leerControl({ conexion }: BdTemporal) {
  const { rows } = await conexion.bd.execute<{ id: number; hash: string; created_at: string }>(
    sql`select id, hash, created_at from drizzle.__drizzle_migrations order by id`,
  );
  return rows;
}

function obtenerFechas(control: { created_at: string }[]): number[] {
  return control.map((fila) => Number(fila.created_at));
}

const FECHAS = MIGRACIONES.map(({ when }) => when);

/** Pone a escuchar el servidor en un puerto libre de 127.0.0.1 y lo devuelve. */
async function escuchar(servidor: Server): Promise<number> {
  await new Promise<void>((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  return (servidor.address() as AddressInfo).port;
}

async function cerrar(servidor: Server): Promise<void> {
  await new Promise<void>((resolver) => servidor.close(() => resolver()));
}

describe('script bd:migrar', { timeout: LIMITE_MS }, () => {
  test('D-F00-23: en una BD vacía aplica todas las migraciones, y repetirlo no cambia nada', async () => {
    await conBdTemporal({ esMigrada: false }, async (temporal) => {
      expect(await listarTablas(temporal)).toEqual([]);

      const primera = await ejecutarMigrar(temporal.urlBd);
      expect(primera).toEqual({ codigo: 0, salida: 'migraciones aplicadas\n' });
      expect(await listarTablas(temporal)).toEqual(TODAS_LAS_TABLAS);
      const control = await leerControl(temporal);
      expect(obtenerFechas(control)).toEqual(FECHAS);

      const segunda = await ejecutarMigrar(temporal.urlBd);
      expect(segunda.codigo, segunda.salida).toBe(0);
      expect(await leerControl(temporal)).toEqual(control);
    });
  });

  test('D-F00-23: en una BD migrada con drizzle-kit no aplica nada y usa su misma tabla de control', async () => {
    await conBdTemporal({ esMigrada: false }, async (temporal) => {
      await migrarConDrizzleKit(temporal.urlBd, MIGRACIONES.length);
      const control = await leerControl(temporal);
      expect(obtenerFechas(control)).toEqual(FECHAS);
      expect(await listarTablas(temporal)).toEqual(TODAS_LAS_TABLAS);

      const { codigo, salida } = await ejecutarMigrar(temporal.urlBd);

      expect(codigo, salida).toBe(0);
      expect(await leerControl(temporal)).toEqual(control);
      expect(await listarTablas(temporal)).toEqual(TODAS_LAS_TABLAS);
    });
  });

  test('D-F00-23: con solo la primera migración aplicada por drizzle-kit, aplica las que faltan', async () => {
    await conBdTemporal({ esMigrada: false }, async (temporal) => {
      await migrarConDrizzleKit(temporal.urlBd, 1);
      const antes = await leerControl(temporal);
      expect(obtenerFechas(antes)).toEqual(FECHAS.slice(0, 1));
      expect(await listarTablas(temporal)).toEqual(['drizzle.__drizzle_migrations']);

      const { codigo, salida } = await ejecutarMigrar(temporal.urlBd);

      expect(codigo, salida).toBe(0);
      const despues = await leerControl(temporal);
      expect(obtenerFechas(despues)).toEqual(FECHAS);
      // La primera no se ha vuelto a aplicar: su fila es la misma.
      expect(despues[0]).toEqual(antes[0]);
      expect(await listarTablas(temporal)).toEqual(TODAS_LAS_TABLAS);
    });
  });

  test('D-F02-02: con las bibliotecas y las asignaciones de F01, las conserva con su id, y los datos iniciales las completan', async () => {
    await conBdTemporal({ esMigrada: false }, async (temporal) => {
      const { bd } = temporal.conexion;
      // Las dos migraciones de F00 y F01: el estado de la BD local y de Neon antes de F02.
      await migrarConDrizzleKit(temporal.urlBd, 2);
      await bd.execute(sql`insert into biblioteca (nombre) values ('Central'), ('Norte'), ('Sur')`);
      await bd.execute(sql`insert into "user" (id, name, email, rol)
        values ('javier', 'Javier', 'javier@ejemplo.es', 'administrador')`);
      await bd.execute(sql`insert into asignacion (administrador_id, biblioteca_id)
        select 'javier', id from biblioteca where nombre in ('Central', 'Norte')`);
      // Con SQL: las consultas de Drizzle ya piden las columnas nuevas.
      const { rows: bibliotecas } = await bd.execute<{ id: string; nombre: string }>(
        sql`select id, nombre from biblioteca order by nombre`,
      );
      const { rows: asignaciones } = await bd.execute<{ bibliotecaId: string }>(
        sql`select biblioteca_id as "bibliotecaId" from asignacion order by 1`,
      );
      expect(bibliotecas.map(({ nombre }) => nombre)).toEqual(['Central', 'Norte', 'Sur']);
      expect(asignaciones).toHaveLength(2);
      const leerBibliotecas = () => bd.select().from(biblioteca).orderBy(biblioteca.nombre);
      const leerAsignaciones = () =>
        bd
          .select({ bibliotecaId: asignacion.bibliotecaId })
          .from(asignacion)
          .where(eq(asignacion.administradorId, 'javier'))
          .orderBy(asignacion.bibliotecaId);

      const { codigo, salida } = await ejecutarMigrar(temporal.urlBd);

      expect(codigo, salida).toBe(0);
      expect(await leerBibliotecas()).toEqual(
        bibliotecas.map((fila) => ({
          ...fila,
          direccion: 'Dirección pendiente',
          zonaHoraria: 'Europe/Madrid',
          tieneCatalogoInicial: false,
        })),
      );
      expect(await leerAsignaciones()).toEqual(asignaciones);

      await cargarDatosIniciales(
        crearConfigDePrueba({
          urlBd: temporal.urlBd,
          claveDemoEstudiante: 'clave-de-prueba-del-estudiante',
          claveDemoAdministrador: 'clave-de-prueba-del-administrador',
        }),
        temporal.conexion,
      );

      const completas = await leerBibliotecas();
      expect(completas.map(({ id, nombre }) => ({ id, nombre }))).toEqual(bibliotecas);
      expect(completas.map(({ zonaHoraria }) => zonaHoraria)).toEqual([
        'Europe/Madrid',
        'Europe/Madrid',
        'Atlantic/Canary',
      ]);
      expect(completas.map(({ tieneCatalogoInicial }) => tieneCatalogoInicial)).toEqual([
        true,
        true,
        true,
      ]);
      expect(completas.map(({ direccion }) => direccion)).not.toContain('Dirección pendiente');
      expect(await leerAsignaciones()).toEqual(asignaciones);
      expect(await bd.$count(sala)).toBe(5);
      expect(await bd.$count(puesto)).toBe(102);
      expect(await bd.$count(horarioDia)).toBe(18);
    });
  });

  test('D-F00-23: si una migración falla a mitad, termina con código 1, dice el código de PostgreSQL y no queda nada aplicado', async () => {
    await conBdTemporal({ esMigrada: false }, async (temporal) => {
      // `0001_cuentas` crea antes otras seis tablas: falla a mitad, no en la primera sentencia.
      await temporal.conexion.bd.execute(sql`create table "user" (id text)`);

      const { codigo, salida } = await ejecutarMigrar(temporal.urlBd);

      expect(codigo).toBe(1);
      expect(salida).toBe(
        'No se han podido aplicar las migraciones: DrizzleQueryError ← DatabaseError (42P07). ' +
          'En local, mira «Problemas frecuentes» en el README.\n',
      );
      // Tampoco queda anotada la anterior, `0000_base`: van en la misma transacción.
      expect(await listarTablas(temporal)).toEqual(['drizzle.__drizzle_migrations', 'public.user']);
      expect(await leerControl(temporal)).toEqual([]);

      // Resuelto el conflicto, se puede repetir.
      await temporal.conexion.bd.execute(sql`drop table "user"`);
      const repetida = await ejecutarMigrar(temporal.urlBd);
      expect(repetida.codigo, repetida.salida).toBe(0);
      expect(await listarTablas(temporal)).toEqual(TODAS_LAS_TABLAS);
    });
  });

  test('D-F00-23: espera a una BD que tarda más de 2 s en responder, como Neon suspendida', async () => {
    await conBdTemporal({ esMigrada: false }, async (temporal) => {
      const url = new URL(temporal.urlBd);
      const puertoBd = Number(url.port);
      // Intermediario que no contesta durante 3 s y después pasa todo a PostgreSQL.
      const intermediario = createServer((origen) => {
        origen.on('error', () => {});
        setTimeout(() => {
          const destino = connect(puertoBd, url.hostname);
          destino.on('error', () => origen.destroy());
          origen.pipe(destino).pipe(origen);
        }, 3000);
      });
      url.port = String(await escuchar(intermediario));
      url.hostname = '127.0.0.1';
      try {
        const { codigo, salida } = await ejecutarMigrar(url.href);
        expect(codigo, salida).toBe(0);
      } finally {
        await cerrar(intermediario);
      }
      expect(await listarTablas(temporal)).toEqual(TODAS_LAS_TABLAS);
    });
  });

  test('D-F00-23: si no se puede conectar, termina con código 1 sin mostrar la URL', async () => {
    const servidor = createServer();
    const puerto = await escuchar(servidor);
    await cerrar(servidor);

    const { codigo, salida } = await ejecutarMigrar(
      `postgres://usuario-unico:${CONTRASENA}@127.0.0.1:${puerto}/bd-unica`,
    );

    expect(codigo).toBe(1);
    expect(salida).toContain('No se han podido aplicar las migraciones');
    expect(salida).toContain('(ECONNREFUSED)');
    for (const dato of ['usuario-unico', CONTRASENA, '127.0.0.1', String(puerto), 'bd-unica']) {
      expect(salida).not.toContain(dato);
    }
  });

  test('D-F00-23: sin BETTER_AUTH_SECRET, la nombra y dice de dónde copiarla', async () => {
    const { codigo, salida } = await ejecutarMigrar(
      `postgres://sitiolibre:${CONTRASENA}@localhost/sitiolibre`,
      '',
    );

    expect(codigo).toBe(1);
    expect(salida).toBe(
      'Configuración no válida. Revisa estas variables de entorno: BETTER_AUTH_SECRET. ' +
        'En local, compara tu .env con .env.example y copia las variables que falten.\n',
    );
  });

  test('D-F00-06: de un error de PostgreSQL con datos solo muestra el tipo y el código', async () => {
    await conBdTemporal({ esMigrada: true }, async ({ conexion }) => {
      const nombre = 'Biblioteca con un dato único';
      await conexion.bd.insert(biblioteca).values({ ...DATOS_BIBLIOTECA, nombre });
      const error: unknown = await conexion.bd
        .insert(biblioteca)
        .values({ ...DATOS_BIBLIOTECA, nombre })
        .then(
          () => undefined,
          (motivo: unknown) => motivo,
        );

      const texto = describirFallo(error);

      expect(texto).toContain('DrizzleQueryError ← DatabaseError (23505)');
      expect(texto).not.toContain(nombre);
      expect(texto).not.toContain('insert into');
      // Control: el dato y la consulta sí estaban en el error, y el dato también en el detalle de PostgreSQL.
      if (!(error instanceof Error)) throw new Error('la segunda inserción no ha fallado');
      expect(error.message).toContain('insert into');
      expect(error.message).toContain(nombre);
      expect(error.cause).toMatchObject({ detail: expect.stringContaining(nombre) });
    });
  });
});
