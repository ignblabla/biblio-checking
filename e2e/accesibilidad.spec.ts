import { type Page, expect } from '@playwright/test';
import { type ApiSimulada, test, USUARIO } from './api-simulada.ts';
import { comprobarAxe } from './axe.ts';
import {
  biblioteca,
  botonCierre,
  encabezado,
  enlaceInicioSesion,
  navegacion,
} from './cuentas-de-prueba.ts';

// Accesibilidad de las páginas de F01 con la API simulada (D-F01-16): axe, título, foco, teclado y tamaño mínimo.

// Textos literales. De spec.md:
const COMPROBANDO = 'Comprobando la sesión…';
const SIN_CONEXION = 'No se puede conectar con el servidor';
const CREDENCIALES_INCORRECTAS = 'Email o contraseña incorrectos';
const CUENTA_DEMO = 'Las cuentas de demo no se pueden modificar';
const CLAVE_CAMBIADA = 'Contraseña cambiada. Se ha cerrado la sesión en tus otros dispositivos';
const SIN_BIBLIOTECAS = 'No tienes bibliotecas asignadas';
// De plan.md (D-F01-12 y §5): la spec no los fija.
const REINTENTAR = 'Reintentar';
const REVISA_LOS_DATOS = 'Revisa los datos marcados';
// De la web actual: no los fijan ni la spec ni el plan.
const NOMBRE_GUARDADO = 'Nombre guardado';
const CUENTAS_DEMO = 'Cuentas de demo';

const CLAVE = 'una clave de prueba';

const campo = (page: Page, etiqueta: string) => page.getByLabel(etiqueta, { exact: true });
const camposErroneos = (page: Page) => page.locator('input[aria-invalid="true"]');
const pulsar = (page: Page, nombre: string) =>
  page.getByRole('main').getByRole('button', { name: nombre, exact: true }).click();

async function rellenar(page: Page, valores: Record<string, string>): Promise<void> {
  for (const [etiqueta, valor] of Object.entries(valores)) await campo(page, etiqueta).fill(valor);
}

// --- Preparación de la API: qué usuario hay y qué responde ------------------------------------------------------------

const sinSesion = () => {};

const conSesion = (api: ApiSimulada) => {
  api.tieneSesion = true;
};

const comoEstudiante = (api: ApiSimulada) => {
  api.tieneSesion = true;
  api.usuario.rol = 'estudiante';
};

const conBibliotecas = (api: ApiSimulada) => {
  api.tieneSesion = true;
  api.bibliotecas = [
    { id: '5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7a01', nombre: 'Central' },
    { id: '5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7a02', nombre: 'Norte' },
  ];
};

const sinConsultaSesion = (api: ApiSimulada) =>
  api.fallar('GET /api/auth/get-session', 'sin_conexion');

const sinConsultaBibliotecas = (api: ApiSimulada) => {
  api.tieneSesion = true;
  api.fallar('GET /api/administracion/bibliotecas', 'sin_conexion');
};

// --- Esperas: el texto que define cada estado -------------------------------------------------------------------------

/** La API ha respondido que no hay sesión: la navegación ya está completa. */
const esperarSinSesion = (page: Page) => expect(enlaceInicioSesion(page)).toBeVisible();

/** El perfil con sus dos formularios y el campo oculto con el email, que axe debe encontrar en la página. */
async function esperarPerfil(page: Page): Promise<void> {
  await expect(page.getByRole('term')).toHaveText(['Email', 'Nombre', 'Rol']);
  await expect(page.getByRole('button', { name: 'Cambiar contraseña' })).toBeVisible();
  const oculto = page.locator('input[autocomplete="username"]');
  await expect(oculto).toHaveValue(USUARIO.email);
  await expect(oculto).toBeHidden();
}

async function esperarBibliotecas(page: Page): Promise<void> {
  await expect(biblioteca(page, 'Central')).toBeVisible();
  await expect(biblioteca(page, 'Norte')).toBeVisible();
}

const esperarEstado = (texto: string) => (page: Page) =>
  expect(page.getByRole('main').getByRole('status')).toHaveText(texto);

const esperarAviso = (texto: string) => (page: Page) =>
  expect(page.getByRole('alert')).toHaveText(texto);

