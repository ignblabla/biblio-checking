import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchConLimite } from './peticion.ts';

beforeEach(() => {
  vi.useFakeTimers();
  // Servidor que nunca responde: la petición solo termina cuando se aborta su señal.
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url: unknown, opciones?: RequestInit) =>
        new Promise<Response>((_resolver, rechazar) => {
          opciones?.signal?.addEventListener('abort', () => rechazar(opciones.signal?.reason));
        }),
    ),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('fetchConLimite', () => {
  it.each<[string, RequestInit | undefined, number]>([
    ['una consulta sin método', undefined, 6000],
    ['una consulta GET', { method: 'GET' }, 6000],
    ['un envío POST', { method: 'POST' }, 15_000],
  ])(
    'CA-F01-06.4, CA-RNF-F01-07.1: %s (%j) termina a los %i ms, y no antes',
    async (_caso, opciones, limite) => {
      let haTerminado = false;
      const peticion = fetchConLimite('/api/prueba', opciones).catch(() => {
        haTerminado = true;
      });

      await vi.advanceTimersByTimeAsync(limite - 1);
      expect(haTerminado).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(haTerminado).toBe(true);
      await peticion;
    },
  );
});
