import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIMITE_SALUD_MS, obtenerSalud } from './salud.ts';

const CUERPO_OK = { estado: 'ok', bd: 'ok', version: 'abc1234' };
const CUERPO_DEGRADADO = { estado: 'degradado', bd: 'error', version: 'abc1234' };

/** Sustituye `fetch` por una función que responde siempre `codigo` con `cuerpo` (texto tal cual o JSON). */
function simularRespuesta(codigo: number, cuerpo: unknown) {
  const texto = typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo);
  const fetchFalsa = vi.fn(async () => new Response(texto, { status: codigo }));
  vi.stubGlobal('fetch', fetchFalsa);
  return fetchFalsa;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('obtenerSalud', () => {
  it('CA-F00-02.1: 200 con estado ok devuelve la respuesta (y pide /api/salud)', async () => {
    const fetchFalsa = simularRespuesta(200, CUERPO_OK);

    await expect(obtenerSalud()).resolves.toEqual(CUERPO_OK);
    expect(fetchFalsa).toHaveBeenCalledWith('/api/salud', expect.anything());
  });

  it('CA-F00-02.2: 503 con estado degradado devuelve la respuesta', async () => {
    simularRespuesta(503, CUERPO_DEGRADADO);

    await expect(obtenerSalud()).resolves.toEqual(CUERPO_DEGRADADO);
  });

  it('CA-F00-02.3: error de red devuelve null', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );

    await expect(obtenerSalud()).resolves.toBeNull();
  });

  it('CA-F00-02.3: a los 5999 ms sigue esperando y a los 6000 ms devuelve null', async () => {
    vi.useFakeTimers();
    // Servidor que nunca responde: la petición solo termina cuando se aborta su señal.
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, opciones?: RequestInit) =>
          new Promise<Response>((_resolver, rechazar) => {
            opciones?.signal?.addEventListener('abort', () => rechazar(opciones.signal?.reason));
          }),
      ),
    );
    let haTerminado = false;
    const resultado = obtenerSalud().then((salud) => {
      haTerminado = true;
      return salud;
    });

    expect(LIMITE_SALUD_MS).toBe(6000);
    await vi.advanceTimersByTimeAsync(5999);
    expect(haTerminado).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(haTerminado).toBe(true);
    await expect(resultado).resolves.toBeNull();
  });

  it('CA-F00-02.3 · D-F00-19: 200 con estado degradado devuelve null', async () => {
    simularRespuesta(200, CUERPO_DEGRADADO);

    await expect(obtenerSalud()).resolves.toBeNull();
  });

  it('CA-F00-02.3 · D-F00-19: 503 con estado ok devuelve null', async () => {
    simularRespuesta(503, CUERPO_OK);

    await expect(obtenerSalud()).resolves.toBeNull();
  });

  it('CA-F00-02.3 · D-F00-19: 500 con cuerpo válido devuelve null', async () => {
    simularRespuesta(500, CUERPO_OK);

    await expect(obtenerSalud()).resolves.toBeNull();
  });

  it.each([
    ['un campo de más', { ...CUERPO_OK, host: 'bd.interna' }],
    ['un estado desconocido', { estado: 'caido', bd: 'error', version: 'abc1234' }],
    ['la versión vacía', { estado: 'ok', bd: 'ok', version: '' }],
  ])(
    'CA-F00-02.3: cuerpo que no cumple RespuestaSalud (%s) devuelve null',
    async (_caso, cuerpo) => {
      simularRespuesta(200, cuerpo);

      await expect(obtenerSalud()).resolves.toBeNull();
    },
  );

  it('CA-F00-02.3: cuerpo que no es JSON devuelve null', async () => {
    simularRespuesta(200, '<html>Bad Gateway</html>');

    await expect(obtenerSalud()).resolves.toBeNull();
  });
});
