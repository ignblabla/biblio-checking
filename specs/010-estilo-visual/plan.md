# F10 · Diseño visual — Plan técnico

> Estado: **v0.10** · Fecha: 2026-12-25 (v0.1; v0.2: precisiones de T-F10-02 en D-F10-02, D-F10-03, D-F10-05 y D-F10-07; v0.3: página actual, alineación y aviso de la cabecera en D-F10-07; v0.4: campo erróneo en D-F10-08 y ratón en D-F10-09; v0.5: alineación, medidas y resumen en D-F10-08; v0.6: filas, botón común y apartados en D-F10-12; v0.7: archivos de los E2E en §2; v0.8: espacio al desplazar en D-F10-09; v0.9: títulos con palabras largas en D-F10-05, tras la auditoría; v0.10: lo mismo en el resumen de errores, en D-F10-08) · Deriva de: `spec.md` v0.3
> Marco: ADR-0001 (arquitectura), plan de F00 (web compilada, E2E), plan de F01 (D-F01-12, D-F01-13, D-F01-16)
> Este documento dice **cómo** se cumple la spec. Si algo aquí contradice la spec, manda la spec.

## 1. Visión general

```
estilos/variables.css   los colores y medidas, una sola vez, con nombre según su uso
        │
estilos/base.css        el documento: letra, enlaces, títulos, indicador de foco, movimiento
        │
Componente.module.css   lo propio de cada componente, solo con variables
        │
Componente.tsx          la estructura (HTML), que casi no cambia
```

- Todo ocurre en `apps/web`. La API, la base de datos y el paquete `compartido` no cambian.
- Los componentes de F01 conservan su comportamiento. Cambian sus clases y, donde la spec lo pide, el orden o el elemento
  que los envuelve.

## 2. Estructura del repositorio (cambios)

```
apps/web/
├── index.html                       # + icono de la pestaña
├── tsconfig.json                    # + tipos de Vite, para importar CSS (D-F10-01)
├── public/
│   └── favicon.svg                  # tejuelo con "SL" (D-F10-10)
└── src/
    ├── main.tsx                     # importa la letra, las variables y la base
    ├── estilos/
    │   ├── variables.css            # único archivo con valores de color
    │   ├── base.css
    │   └── colores.test.ts          # ningún color fuera de variables.css
    └── componentes/
        ├── Tejuelo.tsx + .module.css        # nuevo
        ├── Boton.module.css                # nuevo: el botón principal, común a los formularios y a "Reintentar"
        ├── Datos.tsx + .module.css          # nuevo: filas de nombre y valor
        ├── Pagina.tsx + .module.css         # nuevo: la zona blanca y sus márgenes
        ├── <los de F01>.module.css
        └── estilos.ts                       # se elimina: sus medidas pasan a CSS
e2e/
├── estilo.spec.ts                   # cada criterio en su componente; letra, icono y peso
├── estilo-paginas.spec.ts           # recorridos de toda la web: anchos, tamaños, foco y movimiento
└── estados.ts                       # páginas y estados de los recorridos, sacados de accesibilidad.spec.ts
```

## 3. Decisiones técnicas de detalle

