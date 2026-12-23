# SitioLibre — instrucciones para Claude Code

SitioLibre es una aplicación web para reservar puestos de estudio en bibliotecas.
Se desarrolla con **Spec-Driven Development (SDD)**: la especificación es la fuente de verdad
y el código se deriva de ella.

Contexto del producto (léelo cuando necesites entender el porqué):
- Visión y no-objetivos: `docs/product/vision.md`
- Features y dependencias: `docs/product/feature-map.md`
- Vocabulario obligatorio: `docs/glossary.md`
- Decisiones de arquitectura: `docs/adr/`

## Flujo SDD (no negociable)

1. Trabaja siempre sobre **una sola tarea** de la feature en curso. La rama `feature/NNN-nombre`
   corresponde a la carpeta `specs/NNN-nombre/`.
2. Antes de escribir código, lee `spec.md`, `plan.md` y `tasks.md` de esa carpeta y **cita los IDs**
   (tarea, RF/RNF, CA) que vas a implementar.
3. **Para y pregunta** si: no encuentras la spec o la tarea; la feature indicada no coincide con la rama;
   la tarea no enlaza a un RF/RNF ni está marcada como técnica; o la spec no cubre un caso que encuentras.
   No inventes comportamiento.
4. Si spec, plan y código se contradicen, **avisa**. No lo resuelvas por tu cuenta.
5. No modifiques `specs/`, `docs/adr/` ni `docs/glossary.md` salvo petición explícita.
6. No amplíes el alcance: nada que no pida la tarea, aunque parezca útil. Propónlo aparte.
7. IDs de trazabilidad (NN = número de feature): historias `HU-FNN-01`; requisitos `RF-FNN-01` y
   `RNF-FNN-01`; criterios `CA-FNN-01.1` (criterio 1 de RF-FNN-01) y `CA-RNF-FNN-01.1`; tareas `T-FNN-01`.

## Stack (detalle y motivos en los ADR)

- TypeScript estricto en todo el repo · Node.js 26 · pnpm workspaces (ADR-0001)
- `apps/web`: React + Vite (SPA) · `apps/api`: Fastify · `packages/compartido`: esquemas Zod y tipos
- PostgreSQL + Drizzle ORM, migraciones SQL versionadas (ADR-0002)
- Better Auth, sesiones en cookie `httpOnly` (ADR-0003)
- Tests: Vitest (unitarios e integración, contra PostgreSQL real en Docker) · Playwright (E2E)
- Demo: un servicio en Render (API en `/api` + SPA, mismo origen) + Neon

## Estructura

```
apps/web/            SPA React
apps/api/            API Fastify (módulos por dominio) + apps/api/drizzle/ (migraciones)
packages/compartido/ esquemas y tipos compartidos web ↔ api
specs/NNN-nombre/    spec.md · plan.md · tasks.md de cada feature
docs/                product/, adr/, glossary.md, sdd-guide.md
```

## Comandos

Desde la raíz. `dev`, `test` y `e2e` necesitan la BD local en marcha: `docker compose up -d --wait`.

- `pnpm dev`: comprueba la BD, aplica las migraciones, carga los datos iniciales y arranca la API (:3000) y la web (:5173)
- `pnpm tipos` · `pnpm lint` (ESLint + Prettier) · `pnpm test` (unitarios e integración)
- `pnpm build`: compila la web · `pnpm --filter api start`: API + web compilada (:3000)
- `pnpm e2e`: compila la web y ejecuta Playwright con su propia API (:3100). Antes de la primera vez, instala
  Chromium: `pnpm --filter e2e exec playwright install chromium`
- `pnpm --filter api bd:comprobar`: comprueba que la BD local responde
- `pnpm --filter api bd:generar`: genera una migración · `pnpm --filter api bd:migrar`: aplica las pendientes
- `pnpm --filter api bd:datos-iniciales`: carga las bibliotecas y las cuentas de demo; se puede repetir
- `pnpm --filter api bd:preparar-e2e`: borra y crea la BD `sitiolibre_e2e`; lo ejecuta `pnpm e2e`, no a mano (no lee el `.env`)

