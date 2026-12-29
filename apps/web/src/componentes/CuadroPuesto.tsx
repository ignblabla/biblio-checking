import type { DetalleSala } from 'compartido/administracion';
import { formarCodigoPuesto } from 'compartido/catalogo';
import { useState } from 'react';
import type { ResultadoCambio } from '../servicios/catalogo.ts';
import { describirEstadoPuesto, NO_SE_PUEDE_DESHACER } from '../servicios/textos-catalogo.ts';
import { CuadroConfirmacion } from './CuadroConfirmacion.tsx';

const ELIMINAR_PUESTO = 'Eliminar puesto';

/**
 * Acciones de un puesto (RF-F02-04, RF-F02-05, D-F02-13, D-F02-23). "Eliminar puesto" no elimina: pasa al cuadro que pide
 * confirmarlo. Son dos cuadros distintos, cada uno con su `key`: así el lector de pantalla lee el título del segundo, y su
 * foco empieza otra vez en "Cancelar".
 */
export function CuadroPuesto({
  puesto: { fila, numero, habilitado },
  cambiarHabilitado,
  eliminar,
  alCancelar,
}: {
  puesto: DetalleSala['puestos'][number];
  cambiarHabilitado: (habilitado: boolean) => Promise<ResultadoCambio>;
  eliminar: () => Promise<ResultadoCambio>;
  alCancelar: () => void;
}) {
  const [estaEliminando, setEstaEliminando] = useState(false);
  const codigo = formarCodigoPuesto(fila, numero);

  return estaEliminando ? (
    <CuadroConfirmacion
      key="eliminacion"
      titulo={`¿Eliminar el puesto ${codigo}?`}
      texto={NO_SE_PUEDE_DESHACER}
      textoConfirmar={ELIMINAR_PUESTO}
      enviar={eliminar}
      alCancelar={alCancelar}
    />
  ) : (
    <CuadroConfirmacion
      key="acciones"
      titulo={`Puesto ${codigo}`}
      texto={describirEstadoPuesto(habilitado)}
      textoConfirmar={habilitado ? 'Deshabilitar' : 'Habilitar'}
      enviar={() => cambiarHabilitado(!habilitado)}
      accionSecundaria={{ texto: ELIMINAR_PUESTO, alPulsar: () => setEstaEliminando(true) }}
      alCancelar={alCancelar}
    />
  );
}
