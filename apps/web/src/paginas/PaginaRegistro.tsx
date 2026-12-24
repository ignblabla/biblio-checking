import { DatosRegistro, LONGITUD_MAXIMA_CLAVE, LONGITUD_MINIMA_CLAVE } from 'compartido/cuentas';
import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { AvisoSesion } from '../componentes/AvisoSesion.tsx';
import type { DefinicionCampo } from '../componentes/CampoFormulario.tsx';
import { EncabezadoPagina } from '../componentes/EncabezadoPagina.tsx';
import { Formulario } from '../componentes/Formulario.tsx';
import { Pagina } from '../componentes/Pagina.tsx';
import { contarCierres, obtenerDestino, RUTA_INICIO_SESION } from '../servicios/navegacion.ts';
import { registrar, useSesion } from '../servicios/sesion.ts';
import { validarFormulario } from '../servicios/validacion.ts';

const CAMPOS: readonly DefinicionCampo[] = [
  { nombre: 'email', etiqueta: 'Email', tipo: 'email', autocompletar: 'email' },
  { nombre: 'nombre', etiqueta: 'Nombre', tipo: 'text', autocompletar: 'name' },
  {
    nombre: 'clave',
    etiqueta: 'Contraseña',
    tipo: 'password',
    autocompletar: 'new-password',
    ayuda: `De ${LONGITUD_MINIMA_CLAVE} a ${LONGITUD_MAXIMA_CLAVE} caracteres. Puedes usar espacios.`,
  },
];

const validar = (valores: unknown) => validarFormulario(DatosRegistro, valores);

/**
 * Registro de estudiantes (RF-F01-01). Con la sesión iniciada, también la que acaba de abrir el registro, sale hacia la
 * página pedida (CA-F01-05.4). El formulario se ve siempre, aunque aún no se sepa si hay sesión (C-10).
 */
export function PaginaRegistro() {
  const { sesion, reintentar } = useSesion();
  const { state } = useLocation();
  const [estaRegistrado, setEstaRegistrado] = useState(false);

  if (sesion.estado === 'con_sesion') {
    return <Navigate to={obtenerDestino(state, contarCierres())} replace />;
  }
  return (
    <Pagina>
      <EncabezadoPagina titulo="Registro" />
      <Formulario
        campos={CAMPOS}
        textoBoton="Registrarse"
        validar={validar}
        enviar={registrar}
        alEnviar={() => setEstaRegistrado(true)}
      />
      {estaRegistrado && sesion.estado === 'error' ? (
        <AvisoSesion sesion={sesion} reintentar={reintentar} />
      ) : null}
      <p>
        ¿Ya tienes cuenta?{' '}
        <Link to={RUTA_INICIO_SESION} replace state={state as unknown}>
          Inicia sesión
        </Link>
      </p>
    </Pagina>
  );
}
