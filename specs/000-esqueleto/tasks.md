# F00 · Esqueleto andante — Tareas

> Estado: **v0.1** · Fecha: 2026-12-16 · Deriva de: `spec.md` v0.3 y `plan.md` v0.16
> Reglas: una tarea = un commit · cada tarea deja el repositorio en verde (tipos, lint y tests)
> · ninguna tarea introduce decisiones de diseño nuevas (si aparece una, se vuelve a `plan.md`).
> **Responsable:** 🤖 Claude Code (tú revisas) · 🧑 Tú, a mano (Claude no puede hacerlo: cuentas, paneles web).

## Resumen y orden

| Tarea | Título | Resp. | Depende de | Requisitos | Estado |
|---|---|---|---|---|---|
| T-F00-01 | Monorepo y herramientas de calidad | 🤖 | — | RNF-F00-01, RNF-F00-02 | ✅ |
| T-F00-02 | Contrato compartido `RespuestaSalud` | 🤖 | 01 | RF-F00-01 | ✅ |
| T-F00-03 | Configuración de la API y versión | 🤖 | 01 | RNF-F00-05, CA-F00-01.4 | ✅ |
| T-F00-04 | Crear el proyecto de Neon | 🧑 | — | RNF-F00-03, D-F00-08 | ✅ |
| T-F00-05 | PostgreSQL local y migraciones | 🤖 | 03, 04 | RNF-F00-01, RNF-F00-08 | ✅ |
| T-F00-06 | App Fastify: logs y errores uniformes | 🤖 | 03 | RNF-F00-04, RNF-F00-06, RNF-F00-07 | ✅ |
| T-F00-07 | Consulta de salud | 🤖 | 02, 05, 06 | RF-F00-01 | ✅ |
| T-F00-08 | Web: página de inicio | 🤖 | 02 | RF-F00-02, RF-F00-03, RNF-F00-09 | ✅ |
| T-F00-09 | Servir la web desde la API (mismo origen) | 🤖 | 06, 08 | RNF-F00-04 | ✅ |
| T-F00-10 | Tests E2E y de accesibilidad | 🤖 | 07, 09 | RF-F00-02, RF-F00-03, RNF-F00-04, RNF-F00-09 | ✅ |
| T-F00-11 | README de arranque | 🤖 + 🧑 | 05, 09 | RNF-F00-01 | ✅ |
| T-F00-12 | Integración continua | 🤖 | 10 | RNF-F00-02 | ✅ |
| T-F00-13 | Proteger `main` | 🧑 | 12 | RNF-F00-10 | ✅ |
| T-F00-14 | Servicio web en Render | 🧑 | 04, 12 | RNF-F00-03, RNF-F00-08 | ✅ |
| T-F00-15 | Fusionar y verificar el primer despliegue | 🧑 | 11, 13, 14 | RNF-F00-03, RNF-F00-08, RF-F00-01..03 | ✅ |
| T-F00-16 | Matriz de trazabilidad y cierre | 🧑 + 🤖 | 15 | Todos | ✅ |

```mermaid
graph LR
  T01 --> T02 & T03
  T03 --> T05 & T06
  T04 --> T05
  T02 & T05 & T06 --> T07
  T02 --> T08
  T06 & T08 --> T09
  T07 & T09 --> T10
  T05 & T09 --> T11
  T10 --> T12 --> T13
  T04 & T12 --> T14
  T11 & T13 & T14 --> T15 --> T16
```

---

## Detalle

### T-F00-01 · Monorepo y herramientas de calidad · 🤖 · técnica
- **Requisitos:** RNF-F00-01, RNF-F00-02 · **Plan:** §2, D-F00-01, D-F00-02
- **Alcance:** `package.json` raíz (con `packageManager`), `pnpm-workspace.yaml`, `.node-version` (26),
  `tsconfig.base.json` estricto, `.gitignore` (incluye `.env`, `node_modules`, `dist`), ESLint + Prettier,
  scripts raíz `tipos`, `lint`, `test`, `build` (aunque aún no haya paquetes que los usen).