| ID | Decisión | Motivo |
|---|---|---|
| D-F10-01 | **CSS Modules**, que Vite ya incluye, más variables CSS. Sin dependencias nuevas para los estilos. `tsconfig.json` de la web añade `"types": ["vite/client"]` para poder importar CSS. | Es CSS estándar: se aprende una vez y sirve en cualquier proyecto. Las clases son locales a cada componente, así que un cambio no afecta a otro. **Alternativas:** Tailwind (rápido, pero añade una herramienta y llena el HTML de clases) y un único archivo CSS (sencillo al principio, difícil de cambiar después). |
| D-F10-02 | **Variables con nombre según su uso**, solo en `variables.css`: `--color-texto`, `--color-texto-secundario`, `--color-accion`, `--color-accion-activa`, `--color-sobre-accion`, `--color-borde`, `--color-linea`, `--color-error`, `--color-superficie`, `--color-fondo`, `--color-foco`. También ahí: `color-scheme: light`. Fuera de ese archivo solo se admiten `inherit`, `currentColor`, `transparent` y los colores de sistema del alto contraste. `--color-foco` toma el valor de `--color-texto`; `--color-superficie` y `--color-sobre-accion` son blancos. | RNF-F10-07. Para añadir el modo oscuro bastará con dar otros valores a las mismas variables. |
| D-F10-03 | **Dos colores que no estaban en la spec**, derivados de los suyos: `--color-accion-activa` `#143F31` (botón con el ratón encima o pulsado; blanco encima, 11,8:1) y `--color-linea` `#C9D1CE` (línea entre filas; 1,6:1). Los enlaces también pasan a `--color-accion-activa` con el ratón encima, y conservan siempre el subrayado. | La línea solo adorna: el espacio y los títulos ya separan, así que no necesita 3:1 (WCAG 1.4.11). Los bordes de los campos usan `--color-borde`, que sí lo cumple. |
| D-F10-04 | **Letra** con `@fontsource-variable/atkinson-hyperlegible-next` 5.3.1 exacta: un archivo variable de 34 kB, y otro para caracteres de otros idiomas que solo se descarga si hacen falta. `font-display: swap`. De reserva, `system-ui, sans-serif`. Sin cursiva: no se usa. | RNF-F10-08 y 09, C-10. Vite copia los archivos a `/assets/`, y los sirve nuestra API. Licencia OFL 1.1: se cita en el README. Quedan 26 kB para el CSS, que ocupará una fracción. |
| D-F10-05 | **Medidas en `rem`.** Texto de 1,0625 rem (17 px), `h1` de 1,75 rem, `h2` de 1,25 rem; pesos 400 y 700. `h3` de 1,0625 rem, en negrita. Interlineado de 1,5 en el texto y de 1,25 en los títulos. Los títulos parten con guion, por sílabas, las palabras que no caben (`hyphens: auto`); si el navegador no sabe hacerlo en español, las parten igualmente (`overflow-wrap: break-word`). Las horas y los códigos, con `font-variant-numeric: tabular-nums`. | Con `rem`, todo crece si la persona aumenta la letra del navegador (1.4.4). |
| D-F10-06 | **Un solo cambio de composición, en `48rem`** (768 px con la letra normal). Primero se escribe el móvil. | C-07: el límite sigue al tamaño de letra del navegador y también al zoom. |
| D-F10-07 | **Cabecera:** `NavegacionPrincipal` incluye el tejuelo con "SitioLibre", que no es un enlace, y marca la página actual con `aria-current="page"`, que decide `useMatch` de React Router: la misma comparación que usan las rutas. `NavLink` no sirve: sin `end` marcaría "Perfil" en `/perfil/no-existe`, y con `end` no marcaría nada en `/perfil/`. Se distingue por negrita y una línea inferior hecha con **borde**. Los elementos se reparten en varias líneas con `flex-wrap`. Dentro de la cabecera, los enlaces siguen blancos con el ratón encima, y `--color-foco` es blanco. El contenido de la cabecera se alinea con el de la zona blanca. El error del cierre de sesión va en una banda de `--color-error`, a todo el ancho; "Cerrando la sesión…", sobre el color de marca. | CA-F10-01.1 y 02.1 a 02.3. Una sombra desaparecería en el alto contraste de Windows; un borde, no. |
| D-F10-08 | **Formularios:** en el HTML, cada campo queda en este orden: etiqueta, error, ayuda, campo. Desde `48rem`, una rejilla de dos columnas: 16,25 rem para las etiquetas y hasta 27,5 rem para lo demás. La confirmación va junto al botón, en una línea que **siempre ocupa su sitio**. El campo erróneo lleva un borde más grueso, de `--color-error`, y su mensaje va en negrita. El resumen, el botón y la confirmación se alinean con la columna de los campos. La confirmación va debajo del botón; se reserva una línea, y un texto más largo crece hacia abajo. Los botones de envío miden al menos 13 rem de ancho, para no cambiar de tamaño con "Enviando…". El borde del campo erróneo es de 3 px. El resumen con errores lleva un marco de 3 px de `--color-error`, con la primera línea en negrita. Sus líneas parten las palabras que no caben igual que los títulos (D-F10-05). Las etiquetas y la confirmación van en peso normal: en los formularios, la negrita marca los errores y los botones. | RF-F10-03. F01 pinta la ayuda y el error debajo del campo: cambia el orden, no la relación (`aria-describedby`). Reservar la línea evita que el formulario siguiente se mueva (CA-F10-03.4). |
| D-F10-09 | **Foco, movimiento y alto contraste**, en `base.css`: `:focus-visible` con un contorno de 3 px separado 2 px, oscuro sobre blanco y blanco sobre los colores de marca y de error. Las transiciones (color y fondo, 120 ms) solo existen dentro de `@media (prefers-reduced-motion: no-preference)`. Los cambios con el ratón encima, solo dentro de `@media (hover: hover)`: en una pantalla táctil se quedarían fijos después de tocar. Al enfocar, la página deja 0,5 rem libres arriba y abajo (`scroll-padding-block`), para que el borde de la ventana no corte el contorno. Los botones llevan un borde transparente, que el alto contraste vuelve visible. | RNF-F10-03 y 06, §7 de la spec, C-08. Partir de "sin movimiento" y añadirlo es más seguro que quitarlo después. |
| D-F10-10 | **Icono:** `favicon.svg` en `public/`, con las letras "SL" como trazos. Es la única excepción a D-F10-02: una imagen no puede leer las variables de la página. | CA-F10-01.3. Un SVG no puede usar la letra de la web. |
| D-F10-11 | **Las skills de diseño son un apoyo.** `emil-design-eng` y `review-animations`, para los estados y el movimiento; `impeccable`, para auditar al final (`audit` y su detector). No se ejecutan `init`, `document` ni `hooks`, ni se crean `PRODUCT.md` o `DESIGN.md`. | La spec y este plan ya cumplen esa función, y dos fuentes de verdad acaban contradiciéndose. Una propuesta de una skill que cambie la spec se decide antes aquí. |
| D-F10-12 | Filas, botón y apartados. `Datos` pinta cada nombre y su valor en una fila del `<dl>`, dentro de un `<div>`. Las filas, también las de bibliotecas, se separan con una línea de 1 px de `--color-linea`, solo entre una y otra. El nombre va en `--color-texto-secundario`. Las dos columnas son las de los formularios: sus medidas pasan a `--ancho-etiquetas` y `--ancho-campos`, en `variables.css`. El botón de los formularios pasa a `Boton.module.css`, que también usa "Reintentar". Cada apartado (`section`) se separa 2,5 rem de lo anterior, y su título, 1 rem de su contenido. La lista de bibliotecas lleva `role="list"`. | RF-F10-04. Con una sola definición de las medidas y del botón, no pueden acabar siendo distintos. `role="list"`: sin viñetas, Safari deja de anunciarla como lista. |

