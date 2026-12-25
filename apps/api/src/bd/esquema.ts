// Esquema de Drizzle: tablas de la base de datos en TypeScript (plan de F00, §2).
// Punto de entrada único: drizzle-kit y la conexión ven aquí también las tablas de Better Auth (D-F01-01).
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from './esquema-auth.ts';

export * from './esquema-auth.ts';

/**
 * Biblioteca (plan de F01, §4; plan de F02, §4). Que `zona_horaria` sea un nombre IANA lo comprueba
 * `bd:datos-iniciales`, la única vía para crear bibliotecas (D-01).
 */
export const biblioteca = pgTable(
  'biblioteca',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    nombre: text('nombre').notNull(),
    direccion: text('direccion').notNull(),
    zonaHoraria: text('zona_horaria').notNull(),
    /** Verdadero desde que se carga su catálogo inicial, aunque después se borre todo (D-F02-07). */
    tieneCatalogoInicial: boolean('tiene_catalogo_inicial').default(false).notNull(),
  },
  (tabla) => [
    unique('biblioteca_nombre_unico').on(tabla.nombre),
    check('biblioteca_nombre_no_vacio', sql`btrim(${tabla.nombre}) <> ''`),
    check('biblioteca_direccion_no_vacia', sql`btrim(${tabla.direccion}) <> ''`),
  ],
);

/**
 * Sala de una biblioteca (plan de F02, §4). El índice fija las reglas del idioma: que "ÁMBAR" y "Ámbar" sean el mismo
 * nombre no depende de cómo se creó cada BD (D-F02-09).
 */
export const sala = pgTable(
  'sala',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    bibliotecaId: uuid('biblioteca_id')
      .notNull()
      .references(() => biblioteca.id, { onDelete: 'cascade' }),
    nombre: text('nombre').notNull(),
  },
  (tabla) => [
    uniqueIndex('sala_biblioteca_nombre_unico').on(
      tabla.bibliotecaId,
      sql`lower(${tabla.nombre} collate "es-x-icu")`,
    ),
    check('sala_nombre_longitud', sql`char_length(${tabla.nombre}) between 1 and 60`),
    check('sala_nombre_sin_espacios', sql`${tabla.nombre} = btrim(${tabla.nombre})`),
  ],
);

/** Puesto de una sala (plan de F02, §4). Su código, como `A-05`, no se guarda: se forma con fila y número (D-F02-11). */
export const puesto = pgTable(
  'puesto',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    salaId: uuid('sala_id')
      .notNull()
      .references(() => sala.id, { onDelete: 'cascade' }),
    fila: text('fila').notNull(),
    numero: smallint('numero').notNull(),
    habilitado: boolean('habilitado').default(true).notNull(),
  },
  (tabla) => [
    unique('puesto_sala_fila_numero_unico').on(tabla.salaId, tabla.fila, tabla.numero),
    check('puesto_fila_valida', sql`${tabla.fila} ~ '^[A-Z]$'`),
    check('puesto_numero_valido', sql`${tabla.numero} between 1 and 30`),
  ],
);

/**
 * Periodo de apertura de un día, de 1 (lunes) a 7 (domingo). Un día sin fila está cerrado. Las horas se interpretan con
 * la zona horaria de la biblioteca, y el cierre puede ser `24:00` (D-F02-01).
 */
export const horarioDia = pgTable(
  'horario_dia',
  {
    bibliotecaId: uuid('biblioteca_id')
      .notNull()
      .references(() => biblioteca.id, { onDelete: 'cascade' }),
    dia: smallint('dia').notNull(),
    horaApertura: time('hora_apertura').notNull(),
    horaCierre: time('hora_cierre').notNull(),
  },
  (tabla) => [
    primaryKey({ columns: [tabla.bibliotecaId, tabla.dia] }),
    check('horario_dia_dia_valido', sql`${tabla.dia} between 1 and 7`),
    check('horario_dia_cierre_posterior', sql`${tabla.horaCierre} > ${tabla.horaApertura}`),
    check(
      'horario_dia_intervalos',
      sql`mod(extract(epoch from ${tabla.horaApertura}), 1800) = 0 and mod(extract(epoch from ${tabla.horaCierre}), 1800) = 0`,
    ),
  ],
);

/**
 * Hora del primer cambio del catálogo de demo desde el último restablecimiento; vacía si no hay cambios (D-F02-06). Tiene
 * una sola fila, que crea la migración: su clave solo admite `true`.
 */
export const restablecimientoDemo = pgTable(
  'restablecimiento_demo',
  {
    id: boolean('id').default(true).primaryKey(),
    primerCambio: timestamp('primer_cambio', { withTimezone: true }),
  },
  (tabla) => [check('restablecimiento_demo_fila_unica', sql`${tabla.id}`)],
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
