# F00 · Esqueleto andante — Plan técnico

> Estado: **v0.18** · Fecha: 2026-12-24 (D-F00-18 durante T-F00-07; D-F00-19 durante T-F00-08; D-F00-20 y D-F00-21 durante T-F00-09; D-F00-22 durante T-F00-10; D-F00-23 durante T-F00-11; D-F00-24 durante T-F00-12; D-F00-25 durante T-F00-14, verificada con un despliegue de prueba; D-F00-06 y D-F00-16, errores sin mensaje en el log, antes de T-F01-12; D-F00-25, pnpm en una carpeta del proyecto, durante T-F01-14) · Deriva de: `spec.md` v0.3
> Marco: ADR-0001 (arquitectura), ADR-0002 (persistencia), ADR-0003 (autenticación: no aplica en F00)
> Este documento dice **cómo** se cumple la spec. Si algo aquí contradice la spec, manda la spec.

## 1. Visión general

```
LOCAL                                   CI (GitHub Actions)                 DEMO (Render + Neon, región Frankfurt)
┌──────────────┐  /api (proxy Vite)     ┌──────────────────────────┐        ┌───────────────────────────────┐
│ web (Vite)   │ ─────────────┐         │ job "verificar":         │        │ Servicio web Render (gratis)  │
│ :5173        │              ▼         │ tipos · lint ·           │ checks │  Fastify :PORT                │
└──────────────┘     ┌──────────────┐   │ migraciones · tests · E2E│ ─────► │  ├─ /api/*  → API             │
                     │ api Fastify  │   │ servicio postgres (CI)   │  en    │  └─ resto   → SPA (index.html)│
                     │ :3000        │   └──────────────────────────┘ verde  └──────────────┬────────────────┘
                     └──────┬───────┘                                                      │ DATABASE_URL (TLS)
                     ┌──────▼───────┐                                       ┌──────────────▼────────────────┐
                     │ PostgreSQL   │                                       │ PostgreSQL en Neon (gratis)   │
                     │ Docker :5432 │                                       └───────────────────────────────┘
                     └──────────────┘
```

## 2. Estructura del repositorio

```
.
├── .github/workflows/ci.yml
├── .env.example
├── .gitattributes                   # finales de línea LF (D-F00-02)
├── .prettierignore                  # *.md, pnpm-lock.yaml, dist (D-F00-02)
├── .node-version                     # 26 (lo leen Render y las herramientas locales)
├── docker-compose.yml                # PostgreSQL local
├── package.json                      # scripts de la raíz; campo packageManager con la versión de pnpm
├── pnpm-workspace.yaml               # apps/*, packages/*, e2e; scripts de instalación permitidos o denegados (D-F00-15)
├── tsconfig.base.json                # TypeScript estricto compartido
├── eslint.config.js · .prettierrc
├── README.md
├── apps/
│   ├── api/
│   │   ├── drizzle.config.ts
│   │   ├── drizzle/                  # migraciones SQL versionadas
│   │   └── src/
│   │       ├── servidor.ts           # arranque: lee config, construye la app y escucha
│   │       ├── app.ts                # construirApp(config): registra plugins y rutas (testeable sin red)
│   │       ├── config.ts             # validación de variables de entorno con Zod
│   │       ├── bd/conexion.ts        # crearConexionBd(urlBd): conexión PostgreSQL (pg + Drizzle) con tiempo de conexión
│   │       ├── bd/comprobar.ts       # script bd:comprobar: ¿se puede conectar con la BD local? (D-F00-23)
│   │       ├── bd/esquema.ts         # esquema de Drizzle (vacío en F00; F01 añade tablas)
│   │       ├── plugins/errores.ts    # formato uniforme de errores y 404 de /api
│   │       ├── plugins/web.ts        # sirve la SPA compilada y el fallback a index.html
│   │       └── modulos/salud/
│   │           ├── ruta.ts           # GET /api/salud
│   │           └── servicio.ts       # comprobarSalud(): consulta a la BD con límite de tiempo
│   └── web/
│       ├── index.html                # lang="es", <title>SitioLibre</title>
│       ├── vite.config.ts            # proxy /api → http://localhost:3000
│       └── src/
│           ├── main.tsx
│           ├── paginas/PaginaInicio.tsx
│           └── servicios/salud.ts    # obtenerSalud() con límite de tiempo
├── packages/
│   └── compartido/src/salud.ts       # esquema Zod RespuestaSalud (contrato web ↔ api)
└── e2e/                              # workspace con los tests de Playwright (D-F00-22)
```

## 3. Decisiones técnicas de detalle

Ninguna requiere ADR: son reversibles, de alcance local y coherentes con los ADR existentes.

