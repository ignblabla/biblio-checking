# F02 · Catálogo de espacios — Especificación

> Estado: **v0.4 · clarificada** · Fecha: 2026-12-28 (v0.1 borrador; v0.2: P-01 a P-06, C-01 y C-02 resueltas; v0.3: carácter nulo, C-03, al preparar T-F02-01; v0.4: C-04 y C-05, al preparar T-F02-07)
> Rama: `feature/002-catalogo-de-espacios` · Feature: F02 (`docs/product/feature-map.md`)
> Relacionado con: `docs/product/vision.md` §3 (P2, P3), §4 (flujo 4) y §6 (no-objetivos), D-01, ADR-0003, spec de F01,
> `docs/glossary.md`

## 1. Problema

SitioLibre sabe quién es cada administrador y qué bibliotecas tiene asignadas, pero esas bibliotecas están vacías: solo
tienen nombre. Sin salas, puestos ni horario no hay nada que consultar (F03) ni que reservar (F04).

Javier (P2) necesita describir su biblioteca tal como es y mantenerla al día, sin crear los puestos uno a uno.

El riesgo principal es la **autorización sobre recursos**. En F01 bastaba con filtrar una lista de bibliotecas. Aquí hay
salas y puestos que se modifican por su identificador: un administrador no debe poder tocar los de una biblioteca que no
tiene asignada, aunque conozca su dirección.

Además, en la demo pública (P3) muchos visitantes comparten la misma cuenta de administrador. Deben poder probar los
cambios sin dejar la demo rota para el siguiente.

## 2. Actores

| Actor | Descripción |
|---|---|
| Administrador (P2) | Gestiona el catálogo de las bibliotecas que tiene asignadas. Usa el ordenador. |
| Evaluadora (P3) | Usa la cuenta de demo de administrador en la demo pública. |
| Estudiante (P1) | No ve nada nuevo en F02. Consultará el catálogo a partir de F03. |

## 3. Historias de usuario

- **HU-F02-01** · Como **administrador**, quiero ver los datos, las salas y el horario de cada una de mis bibliotecas,
  para saber cómo están configuradas.
- **HU-F02-02** · Como **administrador**, quiero crear, renombrar y eliminar salas, para que el catálogo se corresponda con
  el edificio.
- **HU-F02-03** · Como **administrador**, quiero añadir filas enteras de puestos, para no crearlos uno a uno.
- **HU-F02-04** · Como **administrador**, quiero deshabilitar un puesto averiado y volver a habilitarlo, para que nadie lo
  reserve mientras tanto.
- **HU-F02-05** · Como **administrador**, quiero indicar a qué hora abre y cierra la biblioteca cada día, para que solo se
  pueda reservar cuando está abierta.
- **HU-F02-06** · Como **evaluadora**, quiero modificar el catálogo de la demo, para valorar cómo funciona de verdad.

## 4. Requisitos funcionales

En los ejemplos, Javier es administrador, tiene asignadas "Central" y "Norte", y no tiene asignada "Sur".

### RF-F02-01 · Ver una biblioteca
Desde la administración, un administrador abre cualquiera de sus bibliotecas y ve su nombre, su dirección, su zona horaria,
su horario y sus salas. De cada sala ve el nombre, cuántos puestos tiene y cuántos están habilitados. El nombre, la dirección
y la zona horaria no se pueden cambiar desde la interfaz: son datos iniciales. (HU-F02-01, D-01)

- **CA-F02-01.1** (abrir una biblioteca)
  Given Javier está en la administración
  When abre "Central"
  Then ve su nombre, su dirección, su zona horaria, el horario de los siete días y sus salas, ordenadas por nombre
- **CA-F02-01.2** (recuento de puestos)
  Given la "Sala de lectura" de "Central" tiene 12 puestos, 2 de ellos deshabilitados
  When Javier abre "Central"
  Then ve que la sala tiene 12 puestos y que 10 están habilitados
