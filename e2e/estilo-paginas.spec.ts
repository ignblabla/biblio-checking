import { type Locator, type Page, expect } from '@playwright/test';
import { ApiSimulada, test } from './api-simulada.ts';
import { encabezado, navegacion } from './cuentas-de-prueba.ts';
import {
  describir,
  ENLACES_EN_FRASE,
  type EstadoPagina,
  ESTADOS,
  esperarPagina,
  type Pagina,
  PAGINAS,
} from './estados.ts';

// Recorridos de toda la web (F10): anchos, tamaños, foco y movimiento en cada página y estado. Lo propio de cada componente
// está en estilo.spec.ts.

// Cada test recorre toda la web: en paralelo, y con más tiempo que el normal para la CI.
test.describe.configure({ mode: 'parallel', timeout: 120_000 });

/** Escritas aquí, y no sacadas de estados.ts: si allí faltara una página, los recorridos fallan. */
const RUTA_BIBLIOTECA = '/administracion/bibliotecas/5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7a01';
const RUTA_SALA = `${RUTA_BIBLIOTECA}/salas/5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7b01`;
const RUTA_HORARIO = `${RUTA_BIBLIOTECA}/horario`;
const RUTAS = [
  '/',
  '/registro',
  '/iniciar-sesion',
  '/perfil',
  '/administracion',
  RUTA_BIBLIOTECA,
  RUTA_HORARIO,
  RUTA_SALA,
  '/no-existe',
];

/** La página de inicio no está en ESTADOS. Su texto llega después que la sesión. */
const INICIO: readonly EstadoPagina[] = PAGINAS.filter(({ ruta }) => ruta === '/').map(
  (pagina) => ({
    ...pagina,
    esperar: async (page) => {
      await pagina.esperar(page);
      await expect(page.getByRole('status')).toHaveText('Sistema operativo');
    },
  }),
);
const RECORRIDO = { estados: [...INICIO, ...ESTADOS], total: 55 };

/**
 * El mismo recorrido, en partes, para los tests que pasan por cada control: enteros se acercaban al límite de tiempo. Cada
 * estado entra en una parte por cómo empieza su nombre. `rutas`: donde terminan sus estados.
 */
const PARTES = [
  {
    parte: 'las páginas sin sesión',
    patron: /^(inicio|registro|página)/,
    total: 10,
    rutas: ['/', '/registro', '/iniciar-sesion', '/no-existe'],
  },
  {
    parte: 'el perfil y la administración',
    patron: /^(perfil|administración)/,
    total: 10,
    rutas: ['/perfil', '/administracion'],
  },
  { parte: 'la biblioteca', patron: /^biblioteca/, total: 11, rutas: [RUTA_BIBLIOTECA] },
  { parte: 'el horario', patron: /^horario/, total: 7, rutas: [RUTA_HORARIO] },
  { parte: 'la sala con más puestos', patron: /^sala con filas/, total: 1, rutas: [RUTA_SALA] },
  {
    parte: 'los demás estados de la sala',
    patron: /^sala (?!con filas|con el cuadro)/,
    total: 10,
    rutas: [RUTA_SALA],
  },
  { parte: 'los cuadros de la sala', patron: /^sala con el cuadro/, total: 6, rutas: [RUTA_SALA] },
].map((datos) => ({
  ...datos,
  estados: RECORRIDO.estados.filter(({ nombre }) => datos.patron.test(nombre)),
}));

test('CA-RNF-F10-03.1, CA-RNF-F10-05.1, CA-RNF-F10-06.1: las partes del recorrido suman todos los estados, sin que falte ni se repita ninguno', () => {
  const listarRepartidos = (nombres: readonly string[]) =>
    PARTES.flatMap(({ patron }) => nombres.filter((nombre) => patron.test(nombre))).sort();
  const nombres = RECORRIDO.estados.map(({ nombre }) => nombre).sort();

  expect(nombres).toHaveLength(RECORRIDO.total);
  expect(new Set(nombres).size).toBe(RECORRIDO.total);
  expect(listarRepartidos(nombres)).toEqual(nombres);
  expect(PARTES.flatMap(({ estados }) => estados)).toHaveLength(RECORRIDO.total);
  expect(PARTES.reduce((suma, { total }) => suma + total, 0)).toBe(RECORRIDO.total);
  expect(new Set(PARTES.flatMap(({ rutas }) => rutas))).toEqual(new Set(RUTAS));

  // Control: un estado que no entra en ninguna parte falta en el reparto, y la comparación de arriba fallaría.
  expect(listarRepartidos([...nombres, 'reserva nueva'])).toEqual(nombres);
});

