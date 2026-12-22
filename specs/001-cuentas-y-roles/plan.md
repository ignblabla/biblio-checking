# F01 · Cuentas y roles — Plan técnico

> Estado: **v0.15** · Fecha: 2026-12-22 (v0.2: datos iniciales dentro de `pnpm dev`, detectado al descomponer en tareas; v0.3: reglas de las variables nuevas, al preparar T-F01-01; v0.4: D-F01-15, esquemas compartidos, al preparar T-F01-02; v0.5: límites de contraseña de la librería y códigos de error no previstos, al cerrar T-F01-02; v0.6: CLI de Better Auth y retoques del esquema generado, al preparar T-F01-03; v0.7: carrera del registro, logger de la librería y Q-F01-02 a 04, al preparar T-F01-04; v0.8: inicio de sesión, `Secure` y comprobación de origen, al preparar T-F01-05; v0.9: límite de inicio de sesión con anotación atómica, ventana fija e IP desconocida, al preparar T-F01-06; v0.10: lista cerrada de rutas de Better Auth, campos del perfil y límite de `/change-password`, al preparar T-F01-07; v0.11: token de sesión fuera del cuerpo de las respuestas y lista cerrada de campos del registro y del inicio de sesión, antes de T-F01-08; v0.12: autorización de la administración, cookie renovada y orden de las bibliotecas, al preparar T-F01-08; v0.13: datos iniciales en una transacción, cuentas de demo y sus claves, al preparar T-F01-09; v0.14: rutas, estados de la sesión, envío de formularios, título y foco, e IP en el proxy de Vite, al preparar T-F01-10; v0.15: componentes de los formularios y de la sesión, páginas recuperadas con Atrás, anuncio del cierre y tamaño de los enlaces, al cerrar T-F01-10) · Deriva de: `spec.md` v0.6
> Marco: ADR-0001 (arquitectura), ADR-0002 (persistencia), ADR-0003 (autenticación y autorización), plan de F00 (formato de error, configuración, despliegue)
> Este documento dice **cómo** se cumple la spec. Si algo aquí contradice la spec, manda la spec.

## 1. Visión general

```
Navegador                          API (Fastify, mismo origen)                         PostgreSQL
┌────────────────────────┐        ┌──────────────────────────────────────────┐       ┌───────────────────────────┐
│ React Router           │        │ /api/auth/ (6 rutas) → Better Auth       │       │ Tablas de Better Auth:    │
│  /registro             │ cookie │    · hooks: límite propio de inicio de   │       │  user, session, account,  │
│  /iniciar-sesion       │ ─────► │      sesión, cuentas de demo, errores    │ ────► │  verification, rate_limit │
│  /perfil               │        │      traducidos al formato uniforme      │       │ Tablas propias:           │
│  /administracion       │        │ /api/administracion/*  → autorización    │       │  biblioteca, asignacion,  │
│ cliente de Better Auth │        │    sesión → rol → recurso (D-F01-09)     │       │  intento_inicio_sesion    │
└────────────────────────┘        │ /api/cuentas-demo (solo en la demo)      │       └───────────────────────────┘
                                  └──────────────────────────────────────────┘
```

- **Better Auth** resuelve registro, inicio y cierre de sesión, hash de contraseñas, sesiones, cambio de nombre y de contraseña (ADR-0003).
- **Nosotros** añadimos lo que la librería no hace como pide la spec: límite de inicio de sesión por email e IP, cuentas de demo no modificables, errores en nuestro formato y en español, y la autorización por biblioteca.

## 2. Estructura del repositorio (cambios)

```
apps/api/src/
├── auth/
│   ├── auth.ts                    # configuración de Better Auth (D-F01-01 a D-F01-08)
│   ├── montar-auth.ts             # las seis rutas de /api/auth/ en Fastify y traducción de errores (D-F01-10)
│   ├── limite-inicio-sesion.ts    # limitador propio por email + IP (D-F01-05)
│   ├── ip-cliente.ts              # obtenerIpCliente: una sola fuente de la IP (D-F01-07)
│   └── autorizacion.ts            # requerirSesion, requerirRol (D-F01-09)
├── modulos/
│   ├── administracion/            # GET /api/administracion/bibliotecas[/:id]
│   └── cuentas-demo/              # GET /api/cuentas-demo (solo con MODO_DEMO)
└── bd/
    ├── esquema.ts                 # + biblioteca, asignacion, intento_inicio_sesion
    ├── esquema-auth.ts            # tablas de Better Auth, generadas con su CLI (D-F01-01)
    └── datos-iniciales.ts         # script idempotente (D-F01-11)
apps/web/src/
├── rutas.tsx                      # React Router (D-F01-12)
├── servicios/sesion.ts            # cliente de Better Auth, límites de tiempo y useSesion (D-F01-12)
├── servicios/navegacion.ts        # decidirAcceso y obtenerDestino: funciones puras (D-F01-12)
├── servicios/validacion.ts        # primer mensaje de cada campo según un esquema compartido (D-F01-13)
├── servicios/envio-unico.ts       # crearEnvioUnico: una sola petición por envío (D-F01-13)
├── servicios/administracion.ts
├── componentes/                   # NavegacionPrincipal, BotonCierreSesion, RutaProtegida, AvisoSesion, Formulario, CampoFormulario, EncabezadoPagina
└── paginas/                       # PaginaRegistro, PaginaInicioSesion, PaginaPerfil, PaginaAdministracion, PaginaNoEncontrada
packages/compartido/src/
├── cuentas.ts                     # DatosRegistro, DatosInicioSesion, CambioNombre, CambioClave, Rol (D-F01-13, D-F01-15)
├── administracion.ts              # Biblioteca, ListaBibliotecas
└── errores.ts                     # RespuestaError, movida desde apps/api (D-F01-10)
```

## 3. Decisiones técnicas de detalle

