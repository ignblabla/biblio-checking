import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page, type Route, test } from '@playwright/test';

const RUTA_SALUD = '/api/salud';

const TEXTO_COMPROBANDO = 'Comprobando el estado del sistema…';

/** Reglas A y AA de WCAG 2.0, 2.1 y 2.2, más las de buenas prácticas de axe (D-F00-22). */
const REGLAS_AXE = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

const responderOperativo = (route: Route) =>
  route.fulfill({ status: 200, json: { estado: 'ok', bd: 'ok', version: 'abc1234' } });

const responderDegradado = (route: Route) =>
  route.fulfill({ status: 503, json: { estado: 'degradado', bd: 'error', version: 'abc1234' } });

const rechazarConexion = (route: Route) => route.abort('connectionrefused');

/** Los tres estados de la página (plan de F00 §6), simulados en el navegador (D-F00-22). */
const ESTADOS = [
  { nombre: 'operativo', texto: 'Sistema operativo', responder: responderOperativo },
  { nombre: 'degradado', texto: 'Sistema con incidencias', responder: responderDegradado },
  {
    nombre: 'API inaccesible',
    texto: 'No se puede conectar con el servidor',
    responder: rechazarConexion,
  },
];

/** Abre la página de inicio con la consulta de salud interceptada. */
async function abrirInicio(page: Page, responder: (route: Route) => Promise<void>): Promise<void> {
  await page.route(RUTA_SALUD, responder);
  await page.goto('/');
}

test.describe('RF-F00-02 · Estado del sistema', () => {
  test('CA-F00-02.1: con el sistema real operativo muestra "SitioLibre" y "Sistema operativo"', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('SitioLibre');
    await expect(page.getByText('Sistema operativo', { exact: true })).toBeVisible();
  });

  test('CA-F00-02.2: si la base de datos no responde muestra "Sistema con incidencias"', async ({
    page,
  }) => {
    await abrirInicio(page, responderDegradado);

    await expect(page.getByText('Sistema con incidencias', { exact: true })).toBeVisible();
  });

  test('CA-F00-02.3: si la API no responde muestra "No se puede conectar con el servidor"', async ({
    page,
  }) => {
    await abrirInicio(page, rechazarConexion);

    await expect(
      page.getByText('No se puede conectar con el servidor', { exact: true }),
    ).toBeVisible();
  });

  for (const { nombre, texto, responder } of ESTADOS) {
    test(`CA-F00-02.4: anuncia con texto el estado ${nombre} en la región role="status"`, async ({
      page,
    }) => {
      const respuesta = Promise.withResolvers<void>();
      await abrirInicio(page, async (route) => {
        await respuesta.promise;
        await responder(route);
      });

      // Un lector de pantalla solo anuncia el cambio si la región ya existía: debe ser el mismo elemento.
      const region = page.getByRole('status');
      await expect(region).toHaveText(TEXTO_COMPROBANDO);
      const elementoInicial = await region.elementHandle();

      respuesta.resolve();

      await expect(region).toHaveText(texto);
      await expect(region).toBeVisible();
      expect(await elementoInicial?.textContent()).toBe(texto);
    });
  }
});

test.describe('RF-F00-03 · Versión visible', () => {
  test('CA-F00-03.1: muestra "Versión abc1234" si la consulta de salud informa de ella', async ({
    page,
  }) => {
    await abrirInicio(page, responderOperativo);

    await expect(page.getByText('Versión abc1234', { exact: true })).toBeVisible();
  });

  test('CA-F00-03.2: si la API no responde no muestra ninguna versión', async ({ page }) => {
    await abrirInicio(page, rechazarConexion);

    // Primero el mensaje de error: antes de la respuesta tampoco hay versión.
    await expect(page.getByRole('status')).toHaveText('No se puede conectar con el servidor');
    await expect(page.getByText(/versión/i)).toHaveCount(0);
  });
});

test.describe('RNF-F00-04 · Mismo origen', () => {
  test('CA-RNF-F00-04.1: al recargar en una ruta interna se muestra la aplicación', async ({
    page,
  }) => {
    await page.goto('/ruta-interna-de-prueba');
    const recarga = await page.reload();

    expect(recarga?.status()).toBe(200);
    await expect(page).toHaveURL('/ruta-interna-de-prueba');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('SitioLibre');
    await expect(page.getByRole('status')).toHaveText('Sistema operativo');
  });
});

test.describe('RNF-F00-09 · Accesibilidad base', () => {
  test('RNF-F00-09: declara el idioma español, un título y un único encabezado principal', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page).toHaveTitle('SitioLibre');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  });

  for (const { nombre, texto, responder } of ESTADOS) {
    test(`RNF-F00-09: axe no encuentra infracciones en el estado ${nombre}`, async ({ page }) => {
      await abrirInicio(page, responder);
      await expect(page.getByRole('status')).toHaveText(texto);

      const { violations, passes, incomplete } = await new AxeBuilder({ page })
        .withTags(REGLAS_AXE)
        .analyze();

      expect(violations).toEqual([]);
      // Una regla que axe no puede evaluar no cuenta como infracción: el contraste debe estar evaluado.
      expect(passes.map(({ id }) => id)).toContain('color-contrast');
      expect(incomplete.map(({ id }) => id)).not.toContain('color-contrast');
    });
  }
});