- **Fuera:** cualquier código de `apps/` o `packages/`.
- **Hecho cuando:** `pnpm install`, `pnpm tipos` y `pnpm lint` terminan sin errores.
- **Commit:** `chore: inicializar monorepo con pnpm, TypeScript, ESLint y Prettier`

### T-F00-02 · Contrato compartido `RespuestaSalud` · 🤖 · RF
- **Requisitos:** RF-F00-01 · **Plan:** §4, `packages/compartido/src/salud.ts`
- **Alcance:** paquete `compartido` con el esquema Zod `RespuestaSalud` (`estado`: `ok`|`degradado`,
  `bd`: `ok`|`error`, `version`: texto) y su tipo TypeScript; tests unitarios del esquema (acepta los
  dos cuerpos válidos del contrato; rechaza estados desconocidos y campos de más).
- **Hecho cuando:** los tests pasan y el paquete se puede importar desde otro workspace.
- **Commit:** `feat: añadir contrato compartido de la consulta de salud`

### T-F00-03 · Configuración de la API y versión · 🤖 · RNF
- **Requisitos:** RNF-F00-05, CA-RNF-F00-05.1, CA-F00-01.4 · **Plan:** §5, D-F00-09
- **Alcance:** esqueleto de `apps/api`; `config.ts` que valida las variables de §5 con Zod;
  función que calcula la versión (`RENDER_GIT_COMMIT` → 7 caracteres; si no existe → `local`);
  `.env.example` en la raíz con todas las variables y valores de desarrollo sin secretos.
- **Tests:** CA-RNF-F00-05.1 (sin `DATABASE_URL` → error que nombra la variable y no imprime valores);
  CA-F00-01.4 en unitario (con y sin `RENDER_GIT_COMMIT`).
- **Hecho cuando:** tests en verde; `.env.example` cubre todas las variables de §5.
- **Commit:** `feat: validar configuración de la API y calcular la versión`

### T-F00-04 · Crear el proyecto de Neon · 🧑 · técnica
- **Requisitos:** RNF-F00-03 (demo), D-F00-08 · **Plan:** §9
- **Pasos:** en Neon, crear el proyecto `sitiolibre` en la región **Frankfurt**; anotar la **versión mayor
  de PostgreSQL** (la necesita T-F00-05); copiar la cadena de conexión y guardarla **solo** en un lugar
  seguro (gestor de contraseñas). Nunca en el repo ni en el chat.
- **Hecho cuando:** el proyecto existe y conoces su versión de PostgreSQL.
- **Commit:** ninguno.

### T-F00-05 · PostgreSQL local y migraciones · 🤖 · técnica
- **Requisitos:** RNF-F00-01, RNF-F00-08 · **Plan:** §7, D-F00-05, D-F00-08, D-F00-11, D-F00-13, D-F00-14
- **Alcance:** `docker-compose.yml` (PostgreSQL con la versión de T-F00-04, volumen con nombre, comprobación
  de salud del contenedor); `drizzle.config.ts`; migración base vacía; scripts `bd:generar` y `bd:migrar`;
  `bd/esquema.ts` (vacío) y `bd/conexion.ts` con el tiempo de conexión de D-F00-05; carga de `.env` según D-F00-13.
- **Hecho cuando:** con `docker compose up -d` y `pnpm --filter api bd:migrar`, la migración se aplica sin
  errores, y ejecutarla dos veces no falla (no hay nada pendiente la segunda vez).
- **Commit:** `feat: añadir PostgreSQL local con Docker y migraciones con Drizzle`

### T-F00-06 · App Fastify: logs y errores uniformes · 🤖 · RNF
- **Requisitos:** RNF-F00-04 (parte API), RNF-F00-06, RNF-F00-07 · **Plan:** §4, D-F00-04, D-F00-06
- **Alcance:** `app.ts` (`construirApp(config)`) y `servidor.ts`; logger con identificador de petición y
  ocultación de `authorization`/`cookie`; `plugins/errores.ts` con el formato uniforme y el 404 de `/api`.
