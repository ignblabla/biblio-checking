import { type Page, type Request, expect } from '@playwright/test';
import {
  type ApiSimulada,
  type Fallo,
  type Operacion,
  test as base,
  USUARIO,
} from './api-simulada.ts';
import {
  biblioteca,
  botonCierre,
  encabezado,
  enlaceAdministracion,
  enlaceInicioSesion,
  navegacion,
} from './cuentas-de-prueba.ts';

// Avisos de F01 con la API simulada (D-F01-16): sesión sin comprobar, cierre fallido, administración y cuentas de demo.

// Textos literales. De spec.md:
const COMPROBANDO = 'Comprobando la sesión…';
const CARGANDO = 'Cargando las bibliotecas…';
const SIN_CONEXION = 'No se puede conectar con el servidor';
const CIERRE_FALLIDO = 'No se ha podido cerrar la sesión. Inténtalo de nuevo';
const SIN_BIBLIOTECAS = 'No tienes bibliotecas asignadas';
const SIN_PERMISO = 'No tienes permiso';
// De plan.md (D-F01-12): la spec dice "puede reintentar", sin fijar el texto del botón.
const REINTENTAR = 'Reintentar';
// De la web actual: no lo fijan ni la spec ni el plan.
const CUENTAS_DEMO = 'Cuentas de demo';

const CONSULTA_SESION = 'GET /api/auth/get-session';
const CONSULTA_BIBLIOTECAS = 'GET /api/administracion/bibliotecas';
const CONSULTA_CUENTAS_DEMO = 'GET /api/cuentas-demo';

const ERROR_INTERNO: Fallo = {
  estado: 500,
  codigo: 'ERROR_INTERNO',
  mensaje: 'Error interno del servidor',
};

/** Las dos formas de fallar de una petición: con respuesta de error y sin respuesta. */
const FALLOS: readonly { nombre: string; fallo: Fallo }[] = [
  { nombre: 'un 500', fallo: ERROR_INTERNO },
  { nombre: 'un fallo de conexión', fallo: 'sin_conexion' },
];

const BIBLIOTECAS = [
  { id: '5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7a01', nombre: 'Central' },
  { id: '5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7a02', nombre: 'Norte' },
];

const test = base.extend<{ rutas: string[] }>({
  // Rutas por las que pasa la página durante todo el test, también las que se abandonan enseguida. Solo los cambios: al
  // arrancar, React Router reescribe la entrada actual del historial con la misma dirección, y no es otra ruta.
  rutas: async ({ page }, usar) => {
    const rutas: string[] = [];
    page.on('framenavigated', (marco) => {
      if (marco !== page.mainFrame()) return;
      const { pathname } = new URL(marco.url());
      if (pathname !== rutas.at(-1)) rutas.push(pathname);
    });
    await usar(rutas);
  },
});

const estado = (page: Page) => page.getByRole('main').getByRole('status');
const botonReintentar = (page: Page) => page.getByRole('button', { name: REINTENTAR });
const nombreUsuario = (page: Page) => navegacion(page).getByText(USUARIO.name, { exact: true });

/** Espera a que la página termine una petición a la operación, con respuesta o sin ella. Hay que llamarla antes de hacerla. */
async function esperarPeticion(page: Page, operacion: Operacion, fallo: Fallo): Promise<void> {
  const esLaPeticion = (peticion: Request) =>
    `${peticion.method()} ${new URL(peticion.url()).pathname}` === operacion;
  await (fallo === 'sin_conexion'
    ? page.waitForEvent('requestfailed', esLaPeticion)
    : page.waitForEvent('requestfinished', esLaPeticion));
  // Dos fotogramas: lo que la web fuera a mostrar con el resultado ya está pintado.
  await page.evaluate(
    () => new Promise((resolver) => requestAnimationFrame(() => requestAnimationFrame(resolver))),
  );
}

// --- Reloj parado: el tiempo de la página solo avanza con `runFor` ----------------------------------------------------

