import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { APIError } from 'better-auth/api';
import { verifyPassword } from 'better-auth/crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { CUENTAS_DEMO } from '../modulos/cuentas-demo/servicio.ts';
import {
  crearRecursosDePrueba,
  iniciarSesion,
  obtenerCookieSesion,
  obtenerSesion,
  registrar,
} from '../pruebas/auth-de-prueba.ts';
import { type BdTemporal, crearBdTemporal } from '../pruebas/bd-temporal.ts';
import { crearConfigDePrueba } from '../pruebas/config-de-prueba.ts';
import { cargarDatosIniciales, describirFallo, ErrorDatosIniciales } from './datos-iniciales.ts';
import { account, asignacion, biblioteca, session, user } from './esquema.ts';

const RUTA_SCRIPT = resolve(import.meta.dirname, 'datos-iniciales.ts');
const EMAIL_ESTUDIANTE = 'estudiante@sitiolibre.example';
const EMAIL_ADMINISTRADOR = 'administrador@sitiolibre.example';
/** Valores de prueba, no son secretos. */
const CLAVE_ESTUDIANTE = 'Tq5-clave-inicial-de-estudiante';
const CLAVE_ADMINISTRADOR = 'Bn2-clave-inicial-de-administrador';
const CLAVE_ESTUDIANTE_NUEVA = 'Xw9-clave-cambiada-de-estudiante';
/** Margen para crear la BD temporal o arrancar varios procesos de Node. */
const LIMITE_MS = 30_000;

/** Todos los tests de este archivo usan esta BD: nunca la de desarrollo. */
let temporal: BdTemporal;
const recursos = crearRecursosDePrueba();

beforeAll(async () => {
  temporal = await crearBdTemporal();
}, LIMITE_MS);

beforeEach(async () => {
  await temporal.vaciar();
});

afterEach(async () => {
  await recursos.limpiar(temporal.conexion);
});

afterAll(async () => {
  await temporal.eliminar();
}, LIMITE_MS);

function crearConfig(claveEstudiante = CLAVE_ESTUDIANTE) {
  return crearConfigDePrueba({
    urlBd: temporal.urlBd,
    claveDemoEstudiante: claveEstudiante,
    claveDemoAdministrador: CLAVE_ADMINISTRADOR,
  });
}

/** Todas las filas que puede tocar el script, en un orden fijo. */
async function leerEstado() {
  const { bd } = temporal.conexion;
  return {
    usuarios: await bd.select().from(user).orderBy(user.email),
    credenciales: await bd.select().from(account).orderBy(account.userId),
    sesiones: await bd.select().from(session).orderBy(session.id),
    bibliotecas: await bd.select().from(biblioteca).orderBy(biblioteca.nombre),
    asignaciones: await bd
      .select()
      .from(asignacion)
      .orderBy(asignacion.administradorId, asignacion.bibliotecaId),
  };
}

const ESTADO_VACIO = {
  usuarios: [],
  credenciales: [],
  sesiones: [],
  bibliotecas: [],
  asignaciones: [],
};

/** Hace fallar la última asignación, con todo lo demás ya escrito, mientras se ejecuta `cuerpo`. */
async function conFalloEnLaUltimaAsignacion(cuerpo: () => Promise<void>): Promise<void> {
  const { bd } = temporal.conexion;
  await bd.execute(sql`create function fallar_en_norte() returns trigger language plpgsql as $$
    begin
      if (select nombre from biblioteca where id = new.biblioteca_id) = 'Norte' then
        raise exception 'fallo de prueba';
      end if;
      return new;
    end $$`);
  await bd.execute(sql`create trigger fallo_de_prueba before insert on asignacion
    for each row execute function fallar_en_norte()`);
  try {
    await cuerpo();
  } finally {
    await bd.execute(sql`drop trigger fallo_de_prueba on asignacion`);
    await bd.execute(sql`drop function fallar_en_norte()`);
  }
}

