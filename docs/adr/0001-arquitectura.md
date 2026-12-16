# ADR-0001: Monolito modular con API propia en TypeScript, SPA React y PostgreSQL

- **Estado:** Aceptada
- **Fecha:** 2026-12-16
- **Decide:** alumno (propietario del proyecto), con propuesta del instructor
- **Relacionado con:** `docs/product/vision.md` (§5–§7), `docs/product/feature-map.md` (riesgos F03, F04, F06, F07, F09), D-01, ADR-0002, ADR-0003

## Contexto
SitioLibre necesita:
- Evitar dobles reservas aunque dos estudiantes reserven el mismo puesto a la vez (riesgo de F04).
- Interpretar correctamente horas en la zona horaria de cada biblioteca (riesgo de F03).
- Ejecutar tareas sin intervención de usuarios: liberar reservas no presentadas, recordatorios, lista de espera (F06–F08).
- Autorizar por rol y por biblioteca asignada (D-01).
- Una pasarela de pagos simulada que pueda sustituirse por una real (F09).
- Tests derivados de los criterios de aceptación en todos los niveles.
- Coste cero: solo planes gratuitos.
- Ser un proyecto de aprendizaje de backend transferible al trabajo del alumno, que viene de React.

Restricciones de los planes gratuitos (diciembre de 2026): los servidores web gratuitos se duermen
tras un periodo sin tráfico (Render: 15 min, ~1 min en despertar); los cron gratuitos de Vercel solo
se ejecutan una vez al día; los proyectos gratuitos de Supabase se pausan tras 7 días de poca actividad.

## Opciones consideradas
1. **A · BaaS (Supabase):** Postgres + Auth + API generada + RLS + Edge Functions + pg_cron.
   Pros: menos código, tareas programadas dentro de la BD, autorización con RLS.
   Contras: lógica de negocio repartida entre SQL, políticas RLS y funciones (difícil de testear y de
   revisar contra la spec); aprendizaje ligado al proveedor; pausa por inactividad.
2. **B · API propia en TypeScript + SPA React + PostgreSQL.**
   Pros: toda la lógica de negocio en un único lugar y lenguaje; la más testeable desde los criterios;
   la pasarela sustituible encaja como interfaz con varias implementaciones; esquema estándar en la industria.
   Contras: más código; autenticación bajo nuestra responsabilidad (mitigado en ADR-0003);
   el servidor gratuito se duerme; tareas programadas con un reloj externo.
3. **C · Full-stack Next.js en Vercel + PostgreSQL.**
   Pros: un único proyecto y despliegue; React también en servidor.
   Contras: curva propia del framework; frontera cliente/servidor difusa (riesgo de filtrar al navegador
   lo que debía quedarse en el servidor); límites de las funciones serverless; también necesita reloj externo.

## Decisión
Se elige la **opción B**, como **monolito modular** (una sola aplicación desplegable, organizada
internamente por módulos de dominio):

- **Lenguaje:** TypeScript en modo estricto en todo el repositorio. Node.js 26 (LTS).
- **Monorepo** con pnpm workspaces:
  - `apps/web`: SPA en React + Vite.
  - `apps/api`: API REST con Fastify (validación por esquemas, buen soporte de TypeScript, ligera;
    preferida a Express, que no trae validación ni tipado, y a NestJS, cuya complejidad no compensa aquí).
  - `packages/compartido`: esquemas de validación (Zod) y tipos compartidos entre web y API, para que
    el contrato se defina una sola vez.
- **Persistencia:** PostgreSQL (detalle en ADR-0002).
- **Autenticación:** librería contrastada dentro de la API (detalle en ADR-0003).
- **Mismo origen:** en la demo, un único servicio web sirve la API bajo `/api` y la SPA compilada en el
  resto de rutas. En desarrollo, Vite redirige `/api` a la API local. Así la cookie de sesión es de
  primera parte y se evita CORS con credenciales; con frontend y API en dominios distintos, la cookie
  pasaría a ser de terceros, que los navegadores restringen cada vez más.
- **Hosting de la demo:** Render (servicio web gratuito) + Neon (PostgreSQL gratuito).
- **Tareas programadas:** endpoint interno protegido con un secreto, invocado periódicamente por un
  programador externo (GitHub Actions). Se concretará en las features que lo necesiten (F06/F07).
  **Principio:** la corrección nunca depende de que el reloj llegue a tiempo; las reglas temporales
  se comprueban en cada petición y la tarea programada solo aplica efectos secundarios.

## Consecuencias
- **Positivas:** lógica de negocio centralizada y testeable; contrato compartido web↔API;
  aprendizaje de backend estándar; despliegue único y sencillo.
- **Negativas / costes aceptados:**
  - Primera visita tras inactividad ≈ 1 minuto (el servidor gratuito despierta). Se documentará en el README.
  - Más código que escribir y revisar que con un BaaS.
  - Las tareas programadas pueden llegar con minutos de retraso (aceptable por el principio anterior).
- **Seguimiento:** revisar los límites de Render y Neon al desplegar F00; si cambian, nuevo ADR.