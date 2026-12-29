import { type Locator, type Page, expect } from '@playwright/test';
import { type ApiSimulada, type Fallo, type Operacion, test } from './api-simulada.ts';
import {
  CENTRAL,
  formarRuta,
  NORTE,
  SALA_LARGA,
  SALA_LECTURA,
  SALA_SILENCIOSA,
} from './catalogo-de-prueba.ts';
import { encabezado } from './cuentas-de-prueba.ts';
import { botonReintentar, estadoPagina, SIN_CONEXION } from './esperas.ts';
import {
  agotarEnvio,
  apartado,
  botonCancelar,
  botonConfirmar,
  contenido,
  cuadro,
  enviarSinRespuesta,
  esperarCuadroListo,
  esperarPintado,
  migas,
  moverEnHistorial,
  pararReloj,
} from './gestion.ts';

// Añadir, deshabilitar, habilitar y eliminar puestos con la API simulada (T-F02-11): resultado, cuadro, foco, avisos, envíos
// cortados y sesión.

// Son muchos, y no comparten nada: cada uno tiene su página y su API simulada. Seguidos, tardaban cerca de un minuto.
test.describe.configure({ mode: 'parallel' });

const CONSULTA_SESION = 'GET /api/auth/get-session';
const CONSULTA_SALA = 'GET /api/administracion/bibliotecas/:id/salas/:idSala';
const CREAR = 'POST /api/administracion/bibliotecas/:id/salas/:idSala/puestos';
const ACTUALIZAR = 'PATCH /api/administracion/bibliotecas/:id/salas/:idSala/puestos/:idPuesto';
const ELIMINAR = 'DELETE /api/administracion/bibliotecas/:id/salas/:idSala/puestos/:idPuesto';
const ELIMINAR_SALA = 'DELETE /api/administracion/bibliotecas/:id/salas/:idSala';
const RENOMBRAR = 'PATCH /api/administracion/bibliotecas/:id/salas/:idSala';

// Textos literales. De spec.md:
const SIN_PUESTOS = 'Esta sala no tiene puestos';
// De plan.md (D-F02-14, D-F02-18, D-F02-22 y D-F02-23):
const ENVIANDO = 'Enviando…';
const PUESTOS_CREADOS = 'Puestos añadidos';
const YA_NO_EXISTE = 'Ya no existe';
const FILA_NO_VALIDA = 'Escribe una sola letra de la A a la Z, sin la Ñ';
const NUMERO_NO_VALIDO = 'Debe ser un número entero del 1 al 30';
const ULTIMO_MENOR = 'Debe ser igual o mayor que el primero';

const RUTA_LECTURA = formarRuta(CENTRAL, SALA_LECTURA);
const RUTA_SILENCIOSA = formarRuta(CENTRAL, SALA_SILENCIOSA);

const puestos = (page: Page) => apartado(page, 'Puestos').getByRole('listitem');
/** Por su nombre accesible, que en uno deshabilitado termina en "Deshabilitado". */
const puesto = (page: Page, nombre: string) =>
  puestos(page).getByRole('button', { name: nombre, exact: true });
const tituloPuestos = (page: Page) =>
  contenido(page).getByRole('heading', { level: 2, name: 'Puestos', exact: true });
/** La región que está debajo del título "Puestos", y no la del cuadro. */
const avisoPuestos = (page: Page) => page.locator('main h2 + [role="status"]');
const campo = (page: Page, etiqueta: string) =>
  contenido(page).getByLabel(etiqueta, { exact: true });
const formulario = (page: Page) =>
  page.locator('form').filter({ has: page.getByLabel('Fila', { exact: true }) });
/** Por su tipo: su texto cambia durante el envío. */
const botonCrear = (page: Page) => formulario(page).locator('button[type="submit"]');
const estadoFormulario = (page: Page) => formulario(page).getByRole('status');
const avisoFormulario = (page: Page) => formulario(page).getByRole('alert');
/** El tercero, en el primer paso del cuadro. */
const botonPedirEliminar = (page: Page) =>
  cuadro(page).getByRole('button', { name: 'Eliminar puesto' });

/** Códigos seguidos de una fila: `A-01` a `A-12`. */
const listarCodigos = (fila: string, primero: number, ultimo: number) =>
  Array.from(
    { length: ultimo - primero + 1 },
    (_, i) => `${fila}-${String(primero + i).padStart(2, '0')}`,
  );

test.beforeEach(({ api }) => {
  api.tieneSesion = true;
  api.bibliotecas = [CENTRAL, NORTE].map(({ id, nombre }) => ({ id, nombre }));
  api.detalles = [CENTRAL, NORTE];
  api.salas = [SALA_LECTURA, SALA_SILENCIOSA];
});

async function abrirLectura(page: Page): Promise<void> {
  await page.goto(RUTA_LECTURA);
  await expect(encabezado(page)).toHaveText('Sala de lectura');
}

async function rellenar(
  page: Page,
  fila: string,
  primero: number | string,
  ultimo: number | string,
): Promise<void> {
  await campo(page, 'Fila').fill(fila);
  await campo(page, 'Primer número').fill(String(primero));
  await campo(page, 'Último número').fill(String(ultimo));
}

/** El cuadro ya no está en el documento. Cerrado, pero sin retirar, `getByRole` tampoco lo encuentra. */
const esperarCierre = (page: Page) => expect(page.locator('dialog')).toHaveCount(0);

async function abrirPuesto(page: Page, nombre: string): Promise<void> {
  await puesto(page, nombre).click();
  await esperarCuadroListo(page);
}

/** Llega con el ratón al segundo paso: la confirmación. */
async function pedirEliminar(page: Page, nombre: string): Promise<void> {
  await abrirPuesto(page, nombre);
  await botonPedirEliminar(page).click();
  await expect(cuadro(page)).toHaveAccessibleName(`¿Eliminar el puesto ${nombre}?`);
  await esperarCuadroListo(page);
}

/** Con el teclado no hay que esperar: nunca se ignora. */
async function abrirPuestoConTeclado(page: Page, nombre: string): Promise<void> {
  await puesto(page, nombre).focus();
  await page.keyboard.press('Enter');
  await expect(botonCancelar(page)).toBeFocused();
}

async function pedirEliminarConTeclado(page: Page, nombre: string): Promise<void> {
  await abrirPuestoConTeclado(page, nombre);
  await botonPedirEliminar(page).focus();
  await page.keyboard.press('Enter');
  await expect(cuadro(page)).toHaveAccessibleName(`¿Eliminar el puesto ${nombre}?`);
  await expect(botonCancelar(page)).toBeFocused();
}

/** Cambia los puestos de la Sala de lectura en el servidor, como desde otra ventana. */
function cambiarEnServidor(
  api: ApiSimulada,
  cambiar: (puestos: typeof SALA_LECTURA.puestos) => typeof SALA_LECTURA.puestos,
): void {
  api.salas = api.salas.map((sala) =>
    sala.id === SALA_LECTURA.id ? { ...sala, puestos: cambiar(sala.puestos) } : sala,
  );
}

