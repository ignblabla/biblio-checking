import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DefinicionCampo } from './CampoFormulario.tsx';
import { Formulario } from './Formulario.tsx';

const CAMPOS: readonly DefinicionCampo[] = [
  { nombre: 'nombre', etiqueta: 'Nombre', tipo: 'text', autocompletar: 'name' },
  { nombre: 'clave', etiqueta: 'Contraseña', tipo: 'password', autocompletar: 'new-password' },
];

const MENSAJE = 'Cambios guardados';

function pintar(cuenta?: string): string {
  return renderToStaticMarkup(
    <Formulario
      campos={CAMPOS}
      valoresIniciales={{ nombre: 'Ana' }}
      {...(cuenta === undefined ? {} : { cuenta })}
      textoBoton="Guardar"
      validar={() => ({ esValido: true, datos: null })}
      enviar={async () => ({ esCorrecto: true })}
      mensajeExito={MENSAJE}
    />,
  );
}

const listarCampos = (html: string) => html.match(/<input [^>]*>/g) ?? [];

describe('Formulario', () => {
  it('CA-F01-04.6: la región de estado existe desde el principio, una sola y vacía', () => {
    const html = pintar();
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toMatch(/<p role="status"[^>]*><\/p>/);
    expect(html).not.toContain(MENSAJE);
  });

  it('CA-F01-04.2: solo el campo con valor inicial aparece relleno', () => {
    const [nombre, clave] = listarCampos(pintar());
    expect(nombre).toContain('value="Ana"');
    expect(clave).toContain('type="password"');
    expect(clave).not.toContain('value=');
  });

  it('RNF-F01-06: el email para el gestor de contraseñas está oculto, es de solo lectura y no se envía', () => {
    expect(listarCampos(pintar())).toHaveLength(2);

    const [cuenta, ...resto] = listarCampos(pintar('ana@ejemplo.es'));
    expect(cuenta).toMatch(/ autocomplete="username"/i);
    expect(cuenta).toContain('value="ana@ejemplo.es"');
    expect(cuenta).toMatch(/ hidden=""/);
    expect(cuenta).toMatch(/ readonly=""/i);
    // Sin `name`, un campo no entra en FormData. Los demás sí lo tienen.
    expect(cuenta).not.toContain(' name=');
    expect(resto).toHaveLength(2);
    for (const campo of resto) expect(campo).toContain(' name=');
  });

  it('CA-F10-03.1 (resumen): la región de errores está antes del primer campo, también del oculto', () => {
    for (const html of [pintar(), pintar('ana@ejemplo.es')]) {
      const resumen = html.indexOf('role="alert"');
      expect(resumen).toBeGreaterThan(-1);
      expect(html.indexOf('<input ')).toBeGreaterThan(resumen);
    }
  });
});