| ID | Decisión | Motivo |
|---|---|---|
| D-F01-01 | **Better Auth**, última versión estable, fijada **exacta** al instalarla (T-F01-01), con el adaptador de Drizzle para PostgreSQL. Sus tablas (`user`, `session`, `account`, `verification`, `rate_limit`) se generan con su CLI como esquema de Drizzle y se aplican con **nuestras** migraciones (`bd:generar`, `bd:migrar`). Sus nombres de tablas, columnas y rutas (`/api/auth/sign-in/email`…) se quedan en inglés: **excepción documentada**, como `check_in`, porque son el modelo interno de la librería. Lo propio va en español. La CLI es el paquete `auth`, *devDependency* de `apps/api` con la misma versión exacta que `better-auth` (`@better-auth/cli` ya no se publica). Script `bd:generar-auth`: `auth generate --config src/auth/auth-para-cli.ts --output src/bd/esquema-auth.ts --yes`. `auth-para-cli.ts` crea la instancia con `crearAuth` y valores de relleno, sin conectar con la BD; la aplicación no lo importa. Después de generar, dos retoques a mano, anotados en la cabecera de `esquema-auth.ts`: `withTimezone: true` en todas las fechas (CLAUDE.md: instantes en `timestamptz`) y el `CHECK` del rol (§4). Un test de integración consulta `information_schema` y `pg_constraint` y falla si se pierde alguno de los dos. Por último, `bd:generar` crea la migración. | ADR-0003. Renombrar todo añade configuración y riesgo en cada actualización (decisión 3 del paso 1 del plan). Un solo sistema de migraciones (ADR-0002). |
| D-F01-02 | Campos añadidos a `user` con `additionalFields`, ambos con **`input: false`** (el usuario no puede enviarlos): `rol` (`estudiante` \| `administrador`, por defecto `estudiante`) y `es_demo` (booleano, por defecto `false`). El nombre de la spec es el campo `name` de la librería. | `input: false` es lo que impide elegir el rol al registrarse (CA-F01-01.6). |
| D-F01-03 | `emailAndPassword`: activado, límites de longitud de la contraseña según se explica al final de esta fila, inicio de sesión automático tras el registro, **sin** verificación de email. El **nombre** se valida aparte (no vacío tras recortar espacios, máximo 100) con el esquema compartido `DatosRegistro`, en un *hook* `before` de `/sign-up/email` y `/update-user`. El **email** se recorta y se compara en minúsculas (ver Q-F01-02). La longitud de la contraseña la decide el esquema compartido (puntos de código, D-F01-15). Como Better Auth cuenta unidades UTF-16, sus límites se fijan para que **nunca rechacen** una contraseña válida según el esquema: `minPasswordLength: 15` (15 puntos de código ocupan al menos 15 unidades) y `maxPasswordLength: 256` (128 puntos de código ocupan como mucho 256). Test en el borde: 128 emojis aceptados, 129 rechazados por el esquema. En `/sign-in/email`, un *hook* `before` sustituye el email por su valor recortado (spec §6; Better Auth ya lo pasa a minúsculas). Un email mal formado o una contraseña de más de 256 unidades se responden con la regla general de D-F01-10 (`400 PETICION_NO_VALIDA`). **Registro:** `/sign-up/email` solo admite `email`, `name`, `password` y `rol`. `rol` se acepta y se ignora (CA-F01-01.6, D-F01-02); cualquier otro campo (`image`, `callbackURL`, `rememberMe`, `esDemo`…) → `400 PETICION_NO_VALIDA`, sin crear la cuenta. Sin esta lista, Better Auth guardaría `image`, texto libre sin límite de longitud. **Inicio de sesión:** `/sign-in/email` solo admite `email` y `password`; cualquier otro campo → `400 PETICION_NO_VALIDA`. Se comprueba **antes** de anotar el intento (D-F01-05): no se comprueba ninguna contraseña y no cuenta como fallo. Sin esta lista, `rememberMe: false` crearía sesiones de 1 día que no se prolongan, en contra de RF-F01-03. El cliente de React solo envía los campos que se le pasan. **Perfil:** en `/update-user` y `/change-password`, el *hook* `before` comprueba primero la sesión (sin ella → `401 NO_AUTENTICADO`, también con datos no válidos: RNF-F01-04), porque los *hooks* se ejecutan antes que la comprobación de sesión de la librería. `/update-user` solo admite el campo `name`: cualquier otro (`image`, `email`, `rol`…) → `400 PETICION_NO_VALIDA`, sin cambiar nada. Se rechaza en lugar de ignorarse porque Better Auth fusiona el cuerpo que devuelve el *hook* con el original: omitir un campo no lo elimina. El nombre se valida con `CambioNombre` y las contraseñas con `CambioClave`. | RF-F01-01, CA-F01-01.2 a 01.5, CA-F01-01.7, CA-F01-04.2. La librería no valida la longitud del nombre. |
| D-F01-04 | Sesión: `expiresIn` 7 días, `updateAge` **1 hora**, caché de sesión en cookie **desactivada**. Cookie `httpOnly`, `SameSite=Lax` y `Secure` cuando `NODE_ENV=production` (`advanced.useSecureCookies`), con independencia de `URL_PUBLICA`: por defecto Better Auth lo decide según el esquema de `baseURL`. Cambio de contraseña con `revokeOtherSessions: true`, fijado por el *hook* `before` de `/change-password` aunque el cliente envíe otro valor o ninguno. | RF-F01-03 y C-03 de la spec. Sin caché, una sesión revocada deja de valer **al momento** en todos los dispositivos (CA-F01-04.3). RNF-F01-02. |
| D-F01-05 | **Límite de inicio de sesión propio**, en PostgreSQL. Tabla `intento_inicio_sesion` con `clave` (huella HMAC-SHA-256, con `BETTER_AUTH_SECRET`, del email normalizado —recortado y en minúsculas— y de la IP de `obtenerIpCliente`; sin IP, la IP va vacía (C-05) y se escribe un aviso en el log, sin el email; nunca el email tal cual), `fallos` (intentos que cuentan en la ventana: fallidos o en curso, C-06), `primer_fallo` (inicio de la ventana) y `bloqueado_hasta`. Ventana fija (C-04): `[primer_fallo, primer_fallo + 15 min)`. Solo `INVALID_EMAIL_OR_PASSWORD` cuenta como fallo. **Hook `before`** de `/sign-in/email`, antes de comprobar la contraseña: anota el intento con un único `INSERT … ON CONFLICT (clave) DO UPDATE … RETURNING`, que en la misma sentencia: si `bloqueado_hasta` > ahora, no cambia nada; si la ventana ha terminado (ahora >= `primer_fallo` + 15 min), la reinicia (`fallos` = 1, `primer_fallo` = ahora, `bloqueado_hasta` = null); si no, `fallos` + 1. Si la fila devuelta está bloqueada → `429 DEMASIADOS_INTENTOS`. Si `fallos` > 5 → descuenta su anotación y `429`. En ningún caso se comprueba la contraseña. **Hook `after`:** fallo → la anotación se queda y, si `fallos` >= 5 y no hay bloqueo, un `UPDATE` fija `bloqueado_hasta` = ahora + 15 min; inicio correcto → borra la fila; cualquier otro resultado (otro origen, email mal formado, contraseña de más de 256 unidades) → descuenta la anotación (`fallos` − 1, o borra la fila si no queda ninguna). Si la petición termina con un error no previsto, el `after` no se ejecuta y la anotación cuenta como fallo, a favor de la seguridad. El reloj se inyecta (`ahora()`) para probarlo sin esperar. | CA-F01-02.3 a 02.6, P-02. La librería solo limita por IP y ruta. Con HMAC, la tabla no permite saber qué emails han fallado (P-03, minimización). Anotar antes de comprobar la contraseña hace que la BD garantice que nunca se comprueban más de 5 por ventana, también con intentos simultáneos (CLAUDE.md, concurrencia; C-06). |
| D-F01-06 | **Límite de registro** con el limitador de Better Auth, **activado en todos los entornos**: regla para `/sign-up/email` de 10 peticiones por hora, guardado en la **base de datos** (en memoria se perdería cada vez que Render duerme el servidor). Su regla para `/sign-in/email` se **desactiva**, porque la sustituye D-F01-05 y, si existiera, cortaría antes los intentos de CA-F01-02.4 (ver Q-F01-03). La regla por defecto de Better Auth para `/change-password` (3 peticiones por 10 s y por IP) se **mantiene**: frena a quien tiene una sesión robada y prueba contraseñas actuales. `/verify-password`, que permitiría probarlas con el límite general de 100 por 10 s, no se expone (D-F01-10). | CA-F01-01.8, C-01. |
| D-F01-07 | **IP del cliente** desde una sola función, `obtenerIpCliente`, que usan Better Auth (`advanced.ipAddress.ipAddressHeaders`) y D-F01-05. La cabecera se configura con `CABECERA_IP_CLIENTE`. En local y en los tests, `x-forwarded-for` (los tests la envían para simular varias IP). En la demo, la que fije el proxy de Render **y no pueda falsificar el cliente** (Q-F01-01). En local, el proxy de Vite envía la IP con `xfwd: true` (amplía D-F00-07) y conserva `changeOrigin: true`, que Vite solo añade cuando el proxy se escribe como texto. | Si cada parte calculara la IP a su manera, el límite por email + IP y el de registros podrían discrepar. Render añade su IP a `X-Forwarded-For` sin borrar lo que envía el cliente, así que el primer valor de esa cabecera no es fiable. |
| D-F01-08 | Orígenes de confianza (`trustedOrigins`) y `baseURL` a partir de `URL_PUBLICA`: en local, `http://localhost:5173` (la web de Vite); en la demo, `https://sitiolibre.onrender.com`. Las peticiones que cambian datos desde otro origen se rechazan. `advanced.disableOriginCheck: false` explícito: Better Auth desactiva por defecto la comprobación de origen y la CSRF con `NODE_ENV=test` o `TEST=true`. Así se comporta igual en los tests y en la demo. | RNF-F01-03 (CSRF), junto con `SameSite=Lax`. |
| D-F01-09 | **Autorización en Fastify** con dos `preHandler` reutilizables y una consulta por recurso: `requerirSesion` (obtiene la sesión con `auth.api.getSession`; si no hay → `401 NO_AUTENTICADO`), `requerirRol('administrador')` (→ `403 PROHIBIDO`) y, en cada ruta con `:id`, una consulta que **une** `biblioteca` con `asignacion` del usuario: si no hay fila → `404 NO_ENCONTRADO`, exista la biblioteca o no. Los dos `preHandler` se registran **una vez para todo el módulo** `administracion`, no ruta por ruta: una ruta nueva nace protegida. `requerirSesion` llama a `getSession` con `returnHeaders: true` y copia sus `Set-Cookie` en la respuesta, sea cual sea el resultado: si no, la sesión se prolongaría en la BD pero no en el navegador (RF-F01-03, CA-F01-03.4). El rol se lee de la BD en cada petición: un cambio de rol se aplica en la siguiente. Si la sesión se borra mientras se prolonga → `401 NO_AUTENTICADO`. Cualquier otro fallo de `getSession` → `500 ERROR_INTERNO` con un error propio, sin la causa original, que contiene el token (RNF-F01-05). Un `:id` que no es un UUID → el mismo `404 NO_ENCONTRADO`, sin consultar la BD; se comprueba después de la sesión y el rol. Excepción: un `:id` de más de 100 caracteres lo rechaza Fastify antes de la ruta (`414 PETICION_NO_VALIDA`), igual para todos los usuarios. | RNF-F01-04, ADR-0003. Una sola consulta evita distinguir "ajena" de "inexistente" (CA-F01-06.2). |
| D-F01-10 | **Lista cerrada de rutas:** `montar-auth.ts` registra solo las seis rutas de §5, cada una con su método y sin comodín (tampoco `HEAD`). Cualquier otra ruta o método bajo `/api/auth/` responde el `404 NO_ENCONTRADO` uniforme, sin llegar a Better Auth. Usar una ruta más exige añadirla antes a §5. **Token de sesión fuera del cuerpo (C-07):** Better Auth lo devuelve en `token` (`/sign-up/email`, `/sign-in/email`, `/change-password`) y en `session.token` (`/get-session`). `montar-auth.ts` quita los dos de toda respuesta correcta de las seis rutas; las cookies no cambian. Si una respuesta correcta no fuera JSON → `500 ERROR_INTERNO`. El cliente de React no lee el token: usa la cookie y vuelve a pedir `/get-session`. Sus tipos lo siguen declarando: la web no debe usarlo. **Errores de Better Auth en nuestro formato.** `montar-auth.ts` revisa cada respuesta de `/api/auth/*` con código ≥ 400 y la convierte al formato uniforme de F00, con mensaje en español (tabla de §5). Un código de la librería que no esté en la tabla → `PETICION_NO_VALIDA` si el código HTTP es 4xx (conservándolo) o `ERROR_INTERNO` (`500`) si es 5xx, con el mensaje genérico de F00; su código original, solo en el log (D-F01-15: el enum de códigos es cerrado). **Registro simultáneo con el mismo email:** Better Auth comprueba antes y después inserta, así que el que pierde la carrera choca con la restricción única y la librería responde `422 FAILED_TO_CREATE_USER`. En `/sign-up/email`, un *hook* `after` lo resuelve: si ya existe una cuenta con ese email (normalizado) → `409 EMAIL_YA_REGISTRADO`; si no → `500 ERROR_INTERNO`. La unicidad la garantiza la BD; la consulta posterior solo elige el mensaje. **Logs de la librería:** el *logger* de Better Auth (nivel `warn`) se redirige al log de Fastify: el mensaje y, de cada error, solo su nombre y su código, nunca el detalle (el de PostgreSQL puede contener el email). `RespuestaError` pasa a `packages/compartido` y admite una lista opcional de `campos` para `DATOS_NO_VALIDOS`. | RNF-F00-07 dice "toda respuesta de error de la API": las de la librería también. Pendiente anotado en F00 (formato de error con campos). Better Auth 1.7.31 expone 30 rutas con nuestra configuración y solo usamos seis: con una lista cerrada, una actualización de la librería no publica rutas nuevas sin decidirlo. |
| D-F01-11 | **Datos iniciales** con `pnpm --filter api bd:datos-iniciales`, idempotente: crea, si no existen, las bibliotecas "Central", "Norte" y "Sur", la cuenta de demo de estudiante, la de administrador (con "Central" y "Norte" asignadas) y sus asignaciones. Las cuentas se crean con la API de servidor de Better Auth (para que la contraseña se transforme igual que en un registro) y después se fijan `rol` y `es_demo`. Cuentas: `estudiante@sitiolibre.example` ("Estudiante de demo") y `administrador@sitiolibre.example` ("Administrador de demo"), con el dominio reservado `.example`, definidas en un solo sitio que usan el script y `GET /api/cuentas-demo`. Contraseñas en `CLAVE_DEMO_ESTUDIANTE` y `CLAVE_DEMO_ADMINISTRADOR`. **Todo en una transacción:** si algo falla o el proceso se corta, no queda nada a medias; las sesiones que crea el registro se borran antes de confirmar. **Email ocupado:** si existe una cuenta con el email de demo y sin `es_demo`, o con otro rol, el script termina con código 1 sin cambiar nada; `rol` y `es_demo` solo se escriben en la cuenta que acaba de crear. **Clave cambiada en el entorno:** en una cuenta con `es_demo`, si la clave no coincide con el *hash* guardado, guarda el nuevo y borra sus sesiones; si coincide, no escribe nada. Solo añade lo que falta: no borra bibliotecas ni asignaciones ajenas al script. Nunca escribe claves en su salida; de un error no previsto, solo el nombre y el código. Se ejecuta en local **dentro de `pnpm dev`**, tras `bd:migrar` (amplía D-F00-23), y en el build de Render, tras `bd:migrar`. | D-01, RF-F01-06, RF-F01-07, CA-F01-07.3. Ejecutarlo dos veces no duplica nada. Dar el rol a una cuenta ya existente convertiría en administrador a quien se hubiera registrado antes con ese email. La demo muestra la clave del entorno, así que la BD debe seguirla. Dentro de `pnpm dev`, para no añadir un cuarto comando al arranque (RNF-F00-01). |
| D-F01-12 | **Web:** React Router con las rutas `/`, `/registro`, `/iniciar-sesion`, `/perfil` y `/administracion`. `RutaProtegida` lleva a `/iniciar-sesion` si no hay sesión, y la administración muestra "No tienes permiso" si el rol no es administrador (además de que la API lo rechace). Registro, inicio y cierre de sesión, cambio de nombre y de contraseña, con el **cliente de Better Auth para React**; administración y cuentas de demo, con `fetch` validado con Zod, como en F00. React Router y `better-auth` son dependencias de `apps/web` con versión exacta; la segunda, la misma que en `apps/api`. **Destino (C-08, C-09):** la ruta pedida se guarda en el estado interno del router, nunca en la URL, y se conserva entre `/iniciar-sesion` y `/registro`. Quien ya tiene sesión y abre una de las dos sale hacia su destino. Al cerrar la sesión se va a `/` sin destino. **Estados (C-10):** comprobando, sin sesión, con sesión y error. Mientras se comprueba, o si hay error, la navegación muestra solo "Inicio"; los formularios se ven siempre. **Límites:** 6 s para `/get-session` y 15 s para las demás peticiones (C-14), en la función `fetch` del cliente, porque este ignora su opción `timeout` al consultar la sesión. **Permiso:** `RutaProtegida` admite un rol y muestra "No tienes permiso" si no coincide. **Dirección inexistente (C-11):** `PaginaNoEncontrada`, con `h1`, una frase y un enlace a `/`; el servidor sigue respondiendo `index.html` con `200` (D-F00-07). El cliente convierte por defecto en fechas los textos con esa forma: se desactiva, porque un nombre es siempre texto. **Fallo posterior (CA-F01-05.7):** el cliente de Better Auth conserva `data` cuando la consulta falla (red, límite de 6 s o 5xx) y solo rellena `error`; la pone a `null` si la API responde `200` con `null`, que es "sin sesión". `useSesion` mira primero `data`: si hay, "con sesión", aunque haya `error`; el estado "error" solo existe sin sesión conocida. El límite de 6 s cancela con una señal propia, no con la del cliente, que trataría la consulta como sustituida y no terminaría. **Cierre fallido (CA-F01-03.6):** el cliente solo vuelve a consultar la sesión si el cierre es correcto, así que un fallo no la toca; se muestra el mensaje en la navegación y se libera el bloqueo. Si el servidor cerró la sesión pero la respuesta no llegó, la siguiente consulta dirá que no hay sesión (CA-F01-05.7). **Carrera al cerrar (CA-F01-03.5):** antes de enviar la petición se activa la marca "cierre en curso". Mientras está activa, `RutaProtegida`, si detecta que no hay sesión, va a `/` y no guarda destino; la navegación, al recibir la respuesta correcta, también va a `/`. Gane quien gane, el resultado es el mismo. La marca se retira al llegar a `/` o si el cierre falla. Tras un cierre correcto se descarta la sesión conocida, para que un fallo de la consulta siguiente no la conserve. **Historial:** sustituyen la entrada (`replace`) las redirecciones hacia y desde `/iniciar-sesion` y `/registro`, los enlaces entre esas dos páginas y la salida a `/` al cerrar. Además, cada destino lleva el número de cierres de la pestaña en ese momento, guardado en `sessionStorage` (solo un número): si ha habido un cierre después, el destino se ignora. Tras un cierre, volver con Atrás o Adelante a una página privada pide iniciar sesión sin guardar destino. También cuenta como volver atrás que el navegador cargue el documento con Atrás o Adelante (`back_forward`) o lo recupere congelado de su memoria (`pageshow` con `persisted`); escribir la dirección o recargarla, no. Al recuperar una página congelada se repite siempre la consulta de la sesión y, si hubo otro cierre en esa pestaña, antes se descarta la sesión conocida, para no dejar datos privados a la vista. Mientras se comprueba la sesión, o si hay error, `RutaProtegida` ya muestra el título y el `h1` de la página; al pulsar "Reintentar", cuando se recupera la conexión, el foco pasa al `h1`. Límite conocido: otra pestaña abierta en una página privada trata el cierre como una sesión caducada y sí guarda su destino. | Decisión 4 del paso 1 del plan. RF-F01-05, CA-F01-03.5, CA-F01-03.6. En la URL, un enlace ajeno podría fijar el destino (redirección abierta). |
| D-F01-13 | **Formularios accesibles:** cada campo con `<label>`, `autocomplete` adecuado (`email`, `name`, `current-password`, `new-password`), errores asociados con `aria-describedby` y `aria-invalid`, resumen de errores anunciado y foco en el primer campo con error al enviar. Nada impide pegar. **Al navegar (C-12):** cada página fija su título ("Registro · SitioLibre"; la de inicio, "SitioLibre") y el foco pasa a su `h1`, con `tabindex="-1"` para que no sea una parada del tabulador, salvo en la primera carga. Solo ocurre al cambiar de ruta; el foco en el primer campo con error, solo al rechazarse un envío. **Envío (C-14, C-15):** el bloqueo es una variable que se activa en la misma llamada, no un estado de React; vale para el botón, la tecla Intro y el cierre de sesión. Se libera si el envío falla; si es correcto, se mantiene hasta salir de la página. El botón no se deshabilita. En los formularios, el botón y una región activa dicen "Enviando…"; en el cierre de sesión, el botón conserva "Cerrar sesión" y la región anuncia "Cerrando la sesión…". Los campos conservan su valor tras un fallo, también la contraseña, que nunca se guarda fuera del campo. "Ya existe una cuenta con ese email" se asocia al campo email. **Tamaño de los enlaces:** los de la navegación miden al menos 24 px de alto (WCAG 2.2 AA, 2.5.8). Es el único estilo visual de F01; el resto son los del navegador. | RNF-F01-06, RNF-F01-07 (WCAG 2.2: 2.4.2, 3.3.1, 3.3.8, 4.1.3). Un estado de React no cambia hasta el siguiente renderizado: dos envíos seguidos lo verían libre. Un botón deshabilitado pierde el foco en varios navegadores. |
| D-F01-14 | **Cuentas de demo no modificables:** *hook* `before` de `/update-user` y `/change-password`: si el usuario de la sesión tiene `es_demo` → `403 CUENTA_DEMO`, después de comprobar la sesión y antes que los campos y los datos. `GET /api/cuentas-demo` devuelve los datos de acceso solo si `MODO_DEMO=true`; si no, la ruta no se registra y responde el `404` uniforme. | CA-F01-07.1 a 07.3, P-04. |
| D-F01-15 | **Esquemas compartidos** (precisado al preparar T-F01-02). `RespuestaError.codigo` es un enum cerrado con los códigos de F00 (`NO_ENCONTRADO`, `PETICION_NO_VALIDA`, `ERROR_INTERNO`) y los de §5. `campos` (lista no vacía de `{ campo, mensaje }`) es **obligatoria** con `DATOS_NO_VALIDOS` y no se admite con otro código. Las longitudes de clave y nombre se cuentan en **puntos de código** Unicode (`Array.from(texto).length`): un emoji simple cuenta como uno. `DatosRegistro` recorta los espacios del email y del nombre, pero no pasa el email a minúsculas (lo decide Q-F01-02 en T-F01-04). Campos en español: `email`, `nombre`, `clave`; `CambioClave` con `claveActual` y `claveNueva`. Esquemas de entrada no estrictos (ignoran campos de más, p. ej. `rol`: CA-F01-01.6); los de respuesta, estrictos. Excepción: `/sign-up/email` (salvo `rol`), `/sign-in/email` y `/update-user` rechazan los campos de más en el *hook*, antes del esquema (D-F01-03). `DatosInicioSesion` (email con la regla del registro y `clave` no vacía, sin límites de longitud) lo usa solo la web (C-13); la API sigue validando según D-F01-03. | El contrato completo permite que la web valide cualquier error. Zod cuenta unidades UTF-16 (un emoji = 2), lo que contradiría "cada carácter Unicode cuenta como uno" (spec RF-F01-01; NIST SP 800-63B-4 cuenta puntos de código). |

