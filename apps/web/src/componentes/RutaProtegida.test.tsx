import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EstadoSesion } from '../servicios/sesion.ts';
import { RutaProtegida } from './RutaProtegida.tsx';

const { useSesion } = vi.hoisted(() => ({
  useSesion: vi.fn<() => { sesion: EstadoSesion; reintentar: () => void }>(),
}));

vi.mock('../servicios/sesion.ts', async (importarOriginal) => ({
  ...(await importarOriginal<typeof import('../servicios/sesion.ts')>()),
  useSesion,
}));

beforeEach(() => {
  useSesion.mockReset();
});

const CONTENIDO = 'Contenido privado';

function pintar(sesion: EstadoSesion): string {
  useSesion.mockReturnValue({ sesion, reintentar: () => undefined });
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/administracion']}>
      <RutaProtegida titulo="Administración" rol="administrador">
        <p>{CONTENIDO}</p>
      </RutaProtegida>
    </MemoryRouter>,
  );
}

function conSesion(rol: 'estudiante' | 'administrador'): EstadoSesion {
  return {
    estado: 'con_sesion',
    usuario: { nombre: 'Ana', email: 'ana@ejemplo.es', rol, esDemo: false },
  };
}

describe('RutaProtegida', () => {
  it('CA-F01-05.2: un administrador ve el contenido y un estudiante, "No tienes permiso"', () => {
    const permitido = pintar(conSesion('administrador'));
    expect(permitido).toContain('<h1 tabindex="-1">Administración</h1>');
    expect(permitido).toContain(CONTENIDO);

    const rechazado = pintar(conSesion('estudiante'));
    expect(rechazado).toContain('<h1 tabindex="-1">No tienes permiso</h1>');
    expect(rechazado).not.toContain(CONTENIDO);
  });

  it('CA-F01-05.1: sin sesión no muestra nada de la página', () => {
    expect(pintar({ estado: 'sin_sesion' })).toBe('');
  });

  it.each<[EstadoSesion, string, boolean]>([
    [{ estado: 'comprobando' }, 'Comprobando la sesión…', false],
    [{ estado: 'error', esReintentando: false }, 'No se puede conectar con el servidor', true],
    [{ estado: 'error', esReintentando: true }, 'Comprobando la sesión…', true],
  ])(
    'CA-F01-05.5, CA-RNF-F01-06.2: con %j muestra el encabezado y "%s", sin el contenido',
    (sesion, texto, tieneBoton) => {
      const html = pintar(sesion);
      expect(html).toContain('<h1 tabindex="-1">Administración</h1>');
      expect(html).toContain(`<p role="status">${texto}</p>`);
      expect(html.includes('>Reintentar</button>')).toBe(tieneBoton);
      expect(html).not.toContain(CONTENIDO);
    },
  );
});
