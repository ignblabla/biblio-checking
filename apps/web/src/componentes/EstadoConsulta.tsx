import { Link } from 'react-router';
import { type Consulta, MENSAJE_NO_ENCONTRADA } from '../servicios/consulta.ts';
import { RUTA_INICIO } from '../servicios/navegacion.ts';
import { MENSAJE_SIN_CONEXION } from '../servicios/peticion.ts';
import { BotonReintentar } from './BotonReintentar.tsx';
import estilos from './EstadoConsulta.module.css';

/** Salida de una página sin contenido. */
export function EnlaceSalida({ ruta, children }: { ruta: string; children: string }) {
  return (
    <p>
      <Link to={ruta} className={estilos.enlace}>
        {children}
      </Link>
    </p>
  );
}

/** Salida de una dirección que no existe (CA-F01-05.6, CA-F02-01.4). */
export function EnlaceInicio() {
  return <EnlaceSalida ruta={RUTA_INICIO}>Ir a la página de inicio</EnlaceSalida>;
}

function obtenerTexto(
  { resultado, aviso }: Pick<Consulta<unknown>, 'resultado' | 'aviso'>,
  textoCarga: string,
): string {
  switch (resultado?.estado) {
    case undefined:
      return textoCarga;
    case 'encontrado':
      return aviso;
    case 'no_encontrado':
      return MENSAJE_NO_ENCONTRADA;
    case 'ya_no_existe':
      return 'Ya no existe';
    case 'sin_conexion':
      return aviso === '' ? MENSAJE_SIN_CONEXION : `${aviso}. ${MENSAJE_SIN_CONEXION}`;
  }
}

/**
 * Lo que se ve mientras no están los datos: la carga, el fallo con "Reintentar" o que la dirección no existe (CA-F02-01.4 y
 * 01.5). Con ellos, el aviso de un cambio, como "Sala eliminada" (D-F02-15). La región es siempre la misma, para que el
 * lector de pantalla anuncie cada cambio, también que no existe.
 */
export function EstadoConsulta({
  consulta: { resultado, esReintento, aviso, reintentar },
  textoCarga,
}: {
  consulta: Pick<Consulta<unknown>, 'resultado' | 'esReintento' | 'aviso' | 'reintentar'>;
  textoCarga: string;
}) {
  const estaCargando = resultado === undefined;
  const tieneBoton = resultado?.estado === 'sin_conexion' || (estaCargando && esReintento);

  return (
    <>
      <p role="status" className={estilos.estado}>
        {obtenerTexto({ resultado, aviso }, textoCarga)}
      </p>
      {tieneBoton ? <BotonReintentar alPulsar={estaCargando ? undefined : reintentar} /> : null}
      {resultado?.estado === 'no_encontrado' ? <EnlaceInicio /> : null}
    </>
  );
}
