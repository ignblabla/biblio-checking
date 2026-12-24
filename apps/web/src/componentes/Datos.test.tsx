import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Datos } from './Datos.tsx';

it('CA-F10-04.1 (marcado): cada nombre y su valor van juntos en una fila, en orden y sin nada añadido', () => {
  const html = renderToStaticMarkup(
    <Datos
      datos={[
        { nombre: 'Email', valor: 'ana@ejemplo.es' },
        { nombre: 'Nombre', valor: 'Ana López' },
      ]}
    />,
  );
  // Desde el principio hasta el final: fuera de las filas tampoco hay nada.
  const [, filas = ''] = /^<dl[^>]*>(.*)<\/dl>$/.exec(html) ?? [];
  expect(filas.replace(/<div[^>]*>/g, '<div>')).toBe(
    '<div><dt>Email</dt><dd>ana@ejemplo.es</dd></div>' +
      '<div><dt>Nombre</dt><dd>Ana López</dd></div>',
  );
});
