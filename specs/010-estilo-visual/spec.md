# F10 · Diseño visual — Especificación

> Estado: **v0.3 · implementada** (validada en `traceability.md`) · Fecha: 2026-12-24 (v0.1 borrador; v0.2: P-01 a P-03 resueltas y C-07 a C-10; v0.3: C-11)
> Rama: `feature/010-estilo-visual` · Feature: F10 (`docs/product/feature-map.md`)
> Relacionado con: `docs/product/vision.md` §3 (P1, P2, P3), §5 y §7, spec de F01, `docs/glossary.md`

## 1. Problema

SitioLibre funciona y es accesible, pero se ve con los estilos por defecto del navegador. Tiene tres consecuencias:

- **Cuesta orientarse.** Nada distingue lo importante de lo secundario, ni la página en la que se está.
- **No transmite confianza.** Quien abre la demo (P3) decide en segundos si el proyecto está cuidado.
- **Cada feature nueva inventaría su aspecto.** F02 trae formularios y tablas: sin una base común, habría que rehacerlos.

SitioLibre debe transmitir **eficacia**: una herramienta rápida y clara. La visión pide reservar en menos de un minuto, y
Lucía (P1) lo hace desde el móvil y de camino. La calma viene del orden y del espacio, no de una decoración "de
biblioteca".

## 2. Actores

| Actor | Descripción |
|---|---|
| Lucía (P1) | Estudiante. Usa el móvil, a menudo de camino. |
| Javier (P2) | Administrador. Usa el ordenador. |
| Marta (P3) | Evaluadora. Abre la demo y valora el proyecto en pocos minutos. |

## 3. Historias de usuario

- **HU-F10-01** · Como **Lucía**, quiero distinguir de un vistazo qué es lo importante y dónde estoy, para terminar rápido
  desde el móvil.
- **HU-F10-02** · Como **Javier**, quiero ver etiquetas y datos alineados en el ordenador, para encontrarlos sin buscar.
- **HU-F10-03** · Como **Marta**, quiero reconocer un aspecto propio y cuidado en todas las páginas, para confiar en el
  proyecto.
- **HU-F10-04** · Como **persona con baja visión, o que usa teclado o aumenta el texto**, quiero que el nuevo aspecto no me
  quite nada de lo que ya podía hacer.

## 4. Dirección elegida

Composición **"Horario"**: filas alineadas y separadas por líneas finas, con lo mínimo en el primer nivel. Se eligió el
2026-12-24 entre tres propuestas dibujadas con los mismos colores y la misma letra (C-01).

| Uso | Color | Contraste sobre blanco |
|---|---|---|
| Texto | `#17211E` | 16,5:1 |
| Texto secundario | `#4F5B57` | 7,1:1 |
| Marca y acciones | `#1C5A45` | 8,1:1 |
| Borde de campos | `#76827D` | 4,0:1 |
| Error | `#A3262A` | 7,3:1 |
| Fondo de página | `#F1F4F3` | No lleva texto: el texto va sobre blanco, o en blanco sobre los colores de marca y de error |

**Letra:** Atkinson Hyperlegible Next. Es libre, está pensada para leer bien y distingue `0`/`O` y `1`/`l`/`I`, útil en
códigos y horas.

**Elemento propio:** el **tejuelo**, la etiqueta con la signatura en el lomo de los libros. Rectángulo blanco, borde fino y
texto en negrita. En las features futuras mostrará el código de puesto; en F10, el logotipo y los nombres de las
bibliotecas.

**Referencias de criterio, no de aspecto:** SBB (enseñar en cada paso solo lo necesario) y GOV.UK (formularios de una
columna, etiquetas visibles y errores claros).

**Lo que no se usa:**
- Degradados, morado o azul "tecnológico", fondo crema con letra clásica.
- Inter, Roboto, Poppins ni títulos enormes.
- Portada con eslogan y dos botones, filas de tres tarjetas con icono, tarjetas redondeadas con sombra ni textos centrados.
- Emojis, ilustraciones de personas, fotos de archivo, libros, búhos ni estanterías.
- Animaciones decorativas.
- Frases publicitarias.

