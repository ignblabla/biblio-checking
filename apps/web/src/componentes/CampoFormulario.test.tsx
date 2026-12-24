import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CampoFormulario, type DefinicionCampo } from './CampoFormulario.tsx';

const CAMPO: DefinicionCampo = {
  nombre: 'clave',
  etiqueta: 'Contraseña',
  tipo: 'password',
  autocompletar: 'new-password',
};

/** Valor de un atributo de la primera etiqueta `<elemento>`, o `undefined` si no lo tiene. */
function leerAtributo(html: string, elemento: string, atributo: string): string | undefined {
  const [etiqueta = ''] = new RegExp(`<${elemento} [^>]*>`).exec(html) ?? [];
  return new RegExp(` ${atributo}="([^"]*)"`, 'i').exec(etiqueta)?.[1];
}

/** Textos de los elementos a los que apunta `aria-describedby`, en orden. */
function leerDescripciones(html: string): (string | undefined)[] {
  const ids = leerAtributo(html, 'input', 'aria-describedby')?.split(' ') ?? [];
  return ids.map((id) => new RegExp(`<p id="${id}"[^>]*>([^<]*)</p>`).exec(html)?.[1]);
}

describe('CampoFormulario', () => {
  it('RNF-F01-06: la etiqueta está asociada al campo, que indica su tipo y su autocompletado', () => {
    const html = renderToStaticMarkup(<CampoFormulario {...CAMPO} />);
    const id = leerAtributo(html, 'input', 'id');
    expect(id).toBeTruthy();
    expect(leerAtributo(html, 'label', 'for')).toBe(id);
    expect(html).toContain('>Contraseña</label>');
    expect(leerAtributo(html, 'input', 'name')).toBe('clave');
    expect(leerAtributo(html, 'input', 'type')).toBe('password');
    expect(leerAtributo(html, 'input', 'autocomplete')).toBe('new-password');
  });

  it('RNF-F01-06: sin error ni ayuda no está marcado como erróneo ni tiene descripción', () => {
    const html = renderToStaticMarkup(<CampoFormulario {...CAMPO} />);
    expect(leerAtributo(html, 'input', 'aria-invalid')).toBeUndefined();
    expect(leerAtributo(html, 'input', 'aria-describedby')).toBeUndefined();
  });

  it('RNF-F01-06: con error está marcado como erróneo y descrito por el error y la ayuda', () => {
    const html = renderToStaticMarkup(
      <CampoFormulario {...CAMPO} ayuda="Puedes usar espacios" error="Es demasiado corta" />,
    );
    expect(leerAtributo(html, 'input', 'aria-invalid')).toBe('true');
    expect(leerDescripciones(html)).toEqual(['Es demasiado corta', 'Puedes usar espacios']);
  });

  it('CA-F10-03.1 (marcado): el orden es etiqueta, error, ayuda y campo', () => {
    const html = renderToStaticMarkup(
      <CampoFormulario {...CAMPO} ayuda="Puedes usar espacios" error="Es demasiado corta" />,
    );
    const posiciones = ['</label>', 'Es demasiado corta', 'Puedes usar espacios', '<input '].map(
      (texto) => html.indexOf(texto),
    );
    expect(posiciones).not.toContain(-1);
    expect(posiciones).toEqual(posiciones.toSorted((a, b) => a - b));
  });
});
