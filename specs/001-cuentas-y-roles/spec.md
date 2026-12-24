# F01 · Cuentas y roles — Especificación

> Estado: **v0.8 · implementada** (validada en `traceability.md`) · Fecha: 2026-12-24 (v0.1 borrador; v0.2 clarificada; v0.3: precisión de la caducidad de la sesión, C-03, detectada al planificar; v0.4: ventana del límite de intentos, IP desconocida e intentos simultáneos, C-04 a C-06, al preparar T-F01-06; v0.5: el identificador de sesión tampoco va en el cuerpo de las respuestas, C-07, antes de T-F01-08; v0.6: navegación, estados de la sesión en la web y envío de formularios, C-08 a C-15, al preparar T-F01-10; v0.7: perfil, administración y cuentas de demo en la web, C-16 a C-21, al preparar T-F01-11; v0.8: cuándo se reinicia el límite de registros, C-22, al validar la feature en T-F01-16)
> Rama: `feature/001-cuentas-y-roles` · Feature: F01 (`docs/product/feature-map.md`)
> Relacionado con: `docs/product/vision.md` §3 (P1, P2, P3) y §6 (no-objetivos), D-01, ADR-0003, `docs/glossary.md`

## 1. Problema

SitioLibre necesita saber **quién** hace cada petición y **qué** puede hacer. Sin cuentas, un estudiante no
puede tener reservas propias, y un administrador no puede gestionar sus bibliotecas sin que cualquiera
pueda hacer lo mismo.

El riesgo principal no es que alguien entre sin contraseña, sino que un usuario identificado **acceda a lo que
no le corresponde**: un estudiante a la administración, o un administrador a una biblioteca que no tiene
asignada (control de acceso roto, riesgo nº 1 de OWASP).

Además, la demo es pública (P3): cualquiera debe poder probarla con cuentas de demo, sin registrarse y sin
dejarla rota para el siguiente visitante.

## 2. Actores

| Actor | Descripción |
|---|---|
| Visitante | Persona sin sesión iniciada. |
| Estudiante (P1) | Usuario con rol estudiante. Se crea por registro o como cuenta de demo. |
| Administrador (P2) | Usuario con rol administrador. Solo existe como dato inicial (D-01). |
| Evaluadora (P3) | Visitante de la demo pública que usa las cuentas de demo. |

## 3. Historias de usuario

- **HU-F01-01** · Como **visitante**, quiero crear una cuenta de estudiante, para poder reservar puestos más adelante.
- **HU-F01-02** · Como **usuario**, quiero iniciar y cerrar sesión, para que solo yo pueda actuar con mi cuenta.
- **HU-F01-03** · Como **usuario**, quiero ver y modificar mi perfil, para mantener mi nombre y mi contraseña al día.
- **HU-F01-04** · Como **administrador**, quiero ver las bibliotecas que tengo asignadas, y solo esas,
  para saber sobre cuáles puedo actuar.
- **HU-F01-05** · Como **evaluadora**, quiero entrar en la demo con una cuenta de cada rol sin registrarme,
  para valorar el proyecto en pocos minutos.

## 4. Requisitos funcionales

### RF-F01-01 · Registro de estudiantes
Un visitante crea una cuenta indicando email, nombre y contraseña. La cuenta creada tiene siempre el rol
estudiante. Al terminar, queda con la sesión iniciada. (HU-F01-01)

Reglas:
- El **email** debe tener formato válido. Se guarda sin espacios al principio ni al final y se compara sin
  distinguir mayúsculas de minúsculas: `Ana@Ejemplo.es` y `ana@ejemplo.es` son el mismo email.
- El **nombre** no puede estar vacío (ni tener solo espacios) y tiene como máximo 100 caracteres.
- La **contraseña** tiene entre 15 y 128 caracteres, sin reglas de composición: se admiten
  espacios y cualquier carácter, y cada carácter Unicode cuenta como uno.
- Desde una misma dirección IP se admiten **10 intentos** de registro, válidos o no. El contador vuelve a cero cuando
  pasa **una hora sin intentos admitidos**; los rechazados por este límite no alargan la espera (C-22).

- **CA-F01-01.1** (registro correcto)
  Given no existe ninguna cuenta con el email `ana@ejemplo.es`
  When un visitante se registra con ese email, el nombre "Ana" y una contraseña válida
  Then se crea una cuenta con rol estudiante
  And la sesión queda iniciada y la aplicación muestra el nombre "Ana"
- **CA-F01-01.2** (longitud mínima de la contraseña)
  Given un visitante rellena el registro con datos válidos
  When la contraseña tiene 14 caracteres
  Then el registro se rechaza indicando que la contraseña debe tener al menos 15 caracteres
  And con 15 caracteres, el registro se acepta
