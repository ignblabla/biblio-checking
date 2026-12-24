import type { RespuestaSalud } from 'compartido/salud';
import { useEffect, useState } from 'react';
import { EncabezadoPagina } from '../componentes/EncabezadoPagina.tsx';
import { Pagina } from '../componentes/Pagina.tsx';
import { obtenerSalud } from '../servicios/salud.ts';

/** `undefined`: comprobando; `null`: no se puede conectar; si no, la respuesta de la API. */
type SaludPagina = RespuestaSalud | null | undefined;

function textoSalud(salud: SaludPagina): string {
  if (salud === undefined) {
    return 'Comprobando el estado del sistema…';
  }
  if (salud === null) {
    return 'No se puede conectar con el servidor';
  }
  return salud.estado === 'ok' ? 'Sistema operativo' : 'Sistema con incidencias';
}

/**
 * Página de inicio (RF-F00-02, RF-F00-03, RNF-F00-09; plan de F00 §6). El estado se consulta una vez al
 * cargar y se comunica con texto dentro de `role="status"`, que existe desde el primer render para que
 * los lectores de pantalla anuncien el cambio (CA-F00-02.4). La versión solo se muestra si hay respuesta
 * (CA-F00-03.2).
 */
export function PaginaInicio() {
  const [salud, setSalud] = useState<SaludPagina>(undefined);

  useEffect(() => {
    // StrictMode monta el efecto dos veces en desarrollo: solo la consulta vigente actualiza la página.
    let esVigente = true;
    void obtenerSalud().then((respuesta) => {
      if (esVigente) {
        setSalud(respuesta);
      }
    });
    return () => {
      esVigente = false;
    };
  }, []);

  return (
    <Pagina>
      <EncabezadoPagina titulo="SitioLibre" />
      <p role="status">{textoSalud(salud)}</p>
      {salud ? <p>Versión {salud.version}</p> : null}
    </Pagina>
  );
}
