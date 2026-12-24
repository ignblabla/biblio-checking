import { randomInt, randomUUID } from 'node:crypto';
import { type APIRequestContext, type Page, expect, test as base } from '@playwright/test';

// Cuentas y acciones comunes de los E2E con la API real (D-F01-16). Cada test crea las suyas en `sitiolibre_e2e`.

export type CuentaPrueba = { email: string; nombre: string; clave: string };

/** Email que no tiene ninguna cuenta. El dominio `.invalid` no puede existir. */
export function crearEmail(): string {
  return `ana-${randomUUID()}@prueba.invalid`;
}

/** IP privada al azar: los límites de la API cuentan por IP, y los tests no deben compartir contador. */
function crearIp(): string {
  return `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
}

type Utilidades = {
  /**
   * Registra una cuenta de Ana directamente en la API, sin pasar por la página. Con `request`, el navegador del test sigue
   * sin sesión; con `context.request`, que comparte sus cookies, queda con la sesión iniciada.
   */
  crearCuenta: (peticiones: APIRequestContext) => Promise<CuentaPrueba>;
  /** Página de otro navegador: sin las cookies del test y con otra IP. */
  otroDispositivo: Page;
};

export const test = base.extend<Utilidades>({
  // La envían el navegador, `request` y `context.request`: un test usa siempre la misma IP.
  extraHTTPHeaders: async ({ extraHTTPHeaders }, usar) => {
    await usar({ ...extraHTTPHeaders, 'x-forwarded-for': crearIp() });
  },
  crearCuenta: async ({ baseURL }, usar) => {
    await usar(async (peticiones) => {
      const cuenta = { email: crearEmail(), nombre: 'Ana', clave: 'una clave de prueba' };
      const respuesta = await peticiones.post('/api/auth/sign-up/email', {
        headers: { origin: baseURL ?? '' },
        data: { email: cuenta.email, name: cuenta.nombre, password: cuenta.clave },
      });
      await expect(respuesta).toBeOK();
      return cuenta;
    });
  },
  otroDispositivo: async ({ browser }, usar) => {
    // Con su propia IP escrita aquí: un contexto nuevo hereda las opciones del test, también sus cabeceras.
    const contexto = await browser.newContext({
      extraHTTPHeaders: { 'x-forwarded-for': crearIp() },
    });
    await usar(await contexto.newPage());
    await contexto.close();
  },
});

export const encabezado = (page: Page) => page.getByRole('heading', { level: 1 });
export const navegacion = (page: Page) => page.getByRole('navigation', { name: 'Principal' });
export const botonCierre = (page: Page) => page.getByRole('button', { name: 'Cerrar sesión' });
export const enlaceInicioSesion = (page: Page) =>
  navegacion(page).getByRole('link', { name: 'Iniciar sesión' });
export const enlaceAdministracion = (page: Page) =>
  navegacion(page).getByRole('link', { name: 'Administración' });
/** Nombre de una biblioteca en el contenido de la página. */
export const biblioteca = (page: Page, nombre: string) =>
  page.getByRole('main').getByText(nombre, { exact: true });

/** Abre el inicio de sesión y envía el formulario. No comprueba el resultado. */
export async function iniciarSesion(
  page: Page,
  { email, clave }: Pick<CuentaPrueba, 'email' | 'clave'>,
): Promise<void> {
  await page.goto('/iniciar-sesion');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(clave);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
}

/** Lee de la página de inicio de sesión los datos de acceso de la cuenta de demo de un rol, como la evaluadora. */
export async function leerCuentaDemo(
  page: Page,
  rol: 'Estudiante' | 'Administrador',
): Promise<Pick<CuentaPrueba, 'email' | 'clave'>> {
  const roles = ['Estudiante', 'Administrador'];
  await page.goto('/iniciar-sesion');
  await expect(page.getByRole('heading', { level: 3 })).toHaveText(roles);
  await expect(page.getByRole('term')).toHaveText(['Email', 'Contraseña', 'Email', 'Contraseña']);
  const datos = page.getByRole('definition');
  await expect(datos).toHaveCount(4);
  const primero = roles.indexOf(rol) * 2;
  return {
    email: await datos.nth(primero).innerText(),
    clave: await datos.nth(primero + 1).innerText(),
  };
}

/** Comprueba los datos del perfil, todos y en su orden: email, nombre y rol. */
export async function comprobarPerfil(page: Page, datos: readonly string[]): Promise<void> {
  await expect(encabezado(page)).toHaveText('Perfil');
  await expect(page.getByRole('term')).toHaveText(['Email', 'Nombre', 'Rol']);
  await expect(page.getByRole('definition')).toHaveText([...datos]);
}
