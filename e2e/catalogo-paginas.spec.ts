import { type Locator, type Page, expect } from '@playwright/test';
import { type ApiSimulada, type Fallo, test, USUARIO } from './api-simulada.ts';
import {
  CENTRAL,
  formarRuta,
  NORTE,
  SALA_LARGA,
  SALA_LECTURA,
  SALA_SILENCIOSA,
} from './catalogo-de-prueba.ts';
import { encabezado, enlaceAdministracion, navegacion } from './cuentas-de-prueba.ts';
import {
  abrirConRelojParado,
  botonReintentar,
  comprobarLimite,
  comprobarReintentos,
  esperarPeticiones,
  estado,
  estadoPagina,
  SIN_CONEXION,
} from './esperas.ts';

// Páginas de biblioteca, de su horario y de sala con la API simulada: esperas, fallos, sesión, foco y aspecto (D-F02-12,
// D-F02-13, D-F02-21, D-F02-24).

const CONSULTA_SESION = 'GET /api/auth/get-session';
const CONSULTA_BIBLIOTECA = 'GET /api/administracion/bibliotecas/:id';
const CONSULTA_SALA = 'GET /api/administracion/bibliotecas/:id/salas/:idSala';

const ID_AJENO = '5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7aff';
const NO_ENCONTRADA = 'Página no encontrada';

const contenido = (page: Page) => page.getByRole('main');
const migas = (page: Page) => page.getByRole('navigation', { name: 'Ruta de navegación' });
const enlace = (lugar: Locator, nombre: string) =>
  lugar.getByRole('link', { name: nombre, exact: true });

function prepararCatalogo(api: ApiSimulada): void {
  api.tieneSesion = true;
  api.bibliotecas = [CENTRAL, NORTE].map(({ id, nombre }) => ({ id, nombre }));
  api.detalles = [CENTRAL, NORTE];
  api.salas = [SALA_LECTURA, SALA_SILENCIOSA];
}

test.beforeEach(({ api }) => {
  prepararCatalogo(api);
});

const formarRutaHorario = (biblioteca: { id: string }) => `${formarRuta(biblioteca)}/horario`;

const PAGINAS = [
  {
    nombre: 'biblioteca',
    ruta: formarRuta(CENTRAL),
    rutaAjena: formarRuta({ id: ID_AJENO }),
    rutasMalEscritas: [formarRuta({ id: 'abc' }), formarRuta({ id: 'a'.repeat(101) })],
    operacion: CONSULTA_BIBLIOTECA,
    provisional: 'Biblioteca',
    cargando: 'Cargando la biblioteca…',
    titulo: 'Central',
    dato: 'Calle del Marcapáginas, 12, Madrid',
  },
  {
    nombre: 'horario',
    ruta: formarRutaHorario(CENTRAL),
    rutaAjena: formarRutaHorario({ id: ID_AJENO }),
    rutasMalEscritas: [
      formarRutaHorario({ id: 'abc' }),
      formarRutaHorario({ id: 'a'.repeat(101) }),
    ],
    operacion: CONSULTA_BIBLIOTECA,
    provisional: 'Horario',
    cargando: 'Cargando el horario…',
    titulo: 'Horario de Central',
    dato: 'Las horas son las de la zona horaria de la biblioteca: Europe/Madrid.',
  },
  {
    nombre: 'sala',
    ruta: formarRuta(CENTRAL, SALA_LECTURA),
    rutaAjena: formarRuta(CENTRAL, { id: ID_AJENO }),
    rutasMalEscritas: [
      formarRuta(CENTRAL, { id: 'abc' }),
      formarRuta(CENTRAL, { id: 'a'.repeat(101) }),
      formarRuta({ id: 'abc' }, SALA_LECTURA),
    ],
    operacion: CONSULTA_SALA,
    provisional: 'Sala',
    cargando: 'Cargando la sala…',
    titulo: 'Sala de lectura',
    dato: 'A-01',
  },
] as const;

/** Dato que solo está en la página con su contenido. */
const buscarDato = (page: Page, dato: string) => contenido(page).getByText(dato, { exact: true });

