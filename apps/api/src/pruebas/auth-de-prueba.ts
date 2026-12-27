/**
 * Helpers compartidos por los tests de autenticación de la API. Solo los importan archivos `*.test.ts`: nunca el código
 * de la aplicación. El módulo no guarda estado: cada archivo de test crea sus propios recursos con
 * `crearRecursosDePrueba()` y los limpia en su propio `afterEach`.
 */
import { randomInt, randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';
import { construirApp, type OpcionesApp } from '../app.ts';
import { calcularHuellaIntento } from '../auth/limite-inicio-sesion.ts';
import type { ConexionBd } from '../bd/conexion.ts';
import { asignacion, biblioteca, intentoInicioSesion, session, user } from '../bd/esquema.ts';
import type { Config } from '../config.ts';
import { crearConfigDePrueba, DATOS_BIBLIOTECA, ORIGEN_WEB } from './config-de-prueba.ts';

export const RUTA_REGISTRO = '/api/auth/sign-up/email';
export const RUTA_INICIO_SESION = '/api/auth/sign-in/email';
export const RUTA_CIERRE_SESION = '/api/auth/sign-out';
export const RUTA_SESION = '/api/auth/get-session';
export const RUTA_ACTUALIZAR_USUARIO = '/api/auth/update-user';
export const RUTA_CAMBIO_CLAVE = '/api/auth/change-password';

export const NOMBRE_COOKIE_SESION = 'better-auth.session_token';
/** Con `Secure`, Better Auth antepone el prefijo `__Secure-` al nombre de la cookie. */
export const NOMBRE_COOKIE_SESION_SEGURA = `__Secure-${NOMBRE_COOKIE_SESION}`;
export const CLAVE_ANA = 'la clave de Ana para los tests';
const CLAVE_JAVIER = 'la clave de Javier para los tests';

export const MINUTO_MS = 60 * 1000;
export const HORA_MS = 60 * MINUTO_MS;
export const DIA_MS = 24 * HORA_MS;
/** Una sesión sin usar caduca a los 7 días (RF-F01-03). */
export const DURACION_SESION_MS = 7 * DIA_MS;

/** Una línea del log de la app, ya interpretada. */
export type Registro = Record<string, unknown>;

/** Recursos de un archivo de test: lo que crea y lo que hay que limpiar al terminar cada test. */
export type RecursosDePrueba = ReturnType<typeof crearRecursosDePrueba>;

/**
 * Crea los recursos de **un** archivo de test. Las listas de apps, emails e IP viven dentro del objeto devuelto, no en
 * el módulo: cada archivo llama a `limpiar` en su propio `afterEach`.
 */
export function crearRecursosDePrueba() {
  const appsAbiertas: FastifyInstance[] = [];
  const emailsCreados: string[] = [];
  const ipsUsadas: string[] = [];
  const bibliotecasCreadas: string[] = [];
  /** Peticiones a `/api/auth/` sin `x-forwarded-for`: `limpiar` falla si hay alguna. */
  const peticionesSinIp: string[] = [];

  return {
    /**
     * Construye la app recogiendo su log en memoria. `rutaWeb`: carpeta de la web compilada, si hace falta; `ahora`:
     * reloj del límite de inicio de sesión.
     */
    crearAppDePrueba(
      config: Config = crearConfigDePrueba(),
      opciones: Pick<OpcionesApp, 'rutaWeb' | 'ahora'> = {},
    ) {
      const lineas: string[] = [];
      const app = construirApp(config, {
        ...opciones,
        destinoLog: {
          write(linea) {
            lineas.push(linea);
          },
        },
      });
      // Sin IP, Better Auth usa 127.0.0.1 en los tests y deja en `rate_limit` una fila que `limpiar` no borra.
      app.addHook('onRequest', async (request) => {
        const tieneIp = request.headers['x-forwarded-for'] !== undefined;
        if (request.url.startsWith('/api/auth/') && !tieneIp) {
          peticionesSinIp.push(`${request.method} ${request.url}`);
        }
      });
      appsAbiertas.push(app);
      const registros = (): Registro[] => lineas.map((linea) => JSON.parse(linea) as Registro);
      return { app, lineas, registros };
    },

    /**
     * IP aleatoria para cada test: el límite de registros se guarda en la BD y dura una hora (D-F01-06), así que una IP
     * fija chocaría con ejecuciones anteriores.
     */
    nuevaIp(): string {
      const ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
      ipsUsadas.push(ip);
      return ip;
    },

    /** Email único; se apunta en minúsculas y recortado, como lo guarda la API, para borrarlo al terminar. */
    nuevoEmail(prefijo = 'ana'): string {
      const email = `${prefijo}-${randomUUID()}@ejemplo.es`;
      emailsCreados.push(email.toLowerCase());
      return email;
    },

    /**
     * Crea una biblioteca y la apunta para borrarla al terminar. El nombre lleva un sufijo único: la BD no admite
     * nombres repetidos y los archivos de test se ejecutan a la vez. Devuelve lo mismo que la lista de la administración.
     */
    async crearBiblioteca(
      conexion: ConexionBd,
      nombre: string,
      datos: Partial<typeof DATOS_BIBLIOTECA> = {},
    ) {
      const [creada] = await conexion.bd
        .insert(biblioteca)
        .values({ ...DATOS_BIBLIOTECA, ...datos, nombre: `${nombre} ${randomUUID()}` })
        .returning({ id: biblioteca.id, nombre: biblioteca.nombre });
      if (creada === undefined) throw new Error('no se ha creado la biblioteca');
      bibliotecasCreadas.push(creada.id);
      return creada;
    },

    /**
     * Cierra las apps abiertas y borra las bibliotecas (con sus asignaciones, en cascada), los usuarios y las filas de
     * `rate_limit` e `intento_inicio_sesion` creados por el test (las de `intento_inicio_sesion`, por la huella de cada email con cada IP y sin IP). La huella se calcula
     * con el secreto de `crearConfigDePrueba()`: un test que cambie `secretoAuth` dejaría sus filas de
     * `intento_inicio_sesion` sin borrar. Después de limpiar, falla si el test ha llamado a `/api/auth/` sin IP.
     */
    async limpiar(conexion: ConexionBd): Promise<void> {
      const sinIp = peticionesSinIp.splice(0);
      while (appsAbiertas.length > 0) {
        await appsAbiertas.pop()?.close();
      }
      if (bibliotecasCreadas.length > 0) {
        await conexion.bd
          .delete(biblioteca)
          .where(inArray(biblioteca.id, bibliotecasCreadas.splice(0)));
      }
      const { secretoAuth } = crearConfigDePrueba();
      const huellas = emailsCreados.flatMap((email) =>
        [...ipsUsadas, null].map((ip) => calcularHuellaIntento(secretoAuth, email, ip)),
      );
      if (huellas.length > 0) {
        await conexion.bd
          .delete(intentoInicioSesion)
          .where(inArray(intentoInicioSesion.clave, huellas));
      }
      if (emailsCreados.length > 0) {
        // Las filas de `account` y `session` se borran en cascada.
        await conexion.bd.delete(user).where(inArray(user.email, emailsCreados.splice(0)));
      }
      for (const ip of ipsUsadas.splice(0)) {
        await conexion.bd.execute(sql`delete from rate_limit where key like ${`${ip}|%`}`);
      }
      if (sinIp.length > 0) {
        throw new Error(`peticiones de test sin x-forwarded-for: ${sinIp.join(', ')}`);
      }
    },
  };
}

/** Lista de cabeceras `Set-Cookie` de una respuesta. */
export function obtenerSetCookies(respuesta: LightMyRequestResponse): string[] {
  const setCookie = respuesta.headers['set-cookie'];
  return Array.isArray(setCookie) ? setCookie : setCookie === undefined ? [] : [setCookie];
}

/** `Set-Cookie` completa de la cookie de sesión, o `undefined` si la respuesta no la trae. */
export function buscarSetCookieSesion(
  respuesta: LightMyRequestResponse,
  nombre = NOMBRE_COOKIE_SESION,
): string | undefined {
  return obtenerSetCookies(respuesta).find((cookie) => cookie.startsWith(`${nombre}=`));
}

/** Cabecera `cookie` con la cookie de sesión de la respuesta. */
export function obtenerCookieSesion(
  respuesta: LightMyRequestResponse,
  nombre = NOMBRE_COOKIE_SESION,
): string {
  const setCookie = buscarSetCookieSesion(respuesta, nombre);
  if (setCookie === undefined) throw new Error('la respuesta no trae la cookie de sesión');
  return setCookie.split(';')[0] ?? '';
}

/** Atributos de una cabecera `Set-Cookie`, en minúsculas y sin el par nombre=valor. */
export function obtenerAtributos(setCookie: string): string[] {
  return setCookie
    .split(';')
    .slice(1)
    .map((atributo) => atributo.trim().toLowerCase());
}

/** Registro por la API desde el origen de la web y la IP indicada. */
export function registrar(app: FastifyInstance, datos: Record<string, unknown>, ip: string) {
  return app.inject({
    method: 'POST',
    url: RUTA_REGISTRO,
    headers: { origin: ORIGEN_WEB, 'x-forwarded-for': ip },
    payload: datos,
  });
}

/** Inicio de sesión por la API desde el origen de la web y la IP indicada. */
export function iniciarSesion(app: FastifyInstance, email: string, clave: string, ip: string) {
  return app.inject({
    method: 'POST',
    url: RUTA_INICIO_SESION,
    headers: { origin: ORIGEN_WEB, 'x-forwarded-for': ip },
    payload: { email, password: clave },
  });
}

/** `POST` con la cookie de sesión, desde el origen de la web y la IP indicada. */
export function enviarConSesion(
  app: FastifyInstance,
  url: string,
  cookie: string,
  cuerpo: Record<string, unknown>,
  ip: string,
) {
  return app.inject({
    method: 'POST',
    url,
    headers: { cookie, origin: ORIGEN_WEB, 'x-forwarded-for': ip },
    payload: cuerpo,
  });
}

/** Sesión actual según la API: el cuerpo de `get-session` (`null` si no hay sesión válida). */
export async function obtenerSesion(
  app: FastifyInstance,
  cookie: string,
  ip: string,
): Promise<unknown> {
  const respuesta = await app.inject({
    method: 'GET',
    url: RUTA_SESION,
    headers: { cookie, 'x-forwarded-for': ip },
  });
  expect(respuesta.statusCode).toBe(200);
  return respuesta.json();
}

/**
 * Token de la sesión iniciada, sacado de la cookie (`token.firma`): la API no lo devuelve en el cuerpo (C-07). Falla si
 * no tiene el formato de Better Auth: con un token mal extraído, "el log no contiene el token" pasaría en falso.
 */
export function obtenerToken(
  respuesta: LightMyRequestResponse,
  nombre = NOMBRE_COOKIE_SESION,
): string {
  const cookie = obtenerCookieSesion(respuesta, nombre);
  const valor = decodeURIComponent(cookie.slice(`${nombre}=`.length));
  const token = valor.slice(0, valor.lastIndexOf('.'));
  if (!/^[A-Za-z0-9]{32}$/.test(token)) {
    throw new Error('la cookie de sesión no tiene el formato token.firma');
  }
  return token;
}

/** Registra a Ana con un email nuevo y devuelve su email, su id y la cookie de la sesión del registro. */
export async function registrarAna(
  app: FastifyInstance,
  conexion: ConexionBd,
  recursos: RecursosDePrueba,
  ip: string,
) {
  const email = recursos.nuevoEmail();
  const respuesta = await registrar(app, { email, name: 'Ana', password: CLAVE_ANA }, ip);
  expect(respuesta.statusCode, 'registro de Ana').toBe(200);
  const [cuenta] = await conexion.bd.select().from(user).where(eq(user.email, email));
  if (cuenta === undefined) throw new Error('no se ha creado la cuenta de Ana');
  return { email, id: cuenta.id, cookie: obtenerCookieSesion(respuesta) };
}

/**
 * Registra a Javier por la API y le da el rol administrador en la BD: el registro solo crea estudiantes (CA-F01-01.6).
 * La cookie es la de la sesión del registro.
 */
export async function registrarAdministrador(
  app: FastifyInstance,
  conexion: ConexionBd,
  recursos: RecursosDePrueba,
  ip: string,
) {
  const email = recursos.nuevoEmail('javier');
  const respuesta = await registrar(app, { email, name: 'Javier', password: CLAVE_JAVIER }, ip);
  expect(respuesta.statusCode, 'registro de Javier').toBe(200);
  const [cuenta] = await conexion.bd
    .update(user)
    .set({ rol: 'administrador' })
    .where(eq(user.email, email))
    .returning();
  if (cuenta === undefined) throw new Error('no se ha creado la cuenta de Javier');
  return {
    email,
    id: cuenta.id,
    cookie: obtenerCookieSesion(respuesta),
    token: obtenerToken(respuesta),
  };
}

/** Asigna una biblioteca a un usuario. La fila se borra en cascada con la biblioteca o con el usuario. */
export async function asignarBiblioteca(
  conexion: ConexionBd,
  administradorId: string,
  bibliotecaId: string,
): Promise<void> {
  await conexion.bd.insert(asignacion).values({ administradorId, bibliotecaId });
}

/**
 * Mueve las fechas de una sesión en la BD (plan de F01, §8): la sesión se prolongó por última vez en `prolongada`,
 * así que caduca 7 días después (D-F01-04).
 */
export async function moverSesion(
  conexion: ConexionBd,
  token: string,
  fechas: { creada: Date; prolongada: Date },
): Promise<void> {
  await conexion.bd
    .update(session)
    .set({
      createdAt: fechas.creada,
      updatedAt: fechas.prolongada,
      expiresAt: new Date(fechas.prolongada.getTime() + DURACION_SESION_MS),
    })
    .where(eq(session.token, token));
}

/** Caducidad de una sesión en la BD, o `undefined` si la sesión no existe. */
export async function obtenerCaducidad(
  conexion: ConexionBd,
  token: string,
): Promise<Date | undefined> {
  const [fila] = await conexion.bd
    .select({ expiresAt: session.expiresAt })
    .from(session)
    .where(eq(session.token, token));
  return fila?.expiresAt;
}

/** La respuesta envía la cookie de sesión renovada: el mismo token, 7 días más y los atributos de D-F01-04. */
export function comprobarCookieRenovada(respuesta: LightMyRequestResponse, token: string): void {
  expect(obtenerToken(respuesta)).toBe(token);
  expect(obtenerAtributos(buscarSetCookieSesion(respuesta) ?? '')).toEqual(
    expect.arrayContaining([
      `max-age=${DURACION_SESION_MS / 1000}`,
      'httponly',
      'samesite=lax',
      'path=/',
    ]),
  );
}

/** Registra a Ana, inicia sesión con ella y devuelve la cookie y el token de esa sesión. */
export async function iniciarSesionAna(
  app: FastifyInstance,
  conexion: ConexionBd,
  recursos: RecursosDePrueba,
  ip: string,
) {
  const ana = await registrarAna(app, conexion, recursos, ip);
  const respuesta = await iniciarSesion(app, ana.email, CLAVE_ANA, ip);
  expect(respuesta.statusCode, 'inicio de sesión de Ana').toBe(200);
  return { ...ana, cookie: obtenerCookieSesion(respuesta), token: obtenerToken(respuesta) };
}
