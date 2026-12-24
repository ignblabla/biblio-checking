# F01 · Cuentas y roles — Matriz de trazabilidad

> Estado: **pendiente de validar** · Fecha: 2026-12-24 · Tarea: T-F01-16
> Valida: `spec.md` v0.7 · Diseño: `plan.md` v0.23 · Tareas: `tasks.md` v0.1

## 1. Alcance de la validación

| Entorno | Commit | Qué se ha comprobado |
|---|---|---|
| Local (Windows 11, Node 26.13.0, pnpm 12.29.0, PostgreSQL 18 en Docker) | `a81bd33` | `pnpm tipos`, `pnpm lint`, `pnpm test` (533 casos) y `pnpm e2e` (112 casos), todo en verde |
| CI (GitHub Actions) | `6715ac7` (`main`) | CI #64 en verde, comprobado por el propietario (T-F01-15) |
| CI (GitHub Actions) | `7415b80` | CI #62, comprobado por el propietario |
| CI (GitHub Actions) | `a849fde` | CI #61, comprobado por el propietario |
| Demo (Render + Neon) | `6715ac7` | Recorrido del propietario en <https://sitiolibre.onrender.com> (R-07) |

Entre `6715ac7` y `a81bd33` solo cambia `tasks.md`.

De los 533 casos de `pnpm test`, uno es un fallo esperado (`test.fails` de `consola.test.ts`): demuestra que un test que
escribe en la consola falla (D-F01-10).

**Resultados:** ✅ cumple: cada parte del criterio tiene una aserción, aunque esté repartida entre varios tests · 🟡 parcial:
alguna parte no la comprueba ningún test ni revisión (se indica cuál en §5) · ❌ no se comprueba.

**Resumen:** de los 52 criterios, 47 ✅, 5 🟡 y 0 ❌. De los 7 RNF, 4 ✅ y 3 🟡.

## 2. Requisito → prueba

El título de cada test incluye el ID de su criterio: con el ID se localiza en el archivo indicado.

Rutas abreviadas:
- **api** (`apps/api/src/`): en `auth/`, `registro`, `sesion`, `limite-inicio-sesion`, `perfil`, `autorizacion`,
  `fallos-bd` y `montar-auth`; en `modulos/`, `administracion/administracion` y `cuentas-demo/cuentas-demo`; en
  `pruebas/`, `arranque-local`.
- **web** (`apps/web/src/`): en `servicios/`, `sesion`, `validacion`, `navegacion`, `peticion`, `envio-unico`,
  `administracion` y `cuentas-demo`; en `componentes/` y `paginas/`, los `.test.tsx`.
- **compartido** (`packages/compartido/src/`): `cuentas` y `administracion`.
- **e2e** (`e2e/`): `cuentas.spec.ts` usa la API real; `navegacion`, `formularios`, `avisos` y `accesibilidad`, la
  simulada (D-F01-16).

Salvo los `.test.tsx` y los `.spec.ts`, todos terminan en `.test.ts`.

### Requisitos funcionales

