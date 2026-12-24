// Esquema de Drizzle: tablas de la base de datos en TypeScript (plan de F00, §2).
// Punto de entrada único: drizzle-kit y la conexión ven aquí también las tablas de Better Auth (D-F01-01).
import { sql } from 'drizzle-orm';
import {
  check,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from './esquema-auth.ts';

export * from './esquema-auth.ts';

/** Biblioteca (plan de F01, §4). En F01 solo tiene nombre: F02 añade el resto de sus datos. */
export const biblioteca = pgTable(
  'biblioteca',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    nombre: text('nombre').notNull(),
  },
  (tabla) => [
    unique('biblioteca_nombre_unico').on(tabla.nombre),
    check('biblioteca_nombre_no_vacio', sql`btrim(${tabla.nombre}) <> ''`),
  ],
);

/**
 * Asignación de una biblioteca a un administrador (plan de F01, §4; ADR-0003). Que el usuario sea administrador
 * no lo comprueba la BD: lo garantiza `bd:datos-iniciales`, la única vía para crear asignaciones (D-01).
 */
export const asignacion = pgTable(
  'asignacion',
  {
    administradorId: text('administrador_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    bibliotecaId: uuid('biblioteca_id')
      .notNull()
      .references(() => biblioteca.id, { onDelete: 'cascade' }),
  },
  (tabla) => [primaryKey({ columns: [tabla.administradorId, tabla.bibliotecaId] })],
);

/**
 * Intentos fallidos de inicio de sesión por combinación de email e IP (plan de F01, D-F01-05 y §4).
 * `clave` es un HMAC: la tabla nunca guarda el email. `bloqueado_hasta` solo se rellena al bloquear.
 */
export const intentoInicioSesion = pgTable(
  'intento_inicio_sesion',
  {
    clave: text('clave').primaryKey(),
    fallos: integer('fallos').notNull(),
    primerFallo: timestamp('primer_fallo', { withTimezone: true }).notNull(),
    bloqueadoHasta: timestamp('bloqueado_hasta', { withTimezone: true }),
  },
  (tabla) => [check('intento_inicio_sesion_fallos_positivo', sql`${tabla.fallos} >= 1`)],
);