| ID | Decisión | Motivo |
|---|---|---|
| D-F00-01 | pnpm workspaces, versión fijada en `packageManager`. En CI se instala con `pnpm/action-setup`. | Monorepo de ADR-0001. Node 26 ya no incluye Corepack, así que pnpm se instala explícitamente. |
| D-F00-02 | Calidad: ESLint (configuración plana + typescript-eslint) y Prettier. `pnpm lint` ejecuta ESLint **y** `prettier --check`; el formato se corrige con `pnpm exec prettier --write .` (sin script propio). Finales de línea **LF** en todo el repo (`.gitattributes` + Prettier). Prettier no formatea Markdown (`*.md` en `.prettierignore`) ni archivos generados (`pnpm-lock.yaml`, `apps/api/drizzle/meta/`). | Estándar del ecosistema; lo comprueba la CI (RNF-F00-02). LF evita que la CI (Linux) falle por archivos con CRLF creados en Windows. Las specs y documentos se escriben a mano y no deben reformatearse automáticamente. (Decidido al implementar T-F00-01.) |
| D-F00-03 | Tests: Vitest (unitarios e integración) y Playwright + `@axe-core/playwright` (E2E y accesibilidad). | Stack fijado en CLAUDE.md; axe automatiza la parte comprobable de RNF-F00-09. |
| D-F00-04 | `app.ts` separado de `servidor.ts`. | Los tests de integración usan `app.inject()` de Fastify: peticiones HTTP simuladas sin abrir puertos. |
| D-F00-05 | Conexión a PostgreSQL con el driver `pg` y Drizzle. `bd/conexion.ts` fija el **tiempo de conexión máx. 2 s**; el **límite de 2 s de la consulta de salud** lo aplica `comprobarSalud()` (T-F00-07). No se limita globalmente la duración de las demás consultas (detalle en D-F00-18). | Garantiza responder en ≤ 5 s aunque la BD no responda (CA-F00-01.2). |
| D-F00-06 | **Logs** con el logger integrado de Fastify (pino, JSON) y nivel `config.nivelLog`. **Un único registro por petición** (subclase de `LogController` de Fastify, pasada en la opción `logController` con `disableRequestLogging: true` y `requestIdLogLabel: 'idPeticion'`, que reescribe `requestCompleted`. Las peticiones que Fastify rechaza **antes del enrutado** (URL mal codificada, parámetro demasiado largo) no pasan por `requestCompleted`: para ellas, `frameworkErrors` escribe el mismo registro al terminar la respuesta (evento `finish`), con una función compartida `registrarPeticionAtendida`. Su duración se mide desde que entra en el manejador), `peticion atendida`, con `idPeticion`, `metodo`, `ruta` (sin query string), `codigo` y `duracionMs`; **sin IP ni cabeceras** (la IP es un dato personal). La ruta se escribe tal como se recibe, sin la query: por eso una ruta nunca lleva datos personales (email, nombre…), solo identificadores. Esos datos van en el cuerpo; llevarlos en la query exige justificarlo en el plan de la feature. Vale para todas las features. Se ocultan `authorization` y `cookie`. **Identificador de petición:** se reutiliza `x-request-id` solo si cumple `^[A-Za-z0-9._-]{1,128}$` (el cliente no es de confianza: evita registros gigantes o inyectados); si no, se genera un UUID. Se devuelve en la respuesta. **Errores en el log:** el serializador `err` escribe una lista cerrada: `tipo`, `codigo`, `pila` (solo las líneas `at …`, sin el mensaje) y `causa`, con los mismos campos y hasta el final de la cadena. Nunca el mensaje ni otros campos del error (`detail`, `where`, `query`, `params`…): pueden llevar datos del usuario, como los parámetros de la consulta o la URL recibida. Un error registrado sin mensaje de log recibe uno fijo, porque pino copiaría el del error. Coste aceptado: los errores propios se localizan por tipo, archivo y línea, no por su texto. (Precisado antes de T-F01-12.) | RNF-F00-06. (Precisado al implementar T-F00-06.) |
| D-F00-07 | Mismo origen: `@fastify/static` sirve `apps/web/dist`; cualquier `GET` fuera de `/api` que no sea un archivo devuelve `index.html` (salvo `/assets/...`, D-F00-21). En local, Vite redirige `/api` a la API. | RNF-F00-04, ADR-0001. |
| D-F00-08 | PostgreSQL local en Docker con la **misma versión mayor** que el proyecto de Neon: **PostgreSQL 18** (proyecto `sitiolibre` creado el 2026-12-18 en AWS Europe Central 1, Frankfurt). | ADR-0002: mismo motor en local, CI y demo. |
| D-F00-09 | Versión = primeros 7 caracteres de `RENDER_GIT_COMMIT` (variable que Render define en cada despliegue); si no existe, está vacía **o solo contiene espacios**, `local` (el contrato exige una versión no vacía, §4). | CA-F00-01.4 sin configuración manual. |
| D-F00-10 | Migraciones en el **build command** de Render, después de compilar. Si fallan, el build falla, el despliegue se cancela y sigue la versión anterior. | RNF-F00-08. El *pre-deploy command* de Render solo está disponible en planes de pago. |
| D-F00-11 | Primera migración: migración base vacía generada con `drizzle-kit` (sin tablas de dominio). | Deja listo y probado el mecanismo sin adelantar el modelo de datos de F01. |
| D-F00-12 | `packages/compartido` se consume **como código fuente TypeScript**, sin paso de compilación: su `package.json` exporta `./src/*.ts`. Solo se permite sintaxis TypeScript "borrable" (sin `enum` ni `namespace`), impuesta por el compilador con `erasableSyntaxOnly`; los imports relativos llevan extensión `.ts`. | Node 26 ejecuta TypeScript de forma nativa y Vite también lo entiende: no hay un `dist` que pueda quedarse desactualizado ni un paso extra en CI. La restricción de sintaxis la comprueba el compilador, no la memoria. (Decidido al implementar T-F00-02; afecta a T-F00-07, 08 y 09.) |
| D-F00-13 | **Carga de `.env` (resuelve Q-F00-01):** `drizzle.config.ts` y el arranque de la API (T-F00-06) cargan el `.env` de la raíz con `process.loadEnvFile` de Node **solo si existe**; no sobrescribe variables ya definidas. Después se valida con `obtenerConfig()`. En Render no hay `.env`: se usan las variables del servicio. | Sin dependencias; un único mecanismo para herramientas y API. (Decidido al implementar T-F00-05.) |
| D-F00-14 | **Nombres de la capa de datos:** `crearConexionBd(urlBd)` devuelve `ConexionBd = { bd, pool }` (`pool` permite cerrar la conexión). No se usa la palabra "cliente" en identificadores: en el glosario es un sinónimo prohibido de *estudiante*. | Un concepto = una palabra (glosario). (Decidido al implementar T-F00-05.) |
| D-F00-15 | **Scripts de instalación de dependencias, denegados por defecto.** pnpm 12 hace fallar `pnpm install` si una dependencia tiene scripts de instalación sin decidir. Se **deniegan** los de `esbuild` (llega con `drizzle-kit`): funciona con su binario precompilado, que llega como paquete opcional por plataforma (`@esbuild/*`). La decisión se registra en `pnpm-workspace.yaml` (`pnpm approve-builds '!esbuild'`). Cualquier dependencia nueva con scripts de instalación se decide de forma explícita (permitir o denegar) y se anota aquí. | Mínimo privilegio frente a ataques a la cadena de suministro: se ejecuta el menor código de terceros posible en local, CI y Render, y `pnpm install --frozen-lockfile` no falla. (Decidido al implementar T-F00-05.) |
| D-F00-16 | **Errores (`plugins/errores.ts`):** los errores 4xx que genera Fastify (p. ej. URL mal codificada) conservan su código HTTP y responden `PETICION_NO_VALIDA` con el mensaje genérico "Petición no válida", **incluidos los que Fastify gestiona fuera de `setErrorHandler`** (opción `frameworkErrors`: URL mal codificada, parámetro demasiado largo), que también devuelven la cabecera `x-request-id`; cualquier otro error responde `500 ERROR_INTERNO` y su traza, sin el mensaje (D-F00-06), va **solo al log**. El manejador de "no encontrado" responde el 404 uniforme en todas las rutas hasta T-F00-09, que hará que los `GET` fuera de `/api` devuelvan la SPA. | RNF-F00-07 en todas las respuestas de error y códigos HTTP correctos (CLAUDE.md). (Decidido al implementar T-F00-06.) |
| D-F00-17 | **Arranque (`servidor.ts`):** escucha en `0.0.0.0` si `NODE_ENV=production` (lo exige Render) y en `localhost` en los demás entornos (no expone la API a la red local). Carga el `.env` de la raíz (D-F00-13) con una ruta resuelta desde `import.meta.dirname`. Si la configuración no es válida, escribe el mensaje de `ErrorConfig` y termina con código 1 (completa CA-RNF-F00-05.1). Con `SIGINT`/`SIGTERM` cierra la app (`app.close()`). En desarrollo, `pnpm --filter api dev` ejecuta `node --watch src/servidor.ts` (TypeScript nativo de Node; en producción, D-F00-20). | Coherente con §7 (PostgreSQL solo en `127.0.0.1`); Render envía `SIGTERM` al reemplazar una instancia. (Decidido al implementar T-F00-06.) |
| D-F00-18 | **Consulta de salud (`comprobarSalud`, T-F00-07):** ejecuta `select 1` con el pool de `pg` directamente, sin Drizzle, porque Drizzle no permite fijar un límite a una sola consulta (**excepción a ADR-0002, limitada a esta consulta**; el resto del acceso a datos sigue con Drizzle). Compite con un temporizador de 2 s que abarca **toda** la comprobación (obtener la conexión y consultar). Si gana el temporizador o la consulta falla, responde `503 degradado` y el detalle va **solo al log**. Lo que pierde la carrera no ocupa el pool indefinidamente: si aún estaba conectando, lo corta el tiempo de conexión de 2 s del pool (D-F00-05), que destruye el socket; si la consulta ya se había enviado, lleva `query_timeout: 2000` solo en esa consulta: al vencer, `pg` la rechaza y el pool retira y destruye esa conexión en lugar de devolverla. En el peor caso, la conexión queda liberada ≤ 4 s después de empezar (lo verifica un test: `pool.totalCount === 0` tras el 503). **Cobertura de tests:** la liberación sí tiene tests (`D-F00-18 · liberación`, que comprueban `totalCount` y el cierre del socket desde el servidor falso); el **límite de 2 s de toda la comprobación no tiene test propio**: CA-F00-01.2 (< 5 s) se cumple aun sin la carrera (peor caso ~4 s con los timeouts de `pg`), y un test de ese límite dependería del tiempo y sería frágil en CI (riesgo aceptado). La carrera se mantiene como defensa en profundidad: no depende de cómo implemente `pg` sus timeouts. `@types/pg` no declara `query_timeout` por consulta, así que se amplía el tipo `QueryConfig` (sin `any`). El pool escucha su evento `error` (conexiones inactivas que cierra la BD, p. ej. cuando Neon se suspende) y lo registra en lugar de tumbar el proceso. La conexión se crea en `construirApp` y se cierra en `onClose`. **Tests de integración:** usan la URL fija del PostgreSQL de Docker (nunca `DATABASE_URL`, para no apuntar a Neon por error). La BD que no responde se simula sin mocks con un servidor TCP local que acepta y nunca contesta, un puerto cerrado y un proxy TCP hacia el PostgreSQL real que se congela después de conectar (consulta colgada). | CA-F00-01.2 sin simular la BD con mocks; si la BD se cuelga, el pool no se agota. (Decidido al preparar T-F00-07.) |
| D-F00-19 | **Web (T-F00-08):** `obtenerSalud()` (`apps/web/src/servicios/salud.ts`) devuelve `RespuestaSalud` **solo** si la combinación es la del contrato (§4): `200` + `estado: "ok"` o `503` + `estado: "degradado"`, con el cuerpo válido según `RespuestaSalud`. Cualquier otra combinación (p. ej. `200` + `degradado`, `500` con cuerpo válido, cuerpo no JSON), un error de red o no recibir respuesta en 6 s devuelve `null` ("No se puede conectar con el servidor"); nunca rechaza. El límite usa `AbortController` + `setTimeout` (comprobable con temporizadores simulados). Script `dev` de la raíz: `pnpm -r --parallel --if-present run dev` (API y web a la vez); desde T-F00-11, antes comprueba la BD y aplica las migraciones (D-F00-23). `apps/web` tiene los scripts `dev`, `build` (`vite build`), `tipos` y `test`. | Un código HTTP incoherente con el cuerpo indica un intermediario o un fallo, no un estado del sistema: los estados imposibles se tratan como error. (Decidido al preparar T-F00-08.) |
| D-F00-20 | **Ejecución de la API (resuelve Q-F00-02):** la API se ejecuta como **TypeScript nativo de Node 26, también en producción**: `start` = `node src/servidor.ts`. No tiene script `build`: `pnpm build` solo compila la web, y los tipos de la API los comprueba `pnpm tipos`. | Coherente con D-F00-12 (`compartido` se consume como fuente): el mismo código en desarrollo y en producción, sin un `dist` de la API que pueda quedarse desactualizado, y las rutas relativas a `import.meta.dirname` son las mismas en los dos entornos. TypeScript no hace falta en ejecución (Q-F00-03). (Decidido al preparar T-F00-09.) |
| D-F00-21 | **Servir la web (`plugins/web.ts`):** `@fastify/static` con `wildcard: false` registra una ruta por cada archivo de `apps/web/dist` al arrancar, así que las rutas de `/api` nunca pasan por él y no se sirve nada fuera de esa carpeta ni archivos ocultos. El manejador de "no encontrado" devuelve `index.html` con `200` a los `GET` fuera de `/api` y fuera de `/assets/`; `/api`, `/api/...`, **`/assets/...` inexistentes** (p. ej. archivos de una versión anterior tras un despliegue) y los demás métodos responden el 404 uniforme. Si falta `index.html` (web sin compilar): con `NODE_ENV=production` la API **no arranca**, lo indica con un mensaje claro y termina con código 1; en los demás entornos arranca, lo avisa en el log y responde el 404 uniforme también fuera de `/api`. Los tests de integración usan una carpeta temporal, no `apps/web/dist`: en CI, `pnpm test` se ejecuta antes que `pnpm build`. | Render mantiene la versión anterior en lugar de activar una demo sin web; `pnpm dev` no exige compilar la web; un archivo antiguo pedido tras un despliegue da un 404 claro en vez de HTML servido como JavaScript. (Decidido al preparar T-F00-09.) |
| D-F00-22 | **Tests E2E (T-F00-10):** `e2e/` es un workspace de pnpm con `package.json` y `tsconfig.json` propios, así que `pnpm tipos` lo comprueba. Su script se llama `e2e`, no `test`: `pnpm test` no abre el navegador. `pnpm e2e` compila la web (`pnpm build`) y después Playwright arranca y para la API en un **puerto propio, el 3100**, para poder ejecutarse con `pnpm dev` en marcha. **Nunca reutiliza un servidor ya abierto**: si el 3100 está ocupado, falla con un mensaje claro. Playwright fija las variables de esa API sin depender del `.env`: `PORT=3100`, `NODE_ENV=development` (escucha solo en `localhost`, D-F00-17), `LOG_LEVEL=warn`, `RENDER_GIT_COMMIT` vacía (versión `local`) y la `DATABASE_URL` del PostgreSQL de Docker (nunca la de Neon, como en D-F00-18). Solo se usa Chromium. Los estados degradado y sin API se simulan **interceptando `/api/salud`** en el navegador: con la API parada de verdad, la página no carga (mismo origen), y para `obtenerSalud()` un fallo de red real y uno interceptado son el mismo caso. **axe:** reglas A y AA de WCAG 2.0, 2.1 y 2.2 más las de buenas prácticas, en los tres estados de la página; el test exige además que axe haya **evaluado** el contraste (una regla sin evaluar no cuenta como infracción y pasaría inadvertida). | Los E2E no pueden dar verde contra una web antigua, otro servidor u otra base de datos. (Decidido al preparar T-F00-10.) |
| D-F00-23 | **`pnpm dev` aplica las migraciones (T-F00-11):** el script `dev` de la raíz ejecuta en orden `pnpm --filter api bd:comprobar`, `pnpm --filter api bd:migrar` y `pnpm -r --parallel --if-present run dev`; si un paso falla, no sigue. `bd:comprobar` (`node src/bd/comprobar.ts`) abre y cierra una conexión con `crearConexionBd` (máx. 2 s, D-F00-05). Si no lo consigue, escribe en la salida de error que no se puede conectar con la base de datos y que se arranca con `docker compose up -d --wait`, añade el código del error si existe (p. ej. `ECONNREFUSED`), sin mostrar valores de variables, y termina con código 1. Si la configuración no es válida, escribe el mensaje de `ErrorConfig` y termina con código 1. **También falla si el servidor de `DATABASE_URL` no es `localhost` ni `127.0.0.1`**, para no migrar Neon por error. Consecuencias: `pnpm dev` ya no arranca con la BD parada (para ver el estado degradado en local, se para la BD después de arrancar); `start` no cambia. **Ampliado en T-F01-13:** entre `bd:migrar` y el arranque se ejecuta `bd:datos-iniciales` (D-F01-11). `bd:migrar` deja de ser `drizzle-kit migrate`, que termina con código 1 sin decir el motivo, y pasa a ser `node src/bd/migrar.ts`, también en la CI y en el build de Render. Usa el migrador de `drizzle-orm`, el mismo que llama `drizzle-kit` por dentro, con su tabla de control por defecto (`drizzle.__drizzle_migrations`): una BD migrada con `drizzle-kit` sigue siendo válida. Todas las migraciones pendientes van en una transacción: si una falla, no queda aplicada ninguna de ellas; por eso una migración no puede llevar sentencias que PostgreSQL no admite dentro de una transacción (p. ej. `CREATE INDEX CONCURRENTLY`). Admite una BD que no sea local, y espera la conexión hasta 30 s en lugar de los 2 s de D-F00-05: en Render es la primera en conectar con Neon, que puede estar suspendida. Si falla, termina con código 1 y escribe solo el tipo y el código de cada causa (D-F00-06, sin la pila), nunca el mensaje de PostgreSQL, la consulta ni la URL. **Qué hacer en cada fallo:** si la configuración no es válida, `bd:comprobar`, `bd:migrar` y `bd:datos-iniciales` añaden al mensaje de `ErrorConfig` «En local, compara tu .env con .env.example y copia las variables que falten.»; en los demás fallos, `bd:migrar` y `bd:datos-iniciales` remiten a «Problemas frecuentes» del README. `drizzle-kit` se queda para `bd:generar`. | RNF-F00-01: el arranque sigue en 3 comandos cuando F01 añada tablas. `drizzle-kit migrate` termina con código 1 sin decir el motivo si la BD no responde, por eso se comprueba antes. Mismo principio que D-F00-18 y D-F00-22: el entorno local nunca toca la BD de la demo. (Decidido al preparar T-F00-11.) |
| D-F00-24 | **Workflow de CI (T-F00-12):** las migraciones se aplican **antes** de `pnpm test`, sobre una BD vacía. No hay paso `pnpm build` propio: `pnpm e2e` ya compila la web (D-F00-22) y, si la compilación falla, falla el job. Las *actions* externas se fijan por el **SHA completo** del commit, con la versión en un comentario; el SHA se obtiene del repositorio oficial con `git ls-remote --tags` (en etiquetas anotadas, el de la línea `^{}`). El token del workflow solo tiene `contents: read` y no se guarda en la configuración de git (`persist-credentials: false`). Ubuntu fijado a `ubuntu-24.04` y tiempo máximo de 15 minutos. `DATABASE_URL` se define solo en el paso de migraciones, con la URL de desarrollo: **el workflow no usa ningún secreto**. El grupo de concurrencia es `github.ref`, así que la ejecución de un push y la de su pull request no se cancelan entre sí. En CI, Playwright **prohíbe `test.only`** (`forbidOnly`), para que un test aislado olvidado no deje el check en verde con un solo test ejecutado (Vitest ya lo hace por defecto en CI). | Desde F01 los tests necesitarán las tablas. Mínimo privilegio y cadena de suministro, como en D-F00-15: una etiqueta se puede mover, un SHA no. Si push y pull request compartieran grupo, una cancelación podría dejar `verificar` como cancelado en un commit correcto y bloquear la fusión. (Decidido al preparar T-F00-12.) |
| D-F00-25 | **Render (resuelve Q-F00-03):** `NODE_ENV=production` **no** se define como variable del servicio, porque Render aplica las variables también al build y `pnpm install` omitiría las `devDependencies` (vite, drizzle-kit…). Se fija **solo al arrancar**, en el start command: `NODE_ENV=production ./.render-pnpm/bin/pnpm --filter api start`. Node 26 no trae Corepack y Render no garantiza la versión de pnpm, así que el build command la instala explícitamente (`12.29.0`, la de `packageManager`) en `.render-pnpm`, una carpeta del proyecto, y el start command usa esa misma copia. La versión de Node la toma Render de `.node-version`. No se usa `npm install -g` sin `--prefix`: escribe junto a Node y, cuando la versión pedida es la que Render trae por defecto, esa carpeta es de solo lectura y el build falla con `EROFS` (pasó en T-F00-14 con Node 24 y en T-F01-14, cuando la versión por defecto pasó a ser la 26). Se descartaron el pnpm que trae Render (su versión puede cambiar sin avisar) y `npx` al arrancar (podría descargar pnpm cada vez que el servicio despierta). La `DATABASE_URL` de Neon usa la conexión **directa** (sin `-pooler`, recomendada para migraciones) y **`sslmode=verify-full`**: es el comportamiento que `pg` ya aplica hoy a `require`, pero escrito de forma explícita, para que no se debilite cuando `pg` 9 cambie el significado de `require`. `bd:comprobar` (D-F00-23) **no** forma parte del build: solo admite BD locales y rechazaría la de Neon. | Mismo código y mismas versiones que en local y en CI; la producción sigue escuchando en `0.0.0.0` y exigiendo la web compilada (D-F00-17, D-F00-21). (Decidido al preparar T-F00-14.) |

