# F02 · Catálogo de espacios — Plan técnico

> Estado: **v0.16** · Fecha: 2026-12-30 (v0.2: D-F02-18, detalles de las reglas compartidas, al preparar T-F02-01; v0.3: detalles de las tablas, al preparar T-F02-02; v0.4: `esDemo`, al preparar T-F02-03; v0.5 y v0.6: D-F02-19, detalles de los cambios, al preparar T-F02-04; v0.7: lista de puestos repetidos, al preparar T-F02-05; v0.8 y v0.9: D-F02-20, detalles del restablecimiento, al preparar T-F02-07; v0.10: autocompletado, al preparar T-F02-08; v0.11: D-F02-21, detalles de las páginas de consulta, al preparar T-F02-09; v0.12 y v0.13: D-F02-22, detalles de la gestión de salas, en T-F02-10; v0.14 y v0.15: D-F02-23, detalles de la gestión de puestos, en T-F02-11; v0.16: D-F02-24, detalles del cambio de horario, y precisiones de D-F02-12 y D-F02-21, al preparar T-F02-12) · Deriva de: `spec.md` v0.4
> Marco: ADR-0001 (arquitectura), ADR-0002 (persistencia), ADR-0003 (autorización), planes de F00 (errores, configuración),
> F01 (sesión, formularios, API simulada) y F10 (diseño)
> Este documento dice **cómo** se cumple la spec. Si algo aquí contradice la spec, manda la spec.

## 1. Visión general

```
Navegador                                API (Fastify)                              PostgreSQL
┌──────────────────────────────┐        ┌───────────────────────────────────┐      ┌──────────────────────┐
│ /administracion              │        │ /api/administracion/*             │      │ biblioteca (ampliada)│
│  └ bibliotecas/:id           │  JSON  │  1 origen (solo si cambia datos)  │      │  ├ sala              │
│     ├ horario                │ ─────► │  2 sesión → 3 rol                 │ ───► │  │  └ puesto         │
│     └ salas/:idSala          │        │  4 recurso (biblioteca asignada)  │      │  └ horario_dia       │
└──────────────────────────────┘        │  5 datos → 6 operación            │      │ restablecimiento_demo│
                                        └───────────────────────────────────┘      └──────────────────────┘
```

No hay dependencias nuevas ni variables de entorno nuevas.

## 2. Estructura del repositorio (cambios)

```
packages/compartido/src/
├── administracion.ts              # DetalleBiblioteca, DetalleSala
├── catalogo.ts                    # reglas de sala, puestos y horario (D-F02-11)
└── errores.ts                     # tres códigos nuevos (§5)
apps/api/
├── drizzle/0002_catalogo.sql      # migración, retocada a mano (D-F02-02)
└── src/
    ├── auth/origen.ts             # comprueba el origen de los cambios (D-F02-04, D-F02-19)
    ├── bd/esquema.ts              # tablas nuevas
    ├── bd/catalogo-inicial.ts     # datos iniciales de las bibliotecas
    ├── bd/datos-iniciales.ts      # los carga una sola vez (D-F02-07)
    └── modulos/administracion/
        ├── ruta.ts                # rutas (ampliado)
        ├── servicio.ts            # consultas (ampliado)
        ├── cambios.ts             # la transacción común de los cambios (D-F02-03)
        ├── salas.ts, puestos.ts, horario.ts
        └── restablecimiento.ts    # catálogo de demo (D-F02-06)
apps/web/src/
├── paginas/                       # PaginaBiblioteca, PaginaHorario, PaginaSala
├── componentes/                   # Migas, EstadoConsulta, CuadroConfirmacion, PuestosSala, FormularioHorario
└── servicios/                     # catalogo.ts (peticiones), consulta.ts (useConsulta), textos-catalogo.ts
e2e/                               # catalogo.spec.ts (API real), catalogo-paginas.spec.ts (simulada); api-simulada, estados y
                                   # recorridos ampliados
```

## 3. Decisiones técnicas de detalle

