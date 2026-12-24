import { useState } from 'react';
import { useNavigate } from 'react-router';
import { crearEnvioUnico } from '../servicios/envio-unico.ts';
import { RUTA_INICIO } from '../servicios/navegacion.ts';
import { cerrarSesion } from '../servicios/sesion.ts';
import { CONTROL } from './estilos.ts';

/**
 * Botón "Cerrar sesión" (CA-F01-03.1, 03.5 y 03.6). Es un componente propio, que solo existe mientras hay sesión, porque
 * un cierre correcto deja su bloqueo activado: al volver a iniciar sesión se monta otro botón, con un bloqueo nuevo.
 */
export function BotonCierreSesion() {
  const navegar = useNavigate();
  const [enviarUnaVez] = useState(crearEnvioUnico);
  const [aviso, setAviso] = useState('');

  async function cerrar(): Promise<void> {
    const resultado = await enviarUnaVez(() => {
      setAviso('Cerrando la sesión…');
      return cerrarSesion();
    });
    if (resultado === null) return;
    if (resultado.esCorrecto) {
      // Siempre, también desde la página de inicio: la ubicación nueva retira la marca de cierre (NavegacionPrincipal).
      await navegar(RUTA_INICIO, { replace: true });
      return;
    }
    setAviso(resultado.mensaje);
  }

  return (
    <>
      <button type="button" style={CONTROL} onClick={() => void cerrar()}>
        Cerrar sesión
      </button>
      {/* `aria-live` y no `role="status"`: la página de inicio ya tiene su propia región de estado. */}
      <span aria-live="polite">{aviso}</span>
    </>
  );
}