### Preguntas abiertas para las tareas

| ID | Pregunta | Cuándo se resuelve |
|---|---|---|
| Q-F01-01 | ¿Qué cabecera fija el proxy de Render con la IP real, sin que el cliente pueda falsificarla? Render no lo documenta y se apoya en Cloudflare. | En la tarea de despliegue, con una petición de prueba que envíe una IP falsa |
| Q-F01-02 | ¿Better Auth guarda y compara el email en minúsculas y sin espacios? | **Resuelta en T-F01-04:** Better Auth pasa el email a minúsculas pero no recorta los espacios (su esquema lo rechaza). El *hook* de D-F01-03 sustituye email y nombre por los valores recortados de `DatosRegistro` |
| Q-F01-03 | ¿Trae Better Auth una regla de límite propia para `/sign-in/email`? | **Resuelta en T-F01-04:** sí. Una regla por defecto de 3 peticiones por 10 s se aplica a `/sign-in*`, `/sign-up*`, `/change-password*` y `/change-email*`, y otra de 100 por 10 s a cada ruta. `customRules` fija `/sign-up/email` en 10 por hora y desactiva `/sign-in/email` (`false`). La de `/change-password` se mantiene (resuelta en T-F01-07, D-F01-06) |
| Q-F01-04 | Lista exacta de códigos de error de Better Auth que se usan en F01 | **Registro, en T-F01-04:** `USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL` → `409 EMAIL_YA_REGISTRADO`; `FAILED_TO_CREATE_USER` en `/sign-up/email` → según D-F01-10; respuesta `429` del limitador (sin código) → `429 DEMASIADOS_INTENTOS`; `DATOS_NO_VALIDOS` del *hook* propio → sin cambios. Cualquier otro: regla general de D-F01-10. **Inicio de sesión, en T-F01-05:** `INVALID_EMAIL_OR_PASSWORD` → `401 CREDENCIALES_INCORRECTAS` (cuenta inexistente y contraseña incorrecta, mismo código y mensaje); `INVALID_EMAIL`, `PASSWORD_TOO_LONG`, `INVALID_ORIGIN` y `MISSING_OR_NULL_ORIGIN` → regla general (4xx → `PETICION_NO_VALIDA`). **Límite de inicio de sesión, en T-F01-06:** `DEMASIADOS_INTENTOS` del *hook* propio → `429 DEMASIADOS_INTENTOS`. **Perfil, en T-F01-07:** `INVALID_PASSWORD` → `400 CLAVE_ACTUAL_INCORRECTA`; `UNAUTHORIZED` → `401 NO_AUTENTICADO`; `FIELD_NOT_ALLOWED` (campo no admitido en `/sign-up/email`, `/sign-in/email` o `/update-user`) → regla general. **Cuentas de demo, en T-F01-09:** `CUENTA_DEMO` del *hook* propio → `403 CUENTA_DEMO` |

