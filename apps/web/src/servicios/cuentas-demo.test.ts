import { afterEach, describe, expect, it, vi } from 'vitest';
import { listarCuentasDemo } from './cuentas-demo.ts';

const CUENTAS = [
  { rol: 'estudiante', email: 'estudiante@sitiolibre.example', clave: 'clave del estudiante' },
  { rol: 'administrador', email: 'administrador@sitiolibre.example', clave: 'clave del admin' },
];

function simularFetch(responder: (opciones?: RequestInit) => Promise<Response>) {
  const fetchFalsa = vi.fn((_url: unknown, opciones?: RequestInit) => responder(opciones));
  vi.stubGlobal('fetch', fetchFalsa);
  return fetchFalsa;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('listarCuentasDemo', () => {
  it('CA-F01-07.1: devuelve las cuentas de la API', async () => {
    const fetchFalsa = simularFetch(async () => Response.json(CUENTAS));

    await expect(listarCuentasDemo()).resolves.toEqual(CUENTAS);
    expect(fetchFalsa).toHaveBeenCalledExactlyOnceWith('/api/cuentas-demo', expect.anything());
  });

  it('CA-F01-07.3: fuera de la demo, el 404 es una lista vacía', async () => {
    simularFetch(async () =>
      Response.json(
        { error: { codigo: 'NO_ENCONTRADO', mensaje: 'Recurso no encontrado', idPeticion: 'p1' } },
        { status: 404 },
      ),
    );
    await expect(listarCuentasDemo()).resolves.toEqual([]);
  });

  it.each<[string, () => Promise<Response>]>([
    ['la red falla', () => Promise.reject(new TypeError('fetch failed'))],
    ['un 500 trae cuentas', async () => Response.json(CUENTAS, { status: 500 })],
    ['la respuesta no es JSON', async () => new Response('<html></html>')],
    ['la respuesta no es una lista', async () => Response.json({ cuentas: CUENTAS })],
    [
      'una de las cuentas no es válida',
      async () => Response.json([CUENTAS[0], { ...CUENTAS[1], rol: 'superadministrador' }]),
    ],
  ])('CA-F01-07.4: si %s, no hay nada que mostrar', async (_caso, responder) => {
    simularFetch(responder);
    await expect(listarCuentasDemo()).resolves.toEqual([]);
  });

  it('CA-F01-07.4: sin respuesta en 6 s, no hay nada que mostrar', async () => {
    vi.useFakeTimers();
    simularFetch(
      (opciones) =>
        new Promise((_resolver, rechazar) => {
          opciones?.signal?.addEventListener('abort', () => rechazar(opciones.signal?.reason));
        }),
    );

    const consulta = listarCuentasDemo();
    await vi.advanceTimersByTimeAsync(6000);
    await expect(consulta).resolves.toEqual([]);
  });
});