const esA05 = ({ fila, numero }: { fila: string; numero: number }) => fila === 'A' && numero === 5;
const quitarA05 = (lista: typeof SALA_LECTURA.puestos) => lista.filter((uno) => !esA05(uno));

test.describe('RF-F02-03 · Añadir puestos', () => {
  test('CA-F02-03.1, CA-F02-03.2, CA-RNF-F02-04.2: en una sala sin puestos aparecen en su fila, habilitados; se anuncia, la fila queda vacía, los números siguen y el foco no se mueve', async ({
    page,
    api,
  }) => {
    api.salas = [{ ...SALA_LECTURA, puestos: [] }];
    await abrirLectura(page);
    await expect(contenido(page).getByText(SIN_PUESTOS)).toBeVisible();
    await expect(campo(page, 'Fila')).toHaveAccessibleDescription('Una letra, de la A a la Z');
    await expect(campo(page, 'Primer número')).toHaveAccessibleDescription('Del 1 al 30');
    await expect(campo(page, 'Último número')).toHaveAccessibleDescription('Del 1 al 30');
    await rellenar(page, 'A', 1, 12);
    await page.keyboard.press('Enter');

    await expect(puestos(page)).toHaveText(listarCodigos('A', 1, 12));
    await expect(contenido(page).getByText(SIN_PUESTOS)).toHaveCount(0);
    await expect(estadoFormulario(page)).toHaveText(PUESTOS_CREADOS);
    await expect(estadoFormulario(page)).toBeVisible();
    await expect(campo(page, 'Fila')).toHaveValue('');
    await expect(campo(page, 'Primer número')).toHaveValue('1');
    await expect(campo(page, 'Último número')).toHaveValue('12');
    await expect(campo(page, 'Último número')).toBeFocused();

    await rellenar(page, ' a ', ' 13 ', '015');
    await botonCrear(page).click();
    await expect(puestos(page)).toHaveText(listarCodigos('A', 1, 15));
    await expect(page.getByRole('heading', { level: 3 })).toHaveText(['Fila A']);
    await expect(botonCrear(page)).toBeFocused();
    expect(api.contar(CREAR)).toBe(2);
  });

  test('D-F02-23: para añadir tres filas iguales basta con escribir cada letra, y repetir Intro no envía nada', async ({
    page,
    api,
  }) => {
    api.salas = [{ ...SALA_LECTURA, puestos: [] }];
    await abrirLectura(page);
    await rellenar(page, '', 1, 2);
    for (const [i, fila] of ['A', 'B', 'C'].entries()) {
      await campo(page, 'Fila').fill(fila);
      await page.keyboard.press('Enter');
      await expect(puestos(page)).toHaveCount(2 * (i + 1));
      await expect(estadoFormulario(page)).toHaveText(PUESTOS_CREADOS);
    }
    await expect(puestos(page)).toHaveText(['A', 'B', 'C'].flatMap((f) => listarCodigos(f, 1, 2)));

    await page.keyboard.press('Enter');
    await expect(campo(page, 'Fila')).toHaveAttribute('aria-invalid', 'true');
    expect(api.contar(CREAR)).toBe(3);
  });

  test('CA-F02-03.3: si alguno ya existe, no se añade ninguno; el mensaje es general, el foco sigue en el botón y lo escrito, en los campos', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    await rellenar(page, 'A', 12, 14);
    await botonCrear(page).click();

    await expect(avisoFormulario(page)).toHaveText('Ya existen estos puestos: A-12');
    await expect(formulario(page).locator('[aria-invalid]')).toHaveCount(0);
    await expect(botonCrear(page)).toBeFocused();
    await expect(campo(page, 'Fila')).toHaveValue('A');
    await expect(campo(page, 'Primer número')).toHaveValue('12');
    await expect(campo(page, 'Último número')).toHaveValue('14');
    // Después de volver a pedir la sala.
    await expect.poll(() => api.contar(CONSULTA_SALA)).toBe(2);
    await esperarPintado(page);
    await expect(puestos(page)).toHaveCount(32);
    await expect(puesto(page, 'A-13')).toHaveCount(0);
    await expect(puesto(page, 'A-14')).toHaveCount(0);

    // Control: sin el repetido, sí se añaden.
    await campo(page, 'Primer número').fill('13');
    await botonCrear(page).click();
    await expect(puesto(page, 'A-13')).toBeVisible();
    await expect(puesto(page, 'A-14')).toBeVisible();
  });

  test('CA-F02-03.4: los datos que no son válidos se indican en su campo, con el foco en el primero y sin enviar nada; del 30 al 30 se añade', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    for (const [fila, primero, ultimo, errores] of [
      ['', '', '', { Fila: FILA_NO_VALIDA, 'Primer número': NUMERO_NO_VALIDO }],
      ['Ñ', '1', '2', { Fila: FILA_NO_VALIDA }],
      ['AB', '1', '2', { Fila: FILA_NO_VALIDA }],
      ['D', '0', '2', { 'Primer número': NUMERO_NO_VALIDO }],
      ['D', '1,5', '2', { 'Primer número': NUMERO_NO_VALIDO }],
      ['D', '1', '31', { 'Último número': NUMERO_NO_VALIDO }],
      ['D', '1', '1e1', { 'Último número': NUMERO_NO_VALIDO }],
      ['D', '5', '4', { 'Último número': ULTIMO_MENOR }],
    ] as const) {
      await rellenar(page, fila, primero, ultimo);
      await botonCrear(page).click();
      const caso = `${fila} ${primero} ${ultimo}`;
      const [primerCampo = ''] = Object.keys(errores);
      await expect(campo(page, primerCampo), caso).toBeFocused();
      for (const [etiqueta, mensaje] of Object.entries(errores)) {
        await expect(campo(page, etiqueta), caso).toHaveAccessibleDescription(
          new RegExp(`^${mensaje} `),
        );
      }
      await expect(campo(page, 'Primer número'), caso).toHaveValue(primero);
    }
    expect(api.contar(CREAR)).toBe(0);

    await rellenar(page, 'D', 30, 30);
    await botonCrear(page).click();
    await expect(puesto(page, 'D-30')).toBeVisible();
    await expect(puestos(page)).toHaveCount(33);
  });

  test('CA-F02-03.5: el mismo código se puede usar en otra sala', async ({ page, api }) => {
    api.salas = [SALA_LECTURA, { ...SALA_SILENCIOSA, puestos: [] }];
    await abrirLectura(page);
    await expect(puesto(page, 'A-01')).toBeVisible();
    await page.goto(RUTA_SILENCIOSA);
    await expect(contenido(page).getByText(SIN_PUESTOS)).toBeVisible();
    await rellenar(page, 'A', 1, 1);
    await botonCrear(page).click();
    await expect(puestos(page)).toHaveText(['A-01']);
  });

  test('CA-F02-03.6: un puesto eliminado se puede volver a añadir, y queda en su sitio', async ({
    page,
  }) => {
    await abrirLectura(page);
    await pedirEliminar(page, 'A-05');
    await botonConfirmar(page).click();
    await expect(puesto(page, 'A-05')).toHaveCount(0);
    await rellenar(page, 'A', 5, 5);
    await botonCrear(page).click();
    await expect(puesto(page, 'A-05')).toBeVisible();
    expect((await puestos(page).allTextContents()).slice(0, 12)).toEqual(listarCodigos('A', 1, 12));
  });
});

