import { randomUUID } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { cargarDatosIniciales } from '../../bd/datos-iniciales.ts';
import { biblioteca, horarioDia, puesto, restablecimientoDemo, sala } from '../../bd/esquema.ts';
import {
  asignarBiblioteca,
  crearRecursosDePrueba,
  HORA_MS,
  iniciarSesion,
  MINUTO_MS,
  obtenerCookieSesion,
  registrarAdministrador,
} from '../../pruebas/auth-de-prueba.ts';
import { type BdTemporal, crearBdTemporal } from '../../pruebas/bd-temporal.ts';
import { conTransaccionAbierta, LIMITE_CON_BLOQUEO_MS } from '../../pruebas/bloqueos.ts';
import { abrirDia, crearSala } from '../../pruebas/catalogo-de-prueba.ts';
import { crearConfigDePrueba, ORIGEN_WEB } from '../../pruebas/config-de-prueba.ts';
import { RUTA_ADMINISTRACION } from './ruta.ts';

const EMAIL_ADMINISTRADOR = 'administrador@sitiolibre.example';
/** Valores de prueba, no son secretos. */
const CLAVE_ESTUDIANTE = 'clave de prueba del estudiante';
const CLAVE_ADMINISTRADOR = 'clave de prueba del administrador';
/** Margen para crear y borrar la BD temporal. */
const LIMITE_MS = 30_000;
/** Un segundo antes de que se cumpla la hora. */
const CASI_UNA_HORA_MS = HORA_MS - 1000;
/** Un restablecimiento inserta las dos salas de Central y las dos de Norte. */
const SALAS_POR_RESTABLECIMIENTO = 4;

/** Retiene la fila de `restablecimiento_demo`: detiene a quien la bloquea, y no a quien solo la lee. */
const RETENER_FILA = { texto: 'select 1 from restablecimiento_demo for update' };

/** Todos los tests de este archivo usan esta BD: en modo demo, la API restablece bibliotecas de verdad. */
let temporal: BdTemporal;
const recursos = crearRecursosDePrueba();

beforeAll(async () => {
  temporal = await crearBdTemporal();
  // Cuenta las salas insertadas: una segunda carga del catálogo dejaría los mismos datos y no se vería de otra forma.
  const { bd } = temporal.conexion;
  await bd.execute(sql`create table sala_insertada (id uuid)`);
  await bd.execute(sql`create function anotar_sala() returns trigger language plpgsql as $$
    begin
      insert into sala_insertada values (new.id);
      return new;
    end $$`);
  await bd.execute(sql`create trigger anotar_sala after insert on sala
    for each row execute function anotar_sala()`);
}, LIMITE_MS);

beforeEach(async () => {
  await temporal.vaciar();
  // `vaciar` no toca esta tabla.
  await guardarPrimerCambio(null);
  await cargarDatosIniciales(crearConfig(true), temporal.conexion);
  await temporal.conexion.bd.execute(sql`truncate table sala_insertada`);
});

afterEach(async () => {
  await recursos.limpiar(temporal.conexion);
});

afterAll(async () => {
  await temporal.eliminar();
}, LIMITE_MS);

function crearConfig(esModoDemo: boolean) {
  return crearConfigDePrueba({
    urlBd: temporal.urlBd,
    esModoDemo,
    claveDemoEstudiante: CLAVE_ESTUDIANTE,
    claveDemoAdministrador: CLAVE_ADMINISTRADOR,
  });
}

/** Reloj de la API (D-F02-08): solo avanza cuando el test lo pide. Su inicio está lejos de la hora real a propósito. */
function crearReloj() {
  const inicio = Date.parse('2025-03-10T10:00:00.000Z');
  let actual = inicio;
  return {
    ahora: () => new Date(actual),
    /** Sitúa el reloj `ms` milisegundos después de las 10:00. */
    fijar(ms: number) {
      actual = inicio + ms;
    },
  };
}

