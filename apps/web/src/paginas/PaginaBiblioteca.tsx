import type { DetalleBiblioteca } from 'compartido/administracion';
import { Link, useParams } from 'react-router';
import { Datos } from '../componentes/Datos.tsx';
import { EstadoConsulta } from '../componentes/EstadoConsulta.tsx';
import { Migas } from '../componentes/Migas.tsx';
import { RutaProtegida } from '../componentes/RutaProtegida.tsx';
import { obtenerBiblioteca } from '../servicios/catalogo.ts';
import { obtenerTitulo, useConsulta } from '../servicios/consulta.ts';
import {
  formarRutaBiblioteca,
  formarRutaSala,
  RUTA_ADMINISTRACION,
} from '../servicios/navegacion.ts';
import { AVISO_DEMO, describirHorario, describirPuestos } from '../servicios/textos-catalogo.ts';
import estilos from './PaginaBiblioteca.module.css';

/** Datos, horario y salas de una biblioteca (CA-F02-01.1 a 01.3, CA-F02-06.5, CA-F02-07.4). */
export function VistaBiblioteca({ biblioteca }: { biblioteca: DetalleBiblioteca }) {
  const { id, direccion, zonaHoraria, esDemo, horario, salas } = biblioteca;
  return (
    <>
      {esDemo ? <p>{AVISO_DEMO}</p> : null}
      <Datos
        datos={[
          { nombre: 'Dirección', valor: direccion },
          { nombre: 'Zona horaria', valor: zonaHoraria },
        ]}
      />
      <section className={estilos.horario}>
        <h2>Horario</h2>
        <Datos datos={describirHorario(horario)} />
      </section>
      <section>
        <h2>Salas</h2>
        {salas.length === 0 ? (
          <p>Esta biblioteca no tiene salas</p>
        ) : (
          // Sin viñetas, Safari dejaría de anunciarla como lista: por eso el `role`.
          <ul role="list" className={estilos.salas}>
            {salas.map((sala) => (
              <li key={sala.id}>
                <div>
                  <Link to={formarRutaSala(id, sala.id)} className={estilos.enlace}>
                    {sala.nombre}
                  </Link>
                </div>
                <p className={estilos.recuento}>{describirPuestos(sala)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/** Una biblioteca del administrador (RF-F02-01), de solo lectura: exige sesión y rol administrador. */
export function PaginaBiblioteca() {
  const { id = '' } = useParams();
  const consulta = useConsulta(formarRutaBiblioteca(id), () => obtenerBiblioteca(id));
  const { resultado } = consulta;
  const titulo = obtenerTitulo(resultado, 'Biblioteca');

  return (
    <RutaProtegida
      titulo={titulo}
      rol="administrador"
      migas={
        resultado?.estado === 'no_encontrado' ? null : (
          <Migas
            anteriores={[{ nombre: 'Administración', ruta: RUTA_ADMINISTRACION }]}
            actual={titulo}
          />
        )
      }
    >
      <EstadoConsulta consulta={consulta} textoCarga="Cargando la biblioteca…" />
      {resultado?.estado === 'encontrado' ? <VistaBiblioteca biblioteca={resultado.datos} /> : null}
    </RutaProtegida>
  );
}
