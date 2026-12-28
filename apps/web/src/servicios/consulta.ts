import { useEffect, useState } from 'react';
import type { ResultadoConsulta } from './catalogo.ts';
import { useSesion } from './sesion.ts';

export const TITULO_NO_ENCONTRADA = 'Página no encontrada';
export const MENSAJE_NO_ENCONTRADA = 'La dirección que has abierto no existe.';

/** Una respuesta, o un reintento en curso, y para quién y para qué dirección se pidió. */
type ConsultaGuardada<Recurso> = {
  clave: string;
  intento: number;
  resultado: ResultadoConsulta<Recurso> | undefined;
};

export type Consulta<Recurso> = {
  /** `undefined`: cargando. */
  resultado: ResultadoConsulta<Recurso> | undefined;
  /** Ya ha fallado antes. */
  esReintento: boolean;
  reintentar: () => void;
};

/**
 * Recurso de la página abierta en `direccion` (D-F02-21). Se pide al abrirla y al reintentar, y solo con la sesión de un
 * administrador.
 *
 * La respuesta se guarda con la cuenta y la dirección para las que se pidió, y solo se devuelve si son las actuales: al
 * pasar de una biblioteca a otra, ni el primer renderizado muestra los datos de la anterior.
 */
export function useConsulta<Recurso>(
  direccion: string,
  consultar: () => Promise<ResultadoConsulta<Recurso>>,
): Consulta<Recurso> {
  const { sesion } = useSesion();
  const clave =
    sesion.estado === 'con_sesion' && sesion.usuario.rol === 'administrador'
      ? `${sesion.usuario.email} ${direccion}`
      : null;

  const [guardada, setGuardada] = useState<ConsultaGuardada<Recurso> | null>(null);
  const actual = guardada?.clave === clave ? guardada : null;
  const intento = actual?.intento ?? 0;

  useEffect(() => {
    if (clave === null) return;
    // Solo la consulta vigente actualiza la página: una respuesta atrasada no sustituye a la actual.
    let esVigente = true;
    void consultar().then((resultado) => {
      if (esVigente) {
        setGuardada({ clave, intento, resultado });
      }
    });
    return () => {
      esVigente = false;
    };
    // `consultar` cambia en cada renderizado, pero siempre pide lo que dice `clave`.
  }, [clave, intento]);

  return {
    resultado: actual?.resultado,
    esReintento: intento > 0,
    reintentar: () => {
      if (clave !== null) setGuardada({ clave, intento: intento + 1, resultado: undefined });
    },
  };
}

/** Título de la página: el nombre del recurso o, mientras no se sabe, el provisional (D-F02-12). */
export function obtenerTitulo(
  resultado: ResultadoConsulta<{ nombre: string }> | undefined,
  provisional: string,
): string {
  if (resultado?.estado === 'encontrado') return resultado.datos.nombre;
  return resultado?.estado === 'no_encontrado' ? TITULO_NO_ENCONTRADA : provisional;
}
