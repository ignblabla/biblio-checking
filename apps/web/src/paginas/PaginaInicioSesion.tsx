import { DatosInicioSesion } from 'compartido/cuentas';
import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { AvisoSesion } from '../componentes/AvisoSesion.tsx';
import type { DefinicionCampo } from '../componentes/CampoFormulario.tsx';
import { CuentasDemo } from '../componentes/CuentasDemo.tsx';
import { EncabezadoPagina } from '../componentes/EncabezadoPagina.tsx';
import { Formulario } from '../componentes/Formulario.tsx';
import { Pagina } from '../componentes/Pagina.tsx';
import { contarCierres, obtenerDestino, RUTA_REGISTRO } from '../servicios/navegacion.ts';
import { iniciarSesion, useSesion } from '../servicios/sesion.ts';
import { validarFormulario } from '../servicios/validacion.ts';

const CAMPOS: readonly DefinicionCampo[] = [
  { nombre: 'email', etiqueta: 'Email', tipo: 'email', autocompletar: 'email' },
  {
    nombre: 'clave',
    etiqueta: 'Contraseña',
    tipo: 'password',
    autocompletar: 'current-password',
  },
];

const validar = (valores: unknown) => validarFormulario(DatosInicioSesion, valores);

/**
 * Inicio de sesión (RF-F01-02). Con la sesión iniciada sale hacia la página pedida (CA-F01-05.4). El formulario se ve
 * siempre, aunque aún no se sepa si hay sesión (C-10).
 */
export function PaginaInicioSesion() {
  const { sesion, reintentar } = useSesion();
  const { state } = useLocation();
  const [estaIdentificado, setEstaIdentificado] = useState(false);

  if (sesion.estado === 'con_sesion') {
    return <Navigate to={obtenerDestino(state, contarCierres())} replace />;
  }
  return (
    <Pagina>
      <EncabezadoPagina titulo="Iniciar sesión" />
      <Formulario
        campos={CAMPOS}
        textoBoton="Iniciar sesión"
        validar={validar}
        enviar={iniciarSesion}
        alEnviar={() => setEstaIdentificado(true)}
      />
      {estaIdentificado && sesion.estado === 'error' ? (
        <AvisoSesion sesion={sesion} reintentar={reintentar} />
      ) : null}
      <p>
        ¿No tienes cuenta?{' '}
        <Link to={RUTA_REGISTRO} replace state={state as unknown}>
          Regístrate
        </Link>
      </p>
      <CuentasDemo />
    </Pagina>
  );
}
