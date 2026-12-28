import type { DetalleSala } from 'compartido/administracion';
import { formarCodigoPuesto } from 'compartido/catalogo';
import estilos from './PuestosSala.module.css';
import { Tejuelo } from './Tejuelo.tsx';

type Puestos = DetalleSala['puestos'];

/** Los puestos de cada fila, en el orden en que llegan: la API ya los ordena por fila y número. */
function agruparPorFila(puestos: Puestos): [string, Puestos][] {
  const filas = new Map<string, Puestos>();
  for (const puesto of puestos) {
    filas.set(puesto.fila, [...(filas.get(puesto.fila) ?? []), puesto]);
  }
  return [...filas];
}

/** Puestos de una sala, agrupados por fila (CA-F02-04.1, D-F02-13). Un puesto deshabilitado lo dice con texto. */
export function PuestosSala({ puestos }: { puestos: Puestos }) {
  return (
    <section>
      <h2>Puestos</h2>
      {puestos.length === 0 ? <p>Esta sala no tiene puestos</p> : null}
      {agruparPorFila(puestos).map(([fila, puestosFila]) => (
        <div key={fila} className={estilos.fila}>
          <h3>Fila {fila}</h3>
          {/* Sin viñetas, Safari dejaría de anunciarla como lista: por eso el `role`. */}
          <ul role="list" className={estilos.puestos}>
            {puestosFila.map(({ id, numero, habilitado }) => (
              <li key={id}>
                <Tejuelo esDiscontinuo={!habilitado}>
                  {formarCodigoPuesto(fila, numero)}
                  {habilitado ? null : (
                    <span className={estilos.deshabilitado}> Deshabilitado</span>
                  )}
                </Tejuelo>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