## 4. Modelo de datos

Tablas propias (las de Better Auth, según D-F01-01 y D-F01-02):

| Tabla | Columnas | Restricciones |
|---|---|---|
| `biblioteca` | `id` (uuid), `nombre` (texto) | `nombre` único y no vacío (`btrim(nombre) <> ''`: tampoco vale un nombre con solo espacios) |
| `asignacion` | `administrador_id` → `user.id`, `biblioteca_id` → `biblioteca.id` | Clave primaria compuesta (no hay asignaciones repetidas); borrado en cascada |
| `intento_inicio_sesion` | `clave` (texto, PK), `fallos` (entero), `primer_fallo`, `bloqueado_hasta` (`timestamptz`) | `fallos` ≥ 1. `fallos` cuenta los intentos fallidos o en curso de la ventana (D-F01-05). La columna `clave` guarda la huella HMAC de email e IP, **no una contraseña**; renombrarla queda como deuda (M11) |

- **Email único** en `user`: lo garantiza la restricción única de la base de datos, que es la que resuelve dos registros simultáneos con el mismo email (spec §6). El segundo recibe el error de "email ya registrado", no un error interno.
- `user.rol`: comprobación (`CHECK`) de que solo vale `estudiante` o `administrador`.
- Que el usuario de una asignación sea administrador no lo comprueba la base de datos (exigiría una consulta entre tablas): lo garantiza `bd:datos-iniciales`, la única vía para crear asignaciones (D-01).
- `biblioteca` solo tiene nombre: F02 le añadirá dirección, zona horaria y el resto.

