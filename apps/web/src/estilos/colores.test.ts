import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

// Se lee del disco: en Vitest, importar un .css (también con `?raw`) no devuelve su contenido, y el test no buscaría nada.

const RUTA_WEB = join(import.meta.dirname, '../..');
const VARIABLES = 'src/estilos/variables.css';
/** Los valores se definen en el primero; el segundo es este archivo, que contiene los ejemplos. */
const EXCLUIDOS = [VARIABLES, 'src/estilos/colores.test.ts'];

/** Los 148 nombres de color de CSS. Los de sistema (`CanvasText`), `currentColor` y `transparent` se admiten (D-F10-02). */
const NOMBRES = `
  aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood
  cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray
  darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen
  darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue
  firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew
  hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan
  lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray
  lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue
  mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred
  midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid
  palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple
  rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue
  slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow
  yellowgreen`
  .trim()
  .split(/\s+/)
  .join('|');

/** `%23` es `#` dentro de un SVG incrustado en una URL. */
const CODIGOS = [
  /(?:#|%23)(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?![\w-])/gi,
  /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark|device-cmyk)\(/gi,
];
const NOMBRES_EN_CSS = [new RegExp(`(?<![\\w.#-])(?:${NOMBRES})(?![\\w-])`, 'gi')];
/** Un texto que solo es el nombre, o el valor de una propiedad de estilo. "Error de red" no es ninguna de las dos cosas. */
const NOMBRES_EN_CODIGO = [
  new RegExp(`(['"\`])\\s*(?:${NOMBRES})\\s*\\1`, 'gi'),
  new RegExp(
    `(?:color|background|border|outline|fill|stroke|shadow)[\\w-]*['"]?\\s*[:=][^;}\\n]*?(?<![\\w-])(?:${NOMBRES})(?![\\w-])`,
    'gi',
  ),
];

/** Colores escritos en un archivo, como `archivo:línea valor`. Los comentarios de CSS no cuentan. */
function buscarColores(archivo: string, contenido: string): string[] {
  const esCss = archivo.endsWith('.css');
  // Se sustituyen por espacios, y no se quitan, para conservar los números de línea.
  const texto = esCss
    ? contenido.replace(/\/\*[\s\S]*?\*\//g, (comentario) => comentario.replace(/[^\n]/g, ' '))
    : contenido;
  return [...CODIGOS, ...(esCss ? NOMBRES_EN_CSS : NOMBRES_EN_CODIGO)].flatMap((expresion) =>
    [...texto.matchAll(expresion)].map(
      ({ 0: valor, index }) =>
        `${archivo}:${texto.slice(0, index).split('\n').length} ${valor.toLowerCase()}`,
    ),
  );
}

function leer(archivo: string): string {
  return readFileSync(join(RUTA_WEB, archivo), 'utf8');
}

/** Rutas relativas a `apps/web`, con `/`. */
function listarArchivos(): string[] {
  const deSrc = readdirSync(join(RUTA_WEB, 'src'), { recursive: true, encoding: 'utf8' })
    .filter((archivo) => /\.(?:css|tsx?)$/.test(archivo))
    .map((archivo) =>
      relative(RUTA_WEB, join(RUTA_WEB, 'src', archivo))
        .split(sep)
        .join('/'),
    );
  return [...deSrc, 'index.html'].filter((archivo) => !EXCLUIDOS.includes(archivo));
}

describe('RNF-F10-07 · Un solo origen del estilo', () => {
  it('CA-RNF-F10-07.1: no hay valores de color fuera de variables.css', () => {
    const archivos = listarArchivos().map((archivo) => ({ archivo, contenido: leer(archivo) }));

    // Se ha leído lo que se quería leer.
    expect(archivos.map(({ archivo }) => archivo)).toEqual(
      expect.arrayContaining([
        'index.html',
        'src/main.tsx',
        'src/componentes/Formulario.tsx',
        'src/estilos/base.css',
      ]),
    );
    expect(archivos.filter(({ contenido }) => contenido.trim() === '')).toEqual([]);

    expect(archivos.flatMap(({ archivo, contenido }) => buscarColores(archivo, contenido))).toEqual(
      [],
    );
  });

  it('CA-RNF-F10-07.1 (control): la misma búsqueda encuentra en variables.css los colores de la spec §4', () => {
    const encontrados = buscarColores(VARIABLES, leer(VARIABLES)).map(
      (hallazgo) => hallazgo.split(' ')[1],
    );

    expect(encontrados).toEqual(
      expect.arrayContaining(['#17211e', '#4f5b57', '#1c5a45', '#76827d', '#a3262a', '#f1f4f3']),
    );
  });

  it.each([
    ['a.css', 'a { color: #FFF }'],
    ['a.css', 'a { color: #17211e80 }'],
    ['a.css', 'a { color: rgb(0 0 0) }'],
    ['a.css', 'a { color: hsl(1 2% 3%) }'],
    ['a.css', 'a { color: oklch(0.5 0.1 20) }'],
    ['a.css', 'a { border: 1px solid white }'],
    ['a.css', 'a { background: url("data:image/svg+xml,%23fff") }'],
    ['a.tsx', "<p style={{ color: 'white' }} />"],
    ['a.tsx', "<p style={{ border: '1px solid white' }} />"],
    ['a.tsx', '<path fill="white" />'],
    ['a.ts', "const BLANCO = 'white';"],
    ['a.html', '<body style="color: white">'],
  ])('CA-RNF-F10-07.1: en %s detecta %s', (archivo, contenido) => {
    expect(buscarColores(archivo, contenido)).not.toEqual([]);
  });

  it.each([
    ['a.css', '/* la red, RF-F10-01, #fff */ a { color: var(--color-texto) }'],
    ['a.css', 'a { color: currentColor; background: transparent; border-color: CanvasText }'],
    ['a.css', '.white { color: inherit }'],
    ['a.css', 'a { color: var(--color-white) }'],
    ['a.tsx', '// RF-F10-01 y CA-RNF-F10-07.1'],
    ['a.ts', "const CASO = 'la red falla';"],
    ['a.ts', "document.querySelector('#raiz');"],
    ['a.ts', "const RUTA = '/perfil#datos';"],
  ])('CA-RNF-F10-07.1: en %s deja pasar %s', (archivo, contenido) => {
    expect(buscarColores(archivo, contenido)).toEqual([]);
  });

  it('RNF-F10-07: variables.css declara color-scheme: light', () => {
    expect(leer(VARIABLES)).toMatch(/^\s*color-scheme: light;$/m);
  });
});
