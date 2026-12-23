import { BibliotecasAsignadas } from '../componentes/BibliotecasAsignadas.tsx';
import { RutaProtegida } from '../componentes/RutaProtegida.tsx';

/** Administración (RF-F01-06): exige sesión y rol administrador (CA-F01-05.2). */
export function PaginaAdministracion() {
  return (
    <RutaProtegida titulo="Administración" rol="administrador">
      <BibliotecasAsignadas />
    </RutaProtegida>
  );
}
