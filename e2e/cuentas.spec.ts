import { expect, type Page } from '@playwright/test';
import { ApiSimulada, SESION, USUARIO } from './api-simulada.ts';
import {
  biblioteca,
  botonCierre,
  comprobarPerfil,
  crearEmail,
  encabezado,
  enlaceAdministracion,
  enlaceInicioSesion,
  iniciarSesion,
  leerCuentaDemo,
  navegacion,
  test,
} from './cuentas-de-prueba.ts';

// Recorridos de F01 con la API real (D-F01-16). Los mensajes son el texto literal de la spec, no constantes de la web.

/** Cookie de sesión de Better Auth por HTTP. */
const NOMBRE_COOKIE_SESION = 'better-auth.session_token';

test.describe('RF-F01-01 · Registro de estudiantes', () => {
  test('CA-F01-01.1: registrarse crea una cuenta de estudiante y deja la sesión iniciada con el nombre "Ana"', async ({
    page,
  }) => {
    const email = crearEmail();
    await page.goto('/');
    await navegacion(page).getByRole('link', { name: 'Registrarse' }).click();
    await expect(encabezado(page)).toHaveText('Registro');

    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Nombre').fill('Ana');
    await page.getByLabel('Contraseña').fill('una clave de prueba');
    await page.getByRole('button', { name: 'Registrarse' }).click();

    await expect(navegacion(page).getByText('Ana', { exact: true })).toBeVisible();
    await expect(botonCierre(page)).toBeVisible();

    // Con una carga nueva, los datos solo pueden venir de la sesión y de la cuenta guardadas.
    await page.goto('/perfil');
    await comprobarPerfil(page, [email, 'Ana', 'Estudiante']);
  });

  test('CA-F01-01.4: con un email ya registrado, en mayúsculas, lo indica en su campo y no crea ni cambia ninguna cuenta', async ({
    page,
    request,
    crearCuenta,
  }) => {
    const cuenta = await crearCuenta(request);
    const claveRechazada = 'otra clave distinta';
    await page.goto('/registro');

    await page.getByLabel('Email').fill(cuenta.email.toUpperCase());
    await page.getByLabel('Nombre').fill('Otra persona');
    await page.getByLabel('Contraseña').fill(claveRechazada);
    await page.getByRole('button', { name: 'Registrarse' }).click();

    await expect(page.getByRole('alert')).toHaveText('Ya existe una cuenta con ese email');
    await expect(page.getByLabel('Email')).toHaveAccessibleDescription(
      'Ya existe una cuenta con ese email',
    );
    await expect(page.getByLabel('Email')).toBeFocused();

    // Con ese email no se entra con la contraseña rechazada, y la cuenta de Ana sigue como estaba.
    await iniciarSesion(page, { email: cuenta.email, clave: claveRechazada });
    await expect(page.getByRole('alert')).toHaveText('Email o contraseña incorrectos');
    await iniciarSesion(page, cuenta);
    await expect(navegacion(page).getByText('Ana', { exact: true })).toBeVisible();
  });
});

test.describe('RF-F01-02 · Inicio de sesión', () => {
  test('CA-F01-02.2, CA-F01-02.1: mismo mensaje con la contraseña incorrecta y con una cuenta que no existe; con la correcta, y el email en mayúsculas, entra', async ({
    page,
    request,
    crearCuenta,
  }) => {
    const cuenta = await crearCuenta(request);

    const intentosFallidos = [
      { email: cuenta.email, clave: 'una clave incorrecta' },
      { email: crearEmail(), clave: cuenta.clave },
    ];
    for (const intento of intentosFallidos) {
      await iniciarSesion(page, intento);
      await expect(page.getByRole('alert')).toHaveText('Email o contraseña incorrectos');

      // Tras una carga nueva, el enlace aparece cuando la API ha confirmado que no hay sesión.
      await page.goto('/');
      await expect(enlaceInicioSesion(page)).toBeVisible();
      await expect(botonCierre(page)).toHaveCount(0);
    }

    await iniciarSesion(page, { email: cuenta.email.toUpperCase(), clave: cuenta.clave });

    await expect(navegacion(page).getByText('Ana', { exact: true })).toBeVisible();
    // Control: con sesión, los dos elementos de antes se encuentran al revés.
    await expect(botonCierre(page)).toBeVisible();
    await expect(enlaceInicioSesion(page)).toHaveCount(0);
  });
});

