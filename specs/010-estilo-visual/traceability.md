# F10 · Diseño visual — Matriz de trazabilidad

> Estado: **validada** · Fecha: 2026-12-25 · Tarea: T-F10-09
> Valida: `spec.md` v0.3 · Diseño: `plan.md` v0.10 · Tareas: `tasks.md` v0.5

## 1. Alcance de la validación

| Entorno | Commit | Qué se ha comprobado |
|---|---|---|
| Local (Windows 11, Node 26.13.0, pnpm 12.29.0, PostgreSQL 18 en Docker) | `dc9501e` | `pnpm tipos`, `pnpm lint`, `pnpm test` (576 casos) y `pnpm e2e` (227 casos), todo en verde. Se ejecutaron justo antes del commit, con el mismo contenido |
| CI (GitHub Actions) | `dc9501e` | CI #92 en verde, comprobada por el propietario |
| CI (GitHub Actions) | `d14edf4` | CI #91 en verde, comprobada por el propietario |
| CI (GitHub Actions) | `54a34f3` | CI #88 en verde, comprobada por el propietario |
| CI (GitHub Actions) | `2f5e5c2` | CI #83 en verde, comprobada por el propietario |
| Demo (Render + Neon) | `ede09ad` | Recorrido del propietario en <https://sitiolibre.onrender.com>, con el ordenador y con un móvil Android (R-11) |

Entre `d14edf4`, la versión de la revisión manual, y `dc9501e` solo cambia un archivo de test (`estilo.spec.ts`): el código de
la aplicación es el mismo.

De los 576 casos de `pnpm test`, uno es un fallo esperado (`test.fails` de `consola.test.ts`), que ya existía en F01.

**Resultados:** ✅ cumple: cada parte del criterio tiene una aserción o una revisión, aunque esté repartida entre varias · 🟡
parcial: alguna parte no la comprueba ningún test ni revisión (se indica cuál en §5) · ❌ no se comprueba.

**Resumen:** de los 22 criterios, 22 ✅, 0 🟡 y 0 ❌. De los 9 RNF, 9 ✅. De los 6 casos límite, 5 ✅ y 1 🟡 (los estados de
espera).

## 2. Requisito → prueba

El título de cada test incluye el ID de su criterio: con el ID se localiza en el archivo indicado. Hay dos excepciones,
CA-RNF-F10-01.1 y CA-RNF-F10-02.1, que se prueban con tests que citan otros ID; su fila dice cuáles.

Rutas abreviadas:
- **web** (`apps/web/src/`): `colores` es `estilos/colores.test.ts`; los demás están en `componentes/` y terminan en
  `.test.tsx`.
- **e2e** (`e2e/`): `estilo` es `estilo.spec.ts`, con cada criterio en su componente; `estilo-paginas`,
  `estilo-paginas.spec.ts`, con los recorridos de toda la web; `accesibilidad` y `pagina-inicio`, los de F01 y F00.
- **Recorrido de toda la web:** 20 estados de las seis páginas, definidos en `estados.ts` más la de inicio. El test falla si
  se salta alguno.

Los R-NN son las revisiones de §7.

### Requisitos funcionales