async function abrirConRelojParado(page: Page, ruta: string): Promise<void> {
  const inicio = new Date('2026-01-01T10:00:00Z').getTime();
  await page.clock.install({ time: inicio });
  await page.clock.pauseAt(inicio + 1000);
  await page.goto(ruta);
}

/** Espera a que lleguen `total` peticiones. El cliente de Better Auth consulta la sesión en un temporizador: hay que avanzar. */
async function esperarPeticiones(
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
async function comprobarLimite(page: Page, textoEspera: string): Promise<void> {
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
async function comprobarReintentos(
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

test.describe('RF-F01-05 · Sesión sin comprobar', () => {
  test('CA-F01-05.5: sin respuesta, a los 6 s y no antes muestra el mensaje y "Reintentar", que conserva el foco hasta recuperar la conexión; nunca pide iniciar sesión', async ({
    page,
    api,
    rutas,
  }) => {
    api.tieneSesion = true;
    const entregar = api.retener(CONSULTA_SESION);
    await abrirConRelojParado(page, '/perfil');
    await expect(estado(page)).toHaveText(COMPROBANDO);
    await esperarPeticiones(page, api, CONSULTA_SESION, 1);
    await expect(botonReintentar(page)).toHaveCount(0);

    await comprobarLimite(page, COMPROBANDO);
    // Un fallo de conexión no es "sin sesión": ni sale de la página ni ofrece iniciarla (C-10).
    await expect(encabezado(page)).toHaveText('Perfil');
    await expect(navegacion(page).getByRole('link')).toHaveText(['Inicio']);
    await comprobarReintentos(page, api, CONSULTA_SESION, { textoEspera: COMPROBANDO, entregar });

    await expect(encabezado(page)).toHaveText('Perfil');
    await expect(nombreUsuario(page)).toBeVisible();
    await expect(page.getByLabel('Nombre')).toHaveValue(USUARIO.name);
    expect(rutas).toEqual(['/perfil']);
  });

  test('CA-F01-05.5, CA-F01-05.1: si al reintentar la API responde que no hay sesión, entonces sí pide iniciarla', async ({
    page,
    api,
    rutas,
  }) => {
    api.fallar(CONSULTA_SESION, 'sin_conexion');
    await page.goto('/perfil');
    await expect(estado(page)).toHaveText(SIN_CONEXION);
    expect(rutas).toEqual(['/perfil']);

    api.reparar(CONSULTA_SESION);
    await botonReintentar(page).click();

    await expect(encabezado(page)).toHaveText('Iniciar sesión');
    // Control de los tests que comprueban que no se pasa por esta ruta: `rutas` la anota.
    expect(rutas).toEqual(['/perfil', '/iniciar-sesion']);
  });

  test('CA-F01-05.5, CA-F01-05.4: si tras iniciar sesión no se puede consultar, lo indica, y "Reintentar" lleva a la página pedida', async ({
    page,
    api,
  }) => {
    await page.goto('/perfil');
    await expect(enlaceInicioSesion(page)).toBeVisible();
    api.fallar(CONSULTA_SESION, 'sin_conexion');

    await page.getByLabel('Email').fill(USUARIO.email);
    await page.getByLabel('Contraseña').fill('una clave de prueba');
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page.getByText(SIN_CONEXION, { exact: true })).toBeVisible();
    await expect(page).toHaveURL('/iniciar-sesion');

    api.reparar(CONSULTA_SESION);
    await botonReintentar(page).click();
    await expect(page).toHaveURL('/perfil');
    await expect(encabezado(page)).toHaveText('Perfil');
    await expect(nombreUsuario(page)).toBeVisible();
    // La sesión ya se había iniciado: reintentar no repite el envío.
    expect(api.contar('POST /api/auth/sign-in/email')).toBe(1);
  });

  test('CA-F01-05.7: un fallo posterior de la consulta conserva la página y la sesión; si la API responde que no hay sesión, pide iniciarla', async ({
    page,
    api,
    rutas,
  }) => {
    /**
     * Provoca otra consulta de la sesión sin tocar la página: el aviso que envía el cliente de Better Auth desde otra pestaña
     * (evento `storage`). Es la misma consulta que hace al volver a la pestaña, pero sin su límite de una cada 5 s.
     */
    const provocarConsulta = () =>
      page.evaluate(() => {
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'better-auth.message',
            newValue: JSON.stringify({ event: 'session', data: { trigger: 'getSession' } }),
          }),
        );
      });

    api.tieneSesion = true;
    await page.goto('/perfil');
    await expect(nombreUsuario(page)).toBeVisible();
    // Si la página se volviera a montar, esto se perdería.
    await page.getByLabel('Nombre').fill('Sin guardar');

    for (const [indice, { fallo }] of FALLOS.entries()) {
      api.fallar(CONSULTA_SESION, fallo);
      const terminada = esperarPeticion(page, CONSULTA_SESION, fallo);
      await provocarConsulta();
      // La consulta se ha hecho y ha fallado: la primera es la de abrir la página.
      await terminada;
      expect(api.contar(CONSULTA_SESION)).toBe(indice + 2);

      await expect(encabezado(page)).toHaveText('Perfil');
      await expect(page.getByLabel('Nombre')).toHaveValue('Sin guardar');
      await expect(nombreUsuario(page)).toBeVisible();
      await expect(botonCierre(page)).toBeVisible();
      await expect(page.getByText(SIN_CONEXION)).toHaveCount(0);
      expect(rutas).toEqual(['/perfil']);
    }

    // Control: la misma consulta, con la respuesta "no hay sesión", sí cambia la página.
    api.reparar(CONSULTA_SESION);
    api.tieneSesion = false;
    await provocarConsulta();
    await expect(encabezado(page)).toHaveText('Iniciar sesión');
    await expect(enlaceInicioSesion(page)).toBeVisible();
    expect(rutas).toEqual(['/perfil', '/iniciar-sesion']);
  });
});

