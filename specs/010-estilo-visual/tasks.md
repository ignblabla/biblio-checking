# F10 · Diseño visual — Tareas

> Estado: **v0.5** · Fecha: 2026-12-25 (v0.2: T-F10-03 con `useMatch`; v0.3: archivos de T-F10-06; v0.4: decisiones de T-F10-07; v0.5: las capturas del README pasan a M12) · Deriva de: `spec.md` v0.3 y `plan.md` v0.10
> Reglas: una tarea = un commit · cada tarea deja el repositorio en verde (tipos, lint, tests y E2E)
> · ninguna tarea introduce decisiones de diseño nuevas (si aparece una, se vuelve a `plan.md`).
> **Responsable:** 🤖 Claude Code (tú revisas) · 🧑 Tú, a mano (decisiones, revisión visual, verificación).

## Resumen y orden

| Tarea | Título | Resp. | Depende de | Requisitos | Estado |
|---|---|---|---|---|---|
| T-F10-01 | Informe más claro del script de mutaciones | 🤖 | — | Técnica | ✅ |
| T-F10-02 | Base: letra, variables e icono | 🤖 | 01 | RF-F10-01, RNF-F10-06 a RNF-F10-09 | ✅ |
| T-F10-03 | Cabecera, tejuelo y zona de contenido | 🤖 | 02 | RF-F10-01, RF-F10-02, RNF-F10-03, RNF-F10-05 | ✅ |
| T-F10-04 | Formularios y avisos | 🤖 | 03 | RF-F10-03, RNF-F10-05 | ✅ |
| T-F10-05 | Datos en filas y estados | 🤖 | 04 | RF-F10-01, RF-F10-04, RNF-F10-07 | ✅ |
| T-F10-06 | Tests E2E de toda la web | 🤖 | 05 | RNF-F10-01 a RNF-F10-06 | ✅ |
| T-F10-07 | Auditoría con las skills de diseño | 🤖 + 🧑 | 06 | RNF-F10-02 a RNF-F10-06 | ✅ |
| T-F10-08 | Revisión manual | 🧑 | 07 | RNF-F10-02, RNF-F10-03, RNF-F10-04, RNF-F10-06, spec §7 | ✅ |
| T-F10-09 | Matriz de trazabilidad y README | 🤖 + 🧑 | 08 | Todos | ✅ |
| T-F10-10 | Fusionar y verificar el despliegue | 🧑 | 09 | Todos | ⬜ |

Van en fila: casi todas tocan los mismos componentes.

**En todas las tareas 🤖 de la 02 a la 07:**
- Los tests de F01 se ejecutan completos. Si uno falla, primero se comprueba si su criterio se sigue cumpliendo. Cada test
  de F00 o F01 modificado se justifica en el resumen, y nunca comprueba menos que antes (CA-RNF-F10-01.1).
- Los textos no cambian. Tampoco las direcciones ni el comportamiento.
- En los E2E, después de pulsar un enlace se espera el `h1` de la página nueva antes de escribir.
- El propietario mira el resultado en el navegador, en ancho de móvil y de ordenador, antes del commit.

---

## Detalle

### T-F10-01 · Informe más claro del script de mutaciones · 🤖 · técnica
- **Requisitos:** ninguno; mejora la herramienta antes de usarla en F10.
- **Alcance:** en `.claude/skills/implementar-tarea/scripts/mutaciones.mjs`, por cada test que falla, mostrar la primera línea
  del mensaje y el archivo y la línea. Marcar como `NO ESPERADO` el que falla sin estar en `esperados`.
- **Fuera:** cambiar qué cuenta como detectada, qué se copia o qué se borra.
- **Hecho cuando:** con una lista de `apps/web` y otra de `e2e`, el informe muestra mensaje y línea, y un fallo no esperado
  sale marcado. El diff del script se aprueba antes de ejecutarlo.
- **Commit:** `chore: mostrar el motivo de cada fallo en el script de mutaciones`

### T-F10-02 · Base: letra, variables e icono · 🤖 · RNF
- **Requisitos:** CA-F10-01.3, CA-RNF-F10-06.1 (base), CA-RNF-F10-07.1, CA-RNF-F10-08.1, CA-RNF-F10-08.2, CA-RNF-F10-09.1
- **Plan:** D-F10-01 a D-F10-05, D-F10-09, D-F10-10
- **Alcance:** la dependencia de la letra, versión exacta; `"types": ["vite/client"]`; `estilos/variables.css` y
  `estilos/base.css`, importados en `main.tsx`; `public/favicon.svg` y su enlace en `index.html`; `estilos/colores.test.ts`;
  y `e2e/estilo.spec.ts` con el icono, las peticiones al mismo origen, la letra bloqueada y el peso.
