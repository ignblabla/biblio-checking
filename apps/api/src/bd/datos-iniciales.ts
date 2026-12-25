import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { isAPIError } from 'better-auth/api';
import { and, eq, inArray } from 'drizzle-orm';
import { crearAuth, type LogAuth } from '../auth/auth.ts';
import {
  AYUDA_ENV,
  AYUDA_README,
  type Config,
  ErrorConfig,
  obtenerClavesDemo,
  obtenerConfig,
} from '../config.ts';
import { CUENTAS_DEMO } from '../modulos/cuentas-demo/servicio.ts';
import { esCodigo, resumirCausas } from '../plugins/logs.ts';
import {
  type BibliotecaPreparada,
  BIBLIOTECAS_INICIALES,
  cargarCatalogo,
  prepararBiblioteca,
} from './catalogo-inicial.ts';
import { type ConexionBd, crearConexionBd } from './conexion.ts';
import { account, asignacion, biblioteca, session, user } from './esquema.ts';

// Script `bd:datos-iniciales` (plan de F01, D-F01-11). A diferencia de `bd:comprobar`, admite una BD que no sea local:
// también se ejecuta en el build de Render.

/** Bibliotecas del administrador de demo. "Sur" queda sin asignar. */
const BIBLIOTECAS_ASIGNADAS = ['Central', 'Norte'];

/** Los datos que ya hay en la BD impiden cargar los iniciales. Su mensaje se puede mostrar: nunca lleva claves. */
export class ErrorDatosIniciales extends Error {
  override name = 'ErrorDatosIniciales';
}

/** Conexión o transacción. */
type Bd = Pick<ConexionBd, 'bd'>;
type Auth = ReturnType<typeof crearAuth>;
type CuentaInicial = (typeof CUENTAS_DEMO)[number];

/** Los errores llegan como excepciones y los describe `describirFallo`: los logs de la librería no hacen falta. */
const LOG_SILENCIOSO: LogAuth = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

/**
 * Crea la cuenta como un registro y le da su rol y `es_demo`. El registro inicia sesión: se borra aquí, antes de que se
 * confirme la transacción, así que esa sesión nunca llega a existir para nadie.
 */
async function crearCuentaDemo(
  { bd }: Bd,
  auth: Auth,
  { rol, email, nombre }: CuentaInicial,
  clave: string,
): Promise<string> {
  const { user: creada } = await auth.api.signUpEmail({
    body: { email, name: nombre, password: clave },
  });
  await bd.update(user).set({ rol, esDemo: true }).where(eq(user.id, creada.id));
  await bd.delete(session).where(eq(session.userId, creada.id));
  return creada.id;
}

/** Si la clave de la configuración no es la guardada, la cambia y cierra las sesiones de la cuenta. */
async function actualizarClaveDemo(
  { bd }: Bd,
  auth: Auth,
  idUsuario: string,
  clave: string,
): Promise<boolean> {
  const esCredencial = and(eq(account.userId, idUsuario), eq(account.providerId, 'credential'));
  const [credencial] = await bd
    .select({ hash: account.password })
    .from(account)
    .where(esCredencial);
  if (credencial === undefined || credencial.hash === null) {
    throw new ErrorDatosIniciales('Una cuenta de demo no tiene contraseña guardada.');
  }
  const { password } = await auth.$context;
  if (await password.verify({ hash: credencial.hash, password: clave })) return false;

  await bd
    .update(account)
    .set({ password: await password.hash(clave) })
    .where(esCredencial);
  await bd.delete(session).where(eq(session.userId, idUsuario));
  return true;
}

/** Crea la cuenta o pone al día su clave. Nunca da `rol` ni `es_demo` a una cuenta que ya existía. */
async function cargarCuentaDemo(
  conexion: Bd,
  auth: Auth,
  cuenta: CuentaInicial,
  clave: string,
): Promise<{ id: string; acciones: string[] }> {
  const [existente] = await conexion.bd
    .select({ id: user.id, rol: user.rol, esDemo: user.esDemo })
    .from(user)
    .where(eq(user.email, cuenta.email));
  if (existente === undefined) {
    const id = await crearCuentaDemo(conexion, auth, cuenta, clave);
    return { id, acciones: [`cuenta de demo creada: ${cuenta.rol}`] };
  }
  if (!existente.esDemo) {
    throw new ErrorDatosIniciales(
      `Ya existe una cuenta con el email ${cuenta.email} que no es de demo. No se ha cambiado nada.`,
    );
  }
  if (existente.rol !== cuenta.rol) {
    throw new ErrorDatosIniciales(
      `La cuenta de demo ${cuenta.email} no tiene el rol ${cuenta.rol}. No se ha cambiado nada.`,
    );
  }
  const esActualizada = await actualizarClaveDemo(conexion, auth, existente.id, clave);
  return {
    id: existente.id,
    acciones: esActualizada ? [`clave de demo actualizada: ${cuenta.rol}`] : [],
  };
}

