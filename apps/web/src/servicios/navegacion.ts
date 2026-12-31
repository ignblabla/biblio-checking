import type { Rol } from 'compartido/cuentas';
import type { EstadoSesion } from './sesion.ts';

export const RUTA_INICIO = '/';
export const RUTA_REGISTRO = '/registro';
export const RUTA_INICIO_SESION = '/iniciar-sesion';
export const RUTA_PERFIL = '/perfil';
export const RUTA_ADMINISTRACION = '/administracion';
/** Páginas del catálogo (D-F02-21, D-F02-24). Para enlazar a una, las funciones `formarRuta…`. */
export const RUTA_BIBLIOTECA = `${RUTA_ADMINISTRACION}/bibliotecas/:id`;
export const RUTA_HORARIO = `${RUTA_BIBLIOTECA}/horario`;
export const RUTA_SALA = `${RUTA_BIBLIOTECA}/salas/:idSala`;

export function formarRutaBiblioteca(id: string): string {
  return `${RUTA_ADMINISTRACION}/bibliotecas/${encodeURIComponent(id)}`;
}

export function formarRutaHorario(id: string): string {
  return `${formarRutaBiblioteca(id)}/horario`;
}

export function formarRutaSala(id: string, idSala: string): string {
  return `${formarRutaBiblioteca(id)}/salas/${encodeURIComponent(idSala)}`;
}

// --- Primera carga --------------------------------------------------------------------------------------------------

let haNavegado = false;

/** La llama el router en cada cambio de ruta (rutas.tsx). */
export function anotarNavegacion(): void {
  haNavegado = true;
  avisoActual = avisoSiguiente;
  avisoSiguiente = '';
}

/** `true` hasta el primer cambio de ruta: al cargar la aplicación, el foco no se mueve (C-12, D-F01-13). */
export function esPrimeraCarga(): boolean {
  return !haNavegado;
}

let esPaginaRecuperada = false;

/** La llama main.tsx si el navegador recupera la página congelada en memoria (evento `pageshow` con `persisted`). */
export function anotarPaginaRecuperada(): void {
  esPaginaRecuperada = true;
}

/** El navegador ha cargado este documento, o lo ha recuperado, con Atrás o Adelante. */
export function esDocumentoDeVueltaAtras(): boolean {
  const [carga] = performance.getEntriesByType('navigation');
  return (
    esPaginaRecuperada || (carga !== undefined && 'type' in carga && carga.type === 'back_forward')
  );
}

/**
 * Si se ha llegado a la ruta actual con Atrás o Adelante (CA-F01-03.5). React Router también da `POP` en la primera
 * carga: entonces lo decide cómo se cargó el documento. Escribir la dirección o recargarla no es volver atrás
 * (CA-F01-05.4).
 */
export function esVueltaAtras(
  tipoNavegacion: 'POP' | 'PUSH' | 'REPLACE',
  carga: { esPrimeraCarga: boolean; esDocumentoDeVueltaAtras: boolean },
): boolean {
  return tipoNavegacion === 'POP' && (!carga.esPrimeraCarga || carga.esDocumentoDeVueltaAtras);
}

// --- Aviso de un cambio hecho en la página anterior -----------------------------------------------------------------

// En memoria, y no en el historial: allí volvería al recargar o con Atrás (D-F02-22).
let avisoSiguiente = '';
let avisoActual = '';

/** Aviso que mostrará la página a la que se va a navegar, como "Sala eliminada" (D-F02-15). */
export function anotarAviso(texto: string): void {
  avisoSiguiente = texto;
}

/** Aviso para la página actual, o vacío. El siguiente cambio de ruta lo retira. */
export function obtenerAviso(): string {
  return avisoActual;
}

export function retirarAviso(): void {
  avisoActual = '';
}

// --- Cierre de sesión -----------------------------------------------------------------------------------------------

const CLAVE_CIERRES = 'cierres_sesion';

/** Copia en memoria, por si el navegador no permite usar `sessionStorage`. */
let cierres = 0;
let esCierreActivo = false;

