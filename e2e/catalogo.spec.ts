import { type Page, expect } from '@playwright/test';
import { ApiSimulada } from './api-simulada.ts';
import { CENTRAL, formarRuta, NORTE, SALA_LECTURA } from './catalogo-de-prueba.ts';
import {
  encabezado,
  enlaceAdministracion,
  iniciarSesion,
  leerCuentaDemo,
  test,
} from './cuentas-de-prueba.ts';

// Catálogo de F02 con la API real y los datos iniciales. Los demás tests ven el mismo catálogo: solo cambia algo el contrato
// de los envíos, en Norte, y lo deja como estaba. Va en este archivo porque Playwright ejecuta los tests de un mismo archivo
// de uno en uno: así no coincide con los que leen Central y Norte.
// Una biblioteca ajena no se puede abrir aquí, porque la API nunca revela su id: que responde lo mismo que una que no existe
// lo prueba la matriz de permisos de la API (CA-RNF-F02-01.1).

const NO_EXISTE = '00000000-0000-4000-8000-000000000000';
const AVISO_DEMO =
  'Esta es una demo: el catálogo se restablece solo, como mucho una hora después de un cambio.';

const contenido = (page: Page) => page.getByRole('main');

async function abrirAdministracion(page: Page): Promise<void> {
  await iniciarSesion(page, await leerCuentaDemo(page, 'Administrador'));
  await enlaceAdministracion(page).click();
  await expect(encabezado(page)).toHaveText('Administración');
}

async function seguirEnlace(page: Page, nombre: string): Promise<void> {
  await contenido(page).getByRole('link', { name: nombre, exact: true }).click();
  await expect(encabezado(page)).toHaveText(nombre);
}

/** Códigos seguidos de una fila: `A-01` a `A-12`. */
const listarCodigos = (fila: string, ultimo: number) =>
  Array.from({ length: ultimo }, (_, i) => `${fila}-${String(i + 1).padStart(2, '0')}`);

test.describe('RF-F02-01 y RF-F02-04 · Ver el catálogo', () => {
  test('CA-F02-01.1, CA-F02-01.2, CA-F02-04.1, CA-F02-07.1, CA-F02-07.4: desde la administración se abren Central y su Sala de lectura, con sus datos', async ({
    page,
  }) => {
    await abrirAdministracion(page);
    await seguirEnlace(page, 'Central');

    await expect(contenido(page).getByText(AVISO_DEMO, { exact: true })).toBeVisible();
    await expect(page.getByRole('term')).toHaveText([
      'Dirección',
      'Zona horaria',
      'Lunes',
      'Martes',
      'Miércoles',
      'Jueves',
      'Viernes',
      'Sábado',
      'Domingo',
    ]);
    await expect(page.getByRole('definition')).toHaveText([
      'Calle del Marcapáginas, 12, Madrid',
      'Europe/Madrid',
      ...Array<string>(5).fill('De 08:00 a 21:00'),
      'De 09:00 a 14:00',
      'Cerrado',
    ]);
    const salas = contenido(page).locator('section').filter({ hasText: 'Salas' });
    await expect(salas.getByRole('link')).toHaveText(['Sala de lectura', 'Sala silenciosa']);
    await expect(salas.getByRole('listitem').getByRole('paragraph')).toHaveText([
      '32 puestos, 31 habilitados',
      '12 puestos, 11 habilitados',
    ]);

    await seguirEnlace(page, 'Sala de lectura');
    await expect(contenido(page).getByText(AVISO_DEMO, { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3 })).toHaveText([
      'Fila A',
      'Fila B',
      'Fila C',
    ]);
    const puestos = contenido(page).locator('section').getByRole('listitem');
    await expect(puestos).toHaveText([
      ...listarCodigos('A', 12),
      ...listarCodigos('B', 12).map((codigo) =>
        codigo === 'B-07' ? 'B-07 Deshabilitado' : codigo,
      ),
      ...listarCodigos('C', 8),
    ]);
  });

  test('CA-F02-06.3 (se muestra): Norte cierra a las 24:00', async ({ page }) => {
    await abrirAdministracion(page);
    await seguirEnlace(page, 'Norte');
    await expect(page.getByRole('definition').filter({ hasText: 'De 09:00 a 24:00' })).toHaveCount(
      7,
    );
  });

  test('CA-F02-01.4: una biblioteca o una sala que no existen, o con el id mal escrito, muestran "Página no encontrada"', async ({
    page,
  }) => {
    await abrirAdministracion(page);
    await seguirEnlace(page, 'Central');
    const { pathname: rutaCentral } = new URL(page.url());

    for (const ruta of [
      `/administracion/bibliotecas/${NO_EXISTE}`,
      `/administracion/bibliotecas/abc`,
      `${rutaCentral}/salas/${NO_EXISTE}`,
      `${rutaCentral}/salas/abc`,
    ]) {
      await page.goto(ruta);
      await expect(encabezado(page), ruta).toHaveText('Página no encontrada');
    }
    // Control: la misma biblioteca, sin la sala, sí se abre.
    await page.goto(rutaCentral);
    await expect(encabezado(page)).toHaveText('Central');
  });
});

