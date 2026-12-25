import { DatosPuestos, DatosSala, formarCodigoPuesto, Horario } from 'compartido/catalogo';
import type { ConexionBd } from './conexion.ts';
import { horarioDia, puesto, sala } from './esquema.ts';

// Datos iniciales de las bibliotecas (plan de F02, §6 y D-F02-07). Las direcciones son inventadas.

/** Sala tal como se escribe aquí: por filas, y los puestos deshabilitados por su código. */
type SalaInicial = {
  nombre: string;
  filas: DatosPuestos[];
  deshabilitados: string[];
};

export type BibliotecaInicial = {
  nombre: string;
  direccion: string;
  zonaHoraria: string;
  horario: Horario;
  salas: SalaInicial[];
};

type PuestoPreparado = { fila: string; numero: number; habilitado: boolean };

/** Catálogo ya validado, con sus puestos uno a uno. */
export type CatalogoPreparado = {
  horario: Horario;
  salas: { nombre: string; puestos: PuestoPreparado[] }[];
};

export type BibliotecaPreparada = {
  nombre: string;
  direccion: string;
  zonaHoraria: string;
  catalogo: CatalogoPreparado;
};

const LUNES_A_VIERNES = [1, 2, 3, 4, 5];
const TODOS_LOS_DIAS = [1, 2, 3, 4, 5, 6, 7];

/** El mismo periodo de apertura para varios días. */
function abrir(dias: readonly number[], apertura: string, cierre: string): Horario {
  return dias.map((dia) => ({ dia, apertura, cierre }));
}

export const BIBLIOTECAS_INICIALES: readonly BibliotecaInicial[] = [
  {
    nombre: 'Central',
    direccion: 'Calle del Marcapáginas, 12, Madrid',
    zonaHoraria: 'Europe/Madrid',
    horario: [...abrir(LUNES_A_VIERNES, '08:00', '21:00'), ...abrir([6], '09:00', '14:00')],
    salas: [
      {
        nombre: 'Sala de lectura',
        filas: [
          { fila: 'A', primero: 1, ultimo: 12 },
          { fila: 'B', primero: 1, ultimo: 12 },
          { fila: 'C', primero: 1, ultimo: 8 },
        ],
        deshabilitados: ['B-07'],
      },
      {
        nombre: 'Sala silenciosa',
        filas: [
          { fila: 'A', primero: 1, ultimo: 6 },
          { fila: 'B', primero: 1, ultimo: 6 },
        ],
        deshabilitados: ['A-03'],
      },
    ],
  },
  {
    nombre: 'Norte',
    direccion: 'Avenida de los Tejuelos, 45, Madrid',
    zonaHoraria: 'Europe/Madrid',
    horario: abrir(TODOS_LOS_DIAS, '09:00', '24:00'),
    salas: [
      {
        nombre: 'Sala de estudio',
        filas: [
          { fila: 'A', primero: 1, ultimo: 10 },
          { fila: 'B', primero: 1, ultimo: 10 },
          { fila: 'C', primero: 1, ultimo: 10 },
          { fila: 'D', primero: 1, ultimo: 10 },
        ],
        deshabilitados: ['C-04'],
      },
      {
        nombre: 'Altillo',
        // Sin el 5 ni el 6: hay un pasillo.
        filas: [
          { fila: 'A', primero: 1, ultimo: 4 },
          { fila: 'A', primero: 7, ultimo: 10 },
        ],
        deshabilitados: [],
      },
    ],
  },
  {
    nombre: 'Sur',
    direccion: 'Paseo del Atril, 3, Las Palmas de Gran Canaria',
    // Otra zona horaria a propósito: F03 tendrá dos desde el principio.
    zonaHoraria: 'Atlantic/Canary',
    horario: abrir(LUNES_A_VIERNES, '10:00', '20:00'),
    salas: [
      {
        nombre: 'Sala única',
        filas: [{ fila: 'A', primero: 1, ultimo: 10 }],
        deshabilitados: [],
      },
    ],
  },
];

/**
 * Lanza un error si no es un nombre IANA tal como lo escribe `Intl`. No basta con crear un `Intl.DateTimeFormat`: también
 * acepta `europe/madrid` y `+01:00`.
 */
function exigirZonaHoraria(zonaHoraria: string): string {
  if (!Intl.supportedValuesOf('timeZone').includes(zonaHoraria)) {
    throw new Error(`Zona horaria no válida en los datos iniciales: ${zonaHoraria}`);
  }
  return zonaHoraria;
}

function prepararSala({ nombre, filas, deshabilitados }: SalaInicial) {
  const pendientes = new Set(deshabilitados);
  const puestos = filas.flatMap((datos): PuestoPreparado[] => {
    const { fila, primero, ultimo } = DatosPuestos.parse(datos);
    return Array.from({ length: ultimo - primero + 1 }, (_, posicion) => {
      const numero = primero + posicion;
      return { fila, numero, habilitado: !pendientes.delete(formarCodigoPuesto(fila, numero)) };
    });
  });
  if (pendientes.size > 0) {
    throw new Error(`Puestos deshabilitados que no existen: ${[...pendientes].join(', ')}`);
  }
  return { nombre: DatosSala.parse({ nombre }).nombre, puestos };
}

/** Pasa los datos por las mismas reglas que los de un administrador (D-F02-11). Si alguno no es válido, lanza un error. */
export function prepararBiblioteca(datos: BibliotecaInicial): BibliotecaPreparada {
  return {
    nombre: datos.nombre,
    direccion: datos.direccion,
    zonaHoraria: exigirZonaHoraria(datos.zonaHoraria),
    catalogo: { horario: Horario.parse(datos.horario), salas: datos.salas.map(prepararSala) },
  };
}

/**
 * Inserta el horario, las salas y los puestos de una biblioteca que no los tiene. Debe ejecutarse en una transacción: son
 * varias sentencias.
 */
export async function cargarCatalogo(
  bd: Pick<ConexionBd['bd'], 'insert'>,
  bibliotecaId: string,
  { horario, salas }: CatalogoPreparado,
): Promise<void> {
  await bd.insert(horarioDia).values(
    horario.map(({ dia, apertura, cierre }) => ({
      bibliotecaId,
      dia,
      horaApertura: apertura,
      horaCierre: cierre,
    })),
  );
  for (const { nombre, puestos } of salas) {
    const [creada] = await bd
      .insert(sala)
      .values({ bibliotecaId, nombre })
      .returning({ id: sala.id });
    if (creada === undefined) throw new Error('No se ha creado la sala');
    await bd.insert(puesto).values(puestos.map((datos) => ({ salaId: creada.id, ...datos })));
  }
}
