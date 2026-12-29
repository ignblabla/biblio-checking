import { type Page, expect } from '@playwright/test';
import { type ApiSimulada, type Fallo, type Operacion, test, USUARIO } from './api-simulada.ts';
import { CENTRAL, formarRuta, NORTE, SALA_LECTURA, SALA_SILENCIOSA } from './catalogo-de-prueba.ts';
import { encabezado } from './cuentas-de-prueba.ts';
import { botonReintentar, estadoPagina, SIN_CONEXION } from './esperas.ts';

// Crear, renombrar y eliminar salas con la API simulada (T-F02-10): resultado, foco, avisos, envíos cortados y sesión.

const CONSULTA_SESION = 'GET /api/auth/get-session';
const CONSULTA_BIBLIOTECA = 'GET /api/administracion/bibliotecas/:id';
const CONSULTA_SALA = 'GET /api/administracion/bibliotecas/:id/salas/:idSala';
const CREAR = 'POST /api/administracion/bibliotecas/:id/salas';
const RENOMBRAR = 'PATCH /api/administracion/bibliotecas/:id/salas/:idSala';
const ELIMINAR = 'DELETE /api/administracion/bibliotecas/:id/salas/:idSala';

// Textos literales. De spec.md:
const SALA_REPETIDA = 'Ya existe una sala con ese nombre en esta biblioteca';
const LIMITE_SALAS = 'Una biblioteca admite 50 salas como máximo';
const SIN_SALAS = 'Esta biblioteca no tiene salas';
const NO_ENCONTRADA = 'Página no encontrada';
// De plan.md (D-F02-14, D-F02-15, D-F02-17 y D-F02-22):
const ENVIANDO = 'Enviando…';
const SALA_CREADA = 'Sala creada';
const NOMBRE_GUARDADO = 'Nombre guardado';
const SALA_ELIMINADA = 'Sala eliminada';
const YA_NO_EXISTE = 'Ya no existe';

const RUTA_CENTRAL = formarRuta(CENTRAL);
const RUTA_LECTURA = formarRuta(CENTRAL, SALA_LECTURA);

const contenido = (page: Page) => page.getByRole('main');
const apartado = (page: Page, titulo: string) =>
  contenido(page)
    .locator('section')
    .filter({ has: page.getByRole('heading', { level: 2, name: titulo, exact: true }) });
const enlacesSalas = (page: Page) => apartado(page, 'Salas').getByRole('link');
const migas = (page: Page) => page.getByRole('navigation', { name: 'Ruta de navegación' });
const campoNombre = (page: Page) => contenido(page).getByLabel('Nombre', { exact: true });
/** Por su tipo: su texto cambia durante el envío. */
const botonEnvio = (page: Page) => page.locator('button[type="submit"]');
const estadoFormulario = (page: Page) => page.locator('form').getByRole('status');
const avisoFormulario = (page: Page) => page.locator('form').getByRole('alert');
const botonAbrir = (page: Page) =>
  apartado(page, 'Eliminar la sala').locator('> button', { hasText: 'Eliminar sala' });
const cuadro = (page: Page) => page.getByRole('dialog');
const botonCancelar = (page: Page) => cuadro(page).getByRole('button', { name: 'Cancelar' });
/** El segundo: su texto cambia durante el envío. */
const botonConfirmar = (page: Page) => cuadro(page).getByRole('button').nth(1);

test.beforeEach(({ api }) => {
  api.tieneSesion = true;
  api.bibliotecas = [CENTRAL, NORTE].map(({ id, nombre }) => ({ id, nombre }));
  api.detalles = [CENTRAL, NORTE];
  api.salas = [SALA_LECTURA, SALA_SILENCIOSA];
});

async function abrirCentral(page: Page): Promise<void> {
  await page.goto(RUTA_CENTRAL);
  await expect(encabezado(page)).toHaveText('Central');
}

async function abrirLectura(page: Page): Promise<void> {
  await page.goto(RUTA_LECTURA);
  await expect(encabezado(page)).toHaveText('Sala de lectura');
}

async function abrirCuadro(page: Page): Promise<void> {
  await botonAbrir(page).click();
  await expect(cuadro(page)).toBeVisible();
}

/** Dos fotogramas: lo que la web fuera a mostrar tras la última acción ya está pintado. */
async function esperarPintado(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise((resolver) => requestAnimationFrame(() => requestAnimationFrame(resolver))),
  );
}

/** Para el reloj con la página ya cargada: desde aquí el tiempo solo avanza con `runFor`. */
async function pararReloj(page: Page): Promise<void> {
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
}

/** Agota los 15 s de un envío que ha llegado a la API y cuya respuesta no llega. */
async function agotarEnvio(page: Page, api: ApiSimulada, operacion: Operacion): Promise<void> {
  await expect.poll(() => api.contar(operacion)).toBe(1);
  // En dos pasos: un mensaje que saliera antes de los 14 s habría tenido tiempo de pintarse.
  await page.clock.runFor(14_000);
  await page.clock.runFor(900);
  await expect(contenido(page).getByText(SIN_CONEXION)).toHaveCount(0);
  await page.clock.runFor(100);
  await expect(contenido(page).getByText(SIN_CONEXION, { exact: true })).toBeVisible();
}

