import { inferAdditionalFields } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import { type DatosInicioSesion, type DatosRegistro, Rol } from 'compartido/cuentas';
import { type CampoError, RespuestaError } from 'compartido/errores';
import { useState } from 'react';
import { anotarCierre, haHabidoOtroCierre, iniciarCierre, terminarCierre } from './navegacion.ts';

/** Límite de la consulta de la sesión (C-10): el mismo que el de la consulta de salud. */
export const LIMITE_SESION_MS = 6000;
/** Límite de los envíos (C-14): más amplio, porque un registro cortado puede haberse completado. */
export const LIMITE_ENVIO_MS = 15_000;

export const MENSAJE_SIN_CONEXION = 'No se puede conectar con el servidor';
export const MENSAJE_CIERRE_FALLIDO = 'No se ha podido cerrar la sesión. Inténtalo de nuevo';

const RUTA_CONSULTA_SESION = '/get-session';

/**
 * `fetch` con límite de tiempo, que incluye leer el cuerpo (D-F01-12). El cliente de Better Auth no tiene límite e ignora
 * su opción `timeout` al consultar la sesión. Se cancela con una señal propia: si se usara la del cliente, este creería
 * que otra consulta ha sustituido a la actual y nunca saldría de "comprobando".
 */
async function fetchConLimite(
  url: string | URL | Request,
  opciones: RequestInit = {},
): Promise<Response> {
  const direccion = url instanceof Request ? url.url : String(url);
  const [ruta = ''] = direccion.split('?', 1);
  const limite = ruta.endsWith(RUTA_CONSULTA_SESION) ? LIMITE_SESION_MS : LIMITE_ENVIO_MS;

  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), limite);
  const senales = [controlador.signal, ...(opciones.signal ? [opciones.signal] : [])];
  try {
    const respuesta = await fetch(url, { ...opciones, signal: AbortSignal.any(senales) });
    const cuerpo = await respuesta.text();
    return new Response(cuerpo === '' ? null : cuerpo, {
      status: respuesta.status,
      statusText: respuesta.statusText,
      headers: respuesta.headers,
    });
  } finally {
    clearTimeout(temporizador);
  }
}

/** Cliente de Better Auth. Sus tipos declaran `token`, pero la API no lo envía: no se usa (C-07). */
const cliente = createAuthClient({
  plugins: [
    inferAdditionalFields({
      user: { rol: { type: 'string', input: false }, esDemo: { type: 'boolean', input: false } },
    }),
  ],
  fetchOptions: {
    customFetchImpl: fetchConLimite,
    // El del cliente convierte en `Date` cualquier texto con forma de fecha, también un nombre (D-F01-12).
    jsonParser: (texto: string): unknown => (texto === '' ? null : JSON.parse(texto)),
  },
});

// --- Envíos ---------------------------------------------------------------------------------------------------------

export type ResultadoEnvio =
  { esCorrecto: true } | { esCorrecto: false; mensaje: string; campos: CampoError[] };

/**
 * Convierte un error del cliente en un mensaje y sus campos. El cliente mezcla el cuerpo de la API con `status` y
 * `statusText`, que `RespuestaError` no admite: solo se valida la parte de la API. Si no tiene el formato de la API
 * (p. ej. el 502 vacío de un proxy), es que no se ha podido hablar con ella.
 */
function interpretarError(error: object): ResultadoEnvio {
  const respuesta = RespuestaError.safeParse({ error: 'error' in error ? error.error : undefined });
  if (!respuesta.success) {
    return { esCorrecto: false, mensaje: MENSAJE_SIN_CONEXION, campos: [] };
  }
  const { codigo, mensaje } = respuesta.data.error;
  if (respuesta.data.error.codigo === 'DATOS_NO_VALIDOS') {
    return { esCorrecto: false, mensaje, campos: respuesta.data.error.campos };
  }
  const campos = codigo === 'EMAIL_YA_REGISTRADO' ? [{ campo: 'email', mensaje }] : [];
  return { esCorrecto: false, mensaje, campos };
}

/** Hace una petición del cliente. Nunca rechaza: un error de red o el límite de tiempo son "sin conexión". */
async function enviar(peticion: () => Promise<{ error: object | null }>): Promise<ResultadoEnvio> {
  try {
    const { error } = await peticion();
    return error === null ? { esCorrecto: true } : interpretarError(error);
  } catch {
    return { esCorrecto: false, mensaje: MENSAJE_SIN_CONEXION, campos: [] };
  }
}