## 5. Contrato de la API

### Rutas de Better Auth expuestas (lista cerrada, D-F01-10)

| Ruta | Uso | Criterios |
|---|---|---|
| `POST /api/auth/sign-up/email` | Registro (email, nombre, contraseña) | RF-F01-01 |
| `POST /api/auth/sign-in/email` | Inicio de sesión | RF-F01-02 |
| `POST /api/auth/sign-out` | Cierre de sesión | CA-F01-03.1 |
| `GET /api/auth/get-session` | Sesión actual: email, nombre, rol | RF-F01-04, RF-F01-05 |
| `POST /api/auth/update-user` | Cambio de nombre | CA-F01-04.2 |
| `POST /api/auth/change-password` | Cambio de contraseña | CA-F01-04.3 a 04.5 |

Son las únicas rutas bajo `/api/auth/`, cada una solo con el método indicado. Cualquier otra → `404 NO_ENCONTRADO`.
El cliente de React no necesita más: por su cuenta solo llama a `GET /api/auth/get-session`.

Ninguna respuesta lleva el token de sesión en el cuerpo (C-07, D-F01-10).

### Rutas propias

| Ruta | Acceso | Respuesta |
|---|---|---|
| `GET /api/administracion/bibliotecas` | Sesión + rol administrador | `200` `[{ "id": "…", "nombre": "Central" }]`, ordenadas por nombre con las reglas del español (`COLLATE "es-x-icu"`), para que el orden no dependa de la configuración de cada BD; lista vacía si no tiene asignaciones |
| `GET /api/administracion/bibliotecas/:id` | Sesión + rol administrador + asignación | `200` `{ "id": "…", "nombre": "Central" }`; `404` si no la tiene asignada **o** no existe |
| `GET /api/cuentas-demo` | Público, solo con `MODO_DEMO=true` | `200` `[{ "rol": "estudiante", "email": "…", "clave": "…" }, …]`; `404` si no es la demo |