test.describe('RF-F02-02 · Crear una sala', () => {
  test('CA-F02-02.1, CA-RNF-F02-04.2: aparece en su sitio, sin puestos; se confirma y se anuncia, el campo queda vacío y el foco no se mueve', async ({
    page,
    api,
  }) => {
    await abrirCentral(page);
    await campoNombre(page).fill('  Sala Azul ');
    await page.keyboard.press('Enter');

    await expect(enlacesSalas(page)).toHaveText([
      'Sala Azul',
      'Sala de lectura',
      'Sala silenciosa',
    ]);
    await expect(
      apartado(page, 'Salas').getByRole('listitem').filter({ hasText: 'Sala Azul' }),
    ).toContainText('Sin puestos');
    await expect(estadoFormulario(page)).toHaveText(SALA_CREADA);
    await expect(estadoFormulario(page)).toBeVisible();
    await expect(campoNombre(page)).toHaveValue('');
    await expect(campoNombre(page)).toBeFocused();
    expect(api.contar(CREAR)).toBe(1);

    // Se puede crear otra sin salir.
    await page.keyboard.type('Sala Verde');
    await page.keyboard.press('Enter');
    await expect(enlacesSalas(page)).toHaveCount(4);

    await enlacesSalas(page).filter({ hasText: 'Sala Azul' }).click();
    await expect(encabezado(page)).toHaveText('Sala Azul');
    await expect(contenido(page).getByText('Esta sala no tiene puestos')).toBeVisible();
  });

  test('CA-F02-01.3, CA-F02-02.1: en una biblioteca sin salas se crea la primera', async ({
    page,
    api,
  }) => {
    api.detalles = [{ ...CENTRAL, salas: [] }];
    await abrirCentral(page);
    await expect(contenido(page).getByText(SIN_SALAS)).toBeVisible();
    await campoNombre(page).fill('Sala Azul');
    await botonEnvio(page).click();
    await expect(enlacesSalas(page)).toHaveText(['Sala Azul']);
    await expect(contenido(page).getByText(SIN_SALAS)).toHaveCount(0);
  });

  test('CA-F02-02.2: con un nombre repetido lo indica en el campo, con el foco en él y lo escrito; en Norte sí se crea', async ({
    page,
  }) => {
    await abrirCentral(page);
    await campoNombre(page).fill(' SALA DE LECTURA ');
    await botonEnvio(page).click();

    await expect(campoNombre(page)).toHaveAccessibleDescription(SALA_REPETIDA);
    await expect(campoNombre(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(campoNombre(page)).toBeFocused();
    await expect(campoNombre(page)).toHaveValue(' SALA DE LECTURA ');
    await expect(avisoFormulario(page)).toHaveText(SALA_REPETIDA);
    await expect(enlacesSalas(page)).toHaveCount(2);

    await page.goto(formarRuta(NORTE));
    await expect(encabezado(page)).toHaveText('Norte');
    await campoNombre(page).fill('Sala de lectura');
    await botonEnvio(page).click();
    await expect(enlacesSalas(page)).toHaveText(['Sala de estudio', 'Sala de lectura']);
  });

  test('CA-F02-02.3: vacío, solo espacios o 61 caracteres se rechaza sin enviar nada; con 60 se crea', async ({
    page,
    api,
  }) => {
    await abrirCentral(page);
    for (const [valor, motivo] of [
      ['', 'Escribe el nombre de la sala'],
      ['   ', 'Escribe el nombre de la sala'],
      ['a'.repeat(61), 'Debe tener como máximo 60 caracteres'],
    ] as const) {
      await campoNombre(page).fill(valor);
      await botonEnvio(page).click();
      await expect(campoNombre(page)).toHaveAccessibleDescription(motivo);
      await expect(campoNombre(page)).toBeFocused();
    }
    expect(api.contar(CREAR)).toBe(0);

    await campoNombre(page).fill('a'.repeat(60));
    await botonEnvio(page).click();
    await expect(enlacesSalas(page)).toHaveCount(3);
  });

  test('CA-F02-02.6: la sala 50 se crea; la 51 se rechaza con un mensaje general, sin marcar el campo ni mover el foco', async ({
    page,
    api,
  }) => {
    const salas = Array.from({ length: 49 }, (_, i) => ({
      id: `5f0c8a52-6d0e-4c57-9a55-${String(i).padStart(12, '0')}`,
      nombre: `Sala ${i + 1}`,
      puestos: 0,
      habilitados: 0,
    }));
    api.detalles = [{ ...CENTRAL, salas }];
    await abrirCentral(page);
    await campoNombre(page).fill('Sala Azul');
    await botonEnvio(page).click();
    await expect(enlacesSalas(page)).toHaveCount(50);

    await campoNombre(page).fill('Sala Verde');
    await botonEnvio(page).click();
    await expect(avisoFormulario(page)).toHaveText(LIMITE_SALAS);
    await expect(campoNombre(page)).not.toHaveAttribute('aria-invalid');
    await expect(campoNombre(page)).toHaveValue('Sala Verde');
    await expect(botonEnvio(page)).toBeFocused();
    await expect(enlacesSalas(page)).toHaveCount(50);
  });
});

test.describe('RF-F02-02 · Renombrar una sala', () => {
  test('CA-F02-02.4: cambian el título, la pestaña, las migas y el campo, y siguen los puestos; el nombre de otra sala se rechaza', async ({
    page,
  }) => {
    await abrirLectura(page);
    await expect(campoNombre(page)).toHaveValue('Sala de lectura');
    await campoNombre(page).fill('Sala Norte');
    await page.keyboard.press('Enter');

    await expect(encabezado(page)).toHaveText('Sala Norte');
    await expect(page).toHaveTitle('Sala Norte · SitioLibre');
    await expect(migas(page).locator('[aria-current="page"]')).toHaveText('Sala Norte');
    await expect(estadoFormulario(page)).toHaveText(NOMBRE_GUARDADO);
    await expect(campoNombre(page)).toHaveValue('Sala Norte');
    await expect(campoNombre(page)).toBeFocused();
    await expect(apartado(page, 'Puestos').getByRole('listitem')).toHaveCount(32);

    await campoNombre(page).fill('sala silenciosa');
    await page.keyboard.press('Enter');
    await expect(campoNombre(page)).toHaveAccessibleDescription(SALA_REPETIDA);
    await expect(campoNombre(page)).toHaveValue('sala silenciosa');
    await expect(encabezado(page)).toHaveText('Sala Norte');

    await campoNombre(page).fill('a'.repeat(61));
    await page.keyboard.press('Enter');
    await expect(campoNombre(page)).toHaveAccessibleDescription(
      'Debe tener como máximo 60 caracteres',
    );
  });

  test('CA-F02-02.5: se pueden cambiar solo las mayúsculas', async ({ page }) => {
    await abrirLectura(page);
    await campoNombre(page).fill('SALA DE LECTURA');
    await botonEnvio(page).click();
    await expect(encabezado(page)).toHaveText('SALA DE LECTURA');
    await expect(estadoFormulario(page)).toHaveText(NOMBRE_GUARDADO);
  });
});

test.describe('RF-F02-05 · Eliminar una sala', () => {
  for (const { puestos, texto } of [
    { puestos: 0, texto: 'No tiene puestos. No se puede deshacer.' },
    { puestos: 1, texto: 'Se eliminará también su puesto. No se puede deshacer.' },
    { puestos: 12, texto: 'Se eliminarán también sus 12 puestos. No se puede deshacer.' },
  ]) {
    test(`CA-F02-05.2: con ${puestos} puestos, antes de confirmar se leen el nombre y lo que se pierde; al confirmar, desaparece`, async ({
      page,
      api,
    }) => {
      api.salas = [{ ...SALA_LECTURA, puestos: SALA_LECTURA.puestos.slice(0, puestos) }];
      await abrirLectura(page);
      await abrirCuadro(page);
      await expect(cuadro(page)).toHaveAccessibleName('¿Eliminar "Sala de lectura"?');
      await expect(cuadro(page)).toHaveAccessibleDescription(texto);
      await expect(cuadro(page).getByText(texto, { exact: true })).toBeVisible();
      await expect(botonConfirmar(page)).toHaveText('Eliminar sala');
      expect(api.contar(ELIMINAR)).toBe(0);

      await botonConfirmar(page).click();
      await expect(encabezado(page)).toHaveText('Central');
      await expect(page).toHaveURL(RUTA_CENTRAL);
      await expect(enlacesSalas(page)).toHaveText(['Sala silenciosa']);
    });
  }

  test('CA-F02-05.3, CA-RNF-F02-04.2: el foco empieza en "Cancelar"; con el botón o con Escape no se elimina nada, y el foco vuelve al botón que abrió el cuadro', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    for (const tecla of ['Enter', 'Escape']) {
      await botonAbrir(page).focus();
      await page.keyboard.press('Enter');
      await expect(botonCancelar(page)).toBeFocused();
      await page.keyboard.press(tecla);
      await expect(cuadro(page), tecla).toHaveCount(0);
      await expect(botonAbrir(page), tecla).toBeFocused();
    }
    expect(api.contar(ELIMINAR)).toBe(0);
    await expect(encabezado(page)).toHaveText('Sala de lectura');
  });

  test('CA-RNF-F02-04.2: con el cuadro abierto, el tabulador no llega a la página de detrás', async ({
    page,
  }) => {
    await abrirLectura(page);
    await abrirCuadro(page);
    await page.keyboard.press('Tab');
    await expect(botonConfirmar(page)).toBeFocused();
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Tab');
      expect(
        await page.evaluate(() => {
          const enfocado = document.activeElement;
          return enfocado === document.body || enfocado?.closest('dialog') !== null;
        }),
      ).toBe(true);
    }
  });

  test('CA-RNF-F02-04.2, D-F02-15: al eliminar, el foco pasa al título de la biblioteca y se anuncia "Sala eliminada"', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    const entregar = api.retener(CONSULTA_BIBLIOTECA);
    await abrirCuadro(page);
    await botonConfirmar(page).click();

    await expect(encabezado(page)).toHaveText('Biblioteca');
    await expect(encabezado(page)).toBeFocused();
    // La región ya está en la página cuando llega el aviso: por eso se anuncia.
    await expect(estadoPagina(page)).toHaveText('Cargando la biblioteca…');
    const region = await estadoPagina(page).elementHandle();
    entregar();
    await expect(estadoPagina(page)).toHaveText(SALA_ELIMINADA);
    expect(await estadoPagina(page).evaluate((e, anterior) => e === anterior, region)).toBe(true);
    await expect(encabezado(page)).toHaveText('Central');
    await expect(encabezado(page)).toBeFocused();
  });

  test('D-F02-14, D-F02-22: mientras se envía no se cierra ni con "Cancelar" ni con dos Escape; "Cancelar" se atenúa y conserva el foco', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    await abrirCuadro(page);
    const leerColor = () => botonCancelar(page).evaluate((e) => getComputedStyle(e).color);
    const colorNormal = await leerColor();
    await expect(botonCancelar(page)).not.toHaveAttribute('aria-disabled');

    const entregar = api.retener(ELIMINAR);
    await botonConfirmar(page).click();
    await expect(botonConfirmar(page)).toHaveText(ENVIANDO);
    await expect(cuadro(page).getByRole('status')).toHaveText(ENVIANDO);
    await expect(botonConfirmar(page)).toBeFocused();
    await expect(botonCancelar(page)).toHaveAttribute('aria-disabled', 'true');
    expect(await leerColor()).not.toBe(colorNormal);

    await botonCancelar(page).focus();
    await page.keyboard.press('Enter');
    await esperarPintado(page);
    await expect(botonCancelar(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await esperarPintado(page);
    await expect(cuadro(page)).toBeVisible();
    // Sigue siendo modal: lo de detrás no se puede usar.
    expect(await cuadro(page).evaluate((e) => e.matches(':modal'))).toBe(true);

    entregar();
    await expect(encabezado(page)).toHaveText('Central');
    expect(api.contar(ELIMINAR)).toBe(1);
  });
});

