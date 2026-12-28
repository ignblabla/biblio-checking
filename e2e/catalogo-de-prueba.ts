import type { DetalleBiblioteca, DetalleSala } from 'compartido/administracion';

// Catálogo para la API simulada. CENTRAL y SALA_LECTURA son las de los datos iniciales (plan de F02, §6): un test de
// catalogo.spec.ts comprueba que la API real devuelve lo mismo.

const ID_CENTRAL = '5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7a01';
const ID_NORTE = '5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7a02';
const ID_LECTURA = '5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7b01';
const ID_SILENCIOSA = '5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7b02';
const ID_ESTUDIO = '5f0c8a52-6d0e-4c57-9a55-0d6f3f1f7b03';

/** Puestos de una fila, del 1 al último, con los deshabilitados por su número. */
function crearFila(
  fila: string,
  ultimo: number,
  deshabilitados: readonly number[] = [],
): DetalleSala['puestos'] {
  return Array.from({ length: ultimo }, (_, posicion) => {
    const numero = posicion + 1;
    const final = `${fila.charCodeAt(0)}${String(numero).padStart(2, '0')}`.padStart(12, '0');
    return {
      id: `5f0c8a52-6d0e-4c57-9a55-${final}`,
      fila,
      numero,
      habilitado: !deshabilitados.includes(numero),
    };
  });
}

function abrir(dias: readonly number[], apertura: string, cierre: string) {
  return dias.map((dia) => ({ dia, apertura, cierre }));
}

export const CENTRAL: DetalleBiblioteca = {
  id: ID_CENTRAL,
  nombre: 'Central',
  direccion: 'Calle del Marcapáginas, 12, Madrid',
  zonaHoraria: 'Europe/Madrid',
  esDemo: true,
  horario: [...abrir([1, 2, 3, 4, 5], '08:00', '21:00'), ...abrir([6], '09:00', '14:00')],
  salas: [
    { id: ID_LECTURA, nombre: 'Sala de lectura', puestos: 32, habilitados: 31 },
    { id: ID_SILENCIOSA, nombre: 'Sala silenciosa', puestos: 12, habilitados: 11 },
  ],
};

export const NORTE: DetalleBiblioteca = {
  id: ID_NORTE,
  nombre: 'Norte',
  direccion: 'Avenida de los Tejuelos, 45, Madrid',
  zonaHoraria: 'Europe/Madrid',
  esDemo: true,
  horario: abrir([1, 2, 3, 4, 5, 6, 7], '09:00', '24:00'),
  salas: [{ id: ID_ESTUDIO, nombre: 'Sala de estudio', puestos: 10, habilitados: 10 }],
};

export const SALA_LECTURA: DetalleSala = {
  id: ID_LECTURA,
  nombre: 'Sala de lectura',
  biblioteca: { id: ID_CENTRAL, nombre: 'Central' },
  esDemo: true,
  puestos: [...crearFila('A', 12), ...crearFila('B', 12, [7]), ...crearFila('C', 8)],
};

export const SALA_SILENCIOSA: DetalleSala = {
  id: ID_SILENCIOSA,
  nombre: 'Sala silenciosa',
  biblioteca: { id: ID_CENTRAL, nombre: 'Central' },
  esDemo: true,
  puestos: [...crearFila('A', 6, [3]), ...crearFila('B', 6)],
};

/** Los dos casos más anchos: el nombre más largo, sin espacios, y dos filas de 30 puestos con uno deshabilitado. */
export const NOMBRE_LARGO = 'S'.repeat(60);
export const CENTRAL_LARGA: DetalleBiblioteca = {
  ...CENTRAL,
  salas: [
    { id: ID_LECTURA, nombre: NOMBRE_LARGO, puestos: 60, habilitados: 59 },
    { id: ID_SILENCIOSA, nombre: 'X', puestos: 1, habilitados: 1 },
  ],
};
export const SALA_LARGA: DetalleSala = {
  ...SALA_LECTURA,
  nombre: NOMBRE_LARGO,
  puestos: [...crearFila('A', 30, [30]), ...crearFila('B', 30)],
};

export const formarRuta = (biblioteca: { id: string }, sala?: { id: string }) =>
  `/administracion/bibliotecas/${biblioteca.id}${sala === undefined ? '' : `/salas/${sala.id}`}`;
