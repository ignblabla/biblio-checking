# F02 · Catálogo de espacios — Tareas

> Estado: **v0.17** · Fecha: 2026-12-30 (v0.2: notas de la preparación de T-F02-01; v0.3: notas de su cierre; v0.4: notas de T-F02-02; v0.5: notas de la preparación de T-F02-03; v0.6: notas de su cierre; v0.7: notas de T-F02-04; v0.8: nota de la preparación de T-F02-05; v0.9: decisiones para T-F02-07; v0.10: notas de su cierre; v0.11: tests previos de T-F02-08; v0.12: notas de su cierre; v0.13: notas de T-F02-09 y T-F02-10; v0.14: notas de su cierre; v0.15: CA-F02-05.4 en T-F02-11; v0.16: notas de su cierre; v0.17: decisiones para T-F02-12) · Deriva de: `spec.md` v0.4 y `plan.md` v0.16
> Reglas: una tarea = un commit · cada tarea deja el repositorio en verde (tipos, lint, tests y E2E)
> · ninguna tarea introduce decisiones de diseño nuevas (si aparece una, se vuelve a `plan.md`).
> **Responsable:** 🤖 Claude Code (tú revisas) · 🧑 Tú, a mano (revisión visual, decisiones, verificación).

## Resumen y orden

| Tarea | Título | Resp. | Depende de | Requisitos | Estado |
|---|---|---|---|---|---|
| T-F02-01 | Reglas compartidas del catálogo | 🤖 | — | RF-F02-02, RF-F02-03, RF-F02-06, RNF-F02-02 | ✅ |
| T-F02-02 | Tablas y catálogo inicial | 🤖 | 01 | RF-F02-07, RNF-F02-03 | ✅ |
| T-F02-03 | API: ver bibliotecas y salas | 🤖 | 02 | RF-F02-01, RF-F02-04, RNF-F02-01 | ✅ |
| T-F02-04 | API: salas, y base de todos los cambios | 🤖 | 03 | RF-F02-02, RF-F02-05, RNF-F02-01 a 03 | ✅ |
| T-F02-05 | API: puestos | 🤖 | 04 | RF-F02-03, RF-F02-04, RF-F02-05, RNF-F02-01, RNF-F02-03 | ✅ |
| T-F02-06 | API: horario | 🤖 | 04 | RF-F02-06, RNF-F02-01, RNF-F02-03 | ✅ |
| T-F02-07 | Restablecimiento de la demo | 🤖 | 05, 06 | RF-F02-07 | ✅ |
| T-F02-08 | Separar el envío de los formularios | 🤖 | 07 | Técnica (RNF-F02-06) | ✅ |
| T-F02-09 | Web: páginas de biblioteca y de sala | 🤖 | 08 | RF-F02-01, RF-F02-04, RF-F02-06, RF-F02-07 | ✅ |
| T-F02-10 | Web: crear, renombrar y eliminar salas | 🤖 | 09 | RF-F02-02, RF-F02-05, RNF-F02-04, RNF-F02-06 | ✅ |
| T-F02-11 | Web: puestos | 🤖 | 10 | RF-F02-03, RF-F02-04, RF-F02-05, RNF-F02-04 | ✅ |
| T-F02-12 | Web: cambiar el horario | 🤖 | 11 | RF-F02-06, RNF-F02-06 | ✅ |
| T-F02-13 | Recorridos E2E, accesibilidad y anchos | 🤖 | 12 | RNF-F02-04 a RNF-F02-06 | ⬜ |
| T-F02-14 | Revisión manual | 🧑 | 13 | RNF-F02-04, RF-F02-06 | ⬜ |
| T-F02-15 | Matriz de trazabilidad y README | 🤖 + 🧑 | 14 | Todos | ⬜ |
| T-F02-16 | Fusionar y verificar el despliegue | 🧑 | 15 | Todos | ⬜ |

