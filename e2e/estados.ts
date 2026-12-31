import { type Page, expect } from '@playwright/test';
import { type ApiSimulada, type Operacion, USUARIO } from './api-simulada.ts';
import {
  CENTRAL,
  CENTRAL_LARGA,
  formarRuta,
  NOMBRE_LARGO,
  SALA_LARGA,
  SALA_LECTURA,
  SALA_SILENCIOSA,
} from './catalogo-de-prueba.ts';
import { biblioteca, botonCierre, encabezado, enlaceInicioSesion } from './cuentas-de-prueba.ts';
import { estadoPagina } from './esperas.ts';
import { cuadro, esperarCuadroListo } from './gestion.ts';

// Páginas y estados de la web con la API simulada, comunes a accesibilidad.spec.ts y estilo-paginas.spec.ts.

// Textos literales. De spec.md:
const COMPROBANDO = 'Comprobando la sesión…';
const SIN_CONEXION = 'No se puede conectar con el servidor';
const CREDENCIALES_INCORRECTAS = 'Email o contraseña incorrectos';
const CUENTA_DEMO = 'Las cuentas de demo no se pueden modificar';
const CLAVE_CAMBIADA = 'Contraseña cambiada. Se ha cerrado la sesión en tus otros dispositivos';
const SIN_BIBLIOTECAS = 'No tienes bibliotecas asignadas';
// De plan.md (D-F01-12 y §5): la spec no los fija.
const REINTENTAR = 'Reintentar';
const REVISA_LOS_DATOS = 'Revisa los datos marcados';
// De la web actual: no los fijan ni la spec ni el plan.
const NOMBRE_GUARDADO = 'Nombre guardado';
const CUENTAS_DEMO = 'Cuentas de demo';
// De la spec y del plan de F02 (D-F02-21):
const NO_ENCONTRADA = 'Página no encontrada';
const DIRECCION_INEXISTENTE = 'La dirección que has abierto no existe.';
const SIN_SALAS = 'Esta biblioteca no tiene salas';
const SIN_PUESTOS = 'Esta sala no tiene puestos';
const CARGANDO_BIBLIOTECA = 'Cargando la biblioteca…';
const CARGANDO_SALA = 'Cargando la sala…';
// De la spec y del plan de F02 (D-F02-14, D-F02-15, D-F02-17 y D-F02-22):
const SALA_REPETIDA = 'Ya existe una sala con ese nombre en esta biblioteca';
const LIMITE_SALAS = 'Una biblioteca admite 50 salas como máximo';
const SALA_CREADA = 'Sala creada';
const SALA_ELIMINADA = 'Sala eliminada';
const YA_NO_EXISTE = 'Ya no existe';
// Del plan de F02 (D-F02-23 y §5):
const PUESTOS_CREADOS = 'Puestos añadidos';
const PUESTOS_REPETIDOS = 'Ya existen estos puestos: A-01, A-02, A-03, A-04, A-05 y 1 más';
// Del plan de F02 (D-F02-21 y D-F02-24):
const CARGANDO_HORARIO = 'Cargando el horario…';
const HORARIO_GUARDADO = 'Horario guardado';

export const CLAVE = 'una clave de prueba';

const campo = (page: Page, etiqueta: string) => page.getByLabel(etiqueta, { exact: true });
const camposErroneos = (page: Page) =>
  page.locator('input[aria-invalid="true"], select[aria-invalid="true"]');
const pulsar = (page: Page, nombre: string) =>
  page.getByRole('main').getByRole('button', { name: nombre, exact: true }).click();

async function rellenar(page: Page, valores: Record<string, string>): Promise<void> {
  for (const [etiqueta, valor] of Object.entries(valores)) await campo(page, etiqueta).fill(valor);
}

// --- Preparación de la API: qué usuario hay y qué responde ------------------------------------------------------------

const sinSesion = () => {};

const conSesion = (api: ApiSimulada) => {
  api.tieneSesion = true;
};

const comoEstudiante = (api: ApiSimulada) => {
  api.tieneSesion = true;
  api.usuario.rol = 'estudiante';
};

const conBibliotecas = (api: ApiSimulada) => {
  api.tieneSesion = true;
  api.bibliotecas = [
    { id: '5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7a01', nombre: 'Central' },
    { id: '5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7a02', nombre: 'Norte' },
  ];
};

const sinConsultaSesion = (api: ApiSimulada) =>
  api.fallar('GET /api/auth/get-session', 'sin_conexion');

const sinConsultaBibliotecas = (api: ApiSimulada) => {
  api.tieneSesion = true;
  api.fallar('GET /api/administracion/bibliotecas', 'sin_conexion');
};