type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type Enviar = (metodo: Metodo, ruta: string, cuerpo?: object) => Promise<LightMyRequestResponse>;

/** Función que envía peticiones a `/api/administracion/bibliotecas` con una sesión. */
function crearEnviar(app: FastifyInstance, cookie: string): Enviar {
  // `async` a propósito: `inject` no envía nada hasta que alguien espera su resultado.
  return async (metodo, ruta, cuerpo) =>
    app.inject({
      method: metodo,
      url: `${RUTA_ADMINISTRACION}/bibliotecas${ruta}`,
      headers: { cookie, origin: ORIGEN_WEB },
      ...(cuerpo === undefined ? {} : { payload: cuerpo }),
    });
}

/** App con el reloj inyectado, a las 10:00, y la sesión iniciada con la cuenta de demo de administrador. */
async function entrar({ esModoDemo = true }: { esModoDemo?: boolean } = {}) {
  const reloj = crearReloj();
  const { app } = recursos.crearAppDePrueba(crearConfig(esModoDemo), { ahora: reloj.ahora });
  const inicio = await iniciarSesion(
    app,
    EMAIL_ADMINISTRADOR,
    CLAVE_ADMINISTRADOR,
    recursos.nuevaIp(),
  );
  expect(inicio.statusCode, 'inicio de sesión').toBe(200);
  return { app, reloj, enviar: crearEnviar(app, obtenerCookieSesion(inicio)) };
}

async function obtenerPrimerCambio(): Promise<Date | null> {
  const [fila] = await temporal.conexion.bd.select().from(restablecimientoDemo);
  if (fila === undefined) throw new Error('falta la fila de restablecimiento_demo');
  return fila.primerCambio;
}

async function guardarPrimerCambio(primerCambio: Date | null): Promise<void> {
  await temporal.conexion.bd.update(restablecimientoDemo).set({ primerCambio });
}

async function contarSalasInsertadas(): Promise<number> {
  const { rows } = await temporal.conexion.bd.execute<{ cantidad: number }>(
    sql`select count(*)::int as cantidad from sala_insertada`,
  );
  return rows[0]?.cantidad ?? 0;
}

async function obtenerIdBiblioteca(nombre: string): Promise<string> {
  const [fila] = await temporal.conexion.bd
    .select({ id: biblioteca.id })
    .from(biblioteca)
    .where(eq(biblioteca.nombre, nombre));
  if (fila === undefined) throw new Error(`no existe la biblioteca ${nombre}`);
  return fila.id;
}

/** Ruta de una sala, por el nombre de su biblioteca y el suyo. */
async function obtenerRutaSala(nombreBiblioteca: string, nombre: string): Promise<string> {
  const bibliotecaId = await obtenerIdBiblioteca(nombreBiblioteca);
  const [fila] = await temporal.conexion.bd
    .select({ id: sala.id })
    .from(sala)
    .where(and(eq(sala.bibliotecaId, bibliotecaId), eq(sala.nombre, nombre)));
  if (fila === undefined) throw new Error(`no existe la sala ${nombre}`);
  return `/${bibliotecaId}/salas/${fila.id}`;
}

/** Ruta de un puesto de una sala, dada la ruta de la sala. */
async function obtenerRutaPuesto(rutaSala: string, fila: string, numero: number): Promise<string> {
  const [encontrado] = await temporal.conexion.bd
    .select({ id: puesto.id })
    .from(puesto)
    .where(
      and(
        eq(puesto.salaId, rutaSala.split('/').at(-1) ?? ''),
        eq(puesto.fila, fila),
        eq(puesto.numero, numero),
      ),
    );
  if (encontrado === undefined) throw new Error(`no existe el puesto ${fila} ${numero}`);
  return `${rutaSala}/puestos/${encontrado.id}`;
}

/**
 * El catálogo entero de todas las bibliotecas, sin los id: un restablecimiento crea otros. Una sala sin puestos aparece
 * con una fila de puesto a nulo.
 */