test.describe('RF-F02-04 · Deshabilitar y habilitar un puesto', () => {
  /** Borde de un puesto: se distingue sin color. */
  const leerBorde = (elemento: Locator) =>
    elemento.evaluate((e) => getComputedStyle(e).borderTopStyle);

  async function comprobarRecuento(page: Page, recuento: string): Promise<void> {
    await migas(page).getByRole('link', { name: 'Central' }).click();
    await expect(encabezado(page)).toHaveText('Central');
    await expect(
      contenido(page).getByRole('listitem').filter({ hasText: 'Sala de lectura' }),
    ).toContainText(recuento);
    await contenido(page).getByRole('link', { name: 'Sala de lectura' }).click();
    await expect(encabezado(page)).toHaveText('Sala de lectura');
  }

  test('CA-F02-04.2, CA-F02-04.3, CA-RNF-F02-04.2: lo dice en su nombre y con su borde, cambia el recuento, se anuncia y el foco vuelve al puesto', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    expect(await leerBorde(puesto(page, 'A-05'))).toBe('solid');
    await abrirPuesto(page, 'A-05');
    await expect(cuadro(page)).toHaveAccessibleName('Puesto A-05');
    await expect(cuadro(page)).toHaveAccessibleDescription('Está habilitado.');
    await expect(cuadro(page).getByRole('button')).toHaveText([
      'Cancelar',
      'Deshabilitar',
      'Eliminar puesto',
    ]);
    await expect(botonCancelar(page)).toBeFocused();
    await botonConfirmar(page).click();

    await esperarCierre(page);
    await expect(avisoPuestos(page)).toHaveText('Puesto A-05 deshabilitado');
    await expect(avisoPuestos(page)).toBeVisible();
    await expect(puesto(page, 'A-05 Deshabilitado')).toBeFocused();
    expect(await leerBorde(puesto(page, 'A-05 Deshabilitado'))).toBe('dashed');
    await expect(puesto(page, 'A-06')).toBeVisible();
    await comprobarRecuento(page, '32 puestos, 30 habilitados');

    await abrirPuesto(page, 'A-05 Deshabilitado');
    await expect(cuadro(page)).toHaveAccessibleDescription('Está deshabilitado.');
    await expect(botonConfirmar(page)).toHaveText('Habilitar');
    await botonConfirmar(page).click();
    await expect(avisoPuestos(page)).toHaveText('Puesto A-05 habilitado');
    await expect(puesto(page, 'A-05')).toBeFocused();
    expect(await leerBorde(puesto(page, 'A-05'))).toBe('solid');
    await comprobarRecuento(page, '32 puestos, 31 habilitados');
    expect(api.contar(ACTUALIZAR)).toBe(2);
  });

  test('CA-F02-04.4: si ya estaba deshabilitado desde otra ventana, termina igual, sin error', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    await abrirPuesto(page, 'A-05');
    cambiarEnServidor(api, (lista) =>
      lista.map((uno) => (esA05(uno) ? { ...uno, habilitado: false } : uno)),
    );
    await botonConfirmar(page).click();
    await expect(avisoPuestos(page)).toHaveText('Puesto A-05 deshabilitado');
    await expect(puesto(page, 'A-05 Deshabilitado')).toBeFocused();
  });
});