const RUTA_CENTRAL = formarRuta(CENTRAL);
const RUTA_HORARIO = `${RUTA_CENTRAL}/horario`;
const RUTA_SALA = formarRuta(CENTRAL, SALA_LARGA);
const CONSULTA_BIBLIOTECA = 'GET /api/administracion/bibliotecas/:id';
const CONSULTA_SALA = 'GET /api/administracion/bibliotecas/:id/salas/:idSala';

/** Con los nombres más largos y dos filas de 30 puestos: lo que más ocupa. */
const conCatalogo = (api: ApiSimulada) => {
  api.tieneSesion = true;
  api.detalles = [CENTRAL_LARGA];
  api.salas = [SALA_LARGA];
};

/** La misma sala con seis puestos, y el A-03 deshabilitado: para lo que no depende de cuántos haya. */
const conSalaCorta = (api: ApiSimulada) => {
  api.tieneSesion = true;
  api.detalles = [CENTRAL];
  api.salas = [{ ...SALA_LECTURA, puestos: SALA_SILENCIOSA.puestos.slice(0, 6) }];
};

const conCatalogoVacio = (api: ApiSimulada) => {
  api.tieneSesion = true;
  api.detalles = [{ ...CENTRAL, horario: [], salas: [] }];
  api.salas = [{ ...SALA_LARGA, puestos: [] }];
};

const conConsultaRetenida = (operacion: Operacion) => (api: ApiSimulada) => {
  conCatalogo(api);
  api.retener(operacion);
};

const sinConsulta = (operacion: Operacion) => (api: ApiSimulada) => {
  conCatalogo(api);
  api.fallar(operacion, 'sin_conexion');
};

const conMaximoDeSalas = (api: ApiSimulada) => {
  conCatalogo(api);
  api.fallar('POST /api/administracion/bibliotecas/:id/salas', {
    estado: 409,
    codigo: 'LIMITE_SALAS',
    mensaje: LIMITE_SALAS,
  });
};

const conSalaEliminadaPorOtro = (api: ApiSimulada) => {
  conCatalogo(api);
  api.fallar('PATCH /api/administracion/bibliotecas/:id/salas/:idSala', {
    estado: 404,
    codigo: 'NO_ENCONTRADO',
    mensaje: 'Recurso no encontrado',
  });
};

// --- Acciones sobre las salas -----------------------------------------------------------------------------------------

const crearSala = (nombre: string) => async (page: Page) => {
  await rellenar(page, { Nombre: nombre });
  await pulsar(page, 'Crear sala');
};

/** Crea la sala, pero sus datos ya no se pueden volver a pedir. */
async function crearSalaSinConsulta(page: Page): Promise<void> {
  await expect(page.getByRole('link', { name: NOMBRE_LARGO })).toBeVisible();
  // Prevalece sobre la API simulada, y solo para la consulta.
  await page.route(`**/api${RUTA_CENTRAL}`, (route) => route.abort('connectionrefused'));
  await crearSala('Sala Azul')(page);
}

async function abrirCuadro(page: Page): Promise<void> {
  await pulsar(page, 'Eliminar sala');
  await esperarCuadroListo(page);
}

async function confirmarCuadro(page: Page): Promise<void> {
  await abrirCuadro(page);
  await cuadro(page).getByRole('button', { name: 'Eliminar sala' }).click();
}

// --- Acciones sobre el horario ----------------------------------------------------------------------------------------

/** Deja el cierre de esos días en la misma hora que su apertura, y guarda. */
const guardarConErrores = (dias: readonly string[]) => async (page: Page) => {
  for (const dia of dias) await campo(page, `Hora de cierre, ${dia}`).selectOption('08:00');
  await pulsar(page, 'Guardar horario');
};

// --- Acciones sobre los puestos ---------------------------------------------------------------------------------------

const crearPuestos =
  (fila: string, primero: string, ultimo: string) =>
  async (page: Page): Promise<void> => {
    await rellenar(page, { Fila: fila, 'Primer número': primero, 'Último número': ultimo });
    await pulsar(page, 'Añadir puestos');
  };

const abrirPuesto = (nombre: string) => async (page: Page) => {
  await pulsar(page, nombre);
  await esperarCuadroListo(page);
};

async function pedirEliminarPuesto(page: Page): Promise<void> {
  await abrirPuesto('A-01')(page);
  await cuadro(page).getByRole('button', { name: 'Eliminar puesto' }).click();
  await expect(cuadro(page).getByRole('heading')).toHaveText('¿Eliminar el puesto A-01?');
  await esperarCuadroListo(page);
}

// --- Esperas: el texto que define cada estado -------------------------------------------------------------------------

/** La API ha respondido que no hay sesión: la navegación ya está completa. */
export const esperarSinSesion = (page: Page) => expect(enlaceInicioSesion(page)).toBeVisible();