async function esperarReintentar(page: Page): Promise<void> {
  await esperarEstado(SIN_CONEXION)(page);
  await expect(page.getByRole('button', { name: REINTENTAR })).toBeVisible();
}

const esperarTexto = (texto: string) => (page: Page) =>
  expect(page.getByRole('main').getByText(texto, { exact: true })).toBeVisible();

// ----------------------------------------------------------------------------------------------------------------------

type EstadoPagina = {
  nombre: string;
  ruta: string;
  preparar: (api: ApiSimulada) => void;
  /** Lo que hace el usuario con la página abierta. */
  actuar?: (page: Page) => Promise<void>;
  /** Espera a lo que define el estado. */
  esperar: (page: Page) => Promise<void>;
};

const ESTADOS: readonly EstadoPagina[] = [
  { nombre: 'registro vacío', ruta: '/registro', preparar: sinSesion, esperar: esperarSinSesion },
  {
    nombre: 'registro con errores en los tres campos',
    ruta: '/registro',
    preparar: sinSesion,
    actuar: async (page) => {
      await rellenar(page, { Email: 'ana.ejemplo.es', Contraseña: 'x'.repeat(14) });
      await pulsar(page, 'Registrarse');
    },
    esperar: async (page) => {
      await expect(page.getByRole('alert')).toContainText(REVISA_LOS_DATOS);
      await expect(camposErroneos(page)).toHaveCount(3);
    },
  },
  {
    nombre: 'registro sin conexión',
    ruta: '/registro',
    preparar: (api) => api.fallar('POST /api/auth/sign-up/email', 'sin_conexion'),
    actuar: async (page) => {
      await rellenar(page, { Email: USUARIO.email, Nombre: USUARIO.name, Contraseña: CLAVE });
      await pulsar(page, 'Registrarse');
    },
    esperar: esperarAviso(SIN_CONEXION),
  },
  {
    nombre: 'inicio de sesión vacío',
    ruta: '/iniciar-sesion',
    preparar: sinSesion,
    esperar: esperarSinSesion,
  },
  {
    nombre: 'inicio de sesión con cuentas de demo',
    ruta: '/iniciar-sesion',
    preparar: (api) => {
      api.cuentasDemo = [
        { rol: 'estudiante', email: 'estudiante@sitiolibre.example', clave: CLAVE },
        { rol: 'administrador', email: 'administrador@sitiolibre.example', clave: CLAVE },
      ];
    },
    esperar: async (page) => {
      await expect(page.getByRole('heading', { name: CUENTAS_DEMO })).toBeVisible();
      await expect(page.getByRole('definition')).toHaveCount(4);
    },
  },
  {
    nombre: 'inicio de sesión con errores de campo',
    ruta: '/iniciar-sesion',
    preparar: sinSesion,
    actuar: (page) => pulsar(page, 'Iniciar sesión'),
    esperar: async (page) => {
      await expect(page.getByRole('alert')).toContainText(REVISA_LOS_DATOS);
      await expect(camposErroneos(page)).toHaveCount(2);
    },
  },
  {
    nombre: 'inicio de sesión con credenciales incorrectas',
    ruta: '/iniciar-sesion',
    preparar: (api) =>
      api.fallar('POST /api/auth/sign-in/email', {
        estado: 401,
        codigo: 'CREDENCIALES_INCORRECTAS',
        mensaje: CREDENCIALES_INCORRECTAS,
      }),
    actuar: async (page) => {
      await rellenar(page, { Email: USUARIO.email, Contraseña: CLAVE });
      await pulsar(page, 'Iniciar sesión');
    },
    esperar: esperarAviso(CREDENCIALES_INCORRECTAS),
  },
  {
    nombre: 'inicio de sesión sin conexión',
    ruta: '/iniciar-sesion',
    preparar: (api) => api.fallar('POST /api/auth/sign-in/email', 'sin_conexion'),
    actuar: async (page) => {
      await rellenar(page, { Email: USUARIO.email, Contraseña: CLAVE });
      await pulsar(page, 'Iniciar sesión');
    },
    esperar: esperarAviso(SIN_CONEXION),
  },
  { nombre: 'perfil', ruta: '/perfil', preparar: conSesion, esperar: esperarPerfil },
  {
    nombre: 'perfil de una cuenta de demo',
    ruta: '/perfil',
    preparar: (api) => {
      api.tieneSesion = true;
      api.usuario.esDemo = true;
    },
    esperar: async (page) => {
      await esperarPerfil(page);
      await esperarTexto(CUENTA_DEMO)(page);
    },
  },
  {
    nombre: 'perfil con errores en los dos formularios',
    ruta: '/perfil',
    preparar: conSesion,
    actuar: async (page) => {
      await rellenar(page, { Nombre: '' });
      await pulsar(page, 'Guardar nombre');
      await pulsar(page, 'Cambiar contraseña');
    },
    esperar: async (page) => {
      await esperarPerfil(page);
      await expect(page.getByRole('alert').filter({ hasText: REVISA_LOS_DATOS })).toHaveCount(2);
      await expect(camposErroneos(page)).toHaveCount(3);
    },
  },
  {
    nombre: 'perfil con las dos confirmaciones visibles',
    ruta: '/perfil',
    preparar: conSesion,
    actuar: async (page) => {
      await pulsar(page, 'Guardar nombre');
      await rellenar(page, { 'Contraseña actual': CLAVE, 'Contraseña nueva': `${CLAVE} nueva` });
      await pulsar(page, 'Cambiar contraseña');
    },
    esperar: async (page) => {
      await esperarPerfil(page);
      await esperarTexto(NOMBRE_GUARDADO)(page);
      await esperarTexto(CLAVE_CAMBIADA)(page);
    },
  },
  {
    nombre: 'perfil mientras se comprueba la sesión',
    ruta: '/perfil',
    preparar: (api) => {
      api.retener('GET /api/auth/get-session');
    },
    esperar: esperarEstado(COMPROBANDO),
  },
  {
    nombre: 'perfil sin conexión, con "Reintentar"',
    ruta: '/perfil',
    preparar: sinConsultaSesion,
    esperar: esperarReintentar,
  },
  {
    nombre: 'administración con bibliotecas',
    ruta: '/administracion',
    preparar: conBibliotecas,
    esperar: esperarBibliotecas,
  },
  {
    nombre: 'administración sin asignaciones',
    ruta: '/administracion',
    preparar: conSesion,
    esperar: esperarEstado(SIN_BIBLIOTECAS),
  },
  {
    nombre: 'administración sin conexión',
    ruta: '/administracion',
    preparar: sinConsultaBibliotecas,
    esperar: esperarReintentar,
  },
  {
    nombre: 'administración para un estudiante sin permiso',
    ruta: '/administracion',
    preparar: comoEstudiante,
    esperar: (page) => expect(encabezado(page)).toHaveText('No tienes permiso'),
  },
  {
    nombre: 'página no encontrada',
    ruta: '/no-existe',
    preparar: sinSesion,
    esperar: async (page) => {
      await expect(encabezado(page)).toHaveText('Página no encontrada');
      await esperarSinSesion(page);
    },
  },
];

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