async function leerCatalogo() {
  const { bd } = temporal.conexion;
  return {
    horario: await bd
      .select({
        biblioteca: biblioteca.nombre,
        dia: horarioDia.dia,
        apertura: horarioDia.horaApertura,
        cierre: horarioDia.horaCierre,
      })
      .from(horarioDia)
      .innerJoin(biblioteca, eq(biblioteca.id, horarioDia.bibliotecaId))
      .orderBy(biblioteca.nombre, horarioDia.dia),
    puestos: await bd
      .select({
        biblioteca: biblioteca.nombre,
        sala: sala.nombre,
        fila: puesto.fila,
        numero: puesto.numero,
        habilitado: puesto.habilitado,
      })
      .from(sala)
      .innerJoin(biblioteca, eq(biblioteca.id, sala.bibliotecaId))
      .leftJoin(puesto, eq(puesto.salaId, sala.id))
      .orderBy(biblioteca.nombre, sala.nombre, puesto.fila, puesto.numero),
  };
}

/** Las filas tal como están guardadas, con sus id: para comprobar que ni siquiera se han vuelto a crear. */
async function leerFilas(bibliotecaIds: string[]) {
  const { bd } = temporal.conexion;
  return {
    horario: await bd
      .select()
      .from(horarioDia)
      .where(inArray(horarioDia.bibliotecaId, bibliotecaIds))
      .orderBy(horarioDia.bibliotecaId, horarioDia.dia),
    salas: await bd
      .select()
      .from(sala)
      .where(inArray(sala.bibliotecaId, bibliotecaIds))
      .orderBy(sala.id),
    puestos: await bd
      .select({ puesto })
      .from(puesto)
      .innerJoin(sala, eq(sala.id, puesto.salaId))
      .where(inArray(sala.bibliotecaId, bibliotecaIds))
      .orderBy(puesto.id),
  };
}

function listarNombresSalas(respuesta: LightMyRequestResponse): string[] {
  return respuesta.json<{ salas: { nombre: string }[] }>().salas.map(({ nombre }) => nombre);
}

/** Elimina la "Sala silenciosa" de Central: el primer cambio de muchos tests. No inserta ninguna sala. */
async function hacerPrimerCambio(enviar: Enviar): Promise<void> {
  const respuesta = await enviar('DELETE', await obtenerRutaSala('Central', 'Sala silenciosa'));
  expect(respuesta.statusCode, 'primer cambio').toBe(204);
}

/** Las diez operaciones de la administración, las siete que cambian datos sobre Central. Todas deben terminar bien. */
async function realizarOperaciones(enviar: Enviar): Promise<void> {
  const central = await obtenerIdBiblioteca('Central');
  const silenciosa = await obtenerRutaSala('Central', 'Sala silenciosa');
  const comprobar = async (esperado: number, ...peticion: Parameters<Enviar>) => {
    const respuesta = await enviar(...peticion);
    expect(respuesta.statusCode, peticion.slice(0, 2).join(' ')).toBe(esperado);
    return respuesta;
  };

  await comprobar(200, 'GET', '');
  await comprobar(200, 'GET', `/${central}`);
  await comprobar(200, 'GET', silenciosa);
  await comprobar(204, 'PUT', `/${central}/horario`, [
    { dia: 2, apertura: '10:00', cierre: '12:30' },
  ]);
  const creada = await comprobar(201, 'POST', `/${central}/salas`, { nombre: 'Sala Azul' });
  const nueva = `/${central}/salas/${creada.json<{ id: string }>().id}`;
  await comprobar(204, 'PATCH', nueva, { nombre: 'Sala Verde' });
  await comprobar(201, 'POST', `${nueva}/puestos`, { fila: 'A', primero: 1, ultimo: 3 });
  await comprobar(204, 'PATCH', await obtenerRutaPuesto(nueva, 'A', 1), { habilitado: false });
  await comprobar(204, 'DELETE', await obtenerRutaPuesto(nueva, 'A', 2));
  await comprobar(204, 'DELETE', silenciosa);
}

