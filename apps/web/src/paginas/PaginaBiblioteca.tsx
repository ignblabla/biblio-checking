import type { DetalleBiblioteca } from 'compartido/administracion';
import type { DatosSala } from 'compartido/catalogo';
import { Link, useParams } from 'react-router';
import { Datos } from '../componentes/Datos.tsx';
import { EstadoConsulta } from '../componentes/EstadoConsulta.tsx';
import { Formulario } from '../componentes/Formulario.tsx';
import { Migas } from '../componentes/Migas.tsx';
import { RutaProtegida } from '../componentes/RutaProtegida.tsx';
import { crearSala, obtenerBiblioteca, type ResultadoCambio } from '../servicios/catalogo.ts';
import { obtenerTitulo, useConsulta, useFocoAlTitulo } from '../servicios/consulta.ts';
import { CAMPOS_SALA, validarSala } from '../servicios/formulario-sala.ts';
import {
  formarRutaBiblioteca,
  formarRutaHorario,
  formarRutaSala,
  RUTA_ADMINISTRACION,
} from '../servicios/navegacion.ts';
import { AVISO_DEMO, describirHorario, describirPuestos } from '../servicios/textos-catalogo.ts';
import estilos from './PaginaBiblioteca.module.css';

const SALA_CREADA = 'Sala creada';

/**
 * Datos, horario y salas de una biblioteca (CA-F02-01.1 a 01.3, CA-F02-06.5, CA-F02-07.4), y el formulario para crear otra
 * sala (RF-F02-02).
 */
export function VistaBiblioteca({
  biblioteca,
  enviarSala,
}: {
  biblioteca: DetalleBiblioteca;
  enviarSala: (datos: DatosSala) => Promise<ResultadoCambio>;
}) {
  const { id, direccion, zonaHoraria, esDemo, horario, salas } = biblioteca;
  useFocoAlTitulo();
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
        <p className={estilos.cambio}>
          <Link to={formarRutaHorario(id)} className={estilos.enlace}>
            Cambiar el horario
          </Link>
        </p>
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
      <section>
        <h2>Crear una sala</h2>
        <Formulario
          campos={CAMPOS_SALA}
          textoBoton="Crear sala"
          validar={validarSala}
          enviar={enviarSala}
          mensajeExito={SALA_CREADA}
        />
      </section>
    </>
  );
}

/** Una biblioteca del administrador (RF-F02-01, RF-F02-02): exige sesión y rol administrador. */
export function PaginaBiblioteca() {
  const { id = '' } = useParams();
  const consulta = useConsulta(formarRutaBiblioteca(id), () => obtenerBiblioteca(id));
  const { resultado } = consulta;
  const titulo = obtenerTitulo(resultado, 'Biblioteca');

  async function enviarSala(datos: DatosSala): Promise<ResultadoCambio> {
    const sigueEnLaPagina = consulta.iniciarCambio();
    const cambio = await crearSala(id, datos);
    if (!sigueEnLaPagina()) return cambio;
    if (cambio.esCorrecto) {
      // La confirmación sale a la vez que la sala en la lista.
      await consulta.recargar(SALA_CREADA);
    } else if (cambio.codigo === 'NO_ENCONTRADO') {
      // Lo que ya no existe es la biblioteca: la consulta lo confirma, y se ve "Página no encontrada".
      await consulta.recargar('');
    } else if (cambio.codigo === null || cambio.codigo === 'SALA_REPETIDA') {
      // Un envío cortado puede haberse completado: que la sala se vea en la lista. Sin esperar: el mensaje no se retrasa.
      void consulta.actualizar();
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
            anteriores={[{ nombre: 'Administración', ruta: RUTA_ADMINISTRACION }]}
            actual={titulo}
          />
        )
      }
    >
      <EstadoConsulta consulta={consulta} textoCarga="Cargando la biblioteca…" />
      {resultado?.estado === 'encontrado' ? (
        <VistaBiblioteca biblioteca={resultado.datos} enviarSala={enviarSala} />
      ) : null}
    </RutaProtegida>
  );
}