test.describe('D-F02-15 y D-F02-22 · "Sala eliminada" sale una sola vez', () => {
  /** Desde la administración, abre Central y su sala, y la elimina. */
  async function eliminarDesdeAdministracion(page: Page): Promise<void> {
    await page.goto('/administracion');
    await contenido(page).getByRole('link', { name: 'Central' }).click();
    await expect(encabezado(page)).toHaveText('Central');
    await enlacesSalas(page).filter({ hasText: 'Sala de lectura' }).click();
    await expect(encabezado(page)).toHaveText('Sala de lectura');
    await abrirCuadro(page);
    await botonConfirmar(page).click();
    await expect(estadoPagina(page)).toHaveText(SALA_ELIMINADA);
  }

  test('D-F02-22: Atrás se salta la sala eliminada, y el aviso no vuelve ni con Atrás ni con Adelante', async ({
    page,
  }) => {
    await eliminarDesdeAdministracion(page);
    await page.goBack();
    await expect(estadoPagina(page)).toHaveText('');
    await expect(page).toHaveURL(RUTA_CENTRAL);
    await expect(encabezado(page)).toHaveText('Central');
    await expect(enlacesSalas(page)).toHaveText(['Sala silenciosa']);

    await page.goBack();
    await expect(encabezado(page)).toHaveText('Administración');
    await page.goForward();
    await page.goForward();
    await expect(page).toHaveURL(RUTA_CENTRAL);
    await expect(enlacesSalas(page)).toHaveText(['Sala silenciosa']);
    await expect(estadoPagina(page)).toHaveText('');
  });

  test('D-F02-22: el aviso no vuelve al recargar', async ({ page }) => {
    await eliminarDesdeAdministracion(page);
    await page.reload();
    await expect(enlacesSalas(page)).toHaveText(['Sala silenciosa']);
    await expect(estadoPagina(page)).toHaveText('');
  });

  test('D-F02-22: el aviso se retira al hacer otro cambio', async ({ page, api }) => {
    await eliminarDesdeAdministracion(page);
    const entregar = api.retener(CREAR);
    await campoNombre(page).fill('Sala Azul');
    await botonEnvio(page).click();
    await expect(estadoFormulario(page)).toHaveText(ENVIANDO);
    await expect(estadoPagina(page)).toHaveText('');
    entregar();
    await expect(estadoFormulario(page)).toHaveText(SALA_CREADA);
    await expect(estadoPagina(page)).toHaveText('');
  });

  test('D-F02-22: si la sala eliminada está más atrás en el historial, se ve "Página no encontrada"', async ({
    page,
  }) => {
    await abrirLectura(page);
    await migas(page).getByRole('link', { name: 'Central' }).click();
    await expect(encabezado(page)).toHaveText('Central');
    await enlacesSalas(page).filter({ hasText: 'Sala de lectura' }).click();
    await expect(encabezado(page)).toHaveText('Sala de lectura');
    await abrirCuadro(page);
    await botonConfirmar(page).click();
    await expect(estadoPagina(page)).toHaveText(SALA_ELIMINADA);

    await page.goBack();
    await expect(estadoPagina(page)).toHaveText('');
    await page.goBack();
    await expect(encabezado(page)).toHaveText(NO_ENCONTRADA);
    await expect(page).toHaveURL(RUTA_LECTURA);
  });
});