## 5. Requisitos funcionales

### RF-F10-01 · Tejuelo
El logotipo y los nombres de las bibliotecas se muestran como un tejuelo. (HU-F10-03)

- **CA-F10-01.1** (logotipo)
  Given cualquier página de la aplicación
  When se abre
  Then la cabecera muestra "SitioLibre" en un tejuelo, que no es un enlace (C-04)
- **CA-F10-01.2** (bibliotecas)
  Given Javier tiene asignadas "Central" y "Norte"
  When abre la administración
  Then cada nombre aparece en su propio tejuelo
- **CA-F10-01.3** (icono de la pestaña, C-06)
  Given cualquier página de la aplicación
  When se abre
  Then la pestaña del navegador muestra un icono propio: un tejuelo con "SL"

### RF-F10-02 · Cabecera y navegación
Todas las páginas comparten una cabecera con el color de marca, el logotipo y la navegación, que indica la página actual.
(HU-F10-01, HU-F10-03)

- **CA-F10-02.1** (página actual)
  Given un usuario está en una página que tiene enlace en la navegación
  When mira la navegación
  Then el enlace de esa página se distingue de los demás por algo más que el color
  And los lectores de pantalla lo identifican como la página actual, y solo a ese
- **CA-F10-02.2** (página sin enlace)
  Given un usuario está en una página que no tiene enlace en la navegación, como "Página no encontrada"
  When mira la navegación
  Then ningún enlace aparece como la página actual
- **CA-F10-02.3** (todo a la vista)
  Given la pantalla de un móvil de 320 píxeles de ancho y un administrador con la sesión iniciada
  When abre cualquier página
  Then ve todos los enlaces, su nombre y "Cerrar sesión", sin menús ocultos (C-05)

### RF-F10-03 · Formularios y avisos
Los formularios se presentan en una columna de campos, con cada etiqueta a la vista y cada error junto a su campo.
Los anchos de este documento son con el tamaño de letra normal: con la letra más grande, una pantalla ancha pasa a
comportarse como una estrecha (C-07).
(HU-F10-01, HU-F10-02)

- **CA-F10-03.1** (errores)
  Given un formulario con errores
  When se muestran
  Then cada campo erróneo se distingue de los demás por algo más que el color, con su mensaje entre la etiqueta y el campo
  And el resumen de errores aparece antes del primer campo
- **CA-F10-03.2** (móvil)
  Given una pantalla de menos de 768 píxeles de ancho
  When se abre un formulario
  Then cada etiqueta está encima de su campo, y el campo ocupa todo el ancho disponible
- **CA-F10-03.3** (ordenador)
  Given una pantalla de 768 píxeles de ancho o más
  When se abre un formulario
  Then las etiquetas forman una columna a la izquierda, y los campos, otra a su derecha, alineados entre sí
- **CA-F10-03.4** (confirmación)
  Given Ana guarda su nombre en el perfil
  When aparece "Nombre guardado"
  Then el mensaje se ve junto al botón que ha pulsado, sin que se muevan los campos

### RF-F10-04 · Datos en filas
Los datos del perfil, las cuentas de demo y las bibliotecas asignadas se presentan en filas separadas por líneas, con el
nombre de cada dato y su valor. (HU-F10-02)

- **CA-F10-04.1** (perfil)
  Given Javier abre su perfil en una pantalla de 768 píxeles de ancho o más
  When mira sus datos
  Then los nombres de los datos están alineados entre sí, y los valores también
- **CA-F10-04.2** (textos largos)
  Given un usuario con un nombre de 100 caracteres sin espacios y un email largo
  When abre su perfil en una pantalla de 320 píxeles de ancho
  Then los dos se leen enteros, sin salirse de la pantalla

## 6. Requisitos no funcionales

