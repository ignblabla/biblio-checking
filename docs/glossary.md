# Glosario

> Lenguaje común del proyecto SitioLibre. Un concepto = una palabra = un identificador.
> Estado: v0.9 (F02) · Si un término de una spec o del código no está aquí, se añade aquí primero.
> Identificadores: sin tildes ni ñ; en forma base y en singular (las mayúsculas y separadores se fijan en CLAUDE.md, M3).
> "(provisional, F0X)": término de una feature futura; su definición se confirmará en la spec de esa feature.

## 1. Personas, roles y acceso

| Término | Definición | Identificador | Evitar / no confundir con |
|---|---|---|---|
| Usuario | Persona con cuenta en SitioLibre, sea cual sea su rol. | `usuario` | No es sinónimo de *estudiante*: un administrador también es usuario. |
| Estudiante | Usuario que consulta disponibilidad y hace reservas para sí mismo. | `estudiante` | Evitar "alumno", "cliente", "lector". |
| Administrador | Usuario que gestiona las bibliotecas que tiene asignadas: sus salas, puestos, horarios, cierres y normas. | `administrador` | Evitar "admin" en specs y en la interfaz (sí en conversación). No existe un superadministrador en la interfaz (D-01). |
| Rol | Tipo de usuario que determina qué acciones puede realizar: estudiante o administrador. | `rol` | No confundir con *asignación*: el rol dice qué tipo de usuario eres; la asignación, sobre qué bibliotecas actúas. |
| Asignación | Relación que autoriza a un administrador a gestionar una biblioteca concreta. Un administrador puede tener varias. | `asignacion` | No confundir con *rol*. Sin asignación, un administrador no puede gestionar ninguna biblioteca. |
| Registro | Creación de una cuenta de estudiante por parte de la propia persona. | `registro` | No confundir con *check-in* (confirmar llegada al puesto). Los administradores no se registran: se crean como datos iniciales. |
| Titular | Estudiante al que pertenece una reserva. | `titular` | Evitar "propietario", "dueño". |
| Cuenta de demo | Cuenta precargada, de estudiante o de administrador, con la que cualquier visitante puede probar la demo pública sin registrarse (P3). | `cuenta_demo` | Forma parte de los *datos iniciales*. |
| Datos iniciales | Información que se carga en el sistema sin pasar por la interfaz: bibliotecas, administradores, asignaciones y datos de demo. | `datos_iniciales` | No es una funcionalidad para usuarios (D-01). |
| Cuenta | Datos con los que un usuario se identifica en SitioLibre: email, nombre, contraseña y rol. | `cuenta` | No confundir con *perfil* (la pantalla donde se ven) ni con *sesión*. |
| Contraseña | Secreto que el usuario conoce y que, junto con su email, le permite iniciar sesión. | `clave` | El identificador es `clave` porque "contraseña" lleva ñ; nunca `contrasena`. `password` solo en APIs de librerías. |
| Sesión | Periodo en que un usuario está identificado, desde que inicia sesión hasta que la cierra o caduca. Una cuenta puede tener varias sesiones abiertas a la vez (varios dispositivos). | `sesion` | No confundir con *cuenta*. |
| Inicio de sesión | Acción de identificarse con email y contraseña para abrir una sesión. | `inicio_sesion` | Evitar "login" en specs e interfaz. **No confundir con *registro*** (crear la cuenta). |
| Cierre de sesión | Acción con la que el usuario termina su sesión. | `cierre_sesion` | Evitar "logout". **No confundir con *cierre excepcional* ni con *hora de cierre***. |
| Perfil | Pantalla donde un usuario ve y modifica los datos de su cuenta. | `perfil` | No confundir con *cuenta*. |
| Administración | Zona de la aplicación reservada a los administradores. | `administracion` | Evitar "panel", "backoffice", "admin". |

## 2. Espacios

