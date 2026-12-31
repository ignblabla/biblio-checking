import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { FormularioHorario } from './FormularioHorario.tsx';

const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

const html = renderToStaticMarkup(
  <MemoryRouter>
    <FormularioHorario
      horario={[
        { dia: 1, apertura: '09:30', cierre: '24:00' },
        { dia: 6, apertura: '00:00', cierre: '14:00' },
      ]}
      enviar={async () => ({ esCorrecto: true })}
      rutaSalida="/administracion/bibliotecas/1"
    />
  </MemoryRouter>,
);

const leerAtributo = (etiqueta: string, atributo: string) =>
  new RegExp(` ${atributo}="([^"]*)"`, 'i').exec(etiqueta)?.[1];

/** Casillas y listas, en orden, con lo que se ve en su etiqueta. */
const controles = (html.match(/<(?:input|select) [^>]*>/g) ?? []).map((etiqueta) => {
  const id = leerAtributo(etiqueta, 'id');
  return {
    etiqueta,
    nombre: leerAtributo(etiqueta, 'aria-label') ?? '',
    visible: new RegExp(`<label for="${id}"[^>]*>(.*?)</label>`).exec(html)?.[1] ?? '',
  };
});

/** El HTML de cada día. */
const grupos = html.split('role="group"').slice(1);

describe('FormularioHorario', () => {
  it('D-F02-24: el nombre accesible de cada control empieza por su texto visible e incluye el día', () => {
    expect(controles.map(({ nombre }) => nombre)).toEqual(
      DIAS.flatMap((dia) => [`Abre, ${dia}`, `Hora de apertura, ${dia}`, `Hora de cierre, ${dia}`]),
    );
    expect(controles.map(({ visible }) => visible)).toEqual(
      DIAS.flatMap(() => ['Abre', 'Hora de apertura', 'Hora de cierre']),
    );
    for (const { nombre, visible } of controles) expect(nombre.startsWith(visible)).toBe(true);
  });

  it('D-F02-24: cada día es un grupo con su nombre', () => {
    const nombres = grupos.map((grupo) => {
      const id = leerAtributo(grupo, 'aria-labelledby');
      return new RegExp(`id="${id}"[^>]*>(.*?)<`).exec(grupo)?.[1]?.toLowerCase();
    });
    expect(nombres).toEqual(DIAS);
  });

  it('D-F02-16: la casilla y las dos listas de cada día llevan autocomplete="off"', () => {
    expect(controles).toHaveLength(21);
    for (const { etiqueta } of controles) {
      expect(leerAtributo(etiqueta, 'autocomplete'), etiqueta).toBe('off');
    }
  });

  it('CA-F02-06.1, D-F02-24: muestra el horario guardado; los demás días, cerrados, con las horas propuestas ocultas', () => {
    const leidos = grupos.map((grupo) => ({
      esAbierto: / checked=""/.test(grupo),
      horas: [...grupo.matchAll(/<option [^>]*selected=""[^>]*>(.*?)<\/option>/g)].map(
        ([, hora]) => hora,
      ),
      estaOculto: / hidden=""/.test(grupo),
      esCerrado: grupo.includes('>Cerrado<'),
    }));
    const abierto = { esAbierto: true, estaOculto: false, esCerrado: false };
    const cerrado = {
      esAbierto: false,
      horas: ['08:00', '21:00'],
      estaOculto: true,
      esCerrado: true,
    };
    expect(leidos).toEqual([
      { ...abierto, horas: ['09:30', '24:00'] },
      ...Array<typeof cerrado>(4).fill(cerrado),
      { ...abierto, horas: ['00:00', '14:00'] },
      cerrado,
    ]);
  });

  it('RNF-F02-04: el resumen de errores va antes de los días; después, el botón, la región de estado y "Cancelar"', () => {
    const posiciones = [
      'role="alert"',
      'role="group"',
      '>Guardar horario</button>',
      'role="status"',
      '>Cancelar</a>',
    ].map((texto) => html.indexOf(texto));
    expect(posiciones).not.toContain(-1);
    expect(posiciones).toEqual(posiciones.toSorted((una, otra) => una - otra));
    expect(html).toMatch(/<a [^>]*href="\/administracion\/bibliotecas\/1"[^>]*>Cancelar<\/a>/);
  });
});