### Preguntas abiertas para tareas posteriores

| ID | Pregunta | Se decide en |
|---|---|---|
| ~~Q-F00-01~~ | ~~¿Cómo carga la API el archivo `.env` en local?~~ | **Resuelta en T-F00-05 → D-F00-13** |
| ~~Q-F00-02~~ | ~~¿La API se ejecuta como TypeScript nativo de Node 26 (coherente con D-F00-12) o compilada a JavaScript? Afecta a `build` y `start` (§9)~~ | **Resuelta en T-F00-09 → D-F00-20** |
| ~~Q-F00-03~~ | ~~Si Render aplica `NODE_ENV=production` también durante el build, `pnpm install` omite las `devDependencies` (drizzle-kit, TypeScript…) y fallarían el build y `bd:migrar`. ¿Cómo se configura el build para que las instale? (Detectado en T-F00-05)~~ | **Resuelta en T-F00-14 → D-F00-25** |

## 4. Contrato de la API

### `GET /api/salud` (público)

| Situación | Código | Cuerpo |
|---|---|---|
| API y BD operativas | `200` | `{ "estado": "ok", "bd": "ok", "version": "abc1234" }` |
| BD inaccesible o lenta (> 2 s) | `503` | `{ "estado": "degradado", "bd": "error", "version": "abc1234" }` |

