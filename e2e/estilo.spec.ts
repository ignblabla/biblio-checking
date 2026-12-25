import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { type Locator, type Page, expect } from '@playwright/test';
import { type ApiSimulada, test, USUARIO } from './api-simulada.ts';
import { comprobarAxe } from './axe.ts';
import {
  biblioteca,
  botonCierre,
  encabezado,
  enlaceAdministracion,
  enlaceInicioSesion,
  navegacion,
} from './cuentas-de-prueba.ts';

// Estilo común de la web (F10). Solo se simula la API: el CSS, la letra y el icono los sirve la aplicación compilada.

const NOMBRE_LETRA = 'Atkinson Hyperlegible Next';
/** Archivo de la letra con los caracteres del español, con el hash que añade Vite. */
const LETRA_LATINA = /atkinson-hyperlegible-next-latin-wght-normal-[^/]+\.woff2$/;
/** Caracteres de otros idiomas: solo se descarga si un texto los usa (C-10). */
const LETRA_OTROS_IDIOMAS = /-latin-ext-/;

const estaVisible = async (page: Page) => {
  await expect(encabezado(page)).toHaveText('SitioLibre');
  await expect(encabezado(page)).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Sistema operativo');
  await expect(page.getByRole('status')).toBeVisible();
};

// --- Cabecera ---------------------------------------------------------------------------------------------------------

const BLANCO = 'rgb(255, 255, 255)';
const MOVIL = { width: 320, height: 568 };

type Vista = { ruta: string; titulo: string; tieneSesion: boolean };

/** Con sesión, como administrador: es quien tiene más enlaces. */
const ADMINISTRACION: Vista = {
  ruta: '/administracion',
  titulo: 'Administración',
  tieneSesion: true,
};
const NO_EXISTE: Vista = { ruta: '/no-existe', titulo: 'Página no encontrada', tieneSesion: false };

const CON_ENLACE: readonly (Vista & { enlace: string })[] = [
  { ruta: '/', titulo: 'SitioLibre', tieneSesion: false, enlace: 'Inicio' },
  { ruta: '/registro', titulo: 'Registro', tieneSesion: false, enlace: 'Registrarse' },
  {
    ruta: '/iniciar-sesion',
    titulo: 'Iniciar sesión',
    tieneSesion: false,
    enlace: 'Iniciar sesión',
  },
  { ruta: '/perfil', titulo: 'Perfil', tieneSesion: true, enlace: 'Perfil' },
  { ...ADMINISTRACION, enlace: 'Administración' },
];

const logotipo = (page: Page) => navegacion(page).getByText('SitioLibre', { exact: true });
const aviso = (page: Page) => navegacion(page).locator('[aria-live="polite"]');

/** Abre la página y espera a que la cabecera esté completa. */
async function abrir(page: Page, api: ApiSimulada, vista: Vista): Promise<void> {
  api.tieneSesion = vista.tieneSesion;
  await page.goto(vista.ruta);
  await expect(encabezado(page)).toHaveText(vista.titulo);
  await expect(vista.tieneSesion ? botonCierre(page) : enlaceInicioSesion(page)).toBeVisible();
}

/** Posición en la ventana. Falla si el elemento no se ve. */
async function medirCaja(elemento: Locator) {
  const caja = await elemento.boundingBox();
  if (caja === null) throw new Error('el elemento no se ve');
  return { ...caja, derecha: caja.x + caja.width, abajo: caja.y + caja.height };
}

/** Contorno de foco del elemento enfocado, y si cabe entero dentro del antecesor indicado. */
const medirFoco = (page: Page, antecesor: string) =>
  page.locator(':focus').evaluate((elemento, selector) => {
    const estilo = getComputedStyle(elemento);
    const grosor = parseFloat(estilo.outlineWidth);
    const margen = grosor + parseFloat(estilo.outlineOffset);
    const caja = elemento.getBoundingClientRect();
    const limite = elemento.closest(selector)?.getBoundingClientRect();
    return {
      texto: elemento.textContent,
      tipo: estilo.outlineStyle,
      color: estilo.outlineColor,
      grosor,
      cabe:
        limite !== undefined &&
        caja.top - margen >= limite.top &&
        caja.bottom + margen <= limite.bottom &&
        caja.left - margen >= limite.left &&
        caja.right + margen <= limite.right,
    };
  }, antecesor);

