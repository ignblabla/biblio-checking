import type { DetalleBiblioteca } from 'compartido/administracion';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { VistaBiblioteca } from './PaginaBiblioteca.tsx';

const ID = '7a4f1c52-3d1e-4b8a-9c60-1f2e3d4c5b6a';
const ID_AZUL = '0b9e8d7c-6a5f-4e3d-8c2b-1a0f9e8d7c6b';
const ID_VERDE = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';

const CENTRAL: DetalleBiblioteca = {
  id: ID,
  nombre: 'Central',
  direccion: 'Calle Mayor, 1',
  zonaHoraria: 'Atlantic/Canary',
  esDemo: false,
  horario: [{ dia: 1, apertura: '08:00', cierre: '21:00' }],
  salas: [
    { id: ID_AZUL, nombre: 'Sala Azul', puestos: 12, habilitados: 10 },
    { id: ID_VERDE, nombre: 'Sala Verde', puestos: 0, habilitados: 0 },
  ],
};
const SIN_SALAS = 'Esta biblioteca no tiene salas';
const AVISO =
  'Esta es una demo: el catálogo se restablece solo, como mucho una hora después de un cambio.';

const pintar = (cambios: Partial<DetalleBiblioteca> = {}) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <VistaBiblioteca
        biblioteca={{ ...CENTRAL, ...cambios }}
        enviarSala={() => Promise.resolve({ esCorrecto: true })}
      />
    </MemoryRouter>,
  );

const extraer = (html: string, expresion: RegExp) =>
  [...html.matchAll(expresion)].map((resultado) => resultado.slice(1));
const listarDatos = (html: string) => extraer(html, /<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/g);

describe('VistaBiblioteca', () => {
  it('CA-F02-01.1, CA-F02-06.5: muestra la dirección, la zona horaria y los siete días, en ese orden', () => {
    expect(listarDatos(pintar())).toEqual([
      ['Dirección', 'Calle Mayor, 1'],
      ['Zona horaria', 'Atlantic/Canary'],
      ['Lunes', 'De 08:00 a 21:00'],
      ['Martes', 'Cerrado'],
      ['Miércoles', 'Cerrado'],
      ['Jueves', 'Cerrado'],
      ['Viernes', 'Cerrado'],
      ['Sábado', 'Cerrado'],
      ['Domingo', 'Cerrado'],
    ]);
  });

  it('D-F02-24: el enlace "Cambiar el horario" va debajo de los siete días y antes de las salas', () => {
    const html = pintar();
    const enlace = /<a [^>]*href="([^"]*)"[^>]*>Cambiar el horario<\/a>/.exec(html);
    expect(enlace?.[1]).toBe(`/administracion/bibliotecas/${ID}/horario`);
    expect(enlace?.index).toBeGreaterThan(html.indexOf('<dt>Domingo</dt>'));
    expect(enlace?.index).toBeLessThan(html.indexOf('<h2>Salas</h2>'));
  });

  it('CA-F02-01.1, CA-F02-01.2: muestra las salas en el orden recibido, con su enlace y su recuento', () => {
    const html = pintar();
    const ruta = `/administracion/bibliotecas/${ID}/salas`;
    expect(
      extraer(html, /<li>.*?<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>.*?<p[^>]*>(.*?)<\/p><\/li>/g),
    ).toEqual([
      [`${ruta}/${ID_AZUL}`, 'Sala Azul', '12 puestos, 10 habilitados'],
      [`${ruta}/${ID_VERDE}`, 'Sala Verde', 'Sin puestos'],
    ]);
    expect(html).not.toContain(SIN_SALAS);
  });

  it('CA-F02-01.3: sin salas lo dice, no hay ninguna lista y se puede crear la primera', () => {
    const html = pintar({ salas: [] });
    expect(html).toContain(`<p>${SIN_SALAS}</p>`);
    expect(html).not.toContain('<ul');
    expect(html).toContain('>Crear sala</button>');
  });

  it('D-F02-22: el formulario para crear una sala va después de las salas', () => {
    expect(extraer(pintar(), /<h2>(.*?)<\/h2>/g)).toEqual([
      ['Horario'],
      ['Salas'],
      ['Crear una sala'],
    ]);
  });

  it('CA-F02-07.4, CA-F02-07.5: el aviso solo aparece en la demo, antes de los datos', () => {
    expect(pintar({ esDemo: true })).toMatch(new RegExp(`^<p>${AVISO}</p><dl`));
    expect(pintar()).not.toContain('demo');
  });
});