Primero los datos (01 y 02), después la API (03 a 07), después la web (08 a 12) y al final la validación (13 a 16).

**En todas las tareas 🤖:**
- Un criterio que tiene parte en la API y parte en la web se prueba en las dos tareas. El resumen dice qué parte cubre cada una.
- Cada operación nueva de la API se añade a la lista de la matriz de permisos (CA-RNF-F02-01.1) en la misma tarea.
- La biblioteca ajena de los tests está asignada a **otro** administrador. "No cambia nada" se comprueba leyendo la base de datos.
- Los tests de F00, F01 y F10 que haya que modificar se justifican en el resumen, y nunca comprueban menos que antes.
- Desde la 09: cada operación nueva que use la web se añade a `e2e/api-simulada.ts`; cada página o estado nuevo, a
  `e2e/estados.ts` y a las rutas y totales de `e2e/estilo-paginas.spec.ts`. En los E2E, después de un enlace se espera el `h1`.
- Desde la 09, el propietario mira el resultado en el navegador, en ancho de móvil y de ordenador, antes del commit.

---

## Detalle

### T-F02-01 · Reglas compartidas del catálogo · 🤖 · RF
- **Requisitos:** CA-F02-02.3, CA-F02-03.4, CA-F02-06.2, CA-F02-06.3, CA-F02-06.4 (la regla; la respuesta, en las tareas de la API)
- **Plan:** D-F02-11, D-F02-18, §5
- **Alcance:** `packages/compartido/src/catalogo.ts` con los esquemas del nombre de sala, de los puestos y del horario, y la
  función que forma el código; `DetalleBiblioteca` y `DetalleSala` en `administracion.ts`; los tres códigos nuevos en `errores.ts`.
- **Fuera:** usarlos en la API o en la web. Excepción aprobada: `validacion-catalogo.test.ts` en la web, solo con tests.
- **Hecho cuando:** cada borde de plan §8 tiene su test. Mutaciones: 60 → 61, 30 → 31, 24:00 rechazado y apertura igual al cierre
  aceptada.
- **Commit:** `feat: definir las reglas de salas, puestos y horario`

### T-F02-02 · Tablas y catálogo inicial · 🤖 · RF
- **Requisitos:** CA-F02-07.1 (datos), CA-F02-07.5 (carga repetida); restricciones de RNF-F02-03
- **Plan:** D-F02-01, D-F02-02, D-F02-07, D-F02-09, §4, §6
- **Alcance:** `esquema.ts`, la migración `0002_catalogo.sql` retocada, `catalogo-inicial.ts` y `datos-iniciales.ts`. Los
  datos iniciales pasan por las reglas de la 01, y la zona horaria se valida.
- **Fuera:** la API. El restablecimiento (07), aunque la tabla `restablecimiento_demo` se crea aquí.
- **Hecho cuando:** la migración funciona en una base de datos vacía y en una con las bibliotecas de F01; cada restricción de §4
  rechaza su caso; cargar dos veces no cambia nada, y tras borrar todas las salas tampoco reaparecen. El SQL se revisa
  entero antes de aplicarlo en local.
- **Commit:** `feat: crear las tablas del catálogo y sus datos iniciales`

### T-F02-03 · API: ver bibliotecas y salas · 🤖 · RF
- **Requisitos:** CA-F02-01.1, CA-F02-01.2, CA-F02-01.4, CA-F02-04.1, CA-F02-06.5 (zona horaria en la respuesta);
  CA-RNF-F02-01.1 y CA-RNF-F02-01.2 (consultas)
- **Plan:** D-F02-05, §5
- **Alcance:** `GET B` ampliada y `GET B/salas/:idSala`. La lista de operaciones de la matriz de permisos, y el test que falla si
  hay una ruta de la administración que no está en ella.
- **Fuera:** cambiar datos.
- **Hecho cuando:** los criterios en verde, y visto en rojo el test de la matriz al añadir una ruta sin declarar. Mutaciones:
  buscar la sala sin su biblioteca, y contar como habilitados todos los puestos.