// --- Lo común a los tres cambios --------------------------------------------------------------------------------------

type Cambio = {
  nombre: string;
  operacion: Operacion;
  consulta: Operacion;
  abrir: (page: Page) => Promise<void>;
  /** Deja el foco en el botón de envío, con todo listo. */
  preparar: (page: Page) => Promise<void>;
  aviso: string;
};

const CAMBIOS: readonly Cambio[] = [
  {
    nombre: 'crear',
    operacion: CREAR,
    consulta: CONSULTA_BIBLIOTECA,
    abrir: abrirCentral,
    preparar: async (page) => {
      await campoNombre(page).fill('Sala Azul');
      await botonEnvio(page).focus();
    },
    aviso: SALA_CREADA,
  },
  {
    nombre: 'renombrar',
    operacion: RENOMBRAR,
    consulta: CONSULTA_SALA,
    abrir: abrirLectura,
    preparar: async (page) => {
      await campoNombre(page).fill('Sala Azul');
      await botonEnvio(page).focus();
    },
    aviso: NOMBRE_GUARDADO,
  },
  {
    nombre: 'eliminar',
    operacion: ELIMINAR,
    consulta: CONSULTA_BIBLIOTECA,
    abrir: abrirLectura,
    preparar: async (page) => {
      await abrirCuadro(page);
      await botonConfirmar(page).focus();
    },
    aviso: SALA_ELIMINADA,
  },
];

