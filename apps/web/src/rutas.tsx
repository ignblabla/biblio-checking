import { createBrowserRouter, Outlet } from 'react-router';
import { NavegacionPrincipal } from './componentes/NavegacionPrincipal.tsx';
import { PaginaAdministracion } from './paginas/PaginaAdministracion.tsx';
import { PaginaBiblioteca } from './paginas/PaginaBiblioteca.tsx';
import { PaginaHorario } from './paginas/PaginaHorario.tsx';
import { PaginaInicio } from './paginas/PaginaInicio.tsx';
import { PaginaInicioSesion } from './paginas/PaginaInicioSesion.tsx';
import { PaginaNoEncontrada } from './paginas/PaginaNoEncontrada.tsx';
import { PaginaPerfil } from './paginas/PaginaPerfil.tsx';
import { PaginaRegistro } from './paginas/PaginaRegistro.tsx';
import { PaginaSala } from './paginas/PaginaSala.tsx';
import {
  anotarNavegacion,
  RUTA_ADMINISTRACION,
  RUTA_BIBLIOTECA,
  RUTA_HORARIO,
  RUTA_INICIO,
  RUTA_INICIO_SESION,
  RUTA_PERFIL,
  RUTA_REGISTRO,
  RUTA_SALA,
} from './servicios/navegacion.ts';

function Estructura() {
  return (
    <>
      <NavegacionPrincipal />
      <Outlet />
    </>
  );
}

/** Rutas de la web (D-F01-12). Las privadas se protegen en su propia página, con `RutaProtegida`. */
export const router = createBrowserRouter([
  {
    element: <Estructura />,
    children: [
      { path: RUTA_INICIO, element: <PaginaInicio /> },
      { path: RUTA_REGISTRO, element: <PaginaRegistro /> },
      { path: RUTA_INICIO_SESION, element: <PaginaInicioSesion /> },
      { path: RUTA_PERFIL, element: <PaginaPerfil /> },
      { path: RUTA_ADMINISTRACION, element: <PaginaAdministracion /> },
      { path: RUTA_BIBLIOTECA, element: <PaginaBiblioteca /> },
      { path: RUTA_HORARIO, element: <PaginaHorario /> },
      { path: RUTA_SALA, element: <PaginaSala /> },
      { path: '*', element: <PaginaNoEncontrada /> },
    ],
  },
]);

// Fuera de React a propósito: el router avisa antes de que se pinte la página nueva. En un efecto de `Estructura` sería
// tarde, porque los efectos de los hijos (el foco de `EncabezadoPagina`) se ejecutan antes que los del padre.
// Una vez por cada cambio de ubicación: el aviso de `navegacion.ts` dura exactamente una página.
let ubicacion = router.state.location;
router.subscribe(({ location }) => {
  if (location !== ubicacion) {
    ubicacion = location;
    anotarNavegacion();
  }
});