- **Nota de T-F02-01:** PostgreSQL devuelve las horas como `08:00:00`, y el contrato es `08:00`.
- **Nota de T-F02-02:** el helper `crearBiblioteca` devuelve solo `id` y `nombre`. Los tests de F01 que lo comparan con la
  respuesta de `GET B` se amplían aquí.
- **Commit:** `feat: consultar una biblioteca y sus salas desde la API`

### T-F02-04 · API: salas, y base de todos los cambios · 🤖 · RF
- **Requisitos:** CA-F02-02.1 a CA-F02-02.6, CA-F02-05.2 (API), CA-F02-05.4 (API); CA-RNF-F02-01.1, CA-RNF-F02-01.2,
  CA-RNF-F02-02.1, CA-RNF-F02-03.1, CA-RNF-F02-03.4
- **Plan:** D-F02-03, D-F02-04, D-F02-09, D-F02-19, §5
- **Alcance:** la comprobación de origen, la función común de los cambios y las tres operaciones de salas.
- **Fuera:** puestos y horario.
- **Hecho cuando:** los criterios en verde, con peticiones simultáneas de verdad. Mutaciones: quitar el bloqueo de la
  biblioteca, el filtro por administrador, la comprobación de origen y el índice que no distingue mayúsculas.
- **Nota de T-F02-03:** `OPERACIONES` solo admite `GET`: hay que ampliarlo con los demás métodos, el cuerpo y la cabecera
  `Origin`.
- **Commit:** `feat: crear, renombrar y eliminar salas desde la API`

### T-F02-05 · API: puestos · 🤖 · RF
- **Requisitos:** CA-F02-03.1 a CA-F02-03.6, CA-F02-04.2, CA-F02-04.3, CA-F02-04.4, CA-F02-05.1; CA-RNF-F02-01.1,
  CA-RNF-F02-01.2, CA-RNF-F02-03.2
- **Plan:** D-F02-05, D-F02-10, §5
- **Alcance:** añadir puestos, habilitar o deshabilitar uno, y eliminarlo.
- **Fuera:** acciones sobre varios puestos a la vez (spec §7).
- **Hecho cuando:** los criterios en verde. Mutaciones: aceptar una parte de los puestos pedidos, buscar un puesto sin su sala, y
  dar error al deshabilitar uno ya deshabilitado.
- **Nota de T-F02-01:** falta el esquema de `{ "habilitado": … }`: se añade a `catalogo.ts` en esta tarea.
- **Nota de T-F02-04:** las rutas se declaran con `definirCambio` y se añaden a `OPERACIONES` con sus cuerpos: así heredan los
  tests de permisos, origen y bloqueo. `exigirSala` es privada de `salas.ts`: hay que exportarla.
- **Commit:** `feat: añadir, deshabilitar y eliminar puestos desde la API`

### T-F02-06 · API: horario · 🤖 · RF
- **Requisitos:** CA-F02-06.1 a CA-F02-06.4; CA-RNF-F02-01.1, CA-RNF-F02-03.3
- **Plan:** D-F02-01, D-F02-03, §5
- **Alcance:** `PUT B/horario`, que sustituye los siete días.
- **Fuera:** cierres excepcionales (F05).
- **Hecho cuando:** los criterios en verde; un día repetido en la petición se rechaza; un horario con un día no válido deja el
  anterior intacto. Mutaciones: no borrar los días anteriores, y quitar el bloqueo.
- **Nota de T-F02-01:** sin ningún error con campo, la respuesta es `400 PETICION_NO_VALIDA` (D-F02-18).
- **Nota de T-F02-04:** la ruta, como las de los puestos: con `definirCambio` y en `OPERACIONES`.
- **Commit:** `feat: guardar el horario de una biblioteca desde la API`