- `version` es un **texto no vacío** (el identificador corto del commit o `local`, CA-F00-01.4).
- **Solo son válidas estas dos combinaciones** (`ok`+`ok` y `degradado`+`error`). `RespuestaSalud` es una unión discriminada por `estado`, así que una respuesta incoherente (p. ej. `estado: "ok"` con `bd: "error"`) es inválida tanto en validación como en el tipo TypeScript.
- El cuerpo se valida con el esquema `RespuestaSalud` de `packages/compartido` (en la API al responder, en la web al recibir).
- Nunca incluye cadenas de conexión, nombres de host ni mensajes de error de la BD (CA-F00-01.3). El detalle del fallo va solo al log.

### Formato uniforme de error (todas las rutas `/api`)

```json
{ "error": { "codigo": "NO_ENCONTRADO", "mensaje": "Recurso no encontrado", "idPeticion": "…" } }
```

| Caso | Código HTTP | `codigo` |
|---|---|---|
| Ruta `/api/...` inexistente | `404` | `NO_ENCONTRADO` |
| Petición mal formada detectada por Fastify | El `4xx` original | `PETICION_NO_VALIDA` (mensaje "Petición no válida", D-F00-16) |
| Error no controlado | `500` | `ERROR_INTERNO` (mensaje genérico; traza solo en el log) |