test.describe('RF-F01-03 · Cierre de sesión', () => {
  test('CA-F01-03.1: tras cerrar la sesión, el perfil pide iniciar sesión, también con la cookie anterior', async ({
    page,
    context,
    crearCuenta,
  }) => {
    const cuenta = await crearCuenta(context.request);
    const cookies = await context.cookies();
    const cookieSesion = cookies.find(({ name }) => name === NOMBRE_COOKIE_SESION);
    // Sin esta comprobación, una lista vacía haría pasar el final del test sin probar nada.
    expect(cookieSesion?.value).toBeTruthy();
    await page.goto('/perfil');
    // Control: esas cookies abren el perfil, y el email se encuentra en él.
    await comprobarPerfil(page, [cuenta.email, 'Ana', 'Estudiante']);
    await expect(page.getByText(cuenta.email)).toBeVisible();

    await botonCierre(page).click();
    await expect(enlaceInicioSesion(page)).toBeVisible();

    await page.goto('/perfil');
    await expect(page).toHaveURL('/iniciar-sesion');
    await expect(encabezado(page)).toHaveText('Iniciar sesión');
    await expect(page.getByText(cuenta.email)).toHaveCount(0);

    // La sesión ha dejado de ser válida en el servidor: no basta con que el navegador haya borrado la cookie.
    const nombresTrasCierre = (await context.cookies()).map(({ name }) => name);
    expect(nombresTrasCierre).not.toContain(NOMBRE_COOKIE_SESION);
    await context.addCookies(cookies);
    expect(await context.cookies()).toContainEqual(cookieSesion);
    await page.goto('/perfil');
    await expect(page).toHaveURL('/iniciar-sesion');
    await expect(enlaceInicioSesion(page)).toBeVisible();
    await expect(page.getByText(cuenta.email)).toHaveCount(0);
  });
});