/** El perfil con sus dos formularios y el campo oculto con el email, que axe debe encontrar en la página. */
async function esperarPerfil(page: Page): Promise<void> {
  await expect(page.getByRole('term')).toHaveText(['Email', 'Nombre', 'Rol']);
  await expect(page.getByRole('button', { name: 'Cambiar contraseña' })).toBeVisible();
  const oculto = page.locator('input[autocomplete="username"]');
  await expect(oculto).toHaveValue(USUARIO.email);
  await expect(oculto).toBeHidden();
}

async function esperarBibliotecas(page: Page): Promise<void> {
  await expect(biblioteca(page, 'Central')).toBeVisible();
  await expect(biblioteca(page, 'Norte')).toBeVisible();
}

const esperarEstado = (texto: string) => (page: Page) =>
  expect(page.getByRole('main').getByRole('status')).toHaveText(texto);

const esperarAviso = (texto: string) => (page: Page) =>
  expect(page.getByRole('alert')).toHaveText(texto);

async function esperarReintentar(page: Page): Promise<void> {
  await esperarEstado(SIN_CONEXION)(page);
  await expect(page.getByRole('button', { name: REINTENTAR })).toBeVisible();
}

const esperarTexto = (texto: string) => (page: Page) =>
  expect(page.getByRole('main').getByText(texto, { exact: true })).toBeVisible();

async function esperarBiblioteca(page: Page): Promise<void> {
  await expect(page.getByRole('definition')).toHaveCount(9);
  await expect(page.getByRole('link', { name: NOMBRE_LARGO })).toBeVisible();
}

/** El formulario con ese número de días abiertos. */
const esperarHorario = (abiertos: number) => async (page: Page) => {
  await expect(page.getByRole('checkbox')).toHaveCount(7);
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(abiertos);
  await expect(page.getByRole('combobox')).toHaveCount(2 * abiertos);
};

async function esperarSala(page: Page): Promise<void> {
  await esperarTexto('B-30')(page);
  await esperarTexto('A-30 Deshabilitado')(page);
}

const esperarEstadoPagina = (texto: string) => (page: Page) =>
  expect(estadoPagina(page)).toHaveText(texto);

async function esperarCuadro(page: Page): Promise<void> {
  await expect(cuadro(page)).toBeVisible();
  await expect(cuadro(page).getByRole('heading')).toHaveText(`¿Eliminar "${NOMBRE_LARGO}"?`);
}

/** Cuadro de un puesto, en cualquiera de sus dos pasos, con los botones que siguen a "Cancelar". */
const esperarCuadroPuesto =
  (titulo: string, texto: string, botones: readonly string[]) =>
  async (page: Page): Promise<void> => {
    await expect(cuadro(page).getByRole('heading')).toHaveText(titulo);
    await expect(cuadro(page).getByText(texto, { exact: true })).toBeVisible();
    await expect(cuadro(page).getByRole('button')).toHaveText(['Cancelar', ...botones]);
  };

/** El formulario que tiene ese campo: en una sala hay dos. */
const formularioCon = (page: Page, etiqueta: string) =>
  page.locator('form').filter({ has: campo(page, etiqueta) });

async function esperarNoEncontrada(page: Page): Promise<void> {
  await expect(encabezado(page)).toHaveText(NO_ENCONTRADA);
  await esperarEstado(DIRECCION_INEXISTENTE)(page);
}

// ----------------------------------------------------------------------------------------------------------------------

export type EstadoPagina = {
  nombre: string;
  ruta: string;
  preparar: (api: ApiSimulada) => void;
  /** Lo que hace el usuario con la página abierta. */
  actuar?: (page: Page) => Promise<void>;
  /** Espera a lo que define el estado. */
  esperar: (page: Page) => Promise<void>;
};