test.describe('RF-F02-05 · Eliminar un puesto', () => {
  test('CA-F02-05.1, CA-RNF-F02-04.2: se confirma en un segundo paso; desaparece solo ese, se anuncia y el foco pasa al título "Puestos"', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    await pedirEliminar(page, 'A-05');
    await expect(cuadro(page)).toHaveAccessibleDescription('No se puede deshacer.');
    await expect(cuadro(page).getByRole('button')).toHaveText(['Cancelar', 'Eliminar puesto']);
    await expect(botonCancelar(page)).toBeFocused();
    expect(api.contar(ELIMINAR)).toBe(0);
    await botonConfirmar(page).click();

    await esperarCierre(page);
    await expect(avisoPuestos(page)).toHaveText('Puesto A-05 eliminado');
    await expect(tituloPuestos(page)).toBeFocused();
    await expect(puestos(page)).toHaveCount(31);
    expect((await puestos(page).allTextContents()).slice(0, 11)).toEqual(
      listarCodigos('A', 1, 12).filter((codigo) => codigo !== 'A-05'),
    );
    expect(api.contar(ELIMINAR)).toBe(1);
    expect(api.contar(ACTUALIZAR)).toBe(0);
  });

  test('CA-F02-05.3, D-F02-23: "Cancelar" y Escape cierran del todo en los dos pasos, sin enviar nada, y el foco vuelve al puesto', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    for (const abrir of [abrirPuestoConTeclado, pedirEliminarConTeclado]) {
      for (const tecla of ['Enter', 'Escape']) {
        await abrir(page, 'A-05');
        await page.keyboard.press(tecla);
        await esperarCierre(page);
        await expect(puesto(page, 'A-05'), tecla).toBeFocused();
      }
    }
    expect(api.contar(ACTUALIZAR) + api.contar(ELIMINAR)).toBe(0);
    // Sin ningún corte, tampoco se vuelven a pedir los puestos.
    expect(api.contar(CONSULTA_SALA)).toBe(1);
    await expect(puestos(page)).toHaveCount(32);
  });

  test('CA-RNF-F02-04.2: con el cuadro abierto, el tabulador pasa por sus tres botones y no llega a la página de detrás', async ({
    page,
  }) => {
    await abrirLectura(page);
    await abrirPuestoConTeclado(page, 'A-05');
    await page.keyboard.press('Tab');
    await expect(botonConfirmar(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(botonPedirEliminar(page)).toBeFocused();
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

  test('D-F02-23: a 320 px, al eliminar el último de 60 puestos, el título "Puestos" y su aviso quedan a la vista', async ({
    page,
    api,
  }) => {
    api.salas = [SALA_LARGA];
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(RUTA_LECTURA);
    await pedirEliminar(page, 'B-30');
    // Control: el título está fuera de la vista.
    await expect(page.locator('main h2').first()).not.toBeInViewport();
    await botonConfirmar(page).click();

    await expect(avisoPuestos(page)).toHaveText('Puesto B-30 eliminado');
    await expect(tituloPuestos(page)).toBeFocused();
    await expect(tituloPuestos(page)).toBeInViewport({ ratio: 1 });
    await expect(avisoPuestos(page)).toBeInViewport({ ratio: 1 });
  });

  test('D-F02-23: a 320 px, también si la página se ha desplazado hasta dejar el título en el borde inferior de la ventana y el aviso fuera', async ({
    page,
    api,
  }) => {
    api.salas = [SALA_LARGA];
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(RUTA_LECTURA);
    await pedirEliminarConTeclado(page, 'A-01');
    // El título, entero, a 4 px del borde inferior: como ya se ve, el foco no desplaza la página lo bastante para ver el aviso.
    await page.evaluate(() => {
      const titulo = document.querySelector('main h2');
      document.body.style.paddingBlockStart = '1000px';
      window.scrollTo(0, 0);
      window.scrollBy(0, (titulo?.getBoundingClientRect().bottom ?? 0) - window.innerHeight + 4);
    });
    // Con el cuadro abierto, `getByRole` no encuentra lo de detrás.
    await expect(page.locator('main h2').first()).toBeInViewport({ ratio: 1 });
    await expect(avisoPuestos(page)).not.toBeInViewport();
    await botonConfirmar(page).focus();
    await page.keyboard.press('Enter');

    await expect(avisoPuestos(page)).toHaveText('Puesto A-01 eliminado');
    await expect(tituloPuestos(page)).toBeInViewport({ ratio: 1 });
    await expect(avisoPuestos(page)).toBeInViewport({ ratio: 1 });
  });
});

test.describe('D-F02-23 · Avisos', () => {
  test('D-F02-23: el aviso sale con el cuadro ya cerrado: con él abierto, no se anunciaría', async ({
    page,
  }) => {
    await abrirLectura(page);
    const region = await avisoPuestos(page).elementHandle();
    await page.evaluate(() => {
      const vistos: { texto: string; tieneCuadro: boolean }[] = [];
      Object.assign(window, { vistos });
      const elemento = document.querySelector('main h2 + [role="status"]');
      if (elemento === null) throw new Error('no está la región');
      new MutationObserver(() => {
        vistos.push({
          texto: elemento.textContent ?? '',
          tieneCuadro: document.querySelector('dialog[open]') !== null,
        });
      }).observe(elemento, { childList: true, subtree: true, characterData: true });
    });
    await abrirPuesto(page, 'A-05');
    await botonConfirmar(page).click();
    await expect(avisoPuestos(page)).toHaveText('Puesto A-05 deshabilitado');
    expect(await page.evaluate(() => (window as unknown as { vistos: unknown }).vistos)).toEqual([
      { texto: 'Puesto A-05 deshabilitado', tieneCuadro: false },
    ]);
    // Es la misma región: por eso se anuncia.
    expect(await avisoPuestos(page).evaluate((e, anterior) => e === anterior, region)).toBe(true);
  });

  for (const { nombre, operacion, cambiar } of [
    {
      nombre: 'renombrar la sala',
      operacion: RENOMBRAR,
      cambiar: async (page: Page) => {
        await campo(page, 'Nombre').fill('Sala Azul');
        await page.keyboard.press('Enter');
      },
    },
    {
      nombre: 'añadir puestos',
      operacion: CREAR,
      cambiar: async (page: Page) => {
        await rellenar(page, 'D', 1, 2);
        await page.keyboard.press('Enter');
      },
    },
    {
      nombre: 'deshabilitar otro puesto',
      operacion: ACTUALIZAR,
      cambiar: async (page: Page) => {
        await abrirPuestoConTeclado(page, 'A-06');
        await botonConfirmar(page).focus();
        await page.keyboard.press('Enter');
      },
    },
  ] as const) {
    test(`D-F02-23: el aviso de un puesto se retira al empezar otro cambio: ${nombre}`, async ({
      page,
      api,
    }) => {
      await abrirLectura(page);
      await abrirPuesto(page, 'A-05');
      await botonConfirmar(page).click();
      await expect(avisoPuestos(page)).toHaveText('Puesto A-05 deshabilitado');
      const anteriores = api.contar(operacion);
      const entregar = api.retener(operacion);
      await cambiar(page);
      await expect.poll(() => api.contar(operacion)).toBe(anteriores + 1);
      await expect(avisoPuestos(page)).toHaveText('');
      entregar();
      await expect(contenido(page).getByText('Puesto A-05 deshabilitado')).toHaveCount(0);
    });
  }
});

// --- Doble clic y doble toque -----------------------------------------------------------------------------------------

type Punto = { x: number; y: number };
type Caja = Punto & { width: number; height: number };

async function medir(elemento: Locator): Promise<Caja> {
  const caja = await elemento.boundingBox();
  if (caja === null) throw new Error('no se ve el elemento');
  return caja;
}

const calcularCentro = ({ x, y, width, height }: Caja): Punto => ({
  x: x + width / 2,
  y: y + height / 2,
});

/** Un punto que está en las dos cajas. Si no lo hay, el segundo clic no caería en el botón y el test no probaría nada. */
function cruzar(una: Caja, otra: Caja): Punto {
  const izquierda = Math.max(una.x, otra.x);
  const derecha = Math.min(una.x + una.width, otra.x + otra.width);
  const arriba = Math.max(una.y, otra.y);
  const abajo = Math.min(una.y + una.height, otra.y + otra.height);
  if (derecha - izquierda < 4 || abajo - arriba < 4) throw new Error('las cajas no se cruzan');
  return { x: (izquierda + derecha) / 2, y: (arriba + abajo) / 2 };
}

/** Desplaza la página hasta que un puesto habilitado queda en ese punto, y devuelve su código. */
async function llevarPuestoA(page: Page, punto: Punto): Promise<string> {
  return page.evaluate(({ x, y }) => {
    for (const boton of document.querySelectorAll<HTMLElement>('main li button')) {
      const { left, right, top, height } = boton.getBoundingClientRect();
      if (boton.textContent?.includes('Deshabilitado') || x < left + 2 || x > right - 2) continue;
      window.scrollBy(0, top + height / 2 - y);
      if (document.elementFromPoint(x, y) === boton) return boton.textContent ?? '';
    }
    throw new Error('ningún puesto llega a ese punto');
  }, punto);
}

const leerEnPunto = (page: Page, punto: Punto) =>
  page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.textContent, punto);

/** Anota `detail` de cada clic: si los dos fueran sueltos, el test no probaría un doble clic. */
async function anotarClics(page: Page): Promise<() => Promise<number[]>> {
  await page.evaluate(() => {
    const clics: number[] = [];
    Object.assign(window, { clics });
    window.addEventListener('click', (evento) => clics.push(evento.detail), true);
  });
  return () =>
    page.evaluate(() => {
      const { clics } = window as unknown as { clics: number[] };
      return clics.splice(0);
    });
}

const PULSACIONES = [
  {
    nombre: 'doble clic',
    esTactil: false,
    pulsarDosVeces: (page: Page, { x, y }: Punto) => page.mouse.dblclick(x, y),
  },
  {
    nombre: 'doble toque',
    esTactil: true,
    pulsarDosVeces: async (page: Page, { x, y }: Punto) => {
      await page.touchscreen.tap(x, y);
      await page.touchscreen.tap(x, y);
    },
  },
] as const;

for (const { nombre, esTactil, pulsarDosVeces } of PULSACIONES) {
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 1280, height: 720 },
  ]) {
    test.describe(`D-F02-23 · ${nombre} a ${viewport.width} px`, () => {
      test.use({ viewport, hasTouch: esTactil });

      test(`D-F02-23: ${nombre} a ${viewport.width} px en un puesto: el segundo no pulsa ningún botón del cuadro`, async ({
        page,
        api,
      }) => {
        api.salas = [SALA_LARGA];
        await page.goto(RUTA_LECTURA);
        const leerClics = await anotarClics(page);
        for (const boton of [botonCancelar, botonConfirmar, botonPedirEliminar]) {
          // Dónde estará el botón: el cuadro de todos los puestos mide lo mismo.
          await abrirPuestoConTeclado(page, 'A-01');
          const punto = calcularCentro(await medir(boton(page)));
          const texto = await boton(page).innerText();
          await page.keyboard.press('Escape');
          await esperarCierre(page);
          const codigo = await llevarPuestoA(page, punto);
          await leerClics();

          await pulsarDosVeces(page, punto);
          await esperarPintado(page);

          expect(await leerClics()).toEqual([1, 2]);
          await expect(cuadro(page)).toBeVisible();
          // Control: el segundo ha caído en el botón.
          expect(await leerEnPunto(page, punto)).toBe(texto);
          await expect(cuadro(page)).toHaveAccessibleName(`Puesto ${codigo}`);
          await expect(botonConfirmar(page)).toHaveText('Deshabilitar');
          await expect(botonCancelar(page)).toBeFocused();
          await page.keyboard.press('Escape');
          await esperarCierre(page);
        }
        expect(api.contar(ACTUALIZAR) + api.contar(ELIMINAR)).toBe(0);
      });

      test(`D-F02-23: ${nombre} a ${viewport.width} px en "Eliminar puesto": el segundo no confirma ni cancela`, async ({
        page,
        api,
      }) => {
        await page.clock.install();
        await abrirLectura(page);
        const leerClics = await anotarClics(page);
        // Dónde estarán los botones del segundo paso.
        await pedirEliminarConTeclado(page, 'A-05');
        const destino = await medir(botonConfirmar(page));
        await page.keyboard.press('Escape');
        await esperarCierre(page);

        await abrirPuestoConTeclado(page, 'A-05');
        const punto = cruzar(await medir(botonPedirEliminar(page)), destino);
        // El primero tiene que contar: el cuadro lleva abierto más de 500 ms.
        await page.clock.fastForward(1000);
        await leerClics();
        await pulsarDosVeces(page, punto);
        await expect(cuadro(page)).toHaveAccessibleName('¿Eliminar el puesto A-05?');
        await esperarPintado(page);

        expect(await leerClics()).toEqual([1, 2]);
        expect(await leerEnPunto(page, punto)).toBe('Eliminar puesto');
        await expect(cuadro(page)).toHaveAccessibleName('¿Eliminar el puesto A-05?');
        await expect(botonConfirmar(page)).toHaveText('Eliminar puesto');
        await expect(botonCancelar(page)).toBeFocused();
        expect(api.contar(ELIMINAR)).toBe(0);
      });
    });
  }
}