- **CA-F02-01.3** (sin salas)
  Given "Norte" no tiene ninguna sala
  When Javier abre "Norte"
  Then ve "Esta biblioteca no tiene salas" y puede crear la primera
- **CA-F02-01.4** (biblioteca ajena o inexistente)
  Given Javier no tiene asignada "Sur"
  When abre la dirección de "Sur", o la de una biblioteca que no existe
  Then en los dos casos ve "Página no encontrada"
- **CA-F02-01.5** (carga y fallo)
  Given Javier abre una biblioteca o una sala
  When los datos aún no han llegado
  Then ve un texto que indica que se están cargando
  And si no llegan en 6 segundos o la petición falla, ve "No se puede conectar con el servidor" y puede reintentar

### RF-F02-02 · Crear y renombrar salas
Un administrador crea salas en sus bibliotecas y les cambia el nombre. (HU-F02-02)

Reglas:
- El nombre se guarda sin espacios al principio ni al final, no puede estar vacío y tiene como máximo 60 caracteres.
- El nombre no admite el carácter nulo (U+0000), que la base de datos no puede guardar (C-03).
- No puede haber dos salas con el mismo nombre en una biblioteca, sin distinguir mayúsculas de minúsculas: "Sala Azul" y
  "sala azul" son el mismo nombre. En bibliotecas distintas sí puede repetirse.
- Una biblioteca tiene como máximo 50 salas (C-01).

- **CA-F02-02.1** (crear)
  Given "Central" no tiene ninguna sala llamada "Sala Azul"
  When Javier crea en "Central" la sala "Sala Azul"
  Then "Sala Azul" aparece entre las salas de "Central", sin puestos
- **CA-F02-02.2** (nombre repetido)
  Given "Central" tiene la sala "Sala Azul"
  When Javier crea en "Central" la sala " sala azul "
  Then se rechaza con el mensaje "Ya existe una sala con ese nombre en esta biblioteca"
  And en "Norte", que no la tiene, sí puede crearla
- **CA-F02-02.3** (nombre no válido)
  Given Javier crea o renombra una sala
  When el nombre está vacío, tiene solo espacios, tiene 61 caracteres o contiene el carácter nulo
  Then se rechaza indicando el motivo
  And con 60 caracteres se acepta
- **CA-F02-02.4** (renombrar)
  Given "Central" tiene las salas "Sala Azul", con 12 puestos, y "Sala Verde"
  When Javier cambia "Sala Azul" por "Sala Norte"
  Then la sala pasa a llamarse "Sala Norte" y conserva sus 12 puestos
  And si intenta llamarla "sala verde", se rechaza con el mensaje de CA-F02-02.2
- **CA-F02-02.5** (cambiar solo las mayúsculas)
  Given "Central" tiene la sala "sala azul"
  When Javier la renombra a "Sala Azul"
  Then el cambio se acepta: una sala no choca consigo misma
- **CA-F02-02.6** (máximo de salas)
  Given "Central" tiene 49 salas
  When Javier crea una más
  Then se crea
  And la siguiente se rechaza indicando que una biblioteca admite 50 salas como máximo

### RF-F02-03 · Añadir puestos por filas
Un administrador añade puestos a una sala indicando una fila y los números que quiere, del primero al último: "fila A, del 1 al
12". (HU-F02-03)

Reglas:
- La fila es una letra de la A a la Z, sin Ñ. Se puede escribir en minúscula: se guarda en mayúscula.
- Los números van del 1 al 30, y el primero no es mayor que el último (P-01).
- El código de puesto es la fila, un guion y el número con dos cifras: `A-01`, `A-12`.
- Se añaden todos los puestos pedidos o ninguno. Si alguno ya existe, no se añade ninguno (P-05).
- Los números de una fila pueden tener huecos, por ejemplo para un pasillo.

- **CA-F02-03.1** (fila nueva)
  Given la "Sala Azul" no tiene puestos
  When Javier añade la fila A, del 1 al 12
  Then la sala tiene los puestos `A-01` a `A-12`, todos habilitados