| Criterio | Nivel | Test | Qué comprueba | Resultado |
|---|---|---|---|---|
| CA-F10-01.1 | Unitario y E2E | web `NavegacionPrincipal`; e2e `estilo` | En las seis páginas, "SitioLibre" con fondo blanco, borde y negrita, fuera de cualquier enlace o encabezado. También mientras se comprueba la sesión y sin conexión (unitario) | ✅ |
| CA-F10-01.2 | Unitario y E2E | web `BibliotecasAsignadas`; e2e `estilo` | "Central" y "Norte", cada una en su fila y con el mismo aspecto que el logotipo, a 320 y 1280 px | ✅ |
| CA-F10-01.3 | E2E y R-01 | e2e `estilo` | El icono declarado responde 200 como SVG y el navegador puede dibujarlo. Que es el tejuelo con "SL" y se ve en la pestaña, R-01 | ✅ |
| CA-F10-02.1 | Unitario, E2E y R-05 | web `NavegacionPrincipal`; e2e `estilo` | En las cinco páginas con enlace, solo el suyo lleva `aria-current="page"`, más peso y una línea inferior, también con colores forzados. Narrador dice "página actual" (R-05) | ✅ |
| CA-F10-02.2 | Unitario y E2E | web `NavegacionPrincipal`; e2e `estilo` | En `/no-existe`, en `/perfil/no-existe` y en "No tienes permiso" (unitario), ningún enlace marcado | ✅ |
| CA-F10-02.3 | E2E | e2e `estilo` | A 320 px, un administrador ve el logotipo, los tres enlaces, su nombre y "Cerrar sesión" dentro de la pantalla, en las cuatro páginas que puede abrir | ✅ |
| CA-F10-03.1 | Unitario y E2E | web `CampoFormulario`, `Formulario`; e2e `estilo` | Resumen antes del primer campo; en cada campo erróneo, borde más grueso y mensaje en negrita entre la etiqueta y el campo, también con colores forzados | ✅ |
| CA-F10-03.2 | E2E | e2e `estilo` | A 320 y 767 px, cada etiqueta encima de su campo, y el campo a todo el ancho | ✅ |
| CA-F10-03.3 | E2E | e2e `estilo` | A 768 y 1280 px, etiquetas en una columna y campos en otra a su derecha, alineados también entre los dos formularios del perfil | ✅ |
| CA-F10-03.4 | E2E | e2e `estilo` | "Nombre guardado" aparece debajo del botón, a 16 px como máximo, y ningún campo se mueve. A 320 y 1280 px, y también con la contraseña | ✅ |
| CA-F10-04.1 | Unitario y E2E | web `Datos`; e2e `estilo` | A 768 y 1280 px, los nombres empiezan en la misma línea vertical y los valores también, igual que las etiquetas y los campos | ✅ |
| CA-F10-04.2 | E2E | e2e `estilo` | A 320 px, un nombre de 100 caracteres sin espacios y un email de 79 ocupan varias líneas, todas dentro de su caja y de la pantalla | ✅ |

### Requisitos no funcionales

