import type { DetalleSala } from 'compartido/administracion';
import { formarCodigoPuesto } from 'compartido/catalogo';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ResultadoCambio } from '../servicios/catalogo.ts';
import { describirCambioPuesto } from '../servicios/textos-catalogo.ts';
import { CuadroPuesto } from './CuadroPuesto.tsx';
import estilos from './PuestosSala.module.css';
import estilosTejuelo from './Tejuelo.module.css';

type Puestos = DetalleSala['puestos'];
type Puesto = Puestos[number];

/** Los puestos de cada fila, en el orden en que llegan: la API ya los ordena por fila y número. */
function agruparPorFila(puestos: Puestos): [string, Puestos][] {
  const filas = new Map<string, Puestos>();
  for (const puesto of puestos) {
    filas.set(puesto.fila, [...(filas.get(puesto.fila) ?? []), puesto]);
  }
  return [...filas];
}

/**
 * Un puesto: abre sus acciones. Un puesto deshabilitado lo dice con texto, que forma parte del nombre del botón (D-F02-13). La
 * limpieza de un efecto de `useLayoutEffect` se ejecuta antes de quitar el botón del documento, como en `BotonReintentar`.
 */
function BotonPuesto({
  puesto: { id, fila, numero, habilitado },
  alPulsar,
  alDesaparecerConFoco,
}: {
  puesto: Puesto;
  alPulsar: () => void;
  alDesaparecerConFoco: () => void;
}) {
  const boton = useRef<HTMLButtonElement>(null);
  // La función cambia en cada renderizado; la limpieza usa la última.
  const alDesaparecer = useRef(alDesaparecerConFoco);
  useLayoutEffect(() => {
    alDesaparecer.current = alDesaparecerConFoco;
  });

  useLayoutEffect(() => {
    const elemento = boton.current;
    return () => {
      if (elemento !== null && elemento === document.activeElement) alDesaparecer.current();
    };
  }, []);

  return (
    <button
      ref={boton}
      type="button"
      data-puesto={id}
      aria-haspopup="dialog"
      className={[
        estilosTejuelo.tejuelo,
        estilos.puesto,
        ...(habilitado ? [] : [estilosTejuelo.discontinuo]),
      ].join(' ')}
      onClick={alPulsar}
    >
      {formarCodigoPuesto(fila, numero)}
      {habilitado ? null : <span className={estilos.deshabilitado}> Deshabilitado</span>}
    </button>
  );
}

/** Cambio terminado, con el cuadro ya retirado: lo que se lee y el puesto que recibe el foco. `null`: el título "Puestos". */
type Terminado = { texto: string; idPuesto: string | null };

/**
 * Puestos de una sala, agrupados por fila, y las acciones de cada uno (CA-F02-04.1, RF-F02-04, RF-F02-05, D-F02-13,
 * D-F02-23). El aviso lo guarda la página, porque lo retira cualquier otro cambio de la sala.
 */
export function PuestosSala({
  puestos,
  aviso,
  alAvisar,
  enviarHabilitado,
  enviarEliminacion,
  comprobar,
}: {
  puestos: Puestos;
  aviso: string;
  alAvisar: (aviso: string) => void;
  /** Con `NO_ENCONTRADO`, el puesto ya no existe y la sala sí: la página lo ha comprobado. */
  enviarHabilitado: (puesto: Puesto, habilitado: boolean) => Promise<ResultadoCambio>;
  enviarEliminacion: (puesto: Puesto) => Promise<ResultadoCambio>;
  /** Vuelve a pedir los puestos, sin avisar. */
  comprobar: () => Promise<unknown>;
}) {
  const seccion = useRef<HTMLElement>(null);
  const cabecera = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  /** El puesto entero, y no su id: el cuadro sigue abierto aunque su puesto desaparezca de los datos. */
  const [abierto, setAbierto] = useState<Puesto | null>(null);
  const [terminado, setTerminado] = useState<Terminado | null>(null);
  /** Un envío de este cuadro se cortó: no se sabe si se guardó. */
  const estaEnDuda = useRef(false);

  /** Al puesto o, si ya no está, al título. */
  function enfocar(idPuesto: string | null): void {
    const boton =
      idPuesto === null
        ? null
        : seccion.current?.querySelector<HTMLElement>(`[data-puesto="${idPuesto}"]`);
    (boton ?? titulo.current)?.focus();
  }

  // Después de retirar el cuadro: mientras está abierto, lo de detrás ni recibe el foco ni se anuncia.
  useEffect(() => {
    if (terminado === null) return;
    enfocar(terminado.idPuesto);
    alAvisar(terminado.texto);
    // Solo al terminar un cambio: ni `enfocar` ni `alAvisar` dependen de nada que cambie.
  }, [terminado]);

  // El foco solo deja a la vista el título; el aviso, que está debajo, podría quedar fuera.
  useEffect(() => {
    if (aviso !== '' && document.activeElement === titulo.current) {
      cabecera.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [aviso]);

  /** Envía un cambio del puesto abierto. Si falla, sigue en el cuadro. */
  async function enviar(
    peticion: () => Promise<ResultadoCambio>,
    codigo: string,
    alGuardar: Terminado,
  ): Promise<ResultadoCambio> {
    const resultado = await peticion();
    if (resultado.esCorrecto) {
      setAbierto(null);
      setTerminado(alGuardar);
    } else if (resultado.codigo === 'NO_ENCONTRADO') {
      setAbierto(null);
      setTerminado({ texto: `El puesto ${codigo} ya no existe`, idPuesto: null });
    } else if (resultado.codigo === null) {
      estaEnDuda.current = true;
    }
    return resultado;
  }

  function cancelar(puesto: Puesto): void {
    setAbierto(null);
    enfocar(puesto.id);
    if (estaEnDuda.current) void comprobar();
  }

  function formarCuadro(puesto: Puesto) {
    const codigo = formarCodigoPuesto(puesto.fila, puesto.numero);
    return (
      <CuadroPuesto
        puesto={puesto}
        cambiarHabilitado={(habilitado) =>
          enviar(() => enviarHabilitado(puesto, habilitado), codigo, {
            texto: describirCambioPuesto(puesto, habilitado ? 'habilitado' : 'deshabilitado'),
            idPuesto: puesto.id,
          })
        }
        eliminar={() =>
          enviar(() => enviarEliminacion(puesto), codigo, {
            texto: describirCambioPuesto(puesto, 'eliminado'),
            idPuesto: null,
          })
        }
        alCancelar={() => cancelar(puesto)}
      />
    );
  }

  return (
    <section ref={seccion}>
      <div ref={cabecera}>
        <h2 ref={titulo} tabIndex={-1} className={estilos.titulo}>
          Puestos
        </h2>
        <p role="status" className={estilos.aviso}>
          {aviso}
        </p>
      </div>
      {puestos.length === 0 ? <p>Esta sala no tiene puestos</p> : null}
      {agruparPorFila(puestos).map(([fila, puestosFila]) => (
        <div key={fila} className={estilos.fila}>
          <h3>Fila {fila}</h3>
          {/* Sin viñetas, Safari dejaría de anunciarla como lista: por eso el `role`. */}
          <ul role="list" className={estilos.puestos}>
            {puestosFila.map((puesto) => (
              <li key={puesto.id}>
                <BotonPuesto
                  puesto={puesto}
                  alPulsar={() => {
                    estaEnDuda.current = false;
                    setAbierto(puesto);
                  }}
                  alDesaparecerConFoco={() => titulo.current?.focus()}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
      {abierto === null ? null : formarCuadro(abierto)}
    </section>
  );
}
