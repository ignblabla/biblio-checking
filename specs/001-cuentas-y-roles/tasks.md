# F01 · Cuentas y roles — Tareas

> Estado: **v0.1** · Fecha: 2026-12-20 · Deriva de: `spec.md` v0.8 y `plan.md` v0.24
> Reglas: una tarea = un commit · cada tarea deja el repositorio en verde (tipos, lint y tests)
> · ninguna tarea introduce decisiones de diseño nuevas (si aparece una, se vuelve a `plan.md`).
> **Responsable:** 🤖 Claude Code (tú revisas) · 🧑 Tú, a mano (paneles web, decisiones, verificación).

## Resumen y orden

| Tarea | Título | Resp. | Depende de | Requisitos | Estado |
|---|---|---|---|---|---|
| T-F01-01 | Configuración nueva de la API | 🤖 | — | RNF-F00-05, RNF-F01-03 | ✅ |
| T-F01-02 | Esquemas compartidos de cuentas y errores | 🤖 | — | RF-F01-01, RF-F01-04, RF-F01-06, RNF-F00-07 | ✅ |
| T-F01-03 | Better Auth y tablas | 🤖 | 01 | RF-F01-01, RF-F01-06, RNF-F01-01 | ✅ |
| T-F01-04 | Registro por la API | 🤖 | 02, 03 | RF-F01-01, RNF-F01-01, RNF-F01-05 | ✅ |
| T-F01-05 | Inicio, cierre y caducidad de la sesión | 🤖 | 04 | RF-F01-02, RF-F01-03, RNF-F01-02, RNF-F01-03 | ✅ |
| T-F01-06 | Límite de intentos de inicio de sesión | 🤖 | 05 | RF-F01-02, RNF-F01-05 | ✅ |
| T-F01-07 | Perfil por la API | 🤖 | 05 | RF-F01-04 | ✅ |
| T-F01-08 | Autorización y bibliotecas asignadas | 🤖 | 05 | RF-F01-05, RF-F01-06, RNF-F01-04 | ✅ |
| T-F01-09 | Datos iniciales y cuentas de demo | 🤖 | 07, 08 | RF-F01-06, RF-F01-07 | ✅ |
| T-F01-10 | Web: navegación, registro e inicio de sesión | 🤖 | 06 | RF-F01-01, RF-F01-02, RF-F01-03, RF-F01-05, RNF-F01-06, RNF-F01-07 | ✅ |
| T-F01-11 | Web: perfil, administración y cuentas de demo | 🤖 | 09, 10 | RF-F01-04 a RF-F01-07, RNF-F01-06 | ✅ |
| T-F01-12 | Tests E2E con la API real | 🤖 | 11 | RF-F01-01 a RF-F01-07 | ✅ |
| T-F01-17 | Tests E2E de foco, avisos y accesibilidad | 🤖 | 12 | RF-F01-01 a RF-F01-07, RNF-F01-06, RNF-F01-07 | ✅ |
| T-F01-13 | `pnpm dev`, README y CI | 🤖 + 🧑 | 17 | RNF-F00-01, RNF-F00-02, CA-F01-07.3 | ✅ |
| T-F01-14 | Render: variables, datos iniciales y cabecera de la IP | 🧑 | 13 | RF-F01-07, RNF-F01-02, Q-F01-01 | ✅ |
| T-F01-15 | Fusionar y verificar el despliegue | 🧑 | 14 | RF-F01-01 a RF-F01-07 | ✅ |
| T-F01-18 | Tests que faltaban según la matriz | 🤖 | 15 | RF-F01-01, RF-F01-03, RF-F01-05, RNF-F01-01 | ✅ |
| T-F01-16 | Matriz de trazabilidad y cierre | 🧑 + 🤖 | 15, 18 | Todos | ⬜ |

```mermaid
graph LR
  T01 --> T03
  T02 & T03 --> T04 --> T05
  T05 --> T06 & T07 & T08
  T07 & T08 --> T09
  T06 --> T10
  T09 & T10 --> T11 --> T12 --> T17 --> T13 --> T14 --> T15 --> T18 --> T16
```

---

## Detalle