| ID | Decisión | Por qué | Requisitos |
|---|---|---|---|
| **D-F02-01** | **Horario en su tabla, una fila por día abierto.** Un día sin fila está cerrado. Las horas son `time`, que admite `24:00` | La base de datos rechaza un cierre no posterior a la apertura, y F03 puede consultar un día concreto. `time` no lleva zona horaria: es una hora del día, que se interpreta con la zona de la biblioteca | RF-F02-06 |
| **D-F02-02** | **La migración se genera con `bd:generar` y se retoca a mano:** `direccion` y `zona_horaria` se añaden admitiendo nulos, se rellenan en las filas que ya existen y después pasan a `NOT NULL` | En local y en Neon ya hay tres bibliotecas: añadir la columna obligatoria de golpe fallaría. Los valores de relleno los sustituye `bd:datos-iniciales`, que se ejecuta justo después | RF-F02-01 |
| **D-F02-03** | **Todos los cambios pasan por una función común**, que abre una transacción y bloquea la fila de la biblioteca (`FOR NO KEY UPDATE`) en la misma consulta que comprueba la asignación. Sin fila → `404`. Las consultas no bloquean | Los cambios de una misma biblioteca se hacen de uno en uno, y los de bibliotecas distintas no se esperan. Así se cumplen a la vez el máximo de 50 salas, el horario entero y no añadir puestos a una sala que se está eliminando. Además, nadie puede olvidar la comprobación de la asignación | RNF-F02-01, RNF-F02-03 |
| **D-F02-04** | **Comprobación de origen propia:** toda petición a la administración que no sea `GET` o `HEAD` debe llevar la cabecera `Origin` igual a `URL_PUBLICA`. Si falta o es otra → `403 PETICION_NO_VALIDA`, antes de mirar la sesión | Hasta ahora solo cambiaban datos las rutas de Better Auth, que ya lo comprueban. Las de F02 son las primeras propias, y no heredan esa protección. La cookie `SameSite=Lax` ya frena la mayoría de los casos: esta es la segunda barrera | RNF-F02-02 |
| **D-F02-05** | **Cada recurso se busca con toda su ruta:** una sala, por su id **y** su biblioteca; un puesto, por su id, su sala **y** su biblioteca. Un identificador que no es un UUID → el mismo `404` | Es lo que impide tocar una sala de "Sur" a través de la dirección de "Central" (CA-RNF-F02-01.2) | RNF-F02-01 |
| **D-F02-06** | **La demo se restablece al recibir una petición.** La tabla `restablecimiento_demo` tiene una sola fila, con la hora del primer cambio. Con `MODO_DEMO=true`, cada petición a la administración, después del rol, mira esa hora; si ha pasado una hora o más, restablece antes de seguir. Un cambio bloquea esa fila dentro de su transacción, vuelve a mirar la hora y, si la fila no tenía hora, anota la suya. El restablecimiento usa el mismo bloqueo | Render suspende el servidor sin visitas: un temporizador no saltaría. Con el bloqueo, dos peticiones simultáneas no restablecen dos veces, y un cambio cae entero antes o después. Un cambio rechazado deshace su transacción, así que no anota nada | RF-F02-07 |
| **D-F02-07** | **El catálogo inicial se carga una sola vez por biblioteca,** cuando `tiene_catalogo_inicial` es falso. Dirección y zona horaria se ponen al día en cada carga. El restablecimiento usa los mismos datos y solo actúa sobre las bibliotecas asignadas al administrador de demo | Mirar si la biblioteca "está vacía" no sirve: si Javier borrara todas sus salas, reaparecerían en el siguiente despliegue (CA-F02-07.5) | RF-F02-07, CA-F02-01.1 |
| **D-F02-08** | **La hora sale de `ahora`,** la opción que ya tiene la API para los tests, y nunca de `now()` de PostgreSQL | Los bordes de 59 y 60 minutos se prueban sin esperar, como en D-F01-05 | CA-F02-07.3 |
| **D-F02-09** | **El nombre único de sala es un índice** sobre `(biblioteca_id, lower(nombre COLLATE "es-x-icu"))` | Sin fijar las reglas del idioma, que "ÁMBAR" y "Ámbar" sean iguales dependería de cómo se creó cada base de datos | CA-F02-02.2 |
| **D-F02-10** | **Puestos: se insertan con `ON CONFLICT DO NOTHING RETURNING`.** Si vuelven menos de los pedidos, se deshace la transacción y se responde con los que ya existían | "Todos o ninguno" lo decide la base de datos, no una comprobación previa | CA-F02-03.3, CA-RNF-F02-03.2 |
| **D-F02-11** | **Las reglas de los datos van en `compartido/catalogo.ts`,** y las usan la web y la API. Las longitudes se cuentan en caracteres Unicode, como en D-F01-15. El código `A-05` se forma con la fila y el número en una sola función: no se guarda | Una regla escrita una vez no puede contradecirse | RNF-F02-02 |
| **D-F02-12** | **Tres páginas nuevas.** La de la biblioteca y la de la sala llevan su nombre como título; la del horario, "Horario de Central". Encima, la ruta "Administración › Central › Sala Azul" o "Administración › Central › Horario", con enlaces, en un `nav` con su propio nombre. Mientras carga, el título es "Biblioteca", "Sala" u "Horario". "Administración" no se marca como página actual en ellas | Cada una tiene su dirección, y el botón Atrás funciona. `aria-current="page"` es solo para la página exacta (D-F10-07). Si el horario se titulara "Central", dos páginas distintas tendrían el mismo título | RF-F02-01, RNF-F02-04 |
| **D-F02-13** | **Los puestos se ven como tejuelos, agrupados por fila.** Cada uno es un botón: al pulsarlo se abre un cuadro con su estado y dos acciones, deshabilitar (o habilitar) y eliminar. El deshabilitado lleva la palabra "Deshabilitado" y el borde discontinuo | Con dos botones por puesto, una sala de 120 tendría 240 paradas de tabulador. Así tiene la mitad y cabe en 320 px | RF-F02-04, RNF-F02-04, RNF-F02-05 |
| **D-F02-14** | **Un solo cuadro, con `<dialog>` y `showModal()`.** El foco empieza en "Cancelar". Escape cancela. El botón de confirmar dice lo que hace: "Eliminar sala". Mientras se envía no se puede cerrar. Al cancelar, el foco vuelve al botón que lo abrió | El navegador ya impide salir del cuadro con el tabulador y lo presenta como diálogo. Empezar en "Cancelar" evita eliminar pulsando Intro sin querer | RF-F02-05, CA-RNF-F02-04.2 |
| **D-F02-15** | **Tras eliminar:** una sala → se vuelve a su biblioteca, con el foco en el título y el aviso "Sala eliminada"; un puesto → el foco va al título "Puestos", con el aviso "Puesto A-05 eliminado". Los avisos van en una región de estado que siempre está en la página | El botón que tenía el foco ya no existe, y sin esto el foco se perdería | CA-RNF-F02-04.2 |
| **D-F02-16** | **El envío de `Formulario` se separa en `useEnvioFormulario`,** sin cambiar lo que hace. Lo usan `Formulario` y `FormularioHorario`, que tiene siete días con una casilla "Abre" y dos listas desplegables de horas. `CampoFormulario` admite además campos de número, como texto con teclado numérico. Los campos que no son datos personales llevan `autocomplete="off"`, y sigue siendo obligatorio indicar el autocompletado de cada campo | El horario no cabe en una lista plana de campos, pero necesita el mismo bloqueo, los mismos 15 segundos y los mismos avisos. Los tests de F01 se quedan como están y demuestran que nada cambia | RNF-F02-06, RF-F02-06 |
| **D-F02-17** | **Después de cada cambio, la página vuelve a pedir sus datos.** No se calcula el resultado en el navegador. Si el cambio responde `404`, se avisa con "Ya no existe" y un enlace a la biblioteca | Lo que se ve es lo que hay en el servidor, también si otro administrador ha cambiado algo | CA-F02-04.2, CA-F02-05.4 |
| **D-F02-18** | **Detalles de las reglas compartidas.** Si el primer número es mayor que el último, el error va en el campo `ultimo`. En el horario, cada error va en el campo de su día, `dia-1` a `dia-7`; un día repetido se rechaza en ese mismo campo. Un error que no pertenece a ningún día (el cuerpo no es una lista, o `dia` falta o no va de 1 a 7) no lleva campo: si no hay ningún error con campo, la API responde `400 PETICION_NO_VALIDA`. Un test de la web comprueba que `validarFormulario` conserva el campo de cada día | `DATOS_NO_VALIDOS` exige al menos un campo, y la web nunca envía un día que no existe. PostgreSQL no puede guardar U+0000 en un `text`: sin la regla de C-03, la respuesta sería un 500 | CA-F02-02.3, CA-F02-03.4, CA-F02-06.2, RNF-F02-02 |
| **D-F02-19** | **Detalles de los cambios.** El origen se comprueba en `onRequest`, antes de leer el cuerpo de la petición. Un cuerpo que no es un objeto, o cuyo error no pertenece a ningún campo, responde `400 PETICION_NO_VALIDA` en todas las operaciones, como en D-F02-18. Al crear una sala, el máximo de 50 se mira antes que el nombre repetido. El bloqueo de D-F02-03 se demuestra en los tests reteniéndolo desde otra transacción, y no solo lanzando peticiones a la vez. Un cuerpo que no se puede leer (JSON mal escrito, tipo no admitido o demasiado grande) se rechaza al leerlo, con 400, 415 o 413 y `PETICION_NO_VALIDA`: después del origen y antes de la sesión. La respuesta es la misma para cualquier biblioteca, exista o no | Una petición de otro sitio se rechaza sin procesar lo que trae. Con 50 salas, cambiar el nombre no serviría de nada: ese aviso sería inútil. Dos peticiones lanzadas a la vez pueden no coincidir, y el test pasaría por suerte | RF-F02-02, RNF-F02-02, RNF-F02-03 |
| **D-F02-20** | **Detalles del restablecimiento.** Con `MODO_DEMO=true`, anota la hora cualquier cambio que termina bien, sin comparar si algo ha cambiado (C-04). Quien cambia algo bloquea siempre en el mismo orden: primero la biblioteca y después la fila de `restablecimiento_demo`, antes de tocar salas, puestos u horario. Quien restablece bloquea solo esa fila. `GET B` lee la biblioteca, su horario y sus salas en una transacción `repeatable read` de solo lectura (C-05), en la demo y fuera de ella. Una biblioteca del administrador de demo que no está en los datos iniciales no se toca | Con un único orden, dos peticiones no pueden quedarse esperándose la una a la otra. `repeatable read` lee las tres consultas como una sola foto, sin bloquear a nadie | RF-F02-01, RF-F02-07, RNF-F02-03 |
| **D-F02-21** | **Detalles de las páginas de consulta.** Rutas: `/administracion/bibliotecas/:id` y `/administracion/bibliotecas/:id/salas/:idSala`. **Biblioteca:** en este orden, el aviso de la demo, la dirección y la zona horaria (su nombre IANA, tal como llega), el horario, con el enlace "Cambiar el horario" debajo (D-F02-24), y las salas. Cada día dice "De 08:00 a 21:00" o "Cerrado", y la medianoche es "24:00". Cada sala dice "32 puestos, 31 habilitados", "1 puesto, 1 habilitado" o "Sin puestos". **Sala:** sus puestos por filas ("Fila A"), con el nombre de la fila encima o, desde 48rem, a la izquierda; sin puestos, "Esta sala no tiene puestos". **Carga:** "Cargando la biblioteca…", "Cargando la sala…" o "Cargando el horario…". **Aviso, en las tres páginas (biblioteca, sala y horario):** "Esta es una demo: el catálogo se restablece solo, como mucho una hora después de un cambio." **Migas:** en un `nav` llamado "Ruta de navegación"; el último elemento es texto con `aria-current="page"`, y los enlaces miden 44 px de alto (RNF-F10-05). Solo aparecen con permiso, y se quitan si el recurso no existe. Mientras carga, el nombre que aún no se sabe es "Biblioteca" o "Sala". **Recurso ajeno, inexistente o con un id que no es un UUID:** el mismo contenido que la página no encontrada. La web reconoce el id mal escrito sin pedir nada a la API. De las respuestas, solo `NO_ENCONTRADO` es "no encontrada"; un rechazo de la sesión o del rol vuelve a consultar la sesión, como en F01, y cualquier otro fallo es "sin conexión". **Datos:** cada respuesta se guarda con la dirección y la cuenta para las que se pidió, y solo se muestra si coinciden con las actuales | El horario ocupa siempre siete filas y las salas pueden ser 50: con ellas primero, quedaría enterrado. Con un id de más de 100 caracteres, Fastify responde 414 y no 404: parecería falta de conexión. Guardar para qué se pidió cada respuesta impide ver los datos de otra biblioteca o de otro usuario, ni un instante | RF-F02-01, RF-F02-04, RNF-F02-04, CA-F02-06.5, CA-F02-07.4 |
| **D-F02-22** | **Detalles de la gestión de salas.** **Orden:** primero el contenido y después las acciones. En la biblioteca, "Crear una sala" va tras las salas; en la sala, tras los puestos, "Cambiar el nombre" y "Eliminar la sala". **Textos:** campo "Nombre"; botones "Crear sala", "Guardar nombre" y "Eliminar sala"; avisos "Sala creada" y "Nombre guardado". **Cuadro:** título "¿Eliminar "Sala Azul"?"; texto "No tiene puestos.", "Se eliminará también su puesto." o "Se eliminarán también sus 12 puestos.", y "No se puede deshacer."; botones "Cancelar" y "Eliminar sala", que dice "Enviando…" durante el envío. Mientras tanto, "Cancelar" lleva `aria-disabled="true"` y se ve atenuado, pero conserva el foco. Los errores salen dentro del cuadro, encima de los botones, y se reintenta con el mismo botón. **Botones:** el de confirmar es el principal; "Cancelar" y el que abre el cuadro son secundarios: fondo blanco, con borde y texto del color de las acciones. **Volver a pedir los datos:** el formulario sigue en "Enviando…" hasta que llegan, y el contenido no se retira. Si el cambio sale bien y la consulta falla, el contenido se sustituye por "Sala creada. No se puede conectar con el servidor" (o "Nombre guardado." o "Sala eliminada.") y "Reintentar", que repite la consulta y nunca el cambio. **Envío cortado al crear:** tras un fallo de conexión, y con `SALA_REPETIDA`, se vuelven a pedir las salas sin tocar el formulario; si esa consulta falla, no se muestra nada más. **Tras eliminar:** la biblioteca sustituye a la sala en el historial. "Sala eliminada" se guarda en memoria, no en el historial, y se retira al cambiar de página o al hacer otro cambio. **`404` al cambiar una sala:** el contenido se sustituye por "Ya no existe" y el enlace "Volver a Central"; el título y las migas se conservan. Al crear, lo que no existe es la biblioteca: se ve "Página no encontrada". **Si se sale de la página durante un envío,** su respuesta no cambia nada en la página nueva: ni navega, ni muestra un aviso, ni anula la consulta que esté en curso. **Foco:** si se retira el contenido que lo tenía, pasa al título de la página | Se consulta mucho más de lo que se cambia, y eliminar queda lejos de lo que se usa a diario. Con datos antiguos, el campo volvería al nombre anterior junto a "Nombre guardado". Si el aviso estuviera en el historial, volvería al recargar o con Atrás. La sala creada por un envío cortado aparece en la lista, y así se entiende que el nombre ya exista. No se da por creada: pudo crearla otro administrador | RF-F02-02, RF-F02-05, RNF-F02-04, RNF-F02-06 |
| **D-F02-23** | **Detalles de la gestión de puestos.** **Orden en la sala:** los puestos, "Añadir puestos", "Cambiar el nombre" y "Eliminar la sala". **Formulario:** campos "Fila" (ayuda: "Una letra, de la A a la Z"), "Primer número" y "Último número" (ayuda: "Del 1 al 30"); botón "Añadir puestos"; aviso "Puestos añadidos". Al salir bien se vacía la fila y siguen los números; el foco no se mueve. Un número se acepta solo si, sin los espacios de alrededor, son cifras. `PUESTO_REPETIDO` es un mensaje general: no marca ningún campo. Cada puesto es un botón con aspecto de tejuelo, de 44 px de alto; su nombre accesible es "A-05" o "A-05 Deshabilitado". **Cuadro del puesto:** título "Puesto A-05"; texto "Está habilitado." o "Está deshabilitado."; botones "Cancelar", "Deshabilitar" o "Habilitar" (el principal) y "Eliminar puesto". Este último no elimina: cambia el cuadro por el de confirmación, con el título "¿Eliminar el puesto A-05?", el texto "No se puede deshacer." y los botones "Cancelar" y "Eliminar puesto". En los dos, el foco empieza en "Cancelar", que cierra del todo y devuelve el foco al puesto. El segundo clic de un doble clic, o el segundo toque en una pantalla táctil, no hace nada. Para asegurarlo, ningún cuadro, tampoco el de eliminar una sala, atiende al ratón ni al toque en sus primeros 500 ms; al teclado y al lector de pantalla, siempre. **Avisos:** "Puesto A-05 deshabilitado", "Puesto A-05 habilitado" y "Puesto A-05 eliminado", en una región que está siempre debajo del título "Puestos" y se vacía al hacer otro cambio en la sala. **Foco:** tras deshabilitar o habilitar, en el botón del puesto; tras eliminar, en el título "Puestos", y también si desaparece el puesto que lo tenía. **404 al cambiar un puesto:** se vuelve a pedir la sala. Si existe, se actualizan los puestos, se lee "El puesto A-05 ya no existe" en esa región y el foco va al título "Puestos". Al llevar el foco a ese título, él y su aviso quedan a la vista. Si no existe, "Ya no existe", como en D-F02-22. Si la consulta falla, el cuadro sigue abierto con "No se puede conectar con el servidor". Un 404 al añadir puestos solo puede ser de la sala. **Envío cortado:** al añadir, y con `PUESTO_REPETIDO`, como al crear una sala en D-F02-22. Al deshabilitar o eliminar, el cuadro sigue abierto; si se cierra sin reintentar, se vuelven a pedir los puestos sin avisar, y si esa consulta falla no cambia nada | El cuadro se abre para las dos acciones: abrirlo no es pedir que se elimine. Un doble clic pulsaría lo que aparece debajo, y no es seguro que todos los móviles cuenten el segundo toque como segundo: por eso también se mide el tiempo; 500 ms es lo que Windows espera, si no se cambia, entre dos clics. Quien añade varias filas iguales solo cambia la letra, y repetir Intro no envía nada. El aviso arriba de la página quedaría lejos del foco. La API responde lo mismo si falta el puesto que si falta la sala, y echar de una sala que existe sería un error | RF-F02-03, RF-F02-04, RF-F02-05, RNF-F02-04, RNF-F02-06 |
| **D-F02-24** | **Detalles del cambio de horario.** Ruta: `/administracion/bibliotecas/:id/horario`. **Orden:** el aviso de la demo; "Las horas son las de la zona horaria de la biblioteca: Europe/Madrid."; los siete días; el botón "Guardar horario"; y el enlace "Cancelar". **Cada día** es un grupo con su nombre, la casilla "Abre" y dos listas: "Hora de apertura", de 00:00 a 23:30, y "Hora de cierre", de 00:30 a 24:00. Van de media en media hora y están siempre completas. El nombre accesible de cada control empieza por su texto visible e incluye el día: "Hora de apertura, lunes". Marcar "Abre" en un día que estaba cerrado propone de 08:00 a 21:00. Al desmarcarla, las listas se ocultan, también al tabulador y al lector de pantalla, y se lee "Cerrado"; si se vuelve a marcar sin salir de la página, reaparecen las horas que había. Solo se envían los días marcados. **Casilla:** es un `<input type="checkbox">` nativo, de 44 px de alto, con un cuadro visible de 24 px. La marca se distingue por su forma, y no solo por el color; el contorno del foco se ve entero; y con los colores forzados del sistema (`forced-colors`) se distingue marcada de sin marcar, comprobado con un test. **Errores:** el de un día sale junto a ese día y, con su nombre, en el resumen. La lista "Hora de cierre" se llama `dia-N`: es la que se marca y recibe el foco. Si se desmarca el día, su error se oculta con las listas; el resumen sigue hasta el siguiente envío. **Al guardar bien,** se vuelve a la biblioteca con el aviso "Horario guardado", con las reglas de "Sala eliminada" en D-F02-22: la biblioteca sustituye al formulario en el historial, el foco va al título, y el aviso no vuelve al recargar ni con Atrás. Si la consulta de la biblioteca falla, se lee "Horario guardado. No se puede conectar con el servidor", y "Reintentar" repite la consulta y nunca el envío. **Envío cortado:** sale el mensaje, sigue todo lo elegido y no se vuelve a pedir nada. **`404` al guardar:** "Página no encontrada", como al crear una sala. **"Cancelar"** vuelve a la biblioteca sin preguntar y descarta lo elegido. También funciona durante un envío: su respuesta no cambia nada en la página nueva, aunque el horario puede haberse guardado | Si la lista de cierre dependiera de la apertura, una hora ya elegida podría desaparecer. Recordar las horas evita perderlas con un clic por error. Al saltar de control en control, algunos lectores de pantalla no dicen el grupo: sin el día en el nombre, se oirían siete listas iguales. Repetir el envío guarda el mismo horario entero, así que no importa si el primero se completó | RF-F02-06, RNF-F02-04, RNF-F02-06 |

