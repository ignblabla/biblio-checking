import { Link } from 'react-router';
import estilos from './Migas.module.css';

export type Miga = { nombre: string; ruta: string };

/**
 * Camino hasta la página: "Administración › Central › Sala Azul" (D-F02-12, D-F02-21). Los niveles anteriores son enlaces y
 * la página actual, texto. El separador es de CSS, y los lectores de pantalla no lo leen.
 */
export function Migas({ anteriores, actual }: { anteriores: readonly Miga[]; actual: string }) {
  return (
    <nav aria-label="Ruta de navegación" className={estilos.migas}>
      <ol className={estilos.lista}>
        {/* La posición, y no el nombre: al llegar los datos, el enlace sigue siendo el mismo y no pierde el foco. */}
        {anteriores.map(({ nombre, ruta }, posicion) => (
          <li key={posicion}>
            <Link to={ruta} className={estilos.enlace}>
              {nombre}
            </Link>
          </li>
        ))}
        <li>
          <span aria-current="page" className={estilos.actual}>
            {actual}
          </span>
        </li>
      </ol>
    </nav>
  );
}