test.describe('RF-F10-02 · Cabecera y navegación', () => {
  /** Lo que distingue a los enlaces de la navegación. */
  const medirEnlaces = (page: Page) =>
    navegacion(page)
      .getByRole('link')
      .evaluateAll((enlaces) =>
        enlaces.map((enlace) => {
          const estilo = getComputedStyle(enlace);
          return {
            texto: enlace.textContent,
            marca: enlace.getAttribute('aria-current'),
            peso: Number(estilo.fontWeight),
            borde: parseFloat(estilo.borderBottomWidth),
          };
        }),
      );

  for (const vista of CON_ENLACE) {
    test(`CA-F10-02.1: en ${vista.ruta} su enlace, y solo ese, es la página actual y se distingue por el peso y el borde`, async ({
      page,
      api,
    }) => {
      await abrir(page, api, vista);
      // Con colores forzados (alto contraste de Windows) también: por eso los demás no pueden tener un borde transparente.
      for (const forcedColors of ['none', 'active'] as const) {
        await page.emulateMedia({ forcedColors });
        const enlaces = await medirEnlaces(page);
        const actuales = enlaces.filter(({ marca }) => marca !== null);
        const demas = enlaces.filter(({ marca }) => marca === null);

        expect(actuales).toEqual([expect.objectContaining({ texto: vista.enlace, marca: 'page' })]);
        expect(demas).toHaveLength(2);
        for (const { peso, borde } of actuales) {
          expect(borde).toBeGreaterThanOrEqual(2);
          expect(peso).toBeGreaterThan(Math.max(...demas.map((enlace) => enlace.peso)));
        }
        expect(demas.map((enlace) => enlace.borde)).toEqual([0, 0]);
      }
    });
  }

  for (const ruta of ['/no-existe', '/perfil/no-existe']) {
    test(`CA-F10-02.2: en ${ruta} ningún enlace es la página actual`, async ({ page, api }) => {
      await abrir(page, api, { ...NO_EXISTE, ruta, tieneSesion: true });

      const enlaces = await medirEnlaces(page);
      expect(enlaces.map(({ texto }) => texto)).toEqual(['Inicio', 'Perfil', 'Administración']);
      expect(enlaces.filter(({ marca, borde }) => marca !== null || borde > 0)).toEqual([]);
      expect(new Set(enlaces.map(({ peso }) => peso)).size).toBe(1);
    });
  }

  for (const { caso, nombre } of [
    { caso: 'un nombre normal', nombre: USUARIO.name },
    { caso: 'un nombre de 100 caracteres sin espacios', nombre: 'N'.repeat(100) },
  ]) {
    test(`CA-F10-02.3, RNF-F10-04: a 320 px, un administrador con ${caso} ve toda la cabecera sin salirse de la pantalla`, async ({
      page,
      api,
    }) => {
      await page.setViewportSize(MOVIL);
      api.usuario.name = nombre;
      for (const vista of [
        { ruta: '/', titulo: 'SitioLibre', tieneSesion: true },
        PERFIL,
        ADMINISTRACION,
        { ...NO_EXISTE, tieneSesion: true },
      ]) {
        await abrir(page, api, vista);
        const elementos = [
          logotipo(page),
          ...['Inicio', 'Perfil', 'Administración'].map((name) =>
            navegacion(page).getByRole('link', { name }),
          ),
          navegacion(page).getByText(nombre, { exact: true }),
          botonCierre(page),
        ];
        // Uno a uno: lo que se sale de la cabecera puede no ensanchar el documento.
        for (const elemento of elementos) {
          await expect(elemento).toBeVisible();
          const { x, derecha } = await medirCaja(elemento);
          expect(x).toBeGreaterThanOrEqual(0);
          expect(derecha).toBeLessThanOrEqual(MOVIL.width);
          expect(await elemento.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(
            0,
          );
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          MOVIL.width,
        );
      }
    });
  }

  test('D-F10-07, separación: a 320 px, la barra de "Administración" no toca "Cerrar sesión", que queda debajo', async ({
    page,
    api,
  }) => {
    await page.setViewportSize(MOVIL);
    await abrir(page, api, ADMINISTRACION);
    await expect(enlaceAdministracion(page)).toHaveAttribute('aria-current', 'page');
    const enlace = await medirCaja(enlaceAdministracion(page));
    const boton = await medirCaja(botonCierre(page));

    // Control: el botón está debajo del enlace. Si no, no podrían tocarse y el test no probaría nada.
    expect(boton.y).toBeGreaterThan(enlace.y);
    expect(boton.x).toBeLessThan(enlace.derecha);
    expect(boton.derecha).toBeGreaterThan(enlace.x);

    expect(boton.y - enlace.abajo).toBeGreaterThanOrEqual(6);
  });

  test('D-F10-07, ratón: con el ratón encima, los enlaces siguen blancos y subrayados, y el botón cambia de fondo', async ({
    page,
    api,
  }) => {
    // Sin transición: si no, se podría leer el color de antes del cambio.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await abrir(page, api, ADMINISTRACION);

    for (const enlace of await navegacion(page).getByRole('link').all()) {
      await enlace.hover();
      await expect(enlace).toHaveCSS('color', BLANCO);
      await expect(enlace).toHaveCSS('text-decoration-line', 'underline');
    }
    await expect(botonCierre(page)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await botonCierre(page).hover();
    await expect(botonCierre(page)).toHaveCSS('background-color', 'rgb(20, 63, 49)');
    await expect(botonCierre(page)).toHaveCSS('color', BLANCO);
  });

  test('CA-F01-05.4 (cabecera): pasar del registro al inicio de sesión conserva la página pedida y no añade entradas al historial', async ({
    page,
  }) => {
    const contarEntradas = () => page.evaluate(() => history.length);
    await page.goto('/perfil');
    await expect(encabezado(page)).toHaveText('Iniciar sesión');
    const entradas = await contarEntradas();

    await navegacion(page).getByRole('link', { name: 'Registrarse' }).click();
    await expect(encabezado(page)).toHaveText('Registro');
    await enlaceInicioSesion(page).click();
    await expect(encabezado(page)).toHaveText('Iniciar sesión');
    expect(await contarEntradas()).toBe(entradas);

    await page.getByLabel('Email').fill(USUARIO.email);
    await page.getByLabel('Contraseña').fill('una clave de prueba');
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL('/perfil');
    await expect(encabezado(page)).toHaveText('Perfil');
  });
});

test.describe('RNF-F10-03 y RNF-F10-05 · Foco y tamaño de la cabecera', () => {
  const CASOS = [
    {
      caso: 'sin sesión',
      vista: NO_EXISTE,
      paradas: ['Inicio', 'Registrarse', 'Iniciar sesión'],
    },
    {
      caso: 'como administrador',
      vista: ADMINISTRACION,
      paradas: ['Inicio', 'Perfil', 'Administración', 'Cerrar sesión'],
    },
  ];

  for (const { caso, vista, paradas } of CASOS) {
    test(`CA-RNF-F10-05.1 (cabecera): a 320 px, ${caso}, los enlaces y el botón miden al menos 44 px de alto`, async ({
      page,
      api,
    }) => {
      await page.setViewportSize(MOVIL);
      await abrir(page, api, vista);

      const medidos = await navegacion(page)
        .locator('a, button')
        .evaluateAll((elementos) =>
          elementos.map((elemento) => ({
            texto: elemento.textContent,
            alto: elemento.getBoundingClientRect().height,
          })),
        );
      expect(medidos.map(({ texto }) => texto)).toEqual(paradas);
      expect(medidos.filter(({ alto }) => alto < 44)).toEqual([]);
    });

    test(`CA-RNF-F10-03.1: la cabecera, ${caso}: cada parada del tabulador muestra un contorno blanco, entero`, async ({
      page,
      api,
    }) => {
      await page.setViewportSize(MOVIL);
      await abrir(page, api, vista);

      for (const texto of paradas) {
        await page.keyboard.press('Tab');
        const foco = await medirFoco(page, 'header');
        expect(foco).toMatchObject({ texto, tipo: 'solid', color: BLANCO, cabe: true });
        expect(foco.grosor).toBeGreaterThanOrEqual(2);
      }
    });
  }

  test('CA-RNF-F10-03.1: el encabezado, al navegar con el teclado, muestra su contorno entero en la zona blanca', async ({
    page,
    api,
  }) => {
    await page.setViewportSize(MOVIL);
    await abrir(page, api, ADMINISTRACION);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(encabezado(page)).toHaveText('SitioLibre');
    await expect(encabezado(page)).toBeFocused();

    const foco = await medirFoco(page, 'main');
    expect(foco).toMatchObject({ tipo: 'solid', color: 'rgb(23, 33, 30)', cabe: true });
    expect(foco.grosor).toBeGreaterThanOrEqual(2);
  });
});

test.describe('Spec §7 · Casos límite de la cabecera y de la página', () => {
  test('Spec §7, aviso vacío: la región de avisos está en la página y no ocupa sitio', async ({
    page,
    api,
  }) => {
    await abrir(page, api, ADMINISTRACION);
    await expect(aviso(page)).toHaveCount(1);
    await expect(aviso(page)).toHaveText('');
    await expect(aviso(page)).not.toHaveCSS('display', 'none');

    // Varios anchos, porque solo sumaría su separación al caer en una línea propia: hasta 48rem, para pasar por todos los
    // repartos en líneas. El paso es menor que los 20 px que separan los elementos: alguno de los anchos deja el botón al
    // final de su línea sin sitio para el aviso.
    const medidas: { ancho: number; normal: number; sinAviso: number; enLinea: number }[] = [];
    for (let ancho = 320; ancho < 768; ancho += 10) {
      await page.setViewportSize({ width: ancho, height: 568 });
      medidas.push(
        await aviso(page).evaluate((region, anchoVentana) => {
          const medirCabecera = (estilo: string) => {
            (region as HTMLElement).style.cssText = estilo;
            const alto = region.closest('header')?.getBoundingClientRect().height ?? NaN;
            (region as HTMLElement).style.cssText = '';
            return alto;
          };
          return {
            ancho: anchoVentana,
            normal: medirCabecera(''),
            sinAviso: medirCabecera('display: none'),
            enLinea: medirCabecera('position: static'),
          };
        }, ancho),
      );
    }

    expect(medidas.filter(({ normal, sinAviso }) => normal !== sinAviso)).toEqual([]);
    // Control: dentro del reparto en líneas, en alguno de estos anchos sí haría más alta la cabecera.
    expect(medidas.filter(({ enLinea, sinAviso }) => enLinea > sinAviso)).not.toEqual([]);
  });

  test('Spec §7, aviso con texto: solo el error del cierre va en una banda, a todo el ancho de la cabecera', async ({
    page,
    api,
  }) => {
    await abrir(page, api, ADMINISTRACION);
    const region = await aviso(page).elementHandle();
    api.fallar('POST /api/auth/sign-out', 'sin_conexion');
    const entregar = api.retener('POST /api/auth/sign-out');

    await botonCierre(page).click();
    await expect(aviso(page)).toHaveText('Cerrando la sesión…');
    await expect(aviso(page)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

    entregar();
    await expect(aviso(page)).toHaveText('No se ha podido cerrar la sesión. Inténtalo de nuevo');
    await expect(aviso(page)).toHaveCSS('background-color', 'rgb(163, 38, 42)');
    await expect(aviso(page)).toHaveCSS('color', BLANCO);
    // Es el mismo elemento desde el principio: el lector de pantalla ya lo conocía cuando ha llegado el texto.
    expect(await region?.evaluate((elemento) => elemento.isConnected)).toBe(true);

    for (const width of [320, 1280, 1920]) {
      await page.setViewportSize({ width, height: 720 });
      const banda = await medirCaja(aviso(page));
      expect(banda.x).toBeCloseTo(0, 0);
      expect(banda.width).toBeCloseTo(width, 0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    }
    await comprobarAxe(page);
  });

  test('Spec §7, zona blanca: con poco contenido llega al final de la ventana; en una pantalla ancha mide 70rem, centrada y alineada con la cabecera', async ({
    page,
    api,
  }) => {
    const contenido = page.getByRole('main');
    await page.setViewportSize({ width: 1920, height: 1080 });
    await abrir(page, api, NO_EXISTE);
    await expect(contenido).toHaveCSS('background-color', BLANCO);
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(241, 244, 243)');

    const ancha = await medirCaja(contenido);
    expect(ancha.width).toBe(1120);
    expect(ancha.x).toBe(1920 - ancha.derecha);
    expect((await medirCaja(logotipo(page))).x).toBeCloseTo(
      (await medirCaja(encabezado(page))).x,
      0,
    );

    for (const tamano of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }, MOVIL]) {
      await page.setViewportSize(tamano);
      expect((await medirCaja(contenido)).abajo).toBeCloseTo(tamano.height, 0);
      // Sin desplazamiento vertical: la ventana no mide más por culpa de la cabecera.
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(
        tamano.height,
      );
    }
  });
});

/** Lo que hace que un elemento se vea como un tejuelo. */
const medirAspecto = (elemento: Locator) =>
  elemento.evaluate((e) => {
    const { backgroundColor, borderTopStyle, borderTopWidth, fontWeight } = getComputedStyle(e);
    return {
      fondo: backgroundColor,
      tipoBorde: borderTopStyle,
      borde: parseFloat(borderTopWidth),
      peso: Number(fontWeight),
    };
  });

test.describe('RF-F10-01 · Tejuelo', () => {
  for (const vista of [...CON_ENLACE, NO_EXISTE]) {
    test(`CA-F10-01.1: ${vista.ruta} muestra "SitioLibre" en un tejuelo, que no es un enlace ni un encabezado`, async ({
      page,
      api,
    }) => {
      await abrir(page, api, vista);

      await expect(logotipo(page)).toBeVisible();
      const estilo = await medirAspecto(logotipo(page));
      expect(estilo).toMatchObject({ fondo: BLANCO, tipoBorde: 'solid', peso: 700 });
      expect(estilo.borde).toBeGreaterThanOrEqual(1);

      const estaDentro = (elemento: Locator) =>
        elemento.evaluate((e) => e.closest('a, button, h1, h2, h3, h4, h5, h6') !== null);
      expect(await estaDentro(logotipo(page))).toBe(false);
      // Control: la misma búsqueda sí reconoce un enlace y un encabezado.
      expect(await estaDentro(navegacion(page).getByRole('link').first())).toBe(true);
      expect(await estaDentro(encabezado(page))).toBe(true);
    });
  }

  test('CA-F10-01.3: la pestaña tiene un icono propio, que es una imagen SVG', async ({
    page,
    request,
  }) => {
    /** Lo que responde esa dirección, y si el navegador puede dibujarla. */
    async function consultarIcono(direccion: string) {
      const respuesta = await request.get(direccion);
      const esImagen = await page.evaluate(async (src) => {
        const imagen = new Image();
        imagen.src = src;
        return imagen.decode().then(
          () => true,
          () => false,
        );
      }, direccion);
      return {
        estado: respuesta.status(),
        tipo: respuesta.headers()['content-type']?.split(';')[0],
        esImagen,
      };
    }

    await page.goto('/');
    const direccion = await page.locator('link[rel="icon"]').getAttribute('href');

    expect(await consultarIcono(direccion ?? '')).toEqual({
      estado: 200,
      tipo: 'image/svg+xml',
      esImagen: true,
    });
    // Control: una dirección que no existe también responde 200, pero con el HTML de la web (D-F00-07).
    expect(await consultarIcono('/no-existe.svg')).toEqual({
      estado: 200,
      tipo: 'text/html',
      esImagen: false,
    });
  });
});

// --- Formularios ------------------------------------------------------------------------------------------------------

type CasoFormulario = {
  nombre: string;
  vista: Vista;
  /** Botón del formulario que se envía con errores. */
  boton: string;
  /** El único campo que se rellena antes de enviarlo: los demás quedan vacíos y son erróneos. */
  correcto: { etiqueta: string; valor: string };
  /** Todos los de la página, en orden. */
  campos: readonly string[];
  botones: readonly string[];
};

const CLAVE = 'una clave de prueba';
const PERFIL: Vista = { ruta: '/perfil', titulo: 'Perfil', tieneSesion: true };
const REGISTRO: Vista = { ruta: '/registro', titulo: 'Registro', tieneSesion: false };

const FORMULARIOS: readonly CasoFormulario[] = [
  {
    nombre: 'registro',
    vista: REGISTRO,
    boton: 'Registrarse',
    correcto: { etiqueta: 'Email', valor: USUARIO.email },
    campos: ['Email', 'Nombre', 'Contraseña'],
    botones: ['Registrarse'],
  },
  {
    nombre: 'inicio de sesión',
    vista: { ruta: '/iniciar-sesion', titulo: 'Iniciar sesión', tieneSesion: false },
    boton: 'Iniciar sesión',
    correcto: { etiqueta: 'Email', valor: USUARIO.email },
    campos: ['Email', 'Contraseña'],
    botones: ['Iniciar sesión'],
  },
  {
    nombre: 'perfil',
    vista: PERFIL,
    boton: 'Cambiar contraseña',
    correcto: { etiqueta: 'Contraseña actual', valor: CLAVE },
    campos: ['Nombre', 'Contraseña actual', 'Contraseña nueva'],
    botones: ['Guardar nombre', 'Cambiar contraseña'],
  },
];

/** Los dos formularios del perfil, que se quedan en la página y muestran una confirmación. */
const CONFIRMACIONES = [
  {
    nombre: 'nombre',
    operacion: 'POST /api/auth/update-user',
    boton: 'Guardar nombre',
    confirmacion: 'Nombre guardado',
    valores: { Nombre: 'Ana María' },
  },
  {
    nombre: 'contraseña',
    operacion: 'POST /api/auth/change-password',
    boton: 'Cambiar contraseña',
    confirmacion: 'Contraseña cambiada. Se ha cerrado la sesión en tus otros dispositivos',
    valores: { 'Contraseña actual': CLAVE, 'Contraseña nueva': `${CLAVE} nueva` },
  },
] as const;

const contenido = (page: Page) => page.getByRole('main');
const campo = (page: Page, etiqueta: string) =>
  contenido(page).getByLabel(etiqueta, { exact: true });
const boton = (page: Page, name: string) =>
  contenido(page).getByRole('button', { name, exact: true });

/** Abre la página con ese ancho y espera a la letra: si llegara entre dos medidas, movería el texto. */
async function abrirFormulario(
  page: Page,
  api: ApiSimulada,
  { vista, ancho }: { vista: Vista; ancho: number },
): Promise<void> {
  await page.setViewportSize({ width: ancho, height: 720 });
  await abrir(page, api, vista);
  await expect(contenido(page).locator('form').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** Envía el formulario con un solo campo correcto y espera a los errores de los demás. */
async function enviarConErrores(page: Page, caso: CasoFormulario): Promise<void> {
  await campo(page, caso.correcto.etiqueta).fill(caso.correcto.valor);
  await boton(page, caso.boton).click();
  await expect(contenido(page).locator('input[aria-invalid="true"]')).not.toHaveCount(0);
  await expect(campo(page, caso.correcto.etiqueta)).not.toHaveAttribute('aria-invalid');
}

/**
 * Lo que se ve de cada formulario. Las posiciones son respecto al documento, no a la ventana: enviar un formulario puede
 * desplazar la página. El error y la ayuda se buscan por `aria-describedby`, como hace el lector de pantalla.
 */
const medirFormularios = (page: Page) =>
  contenido(page)
    .locator('form')
    .evaluateAll((formularios) => {
      const redondear = (valor: number) => Math.round(valor * 100) / 100;
      const medir = (elemento: Element | null | undefined) => {
        if (!elemento) throw new Error('falta un elemento del formulario');
        const { left, top, right, bottom } = elemento.getBoundingClientRect();
        return {
          x: redondear(left + scrollX),
          y: redondear(top + scrollY),
          derecha: redondear(right + scrollX),
          abajo: redondear(bottom + scrollY),
          ancho: redondear(right - left),
          alto: redondear(bottom - top),
        };
      };
      return formularios.map((formulario) => ({
        caja: medir(formulario),
        resumen: medir(formulario.querySelector('[role="alert"]')),
        campos: [...formulario.querySelectorAll<HTMLInputElement>('input:not([hidden])')].map(
          (entrada) => {
            const esErroneo = entrada.getAttribute('aria-invalid') === 'true';
            const descripciones = (entrada.getAttribute('aria-describedby') ?? '')
              .split(' ')
              .filter((id) => id !== '')
              .map((id) => document.getElementById(id));
            const mensaje = esErroneo ? descripciones.shift() : undefined;
            if (esErroneo && !mensaje) throw new Error('un campo erróneo no tiene mensaje');
            const estilo = getComputedStyle(entrada);
            return {
              nombre: entrada.labels?.[0]?.textContent,
              etiqueta: medir(entrada.labels?.[0]),
              caja: medir(entrada),
              borde: parseFloat(estilo.borderTopWidth),
              tipoBorde: estilo.borderTopStyle,
              tieneAyuda: descripciones.length > 0,
              error: mensaje
                ? { caja: medir(mensaje), peso: Number(getComputedStyle(mensaje).fontWeight) }
                : undefined,
            };
          },
        ),
        boton: medir(formulario.querySelector('button')),
        linea: medir(formulario.querySelector('[role="status"]')?.parentElement),
      }));
    });

type FormularioMedido = Awaited<ReturnType<typeof medirFormularios>>[number];

/** Lo que no se debe mover: etiquetas, campos y botones. */
const listarPosiciones = (formularios: readonly FormularioMedido[]) =>
  formularios.map((formulario) => ({
    etiquetas: formulario.campos.map(({ etiqueta }) => etiqueta),
    campos: formulario.campos.map(({ caja }) => caja),
    boton: formulario.boton,
  }));

/** Campos de todos los formularios de la página. Comprueba que son los previstos: si no, no se habría medido nada. */
function listarCampos(formularios: readonly FormularioMedido[], caso: CasoFormulario) {
  const campos = formularios.flatMap((formulario) => formulario.campos);
  expect(campos.map(({ nombre }) => nombre)).toEqual(caso.campos);
  return campos;
}

const leerAnchoDocumento = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth);

test.describe('RF-F10-03 · Formularios y avisos', () => {
  for (const caso of FORMULARIOS) {
    for (const ancho of [320, 1280]) {
      test(`CA-F10-03.1: ${caso.nombre} a ${ancho} px: el resumen va antes de los campos, y cada campo erróneo tiene el borde más grueso y su mensaje antes`, async ({
        page,
        api,
      }) => {
        await abrirFormulario(page, api, { vista: caso.vista, ancho });
        await enviarConErrores(page, caso);

        // Con colores forzados (alto contraste de Windows) también: el color del borde se pierde.
        for (const forcedColors of ['none', 'active'] as const) {
          await page.emulateMedia({ forcedColors });
          const formularios = await medirFormularios(page);
          const enviado = formularios.find(({ campos }) => campos.some(({ error }) => error));
          const [primero] = enviado?.campos ?? [];
          if (!enviado || !primero) throw new Error('ningún formulario tiene errores');

          expect(enviado.resumen.alto).toBeGreaterThan(0);
          expect(enviado.resumen.abajo).toBeLessThanOrEqual(primero.etiqueta.y);
          expect(enviado.resumen.x).toBe(primero.caja.x);

          const correctos = enviado.campos.filter(({ error }) => error === undefined);
          expect(correctos.map(({ nombre }) => nombre)).toEqual([caso.correcto.etiqueta]);
          const bordeCorrecto = Math.max(...correctos.map(({ borde }) => borde));
          for (const { error, etiqueta, caja, borde } of enviado.campos) {
            if (error === undefined) continue;
            expect(borde).toBeGreaterThan(bordeCorrecto);
            expect(error.peso).toBe(700);
            expect(error.caja.abajo).toBeLessThanOrEqual(caja.y);
            // En dos columnas está al lado de la etiqueta: empiezan a la vez, con 1 px de margen por la negrita.
            expect(error.caja.y).toBeGreaterThanOrEqual(
              ancho === 320 ? etiqueta.abajo : etiqueta.y - 1,
            );
          }
        }
      });
    }

    for (const ancho of [320, 767]) {
      test(`CA-F10-03.2: ${caso.nombre} a ${ancho} px: cada etiqueta está encima de su campo, que ocupa todo el ancho`, async ({
        page,
        api,
      }) => {
        await abrirFormulario(page, api, { vista: caso.vista, ancho });
        const formularios = await medirFormularios(page);
        listarCampos(formularios, caso);

        for (const { caja: formulario, campos } of formularios) {
          for (const { etiqueta, caja } of campos) {
            expect(etiqueta.abajo).toBeLessThanOrEqual(caja.y);
            expect(etiqueta.x).toBe(caja.x);
            expect(caja.x).toBe(formulario.x);
            expect(caja.ancho).toBe(formulario.ancho);
          }
        }
        // El formulario ocupa a su vez todo el ancho de la página, menos sus márgenes de 1rem.
        expect(formularios.map(({ caja }) => caja.ancho)).toEqual(
          formularios.map(() => ancho - 32),
        );
      });
    }

    for (const ancho of [768, 1280]) {
      test(`CA-F10-03.3: ${caso.nombre} a ${ancho} px: las etiquetas forman una columna y los campos otra, a su derecha`, async ({
        page,
        api,
      }) => {
        await abrirFormulario(page, api, { vista: caso.vista, ancho });
        const formularios = await medirFormularios(page);
        const campos = listarCampos(formularios, caso);

        // Alineados también entre los dos formularios del perfil.
        expect(new Set(campos.map(({ etiqueta }) => etiqueta.x)).size).toBe(1);
        expect(new Set(campos.map(({ caja }) => caja.x)).size).toBe(1);
        expect(new Set(campos.map(({ caja }) => caja.derecha)).size).toBe(1);
        for (const { etiqueta, caja, tieneAyuda } of campos) {
          expect(etiqueta.derecha).toBeLessThanOrEqual(caja.x);
          expect(etiqueta.y).toBeLessThan(caja.abajo);
          if (tieneAyuda) continue;
          // Sin ayuda entre los dos, la etiqueta está en la misma línea que el campo.
          expect(etiqueta.y).toBeGreaterThanOrEqual(caja.y);
          expect(etiqueta.abajo).toBeLessThanOrEqual(caja.abajo);
        }
        // El botón, en la columna de los campos (D-F10-08).
        expect(formularios.map((formulario) => formulario.boton.x)).toEqual(
          formularios.map(() => campos[0]?.caja.x),
        );
        expect(await leerAnchoDocumento(page)).toBeLessThanOrEqual(ancho);
      });
    }

    test(`D-F10-08, alto: ${caso.nombre}: un campo erróneo mide lo mismo que antes del error`, async ({
      page,
      api,
    }) => {
      await abrirFormulario(page, api, { vista: caso.vista, ancho: 320 });
      const antes = listarCampos(await medirFormularios(page), caso);
      await enviarConErrores(page, caso);
      const despues = listarCampos(await medirFormularios(page), caso);

      expect(despues.map(({ caja }) => caja.alto)).toEqual(antes.map(({ caja }) => caja.alto));
    });

    test(`CA-RNF-F10-05.1 (formularios): ${caso.nombre}: a 320 px, los campos y los botones miden al menos 44 px de alto`, async ({
      page,
      api,
    }) => {
      await abrirFormulario(page, api, { vista: caso.vista, ancho: 320 });
      const formularios = await medirFormularios(page);
      const campos = listarCampos(formularios, caso);
      await expect(contenido(page).getByRole('button')).toHaveText([...caso.botones]);
      expect(formularios).toHaveLength(caso.botones.length);

      const altos = [
        ...campos.map(({ nombre, caja }) => ({ nombre, alto: caja.alto })),
        ...formularios.map((formulario, posicion) => ({
          nombre: caso.botones[posicion],
          alto: formulario.boton.alto,
        })),
      ];
      expect(altos.filter(({ alto }) => alto < 44)).toEqual([]);
    });
  }

  for (const caso of FORMULARIOS.filter(({ vista }) => vista === REGISTRO || vista === PERFIL)) {
    test(`RNF-F10-04, C-07: ${caso.nombre} a 1280 px: con la letra del navegador al 200 %, los formularios pasan a una columna`, async ({
      page,
      api,
    }) => {
      const ancho = 1280;
      const leerLetra = () =>
        page.evaluate(() => getComputedStyle(document.documentElement).fontSize);

      // Control: en la misma ventana, con la letra normal, la etiqueta está a la izquierda de su campo.
      await abrirFormulario(page, api, { vista: caso.vista, ancho });
      expect(await leerLetra()).toBe('16px');
      for (const { etiqueta, caja } of listarCampos(await medirFormularios(page), caso)) {
        expect(etiqueta.derecha).toBeLessThanOrEqual(caja.x);
      }

      // El ajuste del navegador, no CSS en la página: solo así el corte de 48rem sigue a la letra.
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
      await abrirFormulario(page, api, { vista: caso.vista, ancho });
      expect(await leerLetra()).toBe('32px');
      for (const { etiqueta, caja } of listarCampos(await medirFormularios(page), caso)) {
        expect(etiqueta.abajo).toBeLessThanOrEqual(caja.y);
        expect(etiqueta.x).toBe(caja.x);
      }
    });
  }

  for (const { nombre, operacion, boton: textoBoton, confirmacion, valores } of CONFIRMACIONES) {
    const rellenar = async (page: Page) => {
      for (const [etiqueta, valor] of Object.entries(valores)) {
        await campo(page, etiqueta).fill(valor);
      }
    };
    const formularioEnviado = (page: Page) =>
      contenido(page)
        .locator('form')
        .filter({ has: page.getByLabel(Object.keys(valores)[0] ?? '', { exact: true }) });
    /** Por su atributo y no con `getByRole`, que no encuentra lo que está oculto. */
    const estado = (page: Page) => formularioEnviado(page).locator('[role="status"]');

    for (const ancho of [320, 1280]) {
      test(`CA-F10-03.4: ${nombre} a ${ancho} px: la confirmación se ve junto al botón, y no se mueve ningún campo de los dos formularios`, async ({
        page,
        api,
      }) => {
        await abrirFormulario(page, api, { vista: PERFIL, ancho });
        await rellenar(page);
        const antes = await medirFormularios(page);
        expect(antes).toHaveLength(2);

        await boton(page, textoBoton).click();
        await expect(estado(page)).toHaveText(confirmacion);
        await expect(estado(page)).toHaveCSS('clip-path', 'none');

        expect(listarPosiciones(await medirFormularios(page))).toEqual(listarPosiciones(antes));

        const pulsado = await medirCaja(boton(page, textoBoton));
        const texto = await medirCaja(estado(page));
        expect(texto.x).toBe(pulsado.x);
        expect(texto.y).toBeGreaterThanOrEqual(pulsado.abajo);
        expect(texto.y - pulsado.abajo).toBeLessThanOrEqual(16);
        expect(texto.derecha).toBeLessThanOrEqual(ancho);
        expect(await leerAnchoDocumento(page)).toBeLessThanOrEqual(ancho);
      });

      test(`D-F10-08, envío: ${nombre} a ${ancho} px: "Enviando…" no mueve los campos ni la confirmación, y el botón mide lo mismo`, async ({
        page,
        api,
      }) => {
        await abrirFormulario(page, api, { vista: PERFIL, ancho });
        await rellenar(page);
        const antes = await medirFormularios(page);
        const entregar = api.retener(operacion);

        await boton(page, textoBoton).click();
        await expect(boton(page, 'Enviando…')).toBeVisible();
        await expect(estado(page)).toHaveText('Enviando…');
        const durante = await medirFormularios(page);

        expect(listarPosiciones(durante)).toEqual(listarPosiciones(antes));
        expect(durante.map(({ linea }) => linea)).toEqual(antes.map(({ linea }) => linea));

        entregar();
        await expect(estado(page)).toHaveText(confirmacion);
      });
    }
  }

  for (const ancho of [320, 1280]) {
    test(`D-F10-08, sitio: a ${ancho} px, el resumen vacío y el campo oculto no ocupan sitio; la línea de la confirmación, sí`, async ({
      page,
      api,
    }) => {
      await abrirFormulario(page, api, { vista: PERFIL, ancho });
      const formulario = contenido(page).locator('form').filter({ hasText: 'Contraseña nueva' });
      const resumen = formulario.locator('[role="alert"]');
      const estado = formulario.locator('[role="status"]');
      for (const region of [resumen, estado]) {
        await expect(region).toHaveCount(1);
        await expect(region).toHaveText('');
        await expect(region).not.toHaveCSS('display', 'none');
      }

      const altos = await formulario.evaluate((elemento) => {
        /** Alto del formulario sin ese elemento. */
        const medirSin = (retirado: Element | null | undefined) => {
          if (!(retirado instanceof HTMLElement)) throw new Error('falta un elemento');
          retirado.style.setProperty('display', 'none', 'important');
          const { height } = elemento.getBoundingClientRect();
          retirado.style.removeProperty('display');
          return height;
        };
        return {
          normal: elemento.getBoundingClientRect().height,
          sinResumen: medirSin(elemento.querySelector('[role="alert"]')),
          sinCampoOculto: medirSin(elemento.querySelector('input[autocomplete="username"]')),
          sinLinea: medirSin(elemento.querySelector('[role="status"]')?.parentElement),
        };
      });
      expect(altos.sinResumen).toBe(altos.normal);
      expect(altos.sinCampoOculto).toBe(altos.normal);
      // Control: la misma medida sí nota lo que ocupa sitio.
      expect(altos.sinLinea).toBeLessThan(altos.normal);
    });
  }

  test('Spec §7, alto contraste (formularios): con colores forzados, los campos y el botón tienen borde', async ({
    page,
    api,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await abrirFormulario(page, api, { vista: REGISTRO, ancho: 320 });

    const bordes = await contenido(page)
      .locator('input, button')
      .evaluateAll((elementos) =>
        elementos.map((elemento) => {
          const { borderTopStyle, borderTopWidth } = getComputedStyle(elemento);
          return { tipo: borderTopStyle, grosor: parseFloat(borderTopWidth) };
        }),
      );
    expect(bordes).toHaveLength(4);
    expect(bordes.filter(({ tipo, grosor }) => tipo !== 'solid' || grosor < 1)).toEqual([]);
  });
});

test.describe('D-F10-09 · Cambios con el ratón encima', () => {
  const cumple = (page: Page, consulta: string) =>
    page.evaluate((texto) => matchMedia(texto).matches, consulta);

  test('D-F10-09, ratón: el botón de envío cambia de fondo con el ratón encima', async ({
    page,
    api,
  }) => {
    // Sin transición: si no, se podría leer el color de antes del cambio.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await abrirFormulario(page, api, { vista: REGISTRO, ancho: 1280 });
    // Control: si este navegador no tuviera ratón, el fallo se vería aquí.
    expect(await cumple(page, '(hover: hover)')).toBe(true);

    const enviar = boton(page, 'Registrarse');
    await expect(enviar).toHaveCSS('background-color', 'rgb(28, 90, 69)');
    await enviar.hover();
    await expect(enviar).toHaveCSS('background-color', 'rgb(20, 63, 49)');
    await expect(enviar).toHaveCSS('color', BLANCO);
  });

  test.describe('en una pantalla táctil', () => {
    test.use({ viewport: MOVIL, isMobile: true, hasTouch: true });

    test('D-F10-09, táctil: ni los enlaces ni los botones se quedan con el color de tener el ratón encima', async ({
      page,
      api,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });

      /** El elemento queda en `:hover`, como después de tocarlo, y sus colores no cambian. */
      async function comprobarSinCambio(elemento: Locator): Promise<void> {
        const leerColores = () =>
          elemento.evaluate((e) => {
            const { color, backgroundColor } = getComputedStyle(e);
            return { color, backgroundColor };
          });
        const antes = await leerColores();
        await elemento.hover();
        expect(await elemento.evaluate((e) => e.matches(':hover'))).toBe(true);
        expect(await leerColores()).toEqual(antes);
      }

      await abrir(page, api, REGISTRO);
      expect(await cumple(page, '(hover: none)')).toBe(true);
      await comprobarSinCambio(contenido(page).getByRole('link', { name: 'Inicia sesión' }));
      await comprobarSinCambio(navegacion(page).getByRole('link', { name: 'Inicio' }));
      await comprobarSinCambio(boton(page, 'Registrarse'));

      await abrir(page, api, ADMINISTRACION);
      await comprobarSinCambio(botonCierre(page));
    });
  });
});

// --- Datos en filas y estados ------------------------------------------------------------------------------------------

const INICIO_SESION: Vista = {
  ruta: '/iniciar-sesion',
  titulo: 'Iniciar sesión',
  tieneSesion: false,
};

const CUENTAS_DEMO = [
  { rol: 'estudiante' as const, email: 'estudiante@sitiolibre.example', clave: CLAVE },
  { rol: 'administrador' as const, email: 'administrador@sitiolibre.example', clave: CLAVE },
];

const BIBLIOTECAS = [
  { id: '5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7a01', nombre: 'Central' },
  { id: '5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7a02', nombre: 'Norte' },
];

/** Sin ningún punto en el que el navegador lo parta por su cuenta. */
const EMAIL_LARGO = `${'e'.repeat(60)}@sitiolibre.example`;

type CasoDatos = {
  nombre: string;
  vista: Vista;
  /** Nombres de los datos de la página, en orden. */
  datos: readonly string[];
};

/** Las dos páginas con datos en filas. Las dos tienen también un formulario. */
const CON_DATOS: readonly CasoDatos[] = [
  { nombre: 'perfil', vista: PERFIL, datos: ['Email', 'Nombre', 'Rol'] },
  {
    nombre: 'cuentas de demo',
    vista: INICIO_SESION,
    datos: ['Email', 'Contraseña', 'Email', 'Contraseña'],
  },
];

async function abrirDatos(
  page: Page,
  api: ApiSimulada,
  { vista, datos }: CasoDatos,
  ancho: number,
): Promise<void> {
  api.cuentasDemo = CUENTAS_DEMO;
  await abrirFormulario(page, api, { vista, ancho });
  await expect(contenido(page).getByRole('term')).toHaveText([...datos]);
}

/** Cada fila de datos: su caja, la de su nombre y la de su valor. Con el mismo redondeo que `medirFormularios`. */
const medirDatos = (page: Page) =>
  contenido(page)
    .locator('dl > *')
    .evaluateAll((filas) => {
      const redondear = (valor: number) => Math.round(valor * 100) / 100;
      const medir = (elemento: Element | null) => {
        if (!elemento) throw new Error('falta un elemento de la fila');
        const { left, top, right, bottom } = elemento.getBoundingClientRect();
        return {
          x: redondear(left + scrollX),
          y: redondear(top + scrollY),
          derecha: redondear(right + scrollX),
          abajo: redondear(bottom + scrollY),
        };
      };
      return filas.map((fila) => ({
        caja: medir(fila),
        nombre: medir(fila.querySelector('dt')),
        valor: medir(fila.querySelector('dd')),
      }));
    });

/** Si el texto se lee entero: cada una de sus líneas está dentro de su caja. */
const medirTexto = (elemento: Locator) =>
  elemento.evaluate((e) => {
    const rango = document.createRange();
    rango.selectNodeContents(e);
    const caja = e.getBoundingClientRect();
    const lineas = [...rango.getClientRects()];
    // Medio píxel de margen por el redondeo del navegador.
    const fuera = lineas.filter(
      ({ left, top, right, bottom }) =>
        left < caja.left - 0.5 ||
        right > caja.right + 0.5 ||
        top < caja.top - 0.5 ||
        bottom > caja.bottom + 0.5,
    );
    return {
      texto: e.textContent,
      lineas: new Set(lineas.map(({ top }) => Math.round(top))).size,
      lineasFuera: fuera.length,
      izquierda: caja.left,
      derecha: caja.right,
    };
  });

/** El texto ocupa varias líneas, todas dentro de su caja, y la caja está dentro de la pantalla de 320 px. */
async function comprobarTextoEntero(elemento: Locator, texto: string): Promise<void> {
  const medida = await medirTexto(elemento);
  expect(medida).toMatchObject({ texto, lineasFuera: 0 });
  expect(medida.lineas).toBeGreaterThan(1);
  expect(medida.izquierda).toBeGreaterThanOrEqual(0);
  expect(medida.derecha).toBeLessThanOrEqual(MOVIL.width);
}

test.describe('RF-F10-04 · Datos en filas', () => {
  for (const caso of CON_DATOS) {
    for (const ancho of [768, 1280]) {
      test(`CA-F10-04.1: ${caso.nombre} a ${ancho} px: los nombres forman una columna y los valores otra, las mismas que las etiquetas y los campos`, async ({
        page,
        api,
      }) => {
        await abrirDatos(page, api, caso, ancho);
        const filas = await medirDatos(page);
        expect(filas).toHaveLength(caso.datos.length);

        expect(new Set(filas.map(({ nombre }) => nombre.x)).size).toBe(1);
        expect(new Set(filas.map(({ valor }) => valor.x)).size).toBe(1);
        for (const { nombre, valor } of filas) {
          expect(nombre.derecha).toBeLessThanOrEqual(valor.x);
          expect(nombre.y).toBe(valor.y);
        }

        const campos = (await medirFormularios(page)).flatMap((formulario) => formulario.campos);
        expect(campos).not.toEqual([]);
        for (const { etiqueta, caja } of campos) {
          expect(filas.map(({ nombre }) => nombre.x)).toEqual(filas.map(() => etiqueta.x));
          expect(filas.map(({ valor }) => valor.x)).toEqual(filas.map(() => caja.x));
          expect(filas.map((fila) => fila.caja.derecha)).toEqual(filas.map(() => caja.derecha));
        }
      });
    }

    for (const ancho of [320, 767]) {
      test(`D-F10-06, datos: ${caso.nombre} a ${ancho} px: cada nombre está encima de su valor, y la fila ocupa todo el ancho`, async ({
        page,
        api,
      }) => {
        await abrirDatos(page, api, caso, ancho);
        const filas = await medirDatos(page);
        expect(filas).toHaveLength(caso.datos.length);

        for (const { caja, nombre, valor } of filas) {
          expect(nombre.abajo).toBeLessThanOrEqual(valor.y);
          expect(nombre.x).toBe(valor.x);
          // La página, menos sus márgenes de 1rem.
          expect(caja).toMatchObject({ x: 16, derecha: ancho - 16 });
        }
      });
    }
  }

  const LISTAS = [
    ...CON_DATOS.map((caso) => ({
      nombre: caso.nombre,
      selector: 'dl',
      filas: caso.vista === PERFIL ? [3] : [2, 2],
      abrirLista: (page: Page, api: ApiSimulada) => abrirDatos(page, api, caso, 320),
    })),
    {
      nombre: 'bibliotecas',
      selector: 'ul',
      filas: [2],
      abrirLista: async (page: Page, api: ApiSimulada) => {
        api.bibliotecas = BIBLIOTECAS;
        await page.setViewportSize(MOVIL);
        await abrir(page, api, ADMINISTRACION);
        await expect(contenido(page).getByRole('listitem')).toHaveCount(2);
      },
    },
  ];

  for (const { nombre, selector, filas, abrirLista } of LISTAS) {
    test(`RF-F10-04, líneas: ${nombre}: una línea fina separa cada fila de la anterior`, async ({
      page,
      api,
    }) => {
      await abrirLista(page, api);
      const listas = await contenido(page)
        .locator(selector)
        .evaluateAll((elementos) =>
          elementos.map((lista) =>
            [...lista.children].map((fila) => {
              const { borderTopWidth, borderTopStyle, borderTopColor } = getComputedStyle(fila);
              return borderTopWidth === '0px'
                ? 'sin línea'
                : `${borderTopWidth} ${borderTopStyle} ${borderTopColor}`;
            }),
          ),
        );
      expect(listas).toEqual(
        filas.map((total) => [
          'sin línea',
          ...Array<string>(total - 1).fill('1px solid rgb(201, 209, 206)'),
        ]),
      );
    });
  }

  test('CA-F10-04.2: a 320 px, un nombre de 100 caracteres sin espacios y un email largo se leen enteros en el perfil', async ({
    page,
    api,
  }) => {
    const nombre = 'N'.repeat(100);
    api.usuario = { ...api.usuario, name: nombre, email: EMAIL_LARGO };
    await abrirFormulario(page, api, { vista: PERFIL, ancho: MOVIL.width });

    const valores = contenido(page).getByRole('definition');
    await comprobarTextoEntero(valores.nth(0), EMAIL_LARGO);
    await comprobarTextoEntero(valores.nth(1), nombre);
    expect(await leerAnchoDocumento(page)).toBeLessThanOrEqual(MOVIL.width);
  });

  test('CA-F01-07.1 (seleccionar): a 320 px, el email y la contraseña de una cuenta de demo se seleccionan enteros, sin caracteres añadidos', async ({
    page,
    api,
  }) => {
    api.cuentasDemo = [{ rol: 'estudiante', email: EMAIL_LARGO, clave: CLAVE }];
    await abrirFormulario(page, api, { vista: INICIO_SESION, ancho: MOVIL.width });
    const valores = contenido(page).getByRole('definition');
    await expect(valores).toHaveCount(2);
    // Control: el email está partido en varias líneas. Si no, no se vería que partirlo añade algo.
    expect((await medirTexto(valores.nth(0))).lineas).toBeGreaterThan(1);

    for (const [posicion, texto] of [EMAIL_LARGO, CLAVE].entries()) {
      await valores.nth(posicion).click({ clickCount: 3 });
      const seleccion = await page.evaluate(() => getSelection()?.toString());
      // El navegador puede añadir un salto al final, porque el triple clic selecciona el bloque entero.
      expect(seleccion?.replace(/\n$/, '')).toBe(texto);
    }
  });
});

test.describe('CA-F10-01.2 y spec §7 · Bibliotecas y estados', () => {
  for (const ancho of [320, 1280]) {
    test(`CA-F10-01.2: a ${ancho} px, cada biblioteca está en su fila y en su propio tejuelo`, async ({
      page,
      api,
    }) => {
      api.bibliotecas = BIBLIOTECAS;
      await page.setViewportSize({ width: ancho, height: 720 });
      await abrir(page, api, ADMINISTRACION);
      const central = biblioteca(page, 'Central');
      const norte = biblioteca(page, 'Norte');
      await expect(norte).toBeVisible();

      const aspecto = await medirAspecto(logotipo(page));
      expect(aspecto).toMatchObject({ fondo: BLANCO, tipoBorde: 'solid', peso: 700 });
      expect(await medirAspecto(central)).toEqual(aspecto);
      expect(await medirAspecto(norte)).toEqual(aspecto);
      expect((await medirCaja(norte)).y).toBeGreaterThanOrEqual((await medirCaja(central)).abajo);
    });
  }

  test('Spec §7, biblioteca con nombre largo: a 320 px, el tejuelo crece y el nombre se lee entero', async ({
    page,
    api,
  }) => {
    const nombre = 'B'.repeat(100);
    api.bibliotecas = [{ id: '5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7a01', nombre }];
    await page.setViewportSize(MOVIL);
    await abrir(page, api, ADMINISTRACION);
    await expect(biblioteca(page, nombre)).toBeVisible();

    await comprobarTextoEntero(biblioteca(page, nombre), nombre);
    expect(await leerAnchoDocumento(page)).toBeLessThanOrEqual(MOVIL.width);
  });

  test('Spec §7, región vacía: con las bibliotecas a la vista, la región de estado sigue en la página y no ocupa sitio', async ({
    page,
    api,
  }) => {
    api.bibliotecas = BIBLIOTECAS;
    const entregar = api.retener('GET /api/administracion/bibliotecas');
    await abrir(page, api, ADMINISTRACION);
    const region = contenido(page).getByRole('status');
    /** Alto del apartado, con la región y sin ella. */
    const medirAltos = () =>
      region.evaluate((elemento) => {
        const apartado = elemento.closest('section');
        if (!apartado || !(elemento instanceof HTMLElement)) throw new Error('falta el apartado');
        const conRegion = apartado.getBoundingClientRect().height;
        elemento.style.display = 'none';
        const sinRegion = apartado.getBoundingClientRect().height;
        elemento.style.display = '';
        return { conRegion, sinRegion };
      });

    await expect(region).toHaveText('Cargando las bibliotecas…');
    const inicial = await region.elementHandle();
    // Control: con texto, la misma medida sí nota lo que ocupa.
    const cargando = await medirAltos();
    expect(cargando.conRegion).toBeGreaterThan(cargando.sinRegion);

    entregar();
    await expect(biblioteca(page, 'Norte')).toBeVisible();
    await expect(region).toHaveText('');
    await expect(region).not.toHaveCSS('display', 'none');
    // El mismo elemento: el lector de pantalla ya lo conoce cuando llega otro texto.
    expect(await region.evaluate((elemento, anterior) => elemento === anterior, inicial)).toBe(
      true,
    );
    const vacia = await medirAltos();
    expect(vacia.conRegion).toBe(vacia.sinRegion);
  });
});

test.describe('D-F10-12 · Botón común y apartados', () => {
  /** Aspecto y tamaño de un botón. */
  const medirBoton = (elemento: Locator) =>
    elemento.evaluate((e) => {
      const estilo = getComputedStyle(e);
      const { width, height } = e.getBoundingClientRect();
      return {
        fondo: estilo.backgroundColor,
        color: estilo.color,
        letra: `${estilo.fontWeight} ${estilo.fontSize} ${estilo.fontFamily}`,
        borde: `${estilo.borderTopWidth} ${estilo.borderTopStyle} ${estilo.borderTopColor}`,
        radio: estilo.borderTopLeftRadius,
        relleno: estilo.padding,
        ancho: width,
        alto: height,
      };
    });

  const SIN_CONEXION: readonly {
    nombre: string;
    ruta: string;
    operacion: 'GET /api/auth/get-session' | 'GET /api/administracion/bibliotecas';
  }[] = [
    { nombre: 'perfil', ruta: '/perfil', operacion: 'GET /api/auth/get-session' },
    {
      nombre: 'administración',
      ruta: '/administracion',
      operacion: 'GET /api/administracion/bibliotecas',
    },
  ];

  for (const { nombre, ruta, operacion } of SIN_CONEXION) {
    test(`D-F10-12, Reintentar: ${nombre} sin conexión, a 320 px: el botón es como el de los formularios y mide al menos 44 px de alto`, async ({
      page,
      api,
    }) => {
      await abrirFormulario(page, api, { vista: REGISTRO, ancho: MOVIL.width });
      const referencia = await medirBoton(boton(page, 'Registrarse'));

      api.tieneSesion = true;
      api.fallar(operacion, 'sin_conexion');
      await page.goto(ruta);
      await expect(boton(page, 'Reintentar')).toBeVisible();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));

      const medido = await medirBoton(boton(page, 'Reintentar'));
      expect(medido).toEqual(referencia);
      expect(medido.alto).toBeGreaterThanOrEqual(44);
    });
  }

  for (const ancho of [320, 1280]) {
    test(`D-F10-12, apartados: a ${ancho} px, cada título del perfil tiene encima al menos el doble de espacio que debajo, también tras una confirmación`, async ({
      page,
      api,
    }) => {
      await abrirFormulario(page, api, { vista: PERFIL, ancho });
      await boton(page, 'Guardar nombre').click();
      await expect(contenido(page).getByText('Nombre guardado', { exact: true })).toBeVisible();

      const espacios = await contenido(page)
        .locator('section')
        .evaluateAll((apartados) =>
          apartados.map((apartado, posicion) => {
            // Lo último que se ve antes: los datos o, después del primer formulario, su confirmación.
            const anterior =
              posicion === 0
                ? apartado.previousElementSibling
                : apartados[posicion - 1]?.querySelector('[role="status"]');
            const titulo = apartado.querySelector('h2');
            const siguiente = titulo?.nextElementSibling;
            if (!anterior || !titulo || !siguiente) throw new Error('falta un elemento');
            const caja = titulo.getBoundingClientRect();
            return {
              titulo: titulo.textContent,
              encima: caja.top - anterior.getBoundingClientRect().bottom,
              debajo: siguiente.getBoundingClientRect().top - caja.bottom,
            };
          }),
        );
      expect(espacios.map(({ titulo }) => titulo)).toEqual([
        'Cambiar el nombre',
        'Cambiar la contraseña',
      ]);
      for (const { encima, debajo } of espacios) {
        expect(debajo).toBeGreaterThan(0);
        expect(encima).toBeGreaterThanOrEqual(debajo * 2);
      }
    });
  }
});

test.describe('RNF-F10-08 · Letra propia', () => {
  for (const ruta of [
    '/',
    '/registro',
    '/iniciar-sesion',
    '/perfil',
    '/administracion',
    '/no-existe',
  ]) {
    test(`CA-RNF-F10-08.1: ${ruta} no hace ninguna petición a otro servidor`, async ({
      page,
      api,
      baseURL,
    }) => {
      api.tieneSesion = ruta === '/perfil' || ruta === '/administracion';
      const peticiones: string[] = [];
      page.on('request', (peticion) => peticiones.push(peticion.url()));

      await page.goto(ruta);
      await expect(page).toHaveURL(ruta);
      await expect(encabezado(page)).toBeVisible();
      // Control: la lista ve las peticiones, también la de la letra.
      await expect.poll(() => peticiones.filter((url) => LETRA_LATINA.test(url))).toHaveLength(1);
      await page.waitForLoadState('networkidle');

      const origen = new URL(baseURL ?? '').origin;
      expect(peticiones.filter((url) => new URL(url).origin !== origen)).toEqual([]);
    });
  }

  test('CA-RNF-F10-08.2: si la letra no se puede descargar, el texto se ve con la del sistema', async ({
    page,
  }) => {
    const sesionCdp = await page.context().newCDPSession(page);
    await sesionCdp.send('DOM.enable');
    await sesionCdp.send('CSS.enable');

    /** Letras con las que Chromium ha pintado de verdad el elemento, y si son descargadas. */
    async function listarLetras(selector: string) {
      const { root } = await sesionCdp.send('DOM.getDocument');
      const { nodeId } = await sesionCdp.send('DOM.querySelector', {
        nodeId: root.nodeId,
        selector,
      });
      const { fonts } = await sesionCdp.send('CSS.getPlatformFontsForNode', { nodeId });
      return fonts.map(({ familyName, isCustomFont }) => ({ familyName, isCustomFont }));
    }

    // Control: sin bloquearla, la misma consulta devuelve la letra descargada.
    await page.goto('/');
    await estaVisible(page);
    for (const selector of ['h1', '[role="status"]']) {
      await expect
        .poll(() => listarLetras(selector))
        .toEqual([{ familyName: expect.stringContaining(NOMBRE_LETRA), isCustomFont: true }]);
    }

    const fallidas: string[] = [];
    page.on('requestfailed', (peticion) => fallidas.push(peticion.url()));
    await page.route('**/*.woff2', (route) => route.abort());
    await page.reload();

    await expect.poll(() => fallidas.filter((url) => LETRA_LATINA.test(url))).toHaveLength(1);
    await estaVisible(page);
    for (const selector of ['h1', '[role="status"]']) {
      const letras = await listarLetras(selector);
      expect(letras).not.toEqual([]);
      expect(letras.filter(({ isCustomFont }) => isCustomFont)).toEqual([]);
    }
    await expect(page.locator('body')).toHaveCSS('font-family', /, system-ui, sans-serif$/);
    // `swap`: el texto se ve desde el primer momento, sin esperar a la descarga.
    const modos = await page.evaluate(() => [...document.fonts].map(({ display }) => display));
    expect(new Set(modos)).toEqual(new Set(['swap']));
  });
});

test.describe('RNF-F10-09 · Rendimiento', () => {
  test('CA-RNF-F10-09.1: el estilo y la letra ocupan como máximo 60 kB comprimidos', () => {
    /** 1 kB = 1000 bytes, la lectura más estricta. */
    const MAXIMO_BYTES = 60_000;
    const carpeta = resolve(import.meta.dirname, '../apps/web/dist/assets');
    const archivos = readdirSync(carpeta).map((nombre) => ({
      nombre,
      contenido: readFileSync(resolve(carpeta, nombre)),
    }));
    const estilos = archivos.filter(({ nombre }) => nombre.endsWith('.css'));
    // Todas menos la de otros idiomas: una letra añadida después también cuenta.
    const letras = archivos.filter(
      ({ nombre }) => /\.woff2?$/.test(nombre) && !LETRA_OTROS_IDIOMAS.test(nombre),
    );

    // Control: se ha medido lo que se quería medir.
    expect(estilos).not.toEqual([]);
    expect(letras.filter(({ nombre }) => LETRA_LATINA.test(nombre))).toHaveLength(1);
    expect([...estilos, ...letras].filter(({ contenido }) => contenido.length === 0)).toEqual([]);

    // Un .woff2 ya está comprimido.
    const bytes =
      estilos.reduce((suma, { contenido }) => suma + gzipSync(contenido).length, 0) +
      letras.reduce((suma, { contenido }) => suma + contenido.length, 0);
    expect(bytes).toBeLessThanOrEqual(MAXIMO_BYTES);
  });
});

test.describe('RNF-F10-06 · Movimiento', () => {
  // Solo los enlaces, lo único que cambia de estado en base.css. Uno del contenido: los de la cabecera tienen sus propios
  // colores (D-F10-07).
  test('CA-RNF-F10-06.1: con movimiento reducido, un enlace cambia de color al instante', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/no-existe');
    await expect(encabezado(page)).toHaveText('Página no encontrada');
    const enlace = page.getByRole('main').getByRole('link', { name: 'Ir a la página de inicio' });
    await expect(enlace).toHaveCSS('color', 'rgb(28, 90, 69)');
    await expect(enlace).toHaveCSS('transition-duration', '0s');

    await enlace.hover();
    await expect(enlace).toHaveCSS('color', 'rgb(20, 63, 49)');
    // El subrayado se conserva: el enlace no se distingue solo por el color (D-F10-03).
    await expect(enlace).toHaveCSS('text-decoration-line', 'underline');

    // Control: sin la preferencia, el mismo enlace sí tiene transición.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(enlace).toHaveCSS('transition-duration', '0.12s');
  });
});
