import type { DetalleSala } from 'compartido/administracion';
import type { DatosSala } from 'compartido/catalogo';
import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import estilosBoton from '../componentes/Boton.module.css';
import { CuadroConfirmacion } from '../componentes/CuadroConfirmacion.tsx';
import { EnlaceSalida, EstadoConsulta } from '../componentes/EstadoConsulta.tsx';
import { Formulario } from '../componentes/Formulario.tsx';
import { Migas } from '../componentes/Migas.tsx';
import { PuestosSala } from '../componentes/PuestosSala.tsx';
import { RutaProtegida } from '../componentes/RutaProtegida.tsx';
import {
  eliminarSala,
  obtenerSala,
  renombrarSala,
  type ResultadoCambio,
} from '../servicios/catalogo.ts';
import { obtenerTitulo, useConsulta, useFocoAlTitulo } from '../servicios/consulta.ts';
import { CAMPOS_SALA, validarSala } from '../servicios/formulario-sala.ts';
import {
  anotarAviso,
  formarRutaBiblioteca,
  formarRutaSala,
  RUTA_ADMINISTRACION,
} from '../servicios/navegacion.ts';
import {
  AVISO_DEMO,
  describirEliminacionSala,
  NO_SE_PUEDE_DESHACER,
} from '../servicios/textos-catalogo.ts';

const NOMBRE_GUARDADO = 'Nombre guardado';
const SALA_ELIMINADA = 'Sala eliminada';

/** El botón que abre el cuadro, y el cuadro (CA-F02-05.2, CA-F02-05.3). */
function EliminacionSala({
  sala: { nombre, puestos },
  enviar,
}: {
  sala: DetalleSala;
  enviar: () => Promise<ResultadoCambio>;
}) {
  const boton = useRef<HTMLButtonElement>(null);
  const [estaAbierto, setEstaAbierto] = useState(false);

  return (
    <section>
      <h2>Eliminar la sala</h2>
      <p>{NO_SE_PUEDE_DESHACER}</p>
      <button
        ref={boton}
        type="button"
        className={`${estilosBoton.boton} ${estilosBoton.secundario}`}
        onClick={() => setEstaAbierto(true)}
      >
        Eliminar sala
      </button>
      {estaAbierto ? (
        <CuadroConfirmacion
          titulo={`¿Eliminar "${nombre}"?`}
          texto={describirEliminacionSala(puestos.length)}
          textoConfirmar="Eliminar sala"
          enviar={enviar}
          alCancelar={() => {
            setEstaAbierto(false);
            // Safari no enfoca un botón al pulsarlo con el ratón: el navegador no sabría devolver el foco.
            boton.current?.focus();
          }}
        />
      ) : null}
    </section>
  );
}

/** Puestos de una sala (CA-F02-04.1), sus acciones (RF-F02-02, RF-F02-05) y, en la demo, el aviso (CA-F02-07.4). */
export function VistaSala({
  sala,
  enviarNombre,
  enviarEliminacion,
}: {
  sala: DetalleSala;
  enviarNombre: (datos: DatosSala) => Promise<ResultadoCambio>;
  enviarEliminacion: () => Promise<ResultadoCambio>;
}) {
  useFocoAlTitulo();
  return (
    <>
      {sala.esDemo ? <p>{AVISO_DEMO}</p> : null}
      <PuestosSala puestos={sala.puestos} />
      <section>
        <h2>Cambiar el nombre</h2>
        <Formulario
          campos={CAMPOS_SALA}
          valoresIniciales={{ nombre: sala.nombre }}
          textoBoton="Guardar nombre"
          validar={validarSala}
          enviar={enviarNombre}
          mensajeExito={NOMBRE_GUARDADO}
        />
      </section>
      <EliminacionSala sala={sala} enviar={enviarEliminacion} />
    </>
  );
}

/** Una sala de una biblioteca del administrador (RF-F02-04): exige sesión y rol administrador. */
export function PaginaSala() {
  const { id = '', idSala = '' } = useParams();
  const navegar = useNavigate();
  const consulta = useConsulta(formarRutaSala(id, idSala), () => obtenerSala(id, idSala));
  const { resultado } = consulta;
  const titulo = obtenerTitulo(resultado, 'Sala');
  const biblioteca =
    resultado !== undefined && 'datos' in resultado
      ? resultado.datos.biblioteca.nombre
      : 'Biblioteca';

  async function enviarNombre(datos: DatosSala): Promise<ResultadoCambio> {
    const sigueEnLaPagina = consulta.iniciarCambio();
    const cambio = await renombrarSala(id, idSala, datos);
    if (!sigueEnLaPagina()) return cambio;
    if (cambio.esCorrecto) await consulta.recargar(NOMBRE_GUARDADO);
    else if (cambio.codigo === 'NO_ENCONTRADO') consulta.anotarInexistente();
    return cambio;
  }

  async function enviarEliminacion(): Promise<ResultadoCambio> {
    const sigueEnLaPagina = consulta.iniciarCambio();
    const cambio = await eliminarSala(id, idSala);
    if (!sigueEnLaPagina()) return cambio;
    if (cambio.esCorrecto) {
      anotarAviso(SALA_ELIMINADA);
      // Sustituye a la sala en el historial: con Atrás no se vuelve a una página que ya no existe (D-F02-22).
      await navegar(formarRutaBiblioteca(id), { replace: true });
    } else if (cambio.codigo === 'NO_ENCONTRADO') {
      consulta.anotarInexistente();
    }
    return cambio;
  }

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
      {resultado?.estado === 'ya_no_existe' ? (
        <EnlaceSalida ruta={formarRutaBiblioteca(id)}>{`Volver a ${biblioteca}`}</EnlaceSalida>
      ) : null}
      {resultado?.estado === 'encontrado' ? (
        <VistaSala
          sala={resultado.datos}
          enviarNombre={enviarNombre}
          enviarEliminacion={enviarEliminacion}
        />
      ) : null}
    </RutaProtegida>
  );
}