| Criterio | Nivel | Test | Qué comprueba | Resultado |
|---|---|---|---|---|
| CA-F01-01.1 | Integración, unitario y E2E | api `registro`; web `sesion`, `NavegacionPrincipal`; e2e `cuentas` | Cuenta con rol estudiante, sesión iniciada y "Ana" en la navegación | ✅ |
| CA-F01-01.2 | Integración y unitario | api `registro`; web `validacion`; compartido `cuentas` | 14 caracteres se rechazan indicando el mínimo de 15; 15 se aceptan | ✅ |
| CA-F01-01.3 | Integración y unitario | api `registro`; web `validacion`; compartido `cuentas` | 129 se rechazan indicando el máximo; 128 se aceptan, también con emojis | ✅ |
| CA-F01-01.4 | Integración, unitario y E2E | api `registro`; web `sesion`; e2e `cuentas` | Mismo email en mayúsculas: 409 con el mensaje literal, sin otra cuenta | ✅ |
| CA-F01-01.5 | Integración, unitario y E2E | api `registro`; web `sesion`, `validacion`; compartido `cuentas`; e2e `formularios` | Email no válido y nombre vacío: campo y motivo, sin cuenta | ✅ |
| CA-F01-01.6 | Integración y unitario | api `registro`; compartido `cuentas` | Con rol administrador en el envío, la cuenta es de estudiante | ✅ |
| CA-F01-01.7 | Integración y unitario | api `registro`; web `validacion`; compartido `cuentas` | 101 caracteres se rechazan indicando el máximo; 100 se aceptan | ✅ |
| CA-F01-01.8 | Integración y unitario | api `registro`; web `sesion` | El 10.º intento se procesa y el 11.º se rechaza con el mensaje; otra IP no se ve afectada. **Falta** la duración de una hora | 🟡 |
| CA-F01-02.1 | Integración, unitario y E2E | api `sesion`; web `sesion`; e2e `cuentas` | Entra con el email en mayúsculas o con espacios y se ve su nombre | ✅ |
| CA-F01-02.2 | Integración, unitario y E2E | api `sesion`; web `sesion` (título generado); e2e `cuentas` | Mismo 401 y mismo mensaje en los dos casos, sin sesión | ✅ |
| CA-F01-02.3 | Integración y unitario | api `limite-inicio-sesion`; web `sesion` (título generado) | 6.º intento correcto: 429 con el mensaje; bloqueado a los 15 min − 1 ms y libre a los 15 min exactos | ✅ |
| CA-F01-02.4 | Integración | api `limite-inicio-sesion` | Tras 4 fallos, el 5.º intento correcto inicia la sesión | ✅ |
| CA-F01-02.5 | Integración | api `limite-inicio-sesion` | Con el email bloqueado en una IP, desde otra se inicia la sesión | ✅ |
| CA-F01-02.6 | Integración | api `limite-inicio-sesion` | 5.º fallo a los 15 min exactos: ventana nueva; a los 15 min − 1 ms: bloquea | ✅ |
| CA-F01-02.7 | Unitario y E2E | web `validacion`; compartido `cuentas`; e2e `formularios` | Error y motivo en cada campo. No se envía ninguna petición, así que no cuenta como fallo | ✅ |
| CA-F01-03.1 | Integración, unitario y E2E | api `sesion`; web `sesion`, `NavegacionPrincipal`; e2e `cuentas` | La cookie anterior no vale, la sesión se borra de la BD y el perfil pide iniciar sesión | ✅ |
| CA-F01-03.2 | Integración | api `sesion`, `autorizacion` | A los 7 días no hay sesión. Que entonces se pida iniciarla lo prueba CA-F01-05.1 | ✅ |
| CA-F01-03.3 | Integración | api `sesion` | A los 7 días menos 1 hora, la sesión vale. Que con sesión se vea el perfil lo prueba CA-F01-04.1 | ✅ |
| CA-F01-03.4 | Integración | api `sesion`, `autorizacion` | Creada hace 12 días y usada hace 6: vale, se prolonga y la cookie se renueva | ✅ |
| CA-F01-03.5 | Unitario y E2E | web `navegacion`, `sesion`; e2e `navegacion` | Va a la de inicio sin pasar por el inicio de sesión; con Atrás, quien entra después no va a la página anterior. **Falta** cerrar desde tres páginas | 🟡 |
| CA-F01-03.6 | Integración, unitario y E2E | api `fallos-bd`; web `sesion`; e2e `avisos` | Con un 500 y sin conexión: misma página, con sesión, mensaje literal, y el segundo intento cierra. Si la BD no borra la sesión, 500 sin tocar la cookie | ✅ |
| CA-F01-04.1 | Integración, unitario y E2E | api `perfil`; web `PaginaPerfil`; e2e `cuentas` | Email, nombre y "Estudiante" | ✅ |
| CA-F01-04.2 | Integración, unitario y E2E | api `perfil`; web `sesion`, `PaginaPerfil`, `Formulario`; compartido `cuentas`; e2e `cuentas` | "Ana María" en el perfil y en la navegación (E2E); nombre vacío rechazado con el motivo del registro (integración y unitario) | ✅ |
| CA-F01-04.3 | Integración, unitario y E2E | api `perfil`; web `sesion`; e2e `cuentas` | Entra con la nueva y no con la anterior; el otro dispositivo pierde la sesión y este la conserva | ✅ |
| CA-F01-04.4 | Integración, unitario y E2E | api `perfil`; web `sesion`; e2e `cuentas` | Rechazado en su campo; la contraseña no cambia | ✅ |
| CA-F01-04.5 | Integración y unitario | api `perfil`; web `PaginaPerfil`; compartido `cuentas` | 14 caracteres se rechazan con el mismo motivo que en el registro | ✅ |
| CA-F01-04.6 | Unitario y E2E | web `PaginaPerfil`, `Formulario`, `envio-unico`; e2e `formularios` | Confirmación en un `role="status"` que ya existía, foco quieto, contraseñas vacías, se puede repetir y un fallo retira la confirmación. **Falta** un lector de pantalla | 🟡 |
| CA-F01-05.1 | Integración, unitario y E2E | api `autorizacion`; web `sesion`, `navegacion`, `RutaProtegida`; e2e `cuentas`, `avisos` | `/perfil` y `/administracion` piden iniciar sesión | ✅ |
| CA-F01-05.2 | Integración, unitario y E2E | api `autorizacion`; web `navegacion`, `RutaProtegida`; e2e `cuentas` | Escribiendo la dirección: "No tienes permiso", sin ningún dato; la API responde 403 | ✅ |
| CA-F01-05.3 | Unitario y E2E | web `NavegacionPrincipal`; e2e `cuentas` | El enlace aparece al administrador y no al estudiante | ✅ |
| CA-F01-05.4 | Unitario y E2E | web `navegacion`; e2e `navegacion`, `avisos` | Vuelve al perfil tras iniciar sesión y tras registrarse; sin página pedida, a la de inicio | ✅ |
| CA-F01-05.5 | Unitario y E2E | web `sesion`, `navegacion`, `RutaProtegida`, `NavegacionPrincipal`; e2e `avisos`, `formularios` | "Comprobando la sesión…"; a los 6 s y no antes, el mensaje y "Reintentar", sin pedir iniciar sesión | ✅ |
| CA-F01-05.6 | Unitario y E2E | web `PaginaNoEncontrada`; e2e `navegacion` | "Página no encontrada" y enlace a la de inicio. **Falta** con la sesión iniciada | 🟡 |
| CA-F01-05.7 | Unitario y E2E | web `sesion`; e2e `avisos`, `formularios` | Un fallo de conexión conserva la página y la sesión; si la API dice que no la hay, se pide iniciarla | ✅ |
| CA-F01-06.1 | Integración, unitario y E2E | api `administracion`; web `administracion`, `BibliotecasAsignadas`; compartido `administracion`; e2e `cuentas` | Ve Central y Norte, y no Sur | ✅ |
| CA-F01-06.2 | Integración | api `administracion` | Ajena, inexistente e `id` mal formado: la misma respuesta 404 | ✅ |
| CA-F01-06.3 | Integración, unitario y E2E | api `administracion`; web `administracion`, `BibliotecasAsignadas`; compartido `administracion`; e2e `avisos` | Lista vacía y "No tienes bibliotecas asignadas" | ✅ |
| CA-F01-06.4 | Unitario y E2E | web `administracion`, `peticion`, `BibliotecasAsignadas`; e2e `avisos` | "Cargando las bibliotecas…"; a los 6 s, con un 500 o sin conexión, el mensaje y "Reintentar" | ✅ |
| CA-F01-06.5 | Unitario y E2E | web `administracion`; e2e `avisos` | 401: pide iniciar sesión. 403: sin permiso. En los dos, sin ningún dato | ✅ |
| CA-F01-07.1 | Integración, unitario, E2E, R-02 y R-04 | api `cuentas-demo`; web `cuentas-demo`, `CuentasDemo`; e2e `cuentas`, `avisos` | Se ven las dos cuentas, se entra con cada una y el administrador tiene Central y Norte. En la demo pública, R-02 y R-04 | ✅ |
| CA-F01-07.2 | Integración, unitario y E2E | api `perfil`; web `sesion`; e2e `cuentas` | Nombre y contraseña rechazados con el mensaje literal en las dos cuentas; nada cambia | ✅ |
| CA-F01-07.3 | Integración, unitario, E2E y R-01 | api `cuentas-demo`, `arranque-local`; web `cuentas-demo`, `CuentasDemo`; e2e `avisos` | Sin modo demo se entra, pero la página no muestra los datos; están en el README. En un clon limpio, R-01 | ✅ |
| CA-F01-07.4 | Unitario y E2E | web `PaginaPerfil`, `CuentasDemo`, `cuentas-demo`, `sesion`; e2e `cuentas`, `avisos` | El aviso va antes de los formularios (las dos cuentas); si los datos fallan, no se muestra nada y se puede entrar | ✅ |