/** Paradas del tabulador en la navegación. */
const NAVEGACION_SIN_SESION = ['enlace Inicio', 'enlace Registrarse', 'enlace Iniciar sesión'];
const NAVEGACION_ESTUDIANTE = ['enlace Inicio', 'enlace Perfil', 'botón Cerrar sesión'];
const NAVEGACION_ADMINISTRADOR = [
  'enlace Inicio',
  'enlace Perfil',
  'enlace Administración',
  'botón Cerrar sesión',
];

/** Van dentro de una frase: no tienen tamaño mínimo (WCAG 2.2, 2.5.8; D-F01-13). */
const ENLACES_EN_FRASE = ['enlace Regístrate', 'enlace Inicia sesión'];

type Pagina = EstadoPagina & {
  titulo: string;
  /** Enlace de la navegación que lleva a ella. Sin él, se llega volviendo con Atrás. */
  enlace?: string;
  /** Todas las paradas del tabulador, en orden. */
  paradas: readonly string[];
};

const PAGINAS: readonly Pagina[] = [
  {
    nombre: 'inicio',
    ruta: '/',
    titulo: 'SitioLibre',
    enlace: 'Inicio',
    preparar: sinSesion,
    esperar: esperarSinSesion,
    paradas: NAVEGACION_SIN_SESION,
  },
  {
    nombre: 'registro',
    ruta: '/registro',
    titulo: 'Registro',
    enlace: 'Registrarse',
    preparar: sinSesion,
    esperar: esperarSinSesion,
    paradas: [
      ...NAVEGACION_SIN_SESION,
      'campo Email',
      'campo Nombre',
      'campo Contraseña',
      'botón Registrarse',
      'enlace Inicia sesión',
    ],
  },
  {
    nombre: 'inicio de sesión',
    ruta: '/iniciar-sesion',
    titulo: 'Iniciar sesión',
    enlace: 'Iniciar sesión',
    preparar: sinSesion,
    esperar: esperarSinSesion,
    paradas: [
      ...NAVEGACION_SIN_SESION,
      'campo Email',
      'campo Contraseña',
      'botón Iniciar sesión',
      'enlace Regístrate',
    ],
  },
  {
    nombre: 'perfil',
    ruta: '/perfil',
    titulo: 'Perfil',
    enlace: 'Perfil',
    preparar: conSesion,
    esperar: esperarPerfil,
    paradas: [
      ...NAVEGACION_ADMINISTRADOR,
      'campo Nombre',
      'botón Guardar nombre',
      'campo Contraseña actual',
      'campo Contraseña nueva',
      'botón Cambiar contraseña',
    ],
  },
  {
    nombre: 'perfil sin conexión',
    ruta: '/perfil',
    titulo: 'Perfil',
    preparar: sinConsultaSesion,
    esperar: esperarReintentar,
    paradas: ['enlace Inicio', 'botón Reintentar'],
  },
  {
    nombre: 'administración',
    ruta: '/administracion',
    titulo: 'Administración',
    enlace: 'Administración',
    preparar: conBibliotecas,
    esperar: esperarBibliotecas,
    paradas: NAVEGACION_ADMINISTRADOR,
  },
  {
    nombre: 'administración sin conexión',
    ruta: '/administracion',
    titulo: 'Administración',
    enlace: 'Administración',
    preparar: sinConsultaBibliotecas,
    esperar: esperarReintentar,
    paradas: [...NAVEGACION_ADMINISTRADOR, 'botón Reintentar'],
  },
  {
    nombre: 'administración sin permiso',
    ruta: '/administracion',
    titulo: 'No tienes permiso',
    preparar: comoEstudiante,
    esperar: (page) => expect(botonCierre(page)).toBeVisible(),
    paradas: NAVEGACION_ESTUDIANTE,
  },
  {
    nombre: 'página no encontrada',
    ruta: '/no-existe',
    titulo: 'Página no encontrada',
    preparar: sinSesion,
    esperar: esperarSinSesion,
    paradas: [...NAVEGACION_SIN_SESION, 'enlace Ir a la página de inicio'],
  },
];

