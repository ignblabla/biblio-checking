import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { PaginaInicio } from './paginas/PaginaInicio.tsx';

const raiz = document.getElementById('raiz');
if (raiz === null) {
  throw new Error('No existe el elemento #raiz en index.html');
}

createRoot(raiz).render(
  <StrictMode>
    <PaginaInicio />
  </StrictMode>,
);
