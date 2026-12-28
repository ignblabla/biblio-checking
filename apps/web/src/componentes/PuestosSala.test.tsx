import type { DetalleSala } from 'compartido/administracion';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PuestosSala } from './PuestosSala.tsx';

const SIN_PUESTOS = 'Esta sala no tiene puestos';

function crearPuesto(fila: string, numero: number, habilitado = true) {
  return { id: `${fila}${numero}`, fila, numero, habilitado };
}

const pintar = (puestos: DetalleSala['puestos']) =>
  renderToStaticMarkup(<PuestosSala puestos={puestos} />);

const quitarEtiquetas = (html: string) => html.replace(/<[^>]*>/g, '');

/** Cada fila, con su título y el texto de sus puestos. */
const listarFilas = (html: string) =>
  [...html.matchAll(/<h3>(.*?)<\/h3><ul[^>]*>(.*?)<\/ul>/g)].map(([, titulo, lista = '']) => ({
    titulo,
    puestos: [...lista.matchAll(/<li>(.*?)<\/li>/g)].map(([, puesto = '']) =>
      quitarEtiquetas(puesto),
    ),
  }));

describe('PuestosSala', () => {
  it('CA-F02-04.1: agrupa los puestos por fila, con sus huecos, y dice cuáles están deshabilitados', () => {
    const html = pintar([
      crearPuesto('A', 1),
      crearPuesto('A', 2, false),
      crearPuesto('A', 10),
      crearPuesto('C', 30),
    ]);
    expect(listarFilas(html)).toEqual([
      { titulo: 'Fila A', puestos: ['A-01', 'A-02 Deshabilitado', 'A-10'] },
      { titulo: 'Fila C', puestos: ['C-30'] },
    ]);
    expect(html).not.toContain(SIN_PUESTOS);
  });

  it('Spec §6: una sala sin puestos lo dice, y no muestra ninguna fila', () => {
    const html = pintar([]);
    expect(html).toContain(`<h2>Puestos</h2><p>${SIN_PUESTOS}</p>`);
    expect(listarFilas(html)).toEqual([]);
  });
});