### Requisitos no funcionales

| Requisito | Verificación | Evidencia | Resultado |
|---|---|---|---|
| RNF-F01-01 · Contraseñas protegidas | Test y R-10 | CA-RNF-F01-01.1; `perfil` (api): el cambio de contraseña no deja ninguna en las respuestas ni en el log. Algoritmo lento y con sal: revisión del código (R-10) | 🟡 |
| ↳ CA-RNF-F01-01.1 | Integración | `registro` (api): el valor guardado no es la contraseña ni la contiene; no está en las respuestas del registro y de la consulta de la sesión, ni en su log. **Faltan** dos respuestas y el log de cuatro rutas | 🟡 |
| RNF-F01-02 · Sesión protegida | Test y R-02 | CA-RNF-F01-02.1. En la demo, la cookie lleva `__Secure-`, `HttpOnly`, `Secure` y `SameSite=Lax` (R-02) | ✅ |
| ↳ CA-RNF-F01-02.1 | Integración | `sesion` y `montar-auth` (api): cookie `HttpOnly`; ningún token en los cuerpos de registro, inicio de sesión, consulta de la sesión y cambio de contraseña | ✅ |
| RNF-F01-03 · Peticiones desde otros sitios | Test | CA-RNF-F01-03.1; `config` (api): `URL_PUBLICA` solo admite un origen exacto | ✅ |
| ↳ CA-RNF-F01-03.1 | Integración | `sesion` (api): desde otro origen, o sin `Origin` ni `Referer`, se rechaza y el nombre no cambia; desde la web se acepta (control) | ✅ |
| RNF-F01-04 · Autorización en el servidor | Test | CA-RNF-F01-04.1; `administracion` (api): una ruta nueva del módulo nace protegida; `perfil` (api): sin sesión, 401 antes de validar los datos | ✅ |
| ↳ CA-RNF-F01-04.1 | Integración | `administracion` (api): 4 usuarios × 4 bibliotecas; `autorizacion` (api): un cambio de rol o de asignación se aplica en la petición siguiente | ✅ |
| RNF-F01-05 · Logs sin secretos | Test | CA-RNF-F01-05.1; `fallos-bd` y `autorizacion` (api): tampoco con la BD fallando; `datos-iniciales` (api): el script no muestra claves | ✅ |
| ↳ CA-RNF-F01-05.1 | Integración | `registro` y `limite-inicio-sesion` (api): sin contraseña, cookie ni token; el inicio fallido deja un evento con `idPeticion` y sin email | ✅ |
| RNF-F01-06 · Autenticación accesible | Test y R-06 | CA-RNF-F01-06.1 y 06.2; `CampoFormulario` y `Formulario` (web); e2e `accesibilidad`: inicio de sesión solo con teclado; e2e `formularios`: errores en su campo; gestor de contraseñas de Chrome (R-06). **Falta** parte de la revisión | 🟡 |
| ↳ CA-RNF-F01-06.1 | E2E | `accesibilidad`: axe sin infracciones en 19 estados de registro, inicio de sesión, perfil, administración y página no encontrada | ✅ |
| ↳ CA-RNF-F01-06.2 | Unitario y E2E | `accesibilidad`: título propio, foco en el encabezado al navegar y encabezado fuera del tabulador, en todas las páginas; web `navegacion`, `RutaProtegida`, `PaginaNoEncontrada` | ✅ |
| RNF-F01-07 · Envíos de formularios | Test | CA-RNF-F01-07.1 y 07.2; e2e `formularios`: "Enviando…" en un `role="status"`. **Falta** la revisión con lector de pantalla | 🟡 |
| ↳ CA-RNF-F01-07.1 | Unitario y E2E | e2e `formularios`: en registro e inicio de sesión, el mensaje sale a los 15 s y no antes, y el reintento envía los mismos datos; web `sesion`, `peticion`, `envio-unico` | ✅ |
| ↳ CA-RNF-F01-07.2 | Unitario y E2E | e2e `formularios`: Intro dos veces en registro, inicio y cierre de sesión hace una sola petición; web `envio-unico` | ✅ |

