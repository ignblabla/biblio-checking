import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ResultadoConsulta } from './catalogo.ts';
import { obtenerAviso, retirarAviso } from './navegacion.ts';
import { useSesion } from './sesion.ts';

export const TITULO_NO_ENCONTRADA = 'Página no encontrada';
export const MENSAJE_NO_ENCONTRADA = 'La dirección que has abierto no existe.';

/** `ya_no_existe`: se ha sabido al cambiarlo, y se conservan sus últimos datos para el título y las migas (D-F02-22). */
export type ResultadoPagina<Recurso> =
  ResultadoConsulta<Recurso> | { estado: 'ya_no_existe'; datos: Recurso };

/** Una respuesta, o un reintento en curso, y para quién y para qué dirección se pidió. */
type ConsultaGuardada<Recurso> = {
  clave: string;
  intento: number;
  resultado: ResultadoPagina<Recurso> | undefined;
  /** Cambio que se guardó antes de que fallara la consulta. */
  aviso: string;
};

export type Consulta<Recurso> = {
  /** `undefined`: cargando. */
  resultado: ResultadoPagina<Recurso> | undefined;
  /** Ya ha fallado antes. */
  esReintento: boolean;
  /** Resultado de un cambio que se lee arriba de la página, como "Sala eliminada". Vacío si no hay. */
  aviso: string;
  reintentar: () => void;
  /**
   * Se llama al empezar un cambio: retira el aviso del anterior. La función devuelta dice si se sigue en la página, con la
   * misma cuenta. Si no, la respuesta no debe cambiar nada (D-F02-22).
   */
  iniciarCambio: () => () => boolean;
  /**
   * Vuelve a pedir los datos tras un cambio **guardado**, sin retirar los actuales mientras llegan (D-F02-17). Si la consulta
   * falla, sí se retiran, y se lee `aviso` junto al fallo: nunca quedan a la vista datos que ya no son ciertos.
   */
  recargar: (aviso: string) => Promise<void>;
  /** Vuelve a pedir los datos cuando **no se sabe** si el cambio se guardó. Si la consulta falla, no cambia nada. */
  actualizar: () => Promise<void>;
  /**
   * Como `actualizar`, pero si el recurso ya no existe lo anota como `anotarInexistente`, y dice qué ha pasado (D-F02-23).
   * `null`: se ha salido de la página, o después se ha pedido otra vez.
   */
  comprobar: () => Promise<'encontrado' | 'ya_no_existe' | 'sin_conexion' | null>;
  /** El recurso ha dejado de existir mientras se veía (CA-F02-05.4). */
  anotarInexistente: () => void;
};

/**
 * Recurso de la página abierta en `direccion` (D-F02-21). Se pide al abrirla, al reintentar y después de cada cambio, y solo
 * con la sesión de un administrador.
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
  /** Número de la última petición: una respuesta atrasada no sustituye a la actual. */
  const ultima = useRef(0);
  /** Cambia al salir de la página. No basta con comparar `clave`: se puede salir y volver a la misma. */
  const visita = useRef(0);

  useLayoutEffect(
    () => () => {
      visita.current += 1;
    },
    [clave],
  );

  /** `null`: después se ha pedido otra vez, o se ha salido de la página. */
  async function pedir(): Promise<ResultadoConsulta<Recurso> | null> {
    const numero = (ultima.current += 1);
    const resultado = await consultar();
    return numero === ultima.current ? resultado : null;
  }

  useEffect(() => {
    if (clave === null) return;
    void pedir().then((resultado) => {
      if (resultado === null) return;
      setGuardada((anterior) => ({
        clave,
        intento,
        resultado,
        // Al reintentar, el aviso del cambio sigue.
        aviso: anterior?.clave === clave ? anterior.aviso : '',
      }));
    });
    return () => {
      ultima.current += 1;
    };
    // `consultar` cambia en cada renderizado, pero siempre pide lo que dice `clave`.
  }, [clave, intento]);

  /** Cambia lo guardado para esta página. Si ya es otra, no hace nada. */
  function modificar(cambios: Partial<ConsultaGuardada<Recurso>>): void {
    setGuardada((anterior) =>
      anterior !== null && anterior.clave === clave ? { ...anterior, ...cambios } : anterior,
    );
  }

  function anotarInexistente(): void {
    if (actual?.resultado?.estado === 'encontrado') {
      modificar({ resultado: { estado: 'ya_no_existe', datos: actual.resultado.datos } });
    }
  }

  return {
    resultado: actual?.resultado,
    esReintento: intento > 0,
    aviso: obtenerAviso() || (actual?.aviso ?? ''),
    reintentar: () => modificar({ intento: intento + 1, resultado: undefined }),
    iniciarCambio: () => {
      retirarAviso();
      modificar({ aviso: '' });
      const inicial = visita.current;
      return () => visita.current === inicial;
    },
    recargar: async (aviso) => {
      const resultado = await pedir();
      if (resultado === null) return;
      modificar({ resultado, aviso: resultado.estado === 'sin_conexion' ? aviso : '' });
    },
    actualizar: async () => {
      const resultado = await pedir();
      if (resultado !== null && resultado.estado !== 'sin_conexion') modificar({ resultado });
    },
    comprobar: async () => {
      const resultado = await pedir();
      if (resultado === null) return null;
      if (resultado.estado === 'sin_conexion') return 'sin_conexion';
      if (resultado.estado === 'no_encontrado') {
        anotarInexistente();
        return 'ya_no_existe';
      }
      modificar({ resultado });
      return 'encontrado';
    },
    anotarInexistente,
  };
}

/** Título de la página: el nombre del recurso o, mientras no se sabe, el provisional (D-F02-12). */
export function obtenerTitulo(
  resultado: ResultadoPagina<{ nombre: string }> | undefined,
  provisional: string,
): string {
  if (resultado !== undefined && 'datos' in resultado) return resultado.datos.nombre;
  return resultado?.estado === 'no_encontrado' ? TITULO_NO_ENCONTRADA : provisional;
}

/**
 * Para el contenido de una página: si se retira mientras tiene el foco, lo pasa al título (D-F02-22). La limpieza de
 * `useLayoutEffect` se ejecuta antes de quitarlo del documento, como en `BotonReintentar`.
 */
export function useFocoAlTitulo(): void {
  useLayoutEffect(
    () => () => {
      if (!document.activeElement?.closest('main section')) return;
      // Con un cuadro abierto, nada de fuera puede recibir el foco.
      document.querySelector<HTMLDialogElement>('dialog[open]')?.close();
      document.querySelector<HTMLElement>('main h1')?.focus();
    },
    [],
  );
}
