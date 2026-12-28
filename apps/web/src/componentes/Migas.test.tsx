import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import { Migas } from './Migas.tsx';

it('D-F02-12, D-F02-21: los niveles anteriores son enlaces y la página actual, texto', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <Migas
        anteriores={[
          { nombre: 'Administración', ruta: '/administracion' },
          { nombre: 'Central', ruta: '/administracion/bibliotecas/1' },
        ]}
        actual="Sala Azul"
      />
    </MemoryRouter>,
  );
  expect(html).toContain('<nav aria-label="Ruta de navegación"');
  const elementos = [...html.matchAll(/<li>(.*?)<\/li>/g)].map(([, dentro]) => dentro);
  expect(elementos).toEqual([
    expect.stringMatching(/^<a [^>]*href="\/administracion"[^>]*>Administración<\/a>$/),
    expect.stringMatching(/^<a [^>]*href="\/administracion\/bibliotecas\/1"[^>]*>Central<\/a>$/),
    expect.stringMatching(/^<span aria-current="page"[^>]*>Sala Azul<\/span>$/),
  ]);
  expect(html.match(/aria-current/g)).toHaveLength(1);
});