test.describe('RF-F01-04 · Perfil', () => {
  test('CA-F01-04.1, CA-F01-04.2: muestra los datos de Ana; al cambiar el nombre, "Ana María" aparece en el perfil y en la navegación, y sigue tras recargar', async ({
    page,
    context,
    crearCuenta,
  }) => {
    const { email } = await crearCuenta(context.request);
    const nombreAnterior = navegacion(page).getByText('Ana', { exact: true });
    const nombreNuevo = navegacion(page).getByText('Ana María', { exact: true });
    await page.goto('/perfil');
    await comprobarPerfil(page, [email, 'Ana', 'Estudiante']);
    await expect(nombreAnterior).toBeVisible();

    await page.getByLabel('Nombre').fill('Ana María');
    await page.getByRole('button', { name: 'Guardar nombre' }).click();

    await expect(nombreNuevo).toBeVisible();
    await expect(nombreAnterior).toHaveCount(0);
    await comprobarPerfil(page, [email, 'Ana María', 'Estudiante']);

    await page.reload();
    await comprobarPerfil(page, [email, 'Ana María', 'Estudiante']);
    await expect(nombreNuevo).toBeVisible();
    await expect(nombreAnterior).toHaveCount(0);
  });

  test('CA-F01-04.3: al cambiar la contraseña, el otro dispositivo pierde la sesión, este y su otra pestaña la conservan, y solo entra la nueva', async ({
    page,
    context,
    otroDispositivo,
    crearCuenta,
  }) => {
    const cuenta = await crearCuenta(context.request);
    const datos = [cuenta.email, 'Ana', 'Estudiante'];
    const claveNueva = 'una clave nueva de prueba';

    // Antes del cambio, los dos dispositivos y la otra pestaña tienen la sesión iniciada. Cada dispositivo, con su IP.
    await iniciarSesion(otroDispositivo, cuenta);
    await expect(navegacion(otroDispositivo).getByText('Ana', { exact: true })).toBeVisible();
    const cargaOtro = await otroDispositivo.goto('/perfil');
    await comprobarPerfil(otroDispositivo, datos);
    const cargaEste = await page.goto('/perfil');
    await comprobarPerfil(page, datos);
    const ipOtro = await cargaOtro?.request().headerValue('x-forwarded-for');
    const ipEste = await cargaEste?.request().headerValue('x-forwarded-for');
    expect(ipOtro).toMatch(/^10\./);
    expect(ipEste).toMatch(/^10\./);
    expect(ipOtro).not.toBe(ipEste);

    const paginaVecina = await context.newPage();
    let consultasSesion = 0;
    paginaVecina.on('request', (peticion) => {
      if (new URL(peticion.url()).pathname === '/api/auth/get-session') consultasSesion += 1;
    });
    await paginaVecina.goto('/perfil');
    await comprobarPerfil(paginaVecina, datos);
    // Control: la consulta que ha hecho al cargar se ha contado.
    expect(consultasSesion).toBe(1);

    await page.getByLabel('Contraseña actual').fill(cuenta.clave);
    await page.getByLabel('Contraseña nueva').fill(claveNueva);
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
    await expect(
      page.getByText('Contraseña cambiada. Se ha cerrado la sesión en tus otros dispositivos', {
        exact: true,
      }),
    ).toBeVisible();
    // La otra pestaña no ha consultado la sesión durante el cambio (C-17): si lo hiciera, podría perderla.
    expect(consultasSesion).toBe(1);

    await otroDispositivo.reload();
    await expect(otroDispositivo).toHaveURL('/iniciar-sesion');
    await expect(enlaceInicioSesion(otroDispositivo)).toBeVisible();

    await paginaVecina.reload();
    await comprobarPerfil(paginaVecina, datos);
    await page.reload();
    await comprobarPerfil(page, datos);

    await iniciarSesion(otroDispositivo, cuenta);
    await expect(otroDispositivo.getByRole('alert')).toHaveText('Email o contraseña incorrectos');
    await iniciarSesion(otroDispositivo, { email: cuenta.email, clave: claveNueva });
    await expect(navegacion(otroDispositivo).getByText('Ana', { exact: true })).toBeVisible();
  });

  test('CA-F01-04.4: con la contraseña actual incorrecta, lo indica en su campo y la contraseña no cambia', async ({
    page,
    context,
    otroDispositivo,
    crearCuenta,
  }) => {
    const cuenta = await crearCuenta(context.request);
    const claveNueva = 'una clave nueva de prueba';
    await page.goto('/perfil');

    await page.getByLabel('Contraseña actual').fill('una clave incorrecta');
    await page.getByLabel('Contraseña nueva').fill(claveNueva);
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click();

    // La spec no fija este mensaje: es el literal del plan, §5. El primer aviso es el del formulario del nombre.
    await expect(page.getByRole('alert')).toHaveText(['', 'La contraseña actual no es correcta']);
    await expect(page.getByLabel('Contraseña actual')).toHaveAccessibleDescription(
      'La contraseña actual no es correcta',
    );
    await expect(page.getByLabel('Contraseña actual')).toBeFocused();

    await iniciarSesion(otroDispositivo, { email: cuenta.email, clave: claveNueva });
    await expect(otroDispositivo.getByRole('alert')).toHaveText('Email o contraseña incorrectos');
    await iniciarSesion(otroDispositivo, cuenta);
    await expect(navegacion(otroDispositivo).getByText('Ana', { exact: true })).toBeVisible();
  });
});