for (const { nombre, operacion, consulta, abrir, preparar, aviso } of CAMBIOS) {
  test.describe(`Envíos · ${nombre}`, () => {
    test(`CA-RNF-F02-06.1: ${nombre}: repetir la acción hace una sola petición`, async ({
      page,
      api,
    }) => {
      await abrir(page);
      await preparar(page);
      const entregar = api.retener(operacion);
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Space');
      await expect.poll(() => api.contar(operacion)).toBe(1);
      await esperarPintado(page);
      entregar();
      await expect(contenido(page).getByText(aviso, { exact: true })).toBeVisible();
      expect(api.contar(operacion)).toBe(1);
    });

    test(`CA-RNF-F02-06.1: ${nombre}: sin respuesta, a los 15 s y no antes muestra el mensaje, con el foco en el botón, y se puede reintentar`, async ({
      page,
      api,
    }) => {
      await page.clock.install();
      await abrir(page);
      await preparar(page);
      await pararReloj(page);
      // No llega a la API: el reintento es el primero que se completa.
      let esCortada = true;
      const ultimaRuta = nombre === 'crear' ? `${RUTA_CENTRAL}/salas` : RUTA_LECTURA;
      const metodo = operacion.split(' ')[0];
      let recibidas = 0;
      await page.route(`**/api${ultimaRuta}`, async (route) => {
        if (route.request().method() !== metodo || !esCortada) return route.fallback();
        recibidas += 1;
      });

      await page.keyboard.press('Enter');
      await expect.poll(() => recibidas).toBe(1);
      await page.clock.runFor(14_000);
      await page.clock.runFor(900);
      await expect(contenido(page).getByText(SIN_CONEXION)).toHaveCount(0);
      await page.clock.runFor(100);
      const mensaje =
        nombre === 'eliminar' ? cuadro(page).getByRole('alert') : avisoFormulario(page);
      await expect(mensaje).toHaveText(SIN_CONEXION);
      expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BUTTON');
      if (nombre !== 'eliminar') await expect(campoNombre(page)).toHaveValue('Sala Azul');

      esCortada = false;
      await page.clock.resume();
      await page.keyboard.press('Enter');
      await expect(contenido(page).getByText(aviso, { exact: true })).toBeVisible();
      expect(api.contar(operacion)).toBe(1);
    });

    test(`D-F02-17, D-F02-22: ${nombre}: si se guarda pero la consulta falla, lo dice con "Reintentar", que repite la consulta y nunca el cambio`, async ({
      page,
      api,
    }) => {
      await abrir(page);
      await preparar(page);
      api.fallar(consulta, 'sin_conexion');
      const anteriores = api.contar(consulta);
      await page.keyboard.press('Enter');

      await expect(estadoPagina(page)).toHaveText(`${aviso}. ${SIN_CONEXION}`);
      await expect(encabezado(page)).toBeFocused();
      await expect(contenido(page).locator('section')).toHaveCount(0);
      expect(api.contar(consulta)).toBe(anteriores + 1);

      api.reparar(consulta);
      await botonReintentar(page).click();
      await expect(estadoPagina(page)).toHaveText(aviso);
      await expect(botonReintentar(page)).toHaveCount(0);
      expect(api.contar(consulta)).toBe(anteriores + 2);
      expect(api.contar(operacion)).toBe(1);
    });

    const RECHAZOS: readonly {
      caso: string;
      fallo: Fallo;
      cambiar: (api: ApiSimulada) => void;
      esperado: string;
    }[] = [
      {
        caso: 'un 401 porque la sesión ha caducado pide iniciarla',
        fallo: { estado: 401, codigo: 'NO_AUTENTICADO', mensaje: 'Inicia sesión para continuar' },
        cambiar: (api) => {
          api.tieneSesion = false;
        },
        esperado: 'Iniciar sesión',
      },
      {
        caso: 'un 403 porque el rol ha cambiado indica que no tiene permiso',
        fallo: { estado: 403, codigo: 'PROHIBIDO', mensaje: 'No tienes permiso para acceder' },
        cambiar: (api) => {
          api.usuario.rol = 'estudiante';
        },
        esperado: 'No tienes permiso',
      },
    ];

    for (const { caso, fallo, cambiar, esperado } of RECHAZOS) {
      test(`D-F02-21: ${nombre}: ${caso}, con el foco en el título y una sola consulta más de la sesión`, async ({
        page,
        api,
      }) => {
        await abrir(page);
        await preparar(page);
        expect(api.contar(CONSULTA_SESION)).toBe(1);
        api.fallar(operacion, fallo);
        cambiar(api);
        await page.keyboard.press('Enter');

        await expect(encabezado(page)).toHaveText(esperado);
        await expect(encabezado(page)).toBeFocused();
        await expect(cuadro(page)).toHaveCount(0);
        expect(api.contar(operacion)).toBe(1);
        expect(api.contar(CONSULTA_SESION)).toBe(2);
      });
    }
  });
}