test.describe('RF-F01-03 · Cierre de sesión fallido', () => {
  for (const { nombre, fallo } of FALLOS) {
    test(`CA-F01-03.6: con ${nombre} al cerrar, sigue en la misma página con su sesión, lo indica y el segundo intento la cierra`, async ({
      page,
      api,
      rutas,
    }) => {
      const mensaje = navegacion(page).getByText(CIERRE_FALLIDO, { exact: true });
      api.tieneSesion = true;
      api.fallar('POST /api/auth/sign-out', fallo);
      await page.goto('/perfil');

      await botonCierre(page).click();

      await expect(mensaje).toBeVisible();
      await expect(encabezado(page)).toHaveText('Perfil');
      await expect(nombreUsuario(page)).toBeVisible();
      await expect(botonCierre(page)).toBeFocused();
      expect(rutas).toEqual(['/perfil']);
      expect(api.cierres).toBe(1);

      api.reparar('POST /api/auth/sign-out');
      await botonCierre(page).click();

      await expect(enlaceInicioSesion(page)).toBeVisible();
      await expect(encabezado(page)).toHaveText('SitioLibre');
      await expect(mensaje).toHaveCount(0);
      expect(api.cierres).toBe(2);
      // Cerrada de verdad: con una carga nueva, el perfil pide iniciar sesión.
      await page.goto('/perfil');
      await expect(page).toHaveURL('/iniciar-sesion');
      await expect(encabezado(page)).toHaveText('Iniciar sesión');
    });
  }
});