## 4. Modelo de datos

```mermaid
erDiagram
  biblioteca ||--o{ sala : contiene
  sala ||--o{ puesto : agrupa
  biblioteca ||--o{ horario_dia : abre
  biblioteca ||--o{ asignacion : "la gestiona"
```

**`biblioteca`** (ya existe; se añade):

| Columna | Tipo | Reglas |
|---|---|---|
| `direccion` | `text` | Obligatoria y no vacía |
| `zona_horaria` | `text` | Obligatoria. Nombre IANA; lo valida `bd:datos-iniciales` |
| `tiene_catalogo_inicial` | `boolean` | `false` por defecto (D-F02-07) |

**`sala`**

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` | Clave primaria |
| `biblioteca_id` | `uuid` | Clave ajena; se elimina con la biblioteca |
| `nombre` | `text` | De 1 a 60 caracteres, sin espacios alrededor; único por biblioteca sin distinguir mayúsculas (D-F02-09) |

**`puesto`**

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` | Clave primaria |
| `sala_id` | `uuid` | Clave ajena; se elimina con la sala |
| `fila` | `text` | Una letra de la A a la Z |
| `numero` | `smallint` | De 1 a 30 |
| `habilitado` | `boolean` | `true` por defecto |
| | | Único: `(sala_id, fila, numero)` |

