import { RutaProtegida } from '../componentes/RutaProtegida.tsx';

/** Perfil (RF-F01-04): exige sesión. Su contenido llega en T-F01-11. */
export function PaginaPerfil() {
  return <RutaProtegida titulo="Perfil" />;
}
