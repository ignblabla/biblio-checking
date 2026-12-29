import { inferAdditionalFields } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import {
  type CambioClave,
  type CambioNombre,
  type DatosInicioSesion,
  type DatosRegistro,
  Rol,
} from 'compartido/cuentas';
import { type CampoError, type CodigoError, RespuestaError } from 'compartido/errores';
import { useState } from 'react';
import { anotarCierre, haHabidoOtroCierre, iniciarCierre, terminarCierre } from './navegacion.ts';
import { fetchConLimite, MENSAJE_SIN_CONEXION } from './peticion.ts';

export const MENSAJE_CIERRE_FALLIDO = 'No se ha podido cerrar la sesión. Inténtalo de nuevo';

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

/** Una petición del cliente de Better Auth. */
type PeticionCliente = () => Promise<{ error: object | null }>;

/** Errores de la API que, sin ser `DATOS_NO_VALIDOS`, corresponden a un campo del formulario (D-F01-13). */
const CAMPO_POR_CODIGO: Partial<Record<CodigoError, string>> = {
  EMAIL_YA_REGISTRADO: 'email',
  CLAVE_ACTUAL_INCORRECTA: 'claveActual',
  SALA_REPETIDA: 'nombre',
};

/**
 * Error de la API dentro de un error del cliente, o `null` si no tiene su formato (p. ej. el 502 vacío de un proxy). El
 * cliente mezcla el cuerpo de la API con `status` y `statusText`, que `RespuestaError` no admite: solo se valida la parte
 * de la API.
 */
function obtenerErrorApi(error: object): RespuestaError['error'] | null {
  const respuesta = RespuestaError.safeParse({ error: 'error' in error ? error.error : undefined });
  return respuesta.success ? respuesta.data.error : null;
}

/** Convierte un error en un mensaje y sus campos. Sin error de la API, es que no se ha podido hablar con ella. */
export function interpretarError(
  error: RespuestaError['error'] | null,
): Extract<ResultadoEnvio, { esCorrecto: false }> {
  if (error === null) {
    return { esCorrecto: false, mensaje: MENSAJE_SIN_CONEXION, campos: [] };
  }
  const { codigo, mensaje } = error;
  if (error.codigo === 'DATOS_NO_VALIDOS') {
    return { esCorrecto: false, mensaje, campos: error.campos };
  }
  const campo = CAMPO_POR_CODIGO[codigo];
  return { esCorrecto: false, mensaje, campos: campo === undefined ? [] : [{ campo, mensaje }] };
}

/**
 * Hace una petición del cliente. Nunca rechaza: un error de red o el límite de tiempo son "sin conexión". `alFallar`
 * recibe el código de la API, si lo hay, y termina antes de devolver el resultado.
 */
async function enviar(
  peticion: PeticionCliente,
  alFallar?: (codigo: CodigoError | undefined) => Promise<void>,
): Promise<ResultadoEnvio> {
  let errorApi: RespuestaError['error'] | null = null;
  try {
    const { error } = await peticion();
    if (error === null) return { esCorrecto: true };
    errorApi = obtenerErrorApi(error);
  } catch {
    // Error de red, tiempo agotado o cuerpo que no es JSON: no hay error de la API.
  }
  await alFallar?.(errorApi?.codigo);
  return interpretarError(errorApi);
}

/**
 * Envío desde el perfil. Si la API responde que no hay sesión, se vuelve a consultar una vez: si se confirma,
 * `RutaProtegida` pide iniciarla (CA-F01-05.7, C-19). Se mira el código, no el número: `CUENTA_DEMO` es solo un mensaje.
 */
function enviarDesdePerfil(peticion: PeticionCliente): Promise<ResultadoEnvio> {
  return enviar(peticion, async (codigo) => {
    if (codigo === 'NO_AUTENTICADO') await repetirConsultaSesion();
  });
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
 * Cambio de nombre (CA-F01-04.2). La API solo admite `name`. El nombre nuevo se escribe en la sesión conocida, que es la
 * que muestra la navegación: se ve sin recargar aunque falle la consulta que el cliente hace después (D-F01-12).
 */
export async function cambiarNombre({ nombre }: CambioNombre): Promise<ResultadoEnvio> {
  const resultado = await enviarDesdePerfil(() => cliente.updateUser({ name: nombre }));
  const consulta = cliente.$store.atoms.session;
  const actual = consulta?.get();
  if (resultado.esCorrecto && actual?.data) {
    const { data } = actual;
    consulta?.set({ ...actual, data: { ...data, user: { ...data.user, name: nombre } } });
  }
  return resultado;
}

/**
 * Cambio de contraseña (CA-F01-04.3 a 04.5). La API cierra siempre las demás sesiones, sin que se lo pida la web
 * (D-F01-04), y renueva la cookie de este navegador.
 */
export function cambiarClave({ claveActual, claveNueva }: CambioClave): Promise<ResultadoEnvio> {
  return enviarDesdePerfil(() =>
    cliente.changePassword({ currentPassword: claveActual, newPassword: claveNueva }),
  );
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

export type Usuario = { nombre: string; email: string; rol: Rol; esDemo: boolean };

/** Nombre de cada rol en la interfaz (CA-F01-04.1). */
export const NOMBRE_ROL: Record<Rol, string> = {
  estudiante: 'Estudiante',
  administrador: 'Administrador',
};

export type EstadoSesion =
  | { estado: 'comprobando' }
  | { estado: 'sin_sesion' }
  | { estado: 'error'; esReintentando: boolean }
  | { estado: 'con_sesion'; usuario: Usuario };

/** Lo que se usa de la consulta de la sesión del cliente. */
export type ConsultaSesion = {
  data: { user: { name: string; email: string; rol?: unknown; esDemo?: unknown } } | null;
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
          usuario: {
            nombre: data.user.name,
            email: data.user.email,
            rol: rol.data,
            // Si no llega, no hay aviso previo; la API rechaza los cambios igualmente (C-18).
            esDemo: data.user.esDemo === true,
          },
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

/**
 * Repite la consulta de la sesión cuando la API ha rechazado una petición por la sesión o por el rol (C-19). Nunca
 * rechaza: si falla, se conserva la sesión conocida (CA-F01-05.7).
 */
export async function repetirConsultaSesion(): Promise<void> {
  await cliente.$store.atoms.session?.get().refetch();
}

/** Consulta de la sesión sin React, para los tests. */
export function obtenerConsultaSesion() {
  return cliente.$store.atoms.session;
}
