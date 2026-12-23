import { Link } from 'react-router';
import { EncabezadoPagina } from '../componentes/EncabezadoPagina.tsx';
import { ENLACE } from '../componentes/estilos.ts';
import { RUTA_INICIO } from '../servicios/navegacion.ts';

/** Dirección de la web que no existe (CA-F01-05.6). El servidor responde `200` con la aplicación (D-F00-07). */
export function PaginaNoEncontrada() {
  return (
    <main>
      <EncabezadoPagina titulo="Página no encontrada" />
      <p>La dirección que has abierto no existe.</p>
      <p>
        <Link to={RUTA_INICIO} style={ENLACE}>
          Ir a la página de inicio
        </Link>
      </p>
    </main>
  );
}