| ID | Requisito | Verificación |
|---|---|---|
| **RNF-F10-01** | **Sin pérdidas:** F10 no cambia textos, comportamiento ni direcciones. Todos los criterios de F00 y F01 se siguen cumpliendo. | [test] los existentes, sin debilitar ninguno |
| **RNF-F10-02** | **Contraste:** el texto tiene al menos 4,5:1; los bordes de los campos, el indicador de foco y los demás elementos necesarios, 3:1 (WCAG 2.2 AA, 1.4.3 y 1.4.11). | [test] + [revisión] |
| **RNF-F10-03** | **Foco visible:** todo elemento que recibe el foco con el teclado muestra un indicador de al menos 2 píxeles, que ningún otro elemento tapa (2.4.7 y 2.4.11). También el encabezado de la página, cuando recibe el foco al navegar con el teclado (C-08). | [test] + [revisión] |
| **RNF-F10-04** | **Adaptación:** entre 320 y 1920 píxeles de ancho, y con el texto al 200 %, no hay desplazamiento horizontal ni contenido cortado o superpuesto (1.4.4 y 1.4.10). | [test] + [revisión] |
| **RNF-F10-05** | **Tamaño para tocar:** botones, campos y enlaces de la navegación miden al menos 44 píxeles de alto. Los demás enlaces mantienen los 24 de F01, y los que van dentro de una frase no tienen mínimo (C-09). | [test] |
| **RNF-F10-06** | **Movimiento:** solo hay cambios de estado breves, de 200 milisegundos como máximo. Con `prefers-reduced-motion`, ninguno. | [test] + [revisión] |
| **RNF-F10-07** | **Un solo origen del estilo:** cada color se define una vez, como variable CSS con nombre según su uso (`--color-texto`, `--color-accion`). Los componentes no contienen valores de color sueltos. Se declara `color-scheme: light`. | [test] |
| **RNF-F10-08** | **Letra propia:** la letra se sirve desde la propia web, sin peticiones a terceros. Si no carga, la página se lee con la del sistema desde el primer momento. | [test] |
| **RNF-F10-09** | **Rendimiento:** el estilo y la letra añaden como máximo 60 kB comprimidos a la primera carga de un texto en español (C-10). | [test] |

Criterios de los RNF verificables por test:

- **CA-RNF-F10-01.1** Given los tests de F00 y F01, When se ejecutan con el nuevo aspecto, Then todos pasan, And ninguno se ha eliminado ni comprueba menos que antes.
- **CA-RNF-F10-02.1** Given cada página en los estados que ya revisa F01, When se analiza con la herramienta automática de accesibilidad, Then no hay infracciones de WCAG 2.2 AA y el contraste de todo el texto se ha podido evaluar.
- **CA-RNF-F10-03.1** Given cualquier página, When se recorre con el tabulador, Then cada elemento enfocado muestra el indicador de foco.
- **CA-RNF-F10-04.1** Given cada página con anchos de 320, 768 y 1280 píxeles, When se abre, Then no hay desplazamiento horizontal.
- **CA-RNF-F10-05.1** Given cada página en una pantalla de 320 píxeles de ancho, When se miden los botones, los campos y los enlaces de la navegación, Then todos tienen al menos 44 píxeles de alto.
- **CA-RNF-F10-06.1** Given la preferencia de movimiento reducido, When cambia el estado de cualquier elemento, Then el cambio es inmediato.
- **CA-RNF-F10-07.1** Given el código de la web, When se buscan valores de color fuera del archivo que los define, Then no hay ninguno.
- **CA-RNF-F10-08.1** Given cualquier página, When se carga, Then no se hace ninguna petición a otro servidor.
- **CA-RNF-F10-08.2** Given el archivo de la letra no se puede descargar, When se abre una página, Then el texto se ve con la letra del sistema.
- **CA-RNF-F10-09.1** Given la web compilada, When se mide lo que añaden el estilo y la letra a la primera carga, Then son como máximo 60 kB comprimidos.

