import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { crearConexionBd, type ConexionBd } from '../../bd/conexion.ts';
import {
  asignarBiblioteca,
  crearRecursosDePrueba,
  registrarAdministrador,
} from '../../pruebas/auth-de-prueba.ts';
import { abrirDia, crearSala } from '../../pruebas/catalogo-de-prueba.ts';
import {
  crearConfigDePrueba,
  DATOS_BIBLIOTECA,
  URL_BD_LOCAL,
} from '../../pruebas/config-de-prueba.ts';
import { RUTA_ADMINISTRACION } from './ruta.ts';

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

/** Registra a un administrador y crea una biblioteca asignada a él por cada nombre. */
async function crearAdministradorCon(app: FastifyInstance, ...nombres: string[]) {
  const administrador = await registrarAdministrador(app, conexion, recursos, nuevaIp());
  const bibliotecas = [];
  for (const nombre of nombres) {
    const creada = await recursos.crearBiblioteca(conexion, nombre);
    await asignarBiblioteca(conexion, administrador.id, creada.id);
    bibliotecas.push(creada);
  }
  return { cookie: administrador.cookie, id: administrador.id, bibliotecas };
}

/** Como `crearAdministradorCon`, con una sola biblioteca. */
async function crearAdministradorConUna(app: FastifyInstance, nombre: string) {
  const { bibliotecas, ...administrador } = await crearAdministradorCon(app, nombre);
  const [biblioteca] = bibliotecas;
  if (biblioteca === undefined) throw new Error('no se ha creado la biblioteca');
  return { ...administrador, biblioteca };
}

function pedir(app: FastifyInstance, ruta: string, cookie: string) {
  return app.inject({ method: 'GET', url: `${RUTA_BIBLIOTECAS}/${ruta}`, headers: { cookie } });
}

/** Comprueba que la respuesta es el 404 de siempre: el mismo código y el mismo cuerpo, salvo `idPeticion`. */
async function comprobarNoEncontrado(app: FastifyInstance, ruta: string, cookie: string) {
  const respuesta = await pedir(app, ruta, cookie);
  expect(respuesta.statusCode, ruta).toBe(404);
  expect(respuesta.json(), ruta).toEqual({
    error: {
      codigo: 'NO_ENCONTRADO',
      mensaje: 'Recurso no encontrado',
      idPeticion: respuesta.headers['x-request-id'],
    },
  });
}