/** Los tres cuadros, con cómo abrirlos con el teclado y lo que se envía al confirmar. */
const CUADROS = [
  {
    nombre: 'el de un puesto',
    abrir: (page: Page) => abrirPuestoConTeclado(page, 'A-05'),
    operacion: ACTUALIZAR,
  },
  {
    nombre: 'el de eliminar un puesto',
    abrir: (page: Page) => pedirEliminarConTeclado(page, 'A-05'),
    operacion: ELIMINAR,
  },
  {
    nombre: 'el de eliminar una sala',
    abrir: async (page: Page) => {
      await contenido(page).getByRole('button', { name: 'Eliminar sala' }).focus();
      await page.keyboard.press('Enter');
      await expect(botonCancelar(page)).toBeFocused();
    },
    operacion: ELIMINAR_SALA,
  },
] as const;

test.describe('D-F02-23 · Las dos protecciones, por separado', () => {
  for (const { nombre, abrir, operacion } of CUADROS) {
    // Cada clic es suelto (`detail` 1), como lo cuentan algunos móviles: solo protege el tiempo.
    test(`D-F02-23: ${nombre}: a los 499 ms no atiende al ratón y a los 500 ms sí, con "Cancelar" y con el botón de confirmar`, async ({
      page,
      api,
    }) => {
      await page.clock.install();
      await abrirLectura(page);
      await pararReloj(page);
      const leerClics = await anotarClics(page);
      const pulsar = async (boton: Locator) => {
        const { x, y } = calcularCentro(await medir(boton));
        await page.mouse.click(x, y);
      };

      await abrir(page);
      const texto = await botonConfirmar(page).innerText();
      await leerClics();
      await pulsar(botonCancelar(page));
      await page.clock.runFor(499);
      await pulsar(botonConfirmar(page));
      // La web responde a un clic en el momento: cerraría el cuadro o diría "Enviando…".
      await expect(botonConfirmar(page)).toHaveText(texto);
      await expect(botonCancelar(page)).toBeFocused();
      await pulsar(botonCancelar(page));
      await expect(cuadro(page)).toBeVisible();
      expect(await leerClics()).toEqual([1, 1, 1]);
      expect(api.contar(operacion)).toBe(0);
      await page.clock.runFor(1);
      await pulsar(botonCancelar(page));
      await esperarCierre(page);

      await abrir(page);
      await page.clock.runFor(500);
      await leerClics();
      await pulsar(botonConfirmar(page));
      await expect.poll(() => api.contar(operacion)).toBe(1);
      expect(await leerClics()).toEqual([1]);
      await esperarCierre(page);
    });

    test(`D-F02-23: ${nombre}: pasados los 500 ms, sigue sin atender al segundo clic de un doble clic lento`, async ({
      page,
      api,
    }) => {
      await page.clock.install();
      await abrirLectura(page);
      await abrir(page);
      await page.clock.fastForward(1000);
      const leerClics = await anotarClics(page);
      for (const boton of [botonCancelar(page), botonConfirmar(page)]) {
        const { x, y } = calcularCentro(await medir(boton));
        await page.mouse.move(x, y);
        await page.mouse.down({ clickCount: 2 });
        await page.mouse.up({ clickCount: 2 });
        await esperarPintado(page);
        expect(await leerClics()).toEqual([2]);
        await expect(cuadro(page)).toBeVisible();
        await expect(botonCancelar(page)).toBeFocused();
      }
      expect(api.contar(operacion)).toBe(0);
    });

    test(`D-F02-23: ${nombre}: recién abierto, sí atiende al teclado y a un lector de pantalla, que pulsa sin puntero`, async ({
      page,
      api,
    }) => {
      await page.clock.install();
      await abrirLectura(page);
      await pararReloj(page);
      await abrir(page);
      await page.keyboard.press('Enter');
      await esperarCierre(page);

      await abrir(page);
      await botonCancelar(page).evaluate((e: HTMLElement) => e.click());
      await esperarCierre(page);

      await abrir(page);
      await botonConfirmar(page).focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => api.contar(operacion)).toBe(1);
    });
  }
});

// --- Lo común a los cuatro cambios ------------------------------------------------------------------------------------

type Cambio = {
  nombre: string;
  operacion: Operacion;
  /** Deja el foco en el botón que envía, con todo listo. */
  preparar: (page: Page) => Promise<void>;
  boton: (page: Page) => Locator;
  mensaje: (page: Page) => Locator;
  aviso: string;
};