**`horario_dia`**

| Columna | Tipo | Reglas |
|---|---|---|
| `biblioteca_id` | `uuid` | Clave ajena; se elimina con la biblioteca |
| `dia` | `smallint` | De 1 (lunes) a 7 (domingo), como en ISO 8601 |
| `hora_apertura`, `hora_cierre` | `time` | Cierre posterior a la apertura; las dos, múltiplos de 30 minutos |
| | | Clave primaria: `(biblioteca_id, dia)` |

**`restablecimiento_demo`**: una sola fila, con `primer_cambio` (`timestamptz`, vacío si no hay cambios pendientes). La crea la
migración, y su clave primaria, `id`, es un `boolean` que solo admite `true`: así no puede haber dos.

El máximo de 50 salas no se puede expresar como restricción de una tabla: lo garantiza el bloqueo de D-F02-03.

**Comprobado antes de escribir el plan (2026-12-25):** estas tablas, en un PostgreSQL 16 temporal creado con `--locale=C`,
aceptan `24:00`, rechazan cada caso no válido de esta sección y consideran iguales "Sala Ámbar" y "SALA ÁMBAR". En el
proyecto se usa PostgreSQL 18: los tests lo volverán a comprobar allí.

**Para F04:** la reserva tendrá una clave ajena a `puesto` sin eliminación en cascada. Eso impedirá eliminar lo reservado
(RF-F02-05).