| Requisito | Verificación | Evidencia | Resultado |
|---|---|---|---|
| RNF-F10-01 · Sin pérdidas | Test | CA-RNF-F10-01.1 | ✅ |
| ↳ CA-RNF-F10-01.1 | Unitario, integración, E2E y R-10 | Todos los tests de F00 y F01, con `pnpm test` y `pnpm e2e`. Los 448 títulos que había en `main` siguen, y los cuatro archivos modificados no comprueban menos (§6, R-10) | ✅ |
| RNF-F10-02 · Contraste | Test, R-04 y R-09 | CA-RNF-F10-02.1. El contorno de foco se mide en cada parada, 3:1 o más (`estilo-paginas`, CA-RNF-F10-03.1). Los bordes de los campos no los mide ningún test: 3,99:1, calculado (R-09) | ✅ |
| ↳ CA-RNF-F10-02.1 | E2E | Los tests de CA-RNF-F01-06.1 (`accesibilidad`, 19 estados) y los de axe de RNF-F00-09 (`pagina-inicio`, tres estados). Los dos usan `axe.ts`, que exige cero infracciones y que no quede ningún contraste sin evaluar | ✅ |
| RNF-F10-03 · Foco visible | Test y R-02 | CA-RNF-F10-03.1. En el perfil, con teclado y en los dos sentidos, R-02 | ✅ |
| ↳ CA-RNF-F10-03.1 | E2E | `estilo-paginas`: en los 20 estados, a 320 y 1280 px, 2 px o más de contorno por los cuatro lados, medidos en una captura; hacia atrás, en los tres estados más largos; y en el encabezado al navegar con el teclado. `estilo`: color del contorno en la cabecera y en el contenido | ✅ |
| RNF-F10-04 · Adaptación | Test, R-03 y R-06 | CA-RNF-F10-04.1. `estilo`, RNF-F10-04: con la letra al 200 % y a 1280 px, el registro y el perfil pasan a una columna (C-07). Zoom y letra grande, R-03; ventana ancha, R-06 | ✅ |
| ↳ CA-RNF-F10-04.1 | E2E | `estilo-paginas`: en los 20 estados, a 320, 768 y 1280 px, el documento no es más ancho que la ventana y nada se sale, se corta ni se superpone. Lo mismo con la letra del navegador al 200 %, a 320 y 390 px | ✅ |
| RNF-F10-05 · Tamaño para tocar | Test | CA-RNF-F10-05.1, que mide también los 24 × 24 px de los enlaces sueltos y limita la exención a dos enlaces dentro de una frase | ✅ |
| ↳ CA-RNF-F10-05.1 | E2E | `estilo-paginas`: en los 20 estados, a 320 px, 44 px de alto o más en botones, campos y enlaces de la navegación. `estilo`: lo mismo en la cabecera y en cada formulario, con sus elementos escritos uno a uno | ✅ |
| RNF-F10-06 · Movimiento | Test y R-07 | CA-RNF-F10-06.1. `estilo-paginas`, RNF-F10-06: sin la preferencia, ningún cambio pasa de 200 ms. Revisión: la auditoría (R-07); la revisión manual no lo menciona | ✅ |
| ↳ CA-RNF-F10-06.1 | E2E | `estilo-paginas`: en los 20 estados, ningún elemento tiene transición ni animación, en reposo ni con cada control enfocado y con el ratón encima. `estilo`: un enlace cambia de color al instante | ✅ |
| RNF-F10-07 · Un solo origen del estilo | Test | CA-RNF-F10-07.1; `colores`, RNF-F10-07: se declara `color-scheme: light` | ✅ |
| ↳ CA-RNF-F10-07.1 | Unitario | `colores`: ningún color en los `.css`, `.ts` y `.tsx` de `src` ni en `index.html`, salvo en `variables.css`. Un control encuentra allí los de la spec §4 | ✅ |
| RNF-F10-08 · Letra propia | Test | CA-RNF-F10-08.1 y 08.2 | ✅ |
| ↳ CA-RNF-F10-08.1 | E2E | `estilo`: en las seis páginas, todas las peticiones van al mismo origen; entre ellas está la de la letra | ✅ |
| ↳ CA-RNF-F10-08.2 | E2E | `estilo`: con la letra bloqueada, el texto de la página de inicio se ve y Chromium lo pinta con una letra no descargada. `font-display: swap`: no espera a la descarga | ✅ |
| RNF-F10-09 · Rendimiento | Test | CA-RNF-F10-09.1 | ✅ |
| ↳ CA-RNF-F10-09.1 | E2E | `estilo`: el CSS comprimido y la letra latina no pasan de 60 kB. Medidos: 36,2 kB (2,2 de CSS y 34,0 de letra) | ✅ |

## 3. Casos límite (spec §7)

| Caso | Dónde se verifica | Resultado |
|---|---|---|
| Nombre de usuario largo en la cabecera | CA-F10-02.3, con 100 caracteres sin espacios | ✅ |
| Nombre de biblioteca largo | `estilo`, "Spec §7, biblioteca con nombre largo": 100 caracteres a 320 px, se lee entero | ✅ |
| Alto contraste de Windows | Emulado: CA-F10-02.1 (página actual), CA-F10-03.1 (campo erróneo) y "Spec §7, alto contraste" (campos y botón del registro). Real, también con los tejuelos: R-04 | ✅ |
| Mensaje de cierre fallido en la cabecera | `estilo`, "Spec §7, aviso con texto": banda del color de error a todo el ancho, a 320, 1280 y 1920 px; axe sin infracciones | ✅ |
| Estados de espera y de error de F01 | `estilo`, D-F10-12: "Reintentar" es igual que el botón de los formularios. Los textos de espera no se comparan con ningún estilo, ver §5 | 🟡 |
| Página con poco contenido | `estilo`, "Spec §7, zona blanca": llega al final de la ventana en tres tamaños | ✅ |

## 4. Lectura inversa: test → requisito o decisión

Hay 508 títulos de test en 54 archivos, contando los de F00 y F01: 318 citan un CA (38 de F10, 232 de F01 y 48 de F00) y
190 no. **Tests huérfanos: ninguno.** Al ejecutarse son 803 casos (576 de Vitest y 227 de Playwright), porque `test.each` y
los bucles generan varios casos por título.

