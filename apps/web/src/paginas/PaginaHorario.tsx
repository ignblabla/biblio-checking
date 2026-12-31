import type { DetalleBiblioteca } from 'compartido/administracion';
import type { Horario } from 'compartido/catalogo';
import { useNavigate, useParams } from 'react-router';
import { EstadoConsulta } from '../componentes/EstadoConsulta.tsx';
import { FormularioHorario } from '../componentes/FormularioHorario.tsx';
import { Migas } from '../componentes/Migas.tsx';
import { RutaProtegida } from '../componentes/RutaProtegida.tsx';
import {
  actualizarHorario,
  obtenerBiblioteca,
  type ResultadoCambio,
} from '../servicios/catalogo.ts';
import { obtenerTitulo, useConsulta, useFocoAlTitulo } from '../servicios/consulta.ts';
import {
  anotarAviso,
  formarRutaBiblioteca,
  formarRutaHorario,
  RUTA_ADMINISTRACION,
} from '../servicios/navegacion.ts';
import { AVISO_DEMO } from '../servicios/textos-catalogo.ts';

const TITULO = 'Horario';
const HORARIO_GUARDADO = 'Horario guardado';

/** El formulario del horario, con su zona horaria (CA-F02-06.5) y, en la demo, el aviso (CA-F02-07.4). */
function VistaHorario({
  biblioteca: { id, zonaHoraria, esDemo, horario },
  enviarHorario,
}: {
  biblioteca: DetalleBiblioteca;
  enviarHorario: (horario: Horario) => Promise<ResultadoCambio>;
}) {
  useFocoAlTitulo();
  return (
    <>
      {esDemo ? <p>{AVISO_DEMO}</p> : null}
      <p>Las horas son las de la zona horaria de la biblioteca: {zonaHoraria}.</p>
      <section>
        <FormularioHorario
          horario={horario}
          enviar={enviarHorario}
          rutaSalida={formarRutaBiblioteca(id)}
        />
      </section>
    </>
  );
}

/** Cambiar el horario de una biblioteca del administrador (RF-F02-06, D-F02-24): exige sesión y rol administrador. */
export function PaginaHorario() {
  const { id = '' } = useParams();
  const navegar = useNavigate();
  const consulta = useConsulta(formarRutaHorario(id), () => obtenerBiblioteca(id));
  const { resultado } = consulta;
  const biblioteca =
    resultado !== undefined && 'datos' in resultado ? resultado.datos.nombre : undefined;

  async function enviarHorario(horario: Horario): Promise<ResultadoCambio> {
    const sigueEnLaPagina = consulta.iniciarCambio();
    const cambio = await actualizarHorario(id, horario);
    if (!sigueEnLaPagina()) return cambio;
    if (cambio.esCorrecto) {
      anotarAviso(HORARIO_GUARDADO);
      // Sustituye al formulario en el historial: con Atrás no se vuelve a él.
      await navegar(formarRutaBiblioteca(id), { replace: true });
    } else if (cambio.codigo === 'NO_ENCONTRADO') {
      // Lo que ya no existe es la biblioteca: la consulta lo confirma, y se ve "Página no encontrada".
      await consulta.recargar('');
    }
    return cambio;
  }

  return (
    <RutaProtegida
      titulo={
        biblioteca === undefined ? obtenerTitulo(resultado, TITULO) : `${TITULO} de ${biblioteca}`
      }
      rol="administrador"
      migas={
        resultado?.estado === 'no_encontrado' ? null : (
          <Migas
            anteriores={[
              { nombre: 'Administración', ruta: RUTA_ADMINISTRACION },
              { nombre: biblioteca ?? 'Biblioteca', ruta: formarRutaBiblioteca(id) },
            ]}
            actual={TITULO}
          />
        )
      }
    >
      <EstadoConsulta consulta={consulta} textoCarga="Cargando el horario…" />
      {resultado?.estado === 'encontrado' ? (
        <VistaHorario biblioteca={resultado.datos} enviarHorario={enviarHorario} />
      ) : null}
    </RutaProtegida>
  );
}
