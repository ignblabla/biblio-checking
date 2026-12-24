import { describe, expect, test } from 'vitest';
import type { z } from 'zod';
import {
  CambioClave,
  CambioNombre,
  CuentaDemo,
  DatosInicioSesion,
  DatosRegistro,
  Rol,
} from './cuentas.ts';

const EMOJI = '😀'; // un punto de código, dos unidades UTF-16

const validos = { email: 'ana@ejemplo.es', nombre: 'Ana', clave: 'una contraseña larga' };

/** Mensajes de error por campo, o `undefined` si el esquema acepta el valor. */
function erroresPorCampo(esquema: z.ZodType, valor: unknown): Record<string, string[]> | undefined {
  const resultado = esquema.safeParse(valor);
  if (resultado.success) {
    return undefined;
  }
  const errores: Record<string, string[]> = {};
  for (const problema of resultado.error.issues) {
    const campo = problema.path.join('.');
    (errores[campo] ??= []).push(problema.message);
  }
  return errores;
}

describe('DatosRegistro', () => {
  test('CA-F01-01.2 · esquema: rechaza una clave de 14 caracteres con su motivo y acepta 15', () => {
    expect(erroresPorCampo(DatosRegistro, { ...validos, clave: 'a'.repeat(14) })).toEqual({
      clave: ['Debe tener al menos 15 caracteres'],
    });
    expect(erroresPorCampo(DatosRegistro, { ...validos, clave: 'a'.repeat(15) })).toBeUndefined();
  });

  test('CA-F01-01.3 · esquema: acepta una clave de 128 caracteres y rechaza 129', () => {
    expect(erroresPorCampo(DatosRegistro, { ...validos, clave: 'a'.repeat(128) })).toBeUndefined();
    expect(erroresPorCampo(DatosRegistro, { ...validos, clave: 'a'.repeat(129) })).toEqual({
      clave: ['Debe tener como máximo 128 caracteres'],
    });
  });

  test('RF-F01-01 · esquema: clave con espacios, acentos y emojis; cada carácter cuenta como uno', () => {
    // 14 emojis son 28 unidades UTF-16: contarlos con `.length` los aceptaría.
    expect(erroresPorCampo(DatosRegistro, { ...validos, clave: EMOJI.repeat(14) })).toEqual({
      clave: ['Debe tener al menos 15 caracteres'],
    });
    expect(erroresPorCampo(DatosRegistro, { ...validos, clave: EMOJI.repeat(15) })).toBeUndefined();
    // 128 emojis son 256 unidades UTF-16: contarlos con `.length` los rechazaría.
    expect(
      erroresPorCampo(DatosRegistro, { ...validos, clave: EMOJI.repeat(128) }),
    ).toBeUndefined();
    expect(erroresPorCampo(DatosRegistro, { ...validos, clave: EMOJI.repeat(129) })).toEqual({
      clave: ['Debe tener como máximo 128 caracteres'],
    });
    // Espacios y acentos se admiten y no se recortan: 15 caracteres exactos.
    const conEspacios = ' ñandú él ópalo';
    expect(Array.from(conEspacios)).toHaveLength(15);
    expect(DatosRegistro.parse({ ...validos, clave: conEspacios }).clave).toBe(conEspacios);
    expect(erroresPorCampo(DatosRegistro, { ...validos, clave: conEspacios.slice(1) })).toEqual({
      clave: ['Debe tener al menos 15 caracteres'],
    });
  });

  test('CA-F01-01.5 · esquema: rechaza un email sin formato válido indicando el campo email', () => {
    for (const email of ['', 'ana', 'ana@', '@ejemplo.es', 'ana ejemplo@es', 'ana@ejemplo']) {
      expect(erroresPorCampo(DatosRegistro, { ...validos, email })).toEqual({
        email: ['Escribe un email válido'],
      });
    }
    expect(erroresPorCampo(DatosRegistro, { nombre: 'Ana', clave: validos.clave })).toEqual({
      email: ['Escribe un email válido'],
    });
  });

  test('CA-F01-01.5 · esquema: rechaza un nombre vacío o solo con espacios indicando el campo nombre', () => {
    for (const nombre of ['', '   ', '\t\n ']) {
      expect(erroresPorCampo(DatosRegistro, { ...validos, nombre })).toEqual({
        nombre: ['Escribe tu nombre'],
      });
    }
    expect(erroresPorCampo(DatosRegistro, { email: validos.email, clave: validos.clave })).toEqual({
      nombre: ['Escribe tu nombre'],
    });
  });

  test('CA-F01-01.5 · esquema: indica cada campo incorrecto a la vez', () => {
    expect(erroresPorCampo(DatosRegistro, { email: 'ana', nombre: ' ', clave: 'corta' })).toEqual({
      email: ['Escribe un email válido'],
      nombre: ['Escribe tu nombre'],
      clave: ['Debe tener al menos 15 caracteres'],
    });
  });

  test('CA-F01-01.7 · esquema: acepta un nombre de 100 caracteres (también con espacios alrededor) y rechaza 101', () => {
    expect(erroresPorCampo(DatosRegistro, { ...validos, nombre: 'a'.repeat(100) })).toBeUndefined();
    expect(DatosRegistro.parse({ ...validos, nombre: `  ${'a'.repeat(100)}  ` }).nombre).toBe(
      'a'.repeat(100),
    );
    expect(erroresPorCampo(DatosRegistro, { ...validos, nombre: 'a'.repeat(101) })).toEqual({
      nombre: ['Debe tener como máximo 100 caracteres'],
    });
    // El nombre también cuenta puntos de código.
    expect(
      erroresPorCampo(DatosRegistro, { ...validos, nombre: EMOJI.repeat(100) }),
    ).toBeUndefined();
    expect(erroresPorCampo(DatosRegistro, { ...validos, nombre: EMOJI.repeat(101) })).toEqual({
      nombre: ['Debe tener como máximo 100 caracteres'],
    });
  });

  test('RF-F01-01 · esquema: recorta el email y el nombre, sin pasar el email a minúsculas', () => {
    expect(
      DatosRegistro.parse({ ...validos, email: '  Ana@Ejemplo.es ', nombre: '  Ana María ' }),
    ).toEqual({ email: 'Ana@Ejemplo.es', nombre: 'Ana María', clave: validos.clave });
  });

  test('CA-F01-01.6 · esquema: ignora un rol enviado en el registro', () => {
    const datos = DatosRegistro.parse({ ...validos, rol: 'administrador' });
    expect(datos).toEqual(validos);
    expect(datos).not.toHaveProperty('rol');
  });
});