## 3. Casos límite (spec §6)

| Caso | Dónde se verifica | Resultado |
|---|---|---|
| Email con mayúsculas o espacios alrededor | CA-F01-01.4, CA-F01-02.1 | ✅ |
| Contraseña en los bordes de longitud | CA-F01-01.2, CA-F01-01.3 | ✅ |
| Contraseña con espacios, acentos o emojis | CA-F01-01.3 (128 y 129 emojis por la API); `cuentas` (compartido), RF-F01-01: espacios, acentos y emojis | ✅ |
| Dos registros simultáneos con el mismo email | `registro` (api), "spec §6 · registro simultáneo": de 5 a la vez, una cuenta y cuatro 409; `esquema` (api): la BD rechaza el email repetido | ✅ |
| Límite de intentos en el borde | CA-F01-02.3, CA-F01-02.4, CA-F01-02.6. En CA-F01-01.8, solo el número de registros, no la hora | 🟡 |
| Dirección IP desconocida | CA-F01-02.3 (C-05): se cuenta solo por email. En la demo la IP se conoce (R-03) | ✅ |
| Intentos simultáneos de inicio de sesión | CA-F01-02.3 (C-06): de 8 a la vez, se comprueban 5 contraseñas | ✅ |
| Muchos usuarios detrás de la misma IP | El bloqueo es por email e IP (CA-F01-02.5). El límite de registros por IP se acepta en la spec | ✅ |
| Cuentas de demo con credenciales públicas | CA-F01-02.5 | ✅ |
| Sesión que caduca mientras se usa la aplicación | CA-F01-05.7 (al guardar en el perfil) y CA-F01-06.5 (al pedir las bibliotecas) | ✅ |
| Cambio de contraseña con varias sesiones abiertas | CA-F01-04.3 | ✅ |
| Biblioteca ajena frente a inexistente | CA-F01-06.2 | ✅ |
| Administrador sin asignaciones | CA-F01-06.3 | ✅ |
| Registro que se completa después de los 15 s | Por partes: CA-RNF-F01-07.1 y CA-F01-01.4. **Falta** el enlace para iniciar sesión | 🟡 |
| Cambio de contraseña que se completa después de los 15 s | Por partes: CA-RNF-F01-07.1, CA-F01-04.3 y CA-F01-05.7. **Falta** la secuencia | 🟡 |
| Consulta de la sesión que coincide con un cambio de contraseña | Sin test: riesgo aceptado (C-17), ver §5 | Aceptado |

## 4. Lectura inversa: test → requisito o decisión

Hay 442 títulos de test en 50 archivos, contando los de F00: 273 citan un CA (225 de F01 y 48 de F00) y 169 no.
**Tests huérfanos: ninguno.** Al ejecutarse son 645 casos (533 de Vitest y 112 de Playwright), porque `test.each` y los
bucles generan varios casos por título.

Tests que no citan un CA (169). Primero, los de F01 (98):