## 5. Configuración (variables de entorno)

Validadas al arrancar con Zod en `config.ts`. Si falta una obligatoria, el proceso termina con un mensaje que nombra la variable, sin imprimir valores (CA-RNF-F00-05.1).

Reglas (precisadas al implementar T-F00-03):
- **Valores por defecto** si una variable opcional falta: los de la columna "Local". Una variable opcional **con valor vacío cuenta como ausente** (`PORT=` → 3000).
- **Valores aceptados:** `PORT` entero de 1 a 65535; `NODE_ENV` `development` | `production` | `test` (`test` lo fija Vitest);
  `LOG_LEVEL` `fatal` | `error` | `warn` | `info` | `debug` | `trace` | `silent`. Un valor no válido se trata igual que una variable obligatoria ausente: la API no arranca y el mensaje nombra la variable sin mostrar su valor.
- **`DATABASE_URL`:** obligatoria, no vacía, con esquema `postgres://` o `postgresql://` **y con nombre de servidor**; así una errata se detecta al arrancar.
- **Versión (D-F00-09):** se recortan los espacios de `RENDER_GIT_COMMIT`; si queda vacía o no existe → `local`.
- **Ningún mensaje de error muestra valores** de variables, solo sus nombres.
- **Identificadores** (en español, según CLAUDE.md): tipo `Config` con `{ urlBd, puerto, entorno, nivelLog, version }`;
  funciones `obtenerConfig(variables)` y `obtenerVersion(commit)`; error `ErrorConfig`.

