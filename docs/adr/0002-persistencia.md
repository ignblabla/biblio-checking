# ADR-0002: PostgreSQL con Drizzle ORM, migraciones SQL versionadas e integridad en la base de datos

- **Estado:** Aceptada
- **Fecha:** 2026-12-16
- **Decide:** alumno, con propuesta del instructor
- **Relacionado con:** ADR-0001, `docs/glossary.md` (franja, solapamiento, zona horaria), riesgos de F03 y F04

## Contexto
- Dos reservas activas del mismo puesto nunca pueden solaparse, incluso con peticiones simultáneas (F04).
- Las horas se interpretan en la zona horaria de cada biblioteca; las franjas son semiabiertas [inicio, fin).
- Coste cero en la demo. El alumno no tiene experiencia previa con bases de datos.

## Opciones consideradas
1. **Motor:** PostgreSQL frente a otras bases de datos. PostgreSQL ofrece transacciones, restricciones
   de exclusión sobre rangos de tiempo (impiden solapamientos en la propia BD) y tipos de fecha con zona horaria.
2. **Proveedor gratuito para la demo:** Neon (1 GB por proyecto, suspensión automática tras 5 min sin uso
   y reactivación casi inmediata) frente a Render Postgres (caduca a los 30 días) y Supabase (pausa a los 7 días).
3. **Acceso desde TypeScript:**
   - **Drizzle ORM:** esquema en TypeScript muy cercano a SQL, migraciones en SQL legible, permite añadir SQL
     propio cuando hace falta (rangos, restricciones de exclusión).
   - **Prisma:** muy popular, pero no modela de forma nativa algunas capacidades avanzadas de Postgres que
     necesitamos, lo que obliga a mantener SQL manual fuera de su esquema.
   - **SQL a mano:** máximo control, pero mucho código repetitivo y sin tipos.

## Decisión
- **PostgreSQL** como única base de datos. **Neon** en la demo; **PostgreSQL local en Docker** para
  desarrollo y tests de integración (mismo motor que producción).
- **Drizzle ORM** con **migraciones SQL versionadas** en el repositorio (`apps/api/drizzle/`).
  Una migración aplicada nunca se edita: los cambios se hacen con migraciones nuevas.
- **Las reglas de integridad críticas viven en la base de datos**, no solo en el código: claves foráneas,
  unicidad, `CHECK` y, en F04, una restricción de exclusión que impida solapamientos entre reservas activas
  del mismo puesto. La base de datos es el árbitro final ante la concurrencia.
- **Tiempo:** todo instante se guarda como `timestamptz` (internamente en UTC). Cada biblioteca guarda su
  zona horaria IANA (p. ej. `Europe/Madrid`). La conversión a hora local se hace al mostrar o interpretar
  datos, siempre con la zona de la biblioteca, nunca con la del servidor ni la del dispositivo.
- **Nombres en la BD:** tablas y columnas en `snake_case` y en singular, igual que el glosario
  (`reserva`, `cierre_excepcional`, `biblioteca_id`).

## Consecuencias
- **Positivas:** garantías de integridad aunque haya errores en el código; tests de integración contra el
  mismo motor que producción; esquema legible para aprender SQL.
- **Negativas / costes aceptados:** hace falta Docker en local; algunas restricciones avanzadas se escriben
  en SQL a mano dentro de las migraciones; límite de 1 GB en la demo (más que suficiente para datos de demo).
- **Seguimiento:** el diseño concreto de la restricción de solapamiento se documentará en el plan de F04.