describe('RF-F02-07 · el catálogo de demo se puede modificar y se restablece', () => {
  test('CA-F02-07.2: con la cuenta de demo, los siete cambios se guardan', async () => {
    const { enviar } = await entrar();
    const inicial = await leerCatalogo();

    await realizarOperaciones(enviar);

    const verde = { biblioteca: 'Central', sala: 'Sala Verde', fila: 'A' };
    const modificado = await leerCatalogo();
    expect(modificado.horario).toEqual([
      { biblioteca: 'Central', dia: 2, apertura: '10:00:00', cierre: '12:30:00' },
      ...inicial.horario.filter((dia) => dia.biblioteca !== 'Central'),
    ]);
    expect(modificado.puestos.filter((fila) => fila.sala === 'Sala Verde')).toEqual([
      { ...verde, numero: 1, habilitado: false },
      { ...verde, numero: 3, habilitado: true },
    ]);
    expect(modificado.puestos.filter((fila) => fila.sala !== 'Sala Verde')).toEqual(
      inicial.puestos.filter((fila) => fila.sala !== 'Sala silenciosa'),
    );
  });

  test('CA-F02-07.3: dos cambios, a las 10:00 y a las 10:50, siguen a las 10:59:59 y desaparecen a las 11:00', async () => {
    const { enviar, reloj } = await entrar();
    const inicial = await leerCatalogo();
    const central = await obtenerIdBiblioteca('Central');
    const norte = await obtenerIdBiblioteca('Norte');
    for (const nombre of ['Sala de lectura', 'Sala silenciosa']) {
      expect((await enviar('DELETE', await obtenerRutaSala('Central', nombre))).statusCode).toBe(
        204,
      );
    }
    const primerCambio = reloj.ahora();
    reloj.fijar(50 * MINUTO_MS);
    // También el horario: el restablecimiento no es solo de las salas.
    expect((await enviar('PUT', `/${central}/horario`, [])).statusCode).toBe(204);
    expect((await enviar('POST', `/${norte}/salas`, { nombre: 'Sala Azul' })).statusCode).toBe(201);
    const modificado = await leerCatalogo();
    expect(modificado).not.toEqual(inicial);
    // Los cambios de las 10:50 no alargan el plazo.
    expect(await obtenerPrimerCambio()).toEqual(primerCambio);

    reloj.fijar(CASI_UNA_HORA_MS);
    expect((await enviar('GET', `/${central}`)).json()).toMatchObject({ salas: [], horario: [] });
    expect(listarNombresSalas(await enviar('GET', `/${norte}`))).toContain('Sala Azul');
    expect(await leerCatalogo()).toEqual(modificado);

    reloj.fijar(HORA_MS);
    expect(listarNombresSalas(await enviar('GET', `/${central}`))).toEqual([
      'Sala de lectura',
      'Sala silenciosa',
    ]);
    expect(listarNombresSalas(await enviar('GET', `/${norte}`))).toEqual([
      'Altillo',
      'Sala de estudio',
    ]);
    expect(await leerCatalogo()).toEqual(inicial);
    expect(await obtenerPrimerCambio()).toBeNull();
  });

  test.each([
    ['la lista de bibliotecas', 'lista', 200],
    ['una biblioteca', 'biblioteca', 200],
    // Sus salas son otras después de restablecer (spec, §6).
    ['una sala', 'sala', 404],
  ] as const)('CA-F02-07.3: pasada la hora, pedir %s restablece', async (_titulo, tipo, codigo) => {
    const { enviar, reloj } = await entrar();
    const inicial = await leerCatalogo();
    const rutas = {
      lista: '',
      biblioteca: `/${await obtenerIdBiblioteca('Norte')}`,
      sala: await obtenerRutaSala('Norte', 'Altillo'),
    };
    await hacerPrimerCambio(enviar);
    expect(await leerCatalogo()).not.toEqual(inicial);

    reloj.fijar(HORA_MS);
    expect((await enviar('GET', rutas[tipo])).statusCode).toBe(codigo);

    expect(await leerCatalogo()).toEqual(inicial);
  });

  test('CA-F02-07.3: un cambio pasada la hora se guarda sobre el catálogo inicial y empieza una hora nueva', async () => {
    const { enviar, reloj } = await entrar();
    const inicial = await leerCatalogo();
    const norte = await obtenerIdBiblioteca('Norte');
    await hacerPrimerCambio(enviar);

    reloj.fijar(HORA_MS);
    expect((await enviar('POST', `/${norte}/salas`, { nombre: 'Sala Azul' })).statusCode).toBe(201);

    const conAzul = await leerCatalogo();
    expect(conAzul.puestos.filter((fila) => fila.sala === 'Sala Azul')).toHaveLength(1);
    expect({
      ...conAzul,
      puestos: conAzul.puestos.filter((fila) => fila.sala !== 'Sala Azul'),
    }).toEqual(inicial);
    expect(await obtenerPrimerCambio()).toEqual(reloj.ahora());

    reloj.fijar(HORA_MS + CASI_UNA_HORA_MS);
    await enviar('GET', '');
    expect(await leerCatalogo()).toEqual(conAzul);

    reloj.fijar(2 * HORA_MS);
    await enviar('GET', '');
    expect(await leerCatalogo()).toEqual(inicial);
  });

  test('CA-F02-07.3: no toca la biblioteca de otro administrador ni una sin catálogo inicial', async () => {
    const { conexion } = temporal;
    const { app, enviar, reloj } = await entrar();
    const inicial = await leerCatalogo();
    // "Sur" sí tiene catálogo inicial, pero no es del administrador de demo.
    const sur = await obtenerIdBiblioteca('Sur');
    const otro = await registrarAdministrador(app, conexion, recursos, recursos.nuevaIp());
    await asignarBiblioteca(conexion, otro.id, sur);
    const enviarOtro = crearEnviar(app, otro.cookie);
    expect((await enviarOtro('POST', `/${sur}/salas`, { nombre: 'Sala Azul' })).statusCode).toBe(
      201,
    );
    // "Ajena" sí es del administrador de demo, pero no está en los datos iniciales (D-F02-20).
    const ajena = await recursos.crearBiblioteca(conexion, 'Ajena');
    const { rows } = await conexion.bd.execute<{ id: string }>(
      sql`select id from "user" where email = ${EMAIL_ADMINISTRADOR}`,
    );
    await asignarBiblioteca(conexion, rows[0]?.id ?? '', ajena.id);
    await abrirDia(conexion, ajena.id, 1, '08:00', '21:00');
    await crearSala(conexion, ajena.id, 'Sala Azul', [{ fila: 'A', numero: 1 }]);
    await hacerPrimerCambio(enviar);
    const antes = await leerFilas([sur, ajena.id]);
    expect(antes.salas).toHaveLength(3);

    reloj.fijar(HORA_MS);
    await enviar('GET', '');

    expect(await leerFilas([sur, ajena.id])).toEqual(antes);
    // Control: las de la demo sí se han restablecido.
    const esDeDemo = (fila: { biblioteca: string }) =>
      ['Central', 'Norte'].includes(fila.biblioteca);
    const final = await leerCatalogo();
    expect(final.puestos.filter(esDeDemo)).toEqual(inicial.puestos.filter(esDeDemo));
    expect(await obtenerPrimerCambio()).toBeNull();
  });
});