### T-F01-01 · Configuración nueva de la API · 🤖 · RNF
- **Requisitos:** RNF-F00-05, RNF-F01-03 · **Plan:** §6, D-F01-07, D-F01-08
- **Alcance:** `config.ts` valida `BETTER_AUTH_SECRET` (obligatoria, 32 caracteres o más), `URL_PUBLICA`
  (URL `http` o `https`, por defecto `http://localhost:5173`), `CABECERA_IP_CLIENTE` (nombre de cabecera en
  minúsculas, por defecto `x-forwarded-for`) y `MODO_DEMO` (`true` | `false`, por defecto `false`), con las
  mismas reglas de F00 (vacía = ausente; valor no válido = no arranca; nunca se muestran valores).
  `.env.example` con valores de desarrollo. Valores de prueba en el workflow de la CI.
- **Fuera:** las contraseñas de demo (las lee solo `bd:datos-iniciales`, T-F01-09); cualquier uso de las variables.
- **Hecho cuando:** tests de cada variable (por defecto, válida, no válida, sin mostrar el valor) en verde,
  también en la CI.
- **Commit:** `feat: añadir la configuración de autenticación de la API`

### T-F01-02 · Esquemas compartidos de cuentas y errores · 🤖 · RF/RNF
- **Requisitos:** RF-F01-01, RF-F01-04, RF-F01-06, RNF-F00-07 · **Plan:** §5, D-F01-10, D-F01-13 (esquemas)
- **Alcance:** en `packages/compartido`: `Rol`, `DatosRegistro` (email, nombre de 1 a 100 tras recortar,
  clave de 15 a 128 contando caracteres Unicode), `CambioNombre`, `CambioClave`, `Biblioteca`,
  `ListaBibliotecas`, `CuentaDemo`, y `RespuestaError` **movida** desde `apps/api` con la lista opcional `campos`.
  `apps/api` pasa a importarla del paquete compartido.
- **Fuera:** usar los esquemas en rutas (tareas siguientes).
- **Hecho cuando:** tests de los esquemas con los valores límite de la spec (nombre 100/101, clave 14/15 y
  128/129, clave con emojis), y los tests de F00 siguen en verde tras mover `RespuestaError`.
- **Commit:** `feat: añadir los esquemas compartidos de cuentas y el formato de error con campos`

### T-F01-03 · Better Auth y tablas · 🤖 · técnica
- **Requisitos:** RF-F01-01, RF-F01-06, RNF-F01-01 · **Plan:** D-F01-01, D-F01-02, D-F01-04, §4
- **Alcance:** instalar Better Auth con versión **exacta**; `auth/auth.ts` mínimo (adaptador de Drizzle,
  `additionalFields` `rol` y `es_demo` con `input: false`, sesión de D-F01-04); generar con su CLI
  `bd/esquema-auth.ts`; añadir `biblioteca`, `asignacion` e `intento_inicio_sesion` a `bd/esquema.ts`, con sus
  restricciones (§4: nombre único, clave compuesta, `CHECK` del rol); generar y aplicar la migración.
- **Fuera:** montar las rutas en Fastify (T-F01-04).
- **Hecho cuando:** `bd:migrar` aplica la migración en local y en una BD vacía; tests de integración de las
  restricciones (biblioteca con nombre repetido, asignación repetida, rol no válido) en verde.
- **Commit:** `feat: instalar Better Auth y crear las tablas de cuentas, bibliotecas y asignaciones`

### T-F01-04 · Registro por la API · 🤖 · RF
- **Requisitos:** RF-F01-01 (CA-F01-01.1 a 01.8), RNF-F01-01, RNF-F01-05 · **Plan:** D-F01-03, D-F01-06,
  D-F01-07, D-F01-10, §5
- **Alcance:** `auth/montar-auth.ts` (ruta `/api/auth/*` y traducción de errores al formato uniforme),
  `auth/ip-cliente.ts`, *hook* de validación del nombre, normalización del email si hace falta (Q-F01-02),
  límite de registros (10 por hora y por IP, en BD) y desactivación de la regla de Better Auth para
  `/sign-in/email` (Q-F01-03).
- **Fuera:** límite propio del inicio de sesión (T-F01-06); la web.
- **Hecho cuando:** un test de integración por criterio de RF-F01-01 (con valores límite), el de dos
  registros simultáneos con el mismo email, CA-RNF-F01-01.1 y la parte de registro de CA-RNF-F01-05.1.
  Lista de códigos de Better Auth traducidos (Q-F01-04) anotada en el plan.