### T-F02-07 · Restablecimiento de la demo · 🤖 · RF
- **Requisitos:** CA-F02-07.2, CA-F02-07.3, CA-F02-07.5
- **Plan:** D-F02-06, D-F02-07, D-F02-08, D-F02-20
- **Alcance:** `restablecimiento.ts`, y su uso en las consultas y en la función común de los cambios, solo con `MODO_DEMO=true`. La lectura
  de una biblioteca como una sola foto (C-05).
- **Fuera:** el aviso en la web (09).
- **Hecho cuando:** con el reloj inyectado, a los 59 minutos sigue el cambio y a los 60 no; un segundo cambio no alarga el plazo;
  un cambio rechazado no lo empieza; dos peticiones simultáneas restablecen una vez; una biblioteca que no es de la demo no se
  toca; y sin modo demo no ocurre nunca. Una consulta que coincide con un cambio no mezcla datos. Mutaciones: contar desde el
  último cambio, y restablecer sin modo demo.
- **Nota de T-F02-02:** `vaciarTablas` no toca `restablecimiento_demo`: los tests ponen `primer_cambio` a nulo.
- **Nota de T-F02-03:** el horario y las salas de una biblioteca se leen en consultas separadas: resuelto en C-05.
- **Nota de T-F02-04:** va dentro de `ejecutarCambio` (`cambios.ts`). Un rechazo lanza `ErrorCambio` y deshace la transacción:
  por eso no anota nada.
- **Nota de T-F02-05 y T-F02-06:** guardar algo sin cambiar nada cuenta como primer cambio: resuelto en C-04.
- **Commit:** `feat: restablecer el catálogo de la demo una hora después de un cambio`

### T-F02-08 · Separar el envío de los formularios · 🤖 · técnica
- **Requisitos:** ninguno nuevo; prepara RNF-F02-06.
- **Plan:** D-F02-16
- **Alcance:** `useEnvioFormulario`, extraído de `Formulario`, y los campos de número en `CampoFormulario`.
- **Fuera:** cambiar cualquier comportamiento o test que ya existe.
- **Antes de separar nada:** tres E2E en un archivo nuevo, `e2e/envio-formularios.spec.ts`, para lo que hoy ningún test protege:
  repetir el envío con datos ya no válidos mientras el primero está en curso no cambia nada; con `alEnviar`, sigue "Enviando…" y
  lo escrito hasta cambiar de página; y el foco llega al campo cuando su error ya está asociado. En verde con el código de antes.
- **Hecho cuando:** todos los tests y E2E de F01 y F10, y los tres nuevos, pasan **sin modificarlos**.
- **Commit:** `refactor: separar el envío de los formularios en un hook`

### T-F02-09 · Web: páginas de biblioteca y de sala · 🤖 · RF
- **Requisitos:** CA-F02-01.1 a CA-F02-01.5, CA-F02-04.1, CA-F02-06.5, CA-F02-07.4
- **Plan:** D-F02-12, D-F02-13 (sin el cuadro), D-F02-17
- **Alcance:** los nombres de biblioteca pasan a ser enlaces; `PaginaBiblioteca` y `PaginaSala`, de solo lectura; `Migas`; el aviso
  de la demo; y `servicios/catalogo.ts`.
- **Fuera:** cambiar datos. Los puestos todavía no son botones.
- **Hecho cuando:** los criterios en verde, también con la biblioteca ajena, sin salas, cargando y sin conexión.
- **Nota de T-F02-07:** al restablecer la demo, las salas y los puestos cambian de id. Una página de sala abierta desde antes recibe
  404: se trata como cualquier recurso que ya no existe (D-F02-17). Vale también para 10, 11 y 12.
- **Nota de T-F02-08:** `servicios/catalogo.ts` hace todas sus peticiones con `fetchConLimite`: es quien pone los 6 y los 15
  segundos, no el hook.
- **Commit:** `feat: ver una biblioteca y sus salas en la web`