- **Tests:** CA-RNF-F00-04.2, CA-RNF-F00-06.1, CA-RNF-F00-07.1 (con una ruta que lanza error registrada solo en el test).
- **Hecho cuando:** tests en verde; `pnpm --filter api dev` arranca y `GET /api/no-existe` devuelve el 404 uniforme.
- **Commit:** `feat: crear app Fastify con logs estructurados y errores uniformes`

### T-F00-07 · Consulta de salud · 🤖 · RF
- **Requisitos:** RF-F00-01 (CA-F00-01.1 a 01.4) · **Plan:** §4, `modulos/salud/`, D-F00-05
- **Alcance:** `servicio.ts` (`comprobarSalud()` con consulta a la BD limitada a 2 s) y `ruta.ts` (`GET /api/salud`).
- **Tests (integración, PostgreSQL real):** CA-F00-01.1; CA-F00-01.2 con una BD inaccesible y comprobando
  que la respuesta tarda < 5 s; CA-F00-01.3 (el cuerpo no contiene la cadena de conexión, el host ni texto
  de error) en ambos casos; CA-F00-01.4 (la respuesta incluye la versión).
- **Hecho cuando:** tests en verde y la respuesta cumple el esquema de T-F00-02.
- **Notas de T-F00-05:** usar `crearConexionBd` y cerrar el `pool` al parar la app. Cuando una consulta falla, Drizzle envuelve el error como `Failed query: <sql>`: ese texto solo puede ir al log, **nunca** a la respuesta (CA-F00-01.3).
- **Notas de T-F00-06:** registrar la ruta sobre `construirApp`; la conexión a la BD se crea en ella (o se recibe) y se cierra en `onClose` (`servidor.ts` ya llama a `app.close()` con SIGINT/SIGTERM). El `503` se construye **explícitamente**: una excepción no controlada acabaría como `500 ERROR_INTERNO`. Los tests pueden usar `opciones.destinoLog` para comprobar que el texto `Failed query` aparece en el log y no en el cuerpo.
- **Commit:** `feat: añadir consulta de salud del sistema`

### T-F00-08 · Web: página de inicio · 🤖 · RF
- **Requisitos:** RF-F00-02, RF-F00-03, RNF-F00-09 · **Plan:** §6
- **Alcance:** `apps/web` con Vite + React + TypeScript; proxy `/api` → `localhost:3000`; `index.html` con
  `lang="es"` y título; `servicios/salud.ts` (límite 6 s, valida con `RespuestaSalud`); `PaginaInicio.tsx`
  con los cuatro estados y textos exactos de §6, el estado en `role="status"`.
- **Tests (unitarios, Vitest en `apps/web`, entorno node, `fetch` sustituido):** combinaciones válidas (`200`+`ok`, `503`+`degradado`) e inválidas de código y cuerpo (D-F00-19); error de red; límite de 6 s con temporizadores simulados (a 5999 ms sigue esperando; a 6000 ms → sin conexión).
- **Hecho cuando:** con BD y API en marcha, `pnpm dev` muestra "Sistema operativo" y "Versión local";
  al parar la API, al recargar se ve "No se puede conectar con el servidor". Tests unitarios de `obtenerSalud()` en verde (los E2E llegan en T-F00-10).
- **Commit:** `feat: crear página de inicio con el estado del sistema`

### T-F00-09 · Servir la web desde la API · 🤖 · RNF
- **Requisitos:** RNF-F00-04 · **Plan:** D-F00-07, `plugins/web.ts`
- **Alcance:** la API sirve `apps/web/dist` y devuelve `index.html` en cualquier `GET` fuera de `/api` que no
  sea un archivo (los `/assets/...` inexistentes responden el 404 uniforme, D-F00-21); script `start` de la API (TypeScript nativo, D-F00-20; `pnpm build` ya compila la web).
