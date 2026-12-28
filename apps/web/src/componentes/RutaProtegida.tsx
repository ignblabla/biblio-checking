import type { Rol } from 'compartido/cuentas';
import { Fragment, type ReactNode, useState } from 'react';
import { Navigate, useLocation, useNavigationType } from 'react-router';
import {
  contarCierres,
  crearEstadoDestino,
  decidirAcceso,
  esCierreEnCurso,
  esDocumentoDeVueltaAtras,
  esPrimeraCarga,
  esVueltaAtras,
  RUTA_INICIO,
  RUTA_INICIO_SESION,
} from '../servicios/navegacion.ts';
import { useSesion } from '../servicios/sesion.ts';
import { AvisoSesion } from './AvisoSesion.tsx';
import { EncabezadoPagina } from './EncabezadoPagina.tsx';
import { Pagina } from './Pagina.tsx';

/**
 * Lleva a iniciar sesión y guarda la página pedida (CA-F01-05.1, CA-F01-05.4). El destino se calcula una sola vez: si se
 * volviera a renderizar con la redirección ya empezada, la primera carga parecería una vuelta atrás y se perdería.
 */
function RedireccionInicioSesion() {
  const { pathname, search, hash } = useLocation();
  const tipoNavegacion = useNavigationType();
  const [estado] = useState(() =>
    crearEstadoDestino(`${pathname}${search}${hash}`, {
      esVueltaAtras: esVueltaAtras(tipoNavegacion, {
        esPrimeraCarga: esPrimeraCarga(),
        esDocumentoDeVueltaAtras: esDocumentoDeVueltaAtras(),
      }),
      cierres: contarCierres(),
    }),
  );
  return <Navigate to={RUTA_INICIO_SESION} replace state={estado} />;
}

/**
 * Página privada (RF-F01-05, D-F01-12): exige sesión y, si se indica, un rol. Es solo experiencia de usuario: la API
 * comprueba cada petición (RNF-F01-04). Las redirecciones sustituyen la entrada del historial.
 *
 * El encabezado se pinta siempre, también con el aviso de la sesión (CA-RNF-F01-06.2), y en la misma posición: al pasar
 * del aviso al contenido es el mismo `h1`, así que ni pierde el foco ni lo roba. `migas` va encima, y solo con permiso.
 */
export function RutaProtegida({
  titulo,
  rol,
  migas,
  children,
}: {
  titulo: string;
  rol?: Rol;
  migas?: ReactNode;
  children?: ReactNode;
}) {
  const { sesion, reintentar } = useSesion();
  const acceso = decidirAcceso(sesion, { rol, esCierreEnCurso: esCierreEnCurso() });

  if (acceso === 'ir_a_inicio') return <Navigate to={RUTA_INICIO} replace />;
  if (acceso === 'iniciar_sesion') return <RedireccionInicioSesion />;

  const tienePermiso = acceso !== 'sin_permiso';
  return (
    <Pagina>
      {acceso === 'permitido' ? migas : null}
      <EncabezadoPagina titulo={tienePermiso ? titulo : 'No tienes permiso'} />
      {sesion.estado === 'comprobando' || sesion.estado === 'error' ? (
        <AvisoSesion sesion={sesion} reintentar={reintentar} />
      ) : null}
      {tienePermiso ? null : <p>Tu cuenta no puede acceder a esta página.</p>}
      {/* Si en otra pestaña entra otro usuario, el contenido se vuelve a montar: no quedan a la vista datos del anterior. */}
      {acceso === 'permitido' && sesion.estado === 'con_sesion' ? (
        <Fragment key={sesion.usuario.email}>{children}</Fragment>
      ) : null}
    </Pagina>
  );
}