- **CA-F02-03.2** (ampliar una fila)
  Given la fila A de la "Sala Azul" llega hasta `A-12`
  When Javier añade la fila "a", del 13 al 15
  Then se crean `A-13`, `A-14` y `A-15`
- **CA-F02-03.3** (algún puesto ya existe)
  Given la fila A tiene los puestos `A-01` a `A-12`
  When Javier añade la fila A, del 12 al 14
  Then se rechaza indicando que `A-12` ya existe
  And no se crean ni `A-13` ni `A-14`
- **CA-F02-03.4** (datos no válidos)
  Given Javier añade puestos a una sala
  When la fila no es una sola letra de la A a la Z, algún número no es un entero entre 1 y 30, o el primero es mayor que el último
  Then se rechaza indicando qué campo es incorrecto y por qué
  And del 30 al 30 se acepta, y se crea `A-30`
- **CA-F02-03.5** (mismo código en otra sala)
  Given la "Sala Azul" tiene el puesto `A-01`
  When Javier añade una fila A a la "Sala Verde"
  Then la "Sala Verde" también tiene su propio `A-01`
- **CA-F02-03.6** (recuperar un puesto eliminado)
  Given Javier eliminó `A-05` por error y la fila A conserva los demás puestos
  When añade la fila A, del 5 al 5
  Then `A-05` vuelve a existir, habilitado y en su lugar entre `A-04` y `A-06`

### RF-F02-04 · Ver, deshabilitar y habilitar puestos
Un administrador ve los puestos de una sala agrupados por fila y ordenados por número. Puede deshabilitar un puesto y volver a
habilitarlo, de uno en uno (C-02). Un puesto deshabilitado sigue existiendo, con el mismo código. (HU-F02-04)

- **CA-F02-04.1** (puestos de una sala)
  Given la "Sala Azul" tiene las filas A y B
  When Javier abre la sala
  Then ve los puestos agrupados por fila, primero la A, y ordenados por número
- **CA-F02-04.2** (deshabilitar)
  Given el puesto `A-05` está habilitado
  When Javier lo deshabilita
  Then `A-05` aparece como deshabilitado, con un texto y no solo con un color
  And el recuento de puestos habilitados de la sala baja en uno
- **CA-F02-04.3** (volver a habilitar)
  Given el puesto `A-05` está deshabilitado
  When Javier lo habilita
  Then vuelve a estar habilitado con el mismo código
- **CA-F02-04.4** (repetir la acción)
  Given el puesto `A-05` ya está deshabilitado, porque se hizo desde otra ventana
  When Javier lo deshabilita
  Then queda deshabilitado, sin ningún error

### RF-F02-05 · Eliminar puestos y salas
Un administrador puede eliminar un puesto o una sala que creó por error. Eliminar no se puede deshacer, así que siempre se pide
confirmación. (HU-F02-02, HU-F02-03)

Regla: solo se puede eliminar lo que **nunca se ha reservado**. En F02 no hay reservas, así que todo se puede eliminar. La
restricción se implementará y se probará en F04 (§7).

- **CA-F02-05.1** (eliminar un puesto)
  Given la "Sala Azul" tiene los puestos `A-01` a `A-12`
  When Javier elimina `A-05` y lo confirma
  Then `A-05` desaparece y los demás conservan su código
- **CA-F02-05.2** (eliminar una sala)
  Given la "Sala Azul" tiene 12 puestos
  When Javier pide eliminarla
  Then antes de confirmar lee el nombre de la sala y que se eliminarán también sus 12 puestos
  And si lo confirma, desaparecen la sala y sus puestos
- **CA-F02-05.3** (no confirmar)
  Given Javier ha pedido eliminar una sala o un puesto
  When cancela en la confirmación
  Then no se elimina nada
- **CA-F02-05.4** (ya eliminado)
  Given Javier tiene abierta una sala que se ha eliminado desde otra ventana
  When intenta renombrarla, añadirle puestos o eliminarla
  Then se le indica que ya no existe y puede volver a su biblioteca