/** Todo lo que se puede pulsar o rellenar. */
const CONTROLES = 'a[href], button, input, select, textarea, summary, [tabindex="0"]';

/**
 * Cuadro modal abierto. Si lo hay, se mide solo él: lo de detrás queda tapado y no se puede usar, y ya se mide en su propio
 * estado (T-F02-10).
 */
const CUADRO = 'dialog[open]';

type Medicion = {
  /** Lo que se ha medido: vacío, el recorrido no probaría nada. */
  medidos: readonly string[];
  problemas: readonly string[];
};

/** Visita cada estado con una API simulada nueva, reúne los problemas de todos y comprueba que no se ha saltado ninguno. */
async function recorrer<Estado extends EstadoPagina>(
  page: Page,
  {
    estados,
    total,
    rutas = RUTAS,
  }: { estados: readonly Estado[]; total: number; rutas?: readonly string[] },
  medir: (estado: Estado) => Promise<Medicion>,
): Promise<void> {
  const rutasVisitadas = new Set<string>();
  const sinMedir: string[] = [];
  const problemas: string[] = [];
  let visitados = 0;

  for (const estado of estados) {
    await test.step(estado.nombre, async () => {
      const api = new ApiSimulada();
      // La última ruta registrada tiene prioridad: esta API sustituye a la del estado anterior.
      await page.route('**/api/**', (route) => api.responder(route));
      estado.preparar(api);

      const medicion = await medir(estado);
      // El estado no ha cambiado mientras se medía.
      await estado.esperar(page);
      expect(api.noPrevistas).toEqual([]);

      visitados += 1;
      rutasVisitadas.add(new URL(page.url()).pathname);
      if (medicion.medidos.length === 0) sinMedir.push(estado.nombre);
      problemas.push(...medicion.problemas.map((problema) => `${estado.nombre} · ${problema}`));
    });
  }

  expect(visitados).toBe(total);
  expect(rutasVisitadas).toEqual(new Set(rutas));
  expect(sinMedir).toEqual([]);
  expect(problemas, `${problemas.length} problemas. El primero: ${problemas[0]}`).toEqual([]);
}

/** Espera a la letra: si llegara entre dos medidas, movería el texto. */
const esperarLetra = (page: Page) =>
  page.evaluate(() => document.fonts.ready.then(() => undefined));

async function abrirEstado(page: Page, { ruta, actuar, esperar }: EstadoPagina): Promise<void> {
  await page.goto(ruta);
  await actuar?.(page);
  await esperar(page);
  await esperarLetra(page);
}

/** Controles que se ven, en el orden del documento. El email oculto del perfil no cuenta. */
async function listarControles(page: Page): Promise<Locator[]> {
  const visibles: Locator[] = [];
  const tieneCuadro = (await page.locator(CUADRO).count()) > 0;
  const lugar = page.locator(tieneCuadro ? CUADRO : 'body');
  for (const control of await lugar.locator(CONTROLES).all()) {
    if (await control.isVisible()) visibles.push(control);
  }
  return visibles;
}

const estaEnfocado = (elemento: Locator) => elemento.evaluate((e) => e === document.activeElement);

// --- Anchos -----------------------------------------------------------------------------------------------------------

/**
 * Mide cada elemento con texto propio o que recibe el foco. No basta con el ancho del documento: lo que se sale por la
 * izquierda, o queda recortado, no lo ensancha.
 */