| Variable | Obligatoria | Local | Demo | Descripción |
|---|---|---|---|---|
| `DATABASE_URL` | Sí | `postgres://sitiolibre:sitiolibre@localhost:5432/sitiolibre` | Cadena de Neon (con TLS) | Conexión a PostgreSQL |
| `PORT` | No | `3000` | La define Render | Puerto de la API |
| `NODE_ENV` | No | `development` | `production` | Entorno |
| `LOG_LEVEL` | No | `info` | `info` | Nivel de log |
| `RENDER_GIT_COMMIT` | No | — | La define Render | Origen de la versión (D-F00-09) |

`.env` está en `.gitignore`; `.env.example` documenta todas sin secretos reales.

## 6. Web: página de inicio

- `obtenerSalud()` llama a `/api/salud` con un límite de 6 s (por encima de los 5 s del servidor) y valida la respuesta con `RespuestaSalud` y la coherencia entre código HTTP y estado (D-F00-19).
- Estados de la página (texto exacto de la spec):

| Resultado | Texto | Versión |
|---|---|---|
| `200` + `estado: "ok"` | "Sistema operativo" | "Versión abc1234" |
| `503` + `estado: "degradado"` | "Sistema con incidencias" | "Versión abc1234" |
| Error de red, tiempo agotado o respuesta inválida | "No se puede conectar con el servidor" | No se muestra |
| Mientras carga | "Comprobando el estado del sistema…" | — |

