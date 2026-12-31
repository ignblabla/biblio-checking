import { type Page, expect } from '@playwright/test';
import { type ApiSimulada, type Fallo, test } from './api-simulada.ts';
import { CENTRAL, formarRuta, NORTE } from './catalogo-de-prueba.ts';
import { encabezado } from './cuentas-de-prueba.ts';
import { botonReintentar, estadoPagina, SIN_CONEXION } from './esperas.ts';
import {
  agotarEnvio,
  contenido,
  enviarSinRespuesta,
  esperarPintado,
  migas,
  moverEnHistorial,
  pararReloj,
} from './gestion.ts';

// Cambiar el horario con la API simulada (T-F02-12): lo que se envía, los errores, la casilla, la salida y los envíos cortados.

// Cada test tiene su propia API y su propio navegador: no comparten nada.
test.describe.configure({ mode: 'parallel' });

const CONSULTA_SESION = 'GET /api/auth/get-session';
const CONSULTA_BIBLIOTECA = 'GET /api/administracion/bibliotecas/:id';
const GUARDAR = 'PUT /api/administracion/bibliotecas/:id/horario';

// Textos literales. De spec.md:
const CIERRE_NO_POSTERIOR = 'La hora de cierre debe ser posterior a la de apertura';
const NO_ENCONTRADA = 'Página no encontrada';
// De plan.md (D-F02-21, D-F02-22 y D-F02-24):
const REVISA_LOS_DATOS = 'Revisa los datos marcados';
const HORARIO_GUARDADO = 'Horario guardado';
const ENVIANDO = 'Enviando…';

const RUTA_CENTRAL = formarRuta(CENTRAL);
const RUTA_HORARIO = `${RUTA_CENTRAL}/horario`;
const LABORABLES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes'];
const DIAS = [...LABORABLES, 'sábado', 'domingo'];

const formulario = (page: Page) => contenido(page).locator('form');
/** El grupo de un día. */
const grupo = (page: Page, dia: string) =>
  formulario(page).getByRole('group', { name: new RegExp(`^${dia}$`, 'i') });
const casilla = (page: Page, dia: string) =>
  formulario(page).getByRole('checkbox', { name: `Abre, ${dia}`, exact: true });
// Por su papel: una lista oculta no se encuentra, tampoco con un lector de pantalla.
const apertura = (page: Page, dia: string) =>
  formulario(page).getByRole('combobox', { name: `Hora de apertura, ${dia}`, exact: true });
const cierre = (page: Page, dia: string) =>
  formulario(page).getByRole('combobox', { name: `Hora de cierre, ${dia}`, exact: true });
/** Por su tipo: su texto cambia durante el envío. */
const botonGuardar = (page: Page) => formulario(page).locator('button[type="submit"]');
const estadoFormulario = (page: Page) => formulario(page).getByRole('status');
const resumen = (page: Page) => formulario(page).getByRole('alert');
const enlaceCancelar = (page: Page) => formulario(page).getByRole('link', { name: 'Cancelar' });
const enlaceCambiar = (page: Page) =>
  contenido(page).getByRole('link', { name: 'Cambiar el horario', exact: true });
/** Los valores de los siete días en la página de la biblioteca: antes van la dirección y la zona horaria. */
const leerHorario = async (page: Page) =>
  (await page.getByRole('definition').allInnerTexts()).slice(2);

test.beforeEach(({ api }) => {
  api.tieneSesion = true;
  api.bibliotecas = [CENTRAL, NORTE].map(({ id, nombre }) => ({ id, nombre }));
  api.detalles = [CENTRAL, NORTE];
});

async function abrirHorario(page: Page): Promise<void> {
  await page.goto(RUTA_HORARIO);
  await expect(encabezado(page)).toHaveText('Horario de Central');
  await expect(botonGuardar(page)).toBeVisible();
}