/** Se ejecuta en la página: qué es un elemento y cómo se llama. Un encabezado sería, p. ej., "H1 Perfil". */
function describir(elemento: Element): string {
  if (elemento instanceof HTMLInputElement) {
    return `campo ${elemento.labels?.[0]?.textContent ?? '(sin etiqueta)'}`;
  }
  const tipos: Record<string, string> = { A: 'enlace', BUTTON: 'botón' };
  return `${tipos[elemento.tagName] ?? elemento.tagName} ${elemento.textContent}`;
}

/** Espera a la página completa. El título se fija en el mismo paso que el foco: cuando ha cambiado, ya se ha decidido. */
async function esperarPagina(page: Page, { titulo, esperar }: Pagina): Promise<void> {
  await esperar(page);
  await expect(encabezado(page)).toHaveText(titulo);
  await expect(page).toHaveTitle(titulo === 'SitioLibre' ? titulo : `${titulo} · SitioLibre`);
}

/** Pulsa el tabulador hasta salir de la página, o volver al principio, y devuelve los elementos que reciben el foco. */
async function recorrerConTabulador(page: Page): Promise<string[]> {
  const enfocado = page.locator(':focus');
  const recorridos: string[] = [];
  // El máximo solo evita un bucle sin fin: ninguna página tiene tantas paradas.
  while (recorridos.length < 30) {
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
      for (const elemento of await page.locator('a, button, input').all()) {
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