| Traza a | Títulos | Archivo | Qué protegen | Requisito de origen |
|---|---|---|---|---|
| D-F01-01 | 2 | `esquema` (api) | Retoques a mano del esquema de Better Auth | RF-F01-01, RF-F01-03 |
| D-F01-02 | 2 | `esquema` (api) | Rol y `es_demo` por defecto; rol no válido rechazado por la BD | RF-F01-01, RF-F01-07 |
| D-F01-03 | 3 | `registro`, `limite-inicio-sesion` (api) | Campos de más rechazados en registro e inicio de sesión | RF-F01-01, RF-F01-02 |
| D-F01-05 | 2 | `esquema` (api) | Restricción de la tabla de intentos | RF-F01-02 |
| D-F01-06 | 1 | `perfil` (api) | Cuarto cambio de contraseña en 10 s: 429 | RF-F01-04 |
| D-F01-07 | 3 | `ip-cliente` (api) | Una sola forma de leer la IP | RF-F01-01, RF-F01-02 |
| D-F01-10 | 22 | `montar-auth` (11), `rutas-auth` (4), `fallos-bd` (2), `logs` (1), `consola` (2) (api); `errores` (2) (compartido) | Lista cerrada de rutas, traducción de errores, y log y consola sin datos | RNF-F01-05, RNF-F00-07 |
| D-F01-11 | 17 | `datos-iniciales` (10), `config` (3), `bd-temporal` (4) (api) | Datos iniciales repetibles y sin quedar a medias; los tests no tocan la BD de desarrollo | RF-F01-06, RF-F01-07 |
| D-F01-12 | 2 | `navegacion`, `sesion` (web) | Marca de cierre sin `sessionStorage`; un nombre con forma de fecha es texto | RF-F01-03, RF-F01-04 |
| D-F01-13 | 1 | `accesibilidad` (e2e) | Tamaño mínimo de 24 × 24 px | RNF-F01-06 |
| D-F01-14 | 1 | `cuentas` (compartido) | Contrato de las cuentas de demo | RF-F01-07 |
| D-F01-15 | 1 | `errores` (compartido) | Códigos de error de F01 | RNF-F00-07 |
| D-F01-16 | 9 | `preparar-bd-e2e` (8) (api); `cuentas` (1) (e2e) | Solo se borra la BD de los E2E; la API simulada responde como la real | Todos los RF probados en E2E |
| RF-F01-01 | 4 | `esquema` (api); `validacion` (web); `cuentas` (2) (compartido) | Email único en la BD, recorte de espacios y longitud por caracteres | El propio RF |
| RF-F01-04 | 1 | `cuentas` (compartido) | La contraseña actual es obligatoria | El propio RF |
| RF-F01-05 | 1 | `sesion` (web) | Un rol desconocido es un error, no una sesión | El propio RF |
| RF-F01-06 | 8 | `esquema` (6) (api); `administracion`, `cuentas` (compartido) | Restricciones de `biblioteca` y `asignacion`; contratos | El propio RF |
| RNF-F01-01 | 1 | `perfil` (api) | Contraseñas fuera de las respuestas y del log al cambiarlas | El propio RNF |
| RNF-F01-03 | 2 | `config` (api) | `URL_PUBLICA` es un origen exacto | El propio RNF |
| RNF-F01-04 | 3 | `perfil`, `administracion` (api); `navegacion` (web) | Primero la sesión, después el rol; ruta nueva protegida | El propio RNF |
| RNF-F01-05 | 4 | `fallos-bd`, `autorizacion`, `datos-iniciales` (2) (api) | Log y salida sin datos cuando algo falla | El propio RNF |
| RNF-F01-06 | 5 | `CampoFormulario` (3), `Formulario` (web); `accesibilidad` (e2e) | Etiquetas, errores asociados, gestor de contraseñas y teclado | El propio RNF |
| Spec §6 (sin ID en el título) | 1 | `registro` (api) | Registro simultáneo con el mismo email | RF-F01-01, D-F01-10 |
| CA-F01-02.2 y CA-F01-02.3 (ID al ejecutarse) | 1 | `sesion` (web) | El título es una plantilla: `%s: un %i muestra su mensaje…` | RF-F01-02 |
| CA-F01-07.3 y CA-F01-07.4 (ID al ejecutarse) | 1 | `avisos` (e2e) | El título es una plantilla: `${nombre}, no muestra nada…` | RF-F01-07 |

Y los de F00 (71), con sus números actuales:

| Traza a | Títulos | Archivo | Requisito de origen |
|---|---|---|---|
| D-F00-06 | 1 | `migrar` (api) | RNF-F00-06 |
| D-F00-18 | 2 | `salud` (api) | RF-F00-01 |
| D-F00-21 | 5 | `web` (api) | RNF-F00-04 |
| D-F00-23 | 17 | `comprobar` (5), `migrar` (7), `datos-iniciales` (3), `arranque-local` (2, uno cita también D-F01-11) (api) | RNF-F00-01 |
| RF-F00-01 | 7 | `salud` (compartido) | El propio RF |
| RNF-F00-01 | 2 | `arranque-local` (api) | El propio RNF |
| RNF-F00-04 | 1 | `web` (api) | El propio RNF |
| RNF-F00-05 | 15 | `config` (api) | El propio RNF |
| RNF-F00-06 | 16 | `app` (4), `logs` (12) (api) | El propio RNF |
| RNF-F00-07 | 3 | `app` (1) (api); `errores` (2) (compartido) | El propio RNF |
| RNF-F00-09 | 2 | `pagina-inicio` (e2e) | El propio RNF |