F10 añade 60 títulos. Además de los 38 que citan un CA de F10:

| Traza a | Títulos | Archivo | Qué protegen | Requisito de origen |
|---|---|---|---|---|
| D-F10-06 | 1 | `estilo` (e2e) | Datos en una columna por debajo de `48rem` | RF-F10-04 |
| D-F10-07 | 2 | `estilo` (e2e) | La marca de la página actual no toca el botón; colores con el ratón encima | RF-F10-02 |
| D-F10-08 | 3 | `estilo` (e2e) | El error, "Enviando…" y las regiones vacías no mueven el formulario | RF-F10-03 |
| D-F10-09 | 2 | `estilo` (e2e) | Cambio con el ratón encima, y ninguno fijo en una pantalla táctil | RNF-F10-06 |
| D-F10-12 | 2 | `estilo` (e2e) | "Reintentar" igual que los demás botones; espacio entre apartados | RF-F10-04, spec §7 |
| RF-F10-04 | 1 | `estilo` (e2e) | Línea entre filas | El propio RF |
| RNF-F10-04 | 1 | `estilo` (e2e) | Una columna a 1280 px con la letra al 200 % (C-07) | El propio RNF, RF-F10-03 |
| RNF-F10-06 | 1 | `estilo-paginas` (e2e) | 200 ms como máximo | El propio RNF |
| RNF-F10-07 | 1 | `colores` (web) | `color-scheme: light` | El propio RNF |
| Spec §7 (sin ID en el título) | 6 | `estilo` (e2e) | Aviso vacío, aviso con texto, zona blanca, alto contraste, biblioteca con nombre largo y región vacía | Spec §7 |
| CA-F01-05.4 | 1 | `estilo` (e2e) | La cabecera nueva conserva la página pedida y el historial | RF-F01-05, RNF-F10-01 |
| CA-F01-07.1 | 1 | `estilo` (e2e) | Los datos de una cuenta de demo se seleccionan sin caracteres añadidos | RF-F01-07, RNF-F10-01 |

Los otros 448 son los de F00 y F01, con los mismos títulos que en `main`: su lectura inversa está en
`specs/001-cuentas-y-roles/traceability.md` §4.

## 5. Parciales y limitaciones

### Parciales

| Punto | Qué está probado y qué no |
|---|---|
| Estados de espera y de error (spec §7) | Probado: "Reintentar" tiene el aspecto del botón de los formularios, y "Comprobando la sesión…" y los fallos de conexión pasan los recorridos de toda la web. No probado: que los textos de espera tengan el estilo común. "Cargando las bibliotecas…" no está en los recorridos |

### Conjuntos enumerados

| Criterio | Conjunto | Probados | Faltan |
|---|---|---|---|
| CA-F10-01.1 y CA-RNF-F10-08.1 | Inicio, registro, inicio de sesión, perfil, administración y página no encontrada | Las seis | Ninguna. "No tienes permiso", que comparte dirección con administración, no se prueba aparte |
| CA-F10-02.1 | Páginas con enlace: inicio, registro, inicio de sesión, perfil y administración | Las cinco | Ninguna |
| CA-F10-02.2 | Página no encontrada y "No tienes permiso" | Las dos | Página no encontrada, sin sesión: solo se prueba como administrador |
| CA-F10-02.3 | Páginas que puede abrir un administrador: inicio, perfil, administración y página no encontrada | Las cuatro | Ninguna |
| CA-F10-03.1 | Registro, inicio de sesión, cambio de nombre y de contraseña | En el navegador, todos menos el cambio de nombre | El cambio de nombre tiene un solo campo. Usa los mismos componentes, y su orden lo prueban los unitarios |
| CA-F10-03.2 y 03.3 | Los cuatro formularios | Los cuatro | Ninguno |
| CA-RNF-F10-03.1 a 06.1 | Los 20 estados de las seis páginas | Los 20 | Ninguno |

### Limitaciones