- **Fuera:** cambiar componentes. El fondo de la página sigue blanco hasta T-F10-03, porque el gris no lleva texto.
- **Hecho cuando:** los tests están en verde, y vistos en rojo con mutaciones: un color suelto en un componente, una letra
  pedida a otro servidor, el icono sin archivo y un límite de peso superado.
- **Commit:** `feat: añadir la letra, los colores y el icono de SitioLibre`

### T-F10-03 · Cabecera, tejuelo y zona de contenido · 🤖 · RF
- **Requisitos:** CA-F10-01.1, CA-F10-02.1, CA-F10-02.2, CA-F10-02.3; CA-RNF-F10-03.1 y CA-RNF-F10-05.1 (cabecera); spec §7 (nombre
  largo, aviso de cierre fallido, poco contenido, alto contraste)
- **Plan:** D-F10-06, D-F10-07, D-F10-09
- **Alcance:** `Tejuelo`, `Pagina` y `NavegacionPrincipal` con sus módulos CSS; página actual con `useMatch` y
  `aria-current`; "Cerrar sesión", sobre el color de marca, y su error, en una banda; fondo de página y zona blanca hasta el final de la ventana.
- **Fuera:** el interior de los formularios y los datos.
- **Hecho cuando:** tests unitarios y E2E de los cuatro criterios en verde, también en "Página no encontrada" y con un
  nombre de 100 caracteres a 320 px. Mutaciones: comparar solo el principio de la ruta, página actual solo con color, y cabecera sin
  `flex-wrap`.
- **Commit:** `feat: dar estilo a la cabecera y marcar la página actual`

### T-F10-04 · Formularios y avisos · 🤖 · RF
- **Requisitos:** CA-F10-03.1, CA-F10-03.2, CA-F10-03.3, CA-F10-03.4; CA-RNF-F10-05.1 (formularios)
- **Plan:** D-F10-06, D-F10-08, D-F10-09
- **Alcance:** `CampoFormulario` y `Formulario` con sus módulos CSS: orden etiqueta, error, ayuda y campo; rejilla desde
  `48rem`; resumen de errores antes del primer campo; confirmación junto al botón, en una línea reservada. Botones.
- **Fuera:** la validación, los mensajes, el foco tras enviar y las regiones de aviso, que no cambian.
- **Hecho cuando:** los cuatro criterios en verde en registro, inicio de sesión y perfil. Los tests de foco y avisos de F01
  pasan sin cambios. Mutaciones: error después del campo, corte en otro ancho, y confirmación sin línea reservada.
- **Commit:** `feat: dar estilo a los formularios y a sus avisos`

### T-F10-05 · Datos en filas y estados · 🤖 · RF
- **Requisitos:** CA-F10-01.2, CA-F10-04.1, CA-F10-04.2, CA-RNF-F10-07.1; spec §7 (biblioteca con nombre largo, estados de espera
  y de error)
- **Plan:** D-F10-05, D-F10-06, §2
- **Alcance:** `Datos` en el perfil y las cuentas de demo; bibliotecas asignadas en filas con su tejuelo; "Comprobando la
  sesión…", "Cargando las bibliotecas…", "Reintentar" y "Página no encontrada" con el mismo estilo; eliminar
  `componentes/estilos.ts`.
- **Fuera:** añadir datos o acciones.
- **Hecho cuando:** los criterios en verde y ningún archivo importa `estilos.ts`. Mutaciones: datos sin rejilla, texto largo
  sin partir y biblioteca sin tejuelo.
- **Commit:** `feat: mostrar los datos en filas y las bibliotecas como tejuelos`

### T-F10-06 · Tests E2E de toda la web · 🤖 · test
- **Requisitos:** CA-RNF-F10-01.1, CA-RNF-F10-02.1, CA-RNF-F10-03.1, CA-RNF-F10-04.1, CA-RNF-F10-05.1, CA-RNF-F10-06.1
- **Plan:** §5
- **Alcance (solo tests):** en un archivo nuevo, `e2e/estilo-paginas.spec.ts`, recorrer todas las páginas y los estados que
  define `accesibilidad.spec.ts`. Esos estados pasan, sin cambiarlos, a `e2e/estados.ts`, para compartirlos:
  - a 320, 768 y 1280 px, sin desplazamiento horizontal;
  - a 320 px, 44 px de alto en botones, campos y enlaces de la navegación;
  - con el tabulador, contorno de 2 px o más en cada parada, y también en el `h1` al navegar con el teclado;
  - con movimiento reducido, ninguna transición ni animación; sin él, ninguna de más de 200 ms.