const enCuadro = {
  boton: botonConfirmar,
  mensaje: (page: Page) => cuadro(page).getByRole('alert'),
};

const crear: Cambio = {
  nombre: 'añadir',
  operacion: CREAR,
  preparar: async (page) => {
    await rellenar(page, 'D', 1, 2);
    await botonCrear(page).focus();
  },
  boton: botonCrear,
  mensaje: avisoFormulario,
  aviso: PUESTOS_CREADOS,
};
const deshabilitar: Cambio = {
  ...enCuadro,
  nombre: 'deshabilitar',
  operacion: ACTUALIZAR,
  preparar: async (page) => {
    await abrirPuestoConTeclado(page, 'A-05');
    await botonConfirmar(page).focus();
  },
  aviso: 'Puesto A-05 deshabilitado',
};
const habilitar: Cambio = {
  ...deshabilitar,
  nombre: 'habilitar',
  preparar: async (page) => {
    await abrirPuestoConTeclado(page, 'B-07 Deshabilitado');
    await botonConfirmar(page).focus();
  },
  aviso: 'Puesto B-07 habilitado',
};
const eliminar: Cambio = {
  ...enCuadro,
  nombre: 'eliminar',
  operacion: ELIMINAR,
  preparar: async (page) => {
    await pedirEliminarConTeclado(page, 'A-05');
    await botonConfirmar(page).focus();
  },
  aviso: 'Puesto A-05 eliminado',
};

for (const { nombre, operacion, preparar, boton, mensaje, aviso } of [
  crear,
  deshabilitar,
  habilitar,
  eliminar,
]) {
  test.describe(`Envíos · ${nombre}`, () => {
    test(`CA-RNF-F02-06.1: ${nombre}: repetir la acción hace una sola petición`, async ({
      page,
      api,
    }) => {
      await abrirLectura(page);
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

    test(`CA-RNF-F02-06.1, CA-RNF-F02-04.2: ${nombre}: sin respuesta, a los 15 s y no antes muestra el mensaje, con el foco en el botón, y se puede reintentar`, async ({
      page,
      api,
    }) => {
      await page.clock.install();
      await abrirLectura(page);
      await preparar(page);
      await pararReloj(page);
      // No llega a la API: el reintento es el primero que se completa.
      let esCortada = true;
      let recibidas = 0;
      await page.route(
        (url) => url.pathname.startsWith(`/api${RUTA_LECTURA}/puestos`),
        async (route) => {
          if (!esCortada) return route.fallback();
          recibidas += 1;
        },
      );

      await page.keyboard.press('Enter');
      await expect.poll(() => recibidas).toBe(1);
      await page.clock.runFor(14_000);
      await page.clock.runFor(900);
      await expect(contenido(page).getByText(SIN_CONEXION)).toHaveCount(0);
      await page.clock.runFor(100);
      await expect(mensaje(page)).toHaveText(SIN_CONEXION);
      await expect(boton(page)).toBeFocused();
      if (nombre === 'añadir') {
        await expect(campo(page, 'Fila')).toHaveValue('D');
        await expect(campo(page, 'Último número')).toHaveValue('2');
      }

      esCortada = false;
      await page.clock.resume();
      await page.keyboard.press('Enter');
      await expect(contenido(page).getByText(aviso, { exact: true })).toBeVisible();
      await expect(contenido(page).getByText(SIN_CONEXION)).toHaveCount(0);
      expect(api.contar(operacion)).toBe(1);
    });

    test(`D-F02-17, D-F02-22: ${nombre}: si se guarda pero la consulta falla, lo dice con "Reintentar", que repite la consulta y nunca el cambio`, async ({
      page,
      api,
    }) => {
      await abrirLectura(page);
      await preparar(page);
      api.fallar(CONSULTA_SALA, 'sin_conexion');
      await page.keyboard.press('Enter');

      await expect(estadoPagina(page)).toHaveText(`${aviso}. ${SIN_CONEXION}`);
      await expect(encabezado(page)).toBeFocused();
      await esperarCierre(page);
      await expect(contenido(page).locator('section')).toHaveCount(0);
      expect(api.contar(CONSULTA_SALA)).toBe(2);

      api.reparar(CONSULTA_SALA);
      await botonReintentar(page).click();
      await expect(estadoPagina(page)).toHaveText(aviso);
      await expect(botonReintentar(page)).toHaveCount(0);
      expect(api.contar(CONSULTA_SALA)).toBe(3);
      expect(api.contar(operacion)).toBe(1);
    });

    test(`D-F02-17: ${nombre}: mientras llegan los datos nuevos, la página no se vacía, sigue "Enviando…" y el foco no se mueve`, async ({
      page,
      api,
    }) => {
      await abrirLectura(page);
      await preparar(page);
      const anteriores = await page.locator('main section li').allTextContents();
      const entregar = api.retener(CONSULTA_SALA);
      await page.keyboard.press('Enter');
      await expect.poll(() => api.contar(CONSULTA_SALA)).toBe(2);
      await esperarPintado(page);

      await expect(boton(page)).toHaveText(ENVIANDO);
      await expect(boton(page)).toBeFocused();
      expect(await page.locator('main section li').allTextContents()).toEqual(anteriores);
      await expect(contenido(page).getByText(aviso, { exact: true })).toHaveCount(0);

      entregar();
      await expect(contenido(page).getByText(aviso, { exact: true })).toBeVisible();
      await esperarCierre(page);
      expect(await page.locator('main section li').allTextContents()).not.toEqual(anteriores);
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
        await abrirLectura(page);
        await preparar(page);
        expect(api.contar(CONSULTA_SESION)).toBe(1);
        api.fallar(operacion, fallo);
        cambiar(api);
        await page.keyboard.press('Enter');

        await expect(encabezado(page)).toHaveText(esperado);
        await expect(encabezado(page)).toBeFocused();
        await esperarCierre(page);
        expect(api.contar(operacion)).toBe(1);
        expect(api.contar(CONSULTA_SESION)).toBe(2);
      });
    }
  });
}

test.describe('D-F02-14 · El cuadro durante el envío', () => {
  test('D-F02-14, D-F02-23: no lo cierran "Cancelar" ni dos Escape, y "Eliminar puesto" no pasa a la confirmación; los dos se atenúan', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    await abrirPuestoConTeclado(page, 'A-05');
    const secundarios = [botonCancelar(page), cuadro(page).getByRole('button').nth(2)];
    const leerColor = (boton: Locator) => boton.evaluate((e) => getComputedStyle(e).color);
    const colorNormal = await leerColor(botonCancelar(page));
    for (const boton of secundarios) await expect(boton).not.toHaveAttribute('aria-disabled');

    const entregar = api.retener(ACTUALIZAR);
    await botonConfirmar(page).focus();
    await page.keyboard.press('Enter');
    await expect(botonConfirmar(page)).toHaveText(ENVIANDO);
    await expect(cuadro(page).getByRole('status')).toHaveText(ENVIANDO);
    for (const boton of secundarios) {
      await expect(boton).toHaveAttribute('aria-disabled', 'true');
      expect(await leerColor(boton)).not.toBe(colorNormal);
      await boton.focus();
      await page.keyboard.press('Enter');
      await esperarPintado(page);
      await expect(boton).toBeFocused();
    }
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await esperarPintado(page);
    await expect(cuadro(page)).toHaveAccessibleName('Puesto A-05');
    expect(await cuadro(page).evaluate((e) => e.matches(':modal'))).toBe(true);

    entregar();
    await expect(avisoPuestos(page)).toHaveText('Puesto A-05 deshabilitado');
    expect(api.contar(ACTUALIZAR)).toBe(1);
    expect(api.contar(ELIMINAR)).toBe(0);
  });
});