- **CA-F01-01.3** (longitud máxima de la contraseña)
  Given un visitante rellena el registro con datos válidos
  When la contraseña tiene 129 caracteres
  Then el registro se rechaza indicando la longitud máxima
  And con 128 caracteres, el registro se acepta
- **CA-F01-01.4** (email ya registrado)
  Given existe una cuenta con el email `ana@ejemplo.es`
  When un visitante se registra con `ANA@ejemplo.es`
  Then el registro se rechaza con el mensaje "Ya existe una cuenta con ese email"
  And no se crea ninguna cuenta nueva
- **CA-F01-01.5** (datos no válidos)
  Given un visitante rellena el registro
  When el email no tiene formato válido o el nombre está vacío
  Then el registro se rechaza indicando qué campo es incorrecto y por qué
  And no se crea ninguna cuenta
- **CA-F01-01.6** (el rol no se elige)
  Given un visitante envía el registro indicando el rol administrador
  When se procesa el registro
  Then la cuenta se crea con rol estudiante
- **CA-F01-01.7** (longitud máxima del nombre)
  Given un visitante rellena el registro con datos válidos
  When el nombre tiene 101 caracteres
  Then el registro se rechaza indicando la longitud máxima
  And con 100 caracteres, el registro se acepta
- **CA-F01-01.8** (límite de registros)
  Given se han hecho 10 intentos de registro desde la misma dirección IP en la última hora
  When se hace un undécimo intento desde esa dirección IP
  Then se rechaza con el mensaje "Demasiados intentos. Vuelve a intentarlo más tarde"
  And el décimo intento se habría procesado con normalidad
- **CA-F01-01.9** (reinicio del límite de registros, C-22)
  Given se han admitido 10 intentos de registro desde la misma dirección IP, con menos de una hora entre cada uno y el
  siguiente
  When se hace otro intento antes de que pase una hora desde el décimo
  Then se rechaza con el mismo mensaje que en CA-F01-01.8, aunque el primero fuera hace más de una hora
  And cuando ha pasado una hora desde el décimo, el siguiente intento se procesa

### RF-F01-02 · Inicio de sesión
Un usuario inicia sesión con su email y su contraseña. Los intentos fallidos se cuentan para cada combinación
de email y dirección IP, en ventanas de 15 minutos que empiezan con el primer fallo (C-04): tras 5 fallos en la
misma ventana, esa combinación queda bloqueada durante 15 minutos.
Así, nadie puede bloquear la cuenta de otra persona desde su propia conexión, ni dejar bloqueadas las
cuentas de demo para los demás visitantes. (HU-F01-02)

- **CA-F01-02.1** (inicio correcto)
  Given existe la cuenta de `ana@ejemplo.es`
  When inicia sesión con `Ana@Ejemplo.es` y su contraseña
  Then la sesión queda iniciada y la aplicación muestra su nombre
- **CA-F01-02.2** (credenciales incorrectas, sin revelar si la cuenta existe)
  Given existe la cuenta de `ana@ejemplo.es` y no existe la de `nadie@ejemplo.es`
  When se intenta iniciar sesión con `ana@ejemplo.es` y una contraseña incorrecta, o con `nadie@ejemplo.es`
  Then en los dos casos se muestra el mismo mensaje: "Email o contraseña incorrectos"
  And no se inicia ninguna sesión
- **CA-F01-02.3** (límite de intentos)
  Given se han hecho 5 intentos fallidos con el email `ana@ejemplo.es` desde la misma dirección IP, todos en los 15 minutos siguientes al primero de ellos (C-04)
  When se hace un sexto intento con ese email desde esa dirección IP, aunque la contraseña sea correcta
  Then se rechaza con el mensaje "Demasiados intentos. Vuelve a intentarlo más tarde"
  And 15 minutos después del quinto fallo, se puede volver a iniciar sesión
- **CA-F01-02.4** (borde del límite)
  Given se han hecho 4 intentos fallidos con el email `ana@ejemplo.es` desde la misma dirección IP, todos en los 15 minutos siguientes al primero de ellos (C-04)
  When se hace un quinto intento con la contraseña correcta desde esa dirección IP
  Then la sesión se inicia
- **CA-F01-02.5** (el bloqueo no afecta a otras conexiones)
  Given el email `ana@ejemplo.es` está bloqueado para una dirección IP, como en CA-F01-02.3
  When Ana inicia sesión con su contraseña desde otra dirección IP
  Then la sesión se inicia
- **CA-F01-02.6** (borde de la ventana)
  Given se han hecho 4 intentos fallidos con el email `ana@ejemplo.es` desde la misma dirección IP
  When se hace un quinto intento fallido 15 minutos después del primero
  Then la combinación no se bloquea: ese fallo es el primero de una ventana nueva
  And si el quinto fallo llega antes de que pasen 15 minutos, la combinación se bloquea