## 5. Parciales y limitaciones

### Parciales

| Punto | Qué está probado y qué no |
|---|---|
| CA-F01-01.8 | Probado: el décimo intento se procesa y el undécimo se rechaza. No probado: que los intentos se cuenten durante **una hora**. Está configurado así (`VENTANA_REGISTROS_S` en `auth.ts`), pero con una ventana más corta los tests seguirían en verde |
| CA-F01-03.5 | Dice "en cualquier página". De las cinco en las que se puede cerrar la sesión, se prueban dos (ver "Conjuntos enumerados"). El botón es el mismo componente en todas |
| CA-F01-04.6 | Probado: el mensaje aparece dentro de un `role="status"` que ya existía, la condición para que se anuncie. No probado: que un lector de pantalla lo lea |
| CA-F01-05.6 | Dice "cualquier usuario". Se prueba sin sesión; faltan el estudiante y el administrador |
| CA-RNF-F01-01.1 | Dice "ninguna respuesta" y "ningún log". Faltan las respuestas correctas del inicio de sesión y del cambio de nombre, y el log de cuatro rutas (ver "Conjuntos enumerados") |
| RNF-F01-01 | Parcial solo por CA-RNF-F01-01.1. El algoritmo está revisado (R-10) |
| RNF-F01-06 | Probado: etiquetas, errores asociados a su campo, inicio de sesión solo con teclado y gestor de contraseñas de Chrome. No probado: registro y perfil completos solo con teclado, pegar la contraseña, y que un lector de pantalla anuncie los errores |
| RNF-F01-07 | Probado: los 15 s, el reintento, una sola petición y "Enviando…" en un `role="status"`. No probado: que un lector de pantalla lo lea |
| Registro que se completa después de los 15 s (spec §6) | Probado: el mensaje a los 15 s, el reintento con los mismos datos y el aviso de email repetido. No probado: que el enlace del registro al inicio de sesión conserve la página pedida. Solo se prueba en el otro sentido |
| Cambio de contraseña que se completa después de los 15 s (spec §6) | Probado por separado: el límite de 15 s de los envíos, que las sesiones anteriores dejan de valer y que guardar sin sesión pide iniciarla. No probado: la secuencia completa |

### Conjuntos enumerados

| Criterio | Conjunto | Probados | Faltan |
|---|---|---|---|
| CA-F01-03.5 | Páginas en las que se puede cerrar la sesión: inicio, perfil, administración, "No tienes permiso" y página no encontrada. Registro e inicio de sesión no cuentan: con sesión, redirigen | Inicio y perfil | Administración, "No tienes permiso" y página no encontrada |
| CA-F01-05.1 | Perfil y administración | Los dos | Ninguno |
| CA-F01-05.3 | Estudiante y administrador | Los dos | Ninguno |
| CA-F01-05.6 | Visitante, estudiante y administrador | Visitante | Estudiante y administrador |
| CA-RNF-F01-01.1, respuestas | Las 6 rutas de `/api/auth` y las 2 de administración. No cuentan la de salud, que no trata cuentas, ni la de cuentas de demo, que muestra a propósito las claves de demo (CA-F01-07.1) | Registro, consulta de la sesión y cambio de contraseña (se busca la contraseña); cierre de sesión y las 2 de administración (se compara el cuerpo entero) | Inicio de sesión y cambio de nombre, en su respuesta correcta |
| CA-RNF-F01-01.1, logs | Las mismas 8 rutas | Registro, consulta de la sesión, inicio de sesión y cambio de contraseña | Cierre de sesión, cambio de nombre y las 2 de administración. Sus peticiones no llevan la contraseña |
| CA-RNF-F01-02.1 | Registro, inicio de sesión, consulta de la sesión y cambio de contraseña | Los cuatro | Ninguno |
| CA-RNF-F01-04.1 | Visitante, estudiante, administrador con la biblioteca y administrador sin ella | Los cuatro | Ninguno |
| CA-RNF-F01-06.1 | Registro, inicio de sesión, perfil y administración | Los cuatro, en varios estados | Ninguno |
| CA-RNF-F01-06.2 | Inicio, registro, inicio de sesión, perfil, administración y página no encontrada | Los seis; perfil y administración, también sin conexión, y administración, sin permiso | Ninguno |
| CA-RNF-F01-07.2 | Registro, inicio y cierre de sesión | Los tres | Ninguno |

### Limitaciones y riesgos aceptados

