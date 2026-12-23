# F00 · Esqueleto andante — Matriz de trazabilidad

> Estado: **validada** · Fecha: 2026-12-19 · Tarea: T-F00-16
> Valida: `spec.md` v0.3 · Diseño: `plan.md` v0.16

## 1. Alcance de la validación

| Entorno | Commit | Qué se ha comprobado |
|---|---|---|
| Local (Windows 11, Node 26.13.0, pnpm 12.29.0, PostgreSQL 18 en Docker) | `ad655ee` | `pnpm tipos`, `pnpm lint`, `pnpm test` (86 casos) y `pnpm e2e` (13 casos), todo en verde |
| CI (GitHub Actions) | `ad655ee` | Job `verificar` en verde, ejecución `50517962203` |
| CI (GitHub Actions) | `5c10d51` | Job `verificar` en verde, ejecución `50521760389`. Respecto a `ad655ee` solo cambia documentación (`README.md` y esta matriz) |
| Demo (Render + Neon) | `1e442ca` | Consultas a <https://sitiolibre.onrender.com> |

Entre `1e442ca` y `ad655ee` solo cambian `tasks.md` y la comprobación de salud de `docker-compose.yml`, que no
intervienen en la demo.

**Resultados:** ✅ cumple · 🟡 parcial (se indica qué falta en §5).

## 2. Requisito → prueba

El nombre de cada test empieza por el ID de su criterio: con el ID se localiza en el archivo indicado.
Rutas abreviadas: `salud.test.ts` (api) es `apps/api/src/modulos/salud/salud.test.ts`; `salud.test.ts` (web),
`apps/web/src/servicios/salud.test.ts`; `salud.test.ts` (compartido), `packages/compartido/src/salud.test.ts`;
`web.test.ts`, `apps/api/src/plugins/web.test.ts`; `comprobar.test.ts`, `apps/api/src/bd/comprobar.test.ts`;
`app.test.ts` y `config.test.ts` están en `apps/api/src/`; `pagina-inicio.spec.ts`, en `e2e/`.

### Requisitos funcionales

| Criterio | Nivel | Test | Qué comprueba | Resultado |
|---|---|---|---|---|
| CA-F00-01.1 | Integración | `salud.test.ts` (api) | Con PostgreSQL real: 200, `ok` y `ok` | ✅ |
| CA-F00-01.2 | Integración | `salud.test.ts` (api) | 503 `degradado` en menos de 5 s si la BD no contesta, rechaza la conexión o se cuelga después de conectar | ✅ |
| CA-F00-01.3 | Integración | `salud.test.ts` (api) | Sin datos de conexión ni texto de error con la BD operativa, inaccesible y colgada | ✅ |
| CA-F00-01.4 | Unitario e integración | `config.test.ts`, `salud.test.ts` (api) | 7 caracteres del commit, o `local`; la respuesta la incluye | ✅ |
| CA-F00-02.1 | E2E y unitario | `pagina-inicio.spec.ts`, `salud.test.ts` (web) | "SitioLibre" y "Sistema operativo" con el sistema real | ✅ |
| CA-F00-02.2 | E2E y unitario | `pagina-inicio.spec.ts`, `salud.test.ts` (web) | "Sistema con incidencias" (respuesta interceptada) | ✅ |
| CA-F00-02.3 | E2E y unitario | `pagina-inicio.spec.ts`, `salud.test.ts` (web) | "No se puede conectar con el servidor" ante error de red, 6 s sin respuesta o respuesta no válida | ✅ |
| CA-F00-02.4 | E2E y R-09 | `pagina-inicio.spec.ts` | En los tres estados, el texto cambia dentro del mismo `role="status"`. Con Narrador, lectura de la página al recargar (R-09) | 🟡 |
| CA-F00-03.1 | E2E | `pagina-inicio.spec.ts` | "Versión abc1234" | ✅ |
| CA-F00-03.2 | E2E | `pagina-inicio.spec.ts` | Sin API no aparece ninguna versión | ✅ |

### Requisitos no funcionales