test.describe('RF-F01-06 · Administración', () => {
  /** Las bibliotecas asignadas, todas y en su orden, encontradas con los localizadores que después no deben encontrarlas. */
  async function comprobarBibliotecas(page: Page): Promise<void> {
    await expect(page.getByRole('main').getByRole('listitem')).toHaveText(['Central', 'Norte']);
    for (const { nombre } of BIBLIOTECAS) await expect(biblioteca(page, nombre)).toBeVisible();
  }

  async function comprobarSinBibliotecas(page: Page): Promise<void> {
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(0);
    for (const { nombre } of BIBLIOTECAS) await expect(biblioteca(page, nombre)).toHaveCount(0);
  }

  test('CA-F01-06.4: sin respuesta, a los 6 s y no antes muestra el mensaje y "Reintentar", que conserva el foco hasta que llegan las bibliotecas', async ({
    page,
    api,
    rutas,
  }) => {
    api.tieneSesion = true;
    api.bibliotecas = BIBLIOTECAS;
    const entregar = api.retener(CONSULTA_BIBLIOTECAS);
    await abrirConRelojParado(page, '/administracion');
    await esperarPeticiones(page, api, CONSULTA_BIBLIOTECAS, 1);
    await expect(estado(page)).toHaveText(CARGANDO);
    await expect(botonReintentar(page)).toHaveCount(0);

    await comprobarLimite(page, CARGANDO);
    await comprobarSinBibliotecas(page);
    await comprobarReintentos(page, api, CONSULTA_BIBLIOTECAS, { textoEspera: CARGANDO, entregar });

    await expect(encabezado(page)).toHaveText('Administración');
    await comprobarBibliotecas(page);
    await expect(estado(page)).toHaveText('');
    expect(rutas).toEqual(['/administracion']);
  });

  for (const { nombre, fallo } of FALLOS) {
    test(`CA-F01-06.4: con ${nombre} muestra el mensaje sin esperar, y se puede reintentar`, async ({
      page,
      api,
    }) => {
      api.tieneSesion = true;
      api.bibliotecas = BIBLIOTECAS;
      api.fallar(CONSULTA_BIBLIOTECAS, fallo);
      await page.goto('/administracion');
      await expect(estado(page)).toHaveText(SIN_CONEXION);
      await comprobarSinBibliotecas(page);

      api.reparar(CONSULTA_BIBLIOTECAS);
      await botonReintentar(page).click();
      await comprobarBibliotecas(page);
    });
  }

  test('CA-F01-06.3: sin asignaciones muestra "No tienes bibliotecas asignadas", que no es un fallo', async ({
    page,
    api,
  }) => {
    api.tieneSesion = true;
    await page.goto('/administracion');

    await expect(estado(page)).toHaveText(SIN_BIBLIOTECAS);
    await comprobarSinBibliotecas(page);
    await expect(botonReintentar(page)).toHaveCount(0);
  });

  const RECHAZOS: readonly {
    nombre: string;
    fallo: Fallo;
    /** Lo que ha cambiado en el servidor sin que la web lo sepa. */
    cambiar: (api: ApiSimulada) => void;
    ruta: string;
    titulo: string;
  }[] = [
    {
      nombre: 'un 401 porque ya no hay sesión, pide iniciarla',
      fallo: { estado: 401, codigo: 'NO_AUTENTICADO', mensaje: 'Inicia sesión para continuar' },
      cambiar: (api) => {
        api.tieneSesion = false;
      },
      ruta: '/iniciar-sesion',
      titulo: 'Iniciar sesión',
    },
    {
      nombre: 'un 403 porque el rol ha cambiado, indica que no tiene permiso',
      fallo: { estado: 403, codigo: 'PROHIBIDO', mensaje: 'No tienes permiso para acceder' },
      cambiar: (api) => {
        api.usuario.rol = 'estudiante';
      },
      ruta: '/administracion',
      titulo: SIN_PERMISO,
    },
  ];

  for (const { nombre, fallo, cambiar, ruta, titulo } of RECHAZOS) {
    test(`CA-F01-06.5: con ${nombre}, sin mostrar ningún dato y con una sola consulta más de la sesión`, async ({
      page,
      api,
    }) => {
      api.tieneSesion = true;
      api.bibliotecas = BIBLIOTECAS;
      await page.goto('/administracion');
      // Control: con normalidad, los mismos localizadores encuentran las bibliotecas.
      await comprobarBibliotecas(page);

      // Sale de la administración y vuelve sin recargar: la web todavía cree que es administrador y las pide otra vez.
      await navegacion(page).getByRole('link', { name: 'Perfil' }).click();
      await expect(encabezado(page)).toHaveText('Perfil');
      cambiar(api);
      api.fallar(CONSULTA_BIBLIOTECAS, fallo);
      expect(api.contar(CONSULTA_SESION)).toBe(1);
      await enlaceAdministracion(page).click();

      await expect(encabezado(page)).toHaveText(titulo);
      await expect(page).toHaveURL(ruta);
      await expect(enlaceAdministracion(page)).toHaveCount(0);
      await comprobarSinBibliotecas(page);
      expect(api.contar(CONSULTA_BIBLIOTECAS)).toBe(2);
      expect(api.contar(CONSULTA_SESION)).toBe(2);
    });
  }
});