for (const pagina of PAGINAS) {
  const { nombre, ruta, operacion, provisional, cargando, titulo, dato } = pagina;

  test.describe(`Página de ${nombre} · Estados`, () => {
    test(`CA-F02-01.4: ${nombre}: ajena, inexistente o con el id mal escrito se ve igual que una dirección que no existe`, async ({
      page,
      api,
    }) => {
      await page.goto('/no-existe');
      await expect(encabezado(page)).toHaveText(NO_ENCONTRADA);
      await expect(enlaceAdministracion(page)).toBeVisible();
      const referencia = await contenido(page).innerText();

      const comprobarIgual = async (direccion: string) => {
        await page.goto(direccion);
        await expect(encabezado(page), direccion).toHaveText(NO_ENCONTRADA);
        await expect(page).toHaveTitle(`${NO_ENCONTRADA} · SitioLibre`);
        await expect(enlace(contenido(page), 'Ir a la página de inicio')).toBeVisible();
        expect(await contenido(page).innerText()).toBe(referencia);
        await expect(botonReintentar(page)).toHaveCount(0);
        await expect(migas(page)).toHaveCount(0);
      };

      await comprobarIgual(pagina.rutaAjena);
      expect(api.contar(operacion)).toBe(1);
      for (const direccion of pagina.rutasMalEscritas) await comprobarIgual(direccion);
      // Los ids mal escritos no se piden.
      expect(api.contar(operacion)).toBe(1);

      // Control: con el recurso correcto, las migas están.
      await page.goto(ruta);
      await expect(encabezado(page)).toHaveText(titulo);
      await expect(migas(page)).toBeVisible();
    });

    test(`CA-F02-01.5: ${nombre}: sin respuesta, a los 6 s y no antes muestra el mensaje y "Reintentar", que conserva el foco hasta que llegan los datos`, async ({
      page,
      api,
    }) => {
      const entregar = api.retener(operacion);
      await abrirConRelojParado(page, ruta);
      await esperarPeticiones(page, api, operacion, 1);
      await expect(estado(page)).toHaveText(cargando);
      await expect(encabezado(page)).toHaveText(provisional);
      await expect(botonReintentar(page)).toHaveCount(0);

      await comprobarLimite(page, cargando);
      await expect(encabezado(page)).toHaveText(provisional);
      await expect(buscarDato(page, dato)).toHaveCount(0);
      await comprobarReintentos(page, api, operacion, { textoEspera: cargando, entregar });

      await expect(encabezado(page)).toHaveText(titulo);
      await expect(buscarDato(page, dato)).toBeVisible();
      await expect(estadoPagina(page)).toHaveText('');
    });

    test(`CA-F02-01.5: ${nombre}: con un 500 muestra el mensaje sin esperar, y no "Página no encontrada"`, async ({
      page,
      api,
    }) => {
      api.fallar(operacion, {
        estado: 500,
        codigo: 'ERROR_INTERNO',
        mensaje: 'Error interno del servidor',
      });
      await page.goto(ruta);
      await expect(estado(page)).toHaveText(SIN_CONEXION);
      await expect(encabezado(page)).toHaveText(provisional);

      api.reparar(operacion);
      await botonReintentar(page).click();
      await expect(encabezado(page)).toHaveText(titulo);
    });
  });

  test.describe(`Página de ${nombre} · Sesión y permiso`, () => {
    test(`CA-F01-05.2: ${nombre}: un estudiante no tiene permiso, y no se pide nada`, async ({
      page,
      api,
    }) => {
      api.usuario.rol = 'estudiante';
      await page.goto(ruta, { waitUntil: 'networkidle' });
      await expect(encabezado(page)).toHaveText('No tienes permiso');
      await expect(migas(page)).toHaveCount(0);
      expect(api.contar(operacion)).toBe(0);

      // Control: con un administrador, la misma dirección sí lo pide.
      api.usuario.rol = 'administrador';
      await page.goto(ruta);
      await expect(encabezado(page)).toHaveText(titulo);
      expect(api.contar(operacion)).toBe(1);
    });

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
      test(`D-F02-21: ${nombre}: ${caso}, con una sola consulta más de la sesión`, async ({
        page,
        api,
      }) => {
        const entregar = api.retener(operacion);
        api.fallar(operacion, fallo);
        await page.goto(ruta);
        await expect(estado(page)).toHaveText(cargando);
        expect(api.contar(CONSULTA_SESION)).toBe(1);
        cambiar(api);
        entregar();

        await expect(encabezado(page)).toHaveText(esperado);
        await expect(buscarDato(page, dato)).toHaveCount(0);
        expect(api.contar(operacion)).toBe(1);
        expect(api.contar(CONSULTA_SESION)).toBe(2);
      });
    }

    test(`CA-F01-05.4: ${nombre}: tras iniciar sesión, vuelve a la página pedida`, async ({
      page,
      api,
    }) => {
      api.tieneSesion = false;
      await page.goto(ruta);
      await expect(encabezado(page)).toHaveText('Iniciar sesión');
      await page.getByLabel('Email').fill(USUARIO.email);
      await page.getByLabel('Contraseña').fill('una clave de prueba');
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();
      await expect(encabezado(page)).toHaveText(titulo);
      await expect(page).toHaveURL(ruta);
    });
  });

  test.describe(`Página de ${nombre} · Título y foco`, () => {
    /** Llega a la página con un enlace, con la respuesta retenida. */
    async function llegarConEnlace(page: Page, api: ApiSimulada): Promise<() => void> {
      await page.goto(nombre === 'biblioteca' ? '/administracion' : formarRuta(CENTRAL));
      const enlacePagina = enlace(
        contenido(page),
        nombre === 'horario' ? 'Cambiar el horario' : titulo,
      );
      // Con la página anterior ya cargada: la del horario pide lo mismo, y se retendría su consulta.
      await expect(enlacePagina).toBeVisible();
      const entregar = api.retener(operacion);
      await enlacePagina.click();
      await expect(encabezado(page)).toHaveText(provisional);
      await expect(page).toHaveTitle(`${provisional} · SitioLibre`);
      await expect(encabezado(page)).toBeFocused();
      return entregar;
    }

    test(`D-F02-12: ${nombre}: al llegar los datos cambian el título y la pestaña, y el foco sigue en el mismo encabezado`, async ({
      page,
      api,
    }) => {
      const entregar = await llegarConEnlace(page, api);
      const inicial = await encabezado(page).elementHandle();

      entregar();
      await expect(encabezado(page)).toHaveText(titulo);
      await expect(page).toHaveTitle(`${titulo} · SitioLibre`);
      await expect(encabezado(page)).toBeFocused();
      expect(await encabezado(page).evaluate((h1, anterior) => h1 === anterior, inicial)).toBe(
        true,
      );
    });

    test(`D-F02-12: ${nombre}: si el usuario ha movido el foco mientras cargaba, los datos no se lo quitan`, async ({
      page,
      api,
    }) => {
      const entregar = await llegarConEnlace(page, api);
      const ultimo = migas(page).getByRole('link').last();
      await ultimo.focus();

      entregar();
      await expect(page).toHaveTitle(`${titulo} · SitioLibre`);
      await expect(ultimo).toBeFocused();
    });
  });
}