- **Tests (integración):** `GET /ruta-interna-de-prueba` → `200` con el HTML de la app;
  `GET /api/no-existe` sigue devolviendo el 404 uniforme (no el HTML).
- **Hecho cuando:** tras `pnpm build` y `pnpm --filter api start`, `http://localhost:3000` muestra la página
  de inicio y recargar en una ruta interna también.
- **Notas de T-F00-06:** el cambio se hace en `setNotFoundHandler` de `plugins/errores.ts` (`GET` fuera de `/api` → `index.html`, D-F00-16); CA-RNF-F00-04.2 debe seguir en verde. Al decidir Q-F00-02: `servidor.ts` resuelve el `.env` con `import.meta.dirname` + `../../../.env`; si `start` usa código compilado, comprobar que esa ruta sigue apuntando a la raíz del repo.
- **Notas de T-F00-08:** `pnpm build` ya compila la web en `apps/web/dist` (ignorada por git); falta la parte de la API.
- **Commit:** `feat: servir la web desde la API en el mismo origen`

### T-F00-10 · Tests E2E y de accesibilidad · 🤖 · RF/RNF
- **Requisitos:** CA-F00-02.1 a 02.4, CA-F00-03.1, CA-F00-03.2, CA-RNF-F00-04.1, RNF-F00-09 · **Plan:** §10, D-F00-03
- **Alcance:** Playwright + `@axe-core/playwright` en `e2e/`, contra la app compilada servida por la API;
  script `e2e`. Estados degradado y sin API mediante interceptación de `/api/salud` en el navegador.
  Cada test lleva en su nombre el ID del criterio.
- **Hecho cuando:** `pnpm e2e` en verde en local, con axe sin infracciones.
- **Notas de T-F00-06:** fuera de `NODE_ENV=production` la API escucha solo en `localhost` (D-F00-17): Playwright (y CI en T-F00-12) debe usar `http://localhost:3100 (D-F00-22)`.
- **Notas de T-F00-08:** sin test automático hasta aquí: los textos en pantalla de CA-F00-02.1 a 02.3, CA-F00-02.4, CA-F00-03.1, CA-F00-03.2 y RNF-F00-09 (solo hubo verificación manual). La API caída se simula por interceptación de `/api/salud` (D-F00-22). La versión está fuera de `role="status"` a propósito: se anuncia el estado, no la versión. Las comprobaciones de accesibilidad, en el navegador limpio de Playwright: las extensiones del navegador inyectan elementos en el DOM.
- **Notas de T-F00-09:** ejecutar `pnpm build` **antes** de arrancar la API para los E2E: fuera de producción la API arranca aunque falte la web y los E2E fallarían con un 404. `HEAD` en rutas internas responde 404 (D-F00-21 solo da la web a los `GET`), sin test propio.
- **Commit:** `test: añadir tests E2E y de accesibilidad de la página de inicio`

### T-F00-11 · README de arranque · 🤖 + 🧑 · RNF
- **Requisitos:** RNF-F00-01 · **Plan:** §2, §7, D-F00-23
- **Alcance (🤖):** `README.md` mínimo: requisitos (Node 26, pnpm, Docker), arranque en ≤ 3 comandos tras
  clonar y copiar `.env.example`, tabla de scripts, nota sobre la primera visita lenta en la demo.
  (El README de portfolio completo llega en M12.) Además, script `bd:comprobar` con sus tests y `dev` de la raíz con
  comprobación y migraciones (D-F00-23). En problemas frecuentes, también Docker Desktop sin abrir.