| Requisito | Verificación | Evidencia | Resultado |
|---|---|---|---|
| RNF-F00-01 · Entorno local reproducible | Revisión R-01 | Clon limpio siguiendo el README: arranca con 3 comandos tras clonar y copiar `.env.example` (R-01, segundo intento) | ✅ |
| RNF-F00-02 · Integración continua | CI | En verde en push (`50481575616`) y en pull request (`50481302931`); en rojo con la rama `prueba/ci-en-rojo` (`50477062022`) | ✅ |
| RNF-F00-03 · Despliegue continuo | Revisiones R-02 y R-03 | Con la CI en verde, desplegó solo (R-02). Con la CI en rojo, no desplegó (R-03) | ✅ |
| RNF-F00-04 · Mismo origen | Test y R-04 | CA-RNF-F00-04.1 y 04.2 | ✅ |
| ↳ CA-RNF-F00-04.1 | E2E e integración | `pagina-inicio.spec.ts` (recarga real), `web.test.ts` | ✅ |
| ↳ CA-RNF-F00-04.2 | Integración | `app.test.ts`, `web.test.ts`: 404 uniforme con y sin la web compilada | ✅ |
| RNF-F00-05 · Secretos y configuración | Test y R-05 | CA-RNF-F00-05.1; reglas de validación en `config.test.ts`; `.env.example` documenta las 5 variables del plan §5 | ✅ |
| ↳ CA-RNF-F00-05.1 | Unitario y R-06 | `config.test.ts`: nombra la variable sin mostrar valores. El test prueba `obtenerConfig`; que el proceso no arranca se comprobó a mano (R-06) | ✅ |
| RNF-F00-06 · Logs estructurados | Test | CA-RNF-F00-06.1; `app.test.ts`: sin IP, `authorization` ni `cookie` | ✅ |
| ↳ CA-RNF-F00-06.1 | Integración | `app.test.ts`, `web.test.ts`: un único registro con los cinco campos | ✅ |
| RNF-F00-07 · Errores uniformes | Test | CA-RNF-F00-07.1; `app.test.ts`: URL mal codificada → 400 uniforme | ✅ |
| ↳ CA-RNF-F00-07.1 | Integración | `app.test.ts`: 500 genérico; la traza va solo al log | ✅ |
| RNF-F00-08 · Migraciones | Revisiones R-02 y R-03 | Se aplicaron en el build antes de servir (R-02). Con una migración que falla, el build falló y siguió en servicio la versión anterior (R-03) | ✅ |
| RNF-F00-09 · Accesibilidad base | E2E | `pagina-inicio.spec.ts`: idioma, título, un solo `h1` y axe sin infracciones en los tres estados, con el contraste evaluado | ✅ |
| RNF-F00-10 · Rama principal protegida | Revisión R-07 | Ruleset `proteger-main` activo; push directo rechazado | ✅ |

## 3. Casos límite (spec §6)

| Caso | Dónde se verifica | Resultado |
|---|---|---|
| Base de datos en reposo | R-08: 200 en 696 ms en la primera consulta tras inactividad. Si la BD tardara demasiado, CA-F00-01.2 garantiza un 503 en menos de 5 s | ✅ |
| Servidor de la demo dormido | No lo controlamos. Documentado en el README, "Demo" | ✅ |
| Recarga en una ruta interna | CA-RNF-F00-04.1 | ✅ |
| Migración fallida al desplegar | RNF-F00-08, R-03 | ✅ |

## 4. Lectura inversa: test → requisito o decisión

Hay 80 títulos de test en el código: 46 citan un CA y 34 no. **Tests huérfanos: ninguno.** Al ejecutarse son 99 casos
(86 de Vitest y 13 de Playwright), porque `test.each` y los bucles generan varios casos por título.

Tests que no citan un CA:

| Traza a | Títulos | Archivo | Qué protegen | Requisito de origen |
|---|---|---|---|---|
| D-F00-18 | 2 | `salud.test.ts` (api) | La conexión colgada se destruye y no ocupa el pool | RF-F00-01 (CA-F00-01.2) |
| D-F00-21 | 5 | `web.test.ts` | `/assets` inexistentes, POST, archivos ocultos o de fuera de la carpeta, web sin compilar | RNF-F00-04 |
| D-F00-23 | 4 | `comprobar.test.ts` | `bd:comprobar` con la BD operativa, caída, no local o mal configurada | RNF-F00-01 |
| RF-F00-01 (contrato, plan §4) | 7 | `salud.test.ts` (compartido) | Esquema `RespuestaSalud` | RF-F00-01 |
| RNF-F00-04 | 1 | `web.test.ts` | Contenido y tipo de los archivos de la web | El propio RNF |
| RNF-F00-05 (reglas, plan §5) | 11 | `config.test.ts` | Valores por defecto, límites y listas de valores | El propio RNF |
| RNF-F00-06 | 1 | `app.test.ts` | Log sin IP ni credenciales | El propio RNF |
| RNF-F00-07 | 1 | `app.test.ts` | Errores que Fastify genera antes del enrutado | El propio RNF |
| RNF-F00-09 | 2 | `pagina-inicio.spec.ts` | Estructura de la página y axe | El propio RNF |