/** Desde la administración, con enlaces: así hay historial al que volver. */
async function llegarAlHorario(page: Page): Promise<void> {
  await page.goto('/administracion');
  await contenido(page).getByRole('link', { name: 'Central' }).click();
  await enlaceCambiar(page).click();
  await expect(encabezado(page)).toHaveText('Horario de Central');
  await expect(botonGuardar(page)).toBeVisible();
}

async function elegir(page: Page, dia: string, desde: string, hasta: string): Promise<void> {
  await apertura(page, dia).selectOption(desde);
  await cierre(page, dia).selectOption(hasta);
}

/** Cuerpos de los envíos, en orden. */
function anotarEnvios(page: Page): unknown[] {
  const cuerpos: unknown[] = [];
  page.on('request', (peticion) => {
    if (peticion.method() === 'PUT') cuerpos.push(peticion.postDataJSON());
  });
  return cuerpos;
}

async function esperarGuardado(page: Page): Promise<void> {
  await expect(estadoPagina(page)).toHaveText(HORARIO_GUARDADO);
  await expect(encabezado(page)).toHaveText('Central');
  await expect(page).toHaveURL(RUTA_CENTRAL);
}

test.describe('RF-F02-06 · Guardar', () => {
  test('CA-F02-06.1: desde los siete días cerrados, de lunes a viernes de 08:00 a 21:00, sábado de 09:00 a 14:00 y domingo cerrado', async ({
    page,
    api,
  }) => {
    api.detalles = [{ ...CENTRAL, horario: [] }];
    const envios = anotarEnvios(page);
    await abrirHorario(page);
    await expect(formulario(page).getByText('Cerrado', { exact: true })).toHaveCount(7);

    for (const dia of LABORABLES) await casilla(page, dia).check();
    await casilla(page, 'sábado').check();
    await elegir(page, 'sábado', '09:00', '14:00');
    await botonGuardar(page).click();

    await esperarGuardado(page);
    expect(await leerHorario(page)).toEqual([
      ...Array<string>(5).fill('De 08:00 a 21:00'),
      'De 09:00 a 14:00',
      'Cerrado',
    ]);
    expect(envios).toEqual([CENTRAL.horario]);
  });

  test('CA-F02-06.1: al desmarcar los siete días se envía una lista vacía, y la biblioteca queda cerrada', async ({
    page,
  }) => {
    const envios = anotarEnvios(page);
    await abrirHorario(page);
    for (const dia of DIAS) await casilla(page, dia).uncheck();
    await botonGuardar(page).click();
    await esperarGuardado(page);
    expect(await leerHorario(page)).toEqual(Array(7).fill('Cerrado'));
    expect(envios).toEqual([[]]);
  });

  test('CA-F02-06.2: si el cierre no es posterior a la apertura lo indica en ese día y en el resumen, con el foco en el primero, y no envía nada', async ({
    page,
    api,
  }) => {
    await abrirHorario(page);
    await elegir(page, 'martes', '10:00', '10:00');
    await botonGuardar(page).click();

    await expect(cierre(page, 'martes')).toBeFocused();
    await expect(cierre(page, 'martes')).toHaveAccessibleDescription(CIERRE_NO_POSTERIOR);
    await expect(cierre(page, 'martes')).toHaveAttribute('aria-invalid', 'true');
    await expect(grupo(page, 'martes').getByText(CIERRE_NO_POSTERIOR)).toBeVisible();
    await expect(resumen(page).getByRole('paragraph')).toHaveText(REVISA_LOS_DATOS);
    await expect(resumen(page).getByRole('listitem')).toHaveText([
      `Martes: ${CIERRE_NO_POSTERIOR}`,
    ]);

    // Con dos días mal, el foco va al primero en el orden de la página.
    await elegir(page, 'lunes', '10:00', '09:30');
    await botonGuardar(page).click();
    await expect(cierre(page, 'lunes')).toBeFocused();
    await expect(resumen(page).getByRole('listitem')).toHaveText([
      `Lunes: ${CIERRE_NO_POSTERIOR}`,
      `Martes: ${CIERRE_NO_POSTERIOR}`,
    ]);
    expect(api.contar(GUARDAR)).toBe(0);

    await cierre(page, 'lunes').selectOption('10:30');
    await cierre(page, 'martes').selectOption('10:30');
    await botonGuardar(page).click();
    await esperarGuardado(page);
    expect((await leerHorario(page)).slice(0, 2)).toEqual(Array(2).fill('De 10:00 a 10:30'));
  });

  for (const ancho of [320, 768, 1280]) {
    test(`CA-F02-06.2: a ${ancho} px, las dos listas de un día siguen en el mismo sitio y con el mismo ancho cuando sale su error`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: ancho, height: 720 });
      await abrirHorario(page);
      const medirListas = async () => {
        const cajas = [];
        for (const lista of [apertura(page, 'martes'), cierre(page, 'martes')]) {
          const caja = await lista.boundingBox();
          cajas.push({ x: caja?.x, ancho: caja?.width });
        }
        return cajas;
      };
      await elegir(page, 'martes', '10:00', '10:00');
      const anteriores = await medirListas();
      expect(anteriores[0]?.ancho).toBeGreaterThan(0);

      await botonGuardar(page).click();
      await expect(grupo(page, 'martes').getByText(CIERRE_NO_POSTERIOR)).toBeVisible();
      expect(await medirListas()).toEqual(anteriores);
    });
  }

  test('CA-F02-06.3: el lunes de 08:00 a 24:00 se guarda y se ve como 24:00', async ({ page }) => {
    await abrirHorario(page);
    await cierre(page, 'lunes').selectOption('24:00');
    await botonGuardar(page).click();
    await esperarGuardado(page);
    expect((await leerHorario(page))[0]).toBe('De 08:00 a 24:00');
  });

  test('CA-F02-06.4: si la API rechaza un día, su mensaje se ve en ese día, con el foco en él y todo lo elegido', async ({
    page,
    api,
  }) => {
    const motivo = 'Las horas van de 30 en 30 minutos';
    api.fallar(GUARDAR, {
      estado: 400,
      codigo: 'DATOS_NO_VALIDOS',
      mensaje: REVISA_LOS_DATOS,
      campos: [{ campo: 'dia-2', mensaje: motivo }],
    });
    await abrirHorario(page);
    await elegir(page, 'martes', '10:30', '12:00');
    await botonGuardar(page).click();
    await expect(cierre(page, 'martes')).toHaveAccessibleDescription(motivo);
    await expect(cierre(page, 'martes')).toBeFocused();
    await expect(resumen(page).getByRole('listitem')).toHaveText([`Martes: ${motivo}`]);
    await expect(apertura(page, 'martes')).toHaveValue('10:30');
    await expect(cierre(page, 'martes')).toHaveValue('12:00');
    await expect(botonGuardar(page)).toHaveText('Guardar horario');
  });
});

