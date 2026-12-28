import type { ListaBibliotecas } from 'compartido/administracion';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { listarBibliotecas } from '../servicios/administracion.ts';
import { formarRutaBiblioteca } from '../servicios/navegacion.ts';
import { MENSAJE_SIN_CONEXION } from '../servicios/peticion.ts';
import estilos from './BibliotecasAsignadas.module.css';
import { BotonReintentar } from './BotonReintentar.tsx';
import { Tejuelo } from './Tejuelo.tsx';

/** `undefined`: cargando; `null`: no se han podido obtener; si no, las bibliotecas asignadas. */
type BibliotecasPagina = ListaBibliotecas | null | undefined;

function textoEstado(bibliotecas: BibliotecasPagina): string {
  if (bibliotecas === undefined) return 'Cargando las bibliotecas…';
  if (bibliotecas === null) return MENSAJE_SIN_CONEXION;
  return bibliotecas.length === 0 ? 'No tienes bibliotecas asignadas' : '';
}

/** Lo que se ve en cada estado (CA-F01-06.1, 06.3 y 06.4). `esReintento`: ya ha fallado antes. */
export function VistaBibliotecas({
  bibliotecas,
  esReintento,
  reintentar,
}: {
  bibliotecas: BibliotecasPagina;
  esReintento: boolean;
  reintentar: () => void;
}) {
  const estaCargando = bibliotecas === undefined;
  const tieneBoton = bibliotecas === null || (estaCargando && esReintento);

  return (
    <section className={estilos.apartado}>
      <h2>Bibliotecas asignadas</h2>
      <p role="status">{textoEstado(bibliotecas)}</p>
      {tieneBoton ? <BotonReintentar alPulsar={estaCargando ? undefined : reintentar} /> : null}
      {bibliotecas && bibliotecas.length > 0 ? (
        // Sin viñetas, Safari dejaría de anunciarla como lista: por eso el `role`.
        <ul role="list" className={estilos.lista}>
          {bibliotecas.map(({ id, nombre }) => (
            <li key={id}>
              <Link to={formarRutaBiblioteca(id)} className={estilos.enlace}>
                <Tejuelo>{nombre}</Tejuelo>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** Bibliotecas asignadas al administrador (RF-F01-06). Se piden al abrir la página y al pulsar "Reintentar". */
export function BibliotecasAsignadas() {
  const [bibliotecas, setBibliotecas] = useState<BibliotecasPagina>(undefined);
  const [reintentos, setReintentos] = useState(0);

  useEffect(() => {
    // StrictMode monta el efecto dos veces en desarrollo: solo la consulta vigente actualiza la página.
    let esVigente = true;
    void listarBibliotecas().then((respuesta) => {
      if (esVigente) {
        setBibliotecas(respuesta);
      }
    });
    return () => {
      esVigente = false;
    };
  }, [reintentos]);

  function reintentar(): void {
    setBibliotecas(undefined);
    setReintentos((anteriores) => anteriores + 1);
  }

  return (
    <VistaBibliotecas
      bibliotecas={bibliotecas}
      esReintento={reintentos > 0}
      reintentar={reintentar}
    />
  );
}