- **CA-F01-02.7** (datos mal escritos)
  Given un visitante en el inicio de sesión
  When envía un email sin formato válido o deja vacía la contraseña
  Then se le indica qué campo es incorrecto y por qué, sin contar como intento fallido

### RF-F01-03 · Cierre y caducidad de la sesión
El usuario puede cerrar su sesión. Una sesión que no se usa durante 7 días caduca. El uso la prolonga, con una
precisión de una hora: una sesión sigue siendo válida al menos 7 días menos 1 hora después de su último uso,
y nunca más de 7 días. (HU-F01-02)

- **CA-F01-03.1** (cierre de sesión)
  Given un usuario con la sesión iniciada
  When cierra la sesión
  Then la sesión deja de ser válida
  And al intentar abrir su perfil se le pide iniciar sesión
- **CA-F01-03.2** (caducidad)
  Given una sesión cuyo último uso fue hace 7 días
  When el usuario intenta abrir su perfil
  Then se le pide iniciar sesión
- **CA-F01-03.3** (borde de la caducidad)
  Given una sesión cuyo último uso fue hace 7 días menos 1 hora
  When el usuario abre su perfil
  Then lo ve sin volver a iniciar sesión
- **CA-F01-03.4** (cada uso prolonga la sesión)
  Given un usuario inició sesión hace 12 días y usó la aplicación por última vez hace 6
  When abre su perfil
  Then lo ve sin volver a iniciar sesión
- **CA-F01-03.5** (después de cerrar la sesión)
  Given un usuario con la sesión iniciada en cualquier página
  When cierra la sesión
  Then ve la página de inicio, sin pasar por la de inicio de sesión
  And quien inicie sesión después en esa pestaña no va a la página que veía el usuario anterior, tampoco si usa
  el botón Atrás
- **CA-F01-03.6** (cierre fallido)
  Given un usuario con la sesión iniciada
  When cierra la sesión y el servidor no responde o devuelve un error
  Then sigue con la sesión iniciada en la misma página
  And ve "No se ha podido cerrar la sesión. Inténtalo de nuevo" y puede repetirlo

### RF-F01-04 · Perfil
Un usuario con sesión ve su email, su nombre y su rol, y puede cambiar su nombre y su contraseña.
El email no se puede cambiar. (HU-F01-03)

- **CA-F01-04.1** (ver el perfil)
  Given Ana tiene la sesión iniciada
  When abre su perfil
  Then ve su email, su nombre y el rol "Estudiante"
- **CA-F01-04.2** (cambiar el nombre)
  Given Ana tiene la sesión iniciada
  When cambia su nombre a "Ana María"
  Then el perfil y la aplicación muestran "Ana María"
  And un nombre vacío se rechaza, como en el registro
- **CA-F01-04.3** (cambiar la contraseña)
  Given Ana tiene la sesión iniciada en dos dispositivos
  When en uno de ellos cambia la contraseña indicando la actual correctamente y una nueva válida
  Then puede iniciar sesión con la nueva contraseña y no con la anterior
  And la sesión del otro dispositivo deja de ser válida
  And la sesión del dispositivo desde el que la cambió sigue iniciada
- **CA-F01-04.4** (contraseña actual incorrecta)
  Given Ana tiene la sesión iniciada
  When intenta cambiar la contraseña indicando mal la actual
  Then el cambio se rechaza y la contraseña no cambia
- **CA-F01-04.5** (nueva contraseña no válida)
  Given Ana tiene la sesión iniciada
  When intenta cambiar la contraseña por una de 14 caracteres
  Then el cambio se rechaza con el mismo motivo que en el registro
- **CA-F01-04.6** (guardar sin salir del perfil)
  Given Ana está en su perfil
  When guarda un cambio de nombre o de contraseña
  Then ve un mensaje que lo confirma, también anunciado a los lectores de pantalla, sin que el foco se mueva
  And puede volver a guardar, y los campos de contraseña quedan vacíos
  And si un envío posterior falla, el mensaje de confirmación anterior desaparece

### RF-F01-05 · Acceso según la sesión y el rol
Las zonas privadas solo son accesibles con sesión, y la administración solo para administradores. (HU-F01-02, HU-F01-04)

- **CA-F01-05.1** (sin sesión)
  Given un visitante sin sesión
  When intenta abrir el perfil o la administración
  Then se le pide iniciar sesión
- **CA-F01-05.2** (estudiante en la administración)
  Given un estudiante con la sesión iniciada
  When intenta abrir la administración, también escribiendo directamente su dirección
  Then se le indica que no tiene permiso
  And no ve ningún dato de la administración