- **Verificación (🧑):** clonar el repo en otra carpeta y seguir el README al pie de la letra.
- **Notas de T-F00-05:** `README.md` ya existe (lo creó GitHub): se modifica, no se crea. Incluir un apartado de problemas frecuentes: el puerto 5432 debe estar libre (un PostgreSQL instalado en el sistema lo ocupa) y el arranque de la BD es `docker compose up -d --wait`.
- **Notas de T-F00-08:** `pnpm dev` arranca la API y la web a la vez (la web en `http://localhost:5173`).
- **Notas de T-F00-09:** para ver la app compilada en local: `pnpm build` y `pnpm --filter api start` (`http://localhost:3000`). Si se recompila la web, hay que reiniciar la API.
- **Notas de T-F00-10:** documentar `pnpm e2e` y la instalación de Chromium, una sola vez: `pnpm --filter e2e exec playwright install chromium`. En Windows, al terminar los E2E pueden aparecer líneas `[WebServer] … Command failed`: es Playwright parando la API y el resultado sigue siendo correcto.
- **Hecho cuando:** el clon limpio arranca siguiendo solo el README.
- **Commit:** `feat: aplicar migraciones en pnpm dev y documentar el arranque`

### T-F00-12 · Integración continua · 🤖 · RNF
- **Requisitos:** RNF-F00-02 · **Plan:** §8, D-F00-24
- **Alcance:** `.github/workflows/ci.yml` con el job `verificar` tal como lo describen §8 y D-F00-24; `forbidOnly` en CI en
  `e2e/playwright.config.ts`.
- **Hecho cuando:** tras el push, el check `verificar` aparece **en verde** en GitHub para el último commit
  de la rama.
- **Notas de T-F00-07:** los tests de integración usan la URL fija `postgres://sitiolibre:sitiolibre@localhost:5432/sitiolibre` (no leen `DATABASE_URL`, D-F00-18): el servicio `postgres` de CI debe usar esas credenciales, esa base de datos y el puerto 5432, y el job debe esperar a que esté listo antes de `pnpm test`.
- **Notas de T-F00-09:** en el job, `pnpm test` va antes de `pnpm build` (los tests no necesitan `dist`), y `pnpm build` antes de arrancar la API para los E2E.
- **Notas de T-F00-10:** el job no arranca la API: lo hace `pnpm e2e` (D-F00-22), que además compila la web, así que el `pnpm build` previo de §8 sobra para los E2E (decidir si se mantiene). En Ubuntu, instalar Chromium con `--with-deps`. Los E2E usan la misma URL fija de PostgreSQL que los tests de integración.
- **Notas de T-F00-11:** `pnpm test` y `pnpm e2e` no aplican migraciones (solo `pnpm dev`, D-F00-23). Hoy da igual porque la única migración está vacía, pero desde F01 el job debe migrar **antes** de `pnpm test` (§8 lo hace después: ajustarlo). Los tests de `bd:comprobar` también usan el PostgreSQL de `localhost:5432` con las credenciales fijas.
- **Commit:** `ci: añadir workflow de verificación`

### T-F00-13 · Proteger `main` · 🧑 · RNF
- **Requisitos:** RNF-F00-10 · **Plan:** §9
- **Pasos:** en GitHub → Settings → Rules → Rulesets, crear una regla para `main`: exigir pull request,
  exigir el check `verificar`, bloquear force push y borrado, **sin excepciones** (bypass list vacía).
- **Notas de T-F00-12:** el check se llama `verificar`; ya se ha ejecutado, así que GitHub lo ofrecerá en la lista de checks.
- **Hecho cuando:** un `git push` directo a `main` es rechazado.
- **Resultado (2026-12-19):** ruleset `proteger-main` activo, sin excepciones (PR obligatorio con 0 aprobaciones, check `verificar` de GitHub Actions, sin borrado ni force push). Un push directo a `main` fue rechazado con `GH013` nombrando el PR obligatorio y el check `verificar`.
- **Commit:** ninguno.