const revisarAnchos = (page: Page, ancho: number): Promise<Medicion> =>
  page.evaluate(
    ({ ancho, selector, selectorCuadro }) => {
      const lugar = document.querySelector(selectorCuadro) ?? document.body;
      /** Por el redondeo del navegador. */
      const MARGEN = 0.5;
      const problemas = new Set<string>();
      const piezas: { elemento: Element; nombre: string; cajas: DOMRect[] }[] = [];

      const anchoDocumento = document.documentElement.scrollWidth;
      if (anchoDocumento > ancho) problemas.add(`el documento mide ${anchoDocumento} px de ancho`);

      for (const elemento of lugar.querySelectorAll('*')) {
        if (getComputedStyle(elemento).visibility !== 'visible') continue;
        // Cada línea del texto propio, sin el de sus hijos. Lo que no se pinta no tiene cajas.
        const textos = [...elemento.childNodes].filter(
          (nodo) => nodo.nodeType === Node.TEXT_NODE && (nodo.textContent ?? '').trim() !== '',
        );
        const lineas = textos.flatMap((texto) => {
          const rango = document.createRange();
          rango.selectNodeContents(texto);
          return [...rango.getClientRects()];
        });
        const cajas = [
          ...lineas,
          ...(elemento.matches(selector) ? elemento.getClientRects() : []),
        ].filter(({ width, height }) => width > 0 && height > 0);
        if (cajas.length === 0) continue;

        const texto = (elemento.textContent ?? '').slice(0, 40);
        const nombre = `${elemento.tagName} "${texto || (elemento.getAttribute('name') ?? '')}"`;
        piezas.push({ elemento, nombre, cajas });

        if (cajas.some(({ left, right }) => left < -MARGEN || right > ancho + MARGEN)) {
          problemas.add(`${nombre}: se sale de la pantalla`);
        }
        const propia = elemento.getBoundingClientRect();
        if (
          propia.width > 0 &&
          lineas.some(
            ({ left, right }) => left < propia.left - MARGEN || right > propia.right + MARGEN,
          )
        ) {
          problemas.add(`${nombre}: el texto se sale de su caja`);
        }
        for (let caja: Element | null = elemento; caja !== null; caja = caja.parentElement) {
          const { overflowX, overflowY, clipPath } = getComputedStyle(caja);
          if (overflowX === 'visible' && overflowY === 'visible' && clipPath === 'none') continue;
          const limite = caja.getBoundingClientRect();
          // En vertical, a lo que no cabe en un cuadro se llega desplazándolo, como en la página.
          const seDesplaza = caja.matches(selectorCuadro) && overflowY === 'auto';
          const estaCortado = cajas.some(
            ({ left, top, right, bottom }) =>
              left < limite.left - MARGEN ||
              right > limite.right + MARGEN ||
              (!seDesplaza && (top < limite.top - MARGEN || bottom > limite.bottom + MARGEN)),
          );
          if (estaCortado) problemas.add(`${nombre}: queda cortado por ${caja.tagName}`);
        }
      }

      for (const [posicion, una] of piezas.entries()) {
        for (const otra of piezas.slice(posicion + 1)) {
          if (una.elemento.contains(otra.elemento)) continue;
          const seSuperponen = una.cajas.some((a) =>
            otra.cajas.some(
              (b) =>
                Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1,
            ),
          );
          if (seSuperponen) problemas.add(`${una.nombre} y ${otra.nombre}: se superponen`);
        }
      }
      return { medidos: piezas.map(({ nombre }) => nombre), problemas: [...problemas] };
    },
    { ancho, selector: CONTROLES, selectorCuadro: CUADRO },
  );

test.describe('RNF-F10-04 · Adaptación', () => {
  for (const ancho of [320, 768, 1280]) {
    test(`CA-RNF-F10-04.1: a ${ancho} px, ninguna página se desplaza en horizontal, y ningún texto ni control se sale, se corta o se superpone`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: ancho, height: 720 });
      await recorrer(page, RECORRIDO, async (estado) => {
        await abrirEstado(page, estado);
        return revisarAnchos(page, ancho);
      });
    });
  }

  /** El doble de los 16 px normales. */
  const LETRA_AUMENTADA = 32;

  for (const ancho of [320, 390]) {
    test(`CA-RNF-F10-04.1: con la letra del navegador al 200 %, a ${ancho} px, ninguna página se desplaza en horizontal, y ningún texto ni control se sale, se corta o se superpone`, async ({
      page,
    }) => {
      // El ajuste del navegador, no CSS en la página: así también cambia el corte de 48rem (C-07).
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: LETRA_AUMENTADA } });
      await page.setViewportSize({ width: ancho, height: 720 });
      await recorrer(page, RECORRIDO, async (estado) => {
        await abrirEstado(page, estado);
        const letra = await page.evaluate(
          () => getComputedStyle(document.documentElement).fontSize,
        );
        expect(letra).toBe(`${LETRA_AUMENTADA}px`);
        return revisarAnchos(page, ancho);
      });
    });
  }
});