describe('RF-F02-01 · ver una biblioteca', () => {
  test('CA-F02-01.1: devuelve sus datos, el horario por día y las salas ordenadas con las reglas del español', async () => {
    const { app } = crearAppDePrueba();
    const { cookie, biblioteca } = await crearAdministradorConUna(app, 'Central');
    // Todo desordenado a propósito. Con el orden por defecto de la BD de Docker (en_US.utf8), Ñora iría antes que Nube.
    await abrirDia(conexion, biblioteca.id, 6, '09:00', '24:00');
    await abrirDia(conexion, biblioteca.id, 1, '08:00', '21:30');
    const nora = await crearSala(conexion, biblioteca.id, 'Sala Ñora');
    const nube = await crearSala(conexion, biblioteca.id, 'Sala Nube');

    const respuesta = await pedir(app, biblioteca.id, cookie);

    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toEqual({
      ...biblioteca,
      ...DATOS_BIBLIOTECA,
      esDemo: false,
      horario: [
        { dia: 1, apertura: '08:00', cierre: '21:30' },
        { dia: 6, apertura: '09:00', cierre: '24:00' },
      ],
      salas: [
        { id: nube.id, nombre: 'Sala Nube', puestos: 0, habilitados: 0 },
        { id: nora.id, nombre: 'Sala Ñora', puestos: 0, habilitados: 0 },
      ],
    });
  });

  test('CA-F02-01.2: una sala con 12 puestos, 2 deshabilitados, tiene 12 y 10 habilitados', async () => {
    const { app } = crearAppDePrueba();
    const { cookie, biblioteca } = await crearAdministradorConUna(app, 'Central');
    const doce = Array.from({ length: 12 }, (_, posicion) => ({
      fila: 'A',
      numero: posicion + 1,
      habilitado: posicion >= 2,
    }));
    const lectura = await crearSala(conexion, biblioteca.id, 'Sala de lectura', doce);
    // Otra sala con puestos: los recuentos no se mezclan.
    const pequena = await crearSala(conexion, biblioteca.id, 'Sala pequeña', [
      { fila: 'A', numero: 1 },
    ]);

    const respuesta = await pedir(app, biblioteca.id, cookie);

    expect(respuesta.json()).toMatchObject({
      salas: [
        { id: lectura.id, puestos: 12, habilitados: 10 },
        { id: pequena.id, puestos: 1, habilitados: 1 },
      ],
    });
  });

  test('CA-F02-01.3: una biblioteca sin salas ni horario devuelve las dos listas vacías', async () => {
    const { app } = crearAppDePrueba();
    const { cookie, bibliotecas } = await crearAdministradorCon(app, 'Norte', 'Central');
    const [norte, central] = bibliotecas;
    if (norte === undefined || central === undefined) throw new Error('faltan bibliotecas');
    // Las de otra biblioteca del mismo administrador no aparecen en "Norte".
    await crearSala(conexion, central.id, 'Sala Azul');
    await abrirDia(conexion, central.id, 1, '08:00', '21:00');

    const respuesta = await pedir(app, norte.id, cookie);

    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toMatchObject({ id: norte.id, horario: [], salas: [] });
  });

  test('CA-F02-01.4: una biblioteca ajena, una inexistente y un id que no es un UUID reciben la misma respuesta', async () => {
    const { app } = crearAppDePrueba();
    const javier = await crearAdministradorConUna(app, 'Central');
    // "Ajena" es de otro administrador, no de nadie.
    const otro = await crearAdministradorConUna(app, 'Sur');

    for (const id of [otro.biblioteca.id, randomUUID(), 'abc']) {
      await comprobarNoEncontrado(app, id, javier.cookie);
    }
    // Control: "Sur" existe y su administrador la ve.
    expect((await pedir(app, otro.biblioteca.id, otro.cookie)).statusCode).toBe(200);
  });

  test('CA-F02-01.4 (sala): la sala de una biblioteca ajena, inexistente o "abc" recibe la misma respuesta', async () => {
    const { app } = crearAppDePrueba();
    const javier = await crearAdministradorConUna(app, 'Central');
    const otro = await crearAdministradorConUna(app, 'Sur');
    const salaSur = await crearSala(conexion, otro.biblioteca.id, 'Sala única');

    for (const id of [otro.biblioteca.id, randomUUID(), 'abc']) {
      await comprobarNoEncontrado(app, `${id}/salas/${salaSur.id}`, javier.cookie);
    }
    // Control: la sala existe y su administrador la ve.
    const propia = await pedir(app, `${otro.biblioteca.id}/salas/${salaSur.id}`, otro.cookie);
    expect(propia.statusCode).toBe(200);
  });
});

describe('RNF-F02-01 · cada recurso se busca con toda su ruta (D-F02-05)', () => {
  test('CA-RNF-F02-01.2: por la dirección de "Central", una sala de otra biblioteca, una inexistente y "abc" reciben la misma respuesta', async () => {
    const { app } = crearAppDePrueba();
    const { cookie, bibliotecas } = await crearAdministradorCon(app, 'Central', 'Norte');
    const [central, norte] = bibliotecas;
    if (central === undefined || norte === undefined) throw new Error('faltan bibliotecas');
    const otro = await crearAdministradorConUna(app, 'Sur');
    const salaSur = await crearSala(conexion, otro.biblioteca.id, 'Sala única');
    // También es de Javier: aquí la asignación no protege, solo buscarla con su biblioteca.
    const salaNorte = await crearSala(conexion, norte.id, 'Altillo');

    for (const idSala of [salaSur.id, salaNorte.id, randomUUID(), 'abc']) {
      await comprobarNoEncontrado(app, `${central.id}/salas/${idSala}`, cookie);
    }
    // Control: por su propia dirección, la de "Norte" sí se encuentra.
    expect((await pedir(app, `${norte.id}/salas/${salaNorte.id}`, cookie)).statusCode).toBe(200);
  });
});