## 4. Modelo de datos y contratos

Sin cambios: F10 no toca la base de datos ni la API.

## 5. Estrategia de pruebas

| Criterio | Nivel | Cómo |
|---|---|---|
| CA-F10-01.1, 01.2, 02.1, 02.2 | Unitario + E2E | Marcado de los componentes; en el navegador, `aria-current` en cada ruta, y peso y borde calculados distintos de los demás enlaces |
| CA-F10-01.3 | E2E | El icono declarado responde `200` como imagen SVG |
| CA-F10-02.3, CA-RNF-F10-04.1 | E2E | Cada página y estado a 320, 768 y 1280 px: el ancho del documento no supera el de la ventana, y ningún elemento de la navegación queda fuera |
| CA-F10-03.1 a 03.3, CA-F10-04.1 | Unitario + E2E | Orden en el marcado; en el navegador, posiciones: etiqueta encima o a la izquierda, y columnas alineadas |
| CA-F10-03.4 | E2E | La posición de los campos del formulario siguiente es la misma antes y después de guardar |
| CA-F10-04.2 | E2E | Nombre de 100 caracteres sin espacios a 320 px |
| CA-RNF-F10-01.1 | Los existentes | `pnpm test` y `pnpm e2e`. Cada test de F01 modificado se justifica en el resumen de su tarea |
| CA-RNF-F10-02.1 | E2E | Los estados de `accesibilidad.spec.ts`, con el contraste evaluado |
| CA-RNF-F10-03.1 | E2E | Con el tabulador por cada página: contorno de 2 px o más en cada parada |
| CA-RNF-F10-05.1 | E2E | Alto de 44 px a 320 px de ancho |
| CA-RNF-F10-06.1 | E2E | Con movimiento reducido, ninguna transición ni animación calculada |
| CA-RNF-F10-07.1 | Unitario | Busca colores en los `.css`, `.ts` y `.tsx` de la web, con un control que demuestra que los encontraría |
| CA-RNF-F10-08.1, 08.2 | E2E | Todas las peticiones van al mismo origen; con la letra bloqueada, el texto se ve |
| CA-RNF-F10-09.1 | E2E | Tamaño comprimido del CSS más el archivo latino de la letra en `dist` |
| RNF-F10-02, 03, 04 y 06 | Revisión | Teclado, zoom al 200 %, alto contraste de Windows y Narrador |

Los tests que miden posiciones o tamaños comprueban **relaciones** (encima de, alineado con, al menos), no píxeles exactos:
así fallan cuando se rompe la composición, y no con cada ajuste.

## 6. Trazabilidad requisito → diseño

| Requisito | Diseño |
|---|---|
| RF-F10-01 | D-F10-07, D-F10-10, `Tejuelo` |
| RF-F10-02 | D-F10-06, D-F10-07 |
| RF-F10-03 | D-F10-06, D-F10-08 |
| RF-F10-04 | D-F10-06, D-F10-12, `Datos`, `Tejuelo` |
| RNF-F10-01 | §1, §5 |
| RNF-F10-02 | D-F10-02, D-F10-03 |
| RNF-F10-03 | D-F10-09 |
| RNF-F10-04 | D-F10-05, D-F10-06 |
| RNF-F10-05 | Medidas en `base.css` y en cada módulo |
| RNF-F10-06 | D-F10-09 |
| RNF-F10-07 | D-F10-02 |
| RNF-F10-08 y 09 | D-F10-04 |

## 7. Riesgos

| Riesgo | Mitigación |
|---|---|
| Cambiar el marcado rompe el foco o los avisos de F01 | Los E2E de F01 se ejecutan en cada tarea, no solo al final |
| Una clase mal escrita no da error: el elemento se queda sin estilo | Los E2E miden el resultado en el navegador; revisión visual del propietario en cada tarea |
| La letra llega después del primer pintado y el texto cambia de forma un instante | Riesgo aceptado: `swap` enseña el texto desde el principio. Son 34 kB y el navegador la guarda |
| Las comprobaciones a tres anchos alargan los E2E | Van en un archivo propio y recorren varios estados por test. Se mide el tiempo de la CI |
| Una skill propone algo que la spec descarta (tarjetas, degradados, más animación) | D-F10-11; la lista de "lo que no se usa" (spec §4) va en cada prompt |