- **CA-F01-05.3** (navegación según el rol)
  Given un usuario con la sesión iniciada
  Then el acceso a la administración solo aparece en la navegación si su rol es administrador
- **CA-F01-05.4** (volver a la página pedida)
  Given un visitante al que se le ha pedido iniciar sesión al abrir su perfil
  When inicia sesión o se registra
  Then ve su perfil
  And si no había pedido ninguna página, ve la de inicio
- **CA-F01-05.5** (sesión sin comprobar)
  Given un usuario abre una página privada
  When todavía no se sabe si tiene sesión
  Then ve "Comprobando la sesión…"
  And si el servidor no responde en 6 segundos, ve "No se puede conectar con el servidor" y puede reintentar, sin
  que se le pida iniciar sesión
- **CA-F01-05.6** (dirección que no existe)
  Given cualquier usuario
  When abre una dirección de la web que no existe
  Then ve "Página no encontrada" y un enlace a la página de inicio
- **CA-F01-05.7** (fallo posterior)
  Given un usuario con la sesión ya confirmada en una página privada
  When una consulta posterior de la sesión falla por conexión
  Then sigue viendo la página, con su sesión
  And si el servidor responde que no hay sesión, se le pide iniciarla

### RF-F01-06 · Bibliotecas asignadas del administrador
En la administración, un administrador ve el nombre de las bibliotecas que tiene asignadas, y solo esas.
(HU-F01-04, D-01)

- **CA-F01-06.1** (solo las asignadas)
  Given existen las bibliotecas "Central", "Norte" y "Sur", y Javier tiene asignadas "Central" y "Norte"
  When Javier abre la administración
  Then ve "Central" y "Norte", y no ve "Sur"
- **CA-F01-06.2** (biblioteca no asignada)
  Given Javier no tiene asignada la biblioteca "Sur"
  When pide los datos de "Sur" por su identificador
  Then recibe la misma respuesta que si "Sur" no existiera ("no encontrado")
- **CA-F01-06.3** (sin asignaciones)
  Given un administrador sin ninguna asignación
  When abre la administración
  Then ve el mensaje "No tienes bibliotecas asignadas"
- **CA-F01-06.4** (carga y fallo)
  Given un administrador abre la administración
  When las bibliotecas aún no han llegado
  Then ve "Cargando las bibliotecas…"
  And si no llegan en 6 segundos o la petición falla, ve "No se puede conectar con el servidor" y puede reintentar
- **CA-F01-06.5** (sesión o rol cambiados)
  Given un usuario al que la web todavía muestra como administrador
  When pide sus bibliotecas y el servidor responde que no hay sesión o que su rol no tiene permiso
  Then no ve ningún dato de la administración
  And se le pide iniciar sesión o se le indica que no tiene permiso, según corresponda

### RF-F01-07 · Cuentas de demo
La demo incluye una cuenta de demo de estudiante y otra de administrador, que no se pueden modificar.
(HU-F01-05, vision.md §3 P3)

- **CA-F01-07.1** (cuentas disponibles)
  Given la demo pública recién desplegada
  When la evaluadora abre la página de inicio de sesión
  Then ve los datos de acceso de la cuenta de demo de estudiante y de la de administrador
  And puede iniciar sesión con cada una
  And la de administrador tiene al menos una biblioteca asignada
- **CA-F01-07.2** (no modificables)
  Given la evaluadora ha iniciado sesión con una cuenta de demo
  When intenta cambiar su nombre o su contraseña
  Then el cambio se rechaza con el mensaje "Las cuentas de demo no se pueden modificar"
- **CA-F01-07.3** (en local)
  Given la aplicación en local con los datos iniciales cargados
  Then las cuentas de demo existen y se puede iniciar sesión con ellas
  And sus datos de acceso están en el README, no en la página de inicio de sesión
- **CA-F01-07.4** (avisos de las cuentas de demo)
  Given la evaluadora abre el perfil de una cuenta de demo
  Then lee "Las cuentas de demo no se pueden modificar" antes de los formularios
  And si los datos de acceso no se pueden cargar en el inicio de sesión, el formulario funciona igual y no se muestra
  ningún error

## 5. Requisitos no funcionales

Cada RNF indica cómo se verifica: **[test]** automático, **[CI]** en la integración continua o **[revisión]** manual.