### Errores nuevos (formato uniforme de F00)

```json
{ "error": { "codigo": "DATOS_NO_VALIDOS", "mensaje": "Revisa los datos marcados", "idPeticion": "…",
             "campos": [{ "campo": "clave", "mensaje": "Debe tener al menos 15 caracteres" }] } }
```

| Caso | HTTP | `codigo` | Mensaje |
|---|---|---|---|
| Datos no válidos (registro, perfil) | `400` | `DATOS_NO_VALIDOS` | "Revisa los datos marcados", con `campos` |
| Email ya registrado | `409` | `EMAIL_YA_REGISTRADO` | "Ya existe una cuenta con ese email" |
| Email o contraseña incorrectos | `401` | `CREDENCIALES_INCORRECTAS` | "Email o contraseña incorrectos" |
| Contraseña actual incorrecta (perfil) | `400` | `CLAVE_ACTUAL_INCORRECTA` | "La contraseña actual no es correcta" |
| Sin sesión válida | `401` | `NO_AUTENTICADO` | "Inicia sesión para continuar" |
| Rol sin permiso | `403` | `PROHIBIDO` | "No tienes permiso para acceder" |
| Recurso ajeno o inexistente | `404` | `NO_ENCONTRADO` | "Recurso no encontrado" |
| Límite de intentos o de registros | `429` | `DEMASIADOS_INTENTOS` | "Demasiados intentos. Vuelve a intentarlo más tarde" |
| Cuenta de demo | `403` | `CUENTA_DEMO` | "Las cuentas de demo no se pueden modificar" |