Además, tres tests de CA-F00-02.3 citan también D-F00-19 (coherencia entre código HTTP y cuerpo).

## 5. Parciales y limitaciones

| Punto | Tipo | Qué está probado y qué no |
|---|---|---|
| CA-F00-02.4 | **Parcial** | Probado: el estado es texto y cambia dentro de un `role="status"` que ya existía, la condición para que se anuncie. Narrador leyó el contenido de la página al recargar, en los estados operativo y degradado (R-09). No probado: que un lector de pantalla anuncie el cambio de texto por sí solo, sin recargar |
| `HEAD` en rutas internas | Limitación | `HEAD /ruta-interna-de-prueba` responde 404 y `GET`, 200 (comprobado en la demo). No incumple CA-RNF-F00-04.1, que trata de recargar el navegador, pero puede confundir a un verificador de enlaces. Consecuencia de D-F00-21, sin test propio |
| Límite de 2 s de la consulta de salud | Limitación | Sin test propio: riesgo aceptado en D-F00-18. El límite de 5 s de la spec sí lo tiene |
| Estados degradado y sin API | Limitación | En los E2E se interceptan en el navegador (D-F00-22). El 503 real se prueba en integración |
| RNF-F00-09 | Limitación | axe solo detecta la parte automatizable de WCAG 2.2 AA |
| Diagnóstico de migraciones fallidas | Limitación | `drizzle-kit migrate` termina con error, pero no muestra el de PostgreSQL, ni en la CI ni en Render (visto en R-03). Resuelto en T-F01-13 (D-F00-23) |
| Consulta de salud sin límite de frecuencia | Riesgo aceptado | C-05 de la spec; se revisa en M10 |

## 6. Desviaciones encontradas

### De código

| Desviación | Afecta a | Corrección | Estado |
|---|---|---|---|
| `docker compose up -d --wait` podía dar la BD por lista durante su inicialización, porque la comprobación usaba el socket Unix. Reproducido con una inicialización alargada 20 s: la comprobación antigua respondía "lista" y la nueva, no | RNF-F00-01 | `pg_isready -h 127.0.0.1`, como en la CI (`ad655ee`) | ✅ |

### De documentación

| Desviación | Afecta a | Corrección | Estado |
|---|---|---|---|
| La spec no precisaba qué pull requests ejecutan la CI, y el plan §8 sí | RNF-F00-02 | La spec v0.3 dice "pull request hacia `main`" (T-F00-12, `3fb20ef`) | ✅ |
| `plan.md` indicaba que deriva de `spec.md` v0.2 | Trazabilidad | Deriva de v0.3; el contenido del plan no cambia | ✅ |
| `tasks.md` indicaba que deriva de `spec.md` v0.2 y `plan.md` v0.1 | Trazabilidad | Deriva de v0.3 y v0.16 | ✅ |
| `CLAUDE.md`, "Comandos", decía que se definirían en F00 | RNF-F00-01 | La sección recoge los comandos reales | ✅ |
| En el README, la copia de `.env.example` a `.env` era fácil de pasar por alto (iba en el bloque de clonar, sin avisar de que es imprescindible) y no daba alternativa para `cmd`. Detectado en el primer intento de R-01: se omitió la copia y `pnpm dev` falló indicando `DATABASE_URL` | RNF-F00-01 | La copia pasa a ser un paso propio, con aviso y con `copy` para `cmd` (`5c10d51`). Verificado en el segundo intento de R-01 | ✅ |
| El README no enlazaba la demo (pendiente anotado en T-F00-15) | RNF-F00-03 | Enlace añadido en "Demo" | ✅ |

## 7. Registro de revisiones

Todas del 2026-12-19.

