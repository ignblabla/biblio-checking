import { type Page, expect } from '@playwright/test';
import { test, USUARIO } from './api-simulada.ts';
import { botonCierre, enlaceInicioSesion } from './cuentas-de-prueba.ts';

// Detalles del envío que formularios.spec.ts no comprueba (T-F02-08). Escritos antes de separar `useEnvioFormulario`, para
// demostrar que no cambia nada (D-F02-16). Con la API simulada y el inicio de sesión, del que se sale al enviarlo.

// Textos literales. De spec.md de F01:
const SIN_CONEXION = 'No se puede conectar con el servidor';
// De plan.md de F01 (D-F01-13):
const ENVIANDO = 'Enviando…';
const REVISA_LOS_DATOS = 'Revisa los datos marcados';
// De la web actual: no lo fijan ni la spec ni el plan.
const EMAIL_NO_VALIDO = 'Escribe un email válido';

const INICIO_SESION = 'POST /api/auth/sign-in/email';
const CLAVE = 'una clave de prueba';
const OTRO_EMAIL_NO_VALIDO = 'ana.ejemplo.es';

const email = (page: Page) => page.getByLabel('Email', { exact: true });
const clave = (page: Page) => page.getByLabel('Contraseña', { exact: true });
/** Por su tipo: su texto cambia durante el envío. */
const botonEnvio = (page: Page) => page.locator('button[type="submit"]');

async function abrirInicioSesion(page: Page): Promise<void> {
  await page.goto('/iniciar-sesion');
  await expect(enlaceInicioSesion(page)).toBeVisible();
}

/** Dos fotogramas: lo que la web fuera a mostrar tras la última acción ya está pintado. */
async function esperarPintado(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise((resolver) => requestAnimationFrame(() => requestAnimationFrame(resolver))),
  );
}

/** Cuenta los envíos que llegan al formulario desde ahora, haga lo que haga la aplicación con ellos. */
async function contarSubmits(page: Page): Promise<() => Promise<number>> {
  const contador = await page.evaluateHandle(() => {
    const cuenta = { total: 0 };
    document.addEventListener('submit', () => (cuenta.total += 1), { capture: true });
    return cuenta;
  });
  return () => contador.evaluate(({ total }) => total);
}

test.describe('D-F02-16 · Envío de los formularios', () => {
  test('CA-RNF-F01-07.2: repetir el envío con datos ya no válidos, con el primero en curso, no cambia nada', async ({
    page,
    api,
  }) => {
    await abrirInicioSesion(page);
    await clave(page).fill(CLAVE);

    // Control: sin ningún envío en curso, los mismos datos sí muestran los errores.
    await email(page).fill(OTRO_EMAIL_NO_VALIDO);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toContainText(REVISA_LOS_DATOS);
    await expect(email(page)).toHaveAttribute('aria-invalid', 'true');

    await email(page).fill(USUARIO.email);
    const contar = await contarSubmits(page);
    const entregar = api.retener(INICIO_SESION);
    await page.keyboard.press('Enter');
    await expect.poll(() => api.contar(INICIO_SESION)).toBe(1);
    await expect(page.getByRole('status')).toHaveText(ENVIANDO);
    await expect(page.getByRole('alert')).toHaveText('');

    await email(page).fill(OTRO_EMAIL_NO_VALIDO);
    await page.keyboard.press('Enter');
    expect(await contar()).toBe(2);
    await esperarPintado(page);

    await expect(page.getByRole('alert')).toHaveText('');
    await expect(email(page)).not.toHaveAttribute('aria-invalid');
    await expect(page.getByRole('status')).toHaveText(ENVIANDO);
    await expect(botonEnvio(page)).toHaveText(ENVIANDO);

    entregar();
    await expect(botonCierre(page)).toBeVisible();
    expect(api.contar(INICIO_SESION)).toBe(1);
  });

  test('D-F01-13: tras un envío correcto, si la página no llega a cambiar, sigue "Enviando…" y conserva lo escrito', async ({
    page,
    api,
  }) => {
    await abrirInicioSesion(page);
    // El inicio de sesión será correcto, pero no se podrá comprobar la sesión: no se sale de la página.
    api.fallar('GET /api/auth/get-session', 'sin_conexion');
    await email(page).fill(USUARIO.email);
    await clave(page).fill(CLAVE);
    await page.keyboard.press('Enter');

    // Este aviso solo sale después de la respuesta correcta: lo que sigue ya no es el envío en curso.
    await expect(page.getByText(SIN_CONEXION, { exact: true })).toBeVisible();
    await esperarPintado(page);
    await expect(botonEnvio(page)).toHaveText(ENVIANDO);
    await expect(email(page)).toHaveValue(USUARIO.email);
    await expect(clave(page)).toHaveValue(CLAVE);

    // El bloqueo también sigue: otro envío no hace otra petición.
    const contar = await contarSubmits(page);
    await clave(page).press('Enter');
    expect(await contar()).toBe(1);
    await esperarPintado(page);
    expect(api.contar(INICIO_SESION)).toBe(1);
    await expect(page).toHaveURL('/iniciar-sesion');
  });

  test('RNF-F01-06: el foco llega al campo erróneo cuando su error ya está en la página y asociado', async ({
    page,
  }) => {
    await abrirInicioSesion(page);
    await email(page).fill(OTRO_EMAIL_NO_VALIDO);
    await clave(page).fill(CLAVE);

    // Cómo está cada campo en el instante en que recibe el foco, que es lo que lee un lector de pantalla.
    const focos = await page.evaluateHandle(() => {
      const anotados: { campo: string; esErroneo: string | null; descripcion: string }[] = [];
      document.addEventListener('focusin', ({ target }) => {
        if (!(target instanceof HTMLInputElement)) return;
        const ids = target.getAttribute('aria-describedby')?.split(' ') ?? [];
        anotados.push({
          campo: target.name,
          esErroneo: target.getAttribute('aria-invalid'),
          descripcion: ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' '),
        });
      });
      return anotados;
    });

    await botonEnvio(page).click();
    await expect(email(page)).toBeFocused();

    expect(await focos.jsonValue()).toEqual([
      { campo: 'email', esErroneo: 'true', descripcion: EMAIL_NO_VALIDO },
    ]);
  });
});
