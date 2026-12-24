import { useEffect } from 'react';
import { Link, useLocation, useMatch } from 'react-router';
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
import estilos from './NavegacionPrincipal.module.css';
import { Tejuelo } from './Tejuelo.tsx';

/**
 * Enlace que se marca como la página actual (CA-F10-02.1 y 02.2). Con `useMatch`, que compara como las rutas, y no con
 * `NavLink`: marcaría "Perfil" en `/perfil/no-existe` o, con `end`, nada en `/perfil/` (D-F10-07).
 */
function EnlaceNavegacion({
  ruta,
  children,
  ...opciones
}: {
  ruta: string;
  children: string;
  replace?: boolean;
  state?: unknown;
}) {
  const esActual = useMatch(ruta) !== null;
  return (
    <Link
      to={ruta}
      className={estilos.enlace}
      aria-current={esActual ? 'page' : undefined}
      {...opciones}
    >
      {children}
    </Link>
  );
}

/**
 * Cabecera y navegación comunes a todas las páginas (D-F01-12, D-F10-07). Mientras no se sabe si hay sesión, solo muestra
 * "Inicio" (C-10). El enlace a la administración solo aparece para administradores (CA-F01-05.3); ocultarlo no protege
 * nada: lo hace la API.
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
    <header className={estilos.cabecera}>
      <nav aria-label="Principal" className={estilos.navegacion}>
        <Tejuelo>SitioLibre</Tejuelo>
        <ul className={estilos.lista}>
          <li>
            <EnlaceNavegacion ruta={RUTA_INICIO}>Inicio</EnlaceNavegacion>
          </li>
          {sesion.estado === 'sin_sesion' ? (
            <>
              <li>
                <EnlaceNavegacion ruta={RUTA_REGISTRO} {...enlaceDeAcceso}>
                  Registrarse
                </EnlaceNavegacion>
              </li>
              <li>
                <EnlaceNavegacion ruta={RUTA_INICIO_SESION} {...enlaceDeAcceso}>
                  Iniciar sesión
                </EnlaceNavegacion>
              </li>
            </>
          ) : null}
          {sesion.estado === 'con_sesion' ? (
            <>
              <li>
                <EnlaceNavegacion ruta={RUTA_PERFIL}>Perfil</EnlaceNavegacion>
              </li>
              {sesion.usuario.rol === 'administrador' ? (
                <li>
                  <EnlaceNavegacion ruta={RUTA_ADMINISTRACION}>Administración</EnlaceNavegacion>
                </li>
              ) : null}
              <li>{sesion.usuario.nombre}</li>
              <li className={estilos.cierre}>
                <BotonCierreSesion />
              </li>
            </>
          ) : null}
        </ul>
      </nav>
    </header>
  );
}
