import { type Page, expect } from '@playwright/test';
import { type ApiSimulada, test, USUARIO } from './api-simulada.ts';

/** Rutas por las que pasa la página desde ahora, también las que se abandonan enseguida. */
function anotarRutas(page: Page): string[] {
  const rutas: string[] = [];
  page.on('framenavigated', (marco) => {
    if (marco === page.mainFrame()) rutas.push(new URL(marco.url()).pathname);
  });
  return rutas;
}

/** Documentos que carga el navegador desde ahora: una navegación de React Router no carga ninguno. */
function anotarCargas(page: Page): string[] {
  const cargas: string[] = [];
  page.on('request', (peticion) => {
    if (peticion.isNavigationRequest()) cargas.push(peticion.url());
  });
  return cargas;
}

const encabezado = (page: Page) => page.getByRole('heading', { level: 1 });
const botonCierre = (page: Page) => page.getByRole('button', { name: 'Cerrar sesión' });

async function iniciarSesion(page: Page): Promise<void> {
  await expect(page).toHaveURL('/iniciar-sesion');
  await expect(encabezado(page)).toHaveText('Iniciar sesión');
  await page.getByLabel('Email').fill(USUARIO.email);
  await page.getByLabel('Contraseña').fill('una clave de prueba');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
}

test.describe('RF-F01-05 · Acceso según la sesión', () => {
  test('CA-F01-05.4: tras iniciar sesión vuelve a la página pedida, y Atrás no vuelve al formulario', async ({
    page,
    api,
  }) => {
    await page.goto('/');
    const rutas = anotarRutas(page);
    await page.goto('/perfil');

    await iniciarSesion(page);

    await expect(page).toHaveURL('/perfil');
    await expect(encabezado(page)).toHaveText('Perfil');
    expect(api.tieneSesion).toBe(true);
    // Demuestra que `anotarRutas` ve las redirecciones: los tests del cierre comprueban que esta ruta no aparece.
    expect(rutas).toContain('/iniciar-sesion');

    await page.goBack();
    await expect(page).toHaveURL('/');
    await expect(encabezado(page)).toHaveText('SitioLibre');
  });

  test('CA-F01-05.4: la página pedida se conserva al pasar del inicio de sesión al registro', async ({
    page,
    api,
  }) => {
    await page.goto('/perfil');
    await expect(page).toHaveURL('/iniciar-sesion');
    await page.getByRole('link', { name: 'Regístrate' }).click();

    await expect(encabezado(page)).toHaveText('Registro');
    await page.getByLabel('Email').fill(USUARIO.email);
    await page.getByLabel('Nombre').fill(USUARIO.name);
    await page.getByLabel('Contraseña').fill('una clave de prueba');
    await page.getByRole('button', { name: 'Registrarse' }).click();

    await expect(page).toHaveURL('/perfil');
    await expect(encabezado(page)).toHaveText('Perfil');
    expect(api.tieneSesion).toBe(true);
  });

  test('CA-F01-05.4: si no se había pedido ninguna página, va a la de inicio', async ({
    page,
    api,
  }) => {
    await page.goto('/iniciar-sesion');
    await iniciarSesion(page);

    await expect(page).toHaveURL('/');
    await expect(page.getByText(USUARIO.name, { exact: true })).toBeVisible();
    expect(api.tieneSesion).toBe(true);
  });

  test('CA-F01-05.6: una dirección que no existe muestra "Página no encontrada" y un enlace a la de inicio', async ({
    page,
  }) => {
    const respuesta = await page.goto('/no-existe');

    expect(respuesta?.status()).toBe(200);
    await expect(page).toHaveTitle('Página no encontrada · SitioLibre');
    await expect(encabezado(page)).toHaveText('Página no encontrada');
    await expect(page.getByText('La dirección que has abierto no existe.')).toBeVisible();

    await page.getByRole('link', { name: 'Ir a la página de inicio' }).click();
    await expect(page).toHaveURL('/');
    await expect(encabezado(page)).toHaveText('SitioLibre');
  });

  for (const rol of ['estudiante', 'administrador'] as const) {
    test(`CA-F01-05.6: con sesión de ${rol}, una dirección que no existe muestra "Página no encontrada" y un enlace a la de inicio`, async ({
      page,
      api,
    }) => {
      api.tieneSesion = true;
      api.usuario = { ...USUARIO, rol };
      await page.goto('/no-existe');

      // La sesión ya está confirmada: lo que se comprueba después es lo que ve ese usuario.
      await expect(page.getByText(USUARIO.name, { exact: true })).toBeVisible();
      await expect(botonCierre(page)).toBeVisible();
      await expect(encabezado(page)).toHaveText('Página no encontrada');
      await expect(page).toHaveURL('/no-existe');

      await page.getByRole('link', { name: 'Ir a la página de inicio' }).click();
      await expect(page).toHaveURL('/');
      await expect(encabezado(page)).toHaveText('SitioLibre');
      await expect(botonCierre(page)).toBeVisible();
    });
  }
});