### RF-F02-06 · Horario de la biblioteca
Un administrador indica, para cada día de la semana, si la biblioteca abre y, si abre, su hora de apertura y su hora de cierre.
Las horas se interpretan en la zona horaria de la biblioteca. Vale para todas sus salas. (HU-F02-05)

Reglas:
- Cada día tiene un solo periodo de apertura o está cerrado.
- La hora de cierre es posterior a la de apertura y nunca pasa de la medianoche. Se admite `24:00` como hora de cierre
  (P-02).
- Las horas van en intervalos de 30 minutos: `08:00`, `08:30` (P-03).
- Los siete días se guardan juntos: si uno no es válido, no se guarda ninguno.
- Una biblioteca sin horario configurado está cerrada los siete días.

- **CA-F02-06.1** (guardar)
  Given "Central" está cerrada los siete días
  When Javier indica de lunes a viernes de 08:00 a 21:00, el sábado de 09:00 a 14:00 y el domingo cerrado, y lo guarda
  Then ve ese horario al volver a abrir "Central"
- **CA-F02-06.2** (cierre no posterior a la apertura)
  Given Javier modifica el horario
  When indica el martes de 10:00 a 10:00, o de 10:00 a 09:30
  Then se rechaza indicando el día y el motivo, y el horario guardado no cambia
  And de 10:00 a 10:30 se acepta
- **CA-F02-06.3** (medianoche)
  Given Javier modifica el horario
  When indica el lunes de 08:00 a 24:00
  Then se acepta
  And no puede indicar 24:00 como hora de apertura
- **CA-F02-06.4** (intervalos)
  Given Javier modifica el horario
  When se envía una hora como 08:15
  Then se rechaza indicando que las horas van de 30 en 30 minutos
- **CA-F02-06.5** (la zona horaria es la de la biblioteca)
  Given "Central" abre a las 08:00 en la zona horaria `Europe/Madrid`
  When Javier abre su horario desde un ordenador configurado en otra zona horaria
  Then ve 08:00 y el nombre de la zona horaria de la biblioteca

### RF-F02-07 · Catálogo de demo
En la demo pública, el catálogo de las bibliotecas asignadas al administrador de demo tiene datos realistas y se puede modificar.
El sistema lo restablece a su estado inicial **una hora después del primer cambio** guardado desde el restablecimiento anterior,
haya más cambios o no (P-04). Cuenta como cambio cualquier acción de guardar o eliminar que termina bien, aunque deje todo como
estaba (C-04). Se restablece a la vez el catálogo de todas esas bibliotecas. Fuera de la
demo pública, el catálogo nunca se restablece. (HU-F02-06, vision.md §3 P3)

- **CA-F02-07.1** (datos realistas)
  Given la demo pública con el catálogo recién restablecido
  When la evaluadora abre "Central" y "Norte" con la cuenta de demo de administrador
  Then cada una tiene dirección, horario y al menos dos salas con puestos, alguno de ellos deshabilitado
- **CA-F02-07.2** (se puede modificar)
  Given la evaluadora ha iniciado sesión con la cuenta de demo de administrador
  When crea, modifica o elimina algo del catálogo
  Then el cambio se guarda como el de cualquier administrador
- **CA-F02-07.3** (restablecimiento)
  Given un visitante elimina las salas de "Central" en la demo a las 10:00, y otro crea una sala en "Norte" a las 10:50
  When alguien abre esas bibliotecas a las 10:59
  Then ve los dos cambios
  And a partir de las 11:00, las dos tienen exactamente su catálogo inicial, sin nada de lo que se hubiera añadido
- **CA-F02-07.4** (aviso)
  Given la evaluadora abre una biblioteca en la demo pública
  Then lee que el catálogo se restablece solo, como mucho una hora después de un cambio
- **CA-F02-07.5** (fuera de la demo)
  Given la aplicación en local, con un catálogo modificado por el administrador
  When se vuelven a cargar los datos iniciales
  Then el catálogo modificado no cambia
  And no aparece el aviso de la demo

