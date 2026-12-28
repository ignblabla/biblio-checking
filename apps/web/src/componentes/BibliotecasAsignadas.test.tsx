import type { ListaBibliotecas } from 'compartido/administracion';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { VistaBibliotecas } from './BibliotecasAsignadas.tsx';
import { Tejuelo } from './Tejuelo.tsx';

function pintar(bibliotecas: ListaBibliotecas | null | undefined, esReintento = false): string {
  return renderToStaticMarkup(
    <MemoryRouter>
      <VistaBibliotecas
        bibliotecas={bibliotecas}
        esReintento={esReintento}
        reintentar={() => undefined}
      />
    </MemoryRouter>,
  );
}

const leerEstado = (html: string) => /<p role="status">([^<]*)<\/p>/.exec(html)?.[1];
/** Con o sin atributos. El test de CA-F01-06.1 comprueba que la encuentra cuando está. */
const tieneLista = (html: string) => /<ul[\s>]/.test(html);
/** Contenido de cada elemento de la lista. */
const listarElementos = (html: string) =>
  [...html.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(([, dentro = '']) => dentro);
const quitarEtiquetas = (html: string) => html.replace(/<[^>]*>/g, '');
const tieneBoton = (html: string) => html.includes('>Reintentar</button>');

const BIBLIOTECAS: ListaBibliotecas = [
  { id: '7a4f1c52-3d1e-4b8a-9c60-1f2e3d4c5b6a', nombre: 'Central' },
  { id: '0b9e8d7c-6a5f-4e3d-8c2b-1a0f9e8d7c6b', nombre: 'Norte' },
];

describe('VistaBibliotecas', () => {
  it('CA-F01-06.1: muestra el nombre de cada biblioteca, en orden', () => {
    const html = pintar(BIBLIOTECAS);
    expect(listarElementos(html).map(quitarEtiquetas)).toEqual(['Central', 'Norte']);
    expect(tieneLista(html)).toBe(true);
    expect(leerEstado(html)).toBe('');
    expect(tieneBoton(html)).toBe(false);
  });

  it('CA-F10-01.2 (marcado), RF-F02-01: cada nombre va en su propio tejuelo, dentro del enlace a su biblioteca', () => {
    const enlaces = listarElementos(pintar(BIBLIOTECAS)).map((elemento) =>
      /^<a [^>]*href="([^"]*)"[^>]*>(.*)<\/a>$/.exec(elemento)?.slice(1),
    );
    expect(enlaces).toEqual(
      BIBLIOTECAS.map(({ id, nombre }) => [
        `/administracion/bibliotecas/${id}`,
        renderToStaticMarkup(<Tejuelo>{nombre}</Tejuelo>),
      ]),
    );
  });

  it('CA-F01-06.3: sin asignaciones muestra "No tienes bibliotecas asignadas"', () => {
    const html = pintar([]);
    expect(leerEstado(html)).toBe('No tienes bibliotecas asignadas');
    expect(tieneLista(html)).toBe(false);
    expect(tieneBoton(html)).toBe(false);
  });

  it.each<[string, null | undefined, boolean, string, boolean]>([
    ['la primera carga', undefined, false, 'Cargando las bibliotecas…', false],
    ['un fallo', null, false, 'No se puede conectar con el servidor', true],
    ['un reintento en curso', undefined, true, 'Cargando las bibliotecas…', true],
  ])(
    'CA-F01-06.4: %s muestra su mensaje y, si ya ha fallado, "Reintentar"',
    (_caso, bibliotecas, esReintento, texto, boton) => {
      const html = pintar(bibliotecas, esReintento);
      expect(leerEstado(html)).toBe(texto);
      expect(tieneBoton(html)).toBe(boton);
      expect(tieneLista(html)).toBe(false);
    },
  );
});