No supongas comandos que no existan en `package.json`.

## Nombres (identificadores en español)

- Usa exactamente los términos e identificadores de `docs/glossary.md`. Si falta un término, para y pregunta.
- Sin tildes ni ñ en identificadores, archivos ni rutas. Si una palabra la lleva, usa un sinónimo
  (p. ej. "año" → `ejercicio` o `fecha`), nunca `anio`.
- Inglés solo donde lo exige la herramienta: palabras reservadas, hooks de React (`useReservas`),
  métodos HTTP, `id`, APIs de librerías. Excepción documentada en el glosario: `check_in` / `checkIn`.
- Verbos fijos: `obtener`, `listar`, `crear`, `actualizar`, `eliminar` (+ los del dominio: `reservar`,
  `cancelar`, `liberar`…). No mezcles (`getReservas` ✗).
- Por capa:
  - Variables y funciones: `camelCase` (`crearReserva`). Booleanos con `es`/`tiene`/`puede` (`esActiva`).
  - Tipos, interfaces y componentes: `PascalCase` (`Reserva`, `VistaSala`).
  - Constantes globales: `UPPER_SNAKE_CASE`.
  - Archivos: `kebab-case` (`crear-reserva.ts`); componentes React en `PascalCase.tsx`.
  - BD: tablas y columnas `snake_case` en singular (`reserva`, `biblioteca_id`).
  - Endpoints: `/api/` + recursos en plural `kebab-case` (`/api/bibliotecas/:id/salas`).
  - Valores de estado: idénticos al glosario (`no_presentada`).

## Reglas de código

- Nada de `any` ni de desactivar el tipado para que compile.
- **El cliente no es de confianza:** toda entrada se valida en la API con los esquemas de
  `packages/compartido`; la validación del frontend es solo ayuda al usuario.
- **Autorización en cada endpoint** (ADR-0003): sesión → rol → recurso. Recurso ajeno → `404`.
- **Tiempo:** instantes en `timestamptz`; interpretación siempre con la zona horaria IANA de la biblioteca;
  franjas semiabiertas `[inicio, fin)`. Prohibido usar la hora local del servidor o del navegador para reglas.
- **Concurrencia:** las invariantes críticas (p. ej. no solapamiento) se garantizan en la BD con restricciones
  y transacciones, no con "comprobar y luego insertar".
- Las reglas temporales se comprueban en cada petición; las tareas programadas solo aplican efectos secundarios.
- Errores de la API con formato uniforme y códigos HTTP correctos; nunca expongas trazas internas al cliente.
- Logs estructurados sin contraseñas, tokens ni datos personales innecesarios.
- Ningún secreto en el repositorio: variables en `.env` (ignorado) y documentadas en `.env.example`.
- Accesibilidad WCAG 2.2 AA en toda la interfaz: HTML semántico, etiquetas en formularios,
  uso completo con teclado, foco visible, contraste suficiente.

## Tests

- Cada criterio de aceptación tiene al menos un test cuyo nombre incluye su ID
  (p. ej. `CA-CHK-01.2: rechaza check-in a las 10:16`).
- **Nunca debilites, borres ni marques como omitido un test para que pase.** Si un test falla y crees que
  el test está mal, para y explícalo.
- Los tests de integración usan PostgreSQL real (Docker), no simulaciones de la BD.
- Prueba los valores límite de toda regla temporal (bordes del intervalo y sus vecinos).

## Git

- Conventional Commits en español e imperativo: `feat: crear endpoint de reserva`.
- Un commit por tarea; en el cuerpo, los IDs de tarea y requisitos (`T-05 · RF-04, CA-04.1`).
- No hagas commit ni push sin que te lo pida; nunca directamente en `main`.

## Definición de hecho de una tarea

- Cumple los CA que cita la tarea, con sus tests pasando.
- Tipado, lint y todos los tests en verde.
- Sin cambios fuera del alcance de la tarea.
- Resumen final: qué has hecho, IDs cubiertos, decisiones que hayas tenido que tomar y dudas abiertas.