- **Notas de T-F01-02:**
  1. Better Auth cuenta la longitud de la contraseña en unidades UTF-16: con `minPasswordLength` 15 y
     `maxPasswordLength` 128 rechazaría una contraseña de 65 emojis que `DatosRegistro` acepta. Validar con
     `DatosRegistro` en el *hook*, subir los límites de la librería y probar ese borde.
  2. Con `CodigoError` cerrado, un error de Better Auth que no esté en la tabla de §5 se traduce a
     `PETICION_NO_VALIDA` si es 4xx o a `ERROR_INTERNO` si es 5xx, con el código original solo en el log.
  3. La conversión de `ZodError` a `campos` se hace en esta tarea.
- **Commit:** `feat: registrar estudiantes con Better Auth y errores en formato uniforme`

### T-F01-05 · Inicio, cierre y caducidad de la sesión · 🤖 · RF/RNF
- **Requisitos:** CA-F01-02.1, CA-F01-02.2, RF-F01-03 (CA-F01-03.1 a 03.4), RNF-F01-02, RNF-F01-03
  · **Plan:** D-F01-04, D-F01-08, D-F01-10
- **Alcance:** comprobar y, si hace falta, ajustar la configuración de sesión y orígenes; traducción de los
  errores de inicio de sesión (mensaje genérico).
- **Fuera:** el límite de intentos (T-F01-06).
- **Hecho cuando:** tests de integración de CA-F01-02.1, 02.2, 03.1 a 03.4 (moviendo las fechas de la sesión
  en la BD), CA-RNF-F01-02.1 (atributos de la cookie, también con `NODE_ENV=production`) y CA-RNF-F01-03.1
  (otro origen rechazado).
- **Commit:** `feat: iniciar, cerrar y caducar sesiones`

### T-F01-06 · Límite de intentos de inicio de sesión · 🤖 · RF
- **Requisitos:** CA-F01-02.3 a 02.6, RNF-F01-05 · **Plan:** D-F01-05, D-F01-07
- **Alcance:** `auth/limite-inicio-sesion.ts` con reloj inyectable, *hooks* `before` y `after` de
  `/sign-in/email`, clave HMAC.
- **Fuera:** límites de otras rutas.
- **Hecho cuando:** tests de CA-F01-02.3 (con el reloj avanzado 15 minutos), 02.4, 02.5, 02.6 (borde de la
  ventana, C-04), el de fallos simultáneos (el contador no pierde ninguno y nunca se comprueban más de 5
  contraseñas, C-06), el de la IP desconocida (C-05) y CA-RNF-F01-05.1 completo (el fallido sin email en el
  log; la tabla sin el email en claro).
- **Commit:** `feat: limitar los intentos de inicio de sesión por email e IP`

### T-F01-07 · Perfil por la API · 🤖 · RF
- **Requisitos:** RF-F01-04 (CA-F01-04.1 a 04.5) · **Plan:** D-F01-03, D-F01-04, D-F01-10
- **Alcance:** validación del nombre en `/update-user`; cambio de contraseña con `revokeOtherSessions`;
  traducción de "contraseña actual incorrecta".
- **Fuera:** cuentas de demo (T-F01-09).
- **Hecho cuando:** tests de CA-F01-04.1 a 04.5, con dos sesiones del mismo usuario en CA-F01-04.3.
- **Notas de T-F01-04:** Better Auth aplica por defecto una regla de 3 peticiones por 10 s a `/change-password`
  (Q-F01-03). Esa regla protege frente a quien tiene una sesión robada y prueba contraseñas actuales: la propuesta
  es mantenerla y que los tests usen IP simuladas distintas (`x-forwarded-for`). Desactivarla sería una decisión
  que tendría que pasar por la spec.
- **Commit:** `feat: consultar y modificar el perfil`

