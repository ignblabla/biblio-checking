import { useId } from 'react';
import estilos from './CampoFormulario.module.css';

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
 * propio campo, también la contraseña, y se conserva si el envío falla (C-14). `valorInicial` solo cambia lo que se ve si
 * el usuario no ha escrito nada en el campo.
 */
export function CampoFormulario({
  nombre,
  etiqueta,
  tipo,
  autocompletar,
  ayuda,
  valorInicial,
  error,
}: DefinicionCampo & { valorInicial?: string | undefined; error?: string | undefined }) {
  const id = useId();
  const idAyuda = `${id}-ayuda`;
  const idError = `${id}-error`;
  const descripciones = [
    ...(error === undefined ? [] : [idError]),
    ...(ayuda === undefined ? [] : [idAyuda]),
  ];

  return (
    <div className={estilos.campo}>
      <label htmlFor={id} className={estilos.etiqueta}>
        {etiqueta}
      </label>
      {error === undefined ? null : (
        <p id={idError} className={estilos.error}>
          {error}
        </p>
      )}
      {ayuda === undefined ? null : (
        <p id={idAyuda} className={estilos.ayuda}>
          {ayuda}
        </p>
      )}
      <input
        id={id}
        name={nombre}
        type={tipo}
        autoComplete={autocompletar}
        defaultValue={valorInicial}
        className={estilos.entrada}
        required
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={descripciones.length === 0 ? undefined : descripciones.join(' ')}
      />
    </div>
  );
}