/**
 * Crea la biblioteca, o pone al día su dirección y su zona horaria conservando su id. El catálogo se carga una sola vez,
 * según `tiene_catalogo_inicial`: mirar si está vacío haría reaparecer lo que un administrador ha borrado (D-F02-07).
 */
async function cargarBiblioteca(
  { bd }: Bd,
  { nombre, direccion, zonaHoraria, catalogo }: BibliotecaPreparada,
): Promise<void> {
  const [guardada] = await bd
    .insert(biblioteca)
    .values({ nombre, direccion, zonaHoraria })
    .onConflictDoUpdate({ target: biblioteca.nombre, set: { direccion, zonaHoraria } })
    .returning({ id: biblioteca.id, tieneCatalogoInicial: biblioteca.tieneCatalogoInicial });
  if (guardada === undefined) throw new Error('No se ha guardado la biblioteca');
  if (guardada.tieneCatalogoInicial) return;

  await cargarCatalogo(bd, guardada.id, catalogo);
  await bd
    .update(biblioteca)
    .set({ tieneCatalogoInicial: true })
    .where(eq(biblioteca.id, guardada.id));
}

async function cargar(config: Config, conexion: Bd): Promise<string[]> {
  // Antes de escribir nada: si un dato inicial no es válido, falla aquí.
  const bibliotecas = BIBLIOTECAS_INICIALES.map(prepararBiblioteca);
  const claves = obtenerClavesDemo(config);
  const auth = crearAuth(config, conexion, LOG_SILENCIOSO);
  const { bd } = conexion;
  const acciones: string[] = [];

  for (const datos of bibliotecas) await cargarBiblioteca(conexion, datos);
  const asignadas = await bd
    .select({ id: biblioteca.id })
    .from(biblioteca)
    .where(inArray(biblioteca.nombre, BIBLIOTECAS_ASIGNADAS))
    .orderBy(biblioteca.nombre);

  for (const cuenta of CUENTAS_DEMO) {
    const { id, acciones: nuevas } = await cargarCuentaDemo(
      conexion,
      auth,
      cuenta,
      claves[cuenta.rol],
    );
    acciones.push(...nuevas);
    if (cuenta.rol === 'administrador') {
      await bd
        .insert(asignacion)
        .values(asignadas.map((fila) => ({ administradorId: id, bibliotecaId: fila.id })))
        .onConflictDoNothing();
    }
  }
  return acciones;
}

/**
 * Carga los datos iniciales en **una** transacción: si algo falla o el proceso se corta, no queda nada a medias.
 * Idempotente: añade lo que falta y pone al día la dirección y la zona horaria de las bibliotecas. Devuelve lo que ha
 * hecho con las cuentas, ya confirmado y sin claves.
 */
export async function cargarDatosIniciales(
  config: Config,
  conexion: ConexionBd,
): Promise<string[]> {
  return conexion.bd.transaction((bd) => cargar(config, { bd }));
}

/**
 * Tipo y código de un error no previsto y de sus causas, nunca su mensaje: el de Drizzle lleva el email y el hash de la
 * contraseña. Better Auth guarda su código en `body`, donde `resumirCausas` no mira; si no es válido, el número HTTP.
 */
function describirCausa(error: unknown): string {
  if (!isAPIError(error)) return resumirCausas(error);
  const codigo: unknown = error.body?.code;
  return `APIError (${esCodigo(codigo) ? codigo : error.statusCode})`;
}

/** Texto para la salida de error, con lo que hay que hacer (D-F00-23). */
export function describirFallo(error: unknown): string {
  if (error instanceof ErrorConfig) return `${error.message}. ${AYUDA_ENV}`;
  if (error instanceof ErrorDatosIniciales) return `${error.message} ${AYUDA_README}`;
  return `No se han podido cargar los datos iniciales: ${describirCausa(error)}. ${AYUDA_README}`;
}

/** Ejecuta el script y devuelve las líneas que hay que escribir. */
async function ejecutar(): Promise<string[]> {
  const config = obtenerConfig(process.env);
  // Antes de conectar: sin las claves no hay nada que hacer.
  obtenerClavesDemo(config);
  const conexion = crearConexionBd(config.urlBd);
  try {
    return [...(await cargarDatosIniciales(config, conexion)), 'datos iniciales cargados'];
  } finally {
    await conexion.pool.end();
  }
}

if (import.meta.main) {
  // D-F00-13: carga el .env de la raíz solo si existe y sin sobrescribir variables.
  const rutaEnv = resolve(import.meta.dirname, '../../../../.env');
  if (existsSync(rutaEnv)) {
    process.loadEnvFile(rutaEnv);
  }
  try {
    const lineas = await ejecutar();
    process.stdout.write(`${lineas.join('\n')}\n`);
  } catch (error) {
    process.stderr.write(`${describirFallo(error)}\n`);
    process.exitCode = 1;
  }
}
