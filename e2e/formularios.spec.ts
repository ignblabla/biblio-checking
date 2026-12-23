import { type Page, expect } from '@playwright/test';
import { type ApiSimulada, type Operacion, test, USUARIO } from './api-simulada.ts';
import { botonCierre, encabezado, enlaceInicioSesion, navegacion } from './cuentas-de-prueba.ts';

// Formularios de F01 con la API simulada (D-F01-16): errores, foco, envíos repetidos o sin respuesta y perfil.

// Textos literales. De spec.md:
const SIN_CONEXION = 'No se puede conectar con el servidor';
const CLAVE_CAMBIADA = 'Contraseña cambiada. Se ha cerrado la sesión en tus otros dispositivos';
// De plan.md (D-F01-13 y §5): la spec no los fija.
const ENVIANDO = 'Enviando…';
const CERRANDO = 'Cerrando la sesión…';
const REVISA_LOS_DATOS = 'Revisa los datos marcados';
const CLAVE_CORTA = 'Debe tener al menos 15 caracteres';
const CLAVE_ACTUAL_INCORRECTA = 'La contraseña actual no es correcta';
const NO_AUTENTICADO = 'Inicia sesión para continuar';
// De la web actual: no los fijan ni la spec ni el plan.
const EMAIL_NO_VALIDO = 'Escribe un email válido';
const NOMBRE_VACIO = 'Escribe tu nombre';
const CLAVE_VACIA = 'Escribe tu contraseña';
const AYUDA_CLAVE = 'De 15 a 128 caracteres. Puedes usar espacios.';
const NOMBRE_GUARDADO = 'Nombre guardado';

type Campo = {
  etiqueta: string;
  valido: string;
  noValido: string;
  error: string;
  /** Texto que describe el campo aunque no tenga ningún error. */
  ayuda?: string;
};

type Acceso = {
  nombre: string;
  ruta: string;
  operacion: Operacion;
  textoBoton: string;
  /** En el orden de la página. */
  campos: readonly Campo[];
  /** Lo que se envía a la API con los valores válidos. */
  cuerpo: Record<string, string>;
};

const EMAIL: Campo = {
  etiqueta: 'Email',
  valido: USUARIO.email,
  noValido: 'ana.ejemplo.es',
  error: EMAIL_NO_VALIDO,
};
const CLAVE = 'una clave de prueba';

/** Los dos formularios de los que se sale al enviarlos. */
const ACCESOS: readonly Acceso[] = [
  {
    nombre: 'registro',
    ruta: '/registro',
    operacion: 'POST /api/auth/sign-up/email',
    textoBoton: 'Registrarse',
    campos: [
      EMAIL,
      { etiqueta: 'Nombre', valido: USUARIO.name, noValido: '   ', error: NOMBRE_VACIO },
      {
        etiqueta: 'Contraseña',
        valido: CLAVE,
        noValido: 'x'.repeat(14),
        error: CLAVE_CORTA,
        ayuda: AYUDA_CLAVE,
      },
    ],
    cuerpo: { email: USUARIO.email, name: USUARIO.name, password: CLAVE },
  },
  {
    nombre: 'inicio de sesión',
    ruta: '/iniciar-sesion',
    operacion: 'POST /api/auth/sign-in/email',
    textoBoton: 'Iniciar sesión',
    campos: [EMAIL, { etiqueta: 'Contraseña', valido: CLAVE, noValido: '', error: CLAVE_VACIA }],
    cuerpo: { email: USUARIO.email, password: CLAVE },
  },
];

const campo = (page: Page, etiqueta: string) => page.getByLabel(etiqueta, { exact: true });

/** Botón de envío, por su tipo: su texto cambia durante el envío. Solo para páginas con un formulario. */
const botonEnvio = (page: Page) => page.locator('button[type="submit"]');

async function rellenar(page: Page, campos: readonly Campo[]): Promise<void> {
  for (const { etiqueta, valido } of campos) await campo(page, etiqueta).fill(valido);
}

/** Lo escrito sigue en cada campo, también en el de la contraseña. */
async function comprobarValores(page: Page, campos: readonly Campo[]): Promise<void> {
  for (const { etiqueta, valido } of campos) {
    await expect(campo(page, etiqueta)).toHaveValue(valido);
  }
}