## 7. Casos límite

- **Nombre de usuario largo en la cabecera** (hasta 100 caracteres): se parte en varias líneas; no empuja "Cerrar sesión" fuera
  de la pantalla (RNF-F10-04).
- **Nombre de biblioteca largo:** el tejuelo crece y parte el texto; no se recorta.
- **Alto contraste de Windows** (colores forzados): los campos, los botones, el tejuelo y la página actual se siguen
  distinguiendo, porque tienen borde y no solo color de fondo.
- **Mensaje de cierre fallido en la cabecera** (CA-F01-03.6): se lee en una banda del color de error, a todo el ancho (C-11).
- **Estados de espera y de error de F01** ("Comprobando la sesión…", "Cargando las bibliotecas…", "Reintentar"): usan el
  mismo estilo.
- **Página con poco contenido:** la zona blanca llega hasta el final de la ventana.

## 8. Fuera de alcance

- **Modo oscuro.** Los colores quedan definidos por su uso para poder añadirlo.
- **Pantallas de disponibilidad, franjas y puestos** (F03 y F04). Las dibujadas en la propuesta eran un avance.
- Cambiar los textos o el contenido de las páginas, también la de inicio.
- Emails (F07).
- Impresión.
- Un catálogo de componentes aparte (Storybook o similar).

## 9. Preguntas abiertas

Ninguna. Todas resueltas en §10.

## 10. Clarificaciones

### Sesión 2026-12-24 (antes de especificar)

| ID | Pregunta / ambigüedad | Decisión | Impacto en la spec |
|---|---|---|---|
| C-01 | ¿Qué composición? | "Horario", entre tres propuestas dibujadas con los mismos colores y la misma letra | §4 |
| C-02 | ¿Modo oscuro? | No por ahora | §8, RNF-F10-07 |
| C-03 | ¿Antes o después de F02? | Antes: hay pocas pantallas, y F02 nace con el estilo | Mapa de features |

### Sesión 2026-12-24 (preguntas abiertas y revisión de la v0.1)

| ID | Pregunta / ambigüedad | Decisión | Impacto en la spec |
|---|---|---|---|
| C-04 | P-01: ¿el logotipo es un enlace a la página de inicio? | No. "Inicio" está al lado: serían dos enlaces seguidos al mismo sitio para quien usa teclado o lector de pantalla | CA-F10-01.1 |
| C-05 | P-02: ¿el menú se oculta en el móvil? | No. Son como mucho cuatro elementos y se reparten en varias líneas | CA-F10-02.3 |
| C-06 | P-03: ¿hay icono para la pestaña? | Sí, un tejuelo con "SL" | Nuevo CA-F10-01.3 |
| C-07 | ¿Qué pasa en un ordenador si la persona aumenta la letra al 200 %? Los 768 píxeles podrían dejar dos columnas estrechas | El límite se mide según el tamaño de la letra: con la letra grande se pasa a una columna | RF-F10-03 |
| C-08 | Al navegar, el encabezado recibe el foco (F01). ¿Muestra el indicador? | Sí, si se navega con el teclado: ayuda a saber dónde se está. Con el ratón, no | RNF-F10-03 |
| C-09 | ¿El mínimo de 44 píxeles vale para un enlace dentro de una frase, como "Regístrate"? | No: separaría las líneas. WCAG también los exceptúa | RNF-F10-05 |
| C-10 | ¿Los 60 kB cuentan los caracteres de otros idiomas? | No: ese archivo solo se descarga si un nombre los usa, como "Łukasz" | RNF-F10-09 |

### Sesión 2026-12-24 (al planificar T-F10-03)

| ID | Pregunta / ambigüedad | Decisión | Impacto en la spec |
|---|---|---|---|
| C-11 | El mensaje de cierre fallido, ¿va sobre el color de marca o como en la composición elegida? | Como en la composición: en una banda del color de error. Sobre el verde se confundiría con el resto de la cabecera | §7 |