- **Fuera:** cambiar la aplicación. Si un test descubre un fallo, se para y se decide.
- **Hecho cuando:** en verde en local y en la CI, y cada comprobación vista en rojo con una mutación. Se anota cuánto
  tardan los E2E antes y después.
- **Commit:** `test: comprobar anchos, tamaños, foco y movimiento en toda la web`

### T-F10-07 · Auditoría con las skills de diseño · 🤖 + 🧑 · validación
- **Requisitos:** RNF-F10-02 a RNF-F10-06 · **Plan:** D-F10-11
- **Alcance:** `impeccable` (`audit` y su detector) y `review-animations`, **solo para informar**, con la spec como regla y su
  lista de "lo que no se usa". Tabla de hallazgos: qué, dónde, requisito y propuesta. Tú decides cada uno: se corrige, se
  descarta con motivo o pasa a la lista de pendientes. Después, 🤖 corrige los aceptados.
- **Fuera:** `init`, `document`, `hooks`, y crear `PRODUCT.md` o `DESIGN.md`. Un hallazgo que cambie la spec se decide antes.
- **Decisiones (2026-12-25), por número de hallazgo:**
  - 1, un título se sale con la letra al 200 % (RNF-F10-04): **se corrige**, con test.
  - 2, la negrita del enlace actual mueve los demás de 3 a 7 px: pendiente, para M10.
  - 3, todo el JavaScript en un archivo de 139 kB comprimido: pendiente, para cuando F02 a F04 añadan páginas.
  - 4, en el móvil la página baja al llegar la sesión, 52 o 104 px: pendiente, para M10.
  - 5, los campos obligatorios no se indican a la vista: descartado. Lo son todos, y el error dice qué falta.
  - 6, sin modo oscuro: descartado (C-02).
  - 7, encoger los botones y dejar algo de movimiento con movimiento reducido: descartado (D-F10-09, RNF-F10-06).
- **Hecho cuando:** ningún hallazgo queda sin decisión, y los tests siguen en verde.
- **Commit:** `fix: corregir los hallazgos de la auditoría de diseño` (si no hay cambios de código, no hay commit propio)

### T-F10-08 · Revisión manual · 🧑 · validación
- **Requisitos:** RNF-F10-02, RNF-F10-03, RNF-F10-04, RNF-F10-06, spec §7 · **Plan:** §5
- **Pasos, anotando lo que se ve en cada uno:**
  1. Todas las páginas solo con el teclado: el foco se ve siempre y nada lo tapa.
  2. Zoom del navegador al 200 %, y después la letra del navegador en "Muy grande": una columna y nada cortado.
  3. Alto contraste de Windows: se distinguen campos, botones, tejuelo y página actual.
  4. Narrador: registro con errores, y página actual en la navegación.
  5. Ventana de 1920 px de ancho.
- **Hecho cuando:** los cinco pasos tienen resultado y fecha. Un fallo se corrige en su propio commit y se repite el paso.
- **Sin commit propio:** el resultado va a la matriz.

### T-F10-09 · Matriz de trazabilidad y README · 🤖 + 🧑 · validación
- **Requisitos:** todos · **Plan:** todo
- **Alcance:** `specs/010-estilo-visual/traceability.md` como las anteriores (criterio → prueba, lectura inversa, parciales,
  desviaciones y revisiones). En el README, la letra y su licencia OFL 1.1. Las capturas pasan a M12, con el README de
  portfolio: con F02 a F04, la web tendrá más que enseñar.
- **Hecho cuando:** los 22 criterios tienen prueba o un 🟡 con su motivo; matriz validada; `spec.md` en "implementada".
- **Commit:** `docs: validar la matriz de trazabilidad de F10`

### T-F10-10 · Fusionar y verificar el despliegue · 🧑 · despliegue
- **Requisitos:** todos
- **Alcance:** PR a `main` con la CI en verde, merge commit, y recorrido en la demo con el ordenador y con un móvil real:
  inicio, inicio de sesión con cada cuenta de demo, perfil y administración.
- **Hecho cuando:** la demo muestra la versión fusionada y el recorrido sale bien. No se cambian el nombre ni la contraseña
  de las cuentas de demo.
- **Sin commit propio:** el ✅ se anota en el primer commit de la siguiente rama.
