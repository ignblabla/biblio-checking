import { type Page, expect } from '@playwright/test';
import { test, USUARIO } from './api-simulada.ts';
import { comprobarAxe } from './axe.ts';
import { botonCierre, encabezado, navegacion } from './cuentas-de-prueba.ts';
import {
  CLAVE,
  describir,
  ENLACES_EN_FRASE,
  esperarPagina,
  esperarSinSesion,
  ESTADOS,
  NAVEGACION_SIN_SESION,
  PAGINAS,
} from './estados.ts';

// Accesibilidad de las páginas de F01 con la API simulada (D-F01-16): axe, título, foco, teclado y tamaño mínimo.

test.describe('RNF-F01-06 · axe', () => {
  for (const { nombre, ruta, preparar, actuar, esperar } of ESTADOS) {
    test(`CA-RNF-F01-06.1: ${nombre}: axe no encuentra infracciones`, async ({ page, api }) => {
      preparar(api);
      await page.goto(ruta);
      await actuar?.(page);
      await esperar(page);

      await comprobarAxe(page);

      // El estado no ha cambiado durante el análisis: es el que se ha analizado.
      await esperar(page);
    });
  }
});

// --- Páginas: título, foco, tabulador y tamaño ------------------------------------------------------------------------

/** Pulsa el tabulador hasta salir de la página, o volver al principio, y devuelve los elementos que reciben el foco. */
async function recorrerConTabulador(page: Page): Promise<string[]> {
  const enfocado = page.locator(':focus');
  const recorridos: string[] = [];
  // El máximo solo evita un bucle sin fin: ninguna página tiene tantas paradas.
  while (recorridos.length < 100) {
    await page.keyboard.press('Tab');
    if ((await enfocado.count()) === 0) break;
    const nombre = await enfocado.evaluate(describir);
    if (nombre === recorridos[0]) break;
    recorridos.push(nombre);
  }
  return recorridos;
}

test.describe('CA-RNF-F01-06.2 · Título y foco', () => {
  for (const pagina of PAGINAS) {
    const { nombre, ruta, titulo, enlace, preparar, paradas } = pagina;

    test(`CA-RNF-F01-06.2: ${nombre}: título propio; en la primera carga el foco no se mueve y el tabulador no pasa por el encabezado`, async ({
      page,
      api,
    }) => {
      preparar(api);
      await page.goto(ruta);
      await esperarPagina(page, pagina);

      // Ningún elemento tiene el foco: lo tiene el documento.
      await expect(page.locator(':focus')).toHaveCount(0);
      await expect(page.locator('body')).toBeFocused();

      const recorridos = await recorrerConTabulador(page);
      expect(recorridos).toEqual(paradas);
      expect(recorridos).not.toContain(`H1 ${titulo}`);
    });

    test(`CA-RNF-F01-06.2: ${nombre}: al navegar, el título cambia y el foco pasa a su encabezado`, async ({
      page,
      api,
    }) => {
      preparar(api);
      const enlaceInicio = navegacion(page).getByRole('link', { name: 'Inicio' });
      if (enlace === undefined) {
        await page.goto(ruta);
        await esperarPagina(page, pagina);
        await enlaceInicio.click();
        await expect(page).toHaveTitle('SitioLibre');
        await page.goBack();
      } else {
        await page.goto(ruta === '/' ? '/registro' : '/');
        await expect(encabezado(page)).not.toHaveText(titulo);
        await navegacion(page).getByRole('link', { name: enlace }).click();
      }

      await esperarPagina(page, pagina);
      await expect(page).toHaveURL(ruta);
      await expect(encabezado(page)).toBeFocused();
      // Control: el foco está en un H1, que es lo que el recorrido con el tabulador no debe encontrar.
      expect(await page.locator(':focus').evaluate(describir)).toBe(`H1 ${titulo}`);
    });
  }
});

test.describe('RNF-F01-06 · Uso con el teclado', () => {
  test('RNF-F01-06: se inicia sesión solo con el teclado', async ({ page, api }) => {
    const cuerpos: unknown[] = [];
    page.on('request', (peticion) => {
      if (peticion.method() === 'POST') cuerpos.push(peticion.postDataJSON());
    });
    await page.goto('/iniciar-sesion');
    await esperarSinSesion(page);

    /** Pulsa el tabulador las veces necesarias para pasar por esos elementos, en ese orden. */
    async function avanzarPor(elementos: readonly string[]): Promise<void> {
      for (const elemento of elementos) {
        await page.keyboard.press('Tab');
        expect(await page.locator(':focus').evaluate(describir)).toBe(elemento);
      }
    }

    await avanzarPor([...NAVEGACION_SIN_SESION, 'campo Email']);
    await page.keyboard.type(USUARIO.email);
    await avanzarPor(['campo Contraseña']);
    await page.keyboard.type(CLAVE);
    await avanzarPor(['botón Iniciar sesión']);
    await page.keyboard.press('Space');

    await expect(botonCierre(page)).toBeVisible();
    await expect(page).toHaveURL('/');
    expect(cuerpos).toEqual([{ email: USUARIO.email, password: CLAVE }]);
    expect(api.contar('POST /api/auth/sign-in/email')).toBe(1);
  });
});

test.describe('D-F01-13 · Tamaño mínimo', () => {
  /** WCAG 2.2 AA, 2.5.8. axe no basta: acepta un enlace más bajo si tiene espacio libre alrededor. */
  const MINIMO_PX = 24;

  for (const pagina of PAGINAS) {
    const { nombre, ruta, preparar, paradas } = pagina;

    test(`D-F01-13: ${nombre}: los campos, los botones y los enlaces sueltos miden al menos 24 × 24 px`, async ({
      page,
      api,
    }) => {
      preparar(api);
      await page.goto(ruta);
      await esperarPagina(page, pagina);

      const medidos: string[] = [];
      const pequenos: string[] = [];
      for (const elemento of await page.locator('a, button, input, select').all()) {
        // El campo del gestor de contraseñas está oculto: no tiene tamaño.
        const caja = await elemento.boundingBox();
        if (caja === null) continue;
        const descripcion = await elemento.evaluate(describir);
        if (ENLACES_EN_FRASE.includes(descripcion)) continue;
        medidos.push(descripcion);
        if (caja.width < MINIMO_PX || caja.height < MINIMO_PX) {
          pequenos.push(
            `${descripcion}: ${caja.width.toFixed(1)} × ${caja.height.toFixed(1)} px (ancho × alto)`,
          );
        }
      }

      // Se han medido todos: los mismos elementos por los que pasa el tabulador, menos los enlaces dentro de una frase.
      expect(medidos).toEqual(paradas.filter((parada) => !ENLACES_EN_FRASE.includes(parada)));
      expect(pequenos).toEqual([]);
    });
  }
});