test.describe('CA-F02-06.5 · Zona horaria', () => {
  // Seis horas menos que en Madrid, y doce o trece más: allí muchas veces ya es otro día.
  for (const zona of ['America/New_York', 'Pacific/Kiritimati']) {
    test.describe(zona, () => {
      test.use({ timezoneId: zona });

      test(`CA-F02-06.5 (se cambia): desde un ordenador en ${zona}, las horas que se ven y se envían son las de la biblioteca`, async ({
        page,
      }) => {
        const envios = anotarEnvios(page);
        await abrirHorario(page);
        // Control: el navegador está de verdad en otra zona horaria.
        expect(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(
          zona,
        );
        await expect(
          contenido(page).getByText(
            'Las horas son las de la zona horaria de la biblioteca: Europe/Madrid.',
            { exact: true },
          ),
        ).toBeVisible();
        await expect(apertura(page, 'lunes')).toHaveValue('08:00');
        await expect(cierre(page, 'lunes')).toHaveValue('21:00');

        await elegir(page, 'martes', '10:30', '24:00');
        await botonGuardar(page).click();
        await esperarGuardado(page);
        expect(envios).toEqual([
          CENTRAL.horario.map((periodo) =>
            periodo.dia === 2 ? { dia: 2, apertura: '10:30', cierre: '24:00' } : periodo,
          ),
        ]);
        expect((await leerHorario(page))[1]).toBe('De 10:30 a 24:00');
      });
    });
  }
});

test.describe('D-F02-24 · Casilla "Abre"', () => {
  test('D-F02-24: marcar un día cerrado propone de 08:00 a 21:00; desmarcarlo oculta las listas, también al tabulador; al volver a marcarlo, sus horas siguen', async ({
    page,
  }) => {
    await abrirHorario(page);
    const domingo = grupo(page, 'domingo');
    await expect(casilla(page, 'domingo')).not.toBeChecked();
    await expect(domingo.getByText('Cerrado', { exact: true })).toBeVisible();
    await expect(domingo.getByRole('combobox')).toHaveCount(0);

    await casilla(page, 'domingo').focus();
    await page.keyboard.press('Space');
    await expect(casilla(page, 'domingo')).toBeChecked();
    await expect(domingo.getByText('Cerrado', { exact: true })).toHaveCount(0);
    await expect(apertura(page, 'domingo')).toHaveValue('08:00');
    await expect(cierre(page, 'domingo')).toHaveValue('21:00');
    await page.keyboard.press('Tab');
    await expect(apertura(page, 'domingo')).toBeFocused();

    // También con el texto "Abre".
    await elegir(page, 'domingo', '11:00', '13:30');
    await domingo.getByText('Abre', { exact: true }).click();
    await expect(casilla(page, 'domingo')).not.toBeChecked();
    await expect(domingo.getByText('Cerrado', { exact: true })).toBeVisible();
    await expect(domingo.locator('select')).toHaveCount(2);
    for (const lista of await domingo.locator('select').all()) await expect(lista).toBeHidden();
    await casilla(page, 'domingo').focus();
    await page.keyboard.press('Tab');
    await expect(botonGuardar(page)).toBeFocused();

    await casilla(page, 'domingo').check();
    await expect(apertura(page, 'domingo')).toHaveValue('11:00');
    await expect(cierre(page, 'domingo')).toHaveValue('13:30');
  });

  test('D-F02-24: al desmarcar un día con error, su error se oculta y el resumen sigue; el siguiente envío ya no lo comprueba', async ({
    page,
  }) => {
    await abrirHorario(page);
    await elegir(page, 'martes', '10:00', '09:00');
    await botonGuardar(page).click();
    const error = grupo(page, 'martes').getByText(CIERRE_NO_POSTERIOR);
    await expect(error).toBeVisible();

    await casilla(page, 'martes').uncheck();
    await expect(error).toBeHidden();
    await expect(resumen(page).getByRole('listitem')).toHaveCount(1);

    await botonGuardar(page).click();
    await esperarGuardado(page);
    expect((await leerHorario(page))[1]).toBe('Cerrado');
  });

  /** Lo que se ve en una captura de la casilla sin marcar y en otra marcada. */
  async function compararCapturas(page: Page, sinMarcar: Buffer, marcada: Buffer) {
    return page.evaluate(
      async (imagenes) => {
        const [antes, despues] = (await Promise.all(
          imagenes.map(async (base64) => {
            const bytes = Uint8Array.from(atob(base64), (letra) => letra.charCodeAt(0));
            const imagen = await createImageBitmap(new Blob([bytes]));
            const lienzo = new OffscreenCanvas(imagen.width, imagen.height).getContext('2d');
            if (lienzo === null) throw new Error('no se puede leer la captura');
            lienzo.drawImage(imagen, 0, 0);
            const { data } = lienzo.getImageData(0, 0, imagen.width, imagen.height);
            const colores = Array.from({ length: imagen.width * imagen.height }, (_, i) =>
              data.slice(i * 4, i * 4 + 3).join(),
            );
            return { ancho: imagen.width, alto: imagen.height, colores };
          }),
        )) as [Captura, Captura];
        type Captura = { ancho: number; alto: number; colores: string[] };

        const masVisto = (colores: readonly string[]) => {
          const veces = new Map<string, number>();
          for (const color of colores) veces.set(color, (veces.get(color) ?? 0) + 1);
          return [...veces].sort(([, una], [, otra]) => otra - una)[0]?.[0] ?? '0,0,0';
        };
        const calcularLuminancia = (color: string) => {
          const [r = 0, g = 0, b = 0] = color.split(',').map((valor) => {
            const v = Number(valor) / 255;
            return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const calcularContraste = (uno: string, otro: string) => {
          const [clara = 0, oscura = 0] = [uno, otro].map(calcularLuminancia).sort((a, b) => b - a);
          return (clara + 0.05) / (oscura + 0.05);
        };

        // El cuadro: de la primera fila que no es toda del color de la página a la última. La esquina es página.
        const pagina = antes.colores[0] ?? '';
        const filas = Array.from({ length: antes.alto }, (_, y) =>
          antes.colores.slice(y * antes.ancho, (y + 1) * antes.ancho),
        );
        const conCuadro = filas.flatMap((fila, y) =>
          fila.some((color) => color !== pagina) ? [y] : [],
        );
        const borde = filas[conCuadro[0] ?? 0] ?? [];
        const interior = masVisto(antes.colores);
        const cambiados = despues.colores.filter((color, i) => color !== antes.colores[i]);
        return {
          altoCuadro: conCuadro.length,
          anchoCuadro: borde.filter((color) => color !== pagina).length,
          contrasteBorde: calcularContraste(masVisto(borde), pagina),
          /** Parte del cuadro de 24 × 24 que cambia al marcarla. */
          parteMarca: cambiados.length / (24 * 24),
          contrasteMarca: calcularContraste(masVisto(cambiados), interior),
        };
      },
      [sinMarcar.toString('base64'), marcada.toString('base64')],
    );
  }

  for (const forcedColors of ['none', 'active'] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      const colores = forcedColors === 'none' ? 'los colores normales' : 'los colores forzados';
      const tema = colorScheme === 'light' ? 'claro' : 'oscuro';

      test(`D-F02-24: con ${colores} y el sistema en ${tema}, la casilla marcada se distingue por la forma de su marca`, async ({
        page,
      }) => {
        await page.emulateMedia({ forcedColors, colorScheme });
        await abrirHorario(page);
        const lunes = casilla(page, 'lunes');
        // Nativa: sin papeles añadidos.
        expect(await lunes.evaluate((e) => [e.tagName, e.getAttribute('type')])).toEqual([
          'INPUT',
          'checkbox',
        ]);
        await expect(lunes).not.toHaveAttribute('role');

        await expect(lunes).toBeChecked();
        const marcada = await lunes.screenshot({ scale: 'css' });
        await lunes.uncheck();
        await lunes.blur();
        const sinMarcar = await lunes.screenshot({ scale: 'css' });

        const caja = await lunes.boundingBox();
        expect(caja?.height).toBeGreaterThanOrEqual(44);
        const medidas = await compararCapturas(page, sinMarcar, marcada);
        expect(medidas).toMatchObject({ altoCuadro: 24, anchoCuadro: 24 });
        expect(medidas.contrasteBorde).toBeGreaterThanOrEqual(3);
        // Una marca, y no un relleno de color: cambia una parte pequeña del cuadro.
        expect(medidas.parteMarca).toBeGreaterThan(0.05);
        expect(medidas.parteMarca).toBeLessThan(0.4);
        expect(medidas.contrasteMarca).toBeGreaterThanOrEqual(3);
      });
    }
  }
});

test.describe('D-F02-24 · Entrar y salir', () => {
  test('D-F02-24: el enlace de la biblioteca lleva al horario, con sus migas; "Cancelar" vuelve sin preguntar ni guardar', async ({
    page,
    api,
  }) => {
    await page.goto(RUTA_CENTRAL);
    await enlaceCambiar(page).click();
    await expect(page).toHaveURL(RUTA_HORARIO);
    await expect(encabezado(page)).toHaveText('Horario de Central');
    await expect(page).toHaveTitle('Horario de Central · SitioLibre');
    await expect(encabezado(page)).toBeFocused();
    await expect(migas(page).getByRole('listitem')).toHaveText([
      'Administración',
      'Central',
      'Horario',
    ]);

    await elegir(page, 'lunes', '10:00', '12:00');
    await casilla(page, 'martes').uncheck();
    await enlaceCancelar(page).click();
    await expect(encabezado(page)).toHaveText('Central');
    await expect(page).toHaveURL(RUTA_CENTRAL);
    await expect(encabezado(page)).toBeFocused();
    await expect(estadoPagina(page)).toHaveText('');
    expect((await leerHorario(page)).slice(0, 2)).toEqual(Array(2).fill('De 08:00 a 21:00'));
    expect(api.contar(GUARDAR)).toBe(0);

    // Lo elegido se ha descartado.
    await enlaceCambiar(page).click();
    await expect(apertura(page, 'lunes')).toHaveValue('08:00');
    await expect(casilla(page, 'martes')).toBeChecked();
  });

  test('CA-RNF-F02-04.2, D-F02-24: al guardar, el foco pasa al título de la biblioteca y se anuncia "Horario guardado"', async ({
    page,
    api,
  }) => {
    await abrirHorario(page);
    const entregar = api.retener(CONSULTA_BIBLIOTECA);
    await botonGuardar(page).click();
    await expect(encabezado(page)).toHaveText('Biblioteca');
    await expect(encabezado(page)).toBeFocused();
    // La región ya está en la página cuando llega el aviso: por eso se anuncia.
    await expect(estadoPagina(page)).toHaveText('Cargando la biblioteca…');
    const region = await estadoPagina(page).elementHandle();
    entregar();
    await expect(estadoPagina(page)).toHaveText(HORARIO_GUARDADO);
    expect(await estadoPagina(page).evaluate((e, anterior) => e === anterior, region)).toBe(true);
    await expect(encabezado(page)).toBeFocused();
  });

  test('D-F02-24: Atrás no vuelve al formulario, y el aviso no reaparece ni con Atrás ni con Adelante', async ({
    page,
  }) => {
    await llegarAlHorario(page);
    await botonGuardar(page).click();
    await esperarGuardado(page);

    await page.goBack();
    await expect(estadoPagina(page)).toHaveText('');
    await expect(page).toHaveURL(RUTA_CENTRAL);
    await expect(encabezado(page)).toHaveText('Central');
    await page.goBack();
    await expect(encabezado(page)).toHaveText('Administración');
    await page.goForward();
    await page.goForward();
    await expect(page).toHaveURL(RUTA_CENTRAL);
    await expect(encabezado(page)).toHaveText('Central');
    await expect(estadoPagina(page)).toHaveText('');
  });

  test('D-F02-24: el aviso no vuelve al recargar', async ({ page }) => {
    await abrirHorario(page);
    await botonGuardar(page).click();
    await esperarGuardado(page);
    await page.reload();
    await expect(encabezado(page)).toHaveText('Central');
    await expect(estadoPagina(page)).toHaveText('');
  });

  test('D-F02-17, D-F02-24: si se guarda pero la consulta de la biblioteca falla, lo dice con "Reintentar", que repite la consulta y nunca el envío', async ({
    page,
    api,
  }) => {
    await abrirHorario(page);
    await cierre(page, 'lunes').selectOption('24:00');
    api.fallar(CONSULTA_BIBLIOTECA, 'sin_conexion');
    await botonGuardar(page).click();
    await expect(estadoPagina(page)).toHaveText(`${HORARIO_GUARDADO}. ${SIN_CONEXION}`);
    await expect(page).toHaveURL(RUTA_CENTRAL);
    await expect(encabezado(page)).toBeFocused();
    expect(api.contar(CONSULTA_BIBLIOTECA)).toBe(2);

    api.reparar(CONSULTA_BIBLIOTECA);
    await botonReintentar(page).click();
    await esperarGuardado(page);
    expect((await leerHorario(page))[0]).toBe('De 08:00 a 24:00');
    expect(api.contar(CONSULTA_BIBLIOTECA)).toBe(3);
    expect(api.contar(GUARDAR)).toBe(1);
  });

  test('D-F02-24: si la biblioteca ya no está asignada, al guardar se ve "Página no encontrada", con el foco en el título', async ({
    page,
    api,
  }) => {
    await abrirHorario(page);
    api.detalles = [NORTE];
    await botonGuardar(page).click();
    await expect(encabezado(page)).toHaveText(NO_ENCONTRADA);
    await expect(encabezado(page)).toBeFocused();
    await expect(contenido(page).getByText(HORARIO_GUARDADO)).toHaveCount(0);
    await expect(migas(page)).toHaveCount(0);
  });
});

test.describe('CA-RNF-F02-06.1 · Envíos', () => {
  test('CA-RNF-F02-06.1: repetir la acción hace una sola petición', async ({ page, api }) => {
    await abrirHorario(page);
    const entregar = api.retener(GUARDAR);
    await botonGuardar(page).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    await expect.poll(() => api.contar(GUARDAR)).toBe(1);
    await expect(botonGuardar(page)).toHaveText(ENVIANDO);
    await expect(estadoFormulario(page)).toHaveText(ENVIANDO);
    await esperarPintado(page);
    entregar();
    await esperarGuardado(page);
    expect(api.contar(GUARDAR)).toBe(1);
  });

  test('CA-RNF-F02-06.1, D-F02-24: sin respuesta, a los 15 s y no antes muestra el mensaje; sigue todo lo elegido, no se vuelve a pedir nada y se puede reintentar', async ({
    page,
    api,
  }) => {
    await page.clock.install();
    await abrirHorario(page);
    await elegir(page, 'lunes', '10:30', '24:00');
    await casilla(page, 'martes').uncheck();
    await casilla(page, 'domingo').check();
    await pararReloj(page);
    api.retener(GUARDAR);
    await botonGuardar(page).click();
    await agotarEnvio(page, api, GUARDAR);

    // Con el reloj parado no hay fotogramas que esperar: si fuera a pedir algo, le da tiempo.
    await page.clock.runFor(500);
    await expect(resumen(page)).toHaveText(SIN_CONEXION);
    await expect(botonGuardar(page)).toHaveText('Guardar horario');
    await expect(botonGuardar(page)).toBeFocused();
    await expect(apertura(page, 'lunes')).toHaveValue('10:30');
    await expect(cierre(page, 'lunes')).toHaveValue('24:00');
    await expect(casilla(page, 'martes')).not.toBeChecked();
    await expect(casilla(page, 'domingo')).toBeChecked();
    // La única consulta es la de abrir la página.
    expect(api.contar(CONSULTA_BIBLIOTECA)).toBe(1);

    await page.clock.resume();
    api.retener(GUARDAR)();
    await botonGuardar(page).click();
    await esperarGuardado(page);
    expect(await leerHorario(page)).toEqual([
      'De 10:30 a 24:00',
      'Cerrado',
      ...Array<string>(3).fill('De 08:00 a 21:00'),
      'De 09:00 a 14:00',
      'De 08:00 a 21:00',
    ]);
    expect(api.contar(GUARDAR)).toBe(2);
  });

  const SALIDAS: readonly {
    caso: string;
    esCortado: boolean;
    salir: (page: Page) => Promise<void>;
  }[] = [
    { caso: 'con "Cancelar"', esCortado: false, salir: (page) => enlaceCancelar(page).click() },
    { caso: 'con Atrás', esCortado: false, salir: (page) => moverEnHistorial(page, -1) },
    {
      caso: 'con "Cancelar", y el envío se corta',
      esCortado: true,
      salir: (page) => enlaceCancelar(page).click(),
    },
  ];

  for (const { caso, esCortado, salir } of SALIDAS) {
    test(`D-F02-22, D-F02-24: salir durante un envío ${caso}: su respuesta no navega, no avisa y no anula la consulta de la biblioteca`, async ({
      page,
      api,
    }) => {
      await llegarAlHorario(page);
      if (esCortado) api.fallar(GUARDAR, 'sin_conexion');
      const responder = await enviarSinRespuesta(page, api, GUARDAR, () =>
        botonGuardar(page).focus(),
      );

      const entregarConsulta = api.retener(CONSULTA_BIBLIOTECA);
      const anteriores = api.contar(CONSULTA_BIBLIOTECA);
      await salir(page);
      await expect.poll(() => api.contar(CONSULTA_BIBLIOTECA)).toBe(anteriores + 1);
      await responder();
      await expect(estadoPagina(page)).toHaveText('Cargando la biblioteca…');
      entregarConsulta();

      await expect(encabezado(page)).toHaveText('Central');
      await expect(page).toHaveURL(RUTA_CENTRAL);
      await expect(estadoPagina(page)).toHaveText('');
      expect(api.contar(CONSULTA_BIBLIOTECA)).toBe(anteriores + 1);

      // El aviso tampoco queda guardado para la página siguiente.
      await migas(page).getByRole('link', { name: 'Administración' }).click();
      await contenido(page).getByRole('link', { name: 'Central' }).click();
      await expect(encabezado(page)).toHaveText('Central');
      await expect(estadoPagina(page)).toHaveText('');
    });
  }

  const RECHAZOS: readonly {
    caso: string;
    fallo: Fallo;
    cambiar: (api: ApiSimulada) => void;
    esperado: string;
  }[] = [
    {
      caso: 'un 401 porque la sesión ha caducado pide iniciarla',
      fallo: { estado: 401, codigo: 'NO_AUTENTICADO', mensaje: 'Inicia sesión para continuar' },
      cambiar: (api) => {
        api.tieneSesion = false;
      },
      esperado: 'Iniciar sesión',
    },
    {
      caso: 'un 403 porque el rol ha cambiado indica que no tiene permiso',
      fallo: { estado: 403, codigo: 'PROHIBIDO', mensaje: 'No tienes permiso para acceder' },
      cambiar: (api) => {
        api.usuario.rol = 'estudiante';
      },
      esperado: 'No tienes permiso',
    },
  ];

  for (const { caso, fallo, cambiar, esperado } of RECHAZOS) {
    test(`D-F02-21: al guardar, ${caso}, con el foco en el título y una sola consulta más de la sesión`, async ({
      page,
      api,
    }) => {
      await abrirHorario(page);
      expect(api.contar(CONSULTA_SESION)).toBe(1);
      api.fallar(GUARDAR, fallo);
      cambiar(api);
      await botonGuardar(page).click();
      await expect(encabezado(page)).toHaveText(esperado);
      await expect(encabezado(page)).toBeFocused();
      await expect(formulario(page).getByRole('group')).toHaveCount(0);
      expect(api.contar(GUARDAR)).toBe(1);
      expect(api.contar(CONSULTA_SESION)).toBe(2);
    });
  }
});