### T-F02-10 · Web: crear, renombrar y eliminar salas · 🤖 · RF
- **Requisitos:** CA-F02-02.1 a CA-F02-02.6, CA-F02-05.2, CA-F02-05.3, CA-F02-05.4; CA-RNF-F02-04.2 y CA-RNF-F02-06.1 (salas)
- **Plan:** D-F02-14, D-F02-15, D-F02-17
- **Alcance:** los dos formularios de sala, `CuadroConfirmacion` y el aviso tras eliminar.
- **Fuera:** los puestos.
- **Hecho cuando:** los criterios en verde, y el foco comprobado al confirmar, al cancelar y con Escape. Mutaciones: no devolver el
  foco, y permitir dos envíos.
- **Nota de T-F02-04:** un `DELETE` sin cuerpo no debe enviar `Content-Type: application/json`: Fastify lo rechaza con 400.
- **Nota de T-F02-08:** los campos de sala y de puestos llevan `autocompletar: 'off'`; los números, `tipo: 'numero'`, que sigue
  siendo texto. La 11 lo convierte dentro de `validar`.
- **Commit:** `feat: gestionar las salas en la web`

### T-F02-11 · Web: puestos · 🤖 · RF
- **Requisitos:** CA-F02-03.1 a CA-F02-03.6, CA-F02-04.2, CA-F02-04.3, CA-F02-04.4, CA-F02-05.1, CA-F02-05.3 (puesto), CA-F02-05.4 (añadir puestos);
  CA-RNF-F02-04.2 y CA-RNF-F02-06.1 (puestos)
- **Plan:** D-F02-13, D-F02-14, D-F02-15, D-F02-23
- **Alcance:** el formulario para añadir puestos, y el cuadro de cada puesto con sus acciones.
- **Fuera:** disponibilidad (F03).
- **Hecho cuando:** los criterios en verde; "Deshabilitado" se lee en el nombre accesible del botón y se ve sin color.
- **Nota de T-F02-01:** el esquema solo acepta números, no `"5"`: la web los convierte antes de validar. También recorta los
  espacios de la fila, porque el esquema rechaza `" A"`.
- **Nota de T-F02-09:** al pasar a botones, los tejuelos necesitan 44 px de alto (RNF-F10-05).
- **Nota de T-F02-10:** eliminar un puesto usa `CuadroConfirmacion`. La acción de deshabilitar de D-F02-13 se le añade aquí.
  Después de esperar la respuesta de cada cambio, se llama a la función que devuelve `iniciarCambio()`: si ya no se está en la
  página, no se hace nada (D-F02-22). Vale también para la 12.
- **Nota de T-F02-05:** `habilitado` se envía como booleano: `"false"` se rechaza.
- **Commit:** `feat: gestionar los puestos de una sala en la web`

### T-F02-12 · Web: cambiar el horario · 🤖 · RF
- **Requisitos:** CA-F02-06.1 a CA-F02-06.5; CA-RNF-F02-06.1 (horario)
- **Plan:** D-F02-12, D-F02-16, D-F02-21, D-F02-22 (salir durante un envío), D-F02-24
- **Alcance:** `PaginaHorario` y `FormularioHorario`: siete días, con la casilla "Abre" y dos listas de horas.
- **Fuera:** copiar las horas de un día a otro.
- **Hecho cuando:** los criterios en verde, también con el navegador en otra zona horaria; el error de un día aparece junto a ese
  día y el foco va a él.
- **Nota de T-F02-06:** se envían solo los días que abren, y `[]` si cierra los siete.
- **Nota de T-F02-08:** el resumen de errores, el botón y la región de estado se extraen de `Formulario`, para no escribirlos dos
  veces. El error y el foco de un día van al control cuyo `name` es `dia-N`. React no actualiza el `defaultValue` de un `<select>`
  que ya está en la página: por eso, tras guardar, se vuelve a la biblioteca (D-F02-24).