test.describe('RF-F01-01 · Registro de estudiantes', () => {
  test('RF-F01-01 (spec §6): con un email ya registrado, el enlace "Inicia sesión" del registro conserva la página pedida', async ({
    page,
    api,
  }) => {
    api.fallar('POST /api/auth/sign-up/email', {
      estado: 409,
      codigo: 'EMAIL_YA_REGISTRADO',
      mensaje: 'Ya existe una cuenta con ese email',
    });
    await page.goto('/perfil');
    await expect(page).toHaveURL('/iniciar-sesion');
    await page.getByRole('link', { name: 'Regístrate' }).click();
    await expect(encabezado(page)).toHaveText('Registro');

    await page.getByLabel('Email').fill(USUARIO.email);
    await page.getByLabel('Nombre').fill(USUARIO.name);
    await page.getByLabel('Contraseña').fill('una clave de prueba');
    await page.getByRole('button', { name: 'Registrarse' }).click();
    await expect(page.getByRole('alert')).toHaveText('Ya existe una cuenta con ese email');

    const enlace = page.getByRole('main').getByRole('link', { name: 'Inicia sesión' });
    await expect(enlace).toBeVisible();
    await enlace.click();
    await iniciarSesion(page);

    await expect(page).toHaveURL('/perfil');
    await expect(encabezado(page)).toHaveText('Perfil');
  });
});

