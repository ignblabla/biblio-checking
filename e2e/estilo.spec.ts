import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { type Locator, type Page, expect } from '@playwright/test';
import { type ApiSimulada, test, USUARIO } from './api-simulada.ts';
import { comprobarAxe } from './axe.ts';
import {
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

test.describe('RF-F10-01 · Tejuelo', () => {
  for (const vista of [...CON_ENLACE, NO_EXISTE]) {
    test(`CA-F10-01.1: ${vista.ruta} muestra "SitioLibre" en un tejuelo, que no es un enlace ni un encabezado`, async ({
      page,
      api,
    }) => {
      await abrir(page, api, vista);

      await expect(logotipo(page)).toBeVisible();
      const estilo = await logotipo(page).evaluate((elemento) => {
        const { backgroundColor, borderTopStyle, borderTopWidth, fontWeight } =
          getComputedStyle(elemento);
        return {
          fondo: backgroundColor,
          tipoBorde: borderTopStyle,
          borde: parseFloat(borderTopWidth),
          peso: Number(fontWeight),
        };
      });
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
