CREATE TABLE "horario_dia" (
	"biblioteca_id" uuid NOT NULL,
	"dia" smallint NOT NULL,
	"hora_apertura" time NOT NULL,
	"hora_cierre" time NOT NULL,
	CONSTRAINT "horario_dia_biblioteca_id_dia_pk" PRIMARY KEY("biblioteca_id","dia"),
	CONSTRAINT "horario_dia_dia_valido" CHECK ("horario_dia"."dia" between 1 and 7),
	CONSTRAINT "horario_dia_cierre_posterior" CHECK ("horario_dia"."hora_cierre" > "horario_dia"."hora_apertura"),
	CONSTRAINT "horario_dia_intervalos" CHECK (mod(extract(epoch from "horario_dia"."hora_apertura"), 1800) = 0 and mod(extract(epoch from "horario_dia"."hora_cierre"), 1800) = 0)
);
--> statement-breakpoint
CREATE TABLE "puesto" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sala_id" uuid NOT NULL,
	"fila" text NOT NULL,
	"numero" smallint NOT NULL,
	"habilitado" boolean DEFAULT true NOT NULL,
	CONSTRAINT "puesto_sala_fila_numero_unico" UNIQUE("sala_id","fila","numero"),
	CONSTRAINT "puesto_fila_valida" CHECK ("puesto"."fila" ~ '^[A-Z]$'),
	CONSTRAINT "puesto_numero_valido" CHECK ("puesto"."numero" between 1 and 30)
);
--> statement-breakpoint
CREATE TABLE "restablecimiento_demo" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"primer_cambio" timestamp with time zone,
	CONSTRAINT "restablecimiento_demo_fila_unica" CHECK ("restablecimiento_demo"."id")
);
--> statement-breakpoint
CREATE TABLE "sala" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"biblioteca_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	CONSTRAINT "sala_nombre_longitud" CHECK (char_length("sala"."nombre") between 1 and 60),
	CONSTRAINT "sala_nombre_sin_espacios" CHECK ("sala"."nombre" = btrim("sala"."nombre"))
);
--> statement-breakpoint
-- Retoque a mano (plan de F02, §4): la única fila de la tabla.
INSERT INTO "restablecimiento_demo" ("id") VALUES (true);--> statement-breakpoint
-- Retoque a mano (D-F02-02): ya hay bibliotecas. Las columnas se añaden con nulos, se rellenan y pasan a NOT NULL.
-- Los valores de relleno los sustituye bd:datos-iniciales, que se ejecuta justo después.
ALTER TABLE "biblioteca" ADD COLUMN "direccion" text;--> statement-breakpoint
ALTER TABLE "biblioteca" ADD COLUMN "zona_horaria" text;--> statement-breakpoint
ALTER TABLE "biblioteca" ADD COLUMN "tiene_catalogo_inicial" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "biblioteca" SET "direccion" = 'Dirección pendiente', "zona_horaria" = 'Europe/Madrid';--> statement-breakpoint
ALTER TABLE "biblioteca" ALTER COLUMN "direccion" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "biblioteca" ALTER COLUMN "zona_horaria" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "horario_dia" ADD CONSTRAINT "horario_dia_biblioteca_id_biblioteca_id_fk" FOREIGN KEY ("biblioteca_id") REFERENCES "public"."biblioteca"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "puesto" ADD CONSTRAINT "puesto_sala_id_sala_id_fk" FOREIGN KEY ("sala_id") REFERENCES "public"."sala"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sala" ADD CONSTRAINT "sala_biblioteca_id_biblioteca_id_fk" FOREIGN KEY ("biblioteca_id") REFERENCES "public"."biblioteca"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sala_biblioteca_nombre_unico" ON "sala" USING btree ("biblioteca_id",lower("nombre" collate "es-x-icu"));--> statement-breakpoint
ALTER TABLE "biblioteca" ADD CONSTRAINT "biblioteca_direccion_no_vacia" CHECK (btrim("biblioteca"."direccion") <> '');