test.describe('CA-F02-05.4 · Lo que ya no existe', () => {
  for (const { nombre, operacion, preparar, boton, mensaje } of [deshabilitar, eliminar]) {
    test(`CA-F02-05.4, D-F02-23: ${nombre} un puesto que ya no existe lo dice, actualiza los demás y deja el foco en el título "Puestos"`, async ({
      page,
      api,
    }) => {
      await abrirLectura(page);
      await preparar(page);
      cambiarEnServidor(api, (lista) =>
        quitarA05(lista).map((uno) =>
          uno.fila === 'A' && uno.numero === 6 ? { ...uno, habilitado: false } : uno,
        ),
      );
      await page.keyboard.press('Enter');

      await expect(avisoPuestos(page)).toHaveText('El puesto A-05 ya no existe');
      await esperarCierre(page);
      await expect(tituloPuestos(page)).toBeFocused();
      await expect(puesto(page, 'A-05')).toHaveCount(0);
      await expect(puesto(page, 'A-06 Deshabilitado')).toBeVisible();
      await expect(estadoPagina(page)).toHaveText('');
      expect(api.contar(operacion)).toBe(1);
      expect(api.contar(CONSULTA_SALA)).toBe(2);
    });

    test(`CA-F02-05.4, D-F02-23: ${nombre} un puesto de una sala que ya no existe dice "Ya no existe", con un enlace a su biblioteca`, async ({
      page,
      api,
    }) => {
      await abrirLectura(page);
      await preparar(page);
      api.salas = [SALA_SILENCIOSA];
      await page.keyboard.press('Enter');

      await expect(estadoPagina(page)).toHaveText(YA_NO_EXISTE);
      await esperarCierre(page);
      await expect(encabezado(page)).toHaveText('Sala de lectura');
      await expect(encabezado(page)).toBeFocused();
      await expect(contenido(page).locator('section')).toHaveCount(0);
      await expect(contenido(page).getByRole('link', { name: 'Volver a Central' })).toBeVisible();
      expect(api.contar(operacion)).toBe(1);
    });

    test(`D-F02-23: ${nombre}: si con el 404 tampoco se puede pedir la sala, el cuadro sigue abierto y se puede reintentar`, async ({
      page,
      api,
    }) => {
      await abrirLectura(page);
      await preparar(page);
      cambiarEnServidor(api, quitarA05);
      api.fallar(CONSULTA_SALA, 'sin_conexion');
      await page.keyboard.press('Enter');

      await expect(mensaje(page)).toHaveText(SIN_CONEXION);
      await expect(boton(page)).toBeFocused();
      await expect(estadoPagina(page)).toHaveText('');

      api.reparar(CONSULTA_SALA);
      await page.keyboard.press('Enter');
      await expect(avisoPuestos(page)).toHaveText('El puesto A-05 ya no existe');
      await expect(tituloPuestos(page)).toBeFocused();
    });
  }

  test('CA-F02-05.4: añadir puestos a una sala que ya no existe dice "Ya no existe", con el foco en el título y sin otra consulta', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    await crear.preparar(page);
    api.salas = [SALA_SILENCIOSA];
    await page.keyboard.press('Enter');

    await expect(estadoPagina(page)).toHaveText(YA_NO_EXISTE);
    await expect(encabezado(page)).toHaveText('Sala de lectura');
    await expect(encabezado(page)).toBeFocused();
    await expect(contenido(page).getByText(PUESTOS_CREADOS)).toHaveCount(0);
    expect(api.contar(CONSULTA_SALA)).toBe(1);
  });
});