| ID | Qué se comprobó | Quién | Resultado |
|---|---|---|---|
| R-01 | Clon limpio (RNF-F00-01). Primer intento (`ad655ee`): se omitió la copia de `.env` y `pnpm dev` se detuvo nombrando `DATABASE_URL`; el README tenía el paso y la solución, pero era fácil de pasar por alto (desviación de §6). Segundo intento (`5c10d51`), con el README corregido, en un clon nuevo en PowerShell: `cp .env.example .env` y los tres comandos; BD propia del clon (`biblio-checking-bd-1`, *healthy*) y la página mostró "Sistema operativo" y "Versión local" | Propietario | Correcto |
| R-02 | Primer despliegue desde `main`: la CI pasó, Render desplegó solo, aplicó las migraciones en el build y la demo mostró `1e442ca` (T-F00-14, T-F00-15) | Propietario | Correcto |
| R-03 | Rama `prueba/despliegue-fallido` desde `main` (`1e442ca`), con Render apuntando a ella y Auto-Deploy "After CI Checks Pass". Control: CI #13 en verde con `1e442ca` (`50522652348`). Con la migración `0001_prueba_fallida` (`select 1/0`) en `8a1ea4d`: CI #14 en rojo en "Aplicar migraciones" (`50523129304`) y ningún despliegue en más de 30 minutos (RNF-F00-03). Despliegue manual de `8a1ea4d` a las 19:55 (hora de España): el build falla en `drizzle-kit migrate` y la demo sigue en `1e442ca`, con "Sistema operativo" (RNF-F00-08). Render vuelto a `main`: *Live* con `1e442ca` a las 19:59, con `bd:migrar` correcto contra Neon. Rama borrada | Propietario | Correcto |
| R-04 | En la demo, `GET` de una ruta interna → 200 con la aplicación; `/api/no-existe` → 404 uniforme | Claude Code | Correcto |
| R-05 | Historial de git: el único archivo `.env*` es `.env.example`. Buscadas URL de PostgreSQL con credenciales y claves de Neon: solo aparecen valores de desarrollo y de ejemplo | Claude Code | Correcto |
| R-06 | `servidor.ts` con `DATABASE_URL` vacía: termina con código 1 y nombra la variable, sin valores | Claude Code | Correcto |
| R-07 | Reglas de `main` en la API de GitHub: pull request y check `verificar` obligatorios, sin borrado ni force push. Lista de excepciones vacía y push directo rechazado con `GH013` (T-F00-13) | Claude Code y propietario | Correcto |
| R-08 | Primera consulta de salud a la demo tras inactividad: el log de la API registra 200 en 696 ms a las 17:37:53 UTC (incluye abrir la conexión y, si estaba suspendida, despertar Neon; su estado no se comprobó), dentro del límite de 2 s de D-F00-18; las siguientes, unos 2,5 ms. De los 13,4 s medidos desde fuera, unos 12,7 s corresponden al arranque del servidor de Render | Claude Code y propietario | Correcto |
| R-09 | Narrador de Windows en local: al recargar, leyó el contenido de la página en los estados operativo y degradado. No se comprobó por separado que anuncie el cambio de texto sin recargar, así que CA-F00-02.4 sigue parcial | Propietario | Parcial |

## 8. Cómo repetir la búsqueda

En Git Bash, desde la raíz. Una línea por título de test, con los ID que cita o `HUERFANO`:

```bash
git ls-files '*.test.ts' '*.spec.ts' | xargs perl -0777 -ne '
  while (/^[ \t]*(?:test|it)(?:\.each\(\[.*?\]\))?\(\s*(["\x27`])(.*?)\1/gms) {
    my $t = $2;
    my @ids = $t =~ /\b(?:CA-RNF|CA|RNF|RF|D)-F\d\d-\d\d(?:\.\d+)?/g;
    print join(" ", @ids) || "HUERFANO", "\t$ARGV\t$t\n"
  }' | sort
```

Control de que no se escapa ningún título (debe dar el mismo número de líneas):

```bash
git ls-files '*.test.ts' '*.spec.ts' | xargs grep -hE '^[[:space:]]*(test|it)(\.each)?\(' | wc -l
```

Criterios definidos en la spec:

```bash
grep -oE '^- \*\*CA-[A-Z0-9.-]+' specs/000-esqueleto/spec.md | sed 's/^- \*\*//' | sort -u
```

La búsqueda demuestra que cada ID está citado, no que el test compruebe lo que dice el criterio. Para eso se ha leído
cada test frente a su criterio.
