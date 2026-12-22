import { useId } from 'react';

export type DefinicionCampo = {
  /** Nombre del campo en el esquema compartido y en los errores de la API. */
  nombre: string;
  etiqueta: string;
  tipo: 'text' | 'email' | 'password';
  autocompletar: 'email' | 'name' | 'current-password' | 'new-password';
  ayuda?: string;
};

/**
 * Campo de un formulario (RNF-F01-06, D-F01-13): etiqueta, ayuda y error asociados. No controla su valor: lo guarda el
 * propio campo, también la contraseña, y se conserva si el envío falla (C-14).
 */
export function CampoFormulario({
  nombre,
  etiqueta,
  tipo,
  autocompletar,
  ayuda,
  error,
}: DefinicionCampo & { error?: string | undefined }) {
  const id = useId();
  const idAyuda = `${id}-ayuda`;
  const idError = `${id}-error`;
  const descripciones = [
    ...(error === undefined ? [] : [idError]),
    ...(ayuda === undefined ? [] : [idAyuda]),
  ];

  return (
    <div>
      <label htmlFor={id}>{etiqueta}</label>
      <input
        id={id}
        name={nombre}
        type={tipo}
        autoComplete={autocompletar}
        required
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={descripciones.length === 0 ? undefined : descripciones.join(' ')}
      />
      {ayuda === undefined ? null : <p id={idAyuda}>{ayuda}</p>}
      {error === undefined ? null : <p id={idError}>{error}</p>}
    </div>
  );
}