### T-F00-14 · Servicio web en Render · 🧑 · RNF
- **Requisitos:** RNF-F00-03, RNF-F00-08 · **Plan:** §9, D-F00-25
- **Pasos:** crear el servicio web gratuito `sitiolibre` (Frankfurt, rama `main`) con los ajustes de la tabla
  de §9; añadir `DATABASE_URL` de Neon como variable secreta (y **no** `NODE_ENV`: va en el start command, D-F00-25);
  Auto-Deploy en **After CI Checks Pass**; health check `/api/salud`.
- **Notas de T-F00-06:** `NODE_ENV=production` es imprescindible: sin ella la API escucha solo en `localhost` y Render no puede llegar a ella (D-F00-17). Desde D-F00-25 se fija en el start command.
- **Notas de T-F00-08:** `vite` y `@vitejs/plugin-react` son `devDependencies` de `apps/web`: si el build de Render las omite (Q-F00-03), también fallará la compilación de la web.
- **Notas de T-F00-09:** si el build de Render no genera la web, la API no arranca en producción (código 1, D-F00-21) y sigue en servicio la versión anterior.
- **Hecho cuando:** el servicio está configurado (el primer despliegue llegará al fusionar en T-F00-15).
- **Resultado (2026-12-19):** servicio `sitiolibre` (Frankfurt, Free) en `https://sitiolibre.onrender.com`. El primer despliegue, desde `main`, falló con `EROFS` (sin `.node-version`, Node 24 por defecto). Un despliegue de prueba desde `feature/000-esqueleto` confirmó D-F00-25: Node 26.15.1 de `.node-version`, pnpm 12.29.0, `--frozen-lockfile`, web compilada, migraciones aplicadas en Neon, API en `0.0.0.0:10000` y health check `/api/salud` en 200 → *Live*. Después, la rama del servicio se volvió a poner en `main`.
- **Commit:** ninguno.

### T-F00-15 · Fusionar y verificar el primer despliegue · 🧑 · RNF/RF
- **Requisitos:** RNF-F00-03, RNF-F00-08, RF-F00-01..03 · **Plan:** §9
- **Pasos:** abrir el PR `feature/000-esqueleto` → `main`; esperar `verificar` en verde; fusionar;
  comprobar en Render que se aplicó la migración en el build y que el despliegue terminó;
  abrir la URL pública y ver "Sistema operativo" y "Versión <commit>"; consultar `/api/salud`.
- **Notas de T-F00-11:** el `git clone` del README solo funcionará tras fusionar (hasta entonces `main` no tiene el código). Después, añadir al README la URL de la demo.
- **Notas de T-F00-12:** el PR mostrará `verificar` dos veces (la ejecución del push y la del pull request): es lo esperado.
- **Notas de T-F00-14:** la rama del servicio en Render debe ser `main` (se cambió temporalmente a `feature/000-esqueleto` para el despliegue de prueba). Hasta que `main` tenga el código, sus despliegues fallan y sigue en servicio el de prueba. Tras fusionar, Render despliega cuando `verificar` pase en `main`.
- **Hecho cuando:** la demo pública muestra el estado y la versión del commit fusionado.
- **Resultado (2026-12-19):** PR #1 fusionado en `main` con commit de fusión (se conservan los 59 commits por tarea). `verificar` pasó en `main` y Render desplegó solo (After CI Checks Pass), ya con `sslmode=verify-full`. `https://sitiolibre.onrender.com` muestra "Sistema operativo" y "Versión 1e442ca", el commit de fusión. Pendiente para T-F00-16: añadir la URL de la demo al README (nota de T-F00-11).
- **Commit:** ninguno (el merge).

### T-F00-16 · Matriz de trazabilidad y cierre · 🧑 + 🤖 · validación
- **Requisitos:** todos · Se trabaja en **M9 (validación)**.
- **Alcance:** `specs/000-esqueleto/traceability.md` (requisito → test o revisión → resultado) y revisión de
  cumplimiento de la spec.
- **Hecho cuando:** todos los CA tienen un test en verde o una revisión registrada, y la spec pasa a estado
  "implementada".
- **Commit:** `docs: añadir matriz de trazabilidad de F00`