- Accesibilidad: `<html lang="es">`, `<title>`, un único `<h1>SitioLibre</h1>`, el estado dentro de un elemento con `role="status"` (los lectores de pantalla lo anuncian al cambiar), y el estado expresado con texto; el color es solo apoyo (CA-F00-02.4, RNF-F00-09).

## 7. Base de datos y migraciones

- `docker-compose.yml`: servicio `bd` con la imagen oficial de PostgreSQL (versión de D-F00-08), usuario/contraseña/base `sitiolibre`, puerto `5432` **publicado solo en `127.0.0.1`** (una red compartida no puede llegar a la base de datos de desarrollo), volumen con nombre para conservar datos y comprobación de salud del contenedor.
- Scripts de `apps/api`: `bd:generar` (nueva migración), `bd:migrar` (aplica las pendientes y, si falla, muestra el código de PostgreSQL, D-F00-23), `bd:comprobar` (falla con un mensaje claro si la BD no responde o no es local, D-F00-23).
- Regla (ADR-0002): una migración aplicada nunca se edita.

## 8. Integración continua (`.github/workflows/ci.yml`)

- Disparadores: `push` a cualquier rama y `pull_request` hacia `main`.
- Un único job, **`verificar`** (su nombre es el que exigirá la protección de `main`), en Ubuntu con un servicio `postgres` de la misma versión que local:
  1. Checkout · instalar pnpm · Node 26 con caché de pnpm · `pnpm install --frozen-lockfile`
  2. `pnpm tipos` · `pnpm lint` · aplicar migraciones · `pnpm test` (unitarios + integración contra el servicio postgres)
  3. Instalar Chromium de Playwright (`--with-deps`) · `pnpm e2e` (compila la web y arranca la API en `:3100`, D-F00-22)
- Cancela ejecuciones anteriores de la misma rama si llega un push nuevo. Detalles de orden y seguridad en D-F00-24.

## 9. Despliegue