// --- Tamaños ----------------------------------------------------------------------------------------------------------

test.describe('RNF-F10-05 · Tamaño para tocar', () => {
  const MINIMO_CONTROL = 44;
  /** Enlaces sueltos: alto y ancho (D-F01-13). */
  const MINIMO_ENLACE = 24;

  for (const recorrido of PARTES) {
    test(`CA-RNF-F10-05.1: a 320 px, en ${recorrido.parte}, los botones, los campos y los enlaces de la navegación miden al menos 44 px de alto, y los enlaces sueltos, 24 × 24`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      /** Los únicos sin mínimo son los de ENLACES_EN_FRASE (C-09): un enlace nuevo no queda exento. */
      const exentos = new Set<string>();

      await recorrer(page, recorrido, async (estado) => {
        await abrirEstado(page, estado);
        const medidos: string[] = [];
        const problemas: string[] = [];
        for (const control of await listarControles(page)) {
          const nombre = await control.evaluate(describir);
          const { ancho, alto, esEnlaceSuelto } = await control.evaluate((e) => {
            const { width, height } = e.getBoundingClientRect();
            return {
              ancho: width,
              alto: height,
              esEnlaceSuelto: e.tagName === 'A' && e.closest('nav') === null,
            };
          });
          if (esEnlaceSuelto && ENLACES_EN_FRASE.includes(nombre)) {
            exentos.add(nombre);
            continue;
          }
          medidos.push(nombre);
          const cumple = esEnlaceSuelto
            ? alto >= MINIMO_ENLACE && ancho >= MINIMO_ENLACE
            : alto >= MINIMO_CONTROL;
          if (!cumple) {
            problemas.push(`${nombre}: ${ancho.toFixed(1)} × ${alto.toFixed(1)} px (ancho × alto)`);
          }
        }
        return { medidos, problemas };
      });

      // Ninguna exención sobra. Los dos enlaces están en el registro y en el inicio de sesión, y en ninguna otra parte.
      const esperados = recorrido.rutas.includes('/registro') ? ENLACES_EN_FRASE : [];
      expect(exentos).toEqual(new Set(esperados));
    });
  }
});

// --- Foco -------------------------------------------------------------------------------------------------------------

/**
 * Busca el contorno en los píxeles de una captura: así cuenta lo que se ve, aunque otro elemento lo corte o lo tape. La
 * captura no desplaza la página: es la posición en la que la deja el navegador al enfocar.
 */