- **Commit:** `feat: cambiar el horario de una biblioteca en la web`

### T-F02-13 · Recorridos E2E, accesibilidad y anchos · 🤖 · RNF
- **Requisitos:** CA-F02-07.2 (E2E); CA-RNF-F02-04.1, CA-RNF-F02-04.2, CA-RNF-F02-05.1, CA-RNF-F02-06.1
- **Plan:** §8
- **Alcance:** el recorrido completo con la API real; axe, 320 px, letra al 200 % y tabulador en todas las páginas y estados
  nuevos, con una sala de filas de 30 puestos; y el test de contrato de la API simulada, ampliado.
- **Fuera:** funciones nuevas.
- **Hecho cuando:** los totales de páginas y estados coinciden con los que hay, y cada mutación falla por el motivo previsto.
- **Nota de T-F02-09:** el recorrido que cambia el catálogo no puede coincidir con los tests de `catalogo.spec.ts`, que leen los datos
  exactos de Central y Norte en la misma base de datos.
- **Nota de T-F02-11:** ya están hechos el contrato de la API simulada para salas y puestos, y los estados de la página de una
  sala. Los recorridos de estilo se reparten en partes: al añadir estados, ninguna pasa de 45 s ni se sube el tiempo máximo.
- **Commit:** `test: recorrer el catálogo de espacios de principio a fin`

### T-F02-14 · Revisión manual · 🧑 · validación
- **Requisitos:** RNF-F02-04, CA-F02-06.5
- **Alcance:** en local: teclado y Narrador en el cuadro de confirmación, en los puestos y en el horario; zoom al 200 %; y una
  ventana de móvil. Se anota lo que se ve y se oye, no solo "bien".
- **Nota de T-F02-11:** en un móvil real, dos toques rápidos en un puesto y en "Eliminar puesto": el segundo no pulsa nada.
- **Nota de T-F02-12:** con Narrador, que se sepa de qué día es cada lista; y con el alto contraste real de Windows, que se
  distinga una casilla marcada de una sin marcar.
- **Hecho cuando:** cada punto tiene una observación concreta para la matriz.
- **Sin commit propio.**

### T-F02-15 · Matriz de trazabilidad y README · 🤖 + 🧑 · validación
- **Requisitos:** todos (46 criterios y 6 RNF)
- **Alcance:** `traceability.md`, leyendo cada test frente a su criterio; el tamaño del JavaScript, medido (plan §10); el README, si
  algo ha dejado de ser cierto; y spec "implementada".
- **Hecho cuando:** ningún criterio sin fila, y los parciales, dichos.
- **Nota de T-F02-02:** el README dice que `bd:datos-iniciales` "solo añade lo que falta y actualiza las contraseñas". Ahora
  también pone al día la dirección y la zona horaria.
- **Nota de T-F02-07:** el README y `.env.example` dicen que `MODO_DEMO` solo muestra las cuentas de demo. Con `true`, además se
  pierden los cambios del catálogo de Central y Norte una hora después del primero. `.env.example` entra en el alcance.
- **Nota de T-F02-10:** dos límites que la matriz debe decir: devolver el foco al cancelar en Safari no está probado, porque los E2E
  solo usan Chromium; y `LIMITE_SALAS` no se compara entre la API real y la simulada.
- **Commit:** `docs: validar el catálogo de espacios con su matriz de trazabilidad`

### T-F02-16 · Fusionar y verificar el despliegue · 🧑 · despliegue
- **Requisitos:** todos
- **Alcance:** PR a `main` con la CI en verde, merge commit y recorrido en la demo. Incluye hacer un cambio en el catálogo, volver
  pasada una hora y comprobar que se ha restablecido.
- **Hecho cuando:** la demo muestra la versión fusionada, el recorrido sale bien y el cambio ha desaparecido.
- **Sin commit propio:** el ✅ se anota en el primer commit de la siguiente rama.
