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

function pintar(sesion: EstadoSesion, ruta = '/'): string {
  useSesion.mockReturnValue({ sesion, reintentar: () => undefined });
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[ruta]}>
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

  it.each<[string, EstadoSesion]>([
    ['sin sesión', { estado: 'sin_sesion' }],
    ['con sesión', conSesion('administrador')],
    ['mientras se comprueba la sesión', { estado: 'comprobando' }],
    ['sin conexión', { estado: 'error', esReintentando: false }],
  ])(
    'CA-F10-01.1: %s muestra el logotipo, que no es un enlace ni un encabezado',
    (_caso, sesion) => {
      // Entre la navegación y la lista solo está el tejuelo: nada lo envuelve.
      expect(pintar(sesion)).toMatch(/<nav [^>]*><span [^>]*>SitioLibre<\/span><ul/);
    },
  );

  /** Texto de los enlaces marcados como la página actual. */
  function listarActuales(html: string): (string | undefined)[] {
    return [...html.matchAll(/<a [^>]*aria-current="page"[^>]*>([^<]*)<\/a>/g)].map(
      ([, texto]) => texto,
    );
  }

  it.each<[string, EstadoSesion, string]>([
    ['/', { estado: 'sin_sesion' }, 'Inicio'],
    ['/registro', { estado: 'sin_sesion' }, 'Registrarse'],
    ['/iniciar-sesion', { estado: 'sin_sesion' }, 'Iniciar sesión'],
    ['/perfil', conSesion('administrador'), 'Perfil'],
    // La barra final abre la misma página.
    ['/perfil/', conSesion('administrador'), 'Perfil'],
    ['/administracion', conSesion('administrador'), 'Administración'],
  ])('CA-F10-02.1: en %s solo su enlace es la página actual', (ruta, sesion, enlace) => {
    expect(listarActuales(pintar(sesion, ruta))).toEqual([enlace]);
  });

  it.each<[string, EstadoSesion]>([
    ['/no-existe', conSesion('administrador')],
    ['/perfil/no-existe', conSesion('administrador')],
    ['/administracion', conSesion('estudiante')],
  ])('CA-F10-02.2: en %s, sin enlace propio, no se marca ninguno', (ruta, sesion) => {
    const html = pintar(sesion, ruta);
    // Control: los enlaces están; lo que falta es la marca.
    expect(listarEnlaces(html)).toContain('Perfil');
    expect(html).not.toContain('aria-current');
  });
});