describe('RF-F02-07 · qué cuenta como primer cambio', () => {
  test('D-F02-08: la hora anotada es la del reloj de la API, no la de la base de datos', async () => {
    const { enviar, reloj } = await entrar();
    reloj.fijar(7 * MINUTO_MS);

    await hacerPrimerCambio(enviar);

    expect(await obtenerPrimerCambio()).toEqual(new Date('2025-03-10T10:07:00.000Z'));
  });

  test('RF-F02-07 (C-04): deshabilitar un puesto ya deshabilitado también empieza la hora', async () => {
    const { enviar, reloj } = await entrar();
    const inicial = await leerCatalogo();
    const lectura = await obtenerRutaSala('Central', 'Sala de lectura');
    const ruta = await obtenerRutaPuesto(lectura, 'B', 7);

    expect((await enviar('PATCH', ruta, { habilitado: false })).statusCode).toBe(204);

    // Control: no ha cambiado nada, así que solo puede haber contado por terminar bien.
    expect(await leerCatalogo()).toEqual(inicial);
    expect(await obtenerPrimerCambio()).toEqual(reloj.ahora());
  });

  test.each([
    [400, 'POST', '', { nombre: '' }],
    [404, 'DELETE', `/${randomUUID()}`, undefined],
    [409, 'POST', '', { nombre: 'sala de lectura' }],
  ] as const)(
    'D-F02-06: un cambio rechazado con %i no empieza la hora',
    async (codigo, metodo, final, cuerpo) => {
      const { enviar, reloj } = await entrar();
      const inicial = await leerCatalogo();
      const salas = `/${await obtenerIdBiblioteca('Central')}/salas`;

      expect((await enviar(metodo, `${salas}${final}`, cuerpo)).statusCode).toBe(codigo);

      expect(await obtenerPrimerCambio()).toBeNull();
      expect(await leerCatalogo()).toEqual(inicial);
      // Control: uno que termina bien sí la empieza.
      expect((await enviar('POST', salas, { nombre: 'Sala Azul' })).statusCode).toBe(201);
      expect(await obtenerPrimerCambio()).toEqual(reloj.ahora());
    },
  );
});

