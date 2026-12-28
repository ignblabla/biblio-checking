import { Link } from 'react-router';
import type { ResultadoConsulta } from '../servicios/catalogo.ts';
import { type Consulta, MENSAJE_NO_ENCONTRADA } from '../servicios/consulta.ts';
import { RUTA_INICIO } from '../servicios/navegacion.ts';
import { MENSAJE_SIN_CONEXION } from '../servicios/peticion.ts';
import { BotonReintentar } from './BotonReintentar.tsx';
import estilos from './EstadoConsulta.module.css';

/** Salida de una dirección que no existe (CA-F01-05.6, CA-F02-01.4). */
export function EnlaceInicio() {
  return (
    <p>
      <Link to={RUTA_INICIO} className={estilos.enlace}>
        Ir a la página de inicio
      </Link>
    </p>
  );
}

function obtenerTexto(
  resultado: ResultadoConsulta<unknown> | undefined,
  textoCarga: string,
): string {
  switch (resultado?.estado) {
    case undefined:
      return textoCarga;
    case 'encontrado':
      return '';
    case 'no_encontrado':
      return MENSAJE_NO_ENCONTRADA;
    case 'sin_conexion':
      return MENSAJE_SIN_CONEXION;
  }
}

/**
 * Lo que se ve mientras no están los datos: la carga, el fallo con "Reintentar" o que la dirección no existe (CA-F02-01.4 y
 * 01.5). La región es siempre la misma, para que el lector de pantalla anuncie cada cambio, también que no existe.
 */
export function EstadoConsulta({
  consulta: { resultado, esReintento, reintentar },
  textoCarga,
}: {
  consulta: Consulta<unknown>;
  textoCarga: string;
}) {
  const estaCargando = resultado === undefined;
  const tieneBoton = resultado?.estado === 'sin_conexion' || (estaCargando && esReintento);

  return (
    <>
      <p role="status" className={estilos.estado}>
        {obtenerTexto(resultado, textoCarga)}
      </p>
      {tieneBoton ? <BotonReintentar alPulsar={estaCargando ? undefined : reintentar} /> : null}
      {resultado?.estado === 'no_encontrado' ? <EnlaceInicio /> : null}
    </>
  );
}