**Neon:** proyecto `sitiolibre`, región Frankfurt (la misma que Render para reducir latencia). Su `DATABASE_URL` se guarda como variable secreta en Render, nunca en el repo.

**Render:** servicio web gratuito `sitiolibre`, región Frankfurt, rama `main`.

| Ajuste | Valor |
|---|---|
| Build command | `npm install -g --prefix "$PWD/.render-pnpm" pnpm@12.29.0 && export PATH="$PWD/.render-pnpm/bin:$PATH" && pnpm install --frozen-lockfile && pnpm build && pnpm --filter api bd:migrar` (F01 añade `bd:datos-iniciales` al final) |
| Start command | `NODE_ENV=production ./.render-pnpm/bin/pnpm --filter api start` |
| Auto-Deploy | **After CI Checks Pass** (RNF-F00-03) |
| Health check path | `/api/salud` |
| Variables | `DATABASE_URL` (secreta). **No** se define `NODE_ENV` como variable: va en el start command (D-F00-25). `PORT` y `RENDER_GIT_COMMIT` los pone Render |
| Versión de Node | La de `.node-version` (Render la lee sin configurar nada) |

Consecuencia aceptada: como el health check usa `/api/salud`, si Neon no responde durante un despliegue, el nuevo despliegue no se activa y sigue la versión anterior.

**Protección de `main` (RNF-F00-10):** regla (*ruleset*) en GitHub sobre `main`: exigir pull request, exigir que el check `verificar` pase, bloquear force push y borrado, sin lista de excepciones.

## 10. Estrategia de pruebas de F00

| Criterio | Nivel | Cómo |
|---|---|---|
| CA-F00-01.1 | Integración | `app.inject` contra PostgreSQL real → `200`, `estado: ok` |
| CA-F00-01.2 | Integración | App configurada con una BD inaccesible → `503`, `degradado`, y duración < 5 s |
| CA-F00-01.3 | Integración | En ambos casos, el cuerpo no contiene la cadena de conexión, el host ni texto de error |
| CA-F00-01.4 | Unitario | Cálculo de versión con y sin `RENDER_GIT_COMMIT` |
| CA-F00-02.1 | E2E | Página con sistema real → "SitioLibre" y "Sistema operativo" |
| CA-F00-02.2, 02.3, 03.2 | E2E | Playwright intercepta `/api/salud` en el navegador (503 / fallo de red) |
| CA-F00-02.4 | E2E | El estado está dentro de `role="status"` y es texto |
| CA-F00-03.1 | E2E | Respuesta interceptada con versión `abc1234` → "Versión abc1234" |
| CA-RNF-F00-04.1 | E2E | Abrir `/registro` directamente y recargarla → se muestra la página de registro (desde T-F01-10; antes, `/ruta-interna-de-prueba`) |
| CA-RNF-F00-04.2 | Integración | `GET /api/no-existe` → `404` con formato uniforme |
| CA-RNF-F00-05.1 | Unitario | `config.ts` sin `DATABASE_URL` → error que nombra la variable |
| CA-RNF-F00-06.1 | Integración | Capturar el log de una petición y comprobar sus campos |
| CA-RNF-F00-07.1 | Integración | Ruta de prueba que lanza un error (solo en tests) → `500` uniforme sin traza |
| RNF-F00-09 | E2E | axe sin infracciones en la página de inicio |
| RNF-F00-01, 03, 08, 10 | Revisión | Lista de comprobación en `traceability.md` (M9) |

## 11. Trazabilidad requisito → diseño

| Requisito | Dónde se resuelve |
|---|---|
| RF-F00-01 | §4 contrato, `modulos/salud/`, D-F00-05, D-F00-09, D-F00-18 |
| RF-F00-02 | §6, `PaginaInicio.tsx`, `servicios/salud.ts`, D-F00-19 |
| RF-F00-03 | §6 (versión), D-F00-09 |
| RNF-F00-01 | §2, §7, README, `docker-compose.yml` |
| RNF-F00-02 | §8 |
| RNF-F00-03 | §9 (Auto-Deploy After CI Checks Pass) |
| RNF-F00-04 | D-F00-07, D-F00-21, `plugins/web.ts`, `plugins/errores.ts` |
| RNF-F00-05 | §5, `config.ts` |
| RNF-F00-06 | D-F00-06 |
| RNF-F00-07 | §4 (formato de error), `plugins/errores.ts` |
| RNF-F00-08 | D-F00-10, D-F00-11, §7 |
| RNF-F00-09 | §6 (accesibilidad), D-F00-03, D-F00-22 |
| RNF-F00-10 | §9 (ruleset) |

## 12. Riesgos

| Riesgo | Mitigación |
|---|---|
| Límites de los planes gratuitos cambian | Revisión al desplegar (ADR-0001, seguimiento) |
| Primera visita lenta (servidor dormido ~1 min) | Documentado en el README; aceptado |
| Consulta de salud pública consume cómputo de Neon (C-05) | Aceptado; revisión en M10 |
| Diferencias de versión de PostgreSQL entre local, CI y Neon | D-F00-08: misma versión mayor en los tres |