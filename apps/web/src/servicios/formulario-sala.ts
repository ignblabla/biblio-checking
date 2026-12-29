import { DatosSala } from 'compartido/catalogo';
import type { DefinicionCampo } from '../componentes/CampoFormulario.tsx';
import { validarFormulario } from './validacion.ts';

// Lo común a crear y a renombrar una sala (RF-F02-02).

export const CAMPOS_SALA: readonly DefinicionCampo[] = [
  { nombre: 'nombre', etiqueta: 'Nombre', tipo: 'text', autocompletar: 'off' },
];

export const validarSala = (valores: unknown) => validarFormulario(DatosSala, valores);