const TITULO_SIMULTANEIDAD = 'RNF-F02-03 · peticiones simultáneas en la demo (D-F02-20)';

// Todos los tests del grupo retienen algo desde otra transacción.
describe(TITULO_SIMULTANEIDAD, { timeout: LIMITE_CON_BLOQUEO_MS }, () => {
  test('D-F02-20: dos consultas a la vez, pasada la hora, restablecen una sola vez', async () => {
    const { enviar, reloj } = await entrar();
    const inicial = await leerCatalogo();
    await hacerPrimerCambio(enviar);
    reloj.fijar(HORA_MS);

    const { enviadas } = await conTransaccionAbierta(
      temporal.conexion,
      [RETENER_FILA],
      async (abierta) => {
        const peticiones = [enviar('GET', ''), enviar('GET', '')];
        await abierta.esperarDetenidas(2);
        return { enviadas: peticiones };
      },
    );

    const respuestas = await Promise.all(enviadas);
    expect(respuestas.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    expect(await contarSalasInsertadas()).toBe(SALAS_POR_RESTABLECIMIENTO);
    expect(await leerCatalogo()).toEqual(inicial);
  });

  test('D-F02-20: un cambio a medias cuando se cumple la hora termina entero, y después desaparece entero', async () => {
    const { enviar, reloj } = await entrar();
    const inicial = await leerCatalogo();
    const central = await obtenerIdBiblioteca('Central');
    const lectura = await obtenerRutaSala('Central', 'Sala de lectura');
    await hacerPrimerCambio(enviar);
    reloj.fijar(CASI_UNA_HORA_MS);

    // Con la sala retenida, el cambio ya tiene la biblioteca y la fila, y se detiene al guardar el nombre.
    const retenerSala = {
      texto: 'select 1 from sala where id = $1 for update',
      parametros: [lectura.split('/').at(-1)],
    };
    const { cambio, consulta } = await conTransaccionAbierta(
      temporal.conexion,
      [retenerSala],
      async (abierta) => {
        const renombrada = enviar('PATCH', lectura, { nombre: 'Sala Azul' });
        await abierta.esperarDetenidas(1);
        reloj.fijar(HORA_MS);
        const pedida = enviar('GET', `/${central}`);
        await abierta.esperarDetenidas(2);
        // Nadie ha restablecido todavía: la consulta espera a que termine el cambio.
        expect(await contarSalasInsertadas()).toBe(0);
        return { cambio: renombrada, consulta: pedida };
      },
    );

    expect((await cambio).statusCode).toBe(204);
    expect(listarNombresSalas(await consulta)).toEqual(['Sala de lectura', 'Sala silenciosa']);
    expect(await leerCatalogo()).toEqual(inicial);
    expect(await contarSalasInsertadas()).toBe(SALAS_POR_RESTABLECIMIENTO);
    expect(await obtenerPrimerCambio()).toBeNull();
  });

  test('D-F02-20: dos cambios que esperan cuando se cumple la hora se guardan enteros sobre el catálogo inicial', async () => {
    const { enviar, reloj } = await entrar();
    const inicial = await leerCatalogo();
    const central = await obtenerIdBiblioteca('Central');
    const norte = await obtenerIdBiblioteca('Norte');
    await hacerPrimerCambio(enviar);
    reloj.fijar(CASI_UNA_HORA_MS);

    // Cada uno tiene ya su biblioteca y espera la fila: el que restablece toca también la biblioteca del otro.
    const { enviadas } = await conTransaccionAbierta(
      temporal.conexion,
      [RETENER_FILA],
      async (abierta) => {
        const peticiones = [central, norte].map((id) =>
          enviar('POST', `/${id}/salas`, { nombre: 'Sala Azul' }),
        );
        await abierta.esperarDetenidas(2);
        reloj.fijar(HORA_MS);
        return { enviadas: peticiones };
      },
    );

    const respuestas = await Promise.all(enviadas);
    expect(respuestas.map(({ statusCode }) => statusCode)).toEqual([201, 201]);
    const final = await leerCatalogo();
    const azules = final.puestos.filter((fila) => fila.sala === 'Sala Azul');
    expect(azules.map((fila) => fila.biblioteca)).toEqual(['Central', 'Norte']);
    expect({
      ...final,
      puestos: final.puestos.filter((fila) => fila.sala !== 'Sala Azul'),
    }).toEqual(inicial);
    expect(await contarSalasInsertadas()).toBe(SALAS_POR_RESTABLECIMIENTO + 2);
    // Empieza una hora nueva.
    expect(await obtenerPrimerCambio()).toEqual(reloj.ahora());
  });

  test('D-F02-20: si la sala del cambio desaparece al cumplirse la hora, responde 404 y la siguiente petición restablece', async () => {
    const { enviar, reloj } = await entrar();
    const inicial = await leerCatalogo();
    const lectura = await obtenerRutaSala('Central', 'Sala de lectura');
    await hacerPrimerCambio(enviar);
    const primerCambio = reloj.ahora();
    reloj.fijar(CASI_UNA_HORA_MS);

    const { enviada } = await conTransaccionAbierta(
      temporal.conexion,
      [RETENER_FILA],
      async (abierta) => {
        const peticion = enviar('PATCH', lectura, { nombre: 'Sala Azul' });
        await abierta.esperarDetenidas(1);
        reloj.fijar(HORA_MS);
        return { enviada: peticion };
      },
    );

    expect((await enviada).statusCode).toBe(404);
    // El rechazo ha deshecho toda su transacción: la hora sigue vencida.
    expect(await obtenerPrimerCambio()).toEqual(primerCambio);

    expect((await enviar('GET', '')).statusCode).toBe(200);
    expect(await leerCatalogo()).toEqual(inicial);
    expect(await obtenerPrimerCambio()).toBeNull();
  });

  test.each([false, true])(
    'RF-F02-01 (C-05): con MODO_DEMO=%s, una consulta que coincide con un cambio no mezcla el horario y las salas',
    async (esModoDemo) => {
      const { enviar } = await entrar({ esModoDemo });
      const central = await obtenerIdBiblioteca('Central');
      const antes = (await enviar('GET', `/${central}`)).json<object>();
      // Control: hay horario y salas que podrían mezclarse.
      expect(antes).toMatchObject({
        horario: expect.arrayContaining([expect.anything()]),
        salas: expect.arrayContaining([expect.anything()]),
      });

      // La consulta lee la biblioteca y el horario, y se detiene en las salas, que cambian mientras espera.
      const { consulta } = await conTransaccionAbierta(
        temporal.conexion,
        [
          { texto: 'lock table sala in access exclusive mode' },
          { texto: 'delete from horario_dia where biblioteca_id = $1', parametros: [central] },
          { texto: 'delete from sala where biblioteca_id = $1', parametros: [central] },
        ],
        async (abierta) => {
          const pedida = enviar('GET', `/${central}`);
          expect(await abierta.observar(pedida)).toBe('espera');
          return { consulta: pedida };
        },
      );

      expect((await consulta).json()).toEqual(antes);
      const despues = (await enviar('GET', `/${central}`)).json<object>();
      expect(despues).toEqual({ ...antes, horario: [], salas: [] });
    },
  );
});

describe('RF-F02-07 · fuera de la demo', () => {
  test('CA-F02-07.5: sin modo demo, el catálogo modificado no se restablece aunque haya una hora vencida', async () => {
    const { enviar, reloj } = await entrar({ esModoDemo: false });
    const inicial = await leerCatalogo();
    const vencida = new Date(reloj.ahora().getTime() - 24 * HORA_MS);
    await guardarPrimerCambio(vencida);

    await hacerPrimerCambio(enviar);
    const modificado = await leerCatalogo();
    expect(modificado).not.toEqual(inicial);
    reloj.fijar(24 * HORA_MS);
    expect((await enviar('GET', '')).statusCode).toBe(200);

    expect(await leerCatalogo()).toEqual(modificado);
    expect(await contarSalasInsertadas()).toBe(0);
    expect(await obtenerPrimerCambio()).toEqual(vencida);
  });

  test(
    'CA-F02-07.5: sin modo demo, ninguna operación lee ni escribe restablecimiento_demo',
    { timeout: LIMITE_CON_BLOQUEO_MS },
    async () => {
      const sinDemo = await entrar({ esModoDemo: false });
      const conDemo = await entrar();
      const norte = await obtenerIdBiblioteca('Norte');

      // Este bloqueo detiene también a quien solo lee la tabla.
      const { enviadas } = await conTransaccionAbierta(
        temporal.conexion,
        [{ texto: 'lock table restablecimiento_demo in access exclusive mode' }],
        async (abierta) => {
          await realizarOperaciones(async (...peticion) => {
            const enviada = sinDemo.enviar(...peticion);
            expect(await abierta.observar(enviada), peticion.slice(0, 2).join(' ')).toBe(
              'responde',
            );
            return enviada;
          });

          // Control: en modo demo, una consulta y un cambio se detienen.
          const consulta = conDemo.enviar('GET', '');
          await abierta.esperarDetenidas(1);
          const cambio = conDemo.enviar('POST', `/${norte}/salas`, { nombre: 'Sala Azul' });
          await abierta.esperarDetenidas(2);
          return { enviadas: [consulta, cambio] };
        },
      );

      const respuestas = await Promise.all(enviadas);
      expect(respuestas.map(({ statusCode }) => statusCode)).toEqual([200, 201]);
    },
  );
});

describe('RF-F02-07 · la respuesta indica si es la demo', () => {
  test.each([false, true])(
    'CA-F02-07.4, CA-F02-07.5 (API): con MODO_DEMO=%s, esDemo vale lo mismo en la biblioteca y en la sala',
    async (esModoDemo) => {
      const { enviar } = await entrar({ esModoDemo });

      for (const ruta of [
        `/${await obtenerIdBiblioteca('Central')}`,
        await obtenerRutaSala('Central', 'Sala de lectura'),
      ]) {
        expect((await enviar('GET', ruta)).json(), ruta).toMatchObject({ esDemo: esModoDemo });
      }
    },
  );
});
