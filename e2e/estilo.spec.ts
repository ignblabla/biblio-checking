import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { type Page, expect } from '@playwright/test';
import { test } from './api-simulada.ts';
import { encabezado } from './cuentas-de-prueba.ts';

// Estilo común de la web (F10). Solo se simula la API: el CSS, la letra y el icono los sirve la aplicación compilada.

const NOMBRE_LETRA = 'Atkinson Hyperlegible Next';
/** Archivo de la letra con los caracteres del español, con el hash que añade Vite. */
const LETRA_LATINA = /atkinson-hyperlegible-next-latin-wght-normal-[^/]+\.woff2$/;
/** Caracteres de otros idiomas: solo se descarga si un texto los usa (C-10). */
const LETRA_OTROS_IDIOMAS = /-latin-ext-/;

const estaVisible = async (page: Page) => {
  await expect(encabezado(page)).toHaveText('SitioLibre');
  await expect(encabezado(page)).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Sistema operativo');
  await expect(page.getByRole('status')).toBeVisible();
};

test.describe('RF-F10-01 · Tejuelo', () => {
  test('CA-F10-01.3: la pestaña tiene un icono propio, que es una imagen SVG', async ({
    page,
    request,
  }) => {
    /** Lo que responde esa dirección, y si el navegador puede dibujarla. */
    async function consultarIcono(direccion: string) {
      const respuesta = await request.get(direccion);
      const esImagen = await page.evaluate(async (src) => {
        const imagen = new Image();
        imagen.src = src;
        return imagen.decode().then(
          () => true,
          () => false,
        );
      }, direccion);
      return {
        estado: respuesta.status(),
        tipo: respuesta.headers()['content-type']?.split(';')[0],
        esImagen,
      };
    }

    await page.goto('/');
    const direccion = await page.locator('link[rel="icon"]').getAttribute('href');

    expect(await consultarIcono(direccion ?? '')).toEqual({
      estado: 200,
      tipo: 'image/svg+xml',
      esImagen: true,
    });
    // Control: una dirección que no existe también responde 200, pero con el HTML de la web (D-F00-07).
    expect(await consultarIcono('/no-existe.svg')).toEqual({
      estado: 200,
      tipo: 'text/html',
      esImagen: false,
    });
  });
});

test.describe('RNF-F10-08 · Letra propia', () => {
  for (const ruta of [
    '/',
    '/registro',
    '/iniciar-sesion',
    '/perfil',
    '/administracion',
    '/no-existe',
  ]) {
    test(`CA-RNF-F10-08.1: ${ruta} no hace ninguna petición a otro servidor`, async ({
      page,
      api,
      baseURL,
    }) => {
      api.tieneSesion = ruta === '/perfil' || ruta === '/administracion';
      const peticiones: string[] = [];
      page.on('request', (peticion) => peticiones.push(peticion.url()));

      await page.goto(ruta);
      await expect(page).toHaveURL(ruta);
      await expect(encabezado(page)).toBeVisible();
      // Control: la lista ve las peticiones, también la de la letra.
      await expect.poll(() => peticiones.filter((url) => LETRA_LATINA.test(url))).toHaveLength(1);
      await page.waitForLoadState('networkidle');

      const origen = new URL(baseURL ?? '').origin;
      expect(peticiones.filter((url) => new URL(url).origin !== origen)).toEqual([]);
    });
  }

  test('CA-RNF-F10-08.2: si la letra no se puede descargar, el texto se ve con la del sistema', async ({
    page,
  }) => {
    const sesionCdp = await page.context().newCDPSession(page);
    await sesionCdp.send('DOM.enable');
    await sesionCdp.send('CSS.enable');

    /** Letras con las que Chromium ha pintado de verdad el elemento, y si son descargadas. */
    async function listarLetras(selector: string) {
      const { root } = await sesionCdp.send('DOM.getDocument');
      const { nodeId } = await sesionCdp.send('DOM.querySelector', {
        nodeId: root.nodeId,
        selector,
      });
      const { fonts } = await sesionCdp.send('CSS.getPlatformFontsForNode', { nodeId });
      return fonts.map(({ familyName, isCustomFont }) => ({ familyName, isCustomFont }));
    }

    // Control: sin bloquearla, la misma consulta devuelve la letra descargada.
    await page.goto('/');
    await estaVisible(page);
    for (const selector of ['h1', '[role="status"]']) {
      await expect
        .poll(() => listarLetras(selector))
        .toEqual([{ familyName: expect.stringContaining(NOMBRE_LETRA), isCustomFont: true }]);
    }

    const fallidas: string[] = [];
    page.on('requestfailed', (peticion) => fallidas.push(peticion.url()));
    await page.route('**/*.woff2', (route) => route.abort());
    await page.reload();

    await expect.poll(() => fallidas.filter((url) => LETRA_LATINA.test(url))).toHaveLength(1);
    await estaVisible(page);
    for (const selector of ['h1', '[role="status"]']) {
      const letras = await listarLetras(selector);
      expect(letras).not.toEqual([]);
      expect(letras.filter(({ isCustomFont }) => isCustomFont)).toEqual([]);
    }
    await expect(page.locator('body')).toHaveCSS('font-family', /, system-ui, sans-serif$/);
    // `swap`: el texto se ve desde el primer momento, sin esperar a la descarga.
    const modos = await page.evaluate(() => [...document.fonts].map(({ display }) => display));
    expect(new Set(modos)).toEqual(new Set(['swap']));
  });
});