describe('RF-F02-04 · ver los puestos de una sala', () => {
  test('CA-F02-04.1: devuelve los puestos por fila y, dentro de cada una, por número', async () => {
    const { app } = crearAppDePrueba();
    const { cookie, biblioteca } = await crearAdministradorConUna(app, 'Central');
    const azul = await crearSala(conexion, biblioteca.id, 'Sala Azul', [
      { fila: 'B', numero: 2 },
      { fila: 'A', numero: 10 },
      { fila: 'B', numero: 1, habilitado: false },
      { fila: 'A', numero: 2 },
    ]);
    // Los puestos de otra sala no aparecen.
    await crearSala(conexion, biblioteca.id, 'Sala Verde', [{ fila: 'A', numero: 1 }]);
    const idDe = (fila: string, numero: number) =>
      azul.puestos.find((puesto) => puesto.fila === fila && puesto.numero === numero)?.id;

    const respuesta = await pedir(app, `${biblioteca.id}/salas/${azul.id}`, cookie);

    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toEqual({
      id: azul.id,
      nombre: 'Sala Azul',
      biblioteca,
      esDemo: false,
      puestos: [
        { id: idDe('A', 2), fila: 'A', numero: 2, habilitado: true },
        { id: idDe('A', 10), fila: 'A', numero: 10, habilitado: true },
        { id: idDe('B', 1), fila: 'B', numero: 1, habilitado: false },
        { id: idDe('B', 2), fila: 'B', numero: 2, habilitado: true },
      ],
    });
  });

  test('CA-F02-04.1: una sala sin puestos devuelve una lista vacía', async () => {
    const { app } = crearAppDePrueba();
    const { cookie, biblioteca } = await crearAdministradorConUna(app, 'Central');
    const azul = await crearSala(conexion, biblioteca.id, 'Sala Azul');

    const respuesta = await pedir(app, `${biblioteca.id}/salas/${azul.id}`, cookie);

    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toMatchObject({ id: azul.id, puestos: [] });
  });
});

describe('RF-F02-06 · horario en la zona horaria de la biblioteca', () => {
  test('CA-F02-06.5: devuelve la hora tal como se guardó y el nombre de la zona horaria de la biblioteca', async () => {
    const { app } = crearAppDePrueba();
    const javier = await registrarAdministrador(app, conexion, recursos, nuevaIp());
    const horarios = [];
    for (const zonaHoraria of ['Europe/Madrid', 'Atlantic/Canary']) {
      const creada = await recursos.crearBiblioteca(conexion, 'Central', { zonaHoraria });
      await asignarBiblioteca(conexion, javier.id, creada.id);
      await abrirDia(conexion, creada.id, 1, '08:00', '21:00');
      const { zonaHoraria: recibida, horario } = (
        await pedir(app, creada.id, javier.cookie)
      ).json();
      horarios.push({ zonaHoraria: recibida, horario });
    }

    const horario = [{ dia: 1, apertura: '08:00', cierre: '21:00' }];
    expect(horarios).toEqual([
      { zonaHoraria: 'Europe/Madrid', horario },
      { zonaHoraria: 'Atlantic/Canary', horario },
    ]);
  });
});

describe('RF-F02-07 · la respuesta indica si es la demo', () => {
  test.each([false, true])(
    'CA-F02-07.4, CA-F02-07.5 (API): con MODO_DEMO=%s, esDemo vale lo mismo en la biblioteca y en la sala',
    async (esModoDemo) => {
      const { app } = crearAppDePrueba(
        crearConfigDePrueba({
          esModoDemo,
          // Obligatorias en modo demo.
          claveDemoEstudiante: 'clave-de-prueba-del-estudiante',
          claveDemoAdministrador: 'clave-de-prueba-del-administrador',
        }),
      );
      const { cookie, biblioteca } = await crearAdministradorConUna(app, 'Central');
      const azul = await crearSala(conexion, biblioteca.id, 'Sala Azul');

      for (const ruta of [biblioteca.id, `${biblioteca.id}/salas/${azul.id}`]) {
        expect((await pedir(app, ruta, cookie)).json(), ruta).toMatchObject({ esDemo: esModoDemo });
      }
    },
  );
});