test.describe('D-F02-17 · Volver a pedir los datos', () => {
  for (const { nombre, operacion, consulta, abrir, preparar, aviso } of CAMBIOS.slice(0, 2)) {
    test(`D-F02-17: ${nombre}: mientras llegan los datos nuevos, la página no se vacía, sigue "Enviando…" y el foco no se mueve`, async ({
      page,
      api,
    }) => {
      await abrir(page);
      await preparar(page);
      const apartados = await contenido(page).locator('section').count();
      const titulo = await encabezado(page).innerText();
      const entregar = api.retener(consulta);
      const anteriores = api.contar(consulta);
      await page.keyboard.press('Enter');
      await expect.poll(() => api.contar(consulta)).toBe(anteriores + 1);
      await esperarPintado(page);

      expect(api.contar(operacion)).toBe(1);
      await expect(contenido(page).locator('section')).toHaveCount(apartados);
      await expect(encabezado(page)).toHaveText(titulo);
      await expect(estadoPagina(page)).toHaveText('');
      await expect(estadoFormulario(page)).toHaveText(ENVIANDO);
      await expect(botonEnvio(page)).toBeFocused();

      entregar();
      await expect(estadoFormulario(page)).toHaveText(aviso);
      await expect(botonEnvio(page)).toBeFocused();
    });
  }
});

test.describe('D-F02-22 · Envío cortado que sí se había completado', () => {
  test('D-F02-22: crear: la sala aparece en la lista sin tocar el formulario, y el reintento dice que ya existe', async ({
    page,
    api,
  }) => {
    await page.clock.install();
    await abrirCentral(page);
    await campoNombre(page).fill('Sala Azul');
    await pararReloj(page);
    api.retener(CREAR);
    await botonEnvio(page).click();
    await agotarEnvio(page, api, CREAR);

    await expect(enlacesSalas(page)).toHaveText([
      'Sala Azul',
      'Sala de lectura',
      'Sala silenciosa',
    ]);
    await expect(avisoFormulario(page)).toHaveText(SIN_CONEXION);
    await expect(campoNombre(page)).toHaveValue('Sala Azul');
    await expect(botonEnvio(page)).toBeFocused();

    await page.clock.resume();
    api.retener(CREAR)();
    await botonEnvio(page).click();
    await expect(campoNombre(page)).toHaveAccessibleDescription(SALA_REPETIDA);
    await expect(enlacesSalas(page)).toHaveCount(3);
    await expect(contenido(page).getByText(SALA_CREADA)).toHaveCount(0);
  });

  test('D-F02-22: crear: si la consulta de después también falla, el formulario, lo escrito y su mensaje siguen, sin "Reintentar"', async ({
    page,
    api,
  }) => {
    await abrirCentral(page);
    api.fallar(CREAR, 'sin_conexion');
    api.fallar(CONSULTA_BIBLIOTECA, 'sin_conexion');
    await campoNombre(page).fill('Sala Azul');
    await botonEnvio(page).click();
    await expect.poll(() => api.contar(CONSULTA_BIBLIOTECA)).toBe(2);
    await esperarPintado(page);

    await expect(avisoFormulario(page)).toHaveText(SIN_CONEXION);
    await expect(campoNombre(page)).toHaveValue('Sala Azul');
    await expect(botonEnvio(page)).toBeFocused();
    await expect(enlacesSalas(page)).toHaveCount(2);
    await expect(estadoPagina(page)).toHaveText('');
    await expect(botonReintentar(page)).toHaveCount(0);
  });

  test('D-F02-22: crear: si otro administrador acaba de crear una con ese nombre, se ve en la lista', async ({
    page,
    api,
  }) => {
    await abrirCentral(page);
    const nueva = { id: SALA_LECTURA.id.replace('7b01', '7b09'), nombre: 'Sala Azul' };
    api.detalles = [
      { ...CENTRAL, salas: [{ ...nueva, puestos: 0, habilitados: 0 }, ...CENTRAL.salas] },
    ];
    await campoNombre(page).fill('sala azul');
    await botonEnvio(page).click();
    await expect(campoNombre(page)).toHaveAccessibleDescription(SALA_REPETIDA);
    await expect(enlacesSalas(page)).toHaveText([
      'Sala Azul',
      'Sala de lectura',
      'Sala silenciosa',
    ]);
    await expect(campoNombre(page)).toHaveValue('sala azul');
    await expect(campoNombre(page)).toBeFocused();
  });

  test('D-F02-22: renombrar: el reintento se acepta', async ({ page, api }) => {
    await page.clock.install();
    await abrirLectura(page);
    await campoNombre(page).fill('Sala Azul');
    await pararReloj(page);
    api.retener(RENOMBRAR);
    await botonEnvio(page).click();
    await agotarEnvio(page, api, RENOMBRAR);

    await page.clock.resume();
    api.retener(RENOMBRAR)();
    await botonEnvio(page).click();
    await expect(estadoFormulario(page)).toHaveText(NOMBRE_GUARDADO);
    await expect(encabezado(page)).toHaveText('Sala Azul');
  });

  test('CA-F02-05.4, D-F02-22: eliminar: el reintento dice "Ya no existe", y en su biblioteca la sala ya no está', async ({
    page,
    api,
  }) => {
    await page.clock.install();
    await abrirLectura(page);
    await abrirCuadro(page);
    await pararReloj(page);
    api.retener(ELIMINAR);
    await botonConfirmar(page).click();
    await agotarEnvio(page, api, ELIMINAR);
    await expect(cuadro(page)).toBeVisible();

    await page.clock.resume();
    api.retener(ELIMINAR)();
    await botonConfirmar(page).click();
    await expect(estadoPagina(page)).toHaveText(YA_NO_EXISTE);
    await expect(contenido(page).getByText(SALA_ELIMINADA)).toHaveCount(0);
    await contenido(page).getByRole('link', { name: 'Volver a Central' }).click();
    await expect(enlacesSalas(page)).toHaveText(['Sala silenciosa']);
  });
});

