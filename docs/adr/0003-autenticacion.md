# ADR-0003: Autenticación con Better Auth y sesiones en cookie; autorización en el servidor por rol y recurso

- **Estado:** Aceptada
- **Fecha:** 2026-12-16
- **Decide:** alumno, con propuesta del instructor
- **Relacionado con:** ADR-0001, ADR-0002, D-01, `docs/glossary.md` (rol, asignación, titular, registro), F01, F02

## Contexto
- Dos roles: estudiante y administrador. Cada administrador gestiona solo las bibliotecas que tiene
  asignadas; bibliotecas, administradores y asignaciones se crean como datos iniciales (D-01).
- Solo los estudiantes se registran por sí mismos. No hay inicio de sesión externo (no-objetivo).
- La autenticación es el área donde más vulnerabilidades se introducen al programarla desde cero.

## Opciones consideradas
1. **Autenticación propia** (hash de contraseñas, sesiones, cookies a mano): máximo aprendizaje, máximo
   riesgo de errores de seguridad.
2. **Token JWT guardado en `localStorage`:** sencillo, pero cualquier script inyectado (XSS) puede robarlo,
   y no se puede invalidar antes de que caduque.
3. **Proveedor externo gestionado** (Auth0, Clerk…): seguro y rápido, pero añade dependencia externa y
   se aprende menos sobre cómo funciona la autenticación.
4. **Better Auth:** librería de código abierto en TypeScript que se ejecuta dentro de nuestra API y guarda
   usuarios y sesiones en nuestra propia base de datos; integración documentada con Fastify.

## Decisión
- **Autenticación con Better Auth**, email y contraseña, **sesiones guardadas en la base de datos** y
  enviadas en una **cookie `httpOnly`, `Secure` y `SameSite=Lax`** (JavaScript no puede leerla).
  La versión concreta y la configuración se fijan en el plan de F01.
- El **registro público** solo crea estudiantes. Los administradores existen solo por datos iniciales.
- **Autorización siempre en el servidor**, en cada petición y en este orden:
  1. ¿Hay sesión válida? Si no → `401`.
  2. ¿El rol permite la acción? Si no → `403`.
  3. ¿El usuario tiene derecho sobre **ese recurso concreto**? (titular de la reserva; administrador con
     asignación a esa biblioteca). Si no → `404`, para no revelar que el recurso existe.
- El rol se guarda en el usuario; las asignaciones, en una tabla `asignacion` (administrador ↔ biblioteca).
- El frontend puede ocultar opciones según el rol, pero eso es solo experiencia de usuario: nunca sustituye
  a la comprobación del servidor.

## Consecuencias
- **Positivas:** almacenamiento de contraseñas y gestión de sesiones delegados en una librería contrastada;
  sesiones revocables; cookie inaccesible para scripts; autorización por recurso explícita y testeable
  (riesgo nº 1 de OWASP: control de acceso roto).
- **Negativas / costes aceptados:** dependencia de una librería externa (hay que seguir sus actualizaciones
  de seguridad); hay que proteger las peticiones que cambian datos frente a CSRF (se verificará en F01 con
  `SameSite` y las protecciones de la librería).
- **Seguimiento:** en F01, tests de autorización para cada combinación rol × recurso; revisar en M10.