test.describe('RF-F01-05 · Acceso según la sesión y el rol', () => {
  for (const ruta of ['/perfil', '/administracion']) {
    test(`CA-F01-05.1: un visitante que abre ${ruta} tiene que iniciar sesión`, async ({
      page,
    }) => {
      await page.goto(ruta);

      await expect(page).toHaveURL('/iniciar-sesion');
      await expect(encabezado(page)).toHaveText('Iniciar sesión');
      await expect(enlaceInicioSesion(page)).toBeVisible();
    });
  }

  // El control de lo que aquí no aparece es el test de CA-F01-06.1: el administrador lo ve con los mismos localizadores.
  test('CA-F01-05.2, CA-F01-05.3: un estudiante no ve el enlace a la administración y, si escribe su dirección, no tiene permiso ni ve ningún dato', async ({
    page,
    context,
    crearCuenta,
  }) => {
    await crearCuenta(context.request);
    await page.goto('/');
    await expect(navegacion(page).getByText('Ana', { exact: true })).toBeVisible();
    await expect(enlaceAdministracion(page)).toHaveCount(0);

    // Hasta que no queda ninguna petición: los datos llegarían en una, después de saber que hay sesión.
    await page.goto('/administracion', { waitUntil: 'networkidle' });
    await expect(encabezado(page)).toHaveText('No tienes permiso');
    await expect(navegacion(page).getByText('Ana', { exact: true })).toBeVisible();
    await expect(enlaceAdministracion(page)).toHaveCount(0);
    for (const nombre of ['Central', 'Norte', 'Sur']) {
      await expect(biblioteca(page, nombre)).toHaveCount(0);
    }
  });
});

test.describe('RF-F01-06 · Bibliotecas asignadas del administrador', () => {
  test('CA-F01-06.1, CA-F01-05.3, CA-F01-07.1: el administrador de demo ve el enlace a la administración y, en ella, solo Central y Norte', async ({
    page,
  }) => {
    await iniciarSesion(page, await leerCuentaDemo(page, 'Administrador'));
    await enlaceAdministracion(page).click();

    await expect(encabezado(page)).toHaveText('Administración');
    // Lista exacta y en orden. "Sur" existe en la BD, pero no está asignada.
    await expect(page.getByRole('main').getByRole('listitem')).toHaveText(['Central', 'Norte']);
    await expect(biblioteca(page, 'Central')).toBeVisible();
    await expect(biblioteca(page, 'Norte')).toBeVisible();
    await expect(biblioteca(page, 'Sur')).toHaveCount(0);
  });
});

test.describe('RF-F01-07 · Cuentas de demo', () => {
  const cuentasDemo = [
    { rol: 'Estudiante', nombre: 'Estudiante de demo' },
    { rol: 'Administrador', nombre: 'Administrador de demo' },
  ] as const;

  for (const { rol, nombre } of cuentasDemo) {
    test(`CA-F01-07.1, CA-F01-07.2, CA-F01-07.4: con los datos de la página se entra como ${rol}, y no se pueden cambiar ni el nombre ni la contraseña`, async ({
      page,
      otroDispositivo,
    }) => {
      const cuenta = await leerCuentaDemo(page, rol);
      const claveNueva = 'una clave nueva de prueba';
      await iniciarSesion(page, cuenta);
      await expect(navegacion(page).getByText(nombre, { exact: true })).toBeVisible();
      await page.goto('/perfil');
      await comprobarPerfil(page, [cuenta.email, nombre, rol]);

      // El aviso se lee antes de los formularios: el orden de estas líneas es el de la página.
      await expect(page.getByRole('main')).toMatchAriaSnapshot(`
        - paragraph: Las cuentas de demo no se pueden modificar
        - heading "Cambiar el nombre" [level=2]
        - heading "Cambiar la contraseña" [level=2]
      `);

      // Un aviso por formulario: primero el del nombre y después el de la contraseña.
      const avisos = page.getByRole('alert');
      await expect(avisos).toHaveText(['', '']);
      await page.getByLabel('Nombre').fill('Otro nombre');
      await page.getByRole('button', { name: 'Guardar nombre' }).click();
      await expect(avisos).toHaveText(['Las cuentas de demo no se pueden modificar', '']);

      await page.getByLabel('Contraseña actual').fill(cuenta.clave);
      await page.getByLabel('Contraseña nueva').fill(claveNueva);
      await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
      await expect(avisos).toHaveText([
        'Las cuentas de demo no se pueden modificar',
        'Las cuentas de demo no se pueden modificar',
      ]);

      // La cuenta sigue igual: el mismo nombre tras recargar, y solo entra la contraseña de siempre.
      await page.reload();
      await comprobarPerfil(page, [cuenta.email, nombre, rol]);
      await iniciarSesion(otroDispositivo, { email: cuenta.email, clave: claveNueva });
      await expect(otroDispositivo.getByRole('alert')).toHaveText('Email o contraseña incorrectos');
      await iniciarSesion(otroDispositivo, cuenta);
      await expect(navegacion(otroDispositivo).getByText(nombre, { exact: true })).toBeVisible();
    });
  }
});

