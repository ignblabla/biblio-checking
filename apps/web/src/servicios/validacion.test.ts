import { DatosInicioSesion, DatosRegistro } from 'compartido/cuentas';
import { describe, expect, it } from 'vitest';
import { validarFormulario } from './validacion.ts';

const VALIDOS = { email: 'ana@ejemplo.es', nombre: 'Ana', clave: 'una contraseña larga' };

function validarRegistro(cambios: Partial<typeof VALIDOS>) {
  return validarFormulario(DatosRegistro, { ...VALIDOS, ...cambios });
}

describe('validarFormulario', () => {
  it('CA-F01-01.2: con 14 caracteres de contraseña indica el mínimo y con 15 la acepta', () => {
    expect(validarRegistro({ clave: 'a'.repeat(14) })).toEqual({
      esValido: false,
      campos: [{ campo: 'clave', mensaje: 'Debe tener al menos 15 caracteres' }],
    });
    expect(validarRegistro({ clave: 'a'.repeat(15) })).toMatchObject({ esValido: true });
  });

  it('CA-F01-01.3: con 129 caracteres de contraseña indica el máximo y con 128 la acepta', () => {
    expect(validarRegistro({ clave: 'a'.repeat(129) })).toEqual({
      esValido: false,
      campos: [{ campo: 'clave', mensaje: 'Debe tener como máximo 128 caracteres' }],
    });
    expect(validarRegistro({ clave: 'a'.repeat(128) })).toMatchObject({ esValido: true });
  });

  it('CA-F01-01.5: indica cada campo incorrecto una sola vez y en el orden del formulario', () => {
    expect(validarRegistro({ email: 'ana@', nombre: '  ', clave: '' })).toEqual({
      esValido: false,
      campos: [
        { campo: 'email', mensaje: 'Escribe un email válido' },
        { campo: 'nombre', mensaje: 'Escribe tu nombre' },
        { campo: 'clave', mensaje: 'Debe tener al menos 15 caracteres' },
      ],
    });
  });

  it('CA-F01-01.5: si un campo tiene varios errores, solo muestra el primero', () => {
    const esquema = {
      safeParse: () => ({
        success: false as const,
        error: {
          issues: [
            { path: ['clave'], message: 'primero' },
            { path: ['clave'], message: 'segundo' },
          ],
        },
      }),
    };

    expect(validarFormulario(esquema, {})).toEqual({
      esValido: false,
      campos: [{ campo: 'clave', mensaje: 'primero' }],
    });
  });

  it('CA-F01-01.7: con 101 caracteres de nombre indica el máximo y con 100 lo acepta', () => {
    expect(validarRegistro({ nombre: 'a'.repeat(101) })).toEqual({
      esValido: false,
      campos: [{ campo: 'nombre', mensaje: 'Debe tener como máximo 100 caracteres' }],
    });
    expect(validarRegistro({ nombre: 'a'.repeat(100) })).toMatchObject({ esValido: true });
  });

  it('CA-F01-02.7: en el inicio de sesión indica el email mal escrito y la contraseña vacía', () => {
    expect(validarFormulario(DatosInicioSesion, { email: 'ana@', clave: '' })).toEqual({
      esValido: false,
      campos: [
        { campo: 'email', mensaje: 'Escribe un email válido' },
        { campo: 'clave', mensaje: 'Escribe tu contraseña' },
      ],
    });
  });

  it('RF-F01-01: devuelve los datos recortados por el esquema', () => {
    expect(validarRegistro({ email: ' ana@ejemplo.es ', nombre: ' Ana ' })).toEqual({
      esValido: true,
      datos: VALIDOS,
    });
  });
});
