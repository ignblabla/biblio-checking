import type { DetalleSala } from 'compartido/administracion';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PuestosSala } from './PuestosSala.tsx';

const SIN_PUESTOS = 'Esta sala no tiene puestos';

function crearPuesto(fila: string, numero: number, habilitado = true) {
  return { id: `${fila}${numero}`, fila, numero, habilitado };
}

/** Al pintar no se envía nada. */
const noEnviar = () => Promise.reject(new Error('no se esperaba ningún envío'));

const pintar = (puestos: DetalleSala['puestos'], aviso = '') =>
  renderToStaticMarkup(
    <PuestosSala
      puestos={puestos}
      aviso={aviso}
      alAvisar={() => {}}
      enviarHabilitado={noEnviar}
      enviarEliminacion={noEnviar}
      comprobar={noEnviar}
    />,
  );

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

  it('D-F02-13, D-F02-23: cada puesto es un botón que abre un cuadro, y "Deshabilitado" es parte de su texto', () => {
    const html = pintar([crearPuesto('A', 1), crearPuesto('A', 2, false)]);
    const botones = [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)];
    expect(botones.map(([, , contenido = '']) => quitarEtiquetas(contenido))).toEqual([
      'A-01',
      'A-02 Deshabilitado',
    ]);
    for (const [, atributos] of botones) {
      expect(atributos).toContain('type="button"');
      expect(atributos).toContain('aria-haspopup="dialog"');
      // Con él, el nombre accesible dejaría de ser el texto que se ve.
      expect(atributos).not.toContain('aria-label');
    }
  });

  it('Spec §6: una sala sin puestos lo dice, y no muestra ninguna fila', () => {
    const html = pintar([]);
    expect(html).toMatch(
      new RegExp(`Puestos</h2><p role="status"[^>]*></p></div><p>${SIN_PUESTOS}</p>`),
    );
    expect(listarFilas(html)).toEqual([]);
  });

  it('D-F02-23: la región del aviso está siempre, debajo del título', () => {
    for (const aviso of ['', 'Puesto A-05 eliminado']) {
      expect(pintar([crearPuesto('A', 1)], aviso)).toMatch(
        new RegExp(`Puestos</h2><p role="status"[^>]*>${aviso}</p>`),
      );
    }
  });
});
