import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { VistaCuentasDemo } from './CuentasDemo.tsx';

describe('VistaCuentasDemo', () => {
  it('CA-F01-07.1: muestra con su encabezado el email y la contraseña de cada cuenta, como texto', () => {
    const html = renderToStaticMarkup(
      <VistaCuentasDemo
        cuentas={[
          { rol: 'estudiante', email: 'estudiante@sitiolibre.example', clave: 'clave uno' },
          { rol: 'administrador', email: 'administrador@sitiolibre.example', clave: 'clave dos' },
        ]}
      />,
    );
    expect(html).toContain('<h2>Cuentas de demo</h2>');
    expect(html.match(/<(h3|dd)>[^<]*/g)).toEqual([
      '<h3>Estudiante',
      '<dd>estudiante@sitiolibre.example',
      '<dd>clave uno',
      '<h3>Administrador',
      '<dd>administrador@sitiolibre.example',
      '<dd>clave dos',
    ]);
  });

  it('CA-F01-07.3, CA-F01-07.4: sin cuentas no muestra nada, tampoco el encabezado', () => {
    expect(renderToStaticMarkup(<VistaCuentasDemo cuentas={[]} />)).toBe('');
  });
});