| Punto | Tipo | Qué ocurre |
|---|---|---|
| CA-F01-04.2 | Parcial en E2E | El nombre vacío no se envía desde el perfil en ningún test de su recorrido E2E. Lo prueban la integración y los unitarios, así que el criterio está completo |
| CA-F01-05.7 | Limitación | El criterio habla de "una página privada" y el E2E usa el perfil. No se prueba con la administración |
| Carrera del cambio de contraseña (CA-F01-04.3) | Riesgo aceptado | C-17, plan §10. Una consulta de la sesión que coincide con el cambio puede hacer que una pestaña pida iniciar sesión por error (caso A) o que todas las del navegador pierdan la sesión (caso B). Se entra con la contraseña nueva. Se revisa en M10 |
| Registro no atómico | Riesgo aceptado | Plan §10. Si la BD falla entre las dos escrituras, queda una cuenta sin contraseña con la que no se puede entrar. Se revisa en M10 |
| Límite del cambio de contraseña | Limitación | 3 peticiones por 10 s y por IP: la cuarta recibe 429 aunque sea correcta (D-F01-06). Con una sesión robada se pueden probar unas 1.000 contraseñas por hora: riesgo aceptado (plan §10), se revisa en M10 |
| Ventana fija del límite de inicio de sesión | Riesgo aceptado | Entre dos ventanas seguidas caben hasta 8 fallos sin bloqueo (C-04) |
| Sin IP conocida | Riesgo aceptado | El límite de inicio de sesión cuenta solo por email (C-05). Se prueba con el módulo, no con una petición a la API |
| `cf-connecting-ip` | Limitación | Render no documenta esta cabecera. Si cambiara su proxy, volvería a salir en el log el aviso de IP desconocida (plan §10) |
| Contraseñas de demo públicas | Riesgo aceptado | Las cuentas no se pueden modificar y solo ven datos de demo (plan §10) |
| Cambio de una clave de demo | Riesgo aceptado | Durante el despliegue, la demo muestra unos minutos la clave antigua, que ya no funciona (plan §10) |
| Navegador con las cookies bloqueadas | Limitación | El formulario se queda en "Enviando…" |
| Pantalla de error inesperado | Limitación | Es la de React Router, en inglés |
| axe | Limitación | Solo detecta la parte automatizable de WCAG 2.2 AA |
| Página congelada | Sin dato | Al volver con Atrás se pide iniciar sesión (R-05), pero no se anotó si el perfil llega a verse un instante |
| Esperas, fallos, foco y axe en E2E | Limitación | Usan la API simulada (D-F01-16). Un test compara los campos de sus respuestas de Better Auth con los de la API real |

## 6. Desviaciones encontradas

### De código

| Desviación | Afecta a | Corrección | Estado |
|---|---|---|---|
| Better Auth devolvía el identificador de sesión también en el cuerpo de las respuestas | RNF-F01-02 | C-07 en la spec v0.5; la API lo quita de todas las respuestas (`dfecf91`) | ✅ |
| Algunos errores escribían datos personales en la consola y en el log | RNF-F01-01, RNF-F01-05 | Los errores salen sin sus datos, y un test que escribe en la consola falla (`bd4d9ff`) | ✅ |
| Un registro que fallaba en la BD respondía 422 en lugar de 500 | RF-F01-01 | Responde el 500 uniforme (`bd4d9ff`) | ✅ |
| Con la BD fallando, el cierre de sesión respondía bien sin haber borrado la sesión | CA-F01-03.1, CA-F01-03.6 | Responde 500 y no toca la cookie (`154c25d`) | ✅ |
| El build de Render falló con `EROFS`: Render ya no permite sustituir su pnpm | RNF-F00-03 | pnpm se instala en una carpeta del proyecto. El cambio está en la configuración de Render; D-F00-25 lo documenta (`7415b80`) | ✅ |

### De documentación

| Desviación | Afecta a | Corrección | Estado |
|---|---|---|---|
| `tasks.md` (T-F01-16) da CA-F01-07.4 por parcial en E2E. Los E2E ya cubren el aviso y los fallos | Trazabilidad | Ninguna: manda lo leído en los tests | Anotada |
| F01 ha dejado desactualizadas algunas filas de `specs/000-esqueleto/traceability.md` | Trazabilidad de F00 | Ninguna en esta tarea | Pendiente de decisión del propietario |

## 7. Registro de revisiones

