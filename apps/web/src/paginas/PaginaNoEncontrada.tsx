import { Link } from 'react-router';
import { EncabezadoPagina } from '../componentes/EncabezadoPagina.tsx';
import { Pagina } from '../componentes/Pagina.tsx';
import { RUTA_INICIO } from '../servicios/navegacion.ts';
import estilos from './PaginaNoEncontrada.module.css';

/** Dirección de la web que no existe (CA-F01-05.6). El servidor responde `200` con la aplicación (D-F00-07). */
export function PaginaNoEncontrada() {
  return (
    <Pagina>
      <EncabezadoPagina titulo="Página no encontrada" />
      <p>La dirección que has abierto no existe.</p>
      <p>
        <Link to={RUTA_INICIO} className={estilos.enlace}>
          Ir a la página de inicio
        </Link>
      </p>
    </Pagina>
  );
}