/** Peticiones que cambian algo: todas menos las consultas. */
const listarEnvios = (api: ApiSimulada) =>
  api.peticiones.filter((operacion) => !operacion.startsWith('GET '));

/** Cuerpos que envía la página desde ahora a una operación. */
function anotarCuerpos(page: Page, operacion: Operacion): unknown[] {
  const cuerpos: unknown[] = [];
  page.on('request', (peticion) => {
    if (`${peticion.method()} ${new URL(peticion.url()).pathname}` === operacion) {
      cuerpos.push(peticion.postDataJSON());
    }
  });
  return cuerpos;
}

/** Cuenta los eventos que llegan al documento desde ahora, haga lo que haga la aplicación con ellos. */
async function contarEventos(page: Page, tipo: 'submit' | 'click'): Promise<() => Promise<number>> {
  const contador = await page.evaluateHandle((nombre) => {
    const cuenta = { total: 0 };
    document.addEventListener(nombre, () => (cuenta.total += 1), { capture: true });
    return cuenta;
  }, tipo);
  return () => contador.evaluate(({ total }) => total);
}

/** Recuerda el elemento que tiene el foco. La función devuelta dice si lo sigue teniendo ese mismo elemento. */
async function anotarFoco(page: Page): Promise<() => Promise<boolean>> {
  const elemento = await page.evaluateHandle(() => document.activeElement);
  // Sin esto, perder el foco antes y después también sería "el mismo elemento".
  expect(await elemento.evaluate((enfocado) => enfocado?.tagName)).toMatch(/^(INPUT|BUTTON)$/);
  return () => elemento.evaluate((enfocado) => enfocado === document.activeElement);
}

test.describe('RNF-F01-06 · Errores de los formularios', () => {
  for (const { nombre, ruta, operacion, textoBoton, campos } of ACCESOS) {
    test(`CA-F01-01.5, CA-F01-02.7: ${nombre} no válido: cada error en su campo, foco en el primero y ninguna petición`, async ({
      page,
      api,
    }) => {
      await page.goto(ruta);
      await expect(botonEnvio(page)).toHaveText(textoBoton);
      for (const { etiqueta, noValido } of campos) await campo(page, etiqueta).fill(noValido);

      // Se corrige un campo en cada vuelta: el foco va al primero que sigue mal, no siempre al primero de la página.
      for (const [corregidos, primero] of campos.entries()) {
        await botonEnvio(page).click();

        await expect(campo(page, primero.etiqueta)).toBeFocused();
        await expect(page.getByRole('alert')).toContainText(REVISA_LOS_DATOS);
        for (const [posicion, { etiqueta, error, ayuda }] of campos.entries()) {
          const elemento = campo(page, etiqueta);
          const esErroneo = posicion >= corregidos;
          const descripcion = [...(esErroneo ? [error] : []), ...(ayuda ? [ayuda] : [])].join(' ');
          await expect(elemento).toHaveAccessibleDescription(descripcion);
          if (esErroneo) {
            await expect(elemento).toHaveAttribute('aria-invalid', 'true');
            await expect(page.getByRole('alert')).toContainText(`${etiqueta}: ${error}`);
          } else {
            await expect(elemento).not.toHaveAttribute('aria-invalid');
            await expect(page.getByRole('alert')).not.toContainText(`${etiqueta}:`);
          }
        }
        // Con los errores ya a la vista: el envío ha terminado sin hacer ninguna petición.
        expect(listarEnvios(api)).toEqual([]);

        await campo(page, primero.etiqueta).fill(primero.valido);
      }

      // Control: el mismo botón, con todo corregido, sí hace la petición.
      await botonEnvio(page).click();
      await expect(botonCierre(page)).toBeVisible();
      expect(listarEnvios(api)).toEqual([operacion]);
    });
  }
});