test.describe('CA-F02-01.1 · Nunca se ven datos de otra página', () => {
  /** Retrocede dos páginas de una vez: la intermedia no llega a pintarse, y las otras dos comparten componente. */
  async function volverDos(page: Page): Promise<void> {
    await page.evaluate(() => history.go(-2));
  }

  test('CA-F02-01.1: de Norte a Central con Atrás, mientras carga no queda nada de Norte', async ({
    page,
    api,
  }) => {
    await page.goto('/administracion');
    await enlace(contenido(page), 'Central').click();
    await expect(encabezado(page)).toHaveText('Central');
    await enlace(migas(page), 'Administración').click();
    await expect(encabezado(page)).toHaveText('Administración');
    await enlace(contenido(page), 'Norte').click();
    await expect(encabezado(page)).toHaveText('Norte');
    // Control: el dato que después no debe verse.
    await expect(buscarDato(page, NORTE.direccion)).toBeVisible();

    // Cada cambio del contenido desde ahora, también los que duran un instante.
    await page.evaluate(() => {
      const vistos: string[] = [];
      Object.assign(window, { vistos });
      new MutationObserver(() => {
        const texto = document.querySelector('main')?.innerText ?? '';
        vistos.push(`${location.pathname} ${texto}`);
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    const entregar = api.retener(CONSULTA_BIBLIOTECA);
    await volverDos(page);
    await expect(page).toHaveURL(formarRuta(CENTRAL));
    await expect(estado(page)).toHaveText('Cargando la biblioteca…');
    await expect(encabezado(page)).toHaveText('Biblioteca');
    await expect(encabezado(page)).toBeFocused();

    entregar();
    await expect(encabezado(page)).toHaveText('Central');
    const vistos = await page.evaluate(() => (window as unknown as { vistos: string[] }).vistos);
    const enCentral = vistos.filter((texto) => texto.startsWith(formarRuta(CENTRAL)));
    expect(enCentral.length).toBeGreaterThan(0);
    expect(enCentral.filter((texto) => texto.includes('Norte'))).toEqual([]);
  });

  test('CA-F02-01.1: una respuesta que llega tarde no sustituye a la biblioteca actual', async ({
    page,
    api,
  }) => {
    await page.goto(formarRuta(CENTRAL));
    await expect(encabezado(page)).toHaveText('Central');
    await enlace(migas(page), 'Administración').click();
    await expect(encabezado(page)).toHaveText('Administración');
    const entregarNorte = api.retener(CONSULTA_BIBLIOTECA);
    await enlace(contenido(page), 'Norte').click();
    await expect.poll(() => api.contar(CONSULTA_BIBLIOTECA)).toBe(2);
    const entregarCentral = api.retener(CONSULTA_BIBLIOTECA);
    await volverDos(page);
    await expect.poll(() => api.contar(CONSULTA_BIBLIOTECA)).toBe(3);

    entregarCentral();
    await expect(encabezado(page)).toHaveText('Central');
    const recibida = page.waitForResponse((respuesta) => respuesta.url().endsWith(NORTE.id));
    entregarNorte();
    await (await recibida).finished();
    // Dos fotogramas: si la respuesta fuera a cambiar algo, ya estaría pintado.
    await page.evaluate(
      () => new Promise((resolver) => requestAnimationFrame(() => requestAnimationFrame(resolver))),
    );
    await expect(encabezado(page)).toHaveText('Central');
    await expect(buscarDato(page, CENTRAL.direccion)).toBeVisible();
  });

  test('CA-F02-04.1: de una sala a otra con Atrás, mientras carga no queda nada de la anterior', async ({
    page,
    api,
  }) => {
    await page.goto(formarRuta(CENTRAL));
    await enlace(contenido(page), 'Sala de lectura').click();
    await expect(encabezado(page)).toHaveText('Sala de lectura');
    await enlace(migas(page), 'Central').click();
    await expect(encabezado(page)).toHaveText('Central');
    await enlace(contenido(page), 'Sala silenciosa').click();
    await expect(encabezado(page)).toHaveText('Sala silenciosa');
    await expect(buscarDato(page, 'A-03 Deshabilitado')).toBeVisible();

    const entregar = api.retener(CONSULTA_SALA);
    await volverDos(page);
    await expect(page).toHaveURL(formarRuta(CENTRAL, SALA_LECTURA));
    await expect(encabezado(page)).toHaveText('Sala');
    await expect(estado(page)).toHaveText('Cargando la sala…');
    await expect(contenido(page).locator('section')).toHaveCount(0);
    await expect(migas(page).getByRole('listitem')).toHaveText([
      'Administración',
      'Biblioteca',
      'Sala',
    ]);

    entregar();
    await expect(encabezado(page)).toHaveText('Sala de lectura');
    await expect(buscarDato(page, 'B-07 Deshabilitado')).toBeVisible();
  });

  test('D-F02-21: si en otra pestaña entra otro administrador, se vuelve a pedir y no queda nada de lo anterior', async ({
    page,
    api,
  }) => {
    await page.goto(formarRuta(CENTRAL));
    await expect(encabezado(page)).toHaveText('Central');

    const entregar = api.retener(CONSULTA_BIBLIOTECA);
    api.usuario = { ...USUARIO, id: 'u2', email: 'javier@ejemplo.es', name: 'Javier Ruiz' };
    api.detalles = [];
    // Aviso que envía el cliente de Better Auth desde otra pestaña: repite la consulta de la sesión.
    await page.evaluate(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'better-auth.message',
          newValue: JSON.stringify({ event: 'session', data: { trigger: 'signout' } }),
        }),
      );
    });
    await expect(navegacion(page).getByText('Javier Ruiz', { exact: true })).toBeVisible();
    await expect(encabezado(page)).toHaveText('Biblioteca');
    await expect(buscarDato(page, CENTRAL.direccion)).toHaveCount(0);

    entregar();
    await expect(encabezado(page)).toHaveText(NO_ENCONTRADA);
    expect(api.contar(CONSULTA_BIBLIOTECA)).toBe(2);
  });
});