## 6. Configuración (variables nuevas)

Se validan al arrancar, como en F00 (`config.ts`).

| Variable | Obligatoria | Local | Demo | Descripción |
|---|---|---|---|---|
| `BETTER_AUTH_SECRET` | Sí | Valor de desarrollo en `.env.example` | Secreto aleatorio de 32 o más caracteres, solo en Render | Firma de cookies y clave del HMAC de D-F01-05 |
| `URL_PUBLICA` | No | `http://localhost:5173` | `https://sitiolibre.onrender.com` | Origen de confianza y URL base (D-F01-08) |
| `CABECERA_IP_CLIENTE` | No | `x-forwarded-for` | La que resuelva Q-F01-01 | Cabecera con la IP real (D-F01-07) |
| `MODO_DEMO` | No | `false` | `true` | Muestra las cuentas de demo (D-F01-14) |
| `CLAVE_DEMO_ESTUDIANTE`, `CLAVE_DEMO_ADMINISTRADOR` | Para `bd:datos-iniciales`, y para la API con `MODO_DEMO=true` | Valores de `.env.example` | Variables de Render | Contraseñas de las cuentas de demo (públicas en la demo, pero fuera del código) |

Reglas de las variables nuevas (precisadas al preparar T-F01-01):
- `URL_PUBLICA`: solo el origen exacto, `http` o `https`: esquema, servidor y, si no es el habitual, puerto. Con barra final, ruta, parámetros, credenciales, espacios, mayúsculas o comodines (`*`), la API no arranca. El comodín se prohíbe porque Better Auth lo interpretaría como un patrón de orígenes.
- `CABECERA_IP_CLIENTE`: letras minúsculas, cifras y guiones, sin guiones al principio, al final ni seguidos. Con mayúsculas no se convierte: la API no arranca.
- `BETTER_AUTH_SECRET`: 32 caracteres o más, sin recortar espacios. La exigen también `bd:migrar` y `bd:comprobar`, porque validan la configuración completa (D-F00-13).
- `CLAVE_DEMO_ESTUDIANTE` y `CLAVE_DEMO_ADMINISTRADOR` (precisadas al preparar T-F01-09): con `MODO_DEMO=true`, si falta alguna o está vacía, la API no arranca y nombra las que faltan; con `MODO_DEMO=false` pueden faltar. Si están presentes, deben cumplir la longitud del registro (15 a 128) con cualquier `MODO_DEMO`. `bd:datos-iniciales` las exige siempre. Como `bd:migrar` y `bd:comprobar` validan la configuración completa, también las exigen con `MODO_DEMO=true`.
- Identificadores en `Config`: `secretoAuth`, `urlPublica`, `cabeceraIpCliente`, `esModoDemo`, `claveDemoEstudiante`, `claveDemoAdministrador`.
- Tests: Playwright fija también estas variables, sin depender del `.env` (amplía D-F00-22).

En la CI se usan valores de prueba fijados en el propio workflow: no son secretos.

## 7. Despliegue (cambios sobre F00 §9)

- **Build command:** se añade `&& pnpm --filter api bd:datos-iniciales` después de `bd:migrar`.
- **Variables nuevas en Render:** `BETTER_AUTH_SECRET` (secreta, generada aleatoriamente), `URL_PUBLICA`, `CABECERA_IP_CLIENTE`, `MODO_DEMO=true` y las dos contraseñas de demo.
- Q-F01-01 se resuelve en el primer despliegue de prueba, **antes** de fusionar.

## 8. Estrategia de pruebas de F01

Los tests de integración usan PostgreSQL real y `app.inject`, como en F00. Los criterios que dependen del tiempo **no esperan**: los de sesión modifican las fechas de la fila de `session` en la BD, y los del límite inyectan el reloj (D-F01-05).

