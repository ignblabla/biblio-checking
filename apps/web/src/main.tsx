// Los estilos comunes van antes que `rutas.tsx`: así los de cada componente quedan después y prevalecen (D-F10-01).
import '@fontsource-variable/atkinson-hyperlegible-next';
import './estilos/variables.css';
import './estilos/base.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { router } from './rutas.tsx';
import { anotarPaginaRecuperada } from './servicios/navegacion.ts';
import { recuperarSesion } from './servicios/sesion.ts';

const raiz = document.getElementById('raiz');
if (raiz === null) {
  throw new Error('No existe el elemento #raiz en index.html');
}

// Página que el navegador tenía congelada y recupera con Atrás o Adelante: la sesión que recuerda puede haberse cerrado.
window.addEventListener('pageshow', (evento) => {
  if (evento.persisted) {
    anotarPaginaRecuperada();
    void recuperarSesion();
  }
});

createRoot(raiz).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
