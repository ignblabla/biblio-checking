import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import { PaginaNoEncontrada } from './PaginaNoEncontrada.tsx';

it('CA-F01-05.6, CA-RNF-F01-06.2: muestra el encabezado, enfocable pero fuera del tabulador, y el enlace a la página de inicio', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <PaginaNoEncontrada />
    </MemoryRouter>,
  );
  expect(html).toContain('<h1 tabindex="-1">Página no encontrada</h1>');
  expect(html).toMatch(/<a [^>]*href="\/"[^>]*>Ir a la página de inicio<\/a>/);
});