test.describe('RNF-F01-07 · Envíos de formularios', () => {
  for (const { nombre, ruta, operacion, campos } of ACCESOS) {
    test(`CA-RNF-F01-07.2: ${nombre}: Intro dos veces hace una sola petición, y el envío en curso se anuncia`, async ({
      page,
      api,
    }) => {
      await page.goto(ruta);
      await rellenar(page, campos);
      const contarSubmit = await contarEventos(page, 'submit');
      const entregar = api.retener(operacion);

      await page.keyboard.press('Enter');
      await expect.poll(() => api.contar(operacion)).toBe(1);
      await expect(page.getByRole('status')).toHaveText(ENVIANDO);
      await expect(botonEnvio(page)).toHaveText(ENVIANDO);

      await page.keyboard.press('Enter');
      // La segunda pulsación ha llegado al formulario, y la primera sigue en curso: su respuesta está retenida.
      expect(await contarSubmit()).toBe(2);
      await expect(page.getByRole('status')).toHaveText(ENVIANDO);

      entregar();
      await expect(botonCierre(page)).toBeVisible();
      expect(listarEnvios(api)).toEqual([operacion]);
    });
  }

  test('CA-RNF-F01-07.2: cierre de sesión: Intro dos veces hace una sola petición, se anuncia y el botón conserva el foco', async ({
    page,
    api,
  }) => {
    api.tieneSesion = true;
    await page.goto('/perfil');
    await botonCierre(page).focus();
    const tieneElFoco = await anotarFoco(page);
    const contarClic = await contarEventos(page, 'click');
    const entregar = api.retener('POST /api/auth/sign-out');

    await page.keyboard.press('Enter');
    await expect.poll(() => api.cierres).toBe(1);
    await expect(navegacion(page).getByText(CERRANDO, { exact: true })).toBeVisible();

    await page.keyboard.press('Enter');
    // Intro sobre un botón es un clic: ha llegado el segundo, con la primera petición todavía sin respuesta.
    expect(await contarClic()).toBe(2);
    await expect(navegacion(page).getByText(CERRANDO, { exact: true })).toBeVisible();
    expect(await tieneElFoco()).toBe(true);

    entregar();
    await expect(enlaceInicioSesion(page)).toBeVisible();
    await expect(encabezado(page)).toHaveText('SitioLibre');
    expect(listarEnvios(api)).toEqual(['POST /api/auth/sign-out']);
  });

  for (const { nombre, ruta, operacion, textoBoton, campos, cuerpo } of ACCESOS) {
    test(`CA-RNF-F01-07.1: ${nombre} sin respuesta: a los 15 s muestra el mensaje, no antes, y se puede reintentar con los mismos datos`, async ({
      page,
      api,
    }) => {
      const cuerpos = anotarCuerpos(page, operacion);
      await page.clock.install();
      await page.goto(ruta);
      await expect(enlaceInicioSesion(page)).toBeVisible();
      await rellenar(page, campos);
      // Desde aquí el tiempo solo avanza con `runFor`.
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
      const entregar = api.retener(operacion);

      await botonEnvio(page).click();
      const tieneElFoco = await anotarFoco(page);
      await expect.poll(() => api.contar(operacion)).toBe(1);

      // En dos pasos: un mensaje que saliera antes de los 14 s habría tenido tiempo de pintarse.
      await page.clock.runFor(14_000);
      await page.clock.runFor(900);
      await expect(page.getByRole('status')).toHaveText(ENVIANDO);
      await expect(botonEnvio(page)).toHaveText(ENVIANDO);
      await expect(page.getByText(SIN_CONEXION)).toHaveCount(0);

      await page.clock.runFor(100);
      await expect(page.getByRole('alert')).toHaveText(SIN_CONEXION);
      await expect(page.getByRole('status')).toHaveText('');
      await expect(botonEnvio(page)).toHaveText(textoBoton);
      await comprobarValores(page, campos);
      // C-15: durante el envío y tras el fallo, el foco sigue en el botón.
      expect(await tieneElFoco()).toBe(true);

      await page.clock.resume();
      entregar();
      await botonEnvio(page).click();
      await expect(botonCierre(page)).toBeVisible();
      expect(cuerpos).toEqual([cuerpo, cuerpo]);
    });
  }

  for (const { nombre, ruta, campos } of ACCESOS) {
    test(`CA-F01-05.5, C-10: ${nombre}: lo escrito y el foco se conservan cuando llega la respuesta de la sesión`, async ({
      page,
      api,
    }) => {
      const entregar = api.retener('GET /api/auth/get-session');
      await page.goto(ruta);
      await expect.poll(() => api.contar('GET /api/auth/get-session')).toBe(1);
      await rellenar(page, campos);
      const tieneElFoco = await anotarFoco(page);
      // Todavía no se sabe si hay sesión: la navegación solo muestra "Inicio".
      await expect(navegacion(page).getByRole('link')).toHaveText(['Inicio']);

      entregar();

      await expect(enlaceInicioSesion(page)).toBeVisible();
      await comprobarValores(page, campos);
      expect(await tieneElFoco()).toBe(true);
    });
  }
});