### T-F01-08 · Autorización y bibliotecas asignadas · 🤖 · RF/RNF
- **Requisitos:** RF-F01-05 (parte de la API), RF-F01-06, RNF-F01-04 · **Plan:** D-F01-09, §4, §5
- **Alcance:** `auth/autorizacion.ts` (`requerirSesion`, `requerirRol`), módulo `administracion` con sus dos rutas.
- **Fuera:** la web; datos iniciales (los tests crean sus propios datos).
- **Hecho cuando:** tests de CA-F01-06.1 a 06.3 y la matriz completa de CA-RNF-F01-04.1 (4 usuarios ×
  biblioteca asignada, no asignada e inexistente).
- **Commit:** `feat: autorizar por sesión, rol y biblioteca asignada`

### T-F01-09 · Datos iniciales y cuentas de demo · 🤖 · RF
- **Requisitos:** RF-F01-07 (CA-F01-07.1 y 07.2, parte de la API), RF-F01-06 · **Plan:** D-F01-11, D-F01-14
- **Alcance:** script `bd:datos-iniciales` (idempotente; lee `CLAVE_DEMO_ESTUDIANTE` y
  `CLAVE_DEMO_ADMINISTRADOR`); *hook* que rechaza cambios en cuentas de demo; ruta `/api/cuentas-demo`.
- **Fuera:** incluirlo en `pnpm dev` y en Render (T-F01-13, T-F01-14).
- **Hecho cuando:** ejecutar el script dos veces deja los mismos datos; tests de CA-F01-07.2 y de
  `/api/cuentas-demo` con y sin `MODO_DEMO`.
- **Notas de T-F01-03:** en F02 (bibliotecas creadas desde la interfaz) hay que decidir si el nombre único de una
  biblioteca distingue mayúsculas y espacios ("Central" frente a "central "): la restricción actual solo rechaza
  nombres idénticos o en blanco.
- **Notas de T-F01-07:** la protección de las cuentas de demo puede ir en el mismo *hook* de `/update-user` y
  `/change-password`, justo después de comprobar la sesión.
- **Commit:** `feat: cargar los datos iniciales y proteger las cuentas de demo`

### T-F01-10 · Web: navegación, registro e inicio de sesión · 🤖 · RF/RNF
- **Requisitos:** RF-F01-01, RF-F01-02, RF-F01-03 (cierre), RF-F01-05, RNF-F01-06 (parcial), RNF-F01-07 ·
  **Plan:** D-F01-07, D-F01-12, D-F01-13, D-F01-15
- **Alcance:** React Router, `NavegacionPrincipal` (nombre del usuario, cierre de sesión, administración solo
  para administradores), `RutaProtegida`, cliente de Better Auth, `PaginaRegistro` y `PaginaInicioSesion`
  con formularios accesibles; tests unitarios de los servicios.
- **Fuera:** contenido del perfil y de la administración (T-F01-11); tests E2E (T-F01-12), salvo CA-RNF-F00-04.1,
  CA-F01-03.5, CA-F01-05.4 y CA-F01-05.6.
- **Hecho cuando:** tests unitarios en verde y verificación en el navegador por ti: registro, error de campo,
  inicio de sesión, mensaje genérico y cierre de sesión.
- **Notas de T-F01-05:** en `montar-auth.ts`, `responderAuth` solo copia las cookies en las respuestas de error,
  así que se pierde la cabecera `X-Retry-After` del `429` de Better Auth. La spec no pide mostrar cuánto falta
  (el mensaje es "Vuelve a intentarlo más tarde"); si la web quisiera mostrarlo, primero hay que cambiar la spec
  y después copiar esa cabecera.
- **Notas de T-F01-06:** el proxy de Vite no envía `X-Forwarded-For` y, en local, `obtenerIpCliente` devuelve
  `null`: los límites de registro e inicio de sesión cuentan sin IP (C-05). Activar `xfwd: true` en el proxy y
  comprobar con la API que la IP ya no es `null`. Amplía D-F00-07: proponer el texto del plan antes de cambiarlo.
- **Notas de T-F01-07:** el token en el JSON y los campos de más del registro y del inicio de sesión se resolvieron antes
  de T-F01-08 (C-07, D-F01-03, D-F01-10). La web no debe usar `token`, aunque los tipos del cliente lo declaren, ni
  enviar `rememberMe`, `callbackURL` o `image`: recibiría un `400`.
- **Commit:** `feat: añadir la navegación, el registro y el inicio de sesión en la web`