async function revisarContorno(page: Page, elemento: Locator): Promise<string[]> {
  const captura = (await page.screenshot({ scale: 'css' })).toString('base64');
  return elemento.evaluate(async (e, imagenBase64) => {
    const GROSOR_MINIMO = 2;
    const CONTRASTE_MINIMO = 3;
    /** Píxeles que se miran hacia fuera desde cada borde. */
    const ALCANCE = 8;
    type Color = readonly [number, number, number];

    const bytes = Uint8Array.from(atob(imagenBase64), (letra) => letra.charCodeAt(0));
    const imagen = await createImageBitmap(new Blob([bytes]));
    const lienzo = new OffscreenCanvas(imagen.width, imagen.height).getContext('2d');
    if (lienzo === null) throw new Error('no se puede leer la captura');
    lienzo.drawImage(imagen, 0, 0);
    const { data } = lienzo.getImageData(0, 0, imagen.width, imagen.height);

    /** `undefined`: fuera de la ventana. */
    const leerPixel = (x: number, y: number): Color | undefined => {
      if (x < 0 || y < 0 || x >= imagen.width || y >= imagen.height) return undefined;
      const inicio = (y * imagen.width + x) * 4;
      return [data[inicio] ?? 0, data[inicio + 1] ?? 0, data[inicio + 2] ?? 0];
    };
    const [rojo = 0, verde = 0, azul = 0] = (
      getComputedStyle(e).outlineColor.match(/[\d.]+/g) ?? []
    ).map(Number);
    const contorno: Color = [rojo, verde, azul];
    const esContorno = (color: Color | undefined) =>
      color !== undefined && color.every((valor, i) => Math.abs(valor - (contorno[i] ?? 0)) <= 16);
    const calcularLuminancia = (color: Color) => {
      const [r = 0, g = 0, b = 0] = color.map((valor) => {
        const v = valor / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };

    const caja = e.getBoundingClientRect();
    const izquierda = Math.round(caja.left);
    const arriba = Math.round(caja.top);
    const derecha = Math.round(caja.right);
    const abajo = Math.round(caja.bottom);
    /** `leer`: el punto `i` del lado, a `d` píxeles del elemento. */
    const lados: {
      lado: string;
      desde: number;
      hasta: number;
      leer: (i: number, d: number) => Color | undefined;
    }[] = [
      {
        lado: 'arriba',
        desde: izquierda,
        hasta: derecha,
        leer: (i, d) => leerPixel(i, arriba - 1 - d),
      },
      { lado: 'abajo', desde: izquierda, hasta: derecha, leer: (i, d) => leerPixel(i, abajo + d) },
      {
        lado: 'izquierda',
        desde: arriba,
        hasta: abajo,
        leer: (i, d) => leerPixel(izquierda - 1 - d, i),
      },
      { lado: 'derecha', desde: arriba, hasta: abajo, leer: (i, d) => leerPixel(derecha + d, i) },
    ];

    const problemas: string[] = [];
    /** Color justo por fuera del contorno, y cuántas veces aparece. */
    const fondos = new Map<string, { color: Color; veces: number }>();
    for (const { lado, desde, hasta, leer } of lados) {
      let revisados = 0;
      let incompletos = 0;
      for (let i = desde + 1; i < hasta - 1; i += 2) {
        revisados += 1;
        const pixeles = Array.from({ length: ALCANCE }, (_, d) => leer(i, d));
        const inicio = pixeles.findIndex(esContorno);
        const resto = inicio === -1 ? [] : pixeles.slice(inicio);
        const fin = resto.findIndex((color) => !esContorno(color));
        const grosor = fin === -1 ? resto.length : fin;
        if (grosor < GROSOR_MINIMO) incompletos += 1;
        const fondo = fin === -1 ? undefined : resto[fin];
        if (fondo !== undefined) {
          const clave = fondo.join();
          fondos.set(clave, { color: fondo, veces: (fondos.get(clave)?.veces ?? 0) + 1 });
        }
      }
      if (revisados === 0 || incompletos > 0) {
        problemas.push(`${lado}, sin 2 px de contorno en ${incompletos} de ${revisados} puntos`);
      }
    }
    if (problemas.length > 0) return problemas;

    const [masVisto] = [...fondos.values()].sort((a, b) => b.veces - a.veces);
    if (masVisto === undefined) return ['el contorno no se distingue de lo que tiene detrás'];
    const [clara = 0, oscura = 0] = [contorno, masVisto.color]
      .map(calcularLuminancia)
      .sort((a, b) => b - a);
    const contraste = (clara + 0.05) / (oscura + 0.05);
    return contraste < CONTRASTE_MINIMO ? [`contraste del contorno: ${contraste.toFixed(1)}`] : [];
  }, captura);
}

/**
 * El siguiente tabulador irá al primer control de la página, o del cuadro abierto, o, hacia atrás, al último, también
 * después de enviar un formulario. El navegador recuerda el sitio de un elemento enfocado aunque se retire.
 */
const irAlExtremo = (page: Page, extremo: 'principio' | 'final') =>
  page.evaluate(
    ({ lugar, selectorCuadro }) => {
      const contenedor = document.querySelector(selectorCuadro) ?? document.body;
      const marca = document.createElement('span');
      marca.tabIndex = -1;
      if (lugar === 'principio') contenedor.prepend(marca);
      else contenedor.append(marca);
      marca.focus();
      marca.remove();
    },
    { lugar: extremo, selectorCuadro: CUADRO },
  );

/** Pasa por todos los controles con el tabulador, en su orden o hacia atrás, y revisa el contorno de cada uno. */
async function revisarParadas(page: Page, tecla: 'Tab' | 'Shift+Tab'): Promise<Medicion> {
  const controles = await listarControles(page);
  if (tecla === 'Shift+Tab') controles.reverse();
  const medidos: string[] = [];
  const problemas: string[] = [];
  await irAlExtremo(page, tecla === 'Tab' ? 'principio' : 'final');

  for (const control of controles) {
    await page.keyboard.press(tecla);
    const nombre = await control.evaluate(describir);
    if (!(await estaEnfocado(control))) {
      return { medidos, problemas: [...problemas, `${nombre}: el tabulador no llega en su orden`] };
    }
    medidos.push(nombre);
    const fallos = await revisarContorno(page, control);
    problemas.push(...fallos.map((fallo) => `${nombre}: ${fallo}`));
  }

  // No queda ninguna parada sin medir: el foco sale de la página o vuelve a la primera del recorrido.
  await page.keyboard.press(tecla);
  const enfocado = page.locator(':focus');
  const [primero] = controles;
  if ((await enfocado.count()) > 0 && !(primero && (await estaEnfocado(primero)))) {
    problemas.push(`${await enfocado.evaluate(describir)}: parada no prevista`);
  }
  return { medidos, problemas };
}

/** Llega a la página con el tabulador e Intro, sin ratón. Sin enlace propio, volviendo con Atrás. */
async function navegarConTeclado(page: Page, pagina: Pagina): Promise<void> {
  const { ruta, enlace } = pagina;
  if (enlace === undefined) {
    await page.goto(ruta);
    await esperarPagina(page, pagina);
  } else {
    await page.goto(ruta === '/' ? '/registro' : '/');
  }
  const destino = navegacion(page).getByRole('link', { name: enlace ?? 'Inicio' });
  await expect(destino).toBeVisible();
  // El máximo solo evita un bucle sin fin: si no llega, falla la espera de la página.
  for (let pulsaciones = 0; pulsaciones < 10; pulsaciones += 1) {
    await page.keyboard.press('Tab');
    if (await estaEnfocado(destino)) break;
  }
  await page.keyboard.press('Enter');
  if (enlace === undefined) {
    await expect(page).toHaveTitle('SitioLibre');
    await page.goBack();
  }
  await esperarPagina(page, pagina);
  await expect(encabezado(page)).toBeFocused();
  await esperarLetra(page);
}

test.describe('RNF-F10-03 · Foco visible', () => {
  for (const tamano of [
    { width: 320, height: 568 },
    { width: 1280, height: 720 },
  ]) {
    for (const recorrido of PARTES) {
      test(`CA-RNF-F10-03.1: a ${tamano.width} px, en ${recorrido.parte}, cada parada del tabulador muestra su contorno entero, de 2 px o más`, async ({
        page,
      }) => {
        await page.setViewportSize(tamano);
        await recorrer(page, recorrido, async (estado) => {
          await abrirEstado(page, estado);
          return revisarParadas(page, 'Tab');
        });
      });
    }

    // Hacia atrás, el borde de la ventana que puede cortar el contorno es el de arriba. Bastan las páginas largas: sin
    // `scroll-padding-block`, lo corta en "perfil" a 320 px y en "perfil con errores" a 1280.
    test(`CA-RNF-F10-03.1: hacia atrás a ${tamano.width} px, en el perfil y en el registro con errores, cada parada muestra su contorno entero`, async ({
      page,
    }) => {
      await page.setViewportSize(tamano);
      const nombres = [
        'registro con errores en los tres campos',
        'perfil',
        'perfil con errores en los dos formularios',
      ];
      const recorrido = {
        estados: ESTADOS.filter(({ nombre }) => nombres.includes(nombre)),
        total: nombres.length,
        rutas: ['/registro', '/perfil'],
      };
      await recorrer(page, recorrido, async (estado) => {
        await abrirEstado(page, estado);
        return revisarParadas(page, 'Shift+Tab');
      });
    });
  }

  test('CA-RNF-F10-03.1: al navegar con el teclado, el encabezado de cada página muestra su contorno entero', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await recorrer(page, { estados: PAGINAS, total: 13 }, async (pagina) => {
      await navegarConTeclado(page, pagina);
      const fallos = await revisarContorno(page, encabezado(page));
      return { medidos: [pagina.titulo], problemas: fallos.map((fallo) => `encabezado: ${fallo}`) };
    });
  });
});

// --- Movimiento -------------------------------------------------------------------------------------------------------

/** Cuánto dura el cambio más largo de cada elemento, con su espera, y de sus `::before` y `::after`. */
const medirMovimiento = (page: Page) =>
  page.evaluate(() => {
    const leerMs = (lista: string) =>
      lista.split(', ').map((valor) => Math.round((parseFloat(valor) || 0) * 1000));
    const calcularMaximo = (duraciones: number[], esperas: number[], veces: number[]) =>
      Math.max(
        ...duraciones.map((duracion, i) => {
          const repeticiones = veces[i % veces.length] ?? 1;
          const total = duracion === 0 ? 0 : duracion * repeticiones;
          return total + (esperas[i % esperas.length] ?? 0);
        }),
      );
    return [...document.querySelectorAll('*')].flatMap((elemento) =>
      [undefined, '::before', '::after'].map((pseudo) => {
        const estilo = getComputedStyle(elemento, pseudo);
        const transicion = calcularMaximo(
          leerMs(estilo.transitionDuration),
          leerMs(estilo.transitionDelay),
          [1],
        );
        const animacion =
          estilo.animationName === 'none'
            ? 0
            : calcularMaximo(
                leerMs(estilo.animationDuration),
                leerMs(estilo.animationDelay),
                estilo.animationIterationCount
                  .split(', ')
                  .map((veces) => (veces === 'infinite' ? Infinity : Number(veces))),
              );
        const texto = (elemento.textContent ?? '').slice(0, 30);
        return {
          nombre: `${elemento.tagName}${pseudo ?? ''} "${texto}"`,
          ms: Math.max(transicion, animacion),
        };
      }),
    );
  });

test.describe('RNF-F10-06 · Movimiento', () => {
  /** En reposo, y con cada control enfocado y con el ratón encima: una transición puede existir solo en ese estado. */
  async function medirEnCadaEstado(page: Page) {
    const medidas = await medirMovimiento(page);
    for (const control of await listarControles(page)) {
      await control.hover();
      await control.focus();
      medidas.push(...(await medirMovimiento(page)));
    }
    return medidas;
  }

  function listarProblemas(medidas: readonly { nombre: string; ms: number }[], maximo: number) {
    const largas = medidas.filter(({ ms }) => ms > maximo);
    return [...new Set(largas.map(({ nombre, ms }) => `${nombre}: ${ms} ms`))];
  }

  for (const recorrido of PARTES) {
    test(`CA-RNF-F10-06.1: con movimiento reducido, en ${recorrido.parte}, ningún elemento tiene transiciones ni animaciones`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await recorrer(page, recorrido, async (estado) => {
        await abrirEstado(page, estado);
        const medidas = await medirEnCadaEstado(page);
        return {
          medidos: medidas.map(({ nombre }) => nombre),
          problemas: listarProblemas(medidas, 0),
        };
      });
    });

    test(`RNF-F10-06: sin esa preferencia, en ${recorrido.parte}, ningún cambio dura más de 200 ms, y en cada página hay alguno`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await recorrer(page, recorrido, async (estado) => {
        await abrirEstado(page, estado);
        const medidas = await medirEnCadaEstado(page);
        return {
          // Control: solo cuentan los que duran algo. Si no hubiera ninguno, el test anterior no probaría nada.
          medidos: medidas.filter(({ ms }) => ms > 0).map(({ nombre }) => nombre),
          problemas: listarProblemas(medidas, 200),
        };
      });
    });
  }
});
