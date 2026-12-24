import { CambioClave, CambioNombre } from 'compartido/cuentas';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EstadoSesion, Usuario } from '../servicios/sesion.ts';
import { validarFormulario } from '../servicios/validacion.ts';
import { PaginaPerfil } from './PaginaPerfil.tsx';

const { useSesion } = vi.hoisted(() => ({
  useSesion: vi.fn<() => { sesion: EstadoSesion; reintentar: () => void }>(),
}));

vi.mock('../servicios/sesion.ts', async (importarOriginal) => ({
  ...(await importarOriginal<typeof import('../servicios/sesion.ts')>()),
  useSesion,
}));

const AVISO_DEMO = '<p>Las cuentas de demo no se pueden modificar</p>';
const ANA: Usuario = {
  nombre: 'Ana López',
  email: 'ana@ejemplo.es',
  rol: 'estudiante',
  esDemo: false,
};

beforeEach(() => {
  useSesion.mockReset();
});

function pintar(usuario: Usuario): string {
  useSesion.mockReturnValue({
    sesion: { estado: 'con_sesion', usuario },
    reintentar: () => undefined,
  });
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/perfil']}>
      <PaginaPerfil />
    </MemoryRouter>,
  );
}

const listarDatos = (html: string) =>
  [...html.matchAll(/<dd>([^<]*)<\/dd>/g)].map(([, texto]) => texto);

describe('PaginaPerfil', () => {
  it('CA-F01-04.1: muestra el email, el nombre y el rol', () => {
    expect(listarDatos(pintar(ANA))).toEqual(['ana@ejemplo.es', 'Ana López', 'Estudiante']);
    expect(listarDatos(pintar({ ...ANA, rol: 'administrador' }))).toContain('Administrador');
  });

  it('CA-F01-04.2: el formulario del nombre empieza con el actual', () => {
    expect(pintar(ANA)).toMatch(/<input [^>]*name="nombre"[^>]*value="Ana López"/);
  });

  it('CA-F01-04.6: tiene dos formularios, cada uno con su región de estado y sus errores', () => {
    const formularios = pintar(ANA).match(/<form.*?<\/form>/g) ?? [];
    expect(formularios).toHaveLength(2);
    for (const formulario of formularios) {
      expect(formulario.match(/role="status"/g)).toHaveLength(1);
      expect(formulario.match(/role="alert"/g)).toHaveLength(1);
    }
  });

  it('CA-F01-07.4: una cuenta de demo ve el aviso antes de los formularios, que siguen en la página', () => {
    const html = pintar({ ...ANA, esDemo: true });
    expect(html).toContain(AVISO_DEMO);
    expect(html.indexOf(AVISO_DEMO)).toBeLessThan(html.indexOf('<form'));
    expect(html.match(/<form/g)).toHaveLength(2);
  });

  it('CA-F01-07.4: las demás cuentas no ven el aviso', () => {
    expect(pintar(ANA)).not.toContain(AVISO_DEMO);
  });

  it('CA-F01-04.2: un nombre vacío se rechaza, como en el registro', () => {
    expect(validarFormulario(CambioNombre, { nombre: '   ' })).toEqual({
      esValido: false,
      campos: [{ campo: 'nombre', mensaje: 'Escribe tu nombre' }],
    });
  });

  it('CA-F01-04.5: una contraseña nueva de 14 caracteres se rechaza con el motivo del registro; de 15, se acepta', () => {
    const claveActual = 'la contraseña de antes';
    expect(validarFormulario(CambioClave, { claveActual, claveNueva: 'c'.repeat(14) })).toEqual({
      esValido: false,
      campos: [{ campo: 'claveNueva', mensaje: 'Debe tener al menos 15 caracteres' }],
    });
    expect(
      validarFormulario(CambioClave, { claveActual, claveNueva: 'c'.repeat(15) }),
    ).toMatchObject({ esValido: true });
  });
});