test.describe('RF-F01-04 · Guardar en el perfil', () => {
  const CAMBIO_NOMBRE = 'POST /api/auth/update-user';
  const CAMBIO_CLAVE = 'POST /api/auth/change-password';
  const CLAVE_NUEVA = 'una clave nueva de prueba';

  /** Cada formulario del perfil, por un campo que solo tiene él. */
  const formularioCon = (page: Page, etiqueta: string) =>
    page.locator('form').filter({ has: campo(page, etiqueta) });

  async function abrirPerfil(page: Page, api: ApiSimulada): Promise<void> {
    api.tieneSesion = true;
    await page.goto('/perfil');
    await expect(campo(page, 'Nombre')).toHaveValue(USUARIO.name);
  }

  async function rellenarClaves(page: Page, actual: string, nueva: string): Promise<void> {
    await campo(page, 'Contraseña actual').fill(actual);
    await campo(page, 'Contraseña nueva').fill(nueva);
  }

  test('CA-F01-04.6: al guardar el nombre lo confirma sin mover el foco, también la segunda vez, y un fallo posterior retira la confirmación', async ({
    page,
    api,
  }) => {
    await abrirPerfil(page, api);
    const formulario = formularioCon(page, 'Nombre');
    const estado = formulario.getByRole('status');
    // Un lector de pantalla solo anuncia el cambio si la región ya existía: debe ser siempre el mismo elemento.
    const regionInicial = await estado.elementHandle();
    const esLaMismaRegion = () =>
      estado.evaluate((region, inicial) => region === inicial, regionInicial);

    await campo(page, 'Nombre').fill('  Ana María  ');
    const tieneElFoco = await anotarFoco(page);
    await page.keyboard.press('Enter');

    await expect(estado).toHaveText(NOMBRE_GUARDADO);
    // Se ve: mientras solo es para lectores de pantalla, la región está recortada.
    await expect(estado).toHaveCSS('clip-path', 'none');
    expect(await esLaMismaRegion()).toBe(true);
    expect(await tieneElFoco()).toBe(true);
    await expect(campo(page, 'Nombre')).toHaveValue('Ana María');
    await expect(navegacion(page).getByText('Ana María', { exact: true })).toBeVisible();

    // Otra vez, sin tocar nada. La confirmación anterior se quita al enviar y la nueva es otro elemento: se vuelve a anunciar.
    const primerAviso = await estado.locator('span').elementHandle();
    const entregar = api.retener(CAMBIO_NOMBRE);
    await page.keyboard.press('Enter');
    await expect(estado).toHaveText(ENVIANDO);
    await expect(estado).not.toHaveCSS('clip-path', 'none');
    entregar();
    await expect(estado).toHaveText(NOMBRE_GUARDADO);
    expect(await primerAviso?.evaluate((aviso) => aviso.isConnected)).toBe(false);
    expect(await esLaMismaRegion()).toBe(true);
    expect(await tieneElFoco()).toBe(true);
    expect(api.contar(CAMBIO_NOMBRE)).toBe(2);

    api.fallar(CAMBIO_NOMBRE, 'sin_conexion');
    await campo(page, 'Nombre').fill('Otro nombre');
    await page.keyboard.press('Enter');
    await expect(formulario.getByRole('alert')).toHaveText(SIN_CONEXION);
    await expect(estado).toHaveText('');
    await expect(campo(page, 'Nombre')).toHaveValue('Otro nombre');
    await expect(navegacion(page).getByText('Ana María', { exact: true })).toBeVisible();

    // Al revés: guardar después de un fallo retira el error. Los dos avisos no se ven a la vez.
    api.reparar(CAMBIO_NOMBRE);
    await page.keyboard.press('Enter');
    await expect(estado).toHaveText(NOMBRE_GUARDADO);
    await expect(formulario.getByRole('alert')).toHaveText('');
  });

  test('CA-F01-04.6: al cambiar la contraseña lo confirma, vacía los campos y no mueve el foco; se puede repetir, y un fallo posterior retira la confirmación', async ({
    page,
    api,
  }) => {
    const cuerpos = anotarCuerpos(page, CAMBIO_CLAVE);
    await abrirPerfil(page, api);
    const formulario = formularioCon(page, 'Contraseña actual');
    const estado = formulario.getByRole('status');
    const boton = formulario.locator('button[type="submit"]');

    // La segunda vuelta demuestra que se puede volver a guardar.
    const cambios = [
      { actual: CLAVE, nueva: CLAVE_NUEVA },
      { actual: CLAVE_NUEVA, nueva: CLAVE },
    ];
    for (const { actual, nueva } of cambios) {
      await rellenarClaves(page, actual, nueva);
      await boton.focus();
      const tieneElFoco = await anotarFoco(page);
      const entregar = api.retener(CAMBIO_CLAVE);
      await page.keyboard.press('Enter');
      await expect(estado).toHaveText(ENVIANDO);
      // Control: hasta que se confirma el cambio, los campos no están vacíos.
      await expect(campo(page, 'Contraseña actual')).toHaveValue(actual);
      await expect(campo(page, 'Contraseña nueva')).toHaveValue(nueva);

      entregar();
      await expect(estado).toHaveText(CLAVE_CAMBIADA);
      await expect(estado).toHaveCSS('clip-path', 'none');
      await expect(campo(page, 'Contraseña actual')).toHaveValue('');
      await expect(campo(page, 'Contraseña nueva')).toHaveValue('');
      expect(await tieneElFoco()).toBe(true);
    }
    expect(cuerpos).toEqual(
      cambios.map(({ actual, nueva }) => ({ currentPassword: actual, newPassword: nueva })),
    );

    api.fallar(CAMBIO_CLAVE, {
      estado: 400,
      codigo: 'CLAVE_ACTUAL_INCORRECTA',
      mensaje: CLAVE_ACTUAL_INCORRECTA,
    });
    await rellenarClaves(page, 'una clave incorrecta', CLAVE_NUEVA);
    await boton.click();
    await expect(formulario.getByRole('alert')).toHaveText(CLAVE_ACTUAL_INCORRECTA);
    await expect(estado).toHaveText('');
    await expect(campo(page, 'Contraseña actual')).toBeFocused();
    await expect(campo(page, 'Contraseña actual')).toHaveValue('una clave incorrecta');
    await expect(campo(page, 'Contraseña nueva')).toHaveValue(CLAVE_NUEVA);
  });

  test('CA-F01-04.6, C-16: mientras se guarda el nombre se puede cambiar la contraseña, y cada formulario muestra su resultado', async ({
    page,
    api,
  }) => {
    await abrirPerfil(page, api);
    const estadoNombre = formularioCon(page, 'Nombre').getByRole('status');
    const estadoClave = formularioCon(page, 'Contraseña actual').getByRole('status');
    const entregar = api.retener(CAMBIO_NOMBRE);

    await campo(page, 'Nombre').fill('Ana María');
    await page.keyboard.press('Enter');
    await expect(estadoNombre).toHaveText(ENVIANDO);
    await expect(estadoClave).toHaveText('');

    await rellenarClaves(page, CLAVE, CLAVE_NUEVA);
    await page.keyboard.press('Enter');
    await expect(estadoClave).toHaveText(CLAVE_CAMBIADA);
    await expect(estadoNombre).toHaveText(ENVIANDO);

    entregar();
    await expect(estadoNombre).toHaveText(NOMBRE_GUARDADO);
    await expect(estadoClave).toHaveText(CLAVE_CAMBIADA);
    expect(listarEnvios(api)).toEqual([CAMBIO_NOMBRE, CAMBIO_CLAVE]);
  });

  test('CA-F01-05.7: si al guardar la API responde que no hay sesión, se comprueba una vez y se pide iniciarla', async ({
    page,
    api,
  }) => {
    await abrirPerfil(page, api);
    // Control: el email se encuentra en el perfil.
    await expect(page.getByText(USUARIO.email)).toBeVisible();
    const consultasAntes = api.contar('GET /api/auth/get-session');
    api.tieneSesion = false;
    api.fallar(CAMBIO_NOMBRE, { estado: 401, codigo: 'NO_AUTENTICADO', mensaje: NO_AUTENTICADO });

    await campo(page, 'Nombre').fill('Ana María');
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL('/iniciar-sesion');
    await expect(encabezado(page)).toHaveText('Iniciar sesión');
    await expect(page.getByText(USUARIO.email)).toHaveCount(0);
    expect(api.contar('GET /api/auth/get-session')).toBe(consultasAntes + 1);
  });
});