| Término | Definición | Identificador | Evitar / no confundir con |
|---|---|---|---|
| Catálogo | Conjunto de salas, puestos y horario de una biblioteca, que gestiona su administrador. | `catalogo` | No es el catálogo de libros (no-objetivo). |
| Restablecimiento | Vuelta automática del catálogo de demo a su estado inicial, una hora después del primer cambio. Solo ocurre en la demo pública. | `restablecimiento` | No confundir con *datos iniciales* (lo que se carga) ni con recuperar una contraseña. |
| Biblioteca | Edificio o centro con dirección, horario y zona horaria propios, que contiene una o varias salas. | `biblioteca` | Evitar "centro", "sede". |
| Sala | Espacio dentro de una biblioteca que agrupa puestos. | `sala` | No es una reserva de sala completa: solo se reservan puestos (no-objetivo). |
| Fila | Grupo de puestos de una sala que comparten letra, de la A a la Z sin Ñ. Los puestos de una fila están uno al lado de otro. | `fila` | No confundir con las filas de una tabla ni con la *lista de espera*. |
| Puesto | Lugar individual de estudio, dentro de una sala, que se reserva por franjas. | `puesto` | Evitar "asiento", "sitio", "plaza". No es una sala. |
| Código de puesto | Identificador visible y único dentro de una sala que permite reconocer un puesto: la letra de su fila, un guion y un número de dos cifras (p. ej. A-12). | `codigo_puesto` | No confundir con el identificador interno del sistema. |
| Tejuelo | Forma en que la interfaz muestra un código o un nombre corto: rectángulo blanco, borde fino y texto en negrita, como la etiqueta con la signatura en el lomo de un libro. Se usa para el logotipo, los nombres de biblioteca y, desde F02, los códigos de puesto. | `tejuelo` | Es solo presentación: no es el *código de puesto*, sino cómo se ve. Evitar "etiqueta" (choca con la etiqueta de un campo), "chip", "badge". |
| Puesto habilitado | Puesto que puede reservarse porque no está fuera de servicio. El administrador puede deshabilitarlo y volver a habilitarlo. | `habilitado` | Lo contrario es *deshabilitado*, no "eliminado": sigue existiendo. **No confundir con *disponible***: un puesto habilitado puede no estar disponible en una franja porque ya está reservado. |
| Vista de sala | Representación de una sala que muestra sus puestos y su disponibilidad en una franja. | `vista_sala` | Evitar "mapa" en specs, para no sugerir un mapa geográfico. |

## 3. Tiempo

| Término | Definición | Identificador | Evitar / no confundir con |
|---|---|---|---|
| Zona horaria de la biblioteca | Zona horaria en la que se interpretan todas las horas de una biblioteca: horario, franjas, ventanas y plazos. | `zona_horaria` | Nunca la del dispositivo del usuario. |
| Franja | Intervalo de tiempo semiabierto [inicio, fin) en la zona horaria de la biblioteca. | `franja` | Evitar "slot", "tramo", "turno". |
| Horario | Conjunto de horas de apertura y de cierre habituales de una biblioteca para cada día de la semana. Vale para todas sus salas; un día tiene un solo periodo o está cerrado. | `horario` | No confundir con *franja* (un intervalo concreto) ni con *cierre excepcional*. |
| Hora de apertura | Momento del día a partir del cual una biblioteca está abierta según su horario. | `hora_apertura` | — |
| Hora de cierre | Momento del día a partir del cual una biblioteca deja de estar abierta según su horario. Es el extremo excluido del periodo de apertura. | `hora_cierre` | **No confundir con *cierre excepcional***. |
| Cierre excepcional | Periodo en que una biblioteca o sala no abre aunque su horario habitual diga que sí (festivo, obras). | `cierre_excepcional` | No confundir con la *hora de cierre* diaria del horario. |
| Disponible | Dicho de un puesto en una franja: está habilitado, su biblioteca está abierta según su horario durante toda la franja, ningún cierre excepcional afecta a la biblioteca ni a la sala y no tiene ninguna reserva activa que se solape con ella. | `disponible` | **No confundir con *habilitado***: "disponible" siempre se refiere a una franja concreta. |
| Solapamiento | Dos franjas se solapan si comparten algún instante: inicio A < fin B y inicio B < fin A. Por ser semiabiertas, 10:00–12:00 y 12:00–14:00 no se solapan. | `solapamiento` | Evitar "conflicto", "choque", "coincidencia". |
| Ventana de check-in | Franja durante la cual el titular puede hacer check-in: [inicio de la reserva − X, inicio + Y). X e Y los fija la norma de uso (provisional, F06). | `ventana_check_in` | No confundir con la franja de la reserva. |

## 4. Reserva

| Término | Definición | Identificador | Evitar / no confundir con |
|---|---|---|---|
| Reserva | Derecho de un titular a ocupar un puesto concreto durante una franja concreta. | `reserva` | Evitar "booking", "cita". |
| Reserva activa | Reserva que ocupa su puesto e impide que otra se solape con ella: estados *pendiente de pago*, *confirmada* o *en uso*. | `activa` (cualidad derivada del estado, no un estado) | No es un estado propio. |
| Check-in | Confirmación de que el titular está presente en el puesto reservado. Préstamo aceptado del inglés (excepción documentada a los identificadores en español). | `check_in` | **No confundir con *registro*** (creación de cuenta). |
| Cancelación | Fin anticipado de una reserva antes de que empiece, por decisión del titular, de un administrador o del sistema (p. ej. por un cierre excepcional). Se guarda quién la originó. | `cancelacion` | **"Cancelar" no implica siempre al titular**: el origen cambia las consecuencias (penalización, reembolso, aviso). |
| Modificación | Cambio de puesto o de franja de una reserva existente (provisional, F06). | `modificacion` | Pendiente de decidir en F06 si conserva la misma reserva o equivale a cancelar y crear otra. |
| Ocupación | Proporción de puestos con reserva activa sobre los puestos habilitados de una sala o biblioteca, en una franja. | `ocupacion` | No confundir con *disponible* (dato de un puesto); la ocupación es un dato agregado. |
| Historial | Lista de las reservas de un estudiante, en cualquier estado, incluidas las pasadas. | `historial` | — |

### Estados de la reserva

