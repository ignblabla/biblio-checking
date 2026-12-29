import type { DetalleSala } from 'compartido/administracion';
import type { DatosPuestos, DatosSala } from 'compartido/catalogo';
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
  actualizarPuesto,
  crearPuestos,
  eliminarPuesto,
  eliminarSala,
  obtenerSala,
  renombrarSala,
  type ResultadoCambio,
} from '../servicios/catalogo.ts';
import { obtenerTitulo, useConsulta, useFocoAlTitulo } from '../servicios/consulta.ts';
import { CAMPOS_PUESTOS, validarPuestos } from '../servicios/formulario-puestos.ts';
import { CAMPOS_SALA, validarSala } from '../servicios/formulario-sala.ts';
import {
  anotarAviso,
  formarRutaBiblioteca,
  formarRutaSala,
  RUTA_ADMINISTRACION,
} from '../servicios/navegacion.ts';
import { MENSAJE_SIN_CONEXION } from '../servicios/peticion.ts';
import {
  AVISO_DEMO,
  describirCambioPuesto,
  describirEliminacionSala,
  NO_SE_PUEDE_DESHACER,
} from '../servicios/textos-catalogo.ts';

const NOMBRE_GUARDADO = 'Nombre guardado';
const SALA_ELIMINADA = 'Sala eliminada';
const PUESTOS_CREADOS = 'Puestos añadidos';

type Puesto = DetalleSala['puestos'][number];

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

/** Los puestos de una sala, sus acciones (RF-F02-02 a RF-F02-05) y, en la demo, el aviso (CA-F02-07.4). */
export function VistaSala({
  sala,
  enviarPuestos,
  enviarHabilitado,
  enviarEliminacionPuesto,
  comprobar,
  enviarNombre,
  enviarEliminacion,
}: {
  sala: DetalleSala;
  enviarPuestos: (datos: DatosPuestos) => Promise<ResultadoCambio>;
  enviarHabilitado: (puesto: Puesto, habilitado: boolean) => Promise<ResultadoCambio>;
  enviarEliminacionPuesto: (puesto: Puesto) => Promise<ResultadoCambio>;
  comprobar: () => Promise<unknown>;
  enviarNombre: (datos: DatosSala) => Promise<ResultadoCambio>;
  enviarEliminacion: () => Promise<ResultadoCambio>;
}) {
  const [avisoPuestos, setAvisoPuestos] = useState('');
  /** Los últimos enviados: quien añade varias filas iguales solo cambia la letra (D-F02-23). */
  const [numeros, setNumeros] = useState({ primero: '', ultimo: '' });
  useFocoAlTitulo();

  /** El aviso de un puesto se retira al empezar cualquier otro cambio de la sala (D-F02-23). */
  const retirandoAviso =
    <Datos extends unknown[]>(enviar: (...datos: Datos) => Promise<ResultadoCambio>) =>
    (...datos: Datos) => {
      setAvisoPuestos('');
      return enviar(...datos);
    };

  const enviarYRecordarNumeros = retirandoAviso(async (datos: DatosPuestos) => {
    const cambio = await enviarPuestos(datos);
    if (cambio.esCorrecto) {
      // El formulario vuelve a sus valores iniciales: la fila, vacía, y estos números.
      setNumeros({ primero: String(datos.primero), ultimo: String(datos.ultimo) });
    }
    return cambio;
  });

  return (
    <>
      {sala.esDemo ? <p>{AVISO_DEMO}</p> : null}
      <PuestosSala
        puestos={sala.puestos}
        aviso={avisoPuestos}
        alAvisar={setAvisoPuestos}
        enviarHabilitado={retirandoAviso(enviarHabilitado)}
        enviarEliminacion={retirandoAviso(enviarEliminacionPuesto)}
        comprobar={comprobar}
      />
      <section>
        <h2>Añadir puestos</h2>
        <Formulario
          campos={CAMPOS_PUESTOS}
          valoresIniciales={numeros}
          textoBoton="Añadir puestos"
          validar={validarPuestos}
          enviar={enviarYRecordarNumeros}
          mensajeExito={PUESTOS_CREADOS}
        />
      </section>
      <section>
        <h2>Cambiar el nombre</h2>
        <Formulario
          campos={CAMPOS_SALA}
          valoresIniciales={{ nombre: sala.nombre }}
          textoBoton="Guardar nombre"
          validar={validarSala}
          enviar={retirandoAviso(enviarNombre)}
          mensajeExito={NOMBRE_GUARDADO}
        />
      </section>
      <EliminacionSala sala={sala} enviar={retirandoAviso(enviarEliminacion)} />
    </>
  );
}

/** Una sala de una biblioteca del administrador (RF-F02-02 a RF-F02-05): exige sesión y rol administrador. */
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

  async function enviarPuestos(datos: DatosPuestos): Promise<ResultadoCambio> {
    const sigueEnLaPagina = consulta.iniciarCambio();
    const cambio = await crearPuestos(id, idSala, datos);
    if (!sigueEnLaPagina()) return cambio;
    if (cambio.esCorrecto) {
      // La confirmación sale a la vez que los puestos en su fila.
      await consulta.recargar(PUESTOS_CREADOS);
    } else if (cambio.codigo === 'NO_ENCONTRADO') {
      // Aquí solo puede faltar la sala.
      consulta.anotarInexistente();
    } else if (cambio.codigo === null || cambio.codigo === 'PUESTO_REPETIDO') {
      // Un envío cortado puede haberse completado: que los puestos se vean. Sin esperar: el mensaje no se retrasa.
      void consulta.comprobar();
    }
    return cambio;
  }

  /** Cambio de un puesto que ya existía. `aviso`: lo que se lee si se guarda pero no se pueden volver a pedir los datos. */
  async function enviarCambioPuesto(
    enviar: () => Promise<ResultadoCambio>,
    aviso: string,
  ): Promise<ResultadoCambio> {
    const sigueEnLaPagina = consulta.iniciarCambio();
    const cambio = await enviar();
    if (!sigueEnLaPagina()) return cambio;
    if (cambio.esCorrecto) {
      await consulta.recargar(aviso);
    } else if (cambio.codigo === 'NO_ENCONTRADO') {
      // La API responde lo mismo si falta el puesto que si falta la sala: se sabe al volver a pedirla (D-F02-23).
      if ((await consulta.comprobar()) === 'sin_conexion') {
        return { ...cambio, mensaje: MENSAJE_SIN_CONEXION, codigo: null };
      }
    }
    return cambio;
  }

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
          enviarPuestos={enviarPuestos}
          enviarHabilitado={(puesto, habilitado) =>
            enviarCambioPuesto(
              () => actualizarPuesto(id, idSala, puesto.id, { habilitado }),
              describirCambioPuesto(puesto, habilitado ? 'habilitado' : 'deshabilitado'),
            )
          }
          enviarEliminacionPuesto={(puesto) =>
            enviarCambioPuesto(
              () => eliminarPuesto(id, idSala, puesto.id),
              describirCambioPuesto(puesto, 'eliminado'),
            )
          }
          comprobar={consulta.comprobar}
          enviarNombre={enviarNombre}
          enviarEliminacion={enviarEliminacion}
        />
      ) : null}
    </RutaProtegida>
  );
}
