import { EncabezadoPagina } from '../componentes/EncabezadoPagina.tsx';
import { EnlaceInicio } from '../componentes/EstadoConsulta.tsx';
import { Pagina } from '../componentes/Pagina.tsx';
import { MENSAJE_NO_ENCONTRADA, TITULO_NO_ENCONTRADA } from '../servicios/consulta.ts';

/** Dirección de la web que no existe (CA-F01-05.6). El servidor responde `200` con la aplicación (D-F00-07). */
export function PaginaNoEncontrada() {
  return (
    <Pagina>
      <EncabezadoPagina titulo={TITULO_NO_ENCONTRADA} />
      <p>{MENSAJE_NO_ENCONTRADA}</p>
      <EnlaceInicio />
    </Pagina>
  );
}