/** Registro (RF-F01-01). La API rechaza cualquier campo que no sea uno de estos (D-F01-03). */
export function registrar({ email, nombre, clave }: DatosRegistro): Promise<ResultadoEnvio> {
  return enviar(() => cliente.signUp.email({ email, name: nombre, password: clave }));
}

/** Inicio de sesión (RF-F01-02). Sin `rememberMe` ni `callbackURL`: la API los rechaza (D-F01-03). */
export function iniciarSesion({ email, clave }: DatosInicioSesion): Promise<ResultadoEnvio> {
  return enviar(() => cliente.signIn.email({ email, password: clave }));
}

/**
 * Cierre de sesión (CA-F01-03.1, 03.5 y 03.6; D-F01-12). Si falla, la sesión conocida no se toca. Si es correcto, se
 * descarta: si no, un fallo de la consulta siguiente la conservaría.
 */
export async function cerrarSesion(): Promise<ResultadoEnvio> {
  iniciarCierre();
  const resultado = await enviar(() => cliente.signOut());
  if (!resultado.esCorrecto) {
    terminarCierre();
    return { ...resultado, mensaje: MENSAJE_CIERRE_FALLIDO };
  }
  anotarCierre();
  const consulta = cliente.$store.atoms.session;
  consulta?.set({ ...consulta.get(), data: null, error: null, isPending: false });
  return resultado;
}

// --- Sesión ---------------------------------------------------------------------------------------------------------

export type Usuario = { nombre: string; email: string; rol: Rol };

export type EstadoSesion =
  | { estado: 'comprobando' }
  | { estado: 'sin_sesion' }
  | { estado: 'error'; esReintentando: boolean }
  | { estado: 'con_sesion'; usuario: Usuario };

/** Lo que se usa de la consulta de la sesión del cliente. */
export type ConsultaSesion = {
  data: { user: { name: string; email: string; rol?: unknown } } | null;
  error: unknown;
  isPending: boolean;
};

/**
 * Estado de la sesión a partir de la consulta del cliente (C-10, D-F01-12). `anterior` es el último estado confirmado.
 * - Primero `data`: el cliente la conserva si una consulta posterior falla, y la quita si la API responde que no hay
 *   sesión (CA-F01-05.7).
 * - Sin sesión, el cliente vuelve a "pendiente" en cada consulta (p. ej. al volver a la pestaña). Mientras dura, se
 *   mantiene el estado anterior: ni la navegación parpadea ni un reintento parece "sin sesión".
 */
export function interpretarSesion(
  { data, error, isPending }: ConsultaSesion,
  anterior: EstadoSesion['estado'] | null,
): EstadoSesion {
  if (data !== null) {
    const rol = Rol.safeParse(data.user.rol);
    return rol.success
      ? {
          estado: 'con_sesion',
          usuario: { nombre: data.user.name, email: data.user.email, rol: rol.data },
        }
      : { estado: 'error', esReintentando: false };
  }
  if (isPending) {
    if (anterior === 'sin_sesion') return { estado: 'sin_sesion' };
    if (anterior === 'error') return { estado: 'error', esReintentando: true };
    return { estado: 'comprobando' };
  }
  return error ? { estado: 'error', esReintentando: false } : { estado: 'sin_sesion' };
}

/** Sesión actual, compartida por todos los componentes, y la función que repite la consulta. */
export function useSesion(): { sesion: EstadoSesion; reintentar: () => void } {
  const consulta = cliente.useSession();
  const [anterior, setAnterior] = useState<EstadoSesion['estado'] | null>(null);
  const sesion = interpretarSesion(consulta, anterior);
  if (sesion.estado !== 'comprobando' && sesion.estado !== anterior) {
    setAnterior(sesion.estado);
  }
  return { sesion, reintentar: () => void consulta.refetch() };
}

/**
 * Repite la consulta de la sesión al recuperar una página congelada en la memoria del navegador (main.tsx). El cliente no
 * lo garantiza: solo escucha `visibilitychange` y lo ignora si consultó hace menos de 5 s. Si mientras tanto se ha
 * cerrado la sesión en esta pestaña, primero descarta la conocida: sus datos no pueden seguir a la vista.
 */
export function recuperarSesion(): Promise<void> {
  const consulta = cliente.$store.atoms.session;
  if (consulta === undefined) return Promise.resolve();
  if (haHabidoOtroCierre()) {
    consulta.set({ ...consulta.get(), data: null, error: null, isPending: true });
  }
  return consulta.get().refetch();
}

/** Consulta de la sesión sin React, para los tests. */
export function obtenerConsultaSesion() {
  return cliente.$store.atoms.session;
}