## 5. Requisitos no funcionales

Verificación: **[test]** automático o **[revisión]** manual.

| ID | Requisito | Verificación |
|---|---|---|
| **RNF-F02-01** | **Autorización sobre recursos:** cada operación sobre una biblioteca, una sala, un puesto o un horario comprueba en el servidor, en este orden, la sesión, el rol y que la biblioteca a la que pertenece el recurso esté asignada al administrador. Un recurso ajeno y uno que no existe reciben la misma respuesta. (RNF-F01-04, ADR-0003) | [test] para cada operación |
| **RNF-F02-02** | **Entradas validadas en el servidor:** todas las reglas de §4 se cumplen aunque la petición no venga de la web, y una petición que cambia datos enviada desde otro sitio se rechaza. (RNF-F01-03) | [test] |
| **RNF-F02-03** | **Concurrencia:** dos peticiones simultáneas nunca dejan nombres de sala o códigos de puesto repetidos, puestos sin sala ni horarios mezclados. Lo garantiza la base de datos. | [test] |
| **RNF-F02-04** | **Accesibilidad:** las páginas nuevas cumplen WCAG 2.2 AA, se usan por completo con teclado y siguen el diseño de F10. Tras eliminar algo, el foco no se pierde y el resultado se anuncia. | [test] + [revisión] |
| **RNF-F02-05** | **Anchos:** las páginas nuevas se diseñan para el ordenador, pero se pueden usar desde 320 px de ancho sin desplazamiento horizontal. (RNF-F10-04) | [test] |
| **RNF-F02-06** | **Envíos:** los formularios y botones nuevos cumplen RNF-F01-07: límite de 15 segundos, reintento sin perder los datos y una sola petición aunque se repita la acción. | [test] |

Criterios de los RNF:

- **CA-RNF-F02-01.1** Given cada operación de F02 y cada actor (visitante, estudiante, administrador sin la biblioteca asignada y administrador con ella), When la realiza sobre "Sur" o sobre algo que contiene, Then recibe, respectivamente, "no autenticado", "prohibido", "no encontrado" o el resultado de la operación, And en los tres primeros casos no cambia ningún dato.
- **CA-RNF-F02-01.2** Given Javier tiene asignada "Central" pero no "Sur", When pide una sala o un puesto de "Sur" a través de la dirección de "Central", Then recibe "no encontrado" y no cambia ningún dato.
- **CA-RNF-F02-02.1** Given un administrador con la sesión iniciada, When otro sitio web envía en su nombre una petición para eliminar una sala, Then se rechaza y la sala sigue existiendo.
- **CA-RNF-F02-03.1** Given dos administradores de "Central", When crean a la vez una sala con el mismo nombre, Then solo se crea una, And el otro recibe el mensaje de CA-F02-02.2.
- **CA-RNF-F02-03.2** Given una sala sin puestos, When se envían a la vez dos peticiones para añadir la fila A, del 1 al 5, Then hay cinco puestos, sin códigos repetidos, And una de las peticiones se rechaza como en CA-F02-03.3.
- **CA-RNF-F02-03.3** Given dos administradores de "Central" guardan a la vez horarios distintos, Then queda entero uno de los dos, nunca días de uno y días del otro.
- **CA-RNF-F02-03.4** Given "Central" tiene 49 salas, When se crean dos a la vez con nombres distintos, Then "Central" tiene 50 salas, And la otra petición se rechaza como en CA-F02-02.6.
- **CA-RNF-F02-04.1** Given cada página y cada estado nuevos, When se analizan con la herramienta automática de accesibilidad, Then no hay infracciones de WCAG 2.2 AA.
- **CA-RNF-F02-04.2** Given un usuario que solo usa el teclado, When confirma o cancela una eliminación, Then el foco queda en un elemento visible y relacionado con lo que estaba haciendo, And el resultado de eliminar se anuncia a los lectores de pantalla.
- **CA-RNF-F02-05.1** Given cada página nueva a 320 px de ancho, también una sala con filas de 30 puestos, Then no hay desplazamiento horizontal.
- **CA-RNF-F02-06.1** Given un administrador envía un formulario o confirma una eliminación, When repite la acción antes de que termine, Then solo se hace una petición, And si el servidor no responde en 15 segundos, ve "No se puede conectar con el servidor" y puede reintentar.