describe('DatosInicioSesion', () => {
  test('CA-F01-02.7 · esquema: rechaza un email sin formato válido y una clave vacía, cada uno en su campo', () => {
    for (const email of ['', 'ana', 'ana@']) {
      expect(erroresPorCampo(DatosInicioSesion, { email, clave: 'x' })).toEqual({
        email: ['Escribe un email válido'],
      });
    }
    expect(erroresPorCampo(DatosInicioSesion, { email: validos.email, clave: '' })).toEqual({
      clave: ['Escribe tu contraseña'],
    });
    expect(erroresPorCampo(DatosInicioSesion, {})).toEqual({
      email: ['Escribe un email válido'],
      clave: ['Escribe tu contraseña'],
    });
  });

  test('CA-F01-02.7 · esquema: no limita la longitud de la clave ni la recorta, y recorta el email', () => {
    for (const clave of ['x', ' ', 'a'.repeat(14), 'a'.repeat(129)]) {
      expect(DatosInicioSesion.parse({ email: ' Ana@Ejemplo.es ', clave })).toEqual({
        email: 'Ana@Ejemplo.es',
        clave,
      });
    }
  });
});

describe('CambioNombre', () => {
  test('CA-F01-04.2 · esquema: acepta "Ana María" y rechaza un nombre vacío, como en el registro', () => {
    expect(CambioNombre.parse({ nombre: ' Ana María ' })).toEqual({ nombre: 'Ana María' });
    for (const nombre of ['', '   ']) {
      expect(erroresPorCampo(CambioNombre, { nombre })).toEqual({ nombre: ['Escribe tu nombre'] });
    }
    expect(erroresPorCampo(CambioNombre, { nombre: 'a'.repeat(100) })).toBeUndefined();
    expect(erroresPorCampo(CambioNombre, { nombre: 'a'.repeat(101) })).toEqual({
      nombre: ['Debe tener como máximo 100 caracteres'],
    });
  });
});

describe('CambioClave', () => {
  const claveActual = 'la contraseña de antes';

  test('CA-F01-04.5 · esquema: rechaza una clave nueva de 14 caracteres con el mismo motivo que el registro', () => {
    const motivoRegistro = erroresPorCampo(DatosRegistro, { ...validos, clave: 'a'.repeat(14) });
    expect(erroresPorCampo(CambioClave, { claveActual, claveNueva: 'a'.repeat(14) })).toEqual({
      claveNueva: motivoRegistro?.['clave'],
    });
    expect(
      erroresPorCampo(CambioClave, { claveActual, claveNueva: 'a'.repeat(15) }),
    ).toBeUndefined();
    expect(
      erroresPorCampo(CambioClave, { claveActual, claveNueva: 'a'.repeat(128) }),
    ).toBeUndefined();
    expect(erroresPorCampo(CambioClave, { claveActual, claveNueva: 'a'.repeat(129) })).toEqual({
      claveNueva: ['Debe tener como máximo 128 caracteres'],
    });
  });

  test('RF-F01-04 · esquema: exige la clave actual', () => {
    const claveNueva = 'una contraseña nueva';
    expect(erroresPorCampo(CambioClave, { claveActual: '', claveNueva })).toEqual({
      claveActual: ['Escribe tu contraseña actual'],
    });
    expect(erroresPorCampo(CambioClave, { claveNueva })).toEqual({
      claveActual: ['Escribe tu contraseña actual'],
    });
  });
});

test('RF-F01-06 · contrato: Rol solo admite estudiante y administrador', () => {
  expect(Rol.parse('estudiante')).toBe('estudiante');
  expect(Rol.parse('administrador')).toBe('administrador');
  for (const rol of ['', 'admin', 'Administrador', 'superadministrador', null]) {
    expect(Rol.safeParse(rol).success).toBe(false);
  }
});

test('D-F01-14 · contrato: CuentaDemo exige rol, email y clave, sin campos de más', () => {
  const cuenta = { rol: 'estudiante', email: 'estudiante@demo.es', clave: 'clave de la demo' };
  expect(CuentaDemo.parse(cuenta)).toEqual(cuenta);
  expect(CuentaDemo.safeParse({ ...cuenta, rol: 'admin' }).success).toBe(false);
  expect(CuentaDemo.safeParse({ ...cuenta, email: 'no-es-email' }).success).toBe(false);
  expect(CuentaDemo.safeParse({ ...cuenta, clave: '' }).success).toBe(false);
  expect(CuentaDemo.safeParse({ rol: cuenta.rol, email: cuenta.email }).success).toBe(false);
  expect(CuentaDemo.safeParse({ ...cuenta, esDemo: true }).success).toBe(false);
});