| Criterios | Nivel | Cómo |
|---|---|---|
| CA-F01-01.1 a 01.8 | Integración + E2E | Registro por la API con cada caso límite (14/15, 128/129, 100/101, email en mayúsculas, rol enviado, 10.º/11.º registro con la misma IP). E2E del registro correcto y de un error de campo |
| Registro simultáneo (spec §6) | Integración | Dos registros a la vez con el mismo email → una cuenta, un `409` |
| CA-F01-02.1 a 02.6 | Integración + E2E | Inicio de sesión con varias IP simuladas; 4 fallos + acierto; 5 fallos + 6.º; reloj avanzado 15 min; borde de la ventana (C-04); intentos simultáneos (C-06); sin IP (C-05, probando el módulo); otra IP. E2E del inicio correcto y del mensaje genérico |
| CA-F01-03.1 a 03.4 | Integración + E2E | Cierre de sesión; fechas de la sesión movidas a 7 días, 7 días menos 1 hora y "creada hace 12, usada hace 6". E2E: cerrar sesión y volver al perfil |
| CA-F01-04.1 a 04.5 | Integración + E2E | Dos sesiones del mismo usuario; cambio de contraseña desde una; la otra deja de valer, también enviando `revokeOtherSessions: false`. Campos no admitidos en `/update-user`. E2E del perfil |
| D-F01-06 y D-F01-10 | Integración | Cuarta petición a `/change-password` en 10 s → `429`; rutas de Better Auth fuera de la lista (`/verify-password`…) → `404`; las seis de §5 funcionan |
| CA-F01-05.1 a 05.3 | E2E + integración | Navegación directa a `/perfil` y `/administracion` sin sesión y como estudiante; menú según el rol |
| CA-F01-06.1 a 06.3 | Integración + E2E | Datos con tres bibliotecas y dos asignadas; pedir la no asignada, una inexistente y un `:id` que no es un UUID → misma respuesta. Orden con `Nube` y `Ñora`: con las reglas del español, la `ñ` va después de la `n` |
| CA-F01-07.1 a 07.3 | Integración + E2E | `/api/cuentas-demo` con y sin `MODO_DEMO`; cambios rechazados con una cuenta de demo |
| D-F01-11 | Integración | En una **BD temporal** del mismo PostgreSQL (`sitiolibre_prueba_<aleatorio>`), que se borra al terminar: la BD local no se toca. Dos ejecuciones → mismas filas; email ocupado, rol distinto e interrupción → nada cambiado; clave cambiada → entra la nueva y se cierran sus sesiones |
| CA-RNF-F01-01.1 | Integración | La fila de `account` no contiene la contraseña; respuestas y logs capturados tampoco |
| CA-RNF-F01-02.1 | Integración | Cabecera `Set-Cookie` con `HttpOnly` y `SameSite=Lax` (y `Secure` con `NODE_ENV=production`). El token, leído de la tabla `session`, no está en el cuerpo de registro, inicio de sesión, `get-session` ni cambio de contraseña |
| D-F01-03 (campos admitidos) | Integración | Registro e inicio de sesión con campos de más → `400`, sin cuenta, sesión ni intento anotado; `rol` en el registro → aceptado e ignorado |
| CA-RNF-F01-03.1 | Integración | `POST /api/auth/update-user` con `Origin` de otro sitio → rechazado, nombre sin cambiar |
| CA-RNF-F01-04.1 | Integración | Matriz de 4 usuarios × biblioteca (visitante, estudiante, administrador con y sin asignación). Cambio de rol y retirada de la asignación → efecto en la siguiente petición |
| CA-RNF-F01-05.1 | Integración | Logs capturados de registro, inicio correcto y fallido: sin contraseña, sin identificador de sesión y sin email en el fallido |
| CA-RNF-F01-06.1 | E2E | axe en registro, inicio de sesión, perfil y administración, con errores visibles |
| CA-F01-02.7, CA-RNF-F01-07.1 y 07.2 | Unitario + E2E | Esquema compartido; reloj simulado a 14 999 y 15 000 ms; dos envíos seguidos → una petición. E2E: doble Intro |
| CA-F01-03.5, 03.6, CA-F01-05.4 a 05.7, CA-RNF-F01-06.2 | Unitario + E2E | Estados de la sesión, decisión de acceso y destino. E2E con la API interceptada: cierre desde `/perfil`, `/perfil` → iniciar sesión → `/perfil`, dirección inexistente. En T-F01-12: título, foco, fallo posterior y cierre fallido |

## 9. Trazabilidad requisito → diseño

| Requisito | Dónde se resuelve |
|---|---|
| RF-F01-01 | D-F01-02, D-F01-03, D-F01-06, §4 (email único), `PaginaRegistro` |
| RF-F01-02 | D-F01-05, D-F01-07, D-F01-10, D-F01-15, `PaginaInicioSesion` |
| RF-F01-03 | D-F01-04, D-F01-12, `NavegacionPrincipal` (cierre de sesión) |
| RF-F01-04 | D-F01-03, D-F01-04, `PaginaPerfil` |
| RF-F01-05 | D-F01-09, D-F01-12 |
| RF-F01-06 | D-F01-09, §4, §5, `modulos/administracion`, `PaginaAdministracion` |
| RF-F01-07 | D-F01-11, D-F01-14, `modulos/cuentas-demo` |
| RNF-F01-01 | Better Auth (scrypt), D-F01-10 (sin datos en errores), RNF-F00-06 |
| RNF-F01-02 | D-F01-04, D-F01-10 |
| RNF-F01-03 | D-F01-08 |
| RNF-F01-04 | D-F01-09 |
| RNF-F01-05 | D-F01-05 (HMAC), D-F01-09 (error sin la causa), D-F01-10 (código original solo en el log), configuración de logs de F00 |
| RNF-F01-06 | D-F01-13 |
| RNF-F01-07 | D-F01-12, D-F01-13 |

## 10. Riesgos

| Riesgo | Mitigación |
|---|---|
| Un cambio de Better Auth altera su comportamiento o sus códigos de error | Versión exacta (D-F01-01); tests que comprueban **nuestro** contrato (§5), no el de la librería |
| La IP de la demo es falsificable si se lee la cabecera equivocada | Q-F01-01, resuelta con una prueba antes de fusionar; si no hay cabecera fiable, se documenta como riesgo aceptado |
| Las contraseñas de demo son públicas | Son cuentas sin privilegios reales: el administrador de demo solo ve bibliotecas de demo y no puede modificar su cuenta (D-F01-14) |
| Más escrituras en Neon (sesiones, límites) | `updateAge` de 1 hora (C-03) y caché de sesión desactivada solo por seguridad; se revisa en M10 |
| Los límites hacen frágiles los tests E2E (todos salen de la misma IP) | Los E2E envían IP simuladas o crean pocos usuarios; los límites se prueban en integración |
| Sin IP fiable, el límite de inicio de sesión cuenta solo por email (C-05); en local pasa siempre hasta activar `xfwd` en el proxy de Vite | Aviso en el log; `xfwd` en T-F01-10; Q-F01-01 resuelta antes de fusionar (T-F01-14) |
| Quien tiene una sesión robada puede probar unas 1.000 contraseñas actuales por hora desde una IP (3 por 10 s) | Riesgo aceptado: necesita antes la sesión, y la contraseña tiene 15 caracteres o más. Se revisa en M10 |
| El cambio de contraseña no es atómico: borra las sesiones, cambia la contraseña y crea la sesión nueva, sin transacción | Si falla a mitad, el usuario tiene que volver a iniciar sesión. Se revisa en M10 (`transaction: true` del adaptador, que afecta también al registro) |
| Si cambia una clave de demo, `bd:datos-iniciales` la aplica durante el *build* de Render, con la versión anterior todavía publicada: durante esos minutos la demo muestra la clave antigua, que ya no funciona | Riesgo aceptado: solo al cambiar la clave, y se corrige al terminar el despliegue |