export const ESTADOS: readonly EstadoPagina[] = [
  { nombre: 'registro vacío', ruta: '/registro', preparar: sinSesion, esperar: esperarSinSesion },
  {
    nombre: 'registro con errores en los tres campos',
    ruta: '/registro',
    preparar: sinSesion,
    actuar: async (page) => {
      await rellenar(page, { Email: 'ana.ejemplo.es', Contraseña: 'x'.repeat(14) });
      await pulsar(page, 'Registrarse');
    },
    esperar: async (page) => {
      await expect(page.getByRole('alert')).toContainText(REVISA_LOS_DATOS);
      await expect(camposErroneos(page)).toHaveCount(3);
    },
  },
  {
    nombre: 'registro sin conexión',
    ruta: '/registro',
    preparar: (api) => api.fallar('POST /api/auth/sign-up/email', 'sin_conexion'),
    actuar: async (page) => {
      await rellenar(page, { Email: USUARIO.email, Nombre: USUARIO.name, Contraseña: CLAVE });
      await pulsar(page, 'Registrarse');
    },
    esperar: esperarAviso(SIN_CONEXION),
  },
  {
    nombre: 'inicio de sesión vacío',
    ruta: '/iniciar-sesion',
    preparar: sinSesion,
    esperar: esperarSinSesion,
  },
  {
    nombre: 'inicio de sesión con cuentas de demo',
    ruta: '/iniciar-sesion',
    preparar: (api) => {
      api.cuentasDemo = [
        { rol: 'estudiante', email: 'estudiante@sitiolibre.example', clave: CLAVE },
        { rol: 'administrador', email: 'administrador@sitiolibre.example', clave: CLAVE },
      ];
    },
    esperar: async (page) => {
      await expect(page.getByRole('heading', { name: CUENTAS_DEMO })).toBeVisible();
      await expect(page.getByRole('definition')).toHaveCount(4);
    },
  },
  {
    nombre: 'inicio de sesión con errores de campo',
    ruta: '/iniciar-sesion',
    preparar: sinSesion,
    actuar: (page) => pulsar(page, 'Iniciar sesión'),
    esperar: async (page) => {
      await expect(page.getByRole('alert')).toContainText(REVISA_LOS_DATOS);
      await expect(camposErroneos(page)).toHaveCount(2);
    },
  },
  {
    nombre: 'inicio de sesión con credenciales incorrectas',
    ruta: '/iniciar-sesion',
    preparar: (api) =>
      api.fallar('POST /api/auth/sign-in/email', {
        estado: 401,
        codigo: 'CREDENCIALES_INCORRECTAS',
        mensaje: CREDENCIALES_INCORRECTAS,
      }),
    actuar: async (page) => {
      await rellenar(page, { Email: USUARIO.email, Contraseña: CLAVE });
      await pulsar(page, 'Iniciar sesión');
    },
    esperar: esperarAviso(CREDENCIALES_INCORRECTAS),
  },
  {
    nombre: 'inicio de sesión sin conexión',
    ruta: '/iniciar-sesion',
    preparar: (api) => api.fallar('POST /api/auth/sign-in/email', 'sin_conexion'),
    actuar: async (page) => {
      await rellenar(page, { Email: USUARIO.email, Contraseña: CLAVE });
      await pulsar(page, 'Iniciar sesión');
    },
    esperar: esperarAviso(SIN_CONEXION),
  },
  { nombre: 'perfil', ruta: '/perfil', preparar: conSesion, esperar: esperarPerfil },
  {
    nombre: 'perfil de una cuenta de demo',
    ruta: '/perfil',
    preparar: (api) => {
      api.tieneSesion = true;
      api.usuario.esDemo = true;
    },
    esperar: async (page) => {
      await esperarPerfil(page);
      await esperarTexto(CUENTA_DEMO)(page);
    },
  },
  {
    nombre: 'perfil con errores en los dos formularios',
    ruta: '/perfil',
    preparar: conSesion,
    actuar: async (page) => {
      await rellenar(page, { Nombre: '' });
      await pulsar(page, 'Guardar nombre');
      await pulsar(page, 'Cambiar contraseña');
    },
    esperar: async (page) => {
      await esperarPerfil(page);
      await expect(page.getByRole('alert').filter({ hasText: REVISA_LOS_DATOS })).toHaveCount(2);
      await expect(camposErroneos(page)).toHaveCount(3);
    },
  },
  {
    nombre: 'perfil con las dos confirmaciones visibles',
    ruta: '/perfil',
    preparar: conSesion,
    actuar: async (page) => {
      await pulsar(page, 'Guardar nombre');
      await rellenar(page, { 'Contraseña actual': CLAVE, 'Contraseña nueva': `${CLAVE} nueva` });
      await pulsar(page, 'Cambiar contraseña');
    },
    esperar: async (page) => {
      await esperarPerfil(page);
      await esperarTexto(NOMBRE_GUARDADO)(page);
      await esperarTexto(CLAVE_CAMBIADA)(page);
    },
  },
  {
    nombre: 'perfil mientras se comprueba la sesión',
    ruta: '/perfil',
    preparar: (api) => {
      api.retener('GET /api/auth/get-session');
    },
    esperar: esperarEstado(COMPROBANDO),
  },
  {
    nombre: 'perfil sin conexión, con "Reintentar"',
    ruta: '/perfil',
    preparar: sinConsultaSesion,
    esperar: esperarReintentar,
  },
  {
    nombre: 'administración con bibliotecas',
    ruta: '/administracion',
    preparar: conBibliotecas,
    esperar: esperarBibliotecas,
  },
  {
    nombre: 'administración sin asignaciones',
    ruta: '/administracion',
    preparar: conSesion,
    esperar: esperarEstado(SIN_BIBLIOTECAS),
  },
  {
    nombre: 'administración sin conexión',
    ruta: '/administracion',
    preparar: sinConsultaBibliotecas,
    esperar: esperarReintentar,
  },
  {
    nombre: 'administración para un estudiante sin permiso',
    ruta: '/administracion',
    preparar: comoEstudiante,
    esperar: (page) => expect(encabezado(page)).toHaveText('No tienes permiso'),
  },
  {
    nombre: 'biblioteca con nombres largos',
    ruta: RUTA_CENTRAL,
    preparar: conCatalogo,
    esperar: esperarBiblioteca,
  },
  {
    nombre: 'biblioteca sin salas y siempre cerrada',
    ruta: RUTA_CENTRAL,
    preparar: conCatalogoVacio,
    esperar: esperarTexto(SIN_SALAS),
  },
  {
    nombre: 'biblioteca mientras se carga',
    ruta: RUTA_CENTRAL,
    preparar: conConsultaRetenida(CONSULTA_BIBLIOTECA),
    esperar: esperarEstado(CARGANDO_BIBLIOTECA),
  },
  {
    nombre: 'biblioteca sin conexión',
    ruta: RUTA_CENTRAL,
    preparar: sinConsulta(CONSULTA_BIBLIOTECA),
    esperar: esperarReintentar,
  },
  {
    nombre: 'biblioteca no encontrada',
    ruta: RUTA_CENTRAL,
    preparar: conSesion,
    esperar: esperarNoEncontrada,
  },
  {
    nombre: 'biblioteca con el nombre de la sala nueva repetido',
    ruta: RUTA_CENTRAL,
    preparar: conCatalogo,
    actuar: crearSala(NOMBRE_LARGO),
    esperar: async (page) => {
      await esperarAviso(SALA_REPETIDA)(page);
      await expect(camposErroneos(page)).toHaveCount(1);
    },
  },
  {
    nombre: 'biblioteca con el máximo de salas',
    ruta: RUTA_CENTRAL,
    preparar: conMaximoDeSalas,
    actuar: crearSala('Sala Azul'),
    esperar: esperarAviso(LIMITE_SALAS),
  },
  {
    nombre: 'biblioteca con una sala recién creada',
    ruta: RUTA_CENTRAL,
    preparar: conCatalogo,
    actuar: crearSala('Sala Azul'),
    esperar: async (page) => {
      await esperarTexto(SALA_CREADA)(page);
      await expect(page.getByRole('link', { name: 'Sala Azul' })).toBeVisible();
    },
  },
  {
    nombre: 'biblioteca con una sala creada, sin poder volver a pedir los datos',
    ruta: RUTA_CENTRAL,
    preparar: conCatalogo,
    actuar: crearSalaSinConsulta,
    esperar: async (page) => {
      await esperarEstadoPagina(`${SALA_CREADA}. ${SIN_CONEXION}`)(page);
      await expect(page.getByRole('button', { name: REINTENTAR })).toBeVisible();
    },
  },
  {
    nombre: 'biblioteca tras eliminar una sala',
    ruta: RUTA_SALA,
    preparar: conCatalogo,
    actuar: confirmarCuadro,
    esperar: esperarEstadoPagina(SALA_ELIMINADA),
  },
  {
    nombre: 'biblioteca tras guardar el horario',
    ruta: RUTA_HORARIO,
    preparar: conCatalogo,
    actuar: (page) => pulsar(page, 'Guardar horario'),
    esperar: esperarEstadoPagina(HORARIO_GUARDADO),
  },
  {
    nombre: 'horario con días abiertos y cerrados',
    ruta: RUTA_HORARIO,
    preparar: conCatalogo,
    esperar: esperarHorario(6),
  },
  {
    nombre: 'horario siempre cerrado',
    ruta: RUTA_HORARIO,
    preparar: conCatalogoVacio,
    esperar: esperarHorario(0),
  },
  {
    nombre: 'horario con errores en dos días',
    ruta: RUTA_HORARIO,
    preparar: conCatalogo,
    actuar: guardarConErrores(['lunes', 'jueves']),
    esperar: async (page) => {
      await expect(page.getByRole('alert')).toContainText(REVISA_LOS_DATOS);
      await expect(camposErroneos(page)).toHaveCount(2);
    },
  },
  {
    nombre: 'horario sin conexión al guardar',
    ruta: RUTA_HORARIO,
    preparar: sinConsulta('PUT /api/administracion/bibliotecas/:id/horario'),
    actuar: (page) => pulsar(page, 'Guardar horario'),
    esperar: esperarAviso(SIN_CONEXION),
  },
  {
    nombre: 'horario mientras se carga',
    ruta: RUTA_HORARIO,
    preparar: conConsultaRetenida(CONSULTA_BIBLIOTECA),
    esperar: esperarEstado(CARGANDO_HORARIO),
  },
  {
    nombre: 'horario sin conexión',
    ruta: RUTA_HORARIO,
    preparar: sinConsulta(CONSULTA_BIBLIOTECA),
    esperar: esperarReintentar,
  },
  {
    nombre: 'horario no encontrado',
    ruta: RUTA_HORARIO,
    preparar: conSesion,
    esperar: esperarNoEncontrada,
  },
  {
    nombre: 'sala con filas de 30 puestos',
    ruta: RUTA_SALA,
    preparar: conCatalogo,
    esperar: esperarSala,
  },
  {
    nombre: 'sala sin puestos',
    ruta: RUTA_SALA,
    preparar: conCatalogoVacio,
    esperar: esperarTexto(SIN_PUESTOS),
  },
  {
    nombre: 'sala con un error al cambiar el nombre',
    ruta: RUTA_SALA,
    preparar: conSalaCorta,
    actuar: async (page) => {
      await rellenar(page, { Nombre: ' ' });
      await pulsar(page, 'Guardar nombre');
    },
    esperar: async (page) => {
      await expect(formularioCon(page, 'Nombre').getByRole('alert')).toContainText(
        REVISA_LOS_DATOS,
      );
      await expect(camposErroneos(page)).toHaveCount(1);
    },
  },
  {
    nombre: 'sala con errores en los tres campos de los puestos',
    ruta: RUTA_SALA,
    preparar: conSalaCorta,
    actuar: (page) => pulsar(page, 'Añadir puestos'),
    esperar: async (page) => {
      await expect(formularioCon(page, 'Fila').getByRole('alert')).toContainText(REVISA_LOS_DATOS);
      await expect(camposErroneos(page)).toHaveCount(3);
    },
  },
  {
    nombre: 'sala con puestos repetidos',
    ruta: RUTA_SALA,
    preparar: conSalaCorta,
    actuar: crearPuestos('A', '1', '30'),
    esperar: (page) =>
      expect(formularioCon(page, 'Fila').getByRole('alert')).toHaveText(PUESTOS_REPETIDOS),
  },
  {
    nombre: 'sala con puestos recién añadidos',
    ruta: RUTA_SALA,
    preparar: conSalaCorta,
    actuar: crearPuestos('B', '1', '2'),
    esperar: async (page) => {
      await esperarTexto(PUESTOS_CREADOS)(page);
      await esperarTexto('B-02')(page);
    },
  },
  {
    nombre: 'sala con el cuadro de un puesto habilitado',
    ruta: RUTA_SALA,
    preparar: conSalaCorta,
    actuar: abrirPuesto('A-01'),
    esperar: esperarCuadroPuesto('Puesto A-01', 'Está habilitado.', [
      'Deshabilitar',
      'Eliminar puesto',
    ]),
  },
  {
    nombre: 'sala con el cuadro de un puesto deshabilitado',
    ruta: RUTA_SALA,
    preparar: conSalaCorta,
    actuar: abrirPuesto('A-03 Deshabilitado'),
    esperar: esperarCuadroPuesto('Puesto A-03', 'Está deshabilitado.', [
      'Habilitar',
      'Eliminar puesto',
    ]),
  },
  {
    nombre: 'sala con el cuadro para eliminar un puesto',
    ruta: RUTA_SALA,
    preparar: conSalaCorta,
    actuar: pedirEliminarPuesto,
    esperar: esperarCuadroPuesto('¿Eliminar el puesto A-01?', 'No se puede deshacer.', [
      'Eliminar puesto',
    ]),
  },
  {
    nombre: 'sala con el cuadro de un puesto sin conexión',
    ruta: RUTA_SALA,
    preparar: (api) => {
      conSalaCorta(api);
      api.fallar(
        'PATCH /api/administracion/bibliotecas/:id/salas/:idSala/puestos/:idPuesto',
        'sin_conexion',
      );
    },
    actuar: async (page) => {
      await abrirPuesto('A-01')(page);
      await cuadro(page).getByRole('button', { name: 'Deshabilitar' }).click();
    },
    esperar: async (page) => {
      await esperarCuadroPuesto('Puesto A-01', 'Está habilitado.', [
        'Deshabilitar',
        'Eliminar puesto',
      ])(page);
      await expect(cuadro(page).getByRole('alert')).toHaveText(SIN_CONEXION);
    },
  },
  {
    nombre: 'sala tras eliminar un puesto',
    ruta: RUTA_SALA,
    preparar: conSalaCorta,
    actuar: async (page) => {
      await pedirEliminarPuesto(page);
      await cuadro(page).getByRole('button', { name: 'Eliminar puesto' }).click();
    },
    esperar: esperarTexto('Puesto A-01 eliminado'),
  },
  {
    nombre: 'sala con el cuadro de confirmación abierto',
    ruta: RUTA_SALA,
    preparar: conCatalogo,
    actuar: abrirCuadro,
    esperar: esperarCuadro,
  },
  {
    nombre: 'sala con el cuadro de confirmación sin conexión',
    ruta: RUTA_SALA,
    preparar: sinConsulta('DELETE /api/administracion/bibliotecas/:id/salas/:idSala'),
    actuar: confirmarCuadro,
    esperar: async (page) => {
      await esperarCuadro(page);
      await expect(cuadro(page).getByRole('alert')).toHaveText(SIN_CONEXION);
    },
  },
  {
    nombre: 'sala que ya no existe',
    ruta: RUTA_SALA,
    preparar: conSalaEliminadaPorOtro,
    actuar: (page) => pulsar(page, 'Guardar nombre'),
    esperar: esperarEstadoPagina(YA_NO_EXISTE),
  },
  {
    nombre: 'sala mientras se carga',
    ruta: RUTA_SALA,
    preparar: conConsultaRetenida(CONSULTA_SALA),
    esperar: esperarEstado(CARGANDO_SALA),
  },
  {
    nombre: 'sala sin conexión',
    ruta: RUTA_SALA,
    preparar: sinConsulta(CONSULTA_SALA),
    esperar: esperarReintentar,
  },
  {
    nombre: 'sala no encontrada',
    ruta: RUTA_SALA,
    preparar: conSesion,
    esperar: esperarNoEncontrada,
  },
  {
    nombre: 'página no encontrada',
    ruta: '/no-existe',
    preparar: sinSesion,
    esperar: async (page) => {
      await expect(encabezado(page)).toHaveText('Página no encontrada');
      await esperarSinSesion(page);
    },
  },
];

