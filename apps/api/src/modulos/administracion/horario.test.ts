import type { Horario } from 'compartido/catalogo';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { crearConexionBd, type ConexionBd } from '../../bd/conexion.ts';
import { horarioDia } from '../../bd/esquema.ts';
import {
  asignarBiblioteca,
  crearRecursosDePrueba,
  registrarAdministrador,
} from '../../pruebas/auth-de-prueba.ts';
import { conBibliotecaRetenida, LIMITE_CON_BLOQUEO_MS } from '../../pruebas/bloqueos.ts';
import { abrirDia } from '../../pruebas/catalogo-de-prueba.ts';
import { ORIGEN_WEB, URL_BD_LOCAL } from '../../pruebas/config-de-prueba.ts';
import { RUTA_ADMINISTRACION } from './ruta.ts';

// Guardar el horario de una biblioteca. Los permisos, el origen y el bloqueo de esta ruta se comprueban en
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

/** El mismo periodo de apertura para varios días, de 1 (lunes) a 7 (domingo). */
function abrir(dias: number[], apertura: string, cierre: string): Horario {
  return dias.map((dia) => ({ dia, apertura, cierre }));
}

/** Horario que ya tiene "Central" en casi todos los tests. */
const ANTERIOR = [...abrir([1, 2], '08:30', '20:00'), ...abrir([6], '10:00', '13:00')];
/** Días válidos que acompañan al que no lo es: si se guardara una parte de la petición, se vería. */
const JUEVES = abrir([4], '11:00', '15:00');
const VIERNES = abrir([5], '12:00', '16:00');

/**
 * Registra a un administrador con las bibliotecas indicadas. `guardar` envía un horario desde la web: el cuerpo va siempre
 * como JSON, también un texto o `null`; `undefined` es sin cuerpo.
 */
