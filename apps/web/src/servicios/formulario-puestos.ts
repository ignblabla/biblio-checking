import { DatosPuestos, NUMERO_MAXIMO_PUESTO, NUMERO_MINIMO_PUESTO } from 'compartido/catalogo';
import type { DefinicionCampo } from '../componentes/CampoFormulario.tsx';
import type { ValoresFormulario } from './envio-formulario.ts';
import { type ResultadoValidacion, validarFormulario } from './validacion.ts';

// Formulario para añadir puestos (RF-F02-03, D-F02-23).

const AYUDA_NUMERO = `Del ${NUMERO_MINIMO_PUESTO} al ${NUMERO_MAXIMO_PUESTO}`;

export const CAMPOS_PUESTOS: readonly DefinicionCampo[] = [
  {
    nombre: 'fila',
    etiqueta: 'Fila',
    tipo: 'text',
    autocompletar: 'off',
    ayuda: 'Una letra, de la A a la Z',
  },
  {
    nombre: 'primero',
    etiqueta: 'Primer número',
    tipo: 'numero',
    autocompletar: 'off',
    ayuda: AYUDA_NUMERO,
  },
  {
    nombre: 'ultimo',
    etiqueta: 'Último número',
    tipo: 'numero',
    autocompletar: 'off',
    ayuda: AYUDA_NUMERO,
  },
];

const recortar = (valor: FormDataEntryValue | undefined) =>
  typeof valor === 'string' ? valor.trim() : '';

/** Solo cifras. `Number` admite más: "" sería 0 y "1e1" sería 10. El esquema rechaza `NaN` con el mensaje del campo. */
function convertirNumero(valor: FormDataEntryValue | undefined): number {
  const texto = recortar(valor);
  return /^\d+$/.test(texto) ? Number(texto) : NaN;
}

/** El esquema solo acepta números y no recorta la fila: lo escrito se convierte antes de validarlo. */
export const validarPuestos = ({
  fila,
  primero,
  ultimo,
}: ValoresFormulario): ResultadoValidacion<DatosPuestos> =>
  validarFormulario(DatosPuestos, {
    fila: recortar(fila),
    primero: convertirNumero(primero),
    ultimo: convertirNumero(ultimo),
  });