test.describe('RNF-F10-09 · Rendimiento', () => {
  test('CA-RNF-F10-09.1: el estilo y la letra ocupan como máximo 60 kB comprimidos', () => {
    /** 1 kB = 1000 bytes, la lectura más estricta. */
    const MAXIMO_BYTES = 60_000;
    const carpeta = resolve(import.meta.dirname, '../apps/web/dist/assets');
    const archivos = readdirSync(carpeta).map((nombre) => ({
      nombre,
      contenido: readFileSync(resolve(carpeta, nombre)),
    }));
    const estilos = archivos.filter(({ nombre }) => nombre.endsWith('.css'));
    // Todas menos la de otros idiomas: una letra añadida después también cuenta.
    const letras = archivos.filter(
      ({ nombre }) => /\.woff2?$/.test(nombre) && !LETRA_OTROS_IDIOMAS.test(nombre),
    );

    // Control: se ha medido lo que se quería medir.
    expect(estilos).not.toEqual([]);
    expect(letras.filter(({ nombre }) => LETRA_LATINA.test(nombre))).toHaveLength(1);
    expect([...estilos, ...letras].filter(({ contenido }) => contenido.length === 0)).toEqual([]);

    // Un .woff2 ya está comprimido.
    const bytes =
      estilos.reduce((suma, { contenido }) => suma + gzipSync(contenido).length, 0) +
      letras.reduce((suma, { contenido }) => suma + contenido.length, 0);
    expect(bytes).toBeLessThanOrEqual(MAXIMO_BYTES);
  });
});

test.describe('RNF-F10-06 · Movimiento', () => {
  // Solo los enlaces, lo único que cambia de estado en base.css. Uno del contenido: los de la cabecera tienen sus propios
  // colores (D-F10-07).
  test('CA-RNF-F10-06.1: con movimiento reducido, un enlace cambia de color al instante', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/no-existe');
    await expect(encabezado(page)).toHaveText('Página no encontrada');
    const enlace = page.getByRole('main').getByRole('link', { name: 'Ir a la página de inicio' });
    await expect(enlace).toHaveCSS('color', 'rgb(28, 90, 69)');
    await expect(enlace).toHaveCSS('transition-duration', '0s');

    await enlace.hover();
    await expect(enlace).toHaveCSS('color', 'rgb(20, 63, 49)');
    // El subrayado se conserva: el enlace no se distingue solo por el color (D-F10-03).
    await expect(enlace).toHaveCSS('text-decoration-line', 'underline');

    // Control: sin la preferencia, el mismo enlace sí tiene transición.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(enlace).toHaveCSS('transition-duration', '0.12s');
  });
});