async function crearAdministrador(app: FastifyInstance, ...ids: string[]) {
  const { id, cookie } = await registrarAdministrador(app, conexion, recursos, nuevaIp());
  for (const bibliotecaId of ids) await asignarBiblioteca(conexion, id, bibliotecaId);
  return {
    // `async` a propósito: `inject` no envía nada hasta que alguien espera su resultado.
    async guardar(bibliotecaId: string, cuerpo: unknown) {
      return app.inject({
        method: 'PUT',
        url: `${RUTA_ADMINISTRACION}/bibliotecas/${bibliotecaId}/horario`,
        headers: {
          cookie,
          origin: ORIGEN_WEB,
          ...(cuerpo === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(cuerpo === undefined ? {} : { payload: JSON.stringify(cuerpo) }),
      });
    },
    /** Horario que devuelve `GET` de la biblioteca. */
    async consultar(bibliotecaId: string) {
      const respuesta = await app.inject({
        method: 'GET',
        url: `${RUTA_ADMINISTRACION}/bibliotecas/${bibliotecaId}`,
        headers: { cookie },
      });
      expect(respuesta.statusCode).toBe(200);
      return respuesta.json<{ horario: unknown }>().horario;
    },
  };
}

async function crearBibliotecaCon(nombre: string, horario: Horario): Promise<string> {
  const { id } = await recursos.crearBiblioteca(conexion, nombre);
  for (const { dia, apertura, cierre } of horario) {
    await abrirDia(conexion, id, dia, apertura, cierre);
  }
  return id;
}

/** Horario de una biblioteca en la BD, de lunes a domingo. */
function leerHorario(bibliotecaId: string) {
  return conexion.bd
    .select()
    .from(horarioDia)
    .where(eq(horarioDia.bibliotecaId, bibliotecaId))
    .orderBy(horarioDia.dia);
}

/** "Central" y "Norte", de Javier, y "Sur", de otro administrador. Las tres abren algún día en común. */
async function prepararBibliotecas(horarioCentral: Horario = ANTERIOR) {
  const { app } = crearAppDePrueba();
  const central = await crearBibliotecaCon('Central', horarioCentral);
  const norte = await crearBibliotecaCon('Norte', abrir([1, 2, 7], '09:00', '24:00'));
  const sur = await crearBibliotecaCon('Sur', abrir([1, 2, 3], '10:00', '20:00'));
  const javier = await crearAdministrador(app, central, norte);
  await crearAdministrador(app, sur);
  const leerOtras = async () => [await leerHorario(norte), await leerHorario(sur)];
  // Control: la lectura encuentra lo que después no debe cambiar.
  expect((await leerOtras()).map((dias) => dias.length)).toEqual([3, 3]);
  return { app, central, javier, leerOtras };
}

/** Envía un cuerpo no válido y comprueba el error, y que los tres horarios siguen enteros. */
async function comprobarRechazo(cuerpo: unknown, error: object) {
  const { central, javier, leerOtras } = await prepararBibliotecas();
  const antes = await leerHorario(central);
  const otrasAntes = await leerOtras();
  expect(antes).toHaveLength(ANTERIOR.length);

  const respuesta = await javier.guardar(central, cuerpo);

  expect(respuesta.statusCode).toBe(400);
  expect(respuesta.json()).toMatchObject({ error });
  expect(await leerHorario(central)).toEqual(antes);
  expect(await leerOtras()).toEqual(otrasAntes);
}

/** `DATOS_NO_VALIDOS` con esos campos, y ninguno más. */
function crearErrorCampos(...campos: [campo: string, mensaje: string][]) {
  return {
    codigo: 'DATOS_NO_VALIDOS',
    campos: campos.map(([campo, mensaje]) => ({ campo, mensaje })),
  };
}

const CIERRE_NO_POSTERIOR = 'La hora de cierre debe ser posterior a la de apertura';
const INTERVALO = 'Las horas van de 30 en 30 minutos';

describe('RF-F02-06 · guardar el horario', () => {
  test('CA-F02-06.1 (API): con "Central" cerrada los siete días, guarda el horario y GET devuelve lo enviado', async () => {
    const { central, javier } = await prepararBibliotecas([]);
    expect(await javier.consultar(central)).toEqual([]);
    const horario = [...abrir([1, 2, 3, 4, 5], '08:00', '21:00'), ...abrir([6], '09:00', '14:00')];

    const respuesta = await javier.guardar(central, horario);

    expect(respuesta.statusCode).toBe(204);
    expect(respuesta.body).toBe('');
    // El domingo no aparece: está cerrado.
    expect(await javier.consultar(central)).toEqual(horario);
  });

  test('CA-F02-06.1 (sustituir): los días que no llegan quedan cerrados, y las demás bibliotecas no cambian', async () => {
    const { central, javier, leerOtras } = await prepararBibliotecas();
    const otrasAntes = await leerOtras();
    // El lunes cambia, el martes y el sábado se cierran, y el jueves abre.
    const horario = [...abrir([1], '09:00', '19:30'), ...JUEVES];

    const respuesta = await javier.guardar(central, horario);

    expect(respuesta.statusCode).toBe(204);
    expect(await javier.consultar(central)).toEqual(horario);
    expect(await leerOtras()).toEqual(otrasAntes);
  });

  test('CA-F02-06.1 (lista vacía): cierra los siete días, y las demás bibliotecas no cambian', async () => {
    const { central, javier, leerOtras } = await prepararBibliotecas();
    const otrasAntes = await leerOtras();
    expect(await javier.consultar(central)).toEqual(ANTERIOR);

    const respuesta = await javier.guardar(central, []);

    expect(respuesta.statusCode).toBe(204);
    expect(await javier.consultar(central)).toEqual([]);
    expect(await leerOtras()).toEqual(otrasAntes);
  });

  test.each(['10:00', '09:30'])(
    'CA-F02-06.2 (API): rechaza el martes de 10:00 a %s, y el horario guardado no cambia',
    async (cierre) => {
      await comprobarRechazo(
        [...JUEVES, ...abrir([2], '10:00', cierre), ...VIERNES],
        crearErrorCampos(['dia-2', CIERRE_NO_POSTERIOR]),
      );
    },
  );

  test('CA-F02-06.2 (API): acepta el martes de 10:00 a 10:30, con los mismos días que en los rechazos', async () => {
    const { central, javier } = await prepararBibliotecas();
    const martes = abrir([2], '10:00', '10:30');

    const respuesta = await javier.guardar(central, [...JUEVES, ...martes, ...VIERNES]);

    expect(respuesta.statusCode).toBe(204);
    expect(await javier.consultar(central)).toEqual([...martes, ...JUEVES, ...VIERNES]);
  });

  test('CA-F02-06.3 (API): guarda 24:00 como hora de cierre, y GET la devuelve igual, de lunes a domingo', async () => {
    const { central, javier } = await prepararBibliotecas();
    const lunes = abrir([1], '08:00', '24:00');
    const miercoles = abrir([3], '23:30', '24:00');
    const domingo = abrir([7], '00:00', '24:00');

    const respuesta = await javier.guardar(central, [...domingo, ...lunes, ...miercoles]);

    expect(respuesta.statusCode).toBe(204);
    expect(await javier.consultar(central)).toEqual([...lunes, ...miercoles, ...domingo]);
  });

  test('CA-F02-06.3 (API): rechaza 24:00 como hora de apertura', async () => {
    await comprobarRechazo(
      [...JUEVES, ...abrir([1], '24:00', '24:00'), ...VIERNES],
      crearErrorCampos(['dia-1', 'La hora de apertura no puede ser las 24:00']),
    );
  });

  test.each([
    ['08:15', '21:00'],
    ['08:00', '20:45'],
  ])('CA-F02-06.4 (API): rechaza un día de %s a %s', async (apertura, cierre) => {
    await comprobarRechazo(
      [...JUEVES, ...abrir([3], apertura, cierre), ...VIERNES],
      crearErrorCampos(['dia-3', INTERVALO]),
    );
  });

  test('CA-F02-06.4 (API): acepta horas y medias', async () => {
    const { central, javier } = await prepararBibliotecas();
    const horario = abrir([3], '08:30', '20:30');

    expect((await javier.guardar(central, horario)).statusCode).toBe(204);
    expect(await javier.consultar(central)).toEqual(horario);
  });
});

describe('RNF-F02-02 · errores con día y sin él (D-F02-18)', () => {
  test('D-F02-18 (día repetido): se rechaza en el campo de ese día', async () => {
    await comprobarRechazo(
      [...JUEVES, ...abrir([2], '08:00', '14:00'), ...abrir([2], '16:00', '20:00'), ...VIERNES],
      crearErrorCampos(['dia-2', 'Este día está repetido']),
    );
  });

  test('D-F02-18 (varios días): se indican a la vez todos los que no son válidos', async () => {
    await comprobarRechazo(
      [...abrir([1], '08:15', '21:00'), ...JUEVES, ...abrir([7], '10:00', '10:00')],
      crearErrorCampos(['dia-1', INTERVALO], ['dia-7', CIERRE_NO_POSTERIOR]),
    );
  });

  test.each([
    ['primero el que no tiene día', [0, 2]],
    ['primero el del martes', [2, 0]],
  ])('D-F02-18 (los dos tipos de error): solo se indica el del martes; %s', async (_caso, dias) => {
    await comprobarRechazo(
      [...JUEVES, ...abrir(dias, '10:00', '10:00'), ...VIERNES],
      crearErrorCampos(['dia-2', CIERRE_NO_POSTERIOR]),
    );
  });

  test.each([
    ['ausente', undefined],
    ['null', null],
    ['que es un texto', 'lunes'],
    ['que es un objeto', JUEVES[0]],
    ['con un día 8', [...JUEVES, ...abrir([8], '08:00', '21:00'), ...VIERNES]],
    ['con un día nulo', [...JUEVES, null, ...VIERNES]],
  ])('D-F02-18 (sin campo): un cuerpo %s responde PETICION_NO_VALIDA', async (_caso, cuerpo) => {
    await comprobarRechazo(cuerpo, {
      codigo: 'PETICION_NO_VALIDA',
      mensaje: 'Petición no válida',
    });
  });
});

const TITULO_SIMULTANEAS = 'RNF-F02-03 · dos horarios guardados a la vez';

// Todos los tests del grupo retienen una biblioteca.
describe(TITULO_SIMULTANEAS, { timeout: LIMITE_CON_BLOQUEO_MS }, () => {
  // En los dos casos, los horarios se distinguen en los siete días: con un solo día del otro, ya no coincide ninguno.
  test.each([
    {
      caso: 'los dos abren los siete días',
      anterior: ANTERIOR,
      uno: abrir([1, 2, 3, 4, 5, 6, 7], '08:00', '14:00'),
      otro: abrir([1, 2, 3, 4, 5, 6, 7], '15:00', '22:00'),
    },
    {
      // Sin días en común ni horario anterior, la clave primaria no impediría la mezcla: se guardaría sin ningún error.
      caso: 'cada uno abre los días que el otro cierra',
      anterior: [],
      uno: abrir([1, 2, 3, 4], '08:00', '14:00'),
      otro: abrir([5, 6, 7], '15:00', '22:00'),
    },
  ])(
    'CA-RNF-F02-03.3: queda entero uno de los dos horarios; $caso',
    async ({ anterior, uno, otro }) => {
      const { app, central, javier } = await prepararBibliotecas(anterior);
      const otroAdministrador = await crearAdministrador(app, central);

      // La biblioteca se suelta con las **dos** peticiones detenidas: así coinciden siempre (D-F02-19).
      const { enviadas } = await conBibliotecaRetenida(conexion, central, async (retenida) => {
        const peticiones = [javier.guardar(central, uno), otroAdministrador.guardar(central, otro)];
        await retenida.esperarDetenidas(2);
        return { enviadas: peticiones };
      });
      const respuestas = await Promise.all(enviadas);

      expect(respuestas.map(({ statusCode }) => statusCode)).toEqual([204, 204]);
      // Cuál de los dos queda no se fija: es el último que se guarda (P-06).
      expect([uno, otro]).toContainEqual(await javier.consultar(central));
    },
  );
});
