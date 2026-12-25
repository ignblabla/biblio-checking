import { useState } from 'react';
import { useNavigate } from 'react-router';
import { crearEnvioUnico } from '../servicios/envio-unico.ts';
import { RUTA_INICIO } from '../servicios/navegacion.ts';
import { cerrarSesion } from '../servicios/sesion.ts';
import estilos from './BotonCierreSesion.module.css';

/**
 * Botón "Cerrar sesión" (CA-F01-03.1, 03.5 y 03.6). Es un componente propio, que solo existe mientras hay sesión, porque
 * un cierre correcto deja su bloqueo activado: al volver a iniciar sesión se monta otro botón, con un bloqueo nuevo.
 */
export function BotonCierreSesion() {
  const navegar = useNavigate();
  const [enviarUnaVez] = useState(crearEnvioUnico);
  const [aviso, setAviso] = useState({ texto: '', esError: false });

  async function cerrar(): Promise<void> {
    const resultado = await enviarUnaVez(() => {
      setAviso({ texto: 'Cerrando la sesión…', esError: false });
      return cerrarSesion();
    });
    if (resultado === null) return;
    if (resultado.esCorrecto) {
      // Siempre, también desde la página de inicio: la ubicación nueva retira la marca de cierre (NavegacionPrincipal).
      await navegar(RUTA_INICIO, { replace: true });
      return;
    }
    setAviso({ texto: resultado.mensaje, esError: true });
  }

  return (
    <>
      <button type="button" className={estilos.boton} onClick={() => void cerrar()}>
        Cerrar sesión
      </button>
      {/* `aria-live` y no `role="status"`: la página de inicio ya tiene su propia región de estado. Es siempre el mismo
          elemento, también vacío. Solo el error va en una banda (C-11). */}
      <span
        aria-live="polite"
        className={aviso.esError ? `${estilos.aviso} ${estilos.error}` : estilos.aviso}
      >
        {aviso.texto}
      </span>
    </>
  );
}