| ID | Requisito | Verificación |
|---|---|---|
| **RNF-F01-01** | **Contraseñas protegidas:** nunca se guardan tal cual, sino transformadas con un algoritmo diseñado para contraseñas (lento y con sal), y nunca aparecen en respuestas de la API ni en los logs. (ADR-0003) | [test] + [revisión] |
| **RNF-F01-02** | **Sesión protegida:** el identificador de sesión no es accesible desde JavaScript, y en la demo solo viaja por HTTPS. (ADR-0003) | [test] + [revisión] |
| **RNF-F01-03** | **Peticiones desde otros sitios:** una petición que cambia datos enviada desde otro origen, aprovechando la sesión del usuario, se rechaza. (ADR-0003) | [test] |
| **RNF-F01-04** | **Autorización en el servidor:** cada petición se comprueba en el servidor, en este orden: sin sesión válida → "no autenticado"; rol sin permiso → "prohibido"; recurso ajeno o inexistente → "no encontrado". Ocultar opciones en la web nunca sustituye a esta comprobación. (ADR-0003) | [test] para cada combinación de rol y recurso |
| **RNF-F01-05** | **Logs sin secretos ni datos innecesarios:** los logs no contienen contraseñas, identificadores de sesión ni cookies. Un inicio de sesión fallido queda registrado como evento, con su identificador de petición y sin el email (minimización de datos). (RNF-F00-06) | [test] |
| **RNF-F01-06** | **Autenticación accesible:** los formularios de registro, inicio de sesión y perfil tienen etiquetas, se usan por completo con teclado, asocian cada error a su campo y lo anuncian, y permiten pegar la contraseña y usar un gestor de contraseñas (WCAG 2.2 AA, criterio 3.3.8). | [test] automático de accesibilidad + [revisión] |
| **RNF-F01-07** | **Envíos de formularios:** un envío sin respuesta termina a los 15 segundos con un mensaje y se puede reintentar sin volver a escribir los datos; enviar varias veces seguidas hace una sola petición; el envío en curso se anuncia a los lectores de pantalla. | [test] + [revisión] |

Criterios de los RNF verificables por test:

- **CA-RNF-F01-01.1** Given se registra una cuenta con la contraseña `una contraseña larga`, Then el valor guardado no es esa contraseña ni la contiene, And ninguna respuesta de la API ni ningún log la contiene.
- **CA-RNF-F01-02.1** Given un usuario se registra, inicia sesión, consulta su sesión o cambia su contraseña, Then el identificador de sesión solo llega en una cookie que JavaScript no puede leer, And el cuerpo de la respuesta no lo contiene (C-07).
- **CA-RNF-F01-03.1** Given un usuario con la sesión iniciada, When otro sitio web envía en su nombre una petición para cambiar su nombre, Then se rechaza y el nombre no cambia.
- **CA-RNF-F01-04.1** Given cada combinación de visitante, estudiante, administrador con la biblioteca asignada y administrador sin ella, When pide los datos de esa biblioteca, Then recibe, en ese orden de comprobación, "no autenticado", "prohibido", los datos o "no encontrado".
- **CA-RNF-F01-05.1** Given un registro, un inicio de sesión correcto y uno fallido, Then ningún log contiene la contraseña ni el identificador de sesión, And el inicio de sesión fallido queda registrado como evento sin el email.
- **CA-RNF-F01-06.1** Given las páginas de registro, inicio de sesión, perfil y administración, When se analizan con la herramienta automática de accesibilidad, Then no hay infracciones de WCAG 2.2 AA.
- **CA-RNF-F01-06.2** Given un usuario navega a otra página de la aplicación, Then el título del navegador es el de esa página, And el foco pasa a su encabezado principal, que no es una parada del tabulador.
- **CA-RNF-F01-07.1** Given un usuario envía el registro o el inicio de sesión, When el servidor no responde en 15 segundos, Then ve "No se puede conectar con el servidor", And puede reintentar con los datos que ya había escrito.
- **CA-RNF-F01-07.2** Given un usuario envía el registro, el inicio o el cierre de sesión, When repite la acción antes de que termine, también con la tecla Intro, Then solo se hace una petición.

## 6. Casos límite

- **Email con mayúsculas o espacios alrededor:** se normaliza (CA-F01-01.4, CA-F01-02.1).
- **Contraseña en los bordes de longitud:** 14/15 y 128/129 caracteres (CA-F01-01.2, CA-F01-01.3).
- **Contraseña con espacios, acentos o emojis:** se acepta; cada carácter cuenta como uno.
- **Dos registros simultáneos con el mismo email:** solo se crea una cuenta; el otro recibe el mensaje de
  CA-F01-01.4. Debe garantizarlo la base de datos, no una comprobación previa (CLAUDE.md, concurrencia).
- **Límite de intentos en el borde:** quinto intento correcto frente a sexto (CA-F01-02.3, CA-F01-02.4); borde
  de la ventana de 15 minutos (CA-F01-02.6, C-04); décimo registro frente a undécimo (CA-F01-01.8); borde de
  la hora sin registros (CA-F01-01.9).
