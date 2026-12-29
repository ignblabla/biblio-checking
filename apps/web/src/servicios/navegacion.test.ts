import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EstadoSesion } from './sesion.ts';

type Navegacion = typeof import('./navegacion.ts');

/** Módulo recién cargado: su estado (cierres, primera carga) no pasa de un test a otro. */
let navegacion: Navegacion;

/** `sessionStorage` de una pestaña: sobrevive a recargar el módulo, como al recargar la página. */
function crearAlmacen() {
  const datos = new Map<string, string>();
  return {
    getItem: (clave: string) => datos.get(clave) ?? null,
    setItem: (clave: string, valor: string) => void datos.set(clave, valor),
  };
}

async function recargar(): Promise<void> {
  vi.resetModules();
  navegacion = await import('./navegacion.ts');
}

beforeEach(async () => {
  vi.stubGlobal('sessionStorage', crearAlmacen());
  await recargar();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function conSesion(rol: 'estudiante' | 'administrador'): EstadoSesion {
  return {
    estado: 'con_sesion',
    usuario: { nombre: 'Ana', email: 'ana@ejemplo.es', rol, esDemo: false },
  };
}

describe('aviso de la página anterior', () => {
  it('D-F02-15, D-F02-22: se ve solo en la página a la que se navega', () => {
    navegacion.anotarAviso('Sala eliminada');
    expect(navegacion.obtenerAviso()).toBe('');
    navegacion.anotarNavegacion();
    expect(navegacion.obtenerAviso()).toBe('Sala eliminada');
    // Leerlo no lo retira: la página lo lee cada vez que se pinta.
    expect(navegacion.obtenerAviso()).toBe('Sala eliminada');
    navegacion.anotarNavegacion();
    expect(navegacion.obtenerAviso()).toBe('');
  });

  it('D-F02-22: otro cambio lo retira, y no vuelve al navegar ni al recargar', async () => {
    navegacion.anotarAviso('Sala eliminada');
    navegacion.anotarNavegacion();
    navegacion.retirarAviso();
    expect(navegacion.obtenerAviso()).toBe('');
    navegacion.anotarNavegacion();
    expect(navegacion.obtenerAviso()).toBe('');

    navegacion.anotarAviso('Sala eliminada');
    navegacion.anotarNavegacion();
    await recargar();
    expect(navegacion.obtenerAviso()).toBe('');
  });
});

describe('decidirAcceso', () => {
  const sinCierre = { esCierreEnCurso: false };

  it('CA-F01-05.1: sin sesión pide iniciarla, y con sesión permite el acceso', () => {
    expect(navegacion.decidirAcceso({ estado: 'sin_sesion' }, sinCierre)).toBe('iniciar_sesion');
    expect(navegacion.decidirAcceso(conSesion('estudiante'), sinCierre)).toBe('permitido');
  });

  it('CA-F01-05.2: un estudiante no tiene permiso en la administración y un administrador sí', () => {
    const opciones = { rol: 'administrador', esCierreEnCurso: false } as const;
    expect(navegacion.decidirAcceso(conSesion('estudiante'), opciones)).toBe('sin_permiso');
    expect(navegacion.decidirAcceso(conSesion('administrador'), opciones)).toBe('permitido');
  });

  it('RNF-F01-04: sin sesión se pide iniciarla antes de mirar el rol', () => {
    expect(
      navegacion.decidirAcceso(
        { estado: 'sin_sesion' },
        { rol: 'administrador', esCierreEnCurso: false },
      ),
    ).toBe('iniciar_sesion');
  });

  it('CA-F01-05.5: comprobar la sesión o no poder conectar no es estar sin sesión', () => {
    // Tampoco durante un cierre.
    for (const esCierreEnCurso of [false, true]) {
      expect(navegacion.decidirAcceso({ estado: 'comprobando' }, { esCierreEnCurso })).toBe(
        'comprobando',
      );
      expect(
        navegacion.decidirAcceso({ estado: 'error', esReintentando: false }, { esCierreEnCurso }),
      ).toBe('error');
    }
  });

  it('CA-F01-03.5: sin sesión durante un cierre va a la página de inicio', () => {
    expect(navegacion.decidirAcceso({ estado: 'sin_sesion' }, { esCierreEnCurso: true })).toBe(
      'ir_a_inicio',
    );
  });
});

describe('destino tras iniciar sesión', () => {
  it('CA-F01-05.4: vuelve a la página pedida, con sus parámetros', () => {
    const estado = navegacion.crearEstadoDestino('/perfil?a=1', {
      esVueltaAtras: false,
      cierres: 0,
    });
    expect(navegacion.obtenerDestino(estado, 0)).toBe('/perfil?a=1');
  });

  it.each([
    ['no hay estado', null],
    ['el estado es de otro tipo', 'texto'],
    ['no hay destino', { cierres: 0 }],
    ['el destino es otro sitio', { destino: 'https://otro.sitio', cierres: 0 }],
    ['el destino es otro sitio sin esquema', { destino: '//otro.sitio', cierres: 0 }],
    ['el destino es otro sitio con barra inversa', { destino: '/\\otro.sitio', cierres: 0 }],
  ])('CA-F01-05.4: va a la página de inicio si %s', (_caso, estado) => {
    expect(navegacion.obtenerDestino(estado, 0)).toBe('/');
  });

  it('CA-F01-03.5: ignora un destino guardado antes del último cierre, también tras recargar', async () => {
    const opciones = { esVueltaAtras: false, cierres: navegacion.contarCierres() };
    const estado = navegacion.crearEstadoDestino('/perfil', opciones);
    expect(navegacion.obtenerDestino(estado, navegacion.contarCierres())).toBe('/perfil');

    navegacion.anotarCierre();
    expect(navegacion.obtenerDestino(estado, navegacion.contarCierres())).toBe('/');

    await recargar();
    expect(navegacion.contarCierres()).toBe(1);
    expect(navegacion.obtenerDestino(estado, navegacion.contarCierres())).toBe('/');
  });

  it('CA-F01-03.5: tras un cierre, volver con Atrás no guarda destino; abrir la página, sí', () => {
    expect(
      navegacion.crearEstadoDestino('/perfil', { esVueltaAtras: true, cierres: 1 }),
    ).toBeNull();
    const estado = navegacion.crearEstadoDestino('/perfil', { esVueltaAtras: false, cierres: 1 });
    expect(navegacion.obtenerDestino(estado, 1)).toBe('/perfil');
  });

  it('CA-F01-05.4: sin ningún cierre, volver con Atrás sí guarda destino', () => {
    const estado = navegacion.crearEstadoDestino('/perfil', { esVueltaAtras: true, cierres: 0 });
    expect(navegacion.obtenerDestino(estado, 0)).toBe('/perfil');
  });
});

describe('esVueltaAtras', () => {
  const documentoNuevo = { esPrimeraCarga: true, esDocumentoDeVueltaAtras: false };

  it('CA-F01-05.4: escribir la dirección o recargarla no es volver atrás, aunque React Router dé POP', () => {
    expect(navegacion.esVueltaAtras('POP', documentoNuevo)).toBe(false);
  });

  it('CA-F01-03.5: Atrás es volver atrás, dentro de la aplicación y si se carga el documento entero', () => {
    expect(navegacion.esVueltaAtras('POP', { ...documentoNuevo, esPrimeraCarga: false })).toBe(
      true,
    );
    expect(
      navegacion.esVueltaAtras('POP', { ...documentoNuevo, esDocumentoDeVueltaAtras: true }),
    ).toBe(true);
  });

  it('CA-F01-05.4: seguir un enlace no es volver atrás, aunque el documento se cargara con Atrás', () => {
    const carga = { esPrimeraCarga: false, esDocumentoDeVueltaAtras: true };
    expect(navegacion.esVueltaAtras('PUSH', carga)).toBe(false);
    expect(navegacion.esVueltaAtras('REPLACE', carga)).toBe(false);
  });

  it.each([
    ['navigate', false],
    ['reload', false],
    ['back_forward', true],
  ])('CA-F01-03.5: documento cargado como %s → vuelta atrás: %s', (type, esperado) => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      { type } as unknown as PerformanceEntry,
    ]);
    expect(navegacion.esDocumentoDeVueltaAtras()).toBe(esperado);
  });

  it('CA-F01-03.5: una página recuperada de la memoria del navegador es una vuelta atrás', () => {
    expect(navegacion.esDocumentoDeVueltaAtras()).toBe(false);
    navegacion.anotarPaginaRecuperada();
    expect(navegacion.esDocumentoDeVueltaAtras()).toBe(true);
  });
});

describe('estado de la navegación', () => {
  it('D-F01-12: sin sessionStorage, los cierres se cuentan en memoria', () => {
    const fallar = () => {
      throw new Error('bloqueado');
    };
    vi.stubGlobal('sessionStorage', { getItem: fallar, setItem: fallar });

    navegacion.anotarCierre();
    navegacion.anotarCierre();
    expect(navegacion.contarCierres()).toBe(2);
  });

  it('CA-RNF-F01-06.2: es la primera carga hasta el primer cambio de ruta', () => {
    expect(navegacion.esPrimeraCarga()).toBe(true);
    navegacion.anotarNavegacion();
    expect(navegacion.esPrimeraCarga()).toBe(false);
  });
});
