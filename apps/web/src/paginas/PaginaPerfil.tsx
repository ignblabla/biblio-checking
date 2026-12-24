import {
  CambioClave,
  CambioNombre,
  LONGITUD_MAXIMA_CLAVE,
  LONGITUD_MINIMA_CLAVE,
} from 'compartido/cuentas';
import type { DefinicionCampo } from '../componentes/CampoFormulario.tsx';
import { Datos } from '../componentes/Datos.tsx';
import { Formulario } from '../componentes/Formulario.tsx';
import { RutaProtegida } from '../componentes/RutaProtegida.tsx';
import { cambiarClave, cambiarNombre, NOMBRE_ROL, useSesion } from '../servicios/sesion.ts';
import { validarFormulario } from '../servicios/validacion.ts';

const CAMPOS_NOMBRE: readonly DefinicionCampo[] = [
  { nombre: 'nombre', etiqueta: 'Nombre', tipo: 'text', autocompletar: 'name' },
];

const CAMPOS_CLAVE: readonly DefinicionCampo[] = [
  {
    nombre: 'claveActual',
    etiqueta: 'Contraseña actual',
    tipo: 'password',
    autocompletar: 'current-password',
  },
  {
    nombre: 'claveNueva',
    etiqueta: 'Contraseña nueva',
    tipo: 'password',
    autocompletar: 'new-password',
    ayuda: `De ${LONGITUD_MINIMA_CLAVE} a ${LONGITUD_MAXIMA_CLAVE} caracteres. Puedes usar espacios.`,
  },
];

const validarNombre = (valores: unknown) => validarFormulario(CambioNombre, valores);
const validarClave = (valores: unknown) => validarFormulario(CambioClave, valores);

/** Datos de la cuenta y sus dos formularios, independientes entre sí (CA-F01-04.1 a 04.6). */
function ContenidoPerfil() {
  const { sesion } = useSesion();
  if (sesion.estado !== 'con_sesion') return null;
  const { nombre, email, rol, esDemo } = sesion.usuario;

  return (
    <>
      <Datos
        datos={[
          { nombre: 'Email', valor: email },
          { nombre: 'Nombre', valor: nombre },
          { nombre: 'Rol', valor: NOMBRE_ROL[rol] },
        ]}
      />
      {/* Antes de los formularios, también para el lector de pantalla (CA-F01-07.4). Quien rechaza el cambio es la API. */}
      {esDemo ? <p>Las cuentas de demo no se pueden modificar</p> : null}
      <section>
        <h2>Cambiar el nombre</h2>
        <Formulario
          campos={CAMPOS_NOMBRE}
          valoresIniciales={{ nombre }}
          textoBoton="Guardar nombre"
          validar={validarNombre}
          enviar={cambiarNombre}
          mensajeExito="Nombre guardado"
        />
      </section>
      <section>
        <h2>Cambiar la contraseña</h2>
        <Formulario
          campos={CAMPOS_CLAVE}
          cuenta={email}
          textoBoton="Cambiar contraseña"
          validar={validarClave}
          enviar={cambiarClave}
          mensajeExito="Contraseña cambiada. Se ha cerrado la sesión en tus otros dispositivos"
        />
      </section>
    </>
  );
}

/** Perfil (RF-F01-04): exige sesión. */
export function PaginaPerfil() {
  return (
    <RutaProtegida titulo="Perfil">
      <ContenidoPerfil />
    </RutaProtegida>
  );
}