| Punto | Tipo | Qué ocurre |
|---|---|---|
| Guiones en los títulos (D-F10-05, D-F10-08) | Limitación | Los tests no notarían que se borrara solo `hyphens: auto`: exigen que nada se salga, no que haya guion, para que valgan también donde el navegador no sabe partir en español. Con `overflow-wrap`, la palabra se parte igualmente |
| Detector de Impeccable (R-07) | Limitación | No encontró nada, pero es una prueba débil: solo vio las páginas recién abiertas, sin errores ni confirmaciones; solo se ha demostrado que detecta dos de sus reglas, con defectos puestos a propósito; y no vio el hallazgo 1, porque no aumenta la letra |
| Safari y Firefox | Sin probar | Los tests usan Chromium, y la revisión, Chrome. En un móvil real solo se ha visto en Android con Chrome (R-11) |
| Hallazgo 2: la negrita del enlace actual mueve los demás de 3 a 7 px | Pendiente | Para M10 |
| Hallazgo 3: todo el JavaScript en un archivo de 139 kB comprimido | Pendiente | Para cuando F02 a F04 añadan páginas. RNF-F10-09 solo limita el estilo y la letra |
| Hallazgo 4: en el móvil la página baja 52 o 104 px al llegar la sesión | Pendiente | Para M10 |
| Resumen de errores con Narrador | Duda abierta | Al enviar el registro vacío, Narrador leyó el campo y su error, y no mencionó el resumen (R-05). En F01 sí se oyó, al cambiar el nombre. Ningún criterio de F10 lo pide, y no se sabe si se debe a F10 |
| Lista de bibliotecas con Narrador (D-F10-12) | Limitación | Lee los nombres en orden, pero no mencionó una lista (R-05), aunque lleva `role="list"`. La decisión se tomó por Safari, que no se ha probado |
| Revisión con teclado | Limitación | Se hizo en el perfil, con el administrador de demo (R-02). Las demás páginas las cubre CA-RNF-F10-03.1 |
| Zoom y letra grande | Limitación | El zoom se revisó al 300 %, no al 200 %, y sin captura a 320 px (R-03). A 1280 px y con la letra al 200 % se comprueba la columna, no que nada se corte |
| Anchos | Limitación | Los recorridos miden 320, 768 y 1280 px. Cerca de 1920 solo hay dos tests, la zona blanca y la banda de error, y la ventana de 1.910 px de R-06 |
| Foco del encabezado con el ratón (C-08) | Limitación | Ningún test comprueba que el contorno no aparezca al navegar con el ratón |
| `favicon.svg` | Excepción aceptada | Repite dos colores de la spec y el blanco, porque una imagen no lee las variables (D-F10-10). La búsqueda de CA-RNF-F10-07.1 no lo incluye |
| Letra al 200 % en los tests | Limitación | Usan `Page.setFontSizes`, una orden experimental de Chromium. Si desaparece, los tests fallarán: no pasarán en falso |
| axe | Limitación | Solo detecta la parte automatizable de WCAG 2.2 AA |
| API en los E2E de F10 | Limitación | Usan la API simulada (D-F01-16). El CSS, la letra y el icono los sirve la aplicación compilada |

## 6. Desviaciones encontradas

### De código

| Desviación | Afecta a | Cómo se encontró | Corrección | Estado |
|---|---|---|---|---|
| El borde de la ventana cortaba el contorno del foco: al tabular, el navegador desplaza la página lo justo para ver el control, sin contar los 5 px del contorno | RNF-F10-03, D-F10-09 | Con un test: CA-RNF-F10-03.1, "cada parada del tabulador muestra su contorno entero", al escribirlo en T-F10-06. Falló a 320 y a 1280 px. Se añadió el recorrido hacia atrás, que también falla sin la corrección | `scroll-padding-block: 0.5rem` (`196ecc9`) | ✅ |
| Con la letra del navegador al 200 %, "Administración" se salía de la pantalla del móvil. "Contraseña:" también se salía de su caja en el resumen de errores | RNF-F10-04, D-F10-05, D-F10-08 | **No la encontró un test**, sino la auditoría de T-F10-07 (hallazgo 1), midiendo en el navegador: ninguno probaba la letra aumentada. Después se escribió CA-RNF-F10-04.1, "con la letra del navegador al 200 %", visto en rojo antes de corregir | Los títulos y el resumen parten las palabras que no caben (`d14edf4`) | ✅ |

