import type { Horario } from 'compartido/catalogo';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { useEnvioFormulario } from '../servicios/envio-formulario.ts';
import {
  HORAS_APERTURA,
  HORAS_CIERRE,
  PERIODO_PROPUESTO,
  validarHorario,
} from '../servicios/formulario-horario.ts';
import type { ResultadoEnvio } from '../servicios/sesion.ts';
import { DIAS } from '../servicios/textos-catalogo.ts';
import { AccionesFormulario } from './AccionesFormulario.tsx';
import estilosCampo from './CampoFormulario.module.css';
import estilosFormulario from './Formulario.module.css';
import estilos from './FormularioHorario.module.css';
import { ResumenErrores } from './ResumenErrores.tsx';

/**
 * Lista de horas. Su nombre accesible empieza por el texto visible e incluye el día: al saltar de control en control, algunos
 * lectores de pantalla no dicen el grupo.
 */
function ListaHoras({
  nombre,
  etiqueta,
  dia,
  horas,
  valorInicial,
  idError,
}: {
  nombre: string;
  etiqueta: string;
  /** Nombre del día, en minúscula. */
  dia: string;
  horas: readonly string[];
  valorInicial: string;
  /** Elemento con el error de la lista. Sin él, no tiene error. */
  idError?: string | undefined;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={estilos.etiqueta}>
        {etiqueta}
      </label>
      <select
        id={id}
        name={nombre}
        aria-label={`${etiqueta}, ${dia}`}
        autoComplete="off"
        defaultValue={valorInicial}
        className={estilosCampo.entrada}
        aria-invalid={idError === undefined ? undefined : true}
        aria-describedby={idError}
      >
        {horas.map((hora) => (
          <option key={hora}>{hora}</option>
        ))}
      </select>
    </div>
  );
}

/** Un día: si abre y, si abre, sus horas. */
function DiaHorario({
  dia,
  nombre,
  periodo,
  error,
}: {
  dia: number;
  nombre: string;
  /** Periodo guardado. Sin él, está cerrado. */
  periodo: Horario[number] | undefined;
  error: string | undefined;
}) {
  const id = useId();
  const [esAbierto, setEsAbierto] = useState(periodo !== undefined);
  const { apertura, cierre } = periodo ?? PERIODO_PROPUESTO;
  const enMinuscula = nombre.toLowerCase();

  return (
    <div role="group" aria-labelledby={`${id}-dia`} className={estilos.dia}>
      <p id={`${id}-dia`} className={estilos.nombre}>
        {nombre}
      </p>
      <div>
        <div className={estilos.abre}>
          <input
            id={`${id}-abre`}
            type="checkbox"
            name={`abre-${dia}`}
            aria-label={`Abre, ${enMinuscula}`}
            // Firefox restaura las casillas y las listas al recargar, y no coincidirían con lo que muestra React.
            autoComplete="off"
            checked={esAbierto}
            onChange={(evento) => setEsAbierto(evento.target.checked)}
            className={estilos.casilla}
          />
          <label htmlFor={`${id}-abre`}>Abre</label>
          {esAbierto ? null : <p className={estilos.cerrado}>Cerrado</p>}
        </div>
        {/* Ocultas, y no retiradas: recuerdan sus horas si se vuelve a marcar el día. El error se oculta con ellas. */}
        <div hidden={!esAbierto} className={estilos.horas}>
          {error === undefined ? null : (
            <p id={`${id}-error`} className={estilosCampo.error}>
              {error}
            </p>
          )}
          <ListaHoras
            nombre={`apertura-${dia}`}
            etiqueta="Hora de apertura"
            dia={enMinuscula}
            horas={HORAS_APERTURA}
            valorInicial={apertura}
          />
          <ListaHoras
            nombre={`dia-${dia}`}
            etiqueta="Hora de cierre"
            dia={enMinuscula}
            horas={HORAS_CIERRE}
            valorInicial={cierre}
            idError={error === undefined ? undefined : `${id}-error`}
          />
        </div>
      </div>
    </div>
  );
}

/** El formulario con los siete días (RF-F02-06, D-F02-24). `horario` solo da los valores iniciales. */
export function FormularioHorario({
  horario,
  enviar,
  rutaSalida,
}: {
  horario: Horario;
  /** Si sale bien, también cambia de página. */
  enviar: (horario: Horario) => Promise<ResultadoEnvio>;
  /** Adónde lleva "Cancelar". */
  rutaSalida: string;
}) {
  const { formulario, alPulsar, estaEnviando, fallo, erroresDelResumen, buscarError } =
    useEnvioFormulario({
      validar: validarHorario,
      enviar,
      // Nada más que hacer: con `alEnviar`, sigue en "Enviando…" hasta que se cambia de página.
      alEnviar: () => {},
    });

  return (
    <form
      ref={formulario}
      noValidate
      className={estilosFormulario.formulario}
      onSubmit={(evento) => void alPulsar(evento)}
    >
      <ResumenErrores
        mensaje={fallo?.mensaje}
        errores={erroresDelResumen}
        obtenerEtiqueta={(campo) => DIAS.find((_, posicion) => campo === `dia-${posicion + 1}`)}
      />
      {DIAS.map((nombre, posicion) => {
        const dia = posicion + 1;
        return (
          <DiaHorario
            key={dia}
            dia={dia}
            nombre={nombre}
            periodo={horario.find((periodo) => periodo.dia === dia)}
            error={buscarError(`dia-${dia}`)}
          />
        );
      })}
      <div className={estilos.acciones}>
        <AccionesFormulario textoBoton="Guardar horario" estaEnviando={estaEnviando} />
        <Link to={rutaSalida} className={estilos.salida}>
          Cancelar
        </Link>
      </div>
    </form>
  );
}
