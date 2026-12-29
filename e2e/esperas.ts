import { type Page, expect } from '@playwright/test';
import type { ApiSimulada, Operacion } from './api-simulada.ts';
import { encabezado } from './cuentas-de-prueba.ts';

// Carga, límite de 6 s y "Reintentar" de una consulta, comunes a avisos.spec.ts y catalogo-paginas.spec.ts.

/** De spec.md. */
export const SIN_CONEXION = 'No se puede conectar con el servidor';
/** De plan.md (D-F01-12): la spec dice "puede reintentar", sin fijar el texto del botón. */
const REINTENTAR = 'Reintentar';

export const estado = (page: Page) => page.getByRole('main').getByRole('status');
/** La región de la página, y no las de sus formularios ni la de un cuadro de confirmación. */
export const estadoPagina = (page: Page) => page.locator('main > [role="status"]');
export const botonReintentar = (page: Page) => page.getByRole('button', { name: REINTENTAR });

// --- Reloj parado: el tiempo de la página solo avanza con `runFor` ----------------------------------------------------

export async function abrirConRelojParado(page: Page, ruta: string): Promise<void> {
  const inicio = new Date('2026-01-01T10:00:00Z').getTime();
  await page.clock.install({ time: inicio });
  await page.clock.pauseAt(inicio + 1000);
  await page.goto(ruta);
}

/** Espera a que lleguen `total` peticiones. El cliente de Better Auth consulta la sesión en un temporizador: hay que avanzar. */
export async function esperarPeticiones(
  page: Page,
  api: ApiSimulada,
  operacion: Operacion,
  total: number,
): Promise<void> {
  await expect(async () => {
    await page.clock.runFor(1);
    expect(api.contar(operacion)).toBe(total);
  }).toPass();
}

/** Con la consulta recién enviada y sin respuesta: a los 5,9 s sigue `textoEspera` y a los 6 s aparece el mensaje. */
export async function comprobarLimite(page: Page, textoEspera: string): Promise<void> {
  // En dos pasos: un mensaje que saliera antes de los 5 s habría tenido tiempo de pintarse.
  await page.clock.runFor(5000);
  await page.clock.runFor(900);
  await expect(estado(page)).toHaveText(textoEspera);
  await expect(page.getByText(SIN_CONEXION)).toHaveCount(0);

  await page.clock.runFor(100);
  await expect(estado(page)).toHaveText(SIN_CONEXION);
  await expect(botonReintentar(page)).toBeVisible();
}

/**
 * Pulsa "Reintentar" dos veces: la primera tampoco tiene respuesta y la segunda sí. La consulta debe estar retenida y haber
 * fallado ya una vez.
 */
export async function comprobarReintentos(
  page: Page,
  api: ApiSimulada,
  operacion: Operacion,
  { textoEspera, entregar }: { textoEspera: string; entregar: () => void },
): Promise<void> {
  // Con el ratón solo la primera vez: la segunda, el foco tiene que seguir en el botón para que Intro lo pulse.
  await botonReintentar(page).click();
  await esperarPeticiones(page, api, operacion, 2);
  await expect(estado(page)).toHaveText(textoEspera);
  await expect(botonReintentar(page)).toBeFocused();
  await comprobarLimite(page, textoEspera);
  await expect(botonReintentar(page)).toBeFocused();

  await page.keyboard.press('Enter');
  await esperarPeticiones(page, api, operacion, 3);
  await expect(estado(page)).toHaveText(textoEspera);
  await expect(botonReintentar(page)).toBeFocused();

  entregar();
  await expect(botonReintentar(page)).toHaveCount(0);
  await expect(encabezado(page)).toBeFocused();
}