test.describe('D-F01-16 · API simulada', () => {
  type Llamada = { operacion: string; estado: number; cuerpo: unknown };

  /** Hace desde la página, y en este orden, una petición a cada ruta de Better Auth que simula `ApiSimulada`. */
  async function llamarRutasAuth(page: Page): Promise<Llamada[]> {
    const email = crearEmail();
    const clave = 'una clave de prueba';
    const claveNueva = 'una clave nueva de prueba';
    const peticiones = [
      { ruta: 'sign-up/email', datos: { email, name: 'Ana', password: clave } },
      { ruta: 'get-session' },
      { ruta: 'update-user', datos: { name: 'Ana María' } },
      { ruta: 'change-password', datos: { currentPassword: clave, newPassword: claveNueva } },
      { ruta: 'sign-out', datos: {} },
      { ruta: 'sign-in/email', datos: { email, password: claveNueva } },
    ];

    await page.goto('/');
    return page.evaluate(async (lista) => {
      const llamadas = [];
      for (const { ruta, datos } of lista) {
        const respuesta = await fetch(
          `/api/auth/${ruta}`,
          datos && {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(datos),
          },
        );
        const cuerpo: unknown = await respuesta.json();
        llamadas.push({ operacion: ruta, estado: respuesta.status, cuerpo });
      }
      return llamadas;
    }, peticiones);
  }

  /** Nombres de los campos, ordenados, también los de los objetos anidados: `user`, `user.email`… */
  function listarCampos(valor: unknown, prefijo = ''): string[] {
    if (typeof valor !== 'object' || valor === null) return [];
    return Object.entries(valor)
      .flatMap(([nombre, contenido]) => [
        `${prefijo}${nombre}`,
        ...listarCampos(contenido, `${prefijo}${nombre}.`),
      ])
      .sort();
  }

  const resumir = (llamadas: Llamada[]) =>
    llamadas.map(({ operacion, estado, cuerpo }) => ({
      operacion,
      estado,
      campos: listarCampos(cuerpo),
    }));

  test('D-F01-16: las respuestas de Better Auth tienen los mismos campos en la API real y en la simulada', async ({
    page,
    otroDispositivo,
  }) => {
    const simulada = new ApiSimulada();
    await otroDispositivo.route('**/api/**', (route) => simulada.responder(route));

    const reales = await llamarRutasAuth(page);
    const simuladas = await llamarRutasAuth(otroDispositivo);

    // Las reales son correctas: dos errores también tendrían los mismos campos.
    expect(reales.map(({ estado }) => estado)).toEqual([200, 200, 200, 200, 200, 200]);
    expect(resumir(simuladas)).toEqual(resumir(reales));

    // La sesión real, con los campos exactos de las dos constantes que usan los demás tests.
    const sesionReal = reales.find(({ operacion }) => operacion === 'get-session')?.cuerpo;
    expect(listarCampos(sesionReal)).toEqual(listarCampos({ session: SESION, user: USUARIO }));
    // Las simuladas las ha respondido `ApiSimulada`, y ninguna ha llegado a la API real.
    expect(simulada.contar('POST /api/auth/sign-up/email')).toBe(1);
    expect(simulada.noPrevistas).toEqual([]);
  });
});