test.describe('D-F02-12 y D-F02-21 · Migas', () => {
  test('D-F02-12: en una sala, llevan a su biblioteca y a la administración, que no es la página actual', async ({
    page,
  }) => {
    await page.goto(formarRuta(CENTRAL, SALA_LECTURA));
    await expect(encabezado(page)).toHaveText('Sala de lectura');
    const elementos = migas(page).getByRole('listitem');
    await expect(elementos).toHaveText(['Administración', 'Central', 'Sala de lectura']);
    // La página actual es solo la última miga, y no es un enlace.
    await expect(page.locator('[aria-current]')).toHaveCount(1);
    await expect(migas(page).locator('[aria-current="page"]')).toHaveText('Sala de lectura');
    await expect(migas(page).getByRole('link')).toHaveText(['Administración', 'Central']);

    await enlace(migas(page), 'Central').click();
    await expect(encabezado(page)).toHaveText('Central');
    await expect(page).toHaveURL(formarRuta(CENTRAL));
    await expect(elementos).toHaveText(['Administración', 'Central']);

    await enlace(migas(page), 'Administración').click();
    await expect(encabezado(page)).toHaveText('Administración');
    // Control: en la administración, la cabecera sí la marca.
    await expect(enlaceAdministracion(page)).toHaveAttribute('aria-current', 'page');
    await expect(migas(page)).toHaveCount(0);
  });

  test('RNF-F10-05: a 320 px, los enlaces de las migas miden al menos 44 px de alto', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(formarRuta(CENTRAL, SALA_LECTURA));
    await expect(encabezado(page)).toHaveText('Sala de lectura');
    const altos = await migas(page)
      .getByRole('link')
      .evaluateAll((enlaces) => enlaces.map((e) => e.getBoundingClientRect().height));
    expect(altos).toHaveLength(2);
    for (const alto of altos) expect(alto).toBeGreaterThanOrEqual(44);
  });
});