/** Paradas del tabulador en la navegación. */
export const NAVEGACION_SIN_SESION = [
  'enlace Inicio',
  'enlace Registrarse',
  'enlace Iniciar sesión',
];
const NAVEGACION_ESTUDIANTE = ['enlace Inicio', 'enlace Perfil', 'botón Cerrar sesión'];
const NAVEGACION_ADMINISTRADOR = [
  'enlace Inicio',
  'enlace Perfil',
  'enlace Administración',
  'botón Cerrar sesión',
];

/** Van dentro de una frase: no tienen tamaño mínimo (WCAG 2.2, 2.5.8; D-F01-13). */
export const ENLACES_EN_FRASE = ['enlace Regístrate', 'enlace Inicia sesión'];

export type Pagina = EstadoPagina & {
  titulo: string;
  /** Enlace de la navegación que lleva a ella. Sin él, se llega volviendo con Atrás. */
  enlace?: string;
  /** Todas las paradas del tabulador, en orden. */
  paradas: readonly string[];
};

export const PAGINAS: readonly Pagina[] = [
  {
    nombre: 'inicio',
    ruta: '/',
    titulo: 'SitioLibre',
    enlace: 'Inicio',
    preparar: sinSesion,
    esperar: esperarSinSesion,
    paradas: NAVEGACION_SIN_SESION,
  },
  {
    nombre: 'registro',
    ruta: '/registro',
    titulo: 'Registro',
    enlace: 'Registrarse',
    preparar: sinSesion,
    esperar: esperarSinSesion,
    paradas: [
      ...NAVEGACION_SIN_SESION,
      'campo Email',
      'campo Nombre',
      'campo Contraseña',
      'botón Registrarse',
      'enlace Inicia sesión',
    ],
  },
  {
    nombre: 'inicio de sesión',
    ruta: '/iniciar-sesion',
    titulo: 'Iniciar sesión',
    enlace: 'Iniciar sesión',
    preparar: sinSesion,
    esperar: esperarSinSesion,
    paradas: [
      ...NAVEGACION_SIN_SESION,
      'campo Email',
      'campo Contraseña',
      'botón Iniciar sesión',
      'enlace Regístrate',
    ],
  },
  {
    nombre: 'perfil',
    ruta: '/perfil',
    titulo: 'Perfil',
    enlace: 'Perfil',
    preparar: conSesion,
    esperar: esperarPerfil,
    paradas: [
      ...NAVEGACION_ADMINISTRADOR,
      'campo Nombre',
      'botón Guardar nombre',
      'campo Contraseña actual',
      'campo Contraseña nueva',
      'botón Cambiar contraseña',
    ],
  },
  {
    nombre: 'perfil sin conexión',
    ruta: '/perfil',
    titulo: 'Perfil',
    preparar: sinConsultaSesion,
    esperar: esperarReintentar,
    paradas: ['enlace Inicio', 'botón Reintentar'],
  },
  {
    nombre: 'administración',
    ruta: '/administracion',
    titulo: 'Administración',
    enlace: 'Administración',
    preparar: conBibliotecas,
    esperar: esperarBibliotecas,
    paradas: [...NAVEGACION_ADMINISTRADOR, 'enlace Central', 'enlace Norte'],
  },
  {
    nombre: 'administración sin conexión',
    ruta: '/administracion',
    titulo: 'Administración',
    enlace: 'Administración',
    preparar: sinConsultaBibliotecas,
    esperar: esperarReintentar,
    paradas: [...NAVEGACION_ADMINISTRADOR, 'botón Reintentar'],
  },
  {
    nombre: 'administración sin permiso',
    ruta: '/administracion',
    titulo: 'No tienes permiso',
    preparar: comoEstudiante,
    esperar: (page) => expect(botonCierre(page)).toBeVisible(),
    paradas: NAVEGACION_ESTUDIANTE,
  },
  {
    nombre: 'biblioteca',
    ruta: RUTA_CENTRAL,
    titulo: 'Central',
    preparar: conCatalogo,
    esperar: esperarBiblioteca,
    paradas: [
      ...NAVEGACION_ADMINISTRADOR,
      // El de las migas.
      'enlace Administración',
      'enlace Cambiar el horario',
      `enlace ${NOMBRE_LARGO}`,
      'enlace X',
      'campo Nombre',
      'botón Crear sala',
    ],
  },
  {
    nombre: 'biblioteca no encontrada',
    ruta: RUTA_CENTRAL,
    titulo: NO_ENCONTRADA,
    preparar: conSesion,
    esperar: esperarNoEncontrada,
    paradas: [...NAVEGACION_ADMINISTRADOR, 'enlace Ir a la página de inicio'],
  },
  {
    nombre: 'horario',
    ruta: RUTA_HORARIO,
    titulo: 'Horario de Central',
    preparar: conCatalogo,
    esperar: esperarHorario(6),
    paradas: [
      ...NAVEGACION_ADMINISTRADOR,
      'enlace Administración',
      'enlace Central',
      ...['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'].flatMap((dia) => [
        `campo Abre, ${dia}`,
        `lista Hora de apertura, ${dia}`,
        `lista Hora de cierre, ${dia}`,
      ]),
      // Cerrado: sus listas están ocultas.
      'campo Abre, domingo',
      'botón Guardar horario',
      'enlace Cancelar',
    ],
  },
  {
    nombre: 'sala',
    ruta: RUTA_SALA,
    titulo: NOMBRE_LARGO,
    preparar: conCatalogo,
    esperar: esperarSala,
    paradas: [
      ...NAVEGACION_ADMINISTRADOR,
      'enlace Administración',
      'enlace Central',
      ...SALA_LARGA.puestos.map(
        ({ fila, numero, habilitado }) =>
          `botón ${fila}-${String(numero).padStart(2, '0')}${habilitado ? '' : ' Deshabilitado'}`,
      ),
      'campo Fila',
      'campo Primer número',
      'campo Último número',
      'botón Añadir puestos',
      'campo Nombre',
      'botón Guardar nombre',
      'botón Eliminar sala',
    ],
  },
  {
    nombre: 'página no encontrada',
    ruta: '/no-existe',
    titulo: 'Página no encontrada',
    preparar: sinSesion,
    esperar: esperarSinSesion,
    paradas: [...NAVEGACION_SIN_SESION, 'enlace Ir a la página de inicio'],
  },
];

/** Se ejecuta en la página: qué es un elemento y cómo se llama. Un encabezado sería, p. ej., "H1 Perfil". */
export function describir(elemento: Element): string {
  if (elemento instanceof HTMLInputElement || elemento instanceof HTMLSelectElement) {
    const nombre = elemento.getAttribute('aria-label') ?? elemento.labels?.[0]?.textContent;
    const tipo = elemento instanceof HTMLSelectElement ? 'lista' : 'campo';
    return `${tipo} ${nombre ?? '(sin etiqueta)'}`;
  }
  const tipos: Record<string, string> = { A: 'enlace', BUTTON: 'botón' };
  return `${tipos[elemento.tagName] ?? elemento.tagName} ${elemento.textContent}`;
}

/** Espera a la página completa. El título se fija en el mismo paso que el foco: cuando ha cambiado, ya se ha decidido. */
export async function esperarPagina(page: Page, { titulo, esperar }: Pagina): Promise<void> {
  await esperar(page);
  await expect(encabezado(page)).toHaveText(titulo);
  await expect(page).toHaveTitle(titulo === 'SitioLibre' ? titulo : `${titulo} · SitioLibre`);
}