test.describe('D-F01-16 · API simulada', () => {
  type Respuesta = { estado: number; cuerpo: unknown };

  /** Un cuerpo vacío, como el de un `204`, es `null`. */
  const pedir = (
    page: Page,
    ruta: string,
    envio: { metodo?: string; cuerpo?: object } = {},
  ): Promise<Respuesta> =>
    page.evaluate(
      async ({ ruta, metodo, cuerpo }) => {
        const respuesta = await fetch(`/api${ruta}`, {
          method: metodo ?? 'GET',
          ...(cuerpo === undefined
            ? {}
            : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) }),
        });
        const texto = await respuesta.text();
        return {
          estado: respuesta.status,
          cuerpo: texto === '' ? null : (JSON.parse(texto) as unknown),
        };
      },
      { ruta, ...envio },
    );

  /** Sin los valores que cambian en cada base de datos o petición. */
  const quitarIds = (valor: unknown): unknown =>
    JSON.parse(
      JSON.stringify(valor, (clave, contenido: unknown) =>
        clave === 'id' || clave === 'idPeticion' ? '(id)' : contenido,
      ),
    );

  test('D-F01-16: una biblioteca, una sala y un 404 son iguales en la API real y en la simulada', async ({
    page,
    otroDispositivo,
  }) => {
    const simulada = new ApiSimulada();
    simulada.tieneSesion = true;
    simulada.detalles = [CENTRAL];
    simulada.salas = [SALA_LECTURA];
    await otroDispositivo.route('**/api/**', (route) => simulada.responder(route));
    await otroDispositivo.goto('/');

    await abrirAdministracion(page);
    await seguirEnlace(page, 'Central');
    const rutaCentral = new URL(page.url()).pathname;
    await seguirEnlace(page, 'Sala de lectura');
    const rutaSala = new URL(page.url()).pathname;

    const reales = [];
    for (const ruta of [rutaCentral, rutaSala, `/administracion/bibliotecas/${NO_EXISTE}`]) {
      reales.push(await pedir(page, ruta));
    }
    const simuladas = [];
    for (const ruta of [
      formarRuta(CENTRAL),
      formarRuta(CENTRAL, SALA_LECTURA),
      formarRuta({ id: NO_EXISTE }),
    ]) {
      simuladas.push(await pedir(otroDispositivo, ruta));
    }

    expect(reales.map(({ estado }) => estado)).toEqual([200, 200, 404]);
    expect(quitarIds(simuladas)).toEqual(quitarIds(reales));
    // Las simuladas las ha respondido `ApiSimulada`, y ninguna ha llegado a la API real.
    expect(simulada.contar('GET /api/administracion/bibliotecas/:id')).toBe(2);
    expect(simulada.contar('GET /api/administracion/bibliotecas/:id/salas/:idSala')).toBe(1);
    expect(simulada.noPrevistas).toEqual([]);
  });

  test('D-F01-16: crear, renombrar y eliminar una sala, y sus rechazos, son iguales en la API real y en la simulada', async ({
    page,
    otroDispositivo,
  }) => {
    const simulada = new ApiSimulada();
    simulada.tieneSesion = true;
    simulada.detalles = [NORTE];
    await otroDispositivo.route('**/api/**', (route) => simulada.responder(route));
    await otroDispositivo.goto('/');

    await abrirAdministracion(page);
    await seguirEnlace(page, 'Norte');
    const rutaNorte = new URL(page.url()).pathname;

    /** Los mismos envíos, en el mismo orden. Al terminar, la biblioteca queda como estaba. */
    async function recorrerEnvios(pagina: Page, biblioteca: string): Promise<Respuesta[]> {
      const salas = `${biblioteca}/salas`;
      const crear = (nombre: string) => ({ metodo: 'POST', cuerpo: { nombre } });
      const renombrar = (nombre: string) => ({ metodo: 'PATCH', cuerpo: { nombre } });

      const creada = await pedir(pagina, salas, crear(' Sala del contrato '));
      const sala = `${salas}/${(creada.cuerpo as { id: string }).id}`;
      return [
        creada,
        await pedir(pagina, salas, crear('SALA DEL CONTRATO')),
        await pedir(pagina, salas, crear('  ')),
        await pedir(pagina, salas, crear('a'.repeat(61))),
        await pedir(pagina, sala, renombrar('Sala del Contrato')),
        await pedir(pagina, sala, renombrar('sala de estudio')),
        await pedir(pagina, sala, renombrar('')),
        await pedir(pagina, sala),
        await pedir(pagina, sala, { metodo: 'DELETE' }),
        await pedir(pagina, sala, { metodo: 'DELETE' }),
        await pedir(pagina, sala, renombrar('Sala del contrato')),
        await pedir(pagina, `/administracion/bibliotecas/${NO_EXISTE}/salas`, crear('Sala')),
      ];
    }

    const anterior = await pedir(page, rutaNorte);
    const reales = await recorrerEnvios(page, rutaNorte);
    expect(await pedir(page, rutaNorte)).toEqual(anterior);

    const simuladas = await recorrerEnvios(otroDispositivo, formarRuta(NORTE));
    expect(reales.map(({ estado }) => estado)).toEqual([
      201, 409, 400, 400, 204, 409, 400, 200, 204, 404, 404, 404,
    ]);
    expect(quitarIds(simuladas)).toEqual(quitarIds(reales));
    expect(simulada.contar('DELETE /api/administracion/bibliotecas/:id/salas/:idSala')).toBe(2);
    expect(simulada.noPrevistas).toEqual([]);
  });

  test('D-F01-16: cambiar el horario, y sus rechazos, son iguales en la API real y en la simulada', async ({
    page,
    otroDispositivo,
  }) => {
    const simulada = new ApiSimulada();
    simulada.tieneSesion = true;
    simulada.detalles = [NORTE];
    await otroDispositivo.route('**/api/**', (route) => simulada.responder(route));
    await otroDispositivo.goto('/');

    await abrirAdministracion(page);
    await seguirEnlace(page, 'Norte');
    const rutaNorte = new URL(page.url()).pathname;

    /** Los mismos envíos, en el mismo orden. Al terminar, la biblioteca queda como estaba. */
    async function recorrerEnvios(pagina: Page, biblioteca: string): Promise<Respuesta[]> {
      const guardar = (cuerpo: object, ruta = biblioteca) =>
        pedir(pagina, `${ruta}/horario`, { metodo: 'PUT', cuerpo });
      /** Solo el horario: las salas de Norte no son iguales en la simulada. */
      const leerHorario = async (): Promise<Respuesta> => {
        const { estado, cuerpo } = await pedir(pagina, biblioteca);
        return { estado, cuerpo: (cuerpo as { horario: unknown }).horario };
      };
      const lunes = { dia: 1, apertura: '08:00', cierre: '24:00' };

      return [
        await guardar([{ dia: 3, apertura: '10:00', cierre: '10:30' }, lunes]),
        await leerHorario(),
        // Con campo: uno por día, aunque también haya algo que no es de ningún día.
        await guardar([
          lunes,
          { dia: 2, apertura: '10:00', cierre: '10:00' },
          { dia: 4, apertura: '08:15', cierre: '21:00' },
          { dia: 8, apertura: '08:00', cierre: '21:00' },
        ]),
        await guardar([lunes, lunes]),
        // Sin campo.
        await guardar([{ dia: 8, apertura: '08:00', cierre: '21:00' }]),
        await guardar({}),
        await leerHorario(),
        await guardar([]),
        await leerHorario(),
        await guardar([lunes], `/administracion/bibliotecas/${NO_EXISTE}`),
        await guardar(NORTE.horario),
        await leerHorario(),
      ];
    }

    const anterior = await pedir(page, rutaNorte);
    const reales = await recorrerEnvios(page, rutaNorte);
    expect(await pedir(page, rutaNorte)).toEqual(anterior);

    const simuladas = await recorrerEnvios(otroDispositivo, formarRuta(NORTE));
    expect(reales.map(({ estado }) => estado)).toEqual([
      204, 200, 400, 400, 400, 400, 200, 204, 200, 404, 204, 200,
    ]);
    expect(quitarIds(simuladas)).toEqual(quitarIds(reales));
    expect(simulada.contar('PUT /api/administracion/bibliotecas/:id/horario')).toBe(8);
    expect(simulada.noPrevistas).toEqual([]);
  });

  test('D-F01-16: añadir, deshabilitar, habilitar y eliminar puestos, y sus rechazos, son iguales en la API real y en la simulada', async ({
    page,
    otroDispositivo,
  }) => {
    const simulada = new ApiSimulada();
    simulada.tieneSesion = true;
    simulada.detalles = [NORTE];
    await otroDispositivo.route('**/api/**', (route) => simulada.responder(route));
    await otroDispositivo.goto('/');

    await abrirAdministracion(page);
    await seguirEnlace(page, 'Norte');
    const rutaNorte = new URL(page.url()).pathname;

    /** Los mismos envíos, en el mismo orden, en una sala nueva. Al terminar, la biblioteca queda como estaba. */
    async function recorrerEnvios(pagina: Page, biblioteca: string): Promise<Respuesta[]> {
      const creada = await pedir(pagina, `${biblioteca}/salas`, {
        metodo: 'POST',
        cuerpo: { nombre: 'Sala de los puestos' },
      });
      const sala = `${biblioteca}/salas/${(creada.cuerpo as { id: string }).id}`;
      const crear = (cuerpo: object, ruta = sala) =>
        pedir(pagina, `${ruta}/puestos`, { metodo: 'POST', cuerpo });
      /** Cómo cuenta los puestos su biblioteca. Solo de esta sala: las demás de Norte no son iguales en la simulada. */
      const pedirRecuento = async (): Promise<Respuesta> => {
        const { estado, cuerpo } = await pedir(pagina, biblioteca);
        const { salas } = cuerpo as { salas: { nombre: string }[] };
        return { estado, cuerpo: salas.find(({ nombre }) => nombre === 'Sala de los puestos') };
      };
      const cambiar = (idPuesto: string, cuerpo: object, ruta = sala) =>
        pedir(pagina, `${ruta}/puestos/${idPuesto}`, { metodo: 'PATCH', cuerpo });
      const eliminar = (idPuesto: string, ruta = sala) =>
        pedir(pagina, `${ruta}/puestos/${idPuesto}`, { metodo: 'DELETE' });

      const respuestas = [
        await crear({ fila: 'b', primero: 1, ultimo: 12 }),
        await crear({ fila: 'A', primero: 30, ultimo: 30 }),
        await crear({ fila: 'B', primero: 12, ultimo: 14 }),
        await crear({ fila: 'B', primero: 1, ultimo: 30 }),
        await crear({ fila: 'Ñ', primero: 0, ultimo: 31 }),
        await crear({ fila: 'C', primero: 5, ultimo: 4 }),
        await crear({ fila: 'C', primero: '1', ultimo: 2 }),
      ];
      const conPuestos = await pedir(pagina, sala);
      const { puestos } = conPuestos.cuerpo as { puestos: { id: string }[] };
      const [primero, segundo] = puestos.map(({ id }) => id) as [string, string];
      const otraSala = `${biblioteca}/salas/${NO_EXISTE}`;
      respuestas.push(
        conPuestos,
        await cambiar(primero, { habilitado: false }),
        await cambiar(primero, { habilitado: false }),
        await cambiar(primero, { habilitado: 'false' }),
        await pedirRecuento(),
        await cambiar(primero, { habilitado: true }),
        await eliminar(segundo),
        await eliminar(segundo),
        await cambiar(segundo, { habilitado: false }),
        await cambiar('abc', { habilitado: false }),
        await cambiar(primero, { habilitado: false }, otraSala),
        await eliminar(primero, otraSala),
        await crear({ fila: 'A', primero: 1, ultimo: 1 }, otraSala),
        await pedir(pagina, sala),
        await pedir(pagina, sala, { metodo: 'DELETE' }),
      );
      return respuestas;
    }

    const anterior = await pedir(page, rutaNorte);
    const reales = await recorrerEnvios(page, rutaNorte);
    expect(await pedir(page, rutaNorte)).toEqual(anterior);

    const simuladas = await recorrerEnvios(otroDispositivo, formarRuta(NORTE));
    expect(reales.map(({ estado }) => estado)).toEqual([
      201, 201, 409, 409, 400, 400, 400, 200, 204, 204, 400, 200, 204, 204, 404, 404, 404, 404, 404,
      404, 200, 204,
    ]);
    expect(quitarIds(simuladas)).toEqual(quitarIds(reales));
    expect(
      simulada.contar('DELETE /api/administracion/bibliotecas/:id/salas/:idSala/puestos/:idPuesto'),
    ).toBe(3);
    expect(simulada.noPrevistas).toEqual([]);
  });
});
