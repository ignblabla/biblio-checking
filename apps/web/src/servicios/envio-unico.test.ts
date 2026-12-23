import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearEnvioUnico } from './envio-unico.ts';
import {
  cambiarClave,
  cambiarNombre,
  cerrarSesion,
  iniciarSesion,
  type ResultadoEnvio,
  registrar,
} from './sesion.ts';

const ANA = { email: 'ana@ejemplo.es', nombre: 'Ana', clave: 'una contraseña larga' };

const ENVIOS: Array<[string, string, () => Promise<ResultadoEnvio>]> = [
  ['el registro', '/sign-up/email', () => registrar(ANA)],
  ['el inicio de sesión', '/sign-in/email', () => iniciarSesion(ANA)],
  ['el cierre de sesión', '/sign-out', () => cerrarSesion()],
  ['el cambio de nombre', '/update-user', () => cambiarNombre(ANA)],
  [
    'el cambio de contraseña',
    '/change-password',
    () => cambiarClave({ claveActual: ANA.clave, claveNueva: 'otra contraseña larga' }),
  ],
];

/** `fetch` que responde lo que diga `responder` cuando se llama a `continuar`. */
function simularApi(responder: () => Response) {
  const espera = Promise.withResolvers<void>();
  const fetchFalsa = vi.fn<(url: unknown) => Promise<Response>>(async () => {
    await espera.promise;
    return responder();
  });
  vi.stubGlobal('fetch', fetchFalsa);
  return {
    continuar: () => espera.resolve(),
    contar: (ruta: string) =>
      fetchFalsa.mock.calls.filter(([url]) => String(url).endsWith(ruta)).length,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('crearEnvioUnico', () => {
  it.each(ENVIOS)(
    'CA-RNF-F01-07.2: dos envíos seguidos de %s hacen una sola petición',
    async (_nombre, ruta, peticion) => {
      const api = simularApi(() => Response.json({ success: true }));
      const enviar = crearEnvioUnico();

      // Las dos llamadas son síncronas, como dos pulsaciones antes de que React vuelva a renderizar.
      const primero = enviar(peticion);
      const segundo = enviar(peticion);
      api.continuar();

      await expect(segundo).resolves.toBeNull();
      await expect(primero).resolves.toEqual({ esCorrecto: true });
      expect(api.contar(ruta)).toBe(1);
    },
  );

  it('CA-RNF-F01-07.2: después de un envío correcto no se puede repetir', async () => {
    const enviar = crearEnvioUnico();
    const peticion = vi.fn(async () => ({ esCorrecto: true }));

    await enviar(peticion);

    await expect(enviar(peticion)).resolves.toBeNull();
    expect(peticion).toHaveBeenCalledTimes(1);
  });

  it('CA-F01-04.6: si es repetible, se puede volver a guardar, pero no mientras hay un envío en curso', async () => {
    const enviar = crearEnvioUnico({ esRepetible: true });
    const peticion = vi.fn(async () => ({ esCorrecto: true }));

    const primero = enviar(peticion);
    await expect(enviar(peticion)).resolves.toBeNull();
    await primero;
    expect(peticion).toHaveBeenCalledTimes(1);

    await expect(enviar(peticion)).resolves.toEqual({ esCorrecto: true });
    expect(peticion).toHaveBeenCalledTimes(2);
  });

  it('CA-RNF-F01-07.1: después de un envío fallido se puede reintentar', async () => {
    const enviar = crearEnvioUnico();
    const peticion = vi
      .fn<() => Promise<{ esCorrecto: boolean }>>()
      .mockResolvedValueOnce({ esCorrecto: false })
      .mockResolvedValueOnce({ esCorrecto: true });

    await expect(enviar(peticion)).resolves.toEqual({ esCorrecto: false });
    await expect(enviar(peticion)).resolves.toEqual({ esCorrecto: true });
  });

  it('CA-RNF-F01-07.1: si la petición lanza un error, el bloqueo también se libera', async () => {
    const enviar = crearEnvioUnico();

    await expect(enviar(() => Promise.reject(new Error('fallo')))).rejects.toThrow('fallo');
    await expect(enviar(async () => ({ esCorrecto: true }))).resolves.toEqual({ esCorrecto: true });
  });

  it('CA-RNF-F01-07.2: cada formulario tiene su propio bloqueo', async () => {
    const peticion = async () => ({ esCorrecto: true });
    await crearEnvioUnico()(peticion);

    await expect(crearEnvioUnico()(peticion)).resolves.toEqual({ esCorrecto: true });
  });
});