### De tests

| Desviación | Afecta a | Corrección | Estado |
|---|---|---|---|
| El test de la cabecera a 320 px no abría el perfil. Detectado al preparar esta matriz | CA-F10-02.3 | Añadido a la lista (`dc9501e`) | ✅ |
| Ningún test comprobaba que una pantalla ancha pase a una columna con la letra grande. Detectado al preparar esta matriz | RNF-F10-04, C-07 | Test nuevo a 1280 px, en el registro y el perfil (`dc9501e`). Falla si el corte de los formularios se escribe en `px` | ✅ |

### Tests de F01 modificados (CA-RNF-F10-01.1)

Ninguno se ha eliminado. En cuatro archivos cambian líneas que ya existían:

| Archivo | Qué cambia | Por qué sigue comprobando lo mismo | Commit |
|---|---|---|---|
| `BibliotecasAsignadas.test.tsx` | La búsqueda admite atributos en la lista y el tejuelo dentro de cada fila | Exige los mismos nombres en el mismo orden. "No hay lista" es más estricto: antes solo buscaba `<ul>` sin atributos, y ahora un test demuestra que la encuentra cuando está | `a13848b` |
| `CampoFormulario.test.tsx` | La búsqueda de las descripciones admite atributos en el `<p>` | Exige los mismos textos en el mismo orden | `2f5e5c2` |
| `NavegacionPrincipal.test.tsx` | `pintar` acepta una ruta, `/` por defecto | Es la ruta que ya usaba. Las aserciones no cambian | `2eef8f2` |
| `accesibilidad.spec.ts` | Los estados y las páginas pasan a `estados.ts` | El código es el mismo y los títulos también. Solo cambian las importaciones, los `export` y el formato de una lista | `54a34f3` |

`Formulario.test.tsx` solo gana un test: los que tenía no cambian.

### De documentación

| Desviación | Afecta a | Corrección | Estado |
|---|---|---|---|
| `tasks.md` v0.4 decía que derivaba de `plan.md` v0.9, y el plan era v0.10 | Trazabilidad | Corregida por el propietario en `tasks.md` v0.5 | ✅ |
| La orden de control de la matriz de F01 (§8) cuenta también `test.use`, que no es un test: hoy daría 509 | Trazabilidad | La de §8 de esta matriz lo excluye. La de F01 no se cambia | Anotada |

## 7. Registro de revisiones