| ID | Fecha | Qué se comprobó | Quién | Resultado |
|---|---|---|---|---|
| R-01 | 2026-12-23 | Clon limpio desde GitHub (`387a6d1`) siguiendo solo el README: sin dudas; "Sistema operativo" y "Versión local"; entran las dos cuentas de demo y el administrador ve Central y Norte | Propietario | Correcto |
| R-02 | 2026-12-24 | Render (T-F01-14): variables creadas y ninguna de las prohibidas; migraciones y datos iniciales aplicados en Neon desde el build, tras corregir el fallo `EROFS`; entran las dos cuentas de demo y el administrador ve Central y Norte; cookie con `__Secure-`, `HttpOnly`, `Secure` y `SameSite=Lax` | Propietario | Correcto |
| R-03 | 2026-12-24 | IP del cliente en la demo (Q-F01-01, plan §3). Con `x-forwarded-for`, la API no conoce la IP. Con `cf-connecting-ip` y un email bloqueado: `X-Forwarded-For`, `True-Client-IP` o `X-Real-IP` falsas siguen en 429; una `CF-Connecting-IP` falsa recibe 403; otra conexión real tiene su propio contador (401) | Propietario | Correcto |
| R-04 | 2026-12-24 | En la demo pública, la página de inicio de sesión muestra las dos cuentas de demo con sus claves de Render (durante T-F01-14; no se anotó en `tasks.md`) | Propietario | Correcto |
| R-05 | 2026-12-24 | Página congelada en Chrome: tras cerrar la sesión en otra pestaña y volver con Atrás, pide iniciar sesión. No se anotó si el perfil llega a verse un instante | Propietario | Correcto, con un dato sin anotar |
| R-06 | 2026-12-24 | Gestor de contraseñas de Chrome, con una cuenta guardada: ofrece guardar al registrarse, rellena al iniciar sesión y ofrece actualizar al cambiar la contraseña | Propietario | Correcto |
| R-07 | 2026-12-24 | Despliegue de `main` (T-F01-15): pull request #3 fusionado (`6715ac7`), CI #64 en verde y `/api/salud` con `ok` y versión `6715ac7`. Recorrido en la demo: registro, cambio de nombre, `/administracion` como estudiante y sin sesión, las dos cuentas de demo, y cierre de sesión tres veces: con la cuenta nueva y con las dos de demo | Propietario | Correcto |
| R-08 | 2026-12-22 | La ordenación `es-x-icu` existe en Neon (T-F01-08) | Propietario | Correcto |
| R-09 | 2026-12-24 | Lectura de los tests frente al texto de cada criterio, para esta matriz | Claude Code | 5 criterios parciales (§5) |
| R-10 | 2026-12-24 | Algoritmo de las contraseñas (RNF-F01-01). `crearAuth` (`apps/api/src/auth/auth.ts`) no define `emailAndPassword.password`, así que Better Auth 1.7.31 usa el suyo (`dist/context/create-context.mjs`). `hashPassword` (`@better-auth/utils` 0.5.3, `dist/password.node.mjs`) aplica scrypt de `node:crypto` (N = 16384, r = 16, p = 1, 64 bytes) con una sal aleatoria de 16 bytes por contraseña, y guarda `sal:clave`. Lo usan los cuatro caminos por los que se guarda una contraseña: el registro (`sign-up.mjs`), el cambio de contraseña (`update-user.mjs`) y, en `apps/api/src/bd/datos-iniciales.ts`, la creación de las cuentas de demo (`crearCuentaDemo` llama a `auth.api.signUpEmail`, el mismo registro) y el cambio de su clave (`actualizarClaveDemo` escribe en `account` el resultado de `password.hash`, tomado del contexto de la misma `crearAuth`). scrypt es un algoritmo para contraseñas, lento y con sal | Claude Code | Correcto |

**Sin hacer:** revisión con lector de pantalla, y uso completo solo con teclado del registro y del perfil (RNF-F01-06,
RNF-F01-07).

## 8. Cómo repetir la búsqueda

En Git Bash, desde la raíz. Una línea por título de test, con los ID que cita o `SIN-ID`. A diferencia de la búsqueda de
F00, incluye los `.test.tsx`, `it.each<…>` y `test.fails`:

```bash
git ls-files '*.test.ts' '*.test.tsx' '*.spec.ts' | xargs perl -0777 -ne '
  while (/^[ \t]*(?:test|it)(?!\.describe)(?:\.\w+)*(?:<.*?>)?(?:\((?:(?!^\s*(?:test|it)\b).)*?\))??\(\s*(["\x27`])(.*?)\1\s*,/gms) {
    my $t = $2; $t =~ s/\s+/ /g;
    my @ids = $t =~ /\b(?:CA-RNF|CA|RNF|RF|D)-F\d\d-\d\d(?:\.\d+)?/g;
    print join(" ", @ids) || "SIN-ID", "\t$ARGV\t$t\n"
  }' | sort
```

Salen tres `SIN-ID`, explicados en §4: el del registro simultáneo y dos plantillas que reciben su ID al ejecutarse.

Control de que no se escapa ningún título (debe dar el mismo número de líneas, 442):

```bash
git ls-files '*.test.ts' '*.test.tsx' '*.spec.ts' | xargs grep -hE '^[[:space:]]*(test|it)(\.[a-zA-Z]+)*[(<]' | grep -vcE '^[[:space:]]*test\.describe'
```

Criterios definidos en la spec (52):

```bash
grep -oE '^- \*\*CA-[A-Z0-9.-]+' specs/001-cuentas-y-roles/spec.md | sed 's/^- \*\*//' | sort -u
```

Criterios con fila propia en §2 (debe dar la misma lista):

```bash
awk '/^## 2\./{p=1} /^## 3\./{p=0} p' specs/001-cuentas-y-roles/traceability.md | grep -oE '^\| (↳ )?CA-(RNF-)?F01-[0-9.]+ \|' | grep -oE 'CA-[A-Z0-9.-]+' | sort
```

La búsqueda demuestra que cada ID está citado, no que el test compruebe lo que dice el criterio. Para eso se ha leído
cada test frente a su criterio.