/** Número de cierres de sesión hechos en esta pestaña, también antes de recargarla (D-F01-12). */
export function contarCierres(): number {
  try {
    const guardados = Number(sessionStorage.getItem(CLAVE_CIERRES));
    return Number.isSafeInteger(guardados) ? Math.max(guardados, cierres) : cierres;
  } catch {
    return cierres;
  }
}

// Los cierres anteriores a cargar la página ya se conocen.
cierres = contarCierres();

/** Se ha cerrado la sesión en esta pestaña mientras esta página estaba congelada en la memoria del navegador. */
export function haHabidoOtroCierre(): boolean {
  return contarCierres() !== cierres;
}

/** Anota un cierre correcto: los destinos guardados antes dejan de valer. */
export function anotarCierre(): void {
  cierres = contarCierres() + 1;
  try {
    sessionStorage.setItem(CLAVE_CIERRES, String(cierres));
  } catch {
    // Sin `sessionStorage`, vale la copia en memoria hasta que se recargue la página.
  }
}

/**
 * Marca "cierre en curso" (D-F01-12). Se activa antes de enviar la petición: si `RutaProtegida` detecta que ya no hay
 * sesión antes de que llegue la respuesta, va a la página de inicio en lugar de pedir que se inicie sesión.
 */
export function iniciarCierre(): void {
  esCierreActivo = true;
}

/** Se retira al llegar a la página de inicio o si el cierre falla. */
export function terminarCierre(): void {
  esCierreActivo = false;
}

export function esCierreEnCurso(): boolean {
  return esCierreActivo;
}

// --- Acceso ---------------------------------------------------------------------------------------------------------

export type Acceso =
  'comprobando' | 'error' | 'ir_a_inicio' | 'iniciar_sesion' | 'sin_permiso' | 'permitido';

/**
 * Qué hacer en una página privada (RF-F01-05, D-F01-12). Es solo experiencia de usuario: la API comprueba cada petición
 * (RNF-F01-04). Un fallo de conexión no es "sin sesión" (CA-F01-05.5).
 */
export function decidirAcceso(
  sesion: EstadoSesion,
  opciones: { rol?: Rol | undefined; esCierreEnCurso: boolean },
): Acceso {
  switch (sesion.estado) {
    case 'comprobando':
    case 'error':
      return sesion.estado;
    case 'sin_sesion':
      return opciones.esCierreEnCurso ? 'ir_a_inicio' : 'iniciar_sesion';
    case 'con_sesion':
      return opciones.rol === undefined || opciones.rol === sesion.usuario.rol
        ? 'permitido'
        : 'sin_permiso';
  }
}

// --- Destino tras iniciar sesión ------------------------------------------------------------------------------------

/** Estado del router con la página pedida: nunca va en la URL, donde un enlace ajeno podría fijarla (D-F01-12). */
export type EstadoDestino = { destino: string; cierres: number };

/**
 * Estado que `RutaProtegida` pasa a la página de inicio de sesión. `null` si se ha vuelto a la página privada con Atrás
 * o Adelante después de un cierre: podría ser la que veía el usuario anterior (CA-F01-03.5).
 */
export function crearEstadoDestino(
  destino: string,
  opciones: { esVueltaAtras: boolean; cierres: number },
): EstadoDestino | null {
  if (opciones.esVueltaAtras && opciones.cierres > 0) return null;
  return { destino, cierres: opciones.cierres };
}

/** Una ruta de esta web: empieza por una sola barra (`//otro.sitio` y `/\otro.sitio` llevan a otro sitio). */
function esRutaPropia(valor: unknown): valor is string {
  return typeof valor === 'string' && /^\/(?![/\\])/.test(valor);
}

/**
 * Adónde ir tras iniciar sesión o registrarse (CA-F01-05.4): a la página pedida o, si no hay, no es de esta web o se
 * guardó antes del último cierre de sesión (CA-F01-03.5), a la de inicio.
 */
export function obtenerDestino(estado: unknown, cierresActuales: number): string {
  if (typeof estado !== 'object' || estado === null) return RUTA_INICIO;
  const { destino, cierres: cierresAlGuardar } = estado as Record<string, unknown>;
  return esRutaPropia(destino) && cierresAlGuardar === cierresActuales ? destino : RUTA_INICIO;
}