test.describe('RF-F01-07 · Cuentas de demo en el inicio de sesión', () => {
  const CUENTA_ESTUDIANTE = {
    rol: 'estudiante' as const,
    email: 'estudiante@sitiolibre.example',
    clave: 'una clave de demo de prueba',
  };
  const tituloCuentas = (page: Page) => page.getByRole('heading', { name: CUENTAS_DEMO });

  test('CA-F01-07.1: con los datos de la API muestra las cuentas de demo', async ({
    page,
    api,
  }) => {
    // Control de los tests siguientes: los mismos localizadores encuentran las cuentas cuando las hay.
    api.cuentasDemo = [CUENTA_ESTUDIANTE];
    await page.goto('/iniciar-sesion');

    await expect(tituloCuentas(page)).toBeVisible();
    await expect(page.getByRole('definition')).toHaveText([
      CUENTA_ESTUDIANTE.email,
      CUENTA_ESTUDIANTE.clave,
    ]);
  });

  const SIN_CUENTAS: readonly { nombre: string; fallo: Fallo }[] = [
    {
      nombre: 'CA-F01-07.3, CA-F01-07.4: con un 404, como fuera de la demo',
      fallo: { estado: 404, codigo: 'NO_ENCONTRADO', mensaje: 'Recurso no encontrado' },
    },
    ...FALLOS.map(({ nombre, fallo }) => ({ nombre: `CA-F01-07.4: con ${nombre}`, fallo })),
    {
      nombre: 'CA-F01-07.4: con datos no válidos',
      // La primera cuenta es válida: tampoco se muestra.
      fallo: { cuerpoNoValido: [CUENTA_ESTUDIANTE, { ...CUENTA_ESTUDIANTE, rol: 'otro' }] },
    },
  ];

  for (const { nombre, fallo } of SIN_CUENTAS) {
    test(`${nombre}, no muestra nada ni ningún error, y se puede iniciar sesión`, async ({
      page,
      api,
    }) => {
      api.fallar(CONSULTA_CUENTAS_DEMO, fallo);
      const terminada = esperarPeticion(page, CONSULTA_CUENTAS_DEMO, fallo);
      await page.goto('/iniciar-sesion');
      await terminada;
      await expect(enlaceInicioSesion(page)).toBeVisible();
      expect(api.contar(CONSULTA_CUENTAS_DEMO)).toBe(1);

      await expect(tituloCuentas(page)).toHaveCount(0);
      await expect(page.getByRole('definition')).toHaveCount(0);
      // Las regiones de avisos existen, pero están vacías.
      await expect(page.getByRole('alert')).toHaveText('');
      await expect(estado(page)).toHaveText('');
      await expect(page.getByText(SIN_CONEXION)).toHaveCount(0);

      await page.getByLabel('Email').fill(USUARIO.email);
      await page.getByLabel('Contraseña').fill('una clave de prueba');
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();
      await expect(nombreUsuario(page)).toBeVisible();
      await expect(page).toHaveURL('/');
    });
  }
});