### T-F01-11 · Web: perfil, administración y cuentas de demo · 🤖 · RF/RNF
- **Requisitos:** RF-F01-04 a RF-F01-07, RNF-F01-06 y RNF-F01-07 (parciales) · **Plan:** D-F01-12, D-F01-13, D-F01-14
- **Alcance:** `PaginaPerfil`, `PaginaAdministracion` (lista, mensaje sin asignaciones, "No tienes permiso"),
  datos de las cuentas de demo en `PaginaInicioSesion` cuando la API los devuelva.
- **Fuera:** tests E2E (T-F01-12), salvo añadir a la API simulada de `e2e/navegacion.spec.ts` las dos consultas
  nuevas.
- **Hecho cuando:** tests unitarios en verde y verificación en el navegador por ti, con las cuentas de demo.
- **Notas de T-F01-07:** `/update-user` solo admite `name`. Los errores de campo llegan como `nombre`, `claveActual` y
  `claveNueva`. El cuarto cambio de contraseña en 10 s desde una IP recibe un `429`.
- **Notas de T-F01-09:** fuera de la demo, `/api/cuentas-demo` responde `404`: la web lo trata como "no hay nada que
  mostrar", no como un error. Los cambios en una cuenta de demo reciben `403 CUENTA_DEMO`.
- **Notas de T-F01-10:** `RutaProtegida` ya pone el `main`, el `h1` y "No tienes permiso": las páginas solo añaden su
  contenido. `Formulario` no sirve tal cual para el perfil: tras un envío correcto sigue bloqueado y en "Enviando…"
  hasta que se cambia de página, y en el perfil el usuario se queda en ella. Hay que decidir antes cómo se libera y
  cómo se anuncia que el cambio se ha guardado.
- **Commit:** `feat: añadir el perfil y la administración en la web`

### T-F01-12 · Tests E2E con la API real · 🤖 · RF
- **Requisitos:** los criterios marcados como E2E en el plan §8 que recorren web, API y BD · **Plan:** §8, D-F00-22,
  D-F01-16
- **Alcance:** BD propia de los E2E (D-F01-16) y recorridos con la API real: registro, inicio y cierre de sesión,
  perfil, acceso según el rol, administración y cuentas de demo.
- **Fuera:** repetir en E2E lo que ya prueban los tests de integración (límites, caducidad); foco, avisos y axe
  (T-F01-17).
- **Hecho cuando:** `pnpm e2e` en verde sin cambiar la BD local, con mutaciones que demuestren que los tests detectan
  fallos.
- **Notas de T-F01-05:** los E2E con varios registros o inicios de sesión necesitan una IP aleatoria en
  `x-forwarded-for` (`extraHTTPHeaders` de Playwright), porque el limitador se guarda en la BD.
- **Notas de T-F01-07:** más de 3 cambios de contraseña en 10 s necesitan IP distintas.
- **Notas de T-F01-09:** Playwright fija `MODO_DEMO=false` y las claves de demo vacías: hay que cambiarlo para probar
  las cuentas de demo.
- **Notas de T-F01-11:** error en la contraseña actual; dos pestañas (la otra sigue con la sesión si no consulta durante
  el cambio) y otro dispositivo. Cuentas de demo con `MODO_DEMO`.
- **Commit:** `test: añadir los tests E2E de F01 con la API real`

### T-F01-17 · Tests E2E de foco, avisos y accesibilidad · 🤖 · RF/RNF
- **Requisitos:** los criterios E2E del plan §8 que no cubre T-F01-12, CA-RNF-F01-06.1 · **Plan:** §8, D-F01-13,
  D-F01-16
- **Alcance:** con la API simulada, foco, avisos, esperas, fallos y envíos repetidos; axe en las páginas de F01, con y
  sin errores visibles; tamaño mínimo del enlace de `PaginaNoEncontrada`.
- **Fuera:** repetir lo que ya prueban T-F01-12 y los tests de integración.
- **Hecho cuando:** `pnpm e2e` en verde, con mutaciones de `Formulario`, `BotonCierreSesion`, `AvisoSesion` y el foco
  detectadas.