test.describe('D-F02-22 · Salir de la página durante un envío', () => {
  /** Abre Central y después Norte, sin recargar: Central queda dos entradas más atrás en el historial. */
  async function abrirNorteDesdeCentral(page: Page): Promise<void> {
    await abrirCentral(page);
    await migas(page).getByRole('link', { name: 'Administración' }).click();
    await contenido(page).getByRole('link', { name: 'Norte' }).click();
    await expect(encabezado(page)).toHaveText('Norte');
  }

  /** Lo mismo, con la sala silenciosa y después la de lectura. */
  async function abrirLecturaDesdeSilenciosa(page: Page): Promise<void> {
    await page.goto(formarRuta(CENTRAL, SALA_SILENCIOSA));
    await expect(encabezado(page)).toHaveText('Sala silenciosa');
    await migas(page).getByRole('link', { name: 'Central' }).click();
    await enlacesSalas(page).filter({ hasText: 'Sala de lectura' }).click();
    await expect(encabezado(page)).toHaveText('Sala de lectura');
  }

  const moverEnHistorial = (page: Page, pasos: number) =>
    page.evaluate((n) => history.go(n), pasos);

  /** Hace el cambio, cuya respuesta queda retenida. Devuelve cómo entregarla y esperar a que la web la procese. */
  async function enviarSinRespuesta(
    page: Page,
    api: ApiSimulada,
    operacion: Operacion,
    preparar: (page: Page) => Promise<void>,
  ): Promise<() => Promise<void>> {
    const entregar = api.retener(operacion);
    await preparar(page);
    const enviada = page.waitForRequest(
      (peticion) => peticion.method() === operacion.split(' ')[0],
    );
    await page.keyboard.press('Enter');
    const peticion = await enviada;
    await expect.poll(() => api.contar(operacion)).toBe(1);
    return async () => {
      entregar();
      // `null` si se ha cortado.
      await peticion.response();
      await esperarPintado(page);
    };
  }

  const [crear, renombrar, eliminar] = CAMBIOS as [Cambio, Cambio, Cambio];
  const DE_CENTRAL_A_NORTE = {
    abrirLasDos: abrirNorteDesdeCentral,
    consulta: CONSULTA_BIBLIOTECA,
    anterior: 'Central',
    rutaAnterior: RUTA_CENTRAL,
  } as const;
  const ENTRE_SALAS = {
    abrirLasDos: abrirLecturaDesdeSilenciosa,
    consulta: CONSULTA_SALA,
    anterior: 'Sala silenciosa',
    rutaAnterior: formarRuta(CENTRAL, SALA_SILENCIOSA),
  } as const;

  for (const { caso, cambio, esCortado, recorrido } of [
    { caso: 'crear', cambio: crear, esCortado: false, recorrido: DE_CENTRAL_A_NORTE },
    { caso: 'crear, cortado', cambio: crear, esCortado: true, recorrido: DE_CENTRAL_A_NORTE },
    { caso: 'renombrar', cambio: renombrar, esCortado: false, recorrido: ENTRE_SALAS },
    { caso: 'eliminar', cambio: eliminar, esCortado: false, recorrido: ENTRE_SALAS },
  ]) {
    test(`D-F02-22: salir durante un envío (${caso}): su respuesta no anula la consulta de la página nueva`, async ({
      page,
      api,
    }) => {
      const { abrirLasDos, consulta, anterior, rutaAnterior } = recorrido;
      await abrirLasDos(page);
      if (esCortado) api.fallar(cambio.operacion, 'sin_conexion');
      const responder = await enviarSinRespuesta(page, api, cambio.operacion, cambio.preparar);

      const entregarConsulta = api.retener(consulta);
      const anteriores = api.contar(consulta);
      await moverEnHistorial(page, -2);
      await expect.poll(() => api.contar(consulta)).toBe(anteriores + 1);
      await responder();
      entregarConsulta();

      await expect(encabezado(page)).toHaveText(anterior);
      await expect(page).toHaveURL(rutaAnterior);
      await expect(estadoPagina(page)).toHaveText('');
      expect(api.contar(consulta)).toBe(anteriores + 1);
    });
  }

  test('D-F02-22: salir durante un envío y volver a la misma página: su respuesta tampoco anula la consulta', async ({
    page,
    api,
  }) => {
    await abrirNorteDesdeCentral(page);
    const responder = await enviarSinRespuesta(page, api, CREAR, crear.preparar);
    await moverEnHistorial(page, -2);
    await expect(encabezado(page)).toHaveText('Central');

    const entregarConsulta = api.retener(CONSULTA_BIBLIOTECA);
    const anteriores = api.contar(CONSULTA_BIBLIOTECA);
    await moverEnHistorial(page, 2);
    await expect.poll(() => api.contar(CONSULTA_BIBLIOTECA)).toBe(anteriores + 1);
    await responder();
    entregarConsulta();

    await expect(encabezado(page)).toHaveText('Norte');
    await expect(enlacesSalas(page)).toHaveText(['Sala Azul', 'Sala de estudio']);
    await expect(contenido(page).getByText(SALA_CREADA)).toHaveCount(0);
    expect(api.contar(CONSULTA_BIBLIOTECA)).toBe(anteriores + 1);
  });

  test('D-F02-22: si cambia la cuenta durante un envío, su respuesta no anula la consulta de la cuenta nueva', async ({
    page,
    api,
  }) => {
    await abrirCentral(page);
    const responder = await enviarSinRespuesta(page, api, CREAR, crear.preparar);

    const entregarConsulta = api.retener(CONSULTA_BIBLIOTECA);
    api.usuario = { ...USUARIO, id: 'u2', email: 'javier@ejemplo.es', name: 'Javier Ruiz' };
    // Aviso que envía el cliente de Better Auth desde otra pestaña: repite la consulta de la sesión.
    await page.evaluate(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'better-auth.message',
          newValue: JSON.stringify({ event: 'session', data: { trigger: 'signout' } }),
        }),
      );
    });
    await expect.poll(() => api.contar(CONSULTA_BIBLIOTECA)).toBe(2);
    await responder();
    entregarConsulta();

    await expect(encabezado(page)).toHaveText('Central');
    await expect(contenido(page).getByText(SALA_CREADA)).toHaveCount(0);
    expect(api.contar(CONSULTA_BIBLIOTECA)).toBe(2);
  });

  test('D-F02-15, D-F02-22: salir a la administración mientras se elimina: no se navega ni se muestra "Sala eliminada", tampoco después', async ({
    page,
    api,
  }) => {
    await page.goto('/administracion');
    await contenido(page).getByRole('link', { name: 'Central' }).click();
    await enlacesSalas(page).filter({ hasText: 'Sala de lectura' }).click();
    await expect(encabezado(page)).toHaveText('Sala de lectura');
    const responder = await enviarSinRespuesta(page, api, ELIMINAR, eliminar.preparar);

    await moverEnHistorial(page, -2);
    await expect(encabezado(page)).toHaveText('Administración');
    await responder();

    await expect(encabezado(page)).toHaveText('Administración');
    await expect(page).toHaveURL('/administracion');
    await expect(contenido(page).getByText(SALA_ELIMINADA)).toHaveCount(0);

    // El aviso tampoco queda guardado para la página siguiente.
    await contenido(page).getByRole('link', { name: 'Central' }).click();
    await expect(enlacesSalas(page)).toHaveText(['Sala silenciosa']);
    await expect(estadoPagina(page)).toHaveText('');
  });
});