test.describe('D-F02-22 y D-F02-23 · Envío cortado que sí se había completado', () => {
  test('D-F02-22, D-F02-23: añadir: los puestos aparecen sin tocar el formulario, y el reintento dice que ya existen', async ({
    page,
    api,
  }) => {
    await page.clock.install();
    await abrirLectura(page);
    await crear.preparar(page);
    await pararReloj(page);
    api.retener(CREAR);
    await page.keyboard.press('Enter');
    await agotarEnvio(page, api, CREAR);

    await expect(puesto(page, 'D-02')).toBeVisible();
    await expect(avisoFormulario(page)).toHaveText(SIN_CONEXION);
    await expect(campo(page, 'Fila')).toHaveValue('D');
    await expect(botonCrear(page)).toBeFocused();

    await page.clock.resume();
    api.retener(CREAR)();
    await page.keyboard.press('Enter');
    await expect(avisoFormulario(page)).toHaveText('Ya existen estos puestos: D-01, D-02');
    await expect(puestos(page)).toHaveCount(34);
    await expect(contenido(page).getByText(PUESTOS_CREADOS)).toHaveCount(0);
  });

  test('D-F02-22: añadir: si la consulta de después también falla, los puestos, lo escrito y el mensaje siguen, sin "Reintentar"', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    await crear.preparar(page);
    api.fallar(CREAR, 'sin_conexion');
    api.fallar(CONSULTA_SALA, 'sin_conexion');
    await page.keyboard.press('Enter');
    await expect.poll(() => api.contar(CONSULTA_SALA)).toBe(2);
    await esperarPintado(page);

    await expect(avisoFormulario(page)).toHaveText(SIN_CONEXION);
    await expect(campo(page, 'Fila')).toHaveValue('D');
    await expect(puestos(page)).toHaveCount(32);
    await expect(estadoPagina(page)).toHaveText('');
    await expect(botonReintentar(page)).toHaveCount(0);
  });

  test('D-F02-23: añadir: si otro administrador acaba de añadir uno, el rechazo también lo muestra en la sala', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    await crear.preparar(page);
    cambiarEnServidor(api, (lista) => [
      ...lista,
      {
        id: '5f0c8a52-6d0e-4c57-9a55-000000009901',
        fila: 'D',
        numero: 1,
        habilitado: true,
      },
    ]);
    await page.keyboard.press('Enter');
    await expect(avisoFormulario(page)).toHaveText('Ya existen estos puestos: D-01');
    await expect(puesto(page, 'D-01')).toBeVisible();
    await expect(puesto(page, 'D-02')).toHaveCount(0);
    await expect(campo(page, 'Fila')).toHaveValue('D');
  });

  for (const { cambio, reintento } of [
    { cambio: deshabilitar, reintento: 'Puesto A-05 deshabilitado' },
    { cambio: eliminar, reintento: 'El puesto A-05 ya no existe' },
  ]) {
    test(`D-F02-23: ${cambio.nombre}: el cuadro sigue abierto, y el reintento dice "${reintento}"`, async ({
      page,
      api,
    }) => {
      await page.clock.install();
      await abrirLectura(page);
      await cambio.preparar(page);
      await pararReloj(page);
      api.retener(cambio.operacion);
      await page.keyboard.press('Enter');
      await agotarEnvio(page, api, cambio.operacion);
      await expect(cuadro(page)).toBeVisible();

      await page.clock.resume();
      api.retener(cambio.operacion)();
      await page.keyboard.press('Enter');
      await expect(avisoPuestos(page)).toHaveText(reintento);
      await esperarCierre(page);
    });
  }

  test('D-F02-23: deshabilitar: si se cierra sin reintentar, los puestos se actualizan sin avisar y el foco sigue en el puesto', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    await deshabilitar.preparar(page);
    api.fallar(ACTUALIZAR, 'sin_conexion');
    await page.keyboard.press('Enter');
    await expect(cuadro(page).getByRole('alert')).toHaveText(SIN_CONEXION);
    // Aunque no llegó la respuesta, se había guardado.
    cambiarEnServidor(api, (lista) =>
      lista.map((uno) => (esA05(uno) ? { ...uno, habilitado: false } : uno)),
    );
    await page.keyboard.press('Escape');

    await expect(puesto(page, 'A-05 Deshabilitado')).toBeFocused();
    await expect(avisoPuestos(page)).toHaveText('');
    await expect(estadoPagina(page)).toHaveText('');
    expect(api.contar(CONSULTA_SALA)).toBe(2);

    // Al abrirlo otra vez no hay nada pendiente: cerrarlo ya no pide nada.
    await abrirPuestoConTeclado(page, 'A-05 Deshabilitado');
    await page.keyboard.press('Escape');
    await esperarCierre(page);
    await esperarPintado(page);
    expect(api.contar(CONSULTA_SALA)).toBe(2);
  });

  test('D-F02-23, CA-RNF-F02-04.2: eliminar: si se cierra sin reintentar y el puesto ya no está, el foco pasa al título "Puestos"', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    await eliminar.preparar(page);
    api.fallar(ELIMINAR, 'sin_conexion');
    await page.keyboard.press('Enter');
    await expect(cuadro(page).getByRole('alert')).toHaveText(SIN_CONEXION);
    cambiarEnServidor(api, quitarA05);
    const entregar = api.retener(CONSULTA_SALA);
    await botonCancelar(page).focus();
    await page.keyboard.press('Enter');
    await esperarCierre(page);
    await expect(puesto(page, 'A-05')).toBeFocused();

    entregar();
    await expect(puesto(page, 'A-05')).toHaveCount(0);
    await expect(tituloPuestos(page)).toBeFocused();
    await expect(avisoPuestos(page)).toHaveText('');
  });

  test('D-F02-23: al cerrar sin reintentar, si la consulta también falla no cambia nada', async ({
    page,
    api,
  }) => {
    await abrirLectura(page);
    await eliminar.preparar(page);
    api.fallar(ELIMINAR, 'sin_conexion');
    api.fallar(CONSULTA_SALA, 'sin_conexion');
    await page.keyboard.press('Enter');
    await expect(cuadro(page).getByRole('alert')).toHaveText(SIN_CONEXION);
    await page.keyboard.press('Escape');
    await expect.poll(() => api.contar(CONSULTA_SALA)).toBe(2);
    await esperarPintado(page);

    await expect(puestos(page)).toHaveCount(32);
    await expect(puesto(page, 'A-05')).toBeFocused();
    await expect(estadoPagina(page)).toHaveText('');
    await expect(botonReintentar(page)).toHaveCount(0);
  });
});

test.describe('D-F02-22 · Salir de la página durante un envío', () => {
  /** Abre la sala silenciosa y después la de lectura, sin recargar: la primera queda dos entradas más atrás. */
  async function abrirLecturaDesdeSilenciosa(page: Page): Promise<void> {
    await page.goto(RUTA_SILENCIOSA);
    await expect(encabezado(page)).toHaveText('Sala silenciosa');
    await migas(page).getByRole('link', { name: 'Central' }).click();
    await contenido(page).getByRole('link', { name: 'Sala de lectura' }).click();
    await expect(encabezado(page)).toHaveText('Sala de lectura');
  }

  /** La página nueva es la sala silenciosa, tal como estaba, y sin ningún aviso de la anterior. */
  async function comprobarSilenciosa(page: Page): Promise<void> {
    await expect(encabezado(page)).toHaveText('Sala silenciosa');
    await expect(page).toHaveURL(RUTA_SILENCIOSA);
    await expect(estadoPagina(page)).toHaveText('');
    await expect(puestos(page)).toHaveCount(12);
    await expect(avisoPuestos(page)).toHaveText('');
    await esperarCierre(page);
  }

  const NO_ENCONTRADO: Fallo = {
    estado: 404,
    codigo: 'NO_ENCONTRADO',
    mensaje: 'Recurso no encontrado',
  };

  for (const { caso, cambio, fallo } of [
    { caso: 'añadir', cambio: crear },
    { caso: 'añadir, cortado', cambio: crear, fallo: 'sin_conexion' },
    { caso: 'deshabilitar', cambio: deshabilitar },
    { caso: 'deshabilitar, con un 404', cambio: deshabilitar, fallo: NO_ENCONTRADO },
    { caso: 'eliminar', cambio: eliminar },
  ] as readonly { caso: string; cambio: Cambio; fallo?: Fallo }[]) {
    test(`D-F02-22, D-F02-23: salir durante un envío (${caso}): su respuesta no anula la consulta de la página nueva`, async ({
      page,
      api,
    }) => {
      await abrirLecturaDesdeSilenciosa(page);
      if (fallo !== undefined) api.fallar(cambio.operacion, fallo);
      const responder = await enviarSinRespuesta(page, api, cambio.operacion, cambio.preparar);

      const entregarConsulta = api.retener(CONSULTA_SALA);
      const anteriores = api.contar(CONSULTA_SALA);
      await moverEnHistorial(page, -2);
      await expect.poll(() => api.contar(CONSULTA_SALA)).toBe(anteriores + 1);
      await responder();
      entregarConsulta();

      await comprobarSilenciosa(page);
      expect(api.contar(CONSULTA_SALA)).toBe(anteriores + 1);
    });
  }

  test('D-F02-23: salir mientras se vuelve a pedir la sala tras un 404: tampoco cambia nada en la página nueva', async ({
    page,
    api,
  }) => {
    await abrirLecturaDesdeSilenciosa(page);
    await deshabilitar.preparar(page);
    cambiarEnServidor(api, quitarA05);
    const entregar = api.retener(CONSULTA_SALA);
    const anteriores = api.contar(CONSULTA_SALA);
    await page.keyboard.press('Enter');
    await expect.poll(() => api.contar(CONSULTA_SALA)).toBe(anteriores + 1);
    await moverEnHistorial(page, -2);
    await expect.poll(() => api.contar(CONSULTA_SALA)).toBe(anteriores + 2);
    entregar();
    await comprobarSilenciosa(page);
    await esperarPintado(page);
    await comprobarSilenciosa(page);
  });
});
