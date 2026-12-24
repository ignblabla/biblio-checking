import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EstadoSesion } from '../servicios/sesion.ts';
import { NavegacionPrincipal } from './NavegacionPrincipal.tsx';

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

function pintar(sesion: EstadoSesion): string {
  useSesion.mockReturnValue({ sesion, reintentar: () => undefined });
  return renderToStaticMarkup(
    <MemoryRouter>
      <NavegacionPrincipal />
    </MemoryRouter>,
  );
}

/** Texto de los enlaces, en orden. */
function listarEnlaces(html: string): (string | undefined)[] {
  return [...html.matchAll(/<a [^>]*>([^<]*)<\/a>/g)].map(([, texto]) => texto);
}

function conSesion(rol: 'estudiante' | 'administrador'): EstadoSesion {
  return {
    estado: 'con_sesion',
    usuario: { nombre: 'Ana López', email: 'ana@ejemplo.es', rol, esDemo: false },
  };
}

describe('NavegacionPrincipal', () => {
  it('CA-F01-05.3: el enlace a la administración solo aparece para administradores', () => {
    expect(listarEnlaces(pintar(conSesion('administrador')))).toEqual([
      'Inicio',
      'Perfil',
      'Administración',
    ]);
    expect(listarEnlaces(pintar(conSesion('estudiante')))).toEqual(['Inicio', 'Perfil']);
  });

  it('CA-F01-01.1: con la sesión iniciada muestra el nombre del usuario y "Cerrar sesión"', () => {
    const html = pintar(conSesion('estudiante'));
    expect(html).toContain('<li>Ana López</li>');
    expect(html).toMatch(/<button type="button"[^>]*>Cerrar sesión<\/button>/);
  });

  it('CA-F01-03.1: sin sesión ofrece registrarse e iniciar sesión, y no cerrarla', () => {
    const html = pintar({ estado: 'sin_sesion' });
    expect(listarEnlaces(html)).toEqual(['Inicio', 'Registrarse', 'Iniciar sesión']);
    expect(html).not.toContain('Cerrar sesión');
  });

  it.each<[string, EstadoSesion]>([
    ['se comprueba la sesión', { estado: 'comprobando' }],
    ['no se puede conectar', { estado: 'error', esReintentando: false }],
  ])('CA-F01-05.5: mientras %s solo muestra "Inicio"', (_caso, sesion) => {
    const html = pintar(sesion);
    expect(listarEnlaces(html)).toEqual(['Inicio']);
    expect(html).not.toContain('Cerrar sesión');
  });
});