test.describe('RF-F01-03 · Cierre de sesión', () => {
  /** Abre la administración y después el perfil: tras el cierre, Atrás vuelve a una página privada. */
  async function abrirPerfil(page: Page, api: ApiSimulada): Promise<void> {
    api.tieneSesion = true;
    await page.goto('/administracion');
    await page.getByRole('link', { name: 'Perfil' }).click();
    await expect(encabezado(page)).toHaveText('Perfil');
  }

  /** Quien inicia sesión después de volver con Atrás a una página privada no la ve: va a la de inicio. */
  async function comprobarAtrasTrasCierre(page: Page): Promise<void> {
    await page.goBack();
    await iniciarSesion(page);
    await expect(page).toHaveURL('/');
    await expect(encabezado(page)).toHaveText('SitioLibre');
    await expect(botonCierre(page)).toBeVisible();
  }

  test('CA-F01-03.5: cerrar la sesión lleva a la página de inicio sin pasar por el inicio de sesión', async ({
    page,
    api,
  }) => {
    await abrirPerfil(page, api);
    const rutas = anotarRutas(page);

    await botonCierre(page).click();

    await expect(encabezado(page)).toHaveText('SitioLibre');
    await expect(page.getByRole('link', { name: 'Iniciar sesión' })).toBeVisible();
    await expect(page).toHaveURL('/');
    expect(rutas).toContain('/');
    expect(rutas).not.toContain('/iniciar-sesion');

    await comprobarAtrasTrasCierre(page);
  });

  const paginas = [
    {
      nombre: 'la administración',
      ruta: '/administracion',
      rol: 'administrador',
      titulo: 'Administración',
    },
    {
      nombre: '"No tienes permiso"',
      ruta: '/administracion',
      rol: 'estudiante',
      titulo: 'No tienes permiso',
    },
    {
      nombre: 'la página no encontrada',
      ruta: '/no-existe',
      rol: 'estudiante',
      titulo: 'Página no encontrada',
    },
  ] as const;

  for (const { nombre, ruta, rol, titulo } of paginas) {
    test(`CA-F01-03.5: cerrar la sesión desde ${nombre} lleva a la de inicio, y quien entra después no vuelve a la página anterior`, async ({
      page,
      api,
    }) => {
      api.tieneSesion = true;
      api.usuario = { ...USUARIO, rol };
      // Primero el perfil: tras el cierre, Atrás vuelve a una página privada.
      await page.goto('/perfil');
      await expect(encabezado(page)).toHaveText('Perfil');
      await page.goto(ruta);
      await expect(botonCierre(page)).toBeVisible();
      await expect(encabezado(page)).toHaveText(titulo);
      const rutas = anotarRutas(page);

      await botonCierre(page).click();

      await expect(encabezado(page)).toHaveText('SitioLibre');
      await expect(page.getByRole('link', { name: 'Iniciar sesión' })).toBeVisible();
      await expect(page).toHaveURL('/');
      expect(rutas).toContain('/');
      expect(rutas).not.toContain('/iniciar-sesion');

      await comprobarAtrasTrasCierre(page);
    });
  }

  test('CA-F01-03.5: también si la página detecta que no hay sesión antes de que responda el cierre', async ({
    page,
    api,
  }) => {
    await abrirPerfil(page, api);
    const rutas = anotarRutas(page);
    const retencion = Promise.withResolvers<void>();
    api.retencionCierre = retencion.promise;

    await botonCierre(page).click();
    await expect.poll(() => api.cierres).toBe(1);
    await expect(encabezado(page)).toHaveText('Perfil');

    // Aviso que envía el cliente de Better Auth desde otra pestaña: repite la consulta de la sesión, que ya no existe.
    await page.evaluate(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'better-auth.message',
          newValue: JSON.stringify({ event: 'session', data: { trigger: 'signout' } }),
        }),
      );
    });

    // El cierre sigue sin respuesta: es la página privada la que ha salido hacia la de inicio.
    await expect(encabezado(page)).toHaveText('SitioLibre');
    expect(rutas).toEqual(['/']);

    // Al llegar la respuesta, el cierre navega otra vez a la página de inicio.
    retencion.resolve();
    await expect.poll(() => rutas).toEqual(['/', '/']);

    await comprobarAtrasTrasCierre(page);
  });

  test('CA-F01-03.5: se puede cerrar, iniciar sesión otra vez y volver a cerrar sin recargar', async ({
    page,
    api,
  }) => {
    api.tieneSesion = true;
    await page.goto('/perfil');
    await expect(encabezado(page)).toHaveText('Perfil');
    const cargas = anotarCargas(page);

    await botonCierre(page).click();
    await page.getByRole('link', { name: 'Iniciar sesión' }).click();
    await iniciarSesion(page);
    await expect(page).toHaveURL('/');

    await botonCierre(page).click();
    await expect(page.getByRole('link', { name: 'Iniciar sesión' })).toBeVisible();
    await expect(botonCierre(page)).toHaveCount(0);
    expect(api.cierres).toBe(2);
    expect(cargas).toEqual([]);
  });

  test('CA-F01-03.5: tras cerrar en la página de inicio, una página privada pide iniciar sesión', async ({
    page,
    api,
  }) => {
    api.tieneSesion = true;
    await page.goto('/perfil');
    await page.getByRole('link', { name: 'Inicio' }).click();
    await expect(encabezado(page)).toHaveText('SitioLibre');
    const cargas = anotarCargas(page);

    await botonCierre(page).click();
    await expect(page.getByRole('link', { name: 'Iniciar sesión' })).toBeVisible();

    // Atrás, sin recargar: con una recarga se perdería la marca de "cierre en curso" y el fallo quedaría oculto.
    await page.goBack();
    await expect(page).toHaveURL('/iniciar-sesion');
    await expect(encabezado(page)).toHaveText('Iniciar sesión');
    expect(cargas).toEqual([]);
  });
});
