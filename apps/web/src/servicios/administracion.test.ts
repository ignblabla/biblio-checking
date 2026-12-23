import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConsultaSesion } from './sesion.ts';

type Administracion = typeof import('./administracion.ts');
type Sesion = typeof import('./sesion.ts');

const RUTA_BIBLIOTECAS = '/api/administracion/bibliotecas';
const BIBLIOTECAS = [
  { id: '7a4f1c52-3d1e-4b8a-9c60-1f2e3d4c5b6a', nombre: 'Central' },
  { id: '0b9e8d7c-6a5f-4e3d-8c2b-1a0f9e8d7c6b', nombre: 'Norte' },
];
const JAVIER = { id: '1', email: 'javier@ejemplo.es', name: 'Javier', esDemo: false };
const SESION_API = { session: { id: 's1' }, user: { ...JAVIER, rol: 'administrador' } };

/** Módulos recién cargados: cada test tiene su cliente, sin sesión conocida. */
let administracion: Administracion;
let sesion: Sesion;

type Responder = (opciones?: RequestInit) => Promise<Response>;

/** Responde por separado a las bibliotecas y a la sesión, y anota las rutas pedidas, en orden. */
function simularApi(bibliotecas: Responder, sesionApi: unknown = SESION_API): string[] {
  const rutas: string[] = [];
  vi.stubGlobal('fetch', async (url: unknown, opciones?: RequestInit) => {
    const ruta = String(url).replace(/^https?:\/\/[^/]+/, '');
    rutas.push(ruta);
    return ruta === RUTA_BIBLIOTECAS ? bibliotecas(opciones) : Response.json(sesionApi);
  });
  return rutas;
}

const responderError = (estado: number, codigo: string) => async () =>
  Response.json({ error: { codigo, mensaje: 'Mensaje', idPeticion: 'p1' } }, { status: estado });

const leerSesion = () =>
  sesion.interpretarSesion(sesion.obtenerConsultaSesion()?.get() as ConsultaSesion, null);

beforeEach(async () => {
  vi.resetModules();
  administracion = await import('./administracion.ts');
  sesion = await import('./sesion.ts');
  simularApi(async () => Response.json([]));
  await sesion.repetirConsultaSesion();
  expect(leerSesion()).toMatchObject({ usuario: { rol: 'administrador' } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('listarBibliotecas', () => {
  it('CA-F01-06.1: devuelve las bibliotecas en el orden de la API, con una sola petición', async () => {
    const rutas = simularApi(async () => Response.json(BIBLIOTECAS));

    await expect(administracion.listarBibliotecas()).resolves.toEqual(BIBLIOTECAS);
    expect(rutas).toEqual([RUTA_BIBLIOTECAS]);
  });

  it('CA-F01-06.3: sin asignaciones devuelve una lista vacía, que no es un fallo', async () => {
    simularApi(async () => Response.json([]));
    await expect(administracion.listarBibliotecas()).resolves.toEqual([]);
  });

  it('CA-F01-06.4: a los 5999 ms sigue esperando y a los 6000 ms devuelve null', async () => {
    vi.useFakeTimers();
    simularApi(
      (opciones) =>
        new Promise((_resolver, rechazar) => {
          opciones?.signal?.addEventListener('abort', () => rechazar(opciones.signal?.reason));
        }),
    );
    let haTerminado = false;
    const consulta = administracion.listarBibliotecas().finally(() => {
      haTerminado = true;
    });

    await vi.advanceTimersByTimeAsync(5999);
    expect(haTerminado).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(haTerminado).toBe(true);
    await expect(consulta).resolves.toBeNull();
  });

  it.each<[string, Responder]>([
    ['la red falla', () => Promise.reject(new TypeError('fetch failed'))],
    ['un proxy responde 502 vacío', async () => new Response(null, { status: 502 })],
    ['la API responde 500', responderError(500, 'ERROR_INTERNO')],
    ['un 401 no tiene el formato de la API', async () => Response.json({}, { status: 401 })],
    ['un 403 es por otro motivo', responderError(403, 'CUENTA_DEMO')],
    ['una biblioteca no es válida', async () => Response.json([{ id: '1', nombre: 'Central' }])],
  ])('CA-F01-06.4: si %s devuelve null, sin consultar la sesión', async (_caso, responder) => {
    const rutas = simularApi(responder);

    await expect(administracion.listarBibliotecas()).resolves.toBeNull();
    expect(rutas).toEqual([RUTA_BIBLIOTECAS]);
  });

  it.each<[number, string, unknown, object]>([
    [401, 'NO_AUTENTICADO', null, { estado: 'sin_sesion' }],
    [
      403,
      'PROHIBIDO',
      { ...SESION_API, user: { ...JAVIER, rol: 'estudiante' } },
      { estado: 'con_sesion', usuario: { rol: 'estudiante' } },
    ],
  ])(
    'CA-F01-06.5: con %i %s consulta la sesión y conoce el cambio',
    async (estado, codigo, sesionApi, esperado) => {
      const rutas = simularApi(responderError(estado, codigo), sesionApi);

      await expect(administracion.listarBibliotecas()).resolves.toBeNull();

      expect(rutas).toEqual([RUTA_BIBLIOTECAS, '/api/auth/get-session']);
      expect(leerSesion()).toMatchObject(esperado);
    },
  );

  it.each([
    [401, 'NO_AUTENTICADO'],
    [403, 'PROHIBIDO'],
  ])(
    'CA-F01-06.5: con %i %s y la sesión todavía válida, hace una sola consulta y no repite nada',
    async (estado, codigo) => {
      const rutas = simularApi(responderError(estado, codigo));

      await expect(administracion.listarBibliotecas()).resolves.toBeNull();
      // Margen para que se viera una repetición en segundo plano.
      await new Promise((resolver) => setTimeout(resolver, 50));

      expect(rutas).toEqual([RUTA_BIBLIOTECAS, '/api/auth/get-session']);
      expect(leerSesion()).toMatchObject({ usuario: { rol: 'administrador' } });
    },
  );
});
