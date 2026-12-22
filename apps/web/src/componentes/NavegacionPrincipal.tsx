import { type CSSProperties, useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import {
  RUTA_ADMINISTRACION,
  RUTA_INICIO,
  RUTA_INICIO_SESION,
  RUTA_PERFIL,
  RUTA_REGISTRO,
  terminarCierre,
} from '../servicios/navegacion.ts';
import { useSesion } from '../servicios/sesion.ts';
import { BotonCierreSesion } from './BotonCierreSesion.tsx';

/** Al menos 24 px de alto (WCAG 2.2 AA, 2.5.8): con los estilos del navegador, los enlaces miden 17 px. */
const ENLACE: CSSProperties = { display: 'inline-block', paddingBlock: 4 };

/**
 * Navegación común a todas las páginas (D-F01-12). Mientras no se sabe si hay sesión, solo muestra "Inicio" (C-10). El
 * enlace a la administración solo aparece para administradores (CA-F01-05.3); ocultarlo no protege nada: lo hace la API.
 */
export function NavegacionPrincipal() {
  const { sesion } = useSesion();
  const ubicacion = useLocation();

  // Depende de la ubicación, no solo de la ruta: al cerrar la sesión estando ya en la página de inicio, la ruta no cambia.
  useEffect(() => {
    if (ubicacion.pathname === RUTA_INICIO) {
      terminarCierre();
    }
  }, [ubicacion]);

  // Entre el registro y el inicio de sesión se conserva la página pedida y no se añaden entradas al historial.
  const esPaginaDeAcceso =
    ubicacion.pathname === RUTA_REGISTRO || ubicacion.pathname === RUTA_INICIO_SESION;
  const enlaceDeAcceso = esPaginaDeAcceso
    ? { replace: true, state: ubicacion.state as unknown }
    : {};

  return (
    <header>
      <nav aria-label="Principal">
        <ul>
          <li>
            <Link to={RUTA_INICIO} style={ENLACE}>
              Inicio
            </Link>
          </li>
          {sesion.estado === 'sin_sesion' ? (
            <>
              <li>
                <Link to={RUTA_REGISTRO} style={ENLACE} {...enlaceDeAcceso}>
                  Registrarse
                </Link>
              </li>
              <li>
                <Link to={RUTA_INICIO_SESION} style={ENLACE} {...enlaceDeAcceso}>
                  Iniciar sesión
                </Link>
              </li>
            </>
          ) : null}
          {sesion.estado === 'con_sesion' ? (
            <>
              <li>
                <Link to={RUTA_PERFIL} style={ENLACE}>
                  Perfil
                </Link>
              </li>
              {sesion.usuario.rol === 'administrador' ? (
                <li>
                  <Link to={RUTA_ADMINISTRACION} style={ENLACE}>
                    Administración
                  </Link>
                </li>
              ) : null}
              <li>{sesion.usuario.nombre}</li>
              <li>
                <BotonCierreSesion />
              </li>
            </>
          ) : null}
        </ul>
      </nav>
    </header>
  );
}