## 5. Contrato de la API

Todas bajo `/api/administracion`, con sesión, rol administrador y biblioteca asignada. `B` es `/bibliotecas/:id`.

| Ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET B` | — | `200` DetalleBiblioteca |
| `PUT B/horario` | `[{ "dia": 1, "apertura": "08:00", "cierre": "21:00" }]`, solo los días que abre | `204` |
| `POST B/salas` | `{ "nombre": "Sala Azul" }` | `201` `{ "id": "…" }` |
| `GET B/salas/:idSala` | — | `200` DetalleSala |
| `PATCH B/salas/:idSala` | `{ "nombre": "Sala Norte" }` | `204` |
| `DELETE B/salas/:idSala` | — | `204` |
| `POST B/salas/:idSala/puestos` | `{ "fila": "A", "primero": 1, "ultimo": 12 }` | `201` `{ "creados": 12 }` |
| `PATCH B/salas/:idSala/puestos/:idPuesto` | `{ "habilitado": false }` | `204`, también si ya lo estaba |
| `DELETE B/salas/:idSala/puestos/:idPuesto` | — | `204` |

`GET /bibliotecas` no cambia. `GET /bibliotecas/:id` devolvía solo `id` y `nombre`, y la web no la usaba.
Los tests de F01 que comprueban su cuerpo se amplían con los datos nuevos: no pueden comprobar menos que antes.

```json
{ "id": "…", "nombre": "Central", "direccion": "…", "zonaHoraria": "Europe/Madrid", "esDemo": false,
  "horario": [{ "dia": 1, "apertura": "08:00", "cierre": "21:00" }],
  "salas": [{ "id": "…", "nombre": "Sala Azul", "puestos": 12, "habilitados": 10 }] }