- **Notas de T-F01-10:** añadir E2E de CA-F01-05.5, CA-RNF-F01-06.2 y CA-RNF-F01-07.2 (doble Intro); de que el
  formulario conserva lo escrito y el foco cuando llega la respuesta de la sesión; del fallo posterior
  (CA-F01-05.7) y del cierre fallido (CA-F01-03.6).
  También del foco tras "Reintentar" y de axe fuera de la página de inicio, con y sin errores visibles. Las
  mutaciones de `Formulario`, `BotonCierreSesion`, `AvisoSesion` y el foco necesitan un navegador: el script común
  se amplía para ejecutar Playwright, en un commit `chore` anterior a T-F01-12.
- **Notas de T-F01-11:** E2E del perfil: foco, campos y avisos tras guardar, también dos veces seguidas y con un fallo
  después. Administración: carga, "Reintentar" y su foco, `401` y `403`. Página de inicio de
  sesión sin `MODO_DEMO`. axe con el campo oculto del gestor de contraseñas. Altura mínima de 24 px,
  también en el enlace de `PaginaNoEncontrada`.
- **Commit:** `test: añadir los tests E2E de foco, avisos y accesibilidad de F01`

### T-F01-13 · `pnpm dev`, README y CI · 🤖 + 🧑 · RNF
- **Requisitos:** RNF-F00-01, RNF-F00-02, CA-F01-07.3 · **Plan:** D-F01-11 (en `pnpm dev`), §6
- **Alcance:** `pnpm dev` = `bd:comprobar && bd:migrar && bd:datos-iniciales && …`; README (cuentas de demo en
  local, variables nuevas, problemas frecuentes); `bd:migrar` con un script propio que dice por qué falla (D-F00-23).
- **Hecho cuando:** CI en verde y **clon limpio por ti** siguiendo el README: arranca con los mismos 3 comandos
  y se puede entrar con las dos cuentas de demo.
- **Notas de T-F01-06:** Better Auth lee `NODE_ENV` al importarse, antes de que `servidor.ts` cargue el `.env`
  con `process.loadEnvFile`: en local no sabe que está en desarrollo. Hoy no tiene efectos (`useSecureCookies` y
  `disableOriginCheck` van explícitos). `node --env-file-if-exists` **no se adopta**: no corrige nada, y en local una
  petición sin IP contaría como `127.0.0.1` sin aviso, lo que ocultaría un fallo de la cabecera de la IP (C-05).
- **Notas de T-F01-09:** añadir `bd:datos-iniciales` a CLAUDE.md y al README, y explicar que el `.env` necesita
  `CLAVE_DEMO_ESTUDIANTE` y `CLAVE_DEMO_ADMINISTRADOR`.
- **Notas de T-F01-12:** la CI no necesita cargar los datos iniciales para los E2E: `bd:preparar-e2e` crea su propia BD.
  Explicar `sitiolibre_e2e` en el README.
- **Commits:** `feat: explicar por qué falla bd:migrar` y `feat: cargar los datos iniciales en pnpm dev y actualizar el
  README`

### T-F01-14 · Render: variables, datos iniciales y cabecera de la IP · 🧑 · RF/RNF
- **Requisitos:** RF-F01-07, RNF-F01-02, Q-F01-01 · **Plan:** §6, §7, D-F01-07
- **Pasos:** variables nuevas en Render (`BETTER_AUTH_SECRET` aleatoria y secreta); build command con
  `bd:datos-iniciales`; despliegue de prueba desde la rama; **resolver Q-F01-01** con una petición que envíe
  una IP falsa. La rama vuelve a `main` en T-F01-15, después de fusionar.
- **Hecho cuando:** la demo de prueba permite entrar con las cuentas de demo, la cookie lleva `Secure`, y
  Q-F01-01 está resuelta y anotada en el plan.
- **Notas de T-F01-01:** comprobar que el `BETTER_AUTH_SECRET` de Render **no** es el de `.env.example`, que es
  público: la API no lo detecta. Valorar en M10 rechazarlo automáticamente con `NODE_ENV=production`.
- **Notas de T-F01-04:** sin `trustedProxies`, `getIP` de Better Auth (la que usa `obtenerIpCliente`) devuelve
  `null` si la cabecera trae varias IP, como suele pasar con `X-Forwarded-For` detrás de un proxy. Entonces todos
  los registros de la demo compartirían un único contador de 10 por hora. Hay que resolverlo con Q-F01-01 antes
  de fusionar.
