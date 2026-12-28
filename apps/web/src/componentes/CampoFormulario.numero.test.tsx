import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CampoFormulario, type DefinicionCampo } from './CampoFormulario.tsx';

const PRIMERO: DefinicionCampo = {
  nombre: 'primero',
  etiqueta: 'Primer número',
  tipo: 'numero',
  autocompletar: 'off',
};

/** Atributos del campo, con el nombre en minúsculas. */
function leerCampo(definicion: DefinicionCampo, valorInicial?: string): Record<string, string> {
  const html = renderToStaticMarkup(
    <CampoFormulario {...definicion} valorInicial={valorInicial} />,
  );
  const [campo = ''] = /<input [^>]*>/.exec(html) ?? [];
  return Object.fromEntries(
    [...campo.matchAll(/ ([a-z-]+)="([^"]*)"/gi)].map(([, nombre = '', valor = '']) => [
      nombre.toLowerCase(),
      valor,
    ]),
  );
}

describe('CampoFormulario de número', () => {
  it('D-F02-16: es de texto, con teclado numérico y sin autocompletado, y conserva su valor como texto', () => {
    expect(leerCampo(PRIMERO, '05')).toMatchObject({
      name: 'primero',
      type: 'text',
      inputmode: 'numeric',
      autocomplete: 'off',
      value: '05',
    });
  });

  it.each(['text', 'email', 'password'] as const)(
    'D-F02-16: un campo de tipo %s conserva su tipo y no pide el teclado numérico',
    (tipo) => {
      const campo = leerCampo({ ...PRIMERO, tipo });
      expect(campo).toMatchObject({ type: tipo });
      // El test anterior demuestra que la misma búsqueda lo encuentra donde sí está.
      expect(campo).not.toHaveProperty('inputmode');
    },
  );
});
