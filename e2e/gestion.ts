import { type Page, expect } from '@playwright/test';
import type { ApiSimulada, Operacion } from './api-simulada.ts';
import { SIN_CONEXION } from './esperas.ts';

// Lo común a gestion-salas.spec.ts y gestion-puestos.spec.ts: el cuadro de confirmación, el reloj y los envíos sin respuesta.
// estados.ts también usa la espera del cuadro.

export const contenido = (page: Page) => page.getByRole('main');
export const apartado = (page: Page, titulo: string) =>
  contenido(page)
    .locator('section')
    .filter({ has: page.getByRole('heading', { level: 2, name: titulo, exact: true }) });
export const migas = (page: Page) => page.getByRole('navigation', { name: 'Ruta de navegación' });
export const cuadro = (page: Page) => page.getByRole('dialog');
export const botonCancelar = (page: Page) => cuadro(page).getByRole('button', { name: 'Cancelar' });
/** El segundo: su texto cambia durante el envío. */
export const botonConfirmar = (page: Page) => cuadro(page).getByRole('button').nth(1);

/**
 * El cuadro no atiende al ratón ni al toque en sus primeros 500 ms (D-F02-23), y nada avisa de que han pasado: no se ve ni se
 * anuncia. Por eso la espera es fija. Es la única de los tests, con 100 ms de margen.
 *
 * Los 500 ms se miden con `performance.now()` de la página. Con `page.clock.install()` ese reloj sigue avanzando, así que la
 * espera sirve. Con el reloj parado, no: ahí hay que abrir el cuadro antes de pararlo.
 */
const ESPERA_CUADRO_MS = 600;

/** Espera a que el cuadro recién abierto se vea y atienda al ratón. */
export async function esperarCuadroListo(page: Page): Promise<void> {
  await expect(cuadro(page)).toBeVisible();
  await page.waitForTimeout(ESPERA_CUADRO_MS);
}

/** Dos fotogramas: lo que la web fuera a mostrar tras la última acción ya está pintado. */
export async function esperarPintado(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise((resolver) => requestAnimationFrame(() => requestAnimationFrame(resolver))),
  );
}

/** Para el reloj con la página ya cargada: desde aquí el tiempo solo avanza con `runFor`. */
export async function pararReloj(page: Page): Promise<void> {
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
}

/** Agota los 15 s de un envío que ha llegado a la API y cuya respuesta no llega. */
export async function agotarEnvio(
  page: Page,
  api: ApiSimulada,
  operacion: Operacion,
): Promise<void> {
  await expect.poll(() => api.contar(operacion)).toBe(1);
  // En dos pasos: un mensaje que saliera antes de los 14 s habría tenido tiempo de pintarse.
  await page.clock.runFor(14_000);
  await page.clock.runFor(900);
  await expect(contenido(page).getByText(SIN_CONEXION)).toHaveCount(0);
  await page.clock.runFor(100);
  await expect(contenido(page).getByText(SIN_CONEXION, { exact: true })).toBeVisible();
}

export const moverEnHistorial = (page: Page, pasos: number) =>
  page.evaluate((n) => history.go(n), pasos);

/** Hace el cambio, cuya respuesta queda retenida. Devuelve cómo entregarla y esperar a que la web la procese. */
export async function enviarSinRespuesta(
  page: Page,
  api: ApiSimulada,
  operacion: Operacion,
  preparar: (page: Page) => Promise<void>,
): Promise<() => Promise<void>> {
  const entregar = api.retener(operacion);
  await preparar(page);
  const enviada = page.waitForRequest((peticion) => peticion.method() === operacion.split(' ')[0]);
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