- **Dirección IP desconocida:** los intentos de inicio de sesión se cuentan solo por email (C-05).
- **Intentos simultáneos de inicio de sesión:** nunca se comprueban más de 5 contraseñas por ventana (C-06).
- **Muchos usuarios detrás de la misma dirección IP** (red de una universidad): el bloqueo del inicio de sesión
  solo afecta a la combinación de email e IP que falla, no al resto (CA-F01-02.5). El límite de registros sí es
  por IP: en una red compartida con registros seguidos, el undécimo puede tener que esperar hasta una hora, aunque los
  anteriores estén repartidos en varias (C-22). Se considera aceptable: no afecta a quien ya tiene cuenta.
- **Cuentas de demo con credenciales públicas:** un visitante que falle con ellas solo se bloquea a sí mismo
  (CA-F01-02.5).
- **Sesión que caduca mientras se usa la aplicación:** la siguiente acción pide iniciar sesión, sin errores
  incomprensibles.
- **Cambio de contraseña con varias sesiones abiertas:** CA-F01-04.3.
- **Biblioteca ajena frente a biblioteca inexistente:** misma respuesta (CA-F01-06.2).
- **Administrador sin asignaciones:** CA-F01-06.3.
- **Registro que se completa después del límite de 15 segundos:** al reintentar, recibe "Ya existe una cuenta con
  ese email" y tiene a la vista el enlace para iniciar sesión, que conserva la página pedida.
- **Cambio de contraseña que se completa después del límite de 15 segundos:** el usuario ve "No se puede conectar con el
  servidor", pero su sesión anterior ya no vale: la siguiente acción le pide iniciar sesión, con la contraseña nueva.
- **Consulta de la sesión que coincide con un cambio de contraseña:** puede cerrar la sesión también en el navegador que la
  cambió (C-17).

## 7. Fuera de alcance

- Verificación del email al registrarse (riesgo aceptado: no se envían emails, vision.md §6). Revisar con F07.
- Recuperación de contraseña olvidada (necesita email). Revisar con F07.
- Cambiar el email y eliminar la cuenta.
- Autenticación en dos pasos.
- Inicio de sesión con sistemas externos (no-objetivo, vision.md §6).
- Crear administradores, bibliotecas o asignaciones desde la interfaz: son datos iniciales (D-01).
- Cualquier dato de las bibliotecas aparte de su nombre (F02).
- Historial de reservas en el perfil (F04).
- Opción "recordarme" o sesiones de duración configurable.
- Un límite global de intentos de inicio de sesión contra atacantes que cambian de dirección IP (riesgo aceptado,
  ver P-02; se revisa en M10).

## 8. Preguntas abiertas

Ninguna. Todas resueltas en §9.

## 9. Clarificaciones

### Sesión 2026-12-20 (decisiones de alcance, antes del borrador)

| ID | Pregunta | Decisión | Impacto en la spec |
|---|---|---|---|
| A | ¿Verificar el email al registrarse? | No: riesgo aceptado, porque no se envían emails | Fuera de alcance |
| B | ¿Recuperar la contraseña olvidada? | Fuera de alcance (necesita email) | Fuera de alcance |
| C | Longitud mínima de la contraseña | 15 caracteres, sin reglas de composición (NIST SP 800-63B-4, contraseña como único factor) | RF-F01-01 |
| D | ¿Limitar los intentos de inicio de sesión? | Sí | CA-F01-02.3, CA-F01-02.4, P-02 |
| E | ¿El inicio de sesión fallido revela si el email existe? | No: mensaje genérico. En el registro sí se indica que el email ya existe (sin email no hay alternativa; lo mitiga el límite de registros, ver C-01) | CA-F01-02.2, CA-F01-01.4 |
| F | Perfil | Ver email, nombre y rol; cambiar nombre y contraseña (pidiendo la actual); cambiar la contraseña cierra las demás sesiones | RF-F01-04 |
| G | Cuentas de demo | Una de estudiante y una de administrador, no modificables | RF-F01-07 |
| H | Duración de la sesión | Caduca a los 7 días sin uso; se puede cerrar | RF-F01-03 |
| I | ¿Qué ve el administrador en F01? | Solo la lista de sus bibliotecas asignadas (nombre). Bibliotecas y asignaciones mínimas como datos iniciales | RF-F01-06 |

### Sesión 2026-12-20 (clarificación)