Los estados concuerdan en femenino con *reserva*. Las transiciones entre estados las define cada spec, no este glosario.

| Estado | Definición | Identificador | Evitar / no confundir con |
|---|---|---|---|
| Pendiente de pago | Reserva creada que espera a que se complete un pago para confirmarse (provisional, F09). | `pendiente_pago` | — |
| Confirmada | Reserva vigente que todavía no ha empezado a usarse. | `confirmada` | — |
| En uso | Reserva cuyo titular ha hecho check-in y cuya franja no ha terminado (desde F06). | `en_uso` | — |
| Finalizada | Reserva cuya franja ha terminado sin haber sido cancelada ni marcada como no presentada. | `finalizada` | No confundir con *cancelada*. |
| Cancelada | Reserva terminada por una cancelación. | `cancelada` | Ver *cancelación*: guarda su origen. |
| No presentada | Reserva cuya ventana de check-in se cerró sin check-in (desde F06). Genera una falta. | `no_presentada` | Sustituye a `no_presentado` del ejercicio del M1 (concordancia con *reserva*). |

## 5. Normas

| Término | Definición | Identificador | Evitar / no confundir con |
|---|---|---|---|
| Norma de uso | Regla configurable por el administrador que limita cómo se reserva y se usa una biblioteca. | `norma` | Evitar "regla", "política", "configuración". |
| Duración máxima de reserva | Tiempo máximo que puede abarcar una reserva. | `duracion_maxima` | No confundir con un límite diario o semanal por estudiante (si existe, será otra norma). |
| Antelación máxima de reserva | Tiempo máximo entre el momento de reservar y el inicio de la reserva. | `antelacion_maxima` | **No confundir con *plazo de cancelación***: "antelación" a secas es ambiguo y no se usa sola. |
| Plazo de cancelación | Tiempo mínimo antes del inicio de una reserva hasta el que el titular puede cancelarla. | `plazo_cancelacion` | **No confundir con *antelación máxima de reserva***. |
| Falta | Registro de que un titular no se presentó a una reserva. | `falta` | **No confundir con *penalización***: la falta es el hecho; la penalización, su consecuencia. |
| Penalización | Restricción que se aplica a un estudiante al acumular faltas según las normas de uso (provisional, F05/F06). | `penalizacion` | Evitar "sanción", "multa", "bloqueo". |

## 6. Comunicación y pagos

| Término | Definición | Identificador | Evitar / no confundir con |
|---|---|---|---|
| Notificación | Mensaje que SitioLibre envía a un usuario dentro de la aplicación y/o por email (provisional, F07). | `notificacion` | Evitar "aviso", "alerta", "mensaje". |
| Recordatorio | Notificación que se envía antes del inicio de una reserva (provisional, F07). | `recordatorio` | Es un tipo de notificación, no un concepto aparte. |
| Lista de espera | Cola de estudiantes interesados en un puesto o franja que no está disponible (provisional, F08). | `lista_espera` | Qué se espera exactamente (puesto concreto, cualquier puesto de una sala…) se decidirá en F08. |
| Solicitud de espera | Inscripción de un estudiante en una lista de espera (provisional, F08). | `solicitud_espera` | No es una reserva: no ocupa ningún puesto. |
| Pago | Cobro simulado asociado a una reserva (provisional, F09; motivo pendiente, D-03). | `pago` | Evitar "cobro", "transacción". |
| Reembolso | Devolución total o parcial de un pago (provisional, F09). | `reembolso` | Evitar "devolución". |

## 7. Términos técnicos

| Término | Definición | Identificador | Evitar / no confundir con |
|---|---|---|---|
| Salud del sistema | Estado de funcionamiento de la API y de su conexión con la base de datos: "ok" o "degradado". | `salud` | Evitar "health", "estado" a secas (choca con *estado de la reserva*). |
| Configuración (de la aplicación) | Conjunto de valores técnicos con los que arranca la API (conexión a la base de datos, puerto, entorno, nivel de log, versión), leídos de variables de entorno. | `config` | **No confundir con *norma de uso***: las normas las configura un administrador para su biblioteca; la configuración es técnica y la fija quien despliega. |
| Conexión a la base de datos | Recurso técnico con el que la API se comunica con PostgreSQL. | `conexionBd` | Evitar "cliente" (en el glosario es un sinónimo prohibido de *estudiante*). |
| Versión desplegada | Identificador corto del commit que está en servicio en la demo. | `version` | — |

## 8. Preguntas abiertas del glosario

| ID | Pregunta | Se resolverá en |
|---|---|---|
| G-01 | *Cancelación* solo cubre reservas que no han empezado. ¿Qué ocurre si un cierre excepcional o un administrador interrumpe una reserva *en uso*? | F05 / F06 |
| G-02 | *Pendiente de pago* cuenta como reserva activa y bloquea el puesto. ¿Durante cuánto tiempo, si el pago no llega? | F09 |
| G-03 | En una cancelación provocada por un cierre excepcional, ¿el origen es el administrador que creó el cierre o el sistema que la ejecuta? | F05 |