describe('D-F01-11 · datos iniciales', () => {
  test('D-F01-11: crea las tres bibliotecas, las dos cuentas de demo y las asignaciones de Central y Norte', async () => {
    await cargarDatosIniciales(crearConfig(), temporal.conexion);

    const estado = await leerEstado();
    expect(estado.bibliotecas.map(({ nombre }) => nombre)).toEqual(['Central', 'Norte', 'Sur']);
    expect(
      estado.usuarios.map(({ email, name, rol, esDemo }) => ({ email, name, rol, esDemo })),
    ).toEqual([
      {
        email: EMAIL_ADMINISTRADOR,
        name: 'Administrador de demo',
        rol: 'administrador',
        esDemo: true,
      },
      { email: EMAIL_ESTUDIANTE, name: 'Estudiante de demo', rol: 'estudiante', esDemo: true },
    ]);
    const asignadas = await temporal.conexion.bd
      .select({ email: user.email, nombre: biblioteca.nombre })
      .from(asignacion)
      .innerJoin(user, eq(user.id, asignacion.administradorId))
      .innerJoin(biblioteca, eq(biblioteca.id, asignacion.bibliotecaId))
      .orderBy(biblioteca.nombre);
    expect(asignadas).toEqual([
      { email: EMAIL_ADMINISTRADOR, nombre: 'Central' },
      { email: EMAIL_ADMINISTRADOR, nombre: 'Norte' },
    ]);
  });

  test('D-F01-11: dos ejecuciones dejan las mismas filas y ninguna sesión', async () => {
    await cargarDatosIniciales(crearConfig(), temporal.conexion);
    const primera = await leerEstado();
    const acciones = await cargarDatosIniciales(crearConfig(), temporal.conexion);
    const segunda = await leerEstado();

    // Iguales por completo: también los id, los hash y las fechas de modificación.
    expect(segunda).toEqual(primera);
    expect(acciones).toEqual([]);
    expect(segunda.usuarios).toHaveLength(2);
    expect(segunda.sesiones).toEqual([]);
  });

  test('D-F01-11: solo añade lo que falta: conserva lo ajeno y repone lo suyo', async () => {
    const { bd } = temporal.conexion;
    await cargarDatosIniciales(crearConfig(), temporal.conexion);
    const [administrador] = await bd.select().from(user).where(eq(user.email, EMAIL_ADMINISTRADOR));
    const [ajena] = await bd.insert(biblioteca).values({ nombre: 'Ajena' }).returning();
    if (administrador === undefined || ajena === undefined) throw new Error('faltan datos');
    await bd
      .insert(asignacion)
      .values({ administradorId: administrador.id, bibliotecaId: ajena.id });
    await bd.delete(biblioteca).where(eq(biblioteca.nombre, 'Norte'));

    await cargarDatosIniciales(crearConfig(), temporal.conexion);

    const estado = await leerEstado();
    expect(estado.bibliotecas.map(({ nombre }) => nombre)).toEqual([
      'Ajena',
      'Central',
      'Norte',
      'Sur',
    ]);
    expect(estado.asignaciones).toHaveLength(3);
  });

  test('D-F01-11: con el email ocupado por una cuenta que no es de demo, falla sin cambiar nada', async () => {
    const { app } = recursos.crearAppDePrueba(crearConfig());
    const registro = await registrar(
      app,
      { email: EMAIL_ADMINISTRADOR, name: 'Otra persona', password: 'la clave de otra persona' },
      recursos.nuevaIp(),
    );
    expect(registro.statusCode).toBe(200);
    const antes = await leerEstado();
    expect(antes.usuarios).toMatchObject([{ rol: 'estudiante', esDemo: false }]);

    const error: unknown = await cargarDatosIniciales(crearConfig(), temporal.conexion).then(
      () => undefined,
      (motivo: unknown) => motivo,
    );

    // Tampoco quedan el estudiante ni las bibliotecas, que se crean antes.
    expect(await leerEstado()).toEqual(antes);
    expect(error).toBeInstanceOf(ErrorDatosIniciales);
    // El motivo exacto: esta cuenta tampoco tiene el rol, y ese otro error daría un falso verde.
    expect(error).toMatchObject({ message: expect.stringContaining('no es de demo') });
  });

  test('D-F01-11: con una cuenta de demo que tiene otro rol, falla sin cambiar nada', async () => {
    await cargarDatosIniciales(crearConfig(), temporal.conexion);
    await temporal.conexion.bd
      .update(user)
      .set({ rol: 'administrador' })
      .where(eq(user.email, EMAIL_ESTUDIANTE));
    const antes = await leerEstado();

    await expect(
      cargarDatosIniciales(crearConfig(CLAVE_ESTUDIANTE_NUEVA), temporal.conexion),
    ).rejects.toMatchObject({
      name: 'ErrorDatosIniciales',
      message: expect.stringContaining('no tiene el rol'),
    });

    expect(await leerEstado()).toEqual(antes);
  });

  test('D-F01-11: una ejecución interrumpida no deja nada a medias y la siguiente termina bien', async () => {
    await conFalloEnLaUltimaAsignacion(async () => {
      await expect(cargarDatosIniciales(crearConfig(), temporal.conexion)).rejects.toThrow();
      expect(await leerEstado()).toEqual(ESTADO_VACIO);
    });

    await cargarDatosIniciales(crearConfig(), temporal.conexion);
    const estado = await leerEstado();
    expect(estado.usuarios.map(({ esDemo }) => esDemo)).toEqual([true, true]);
    expect(estado.asignaciones).toHaveLength(2);
  });

  test('D-F01-11: con la clave cambiada, entra la nueva y no la antigua, y se cierran sus sesiones', async () => {
    await cargarDatosIniciales(crearConfig(), temporal.conexion);
    const { app } = recursos.crearAppDePrueba(crearConfig());
    const ip = recursos.nuevaIp();
    const conAntigua = await iniciarSesion(app, EMAIL_ESTUDIANTE, CLAVE_ESTUDIANTE, ip);
    const conAdministrador = await iniciarSesion(app, EMAIL_ADMINISTRADOR, CLAVE_ADMINISTRADOR, ip);
    expect(conAntigua.statusCode).toBe(200);
    expect(conAdministrador.statusCode).toBe(200);
    expect(await obtenerSesion(app, obtenerCookieSesion(conAntigua), ip)).not.toBeNull();

    const acciones = await cargarDatosIniciales(
      crearConfig(CLAVE_ESTUDIANTE_NUEVA),
      temporal.conexion,
    );

    expect(acciones).toEqual(['clave de demo actualizada: estudiante']);
    expect(await obtenerSesion(app, obtenerCookieSesion(conAntigua), ip)).toBeNull();
    // La otra cuenta, cuya clave no cambia, conserva su sesión.
    expect(await obtenerSesion(app, obtenerCookieSesion(conAdministrador), ip)).not.toBeNull();
    expect((await iniciarSesion(app, EMAIL_ESTUDIANTE, CLAVE_ESTUDIANTE, ip)).statusCode).toBe(401);
    expect(
      (await iniciarSesion(app, EMAIL_ESTUDIANTE, CLAVE_ESTUDIANTE_NUEVA, ip)).statusCode,
    ).toBe(200);
  });

  test('D-F01-11: tras cambiar una clave, la segunda ejecución no cambia nada ni cierra sesiones', async () => {
    await cargarDatosIniciales(crearConfig(), temporal.conexion);
    const config = crearConfig(CLAVE_ESTUDIANTE_NUEVA);
    expect(await cargarDatosIniciales(config, temporal.conexion)).toEqual([
      'clave de demo actualizada: estudiante',
    ]);
    const { app } = recursos.crearAppDePrueba(config);
    const inicio = await iniciarSesion(
      app,
      EMAIL_ESTUDIANTE,
      CLAVE_ESTUDIANTE_NUEVA,
      recursos.nuevaIp(),
    );
    expect(inicio.statusCode).toBe(200);
    const antes = await leerEstado();
    expect(antes.sesiones).toHaveLength(1);

    expect(await cargarDatosIniciales(config, temporal.conexion)).toEqual([]);

    expect(await leerEstado()).toEqual(antes);
  });
});