| ID | Pregunta / ambigüedad | Decisión | Impacto en la spec |
|---|---|---|---|
| P-01 | ¿Longitud máxima de la contraseña? | 128 caracteres (el NIST pide admitir al menos 64) | RF-F01-01 |
| P-02 | Límite de intentos: ¿cuántos, en qué periodo, cuánto bloqueo, y por email, por IP o por ambos? | 5 intentos fallidos en 15 minutos por combinación de email e IP; bloqueo de 15 minutos. Por email, cualquiera bloquearía a cualquiera (y la demo, a todos); por IP, una red compartida bloquearía a muchos. Atacantes que cambian de IP: riesgo aceptado | RF-F01-02, CA-F01-02.3 a 02.5, casos límite, fuera de alcance |
| P-03 | ¿Se registra el email en los logs de un inicio de sesión fallido? | No: solo el evento y su identificador de petición (minimización de datos) | RNF-F01-05, CA-RNF-F01-05.1 |
| P-04 | ¿Dónde se muestran las cuentas de demo? | En la página de inicio de sesión, solo en la demo pública. En local existen y están documentadas en el README | CA-F01-07.1, nuevo CA-F01-07.3 |
| P-05 | ¿Longitud máxima del nombre? | 100 caracteres | RF-F01-01, nuevo CA-F01-01.7 |
| C-01 | La decisión E decía que la enumeración en el registro la mitiga el límite de intentos, pero ese límite es del inicio de sesión | Límite de 10 intentos de registro por hora y por IP | Nuevo CA-F01-01.8, decisión E corregida |
| C-02 | "7 días sin uso": ¿cada uso reinicia el plazo? | Sí: cada petición con la sesión la prolonga 7 días (precisado en C-03: con una precisión de una hora) | RF-F01-03, nuevo CA-F01-03.4 |

### Sesión 2026-12-20 (durante la planificación)

| ID | Pregunta / ambigüedad | Decisión | Impacto en la spec |
|---|---|---|---|
| C-03 | La librería de autenticación prolonga la sesión como mucho una vez por intervalo, no en cada petición. Prolongarla en cada petición supondría una escritura en la base de datos por petición. ¿Se acepta una precisión de una hora? | Sí: la sesión sigue siendo válida al menos 7 días menos 1 hora después de su último uso, y nunca más de 7 días | RF-F01-03, CA-F01-03.3 (de "7 días menos 1 minuto" a "7 días menos 1 hora") |

### Sesión 2026-12-21 (al preparar T-F01-06)

| ID | Pregunta / ambigüedad | Decisión | Impacto en la spec |
|---|---|---|---|
| C-04 | "5 fallos en 15 minutos": ¿los últimos 15 minutos contados desde cada intento (ventana deslizante) o desde el primer fallo (ventana fija)? | Ventana fija: empieza con el primer fallo de la combinación de email e IP y dura 15 minutos; el primer fallo posterior abre una ventana nueva. Efecto de borde aceptado: entre dos ventanas seguidas caben hasta 8 fallos sin bloqueo (4 al final de una y 4 al principio de la siguiente). A la larga, el ritmo máximo sin bloqueo es el mismo que con una ventana deslizante: 4 fallos cada 15 minutos. Motivo: una sola fila por combinación, que se actualiza en una sentencia atómica, sin guardar cada fallo | RF-F01-02, CA-F01-02.3, CA-F01-02.4, nuevo CA-F01-02.6, §6 |
| C-05 | ¿Qué hace el límite de intentos si la API no puede saber la dirección IP del cliente? | Los intentos se cuentan solo por email: todas las conexiones sin IP conocida comparten el contador de ese email. Riesgo aceptado **solo en ese caso**: alguien sin IP conocida puede bloquear durante 15 minutos ese email para las demás conexiones sin IP conocida (las que tienen IP no se ven afectadas). Queda un aviso en el log, sin el email. En la demo no debe ocurrir: la cabecera de la IP se comprueba antes de fusionar (Q-F01-01 del plan, T-F01-14) | RF-F01-02, §6 |
| C-06 | Si llegan varios intentos de inicio de sesión a la vez, antes de que termine ninguno, ¿cuántos se comprueban? | Como mucho 5 por ventana: un intento cuenta desde que empieza. Si ya hay 5 fallidos o en curso, el siguiente se rechaza con "Demasiados intentos. Vuelve a intentarlo más tarde", aunque su contraseña sea correcta. Un intento que termina sin comprobar la contraseña (petición no válida o enviada desde otro origen) deja de contar. Solo cuentan como fallo las credenciales incorrectas, exista o no la cuenta | RF-F01-02, §6 |

### Sesión 2026-12-22 (antes de T-F01-08)

| ID | Pregunta / ambigüedad | Decisión | Impacto en la spec |
|---|---|---|---|
| C-07 | La librería de autenticación envía el identificador de sesión en la cookie y, además, en el cuerpo de las respuestas de registro, inicio de sesión, consulta de la sesión y cambio de contraseña. Ese valor no basta para suplantar al usuario, porque la cookie va firmada. ¿Se acepta? | No: RNF-F01-02 dice que no es accesible desde JavaScript, y el cuerpo de una respuesta lo es. La API lo quita de todas las respuestas; la cookie no cambia. La web no lo necesita. El id interno del registro de la sesión sí puede aparecer: no sirve para autenticarse | CA-RNF-F01-02.1 |