test.describe('CA-F02-05.4 · Lo que ya no existe', () => {
  for (const { nombre, operacion, abrir, preparar } of CAMBIOS.slice(1)) {
    test(`CA-F02-05.4: ${nombre} una sala que ya no existe lo indica, con el foco en el título y un enlace a su biblioteca`, async ({
      page,
      api,
    }) => {
      await abrir(page);
      await preparar(page);
      // Como al restablecer la demo: las mismas salas, con otros ids.
      const idNuevo = SALA_LECTURA.id.replace('7b01', '7b11');
      api.salas = [{ ...SALA_LECTURA, id: idNuevo }];
      api.detalles = [
        { ...CENTRAL, salas: CENTRAL.salas.slice(0, 1).map((sala) => ({ ...sala, id: idNuevo })) },
      ];
      await page.keyboard.press('Enter');

      await expect(estadoPagina(page)).toHaveText(YA_NO_EXISTE);
      await expect(cuadro(page)).toHaveCount(0);
      await expect(encabezado(page)).toHaveText('Sala de lectura');
      await expect(encabezado(page)).toBeFocused();
      await expect(migas(page).getByRole('listitem')).toHaveText([
        'Administración',
        'Central',
        'Sala de lectura',
      ]);
      await expect(contenido(page).locator('section')).toHaveCount(0);
      expect(api.contar(operacion)).toBe(1);

      await contenido(page).getByRole('link', { name: 'Volver a Central' }).click();
      await expect(encabezado(page)).toHaveText('Central');
      await enlacesSalas(page).first().click();
      await expect(encabezado(page)).toHaveText('Sala de lectura');
    });
  }

  test('D-F02-22: crear una sala en una biblioteca que ya no está asignada muestra "Página no encontrada", con el foco en el título', async ({
    page,
    api,
  }) => {
    await abrirCentral(page);
    await campoNombre(page).fill('Sala Azul');
    api.detalles = [NORTE];
    await botonEnvio(page).click();
    await expect(encabezado(page)).toHaveText(NO_ENCONTRADA);
    await expect(encabezado(page)).toBeFocused();
    await expect(contenido(page).getByText(SALA_CREADA)).toHaveCount(0);
  });
});
