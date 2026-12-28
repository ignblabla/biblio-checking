import type { DetalleSala } from 'compartido/administracion';
import { useParams } from 'react-router';
import { EstadoConsulta } from '../componentes/EstadoConsulta.tsx';
import { Migas } from '../componentes/Migas.tsx';
import { PuestosSala } from '../componentes/PuestosSala.tsx';
import { RutaProtegida } from '../componentes/RutaProtegida.tsx';
import { obtenerSala } from '../servicios/catalogo.ts';
import { obtenerTitulo, useConsulta } from '../servicios/consulta.ts';
import {
  formarRutaBiblioteca,
  formarRutaSala,
  RUTA_ADMINISTRACION,
} from '../servicios/navegacion.ts';
import { AVISO_DEMO } from '../servicios/textos-catalogo.ts';

/** Puestos de una sala (CA-F02-04.1) y, en la demo, el aviso (CA-F02-07.4). */
export function VistaSala({ sala: { esDemo, puestos } }: { sala: DetalleSala }) {
  return (
    <>
      {esDemo ? <p>{AVISO_DEMO}</p> : null}
      <PuestosSala puestos={puestos} />
    </>
  );
}

/** Una sala de una biblioteca del administrador (RF-F02-04), de solo lectura: exige sesión y rol administrador. */
export function PaginaSala() {
  const { id = '', idSala = '' } = useParams();
  const consulta = useConsulta(formarRutaSala(id, idSala), () => obtenerSala(id, idSala));
  const { resultado } = consulta;
  const titulo = obtenerTitulo(resultado, 'Sala');
  const biblioteca =
    resultado?.estado === 'encontrado' ? resultado.datos.biblioteca.nombre : 'Biblioteca';

  return (
    <RutaProtegida
      titulo={titulo}
      rol="administrador"
      migas={
        resultado?.estado === 'no_encontrado' ? null : (
          <Migas
            anteriores={[
              { nombre: 'Administración', ruta: RUTA_ADMINISTRACION },
              { nombre: biblioteca, ruta: formarRutaBiblioteca(id) },
            ]}
            actual={titulo}
          />
        )
      }
    >
      <EstadoConsulta consulta={consulta} textoCarga="Cargando la sala…" />
      {resultado?.estado === 'encontrado' ? <VistaSala sala={resultado.datos} /> : null}
    </RutaProtegida>
  );
}