| ID | Fecha | Qué se comprobó | Quién | Resultado |
|---|---|---|---|---|
| R-01 | 2026-12-24 | Icono de la pestaña (revisión visual de T-F10-02), en local y Chrome: se ve el icono "SL" | Propietario | Correcto |
| R-02 | 2026-12-25 | Teclado (T-F10-08), en local, Windows 11 y Chrome, con el administrador de demo. En el perfil, el foco pasa por Inicio, Perfil, Administración, Cerrar sesión, Nombre, Guardar nombre, Contraseña actual, Contraseña nueva y Cambiar contraseña. Contorno blanco y entero en la cabecera, y oscuro en el contenido. Hacia atrás se sabe siempre dónde está. Al cerrar sesión, contorno en el título de Inicio | Propietario | Correcto |
| R-03 | 2026-12-25 | Zoom y letra (T-F10-08), en local, Windows 11 y Chrome. Zoom al 300 %, en Inicio y Perfil: nada cortado y la etiqueta encima del campo. Letra del navegador en 32, en Inicio, el registro con errores y Administración, a unos 390 px: el título se parte como "Administra-ción". Sin captura al 200 % de zoom ni a 320 px | Propietario | Correcto en lo revisado |
| R-04 | 2026-12-25 | Alto contraste de Windows (T-F10-08), tema oscuro, en local y Chrome, en Administración y en el inicio de sesión con un error: la página actual, los tejuelos, los botones y el campo erróneo frente al correcto se distinguen sin color | Propietario | Correcto |
| R-05 | 2026-12-25 | Narrador (T-F10-08), en local, Windows 11 y Chrome: "página actual" en la cabecera; "Central" y "Norte" en orden; al enviar el registro vacío, "Escribe un email válido, requerido, no válido". No mencionó una lista ni el resumen de errores | Propietario | Correcto, con dos puntos anotados en §5 |
| R-06 | 2026-12-25 | Ventana de 1.910 px (T-F10-08), en local, Windows 11 y Chrome: zona blanca de 1.120 px centrada, con 395 px a cada lado, y todo en la misma vertical | Propietario | Correcto |
| R-07 | 2026-12-25 | Auditoría de T-F10-07 con `impeccable` (`audit` y su detector) y `review-animations`. Siete hallazgos, con su decisión en `tasks.md`. Movimiento: solo cambian el color y el fondo, en 120 ms, y nada con movimiento reducido | Claude Code; decide el propietario | Un incumplimiento, corregido (`d14edf4`); tres hallazgos pendientes y tres descartados |
| R-08 | 2026-12-25 | Lectura de los tests frente al texto de cada criterio, para esta matriz | Claude Code | Dos huecos en los tests, cerrados con `dc9501e`; el icono, con R-01 |
| R-09 | 2026-12-25 | Contraste sobre blanco, calculado con la fórmula de WCAG y los valores de `variables.css`: texto 16,50; secundario 7,08; acción 8,08; acción activa 11,76; borde de campos 3,99; error 7,32. La línea entre filas, 1,56: solo adorna (D-F10-03) | Claude Code | Correcto: el texto pasa de 4,5 y los bordes de los campos, de 3 |
| R-10 | 2026-12-25 | Comparación de los tests de `main` con los de la rama: títulos y diferencias de cada archivo | Claude Code | Correcto: están los 448 títulos, y los cuatro archivos modificados comprueban lo mismo o más (§6) |
| R-11 | 2026-12-25 | Despliegue (T-F10-10): PR #5 fusionado en `main` (`ede09ad`). La demo muestra "Versión ede09ad" y "Sistema operativo" con el diseño nuevo. Salen las dos cuentas de demo, y el administrador ve Central y Norte. En un móvil Android con Chrome, captura de Administración | Propietario | Correcto |

## 8. Cómo repetir la búsqueda

En Git Bash, desde la raíz. Una línea por título de test, con los ID que cita o `SIN-ID` (508):

```bash
git ls-files '*.test.ts' '*.test.tsx' '*.spec.ts' | xargs perl -0777 -ne '
  while (/^[ \t]*(?:test|it)(?!\.describe)(?:\.\w+)*(?:<.*?>)?(?:\((?:(?!^\s*(?:test|it)\b).)*?\))??\(\s*(["\x27`])(.*?)\1\s*,/gms) {
    my $t = $2; $t =~ s/\s+/ /g;
    my @ids = $t =~ /\b(?:CA-RNF|CA|RNF|RF|D)-F\d\d-\d\d(?:\.\d+)?/g;
    print join(" ", @ids) || "SIN-ID", "\t$ARGV\t$t\n"
  }' | sort
```

Salen nueve `SIN-ID`: los tres de F01, explicados en su matriz, y los seis "Spec §7" de §4.

Control de que no se escapa ningún título (debe dar el mismo número, 508). A diferencia del de F01, excluye `test.use`, que
configura el navegador y no es un test:

```bash
git ls-files '*.test.ts' '*.test.tsx' '*.spec.ts' | xargs grep -hE '^[[:space:]]*(test|it)(\.[a-zA-Z]+)*[(<]' | grep -vcE '^[[:space:]]*test\.(describe|use)'
```

Criterios definidos en la spec (22):

```bash
grep -oE '^- \*\*CA-[A-Z0-9.-]+' specs/010-estilo-visual/spec.md | sed 's/^- \*\*//' | sort -u
```

Criterios con fila propia en §2 (debe dar la misma lista):

```bash
awk '/^## 2\./{p=1} /^## 3\./{p=0} p' specs/010-estilo-visual/traceability.md | grep -oE '^\| (↳ )?CA-(RNF-)?F10-[0-9.]+ \|' | grep -oE 'CA-[A-Z0-9.-]+' | sort
```

La búsqueda demuestra que cada ID está citado, no que el test compruebe lo que dice el criterio. Para eso se ha leído
cada test frente a su criterio (R-08).