## 6. Casos límite

- **Nombre de sala en el borde de longitud:** 60 y 61 caracteres (CA-F02-02.3).
- **Nombres que solo se diferencian en mayúsculas o en espacios alrededor:** son el mismo (CA-F02-02.2). Las tildes sí
  distinguen: "Sala Tecnica" y "Sala Técnica" son dos nombres.
- **Números en el borde:** 1 y 30, frente a 0 y 31 (CA-F02-03.4).
- **Eliminar un puesto del medio:** queda un hueco. Los demás no cambian de código, porque está escrito en las mesas
  (CA-F02-05.1). El hueco se puede volver a ocupar (CA-F02-03.6).
- **Eliminar todos los puestos de una fila:** la fila desaparece. Se puede volver a añadir.
- **Dos administradores cambian lo mismo, uno después de otro:** queda lo último guardado, sin aviso (P-06). Se acepta porque
  pocas personas gestionan una misma biblioteca y el cambio se ve al volver a abrirla.
- **Sala sin puestos:** es válida y muestra un texto que lo indica.
- **Añadir puestos a una sala que otro elimina a la vez:** o se crean y se eliminan con ella, o se indica que ya no existe
  (RNF-F02-03).
- **Horario de 00:00 a 24:00:** abierta todo el día (CA-F02-06.3).
- **Días de cambio de hora:** el horario guarda horas del día, no instantes. Cómo afecta a las franjas se especifica en F03.
- **Restablecimiento de la demo mientras alguien la usa:** quien llegue poco antes de que se cumpla la hora verá desaparecer sus
  cambios pronto. Sus siguientes acciones pueden responder que algo ya no existe, con un mensaje comprensible (CA-F02-05.4).
- **Demo sin visitas cuando se cumple la hora:** la siguiente persona que abra el catálogo lo ve ya restablecido, aunque el
  servidor haya estado suspendido (CA-F02-07.3).
- **Consultar una biblioteca mientras se restablece, o mientras otro administrador guarda:** se ve entera como estaba antes o
  entera como queda después, nunca una mezcla (C-05).
- **Cambio rechazado en la demo:** no cuenta como primer cambio.

## 7. Fuera de alcance

- Crear, renombrar o eliminar bibliotecas, y cambiar su dirección o su zona horaria: son datos iniciales (D-01, decisión A).
- Asignar bibliotecas a administradores (D-01).
- Que el estudiante vea bibliotecas, salas o puestos (F03).
- Impedir que se elimine lo que ya se ha reservado, y qué pasa con las reservas al deshabilitar un puesto o cambiar el horario
  (F04). La regla está escrita en RF-F02-05.
- Cierres excepcionales y normas de uso (F05).
- Horario propio de cada sala, varios periodos en un día y horarios que pasan de medianoche (decisión E).
- Características de los puestos, como enchufe o ventana (decisión C).
- Dibujar el plano de una sala: la vista de sala de F03 se basará en las filas.
- Deshabilitar una fila o una sala enteras de una vez (C-02). Las obras en una sala son un cierre excepcional (F05).
- Cambiar el código de un puesto: se elimina y se crea otro.
- Historial de quién cambió qué en el catálogo.

## 8. Preguntas abiertas

Ninguna. Todas resueltas en §9.

## 9. Clarificaciones

### Sesión 2026-12-25 (decisiones de alcance, antes del borrador)

