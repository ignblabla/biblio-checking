import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Reglas A y AA de WCAG 2.0, 2.1 y 2.2, más las de buenas prácticas de axe (D-F00-22). */
const REGLAS_AXE = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/**
 * Analiza la página tal como está: antes hay que esperar al texto que define el estado que se quiere analizar. Con un cuadro
 * modal abierto analiza el cuadro: lo de detrás no se puede usar, y se analiza en su propio estado.
 */
export async function comprobarAxe(page: Page): Promise<void> {
  const analisis = new AxeBuilder({ page }).withTags(REGLAS_AXE);
  if ((await page.locator('dialog[open]').count()) > 0) analisis.include('dialog[open]');
  const { violations, passes, incomplete } = await analisis.analyze();

  expect(violations).toEqual([]);
  // Una regla que axe no puede evaluar no cuenta como infracción: el contraste debe estar evaluado.
  expect(passes.map(({ id }) => id)).toContain('color-contrast');
  expect(incomplete.map(({ id }) => id)).not.toContain('color-contrast');
}