### Sesión 2026-12-22 (al preparar T-F01-10)

| ID | Pregunta / ambigüedad | Decisión | Impacto en la spec |
|---|---|---|---|
| C-08 | ¿Adónde va el usuario tras iniciar sesión o registrarse? | A la página que había pedido; si no hay, a la de inicio | Nuevo CA-F01-05.4 |
| C-09 | ¿Y tras cerrar la sesión? ¿Y si el cierre falla? | Siempre a la de inicio, sin recordar la anterior, tampoco con el botón Atrás. Si el servidor no responde o devuelve un error, la sesión sigue iniciada, se indica y se puede repetir | Nuevos CA-F01-03.5 y CA-F01-03.6 |
| C-10 | ¿Qué se ve mientras se comprueba la sesión, o si el servidor no responde? | Un aviso en las páginas privadas; a los 6 segundos, un mensaje y "Reintentar". Un fallo de conexión no es "sin sesión". Si la sesión ya se había confirmado, el fallo no cambia nada: se conservan la página y la sesión conocida, hasta que el servidor responda que no la hay. Las páginas públicas siguen visibles | Nuevos CA-F01-05.5 y CA-F01-05.7 |
| C-11 | ¿Qué muestra una dirección que no existe? | Una página "Página no encontrada". Antes mostraba la de inicio | Nuevo CA-F01-05.6 |
| C-12 | ¿Cómo se entera del cambio de página quien usa un lector de pantalla? | Título propio y foco en el encabezado principal | Nuevo CA-RNF-F01-06.2 |
| C-13 | ¿Qué recibe quien escribe mal el email al iniciar sesión? | El error junto al campo | Nuevo CA-F01-02.7 |
| C-14 | ¿Cuánto se espera al enviar un formulario y qué se conserva? | 15 segundos. Se conservan todos los campos, también la contraseña, solo mientras la página está abierta | RNF-F01-07, CA-RNF-F01-07.1, §6 |
| C-15 | ¿Qué pasa si se envía varias veces? | Una sola petición; el botón conserva el foco | RNF-F01-07, CA-RNF-F01-07.2 |

### Sesión 2026-12-23 (al preparar T-F01-11)

| ID | Pregunta / ambigüedad | Decisión | Impacto en la spec |
|---|---|---|---|
| C-16 | ¿Qué pasa tras guardar en el perfil, si el usuario se queda en la página? | Mensaje visible y anunciado, foco quieto, contraseñas vacías y se puede volver a guardar. Cada formulario es independiente | Nuevo CA-F01-04.6 |
| C-17 | ¿Qué se ve tras cambiar la contraseña en este dispositivo y en los demás? | Aquí: "Contraseña cambiada. Se ha cerrado la sesión en tus otros dispositivos". En los demás, la siguiente acción pide iniciar sesión, sin explicar el motivo. Otra pestaña del mismo navegador conserva la sesión, salvo que la consulte durante el cambio: riesgo aceptado, limitación conocida de CA-F01-04.3 | §6 |
| C-18 | ¿Qué ve una cuenta de demo en su perfil? | Un aviso antes de los formularios, que siguen utilizables | Nuevo CA-F01-07.4 |
| C-19 | ¿Y la administración mientras carga, si falla o si la sesión o el rol han cambiado? | Aviso de carga; a los 6 segundos o si falla, mensaje y "Reintentar"; si el servidor rechaza la petición, se vuelve a comprobar la sesión una sola vez | Nuevos CA-F01-06.4 y CA-F01-06.5 |
| C-20 | ¿Y si las cuentas de demo no se pueden cargar en el inicio de sesión? | No se muestra nada | CA-F01-07.4 |
| C-21 | Si se pide iniciar sesión al guardar en el perfil, ¿se conserva lo escrito? | No. Las contraseñas no se guardan en ningún sitio | Ninguno |

### Sesión 2026-12-24 (al validar la feature, T-F01-16)

| ID | Pregunta / ambigüedad | Decisión | Impacto en la spec |
|---|---|---|---|
| C-22 | El límite es de "10 intentos por hora", pero ¿desde cuándo se cuenta la hora? La librería la empieza de nuevo con cada intento admitido: diez registros, uno cada 50 minutos, bloquean el undécimo aunque en la última hora solo haya habido uno. (Detectado al validar, T-F01-16) | Se acepta y se documenta: el contador vuelve a cero tras una hora sin intentos admitidos. El bloqueo nunca dura más de una hora. Un contador propio, como el del inicio de sesión, se valora en M10 | RF-F01-01, nuevo CA-F01-01.9, §6 |