```

```json
{ "id": "…", "nombre": "Sala Azul", "biblioteca": { "id": "…", "nombre": "Central" }, "esDemo": false,
  "puestos": [{ "id": "…", "fila": "A", "numero": 1, "habilitado": true }] }
```

`esDemo` es `true` cuando la API se ejecuta con `MODO_DEMO=true`. Indica a la web si debe mostrar el aviso de CA-F02-07.4. Las salas van ordenadas con las reglas del español, como las
bibliotecas en F01.

**Orden de las comprobaciones:** origen → sesión → rol → recurso → datos. La excepción es un cuerpo que no se puede leer (D-F02-19). Con datos no válidos sobre una biblioteca ajena se
responde `404`, no `400`.

### Errores nuevos (formato uniforme de F00)

| Caso | HTTP | `codigo` | Mensaje |
|---|---|---|---|
| Nombre de sala repetido | `409` | `SALA_REPETIDA` | "Ya existe una sala con ese nombre en esta biblioteca" |
| Ya hay 50 salas | `409` | `LIMITE_SALAS` | "Una biblioteca admite 50 salas como máximo" |
| Algún puesto ya existe | `409` | `PUESTO_REPETIDO` | "Ya existen estos puestos: A-12". Los códigos van en orden y separados por comas. Si son más de cinco, los cinco primeros "y N más" |
| Origen ausente o distinto | `403` | `PETICION_NO_VALIDA` | "Petición no válida" |

Los datos no válidos siguen siendo `400 DATOS_NO_VALIDOS`, con `campos`. En el horario, el campo es `dia-1` a `dia-7`.

## 6. Datos iniciales

| Biblioteca | Zona horaria | Catálogo |
|---|---|---|
| Central | `Europe/Madrid` | De lunes a viernes de 08:00 a 21:00, sábado de 09:00 a 14:00. "Sala de lectura" (filas A y B, del 1 al 12, y C, del 1 al 8) y "Sala silenciosa" (filas A y B, del 1 al 6). Dos puestos deshabilitados |
| Norte | `Europe/Madrid` | De lunes a domingo de 09:00 a 24:00. "Sala de estudio" (filas A a D, del 1 al 10) y "Altillo" (fila A, del 1 al 10, sin el 5 ni el 6: hay un pasillo). Un puesto deshabilitado |
| Sur | `Atlantic/Canary` | De lunes a viernes de 10:00 a 20:00. "Sala única" (fila A, del 1 al 10). Sin asignar |

Las direcciones son inventadas. "Sur" está en Canarias para que F03 tenga dos zonas horarias desde el principio.

## 7. Despliegue

Sin cambios en Render: el build ya ejecuta `bd:migrar` y después `bd:datos-iniciales`. Durante unos minutos, la versión
anterior de la API funciona con las tablas nuevas; no se ve afectada, porque solo lee `id` y `nombre`.

## 8. Estrategia de pruebas

| Nivel | Qué se prueba |
|---|---|
| **Unitarias (`compartido`)** | Bordes de cada regla: 60 y 61 caracteres, 0, 1, 30 y 31, primero mayor que último, fila `Ñ`, horas 08:15, 24:00 y 24:30 |
| **Integración (API, PostgreSQL real)** | Cada RF; la matriz de CA-RNF-F02-01.1 recorre **una lista con todas las operaciones**, y falla si existe una ruta que no está en ella; simultaneidad con peticiones a la vez; el restablecimiento, con el reloj inyectado, a los 59 minutos, a los 60 y con dos peticiones simultáneas |
| **Migración** | Con las tres bibliotecas de F01 ya cargadas |
| **Unitarias (web)** | Estados de carga, vacío y fallo; textos del cuadro; formulario del horario |
| **E2E con API real** | Crear una sala, añadirle puestos, deshabilitar uno, cambiar el horario y eliminar la sala |
| **E2E con API simulada** | Foco, avisos, envíos repetidos, 15 segundos, axe, 320 px y una sala con filas de 30 puestos |
| **Revisión manual** | Teclado y Narrador en el cuadro de confirmación |

- Los tests de integración crean sus propias bibliotecas, con administradores propios. Los del restablecimiento usan una base de
  datos temporal, porque actúan sobre las cuentas de demo.
- La biblioteca ajena de los tests está asignada a **otro** administrador (lección de T-F01-08).
- "No cambia ningún dato" se comprueba leyendo la base de datos antes y después, no solo por el código de la respuesta.
- La API simulada se amplía con las operaciones nuevas, y el test de contrato D-F01-16, también.

## 9. Trazabilidad requisito → diseño

| Requisito | Diseño |
|---|---|
| RF-F02-01 | D-F02-02, D-F02-07, D-F02-12, D-F02-20, D-F02-21, §5 `GET B` |
| RF-F02-02 | D-F02-03, D-F02-09, D-F02-18, D-F02-19, D-F02-22, §5 `POST` y `PATCH` de salas |
| RF-F02-03 | D-F02-10, D-F02-11, D-F02-18, D-F02-23, §5 `POST` de puestos |
| RF-F02-04 | D-F02-13, D-F02-17, D-F02-21, D-F02-23, §5 `GET` de sala y `PATCH` de puesto |
| RF-F02-05 | D-F02-14, D-F02-15, D-F02-17, D-F02-22, D-F02-23, §4 (para F04), §5 `DELETE` |
| RF-F02-06 | D-F02-01, D-F02-03, D-F02-12, D-F02-16, D-F02-18, D-F02-21, D-F02-24, §5 `PUT` del horario |
| RF-F02-07 | D-F02-06, D-F02-07, D-F02-08, D-F02-20, D-F02-21, §6 |
| RNF-F02-01 | D-F02-03, D-F02-05, §5 (orden de las comprobaciones) |
| RNF-F02-02 | D-F02-04, D-F02-11, D-F02-18, D-F02-19, restricciones de §4 |
| RNF-F02-03 | D-F02-03, D-F02-09, D-F02-10, D-F02-19, D-F02-20, restricciones de §4 |
| RNF-F02-04 | D-F02-12 a D-F02-15, D-F02-21 a D-F02-24 |
| RNF-F02-05 | D-F02-13 |
| RNF-F02-06 | D-F02-16, D-F02-22 a D-F02-24 |

## 10. Riesgos

| Riesgo | Cómo se trata |
|---|---|
| Añadir una ruta y olvidar la autorización | Las tres primeras comprobaciones están en el módulo; la cuarta, en la función común de los cambios; y el test de la matriz falla si aparece una ruta que no conoce |
| Contenido ofensivo escrito por un visitante en la demo | Dura una hora como máximo, y solo lo ve quien entra con la cuenta de administrador. Desde F03 lo vería cualquiera: se revisa allí |
| Restablecer la demo borrará las reservas de sus puestos desde F04 | Se decide en la spec de F04 |
| F03 leerá el catálogo desde rutas que no son de la administración | El restablecimiento tendrá que ejecutarse también en ellas (D-F02-06) |
| El archivo de JavaScript crece (hallazgo 3 de la auditoría de F10) | Se mide al terminar F02. Si estas páginas lo aumentan mucho, se cargan aparte |
| Separar `useEnvioFormulario` rompe los formularios de F01 | Va en una tarea propia, sin cambiar ningún test |