test.describe('CA-F02-06.5 · Zona horaria', () => {
  test.use({ timezoneId: 'America/New_York' });

  test('CA-F02-06.5 (se muestra): desde un ordenador en otra zona horaria, se leen las horas y la zona horaria de la biblioteca', async ({
    page,
  }) => {
    await page.goto(formarRuta(CENTRAL));
    await expect(encabezado(page)).toHaveText('Central');
    // Control: el navegador está de verdad en otra zona horaria.
    expect(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(
      'America/New_York',
    );
    const valores = page.getByRole('definition');
    await expect(valores.nth(1)).toHaveText('Europe/Madrid');
    await expect(valores.nth(2)).toHaveText('De 08:00 a 21:00');
  });
});

test.describe('CA-F02-07.4 y CA-F02-07.5 · Aviso de la demo', () => {
  test('CA-F02-07.4, CA-F02-07.5: el aviso aparece en la demo y no fuera de ella, en las tres páginas', async ({
    page,
    api,
  }) => {
    const aviso = contenido(page).getByText(
      'Esta es una demo: el catálogo se restablece solo, como mucho una hora después de un cambio.',
      { exact: true },
    );
    for (const esDemo of [true, false]) {
      api.detalles = [{ ...CENTRAL, esDemo }];
      api.salas = [{ ...SALA_LECTURA, esDemo }];
      for (const { ruta, titulo } of PAGINAS) {
        await page.goto(ruta);
        await expect(encabezado(page)).toHaveText(titulo);
        await expect(aviso).toHaveCount(esDemo ? 1 : 0);
      }
    }
  });
});

test.describe('D-F02-13 · Puestos', () => {
  const tejuelo = (page: Page, texto: string) =>
    contenido(page).getByRole('listitem').getByRole('button', { name: texto, exact: true });
  const leerBorde = (elemento: Locator) =>
    elemento.evaluate((e) => {
      const { borderTopStyle, borderRightStyle, borderBottomStyle, borderLeftStyle } =
        getComputedStyle(e);
      return [borderTopStyle, borderRightStyle, borderBottomStyle, borderLeftStyle];
    });

  test('D-F02-13: un puesto deshabilitado se distingue por su texto y por su borde discontinuo, y todos son botones con su nombre', async ({
    page,
  }) => {
    await page.goto(formarRuta(CENTRAL, SALA_LECTURA));
    await expect(encabezado(page)).toHaveText('Sala de lectura');
    const deshabilitado = contenido(page)
      .getByRole('listitem')
      .filter({ hasText: 'Deshabilitado' });
    await expect(deshabilitado).toHaveText(['B-07 Deshabilitado']);
    // El texto es parte del nombre del botón: también lo dice el lector de pantalla.
    await expect(deshabilitado.getByRole('button')).toHaveAccessibleName('B-07 Deshabilitado');
    expect(await leerBorde(deshabilitado.getByRole('button'))).toEqual(Array(4).fill('dashed'));
    expect(await leerBorde(tejuelo(page, 'B-08'))).toEqual(Array(4).fill('solid'));
    // Sin las migas, que también son una lista.
    const puestos = contenido(page).locator('section').getByRole('listitem');
    await expect(puestos).toHaveCount(32);
    await expect(puestos.getByRole('button')).toHaveCount(32);
    for (const boton of await puestos.getByRole('button').all()) {
      await expect(boton).toHaveAccessibleName(/^[A-C]-\d\d( Deshabilitado)?$/);
    }
  });

  test('CA-RNF-F02-05.1 (sala): a 320 px, dos filas de 30 puestos se ven enteras, sin desplazamiento horizontal', async ({
    page,
    api,
  }) => {
    api.salas = [SALA_LARGA];
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(formarRuta(CENTRAL, SALA_LARGA));
    const puestos = contenido(page).locator('section').getByRole('listitem');
    await expect(puestos).toHaveCount(60);
    const cajas = await puestos.evaluateAll((elementos) =>
      elementos.map((e) => {
        const { left, right } = e.getBoundingClientRect();
        return { left, right };
      }),
    );
    expect(cajas.filter(({ left, right }) => left < 0 || right > 320)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  });

  for (const { ancho, posicion } of [
    { ancho: 320, posicion: 'encima' },
    { ancho: 1280, posicion: 'a la izquierda' },
  ]) {
    test(`D-F02-21: a ${ancho} px, el nombre de la fila está ${posicion} de sus puestos`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: ancho, height: 720 });
      await page.goto(formarRuta(CENTRAL, SALA_LECTURA));
      const nombre = await page.getByRole('heading', { name: 'Fila A' }).boundingBox();
      const puesto = await tejuelo(page, 'A-01').boundingBox();
      if (nombre === null || puesto === null) throw new Error('no se ve la fila');
      if (posicion === 'encima') {
        expect(nombre.y + nombre.height).toBeLessThanOrEqual(puesto.y);
        expect(nombre.x).toBe(puesto.x);
      } else {
        expect(puesto.x).toBeGreaterThan(nombre.x + 50);
        expect(nombre.y).toBeLessThan(puesto.y + puesto.height);
        expect(nombre.y + nombre.height).toBeGreaterThan(puesto.y);
      }
    });
  }
});