- **Notas de T-F01-05:** Better Auth lee `BETTER_AUTH_TRUSTED_ORIGINS` del entorno, lo que ampliaría los orígenes de
  confianza: comprobar que no existe en Render.
- **Notas de T-F01-08:** la lista de bibliotecas se ordena con `COLLATE "es-x-icu"`. Comprobado en
  Neon el 2026-12-22: existe.
- **Notas de T-F01-09:** con `MODO_DEMO=true`, las dos claves de demo deben existir en Render **antes** del build: sin ellas
  fallan `bd:migrar`, `bd:datos-iniciales` y la API. Para cambiar una clave, desplegar con build; reiniciar no basta.
- **Notas de T-F01-10:** comprobar a mano la página congelada, que no tiene E2E y en local no se puede reproducir con
  Vite: con la sesión iniciada en `/perfil`, ir a otra web, cerrar la sesión en otra pestaña y volver con Atrás. Debe
  pedir iniciar sesión. Anotar el resultado para la matriz (T-F01-16).
- **Notas de T-F01-11:** al rechazar un cambio en una cuenta de demo, Better Auth escribe en la consola una línea
  `ERROR [Better Auth]` sin pasar por el log de Fastify, en contra de D-F01-10. **Resuelto antes de T-F01-12:** otras
  líneas sí llevaban datos personales. Ya no se escribe nada en la consola, y cualquier test de la API que lo haga
  falla. Las claves de demo de Render, sin espacios dobles: la web los mostraría como uno solo.
- **Notas de T-F01-12:** comprobar que en Render no existen `BETTER_AUTH_SECRETS`, `BETTER_AUTH_TELEMETRY` ni
  `BETTER_AUTH_TELEMETRY_ENDPOINT`: la primera sustituiría a `BETTER_AUTH_SECRET`, y las otras dos juntas activarían la
  telemetría aunque `auth.ts` la desactive. Las claves de demo de los E2E están en el repositorio: no usarlas en Render.
- **Resultado (2026-12-24):**
  - Variables creadas y ninguna de las prohibidas. Migraciones y datos iniciales aplicados en Neon desde el build.
  - El build falló al principio con `EROFS`: Render ya no permite sustituir su pnpm. Corregido en D-F00-25.
  - Las dos cuentas de demo entran; el administrador ve Central y Norte. Cookie con `__Secure-`, `HttpOnly`, `Secure`
    y `SameSite=Lax`.
  - Q-F01-01 resuelta: `cf-connecting-ip` (pruebas en el plan, §3).
  - Página congelada: Chrome la congela ("Successfully served from back/forward cache") y, al volver con Atrás después
    de cerrar la sesión en otra pestaña, pide iniciar sesión. No se anotó si el perfil llega a verse un instante.
  - Gestor de contraseñas de Chrome, con una cuenta guardada: ofrece guardar al registrarse, rellena al iniciar
    sesión y ofrece actualizar al cambiar la contraseña.
- **Commit:** `docs: registrar la configuración de Render de F01` (planes de F00 y F01, y tareas)

### T-F01-15 · Fusionar y verificar el despliegue · 🧑 · RF
- **Requisitos:** RF-F01-01 a RF-F01-07 · **Plan:** §7
- **Pasos:** pull request a `main` con merge commit; con el CI de `main` en verde, volver la rama de Render a `main`,
  que despliega sola; y comprobar, en la demo:
  registro, inicio de sesión, cuentas de demo, administración y cierre de sesión.
- **Hecho cuando:** la demo muestra la versión del merge commit y los flujos funcionan.
- **Resultado (2026-12-24):** pull request #3 fusionado con merge commit (`6715ac7`); CI #64 de `main` en verde; Render
  vuelve a `main` y `/api/salud` responde `ok` con la versión `6715ac7`. Recorrido del propietario en la demo, sin
  fallos: registro, cambio de nombre, `/administracion` como estudiante ("No tienes permiso") y sin sesión (pide
  iniciar sesión), y las dos cuentas de demo.