/** Ejecuta el script como proceso real. Estas variables tienen prioridad sobre el .env (D-F00-13). */
async function ejecutarScript(claves: { estudiante: string; administrador: string }) {
  const proceso = spawn(process.execPath, [RUTA_SCRIPT], {
    env: {
      ...process.env,
      DATABASE_URL: temporal.urlBd,
      BETTER_AUTH_SECRET: crearConfig().secretoAuth,
      MODO_DEMO: 'false',
      CLAVE_DEMO_ESTUDIANTE: claves.estudiante,
      CLAVE_DEMO_ADMINISTRADOR: claves.administrador,
    },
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

async function obtenerHash(email: string): Promise<string> {
  const [fila] = await temporal.conexion.bd
    .select({ hash: account.password })
    .from(account)
    .innerJoin(user, eq(user.id, account.userId))
    .where(eq(user.email, email));
  if (fila === undefined || fila.hash === null) throw new Error(`${email} no tiene contraseña`);
  return fila.hash;
}

/**
 * La salida contiene **primero** lo que se esperaba (una salida vacía no demuestra nada) y después ninguna clave de estos
 * tests ni ningún hash guardado.
 */
async function comprobarSalida(salida: string, esperados: readonly string[]): Promise<void> {
  for (const esperado of esperados) expect(salida).toContain(esperado);
  const { credenciales } = await leerEstado();
  for (const secreto of [
    CLAVE_ESTUDIANTE,
    CLAVE_ESTUDIANTE_NUEVA,
    CLAVE_ADMINISTRADOR,
    ...credenciales.map(({ password }) => password ?? ''),
  ]) {
    expect(secreto).not.toBe('');
    expect(salida).not.toContain(secreto);
  }
}

describe('script bd:datos-iniciales', { timeout: LIMITE_MS }, () => {
  test('RNF-F01-05: al crear las cuentas y al cambiar una clave, dice lo que ha hecho sin mostrar claves', async () => {
    const primera = await ejecutarScript({
      estudiante: CLAVE_ESTUDIANTE,
      administrador: CLAVE_ADMINISTRADOR,
    });
    expect(primera.codigo).toBe(0);
    await comprobarSalida(primera.salida, [
      ...CUENTAS_DEMO.map(({ rol }) => `cuenta de demo creada: ${rol}`),
      'datos iniciales cargados',
    ]);
    // El proceso ha usado las claves que se buscan en la salida.
    for (const [email, password] of [
      [EMAIL_ESTUDIANTE, CLAVE_ESTUDIANTE],
      [EMAIL_ADMINISTRADOR, CLAVE_ADMINISTRADOR],
    ] as const) {
      expect(await verifyPassword({ hash: await obtenerHash(email), password })).toBe(true);
    }

    const segunda = await ejecutarScript({
      estudiante: CLAVE_ESTUDIANTE_NUEVA,
      administrador: CLAVE_ADMINISTRADOR,
    });
    expect(segunda.codigo).toBe(0);
    await comprobarSalida(segunda.salida, [
      'clave de demo actualizada: estudiante',
      'datos iniciales cargados',
    ]);
    const hash = await obtenerHash(EMAIL_ESTUDIANTE);
    expect(await verifyPassword({ hash, password: CLAVE_ESTUDIANTE_NUEVA })).toBe(true);
  });

  test('D-F01-11: sin una clave, también con MODO_DEMO=false, termina con código 1 y nombra su variable', async () => {
    const { codigo, salida } = await ejecutarScript({
      estudiante: CLAVE_ESTUDIANTE,
      administrador: '',
    });

    expect(codigo).toBe(1);
    await comprobarSalida(salida, ['CLAVE_DEMO_ADMINISTRADOR']);
    expect(salida).not.toContain('CLAVE_DEMO_ESTUDIANTE');
    expect(await leerEstado()).toEqual(ESTADO_VACIO);
  });

  test('D-F01-11: con el email ocupado, termina con código 1 y dice cuál es', async () => {
    const { app } = recursos.crearAppDePrueba(crearConfig());
    await registrar(
      app,
      { email: EMAIL_ESTUDIANTE, name: 'Otra persona', password: 'la clave de otra persona' },
      recursos.nuevaIp(),
    );

    const { codigo, salida } = await ejecutarScript({
      estudiante: CLAVE_ESTUDIANTE,
      administrador: CLAVE_ADMINISTRADOR,
    });

    expect(codigo).toBe(1);
    await comprobarSalida(salida, [EMAIL_ESTUDIANTE]);
  });

  test('D-F00-23: sin las claves de demo, dice de dónde copiarlas', async () => {
    const { codigo, salida } = await ejecutarScript({ estudiante: '', administrador: '' });

    expect(codigo).toBe(1);
    expect(salida).toBe(
      'Configuración no válida. Revisa estas variables de entorno: ' +
        'CLAVE_DEMO_ESTUDIANTE, CLAVE_DEMO_ADMINISTRADOR. ' +
        'En local, compara tu .env con .env.example y copia las variables que falten.\n',
    );
  });

  test('D-F00-23: con los demás fallos, remite a los problemas frecuentes del README', async () => {
    const claves = { estudiante: CLAVE_ESTUDIANTE, administrador: CLAVE_ADMINISTRADOR };
    const ayuda = 'En local, mira «Problemas frecuentes» en el README.\n';
    await conFalloEnLaUltimaAsignacion(async () => {
      const { codigo, salida } = await ejecutarScript(claves);
      expect(codigo).toBe(1);
      expect(salida).toBe(
        'No se han podido cargar los datos iniciales: ' +
          `DrizzleQueryError ← DatabaseError (P0001). ${ayuda}`,
      );
    });

    const { app } = recursos.crearAppDePrueba(crearConfig());
    await registrar(
      app,
      { email: EMAIL_ESTUDIANTE, name: 'Otra persona', password: 'la clave de otra persona' },
      recursos.nuevaIp(),
    );
    const { codigo, salida } = await ejecutarScript(claves);
    expect(codigo).toBe(1);
    expect(salida).toBe(
      `Ya existe una cuenta con el email ${EMAIL_ESTUDIANTE} que no es de demo. ` +
        `No se ha cambiado nada. ${ayuda}`,
    );
  });

  test.each([
    [
      'con código, lo muestra',
      new APIError('UNPROCESSABLE_ENTITY', { code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL' }),
      'APIError (USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL)',
    ],
    ['sin código, muestra el número HTTP', new APIError('TOO_MANY_REQUESTS'), 'APIError (429)'],
    [
      'con texto libre en lugar del código, muestra el número HTTP',
      new APIError('BAD_REQUEST', { code: 'ana@ejemplo.es ya existe' }),
      'APIError (400)',
    ],
  ])('D-F00-23: de un error de Better Auth %s', (_caso, error, causa) => {
    expect(describirFallo(error)).toBe(
      `No se han podido cargar los datos iniciales: ${causa}. ` +
        'En local, mira «Problemas frecuentes» en el README.',
    );
  });

  test('RNF-F01-05: de un error no previsto solo muestra el nombre y el código', async () => {
    await conFalloEnLaUltimaAsignacion(async () => {
      const { codigo, salida } = await ejecutarScript({
        estudiante: CLAVE_ESTUDIANTE,
        administrador: CLAVE_ADMINISTRADOR,
      });

      expect(codigo).toBe(1);
      await comprobarSalida(salida, ['No se han podido cargar los datos iniciales', 'P0001']);
      // Ni el mensaje de PostgreSQL ni la consulta de Drizzle, que lleva los parámetros.
      expect(salida).not.toContain('fallo de prueba');
      expect(salida).not.toContain('insert into');
    });
  });
});