| ID | Pregunta | Decisión | Impacto en la spec |
|---|---|---|---|
| A | ¿Qué datos de la biblioteca edita el administrador? | Ninguno: nombre, dirección y zona horaria son datos iniciales. Los datos iniciales reconocen cada biblioteca por su nombre: si se renombrara, la siguiente carga crearía otra. Como nadie escribe nombres de biblioteca en la interfaz, no hace falta que distingan mayúsculas (nota de T-F01-03) | RF-F02-01, §7 |
| B | ¿Puede la cuenta de demo modificar el catálogo? | Sí, y se restablece solo cada cierto tiempo | RF-F02-07 |
| C | ¿Cómo se organizan los puestos? | Por filas: una letra y un número. Sin características | RF-F02-03, §7 |
| D | ¿Qué pasa con un puesto que ya no se usa? | Se deshabilita. Solo se puede eliminar si nunca se ha reservado | RF-F02-04, RF-F02-05 |
| E | ¿Cómo es el horario? | Uno por biblioteca, con un periodo por día, sin pasar de medianoche | RF-F02-06, §7 |
| F | ¿Qué ve el estudiante en F02? | Nada nuevo hasta F03 | §2, §7 |

### Sesión 2026-12-25 (clarificación)

| ID | Pregunta / ambigüedad | Decisión | Impacto en la spec |
|---|---|---|---|
| P-01 | ¿Cuántos puestos admite una fila? | 30. Con 26 filas, hasta 780 por sala | RF-F02-03, CA-F02-03.4 |
| P-02 | ¿Se admite cerrar a las 24:00? | Sí. Si no, una biblioteca abierta hasta medianoche tendría que decir 23:30 | RF-F02-06, CA-F02-06.3 |
| P-03 | ¿Cada cuántos minutos puede abrir o cerrar? | Cada 30 | RF-F02-06, CA-F02-06.4 |
| P-04 | ¿Cuándo se restablece el catálogo de demo? | Una hora después del primer cambio. Contando desde el último, alguien que siguiera haciendo cambios la dejaría rota indefinidamente | RF-F02-07, CA-F02-07.3, CA-F02-07.4, §6 |
| P-05 | Si se elimina un puesto por error, ¿se puede volver a crear? | Sí. El borrador lo impedía: los números continuaban siempre después del más alto. Ahora se indican el primero y el último | RF-F02-03, CA-F02-03.1 a 03.4, nuevo CA-F02-03.6, CA-RNF-F02-03.2 |
| P-06 | Si dos administradores cambian lo mismo, ¿qué cambio queda? | El último que se guarda, sin aviso | §6 |
| C-01 | ¿Cuántas salas admite una biblioteca? El borrador no ponía límite, y la demo es pública | 50, en toda la aplicación | RF-F02-02, nuevos CA-F02-02.6 y CA-RNF-F02-03.4 |
| C-02 | ¿Se pueden deshabilitar varios puestos a la vez? | No: de uno en uno | RF-F02-04, §7 |

### Sesión 2026-12-25 (al preparar T-F02-01)

| ID | Pregunta / ambigüedad | Decisión | Impacto en la spec |
|---|---|---|---|
| C-03 | La base de datos no puede guardar el carácter nulo (U+0000). No se escribe con el teclado, pero puede llegar en una petición hecha a mano y acabaría en un error del servidor. ¿Se rechaza? | Sí, como un dato no válido más. Los demás caracteres se admiten | RF-F02-02, CA-F02-02.3 |

### Sesión 2026-12-28 (al preparar T-F02-07)

| ID | Pregunta / ambigüedad | Decisión | Impacto en la spec |
|---|---|---|---|
| C-04 | En la demo, ¿empieza a contar la hora si se guarda algo sin cambiar nada, como deshabilitar un puesto ya deshabilitado? | Sí. Distinguirlo obligaría a comparar el antes y el después en cada operación, y solo evitaría algún restablecimiento de más | RF-F02-07 |
| C-05 | Si alguien consulta una biblioteca justo cuando cambia, ¿puede ver el horario de antes con las salas de después? | No: se ve entera como estaba o como queda | §6 |