### T-F01-18 · Tests que faltaban según la matriz · 🤖 · test
Va después de T-F01-15 y antes de validar T-F01-16: cierra los parciales de su borrador que se resuelven con un test.
- **Requisitos:** CA-F01-01.8, CA-F01-01.9, CA-F01-03.5, CA-F01-05.6, CA-RNF-F01-01.1, spec §6 · **Plan:** D-F01-06, §8
- **Alcance (solo tests):**
  - **CA-F01-01.9**, integración (`registro.test.ts`): tras 10 intentos admitidos y con `last_request` a una hora menos un
    margen, el siguiente se rechaza; con una hora cumplida, se procesa. El intento rechazado no cambia `last_request`. El
    margen debe evitar que el test dependa de lo que tarde la petición.
  - **CA-RNF-F01-01.1**, integración: la contraseña tampoco aparece en las respuestas correctas del inicio de sesión y del
    cambio de nombre, ni en el log del cierre de sesión, del cambio de nombre y de las dos rutas de administración. Con
    un control que demuestre que la búsqueda la encontraría.
  - **CA-F01-03.5**, E2E: cerrar la sesión desde la administración, desde "No tienes permiso" y desde la página no
    encontrada.
  - **CA-F01-05.6**, E2E: la página no encontrada con sesión de estudiante y de administrador.
  - **RF-F01-01 (spec §6)**, E2E: desde el registro, el enlace "Inicia sesión" conserva la página pedida.
- **Fuera:** cambiar código de la aplicación. Si un test descubre un fallo, se para y se decide. La secuencia completa del
  cambio de contraseña que termina después de los 15 s se acepta sin test: cada parte ya está probada.
- **Hecho cuando:** todos en verde, y cada uno visto en rojo con una mutación del código que protege (entre ellas, una
  ventana de registros de un minuto).
- **Commit:** `test: cubrir los criterios que la matriz de F01 daba por parciales`

### T-F01-16 · Matriz de trazabilidad y cierre · 🧑 + 🤖 · validación
- **Requisitos:** todos · **Plan:** todo
- **Alcance:** `specs/001-cuentas-y-roles/traceability.md` como la de F00: criterio → prueba, lectura inversa,
  parciales, desviaciones y registro de revisiones (clon limpio, Render, Q-F01-01).
- **Hecho cuando:** matriz validada, `spec.md` en "implementada" y T-F01-16 ✅.
- **Notas de T-F01-11:** anotar como limitación conocida de CA-F01-04.3 la carrera del cambio de contraseña (plan §10,
  casos A y B; C-17), que se revisa en M10. Anotar también el resultado de la prueba manual con un gestor de
  contraseñas.
- **Revisiones manuales ya hechas**, para el registro de la matriz (hechas por el propietario, salvo que se diga otra cosa):
  - Clon limpio desde GitHub siguiendo solo el README, el 2026-12-23, con `387a6d1`: sin dudas; "Sistema operativo" y
    "Versión local"; entran las dos cuentas de demo y el administrador ve Central y Norte.
  - Render, IP del cliente, página congelada y gestor de contraseñas: resultado de T-F01-14.
  - Despliegue de `main` y recorrido en la demo: resultado de T-F01-15.
- **Parciales y limitaciones que deben aparecer:** CA-F01-04.2 y CA-F01-07.4, parciales en E2E (T-F01-12); la carrera
  del cambio de contraseña (C-17); el registro no atómico (plan §10); el límite de 3 cambios de contraseña por 10 s;
  el navegador con las cookies bloqueadas se queda en "Enviando…"; la pantalla de error inesperado es la de React
  Router, en inglés; axe solo detecta la parte automatizable de WCAG 2.2 AA; no se anotó si el perfil llega a verse un
  instante al volver con Atrás.
- **Desviaciones que deben aparecer:** las corregidas antes de T-F01-12 (datos personales en la consola y en el log,
  `422` en lugar de `500` al fallar un registro, y el cierre de sesión que no borraba la sesión con la BD fallando);
  el token de sesión en el cuerpo de las respuestas (C-07); y el build de Render (`EROFS`, D-F00-25).
- **Estado (2026-12-24):** borrador de la matriz en `a98599e`, sobre `spec.md` v0.7. Falta actualizarlo con C-22 (nuevo
  CA-F01-01.9), con los tests de T-F01-18 y con la revisión manual con lector de pantalla y teclado, y validarlo.
- **Commit:** `docs: validar la matriz de trazabilidad de F01`