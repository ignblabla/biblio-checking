import type { CSSProperties } from 'react';

// Al menos 24 px de alto (WCAG 2.2 AA, 2.5.8; D-F01-13): con los estilos del navegador, los enlaces miden 17 px y los
// botones y campos, unos 21. Solo el tamaño: el resto del aspecto es el del navegador.

/** Botones y campos de formulario. */
export const CONTROL: CSSProperties = { boxSizing: 'border-box', minHeight: 24 };

/** Enlaces sueltos, como los de la navegación. Los que van dentro de una frase no lo necesitan. */
export const ENLACE: CSSProperties = { display: 'inline-block', paddingBlock: 4 };
