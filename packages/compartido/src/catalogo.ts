import { z } from 'zod';
import { contarCaracteres } from './cuentas.ts';

/** Longitud de RF-F02-02, contada en puntos de código Unicode (D-F02-11). */
export const LONGITUD_MAXIMA_NOMBRE_SALA = 60;
/** Números de los puestos de una fila (RF-F02-03, P-01). */
export const NUMERO_MINIMO_PUESTO = 1;
export const NUMERO_MAXIMO_PUESTO = 30;

export const MENSAJE_NOMBRE_SALA_VACIO = 'Escribe el nombre de la sala';
export const MENSAJE_NOMBRE_SALA_LARGO = `Debe tener como máximo ${LONGITUD_MAXIMA_NOMBRE_SALA} caracteres`;
export const MENSAJE_CARACTER_NO_ADMITIDO = 'Contiene un carácter no admitido';
export const MENSAJE_FILA_NO_VALIDA = 'Escribe una sola letra de la A a la Z, sin la Ñ';
export const MENSAJE_NUMERO_NO_VALIDO = `Debe ser un número entero del ${NUMERO_MINIMO_PUESTO} al ${NUMERO_MAXIMO_PUESTO}`;
export const MENSAJE_ULTIMO_MENOR = 'Debe ser igual o mayor que el primero';
export const MENSAJE_HABILITADO_NO_VALIDO = 'Indica si el puesto está habilitado';
export const MENSAJE_DIA_REPETIDO = 'Este día está repetido';
export const MENSAJE_APERTURA_NO_VALIDA = 'La hora de apertura no es válida';
export const MENSAJE_CIERRE_NO_VALIDO = 'La hora de cierre no es válida';
export const MENSAJE_APERTURA_MEDIANOCHE = 'La hora de apertura no puede ser las 24:00';
export const MENSAJE_INTERVALO_HORAS = 'Las horas van de 30 en 30 minutos';
export const MENSAJE_CIERRE_NO_POSTERIOR = 'La hora de cierre debe ser posterior a la de apertura';
/** No lleva campo, así que no llega al usuario: la API responde `PETICION_NO_VALIDA` (D-F02-18). */
export const MENSAJE_HORARIO_NO_VALIDO = 'El horario no es válido';

/** Nombre de sala: de 1 a 60 caracteres tras recortar los espacios, sin el carácter nulo (RF-F02-02, C-03). */
const nombre = z
  .string({ error: MENSAJE_NOMBRE_SALA_VACIO })
  .trim()
  .refine((texto) => contarCaracteres(texto) >= 1, { error: MENSAJE_NOMBRE_SALA_VACIO })
  .refine((texto) => contarCaracteres(texto) <= LONGITUD_MAXIMA_NOMBRE_SALA, {
    error: MENSAJE_NOMBRE_SALA_LARGO,
  })
  .refine((texto) => !texto.includes('\u0000'), { error: MENSAJE_CARACTER_NO_ADMITIDO });

/** Datos para crear o renombrar una sala (RF-F02-02). No estricto, como los demás de entrada (D-F01-15). */
export const DatosSala = z.object({ nombre });

export type DatosSala = z.infer<typeof DatosSala>;

/** Fila tal como se guarda: una letra mayúscula de la A a la Z (RF-F02-03). */
export const Fila = z.string().regex(/^[A-Z]$/);

/** Número de un puesto dentro de su fila (RF-F02-03). */
export const NumeroPuesto = z
  .int({ error: MENSAJE_NUMERO_NO_VALIDO })
  .min(NUMERO_MINIMO_PUESTO, { error: MENSAJE_NUMERO_NO_VALIDO })
  .max(NUMERO_MAXIMO_PUESTO, { error: MENSAJE_NUMERO_NO_VALIDO });

const rango = { primero: NumeroPuesto, ultimo: NumeroPuesto };

/**
 * Puestos que se añaden a una sala: una fila y sus números, del primero al último (RF-F02-03). La letra se comprueba
 * antes de pasarla a mayúscula: "ı" no es de la A a la Z, pero su mayúscula es "I".
 */
export const DatosPuestos = z
  .object({
    fila: z
      .string({ error: MENSAJE_FILA_NO_VALIDA })
      .regex(/^[A-Za-z]$/, { error: MENSAJE_FILA_NO_VALIDA })
      .toUpperCase(),
    ...rango,
  })
  .refine(({ primero, ultimo }) => primero <= ultimo, {
    path: ['ultimo'],
    error: MENSAJE_ULTIMO_MENOR,
    // Con los dos números válidos, aunque la fila no lo sea: así se indican todos los errores a la vez.
    when: ({ value }) => z.object(rango).safeParse(value).success,
  });

export type DatosPuestos = z.infer<typeof DatosPuestos>;

/** Datos para deshabilitar un puesto o volver a habilitarlo (RF-F02-04). Solo un booleano: `"false"` no lo es. */
export const DatosHabilitado = z.object({
  habilitado: z.boolean({ error: MENSAJE_HABILITADO_NO_VALIDO }),
});

export type DatosHabilitado = z.infer<typeof DatosHabilitado>;

/** Código visible de un puesto: su fila, un guion y su número con dos cifras, como `A-05` (RF-F02-03). */
export function formarCodigoPuesto(fila: string, numero: number): string {
  return `${fila}-${String(numero).padStart(2, '0')}`;
}

/** Periodo de apertura de un día, de 1 (lunes) a 7 (domingo). Las horas son `HH:MM` (plan §5). */
type DiaHorario = { dia: number; apertura: string; cierre: string };

const DiaRecibido = z.object({
  dia: z.int().min(1).max(7),
  apertura: z.unknown(),
  cierre: z.unknown(),
});

const MEDIANOCHE = '24:00';

function esHora(valor: unknown): valor is string {
  return (
    typeof valor === 'string' && (valor === MEDIANOCHE || /^([01]\d|2[0-3]):[0-5]\d$/.test(valor))
  );
}

function esDeMediaEnMedia(hora: string): boolean {
  return hora.endsWith(':00') || hora.endsWith(':30');
}

/** Primer motivo por el que un periodo no es válido (RF-F02-06). `HH:MM` se compara bien como texto. */
function buscarErrorPeriodo(apertura: unknown, cierre: unknown): string | undefined {
  if (!esHora(apertura)) return MENSAJE_APERTURA_NO_VALIDA;
  if (!esHora(cierre)) return MENSAJE_CIERRE_NO_VALIDO;
  if (apertura === MEDIANOCHE) return MENSAJE_APERTURA_MEDIANOCHE;
  if (!esDeMediaEnMedia(apertura) || !esDeMediaEnMedia(cierre)) return MENSAJE_INTERVALO_HORAS;
  if (cierre <= apertura) return MENSAJE_CIERRE_NO_POSTERIOR;
  return undefined;
}

/**
 * Horario de una biblioteca: solo los días que abre; una lista vacía es cerrada los siete días (RF-F02-06).
 *
 * Cada error lleva la ruta `dia-1` a `dia-7`, que la API y la web usan como nombre del campo. Un esquema normal de lista
 * pondría la posición (`[0, 'cierre']`), y se perdería. Lo que no pertenece a ningún día no lleva ruta (D-F02-18).
 */
export const Horario = z
  .array(z.unknown(), { error: MENSAJE_HORARIO_NO_VALIDO })
  .transform((recibidos, contexto): DiaHorario[] => {
    const dias = new Map<number, DiaHorario>();
    for (const recibido of recibidos) {
      const resultado = DiaRecibido.safeParse(recibido);
      if (!resultado.success) {
        contexto.addIssue({ code: 'custom', message: MENSAJE_HORARIO_NO_VALIDO });
        continue;
      }
      const { dia, apertura, cierre } = resultado.data;
      const error = dias.has(dia) ? MENSAJE_DIA_REPETIDO : buscarErrorPeriodo(apertura, cierre);
      if (error !== undefined) {
        contexto.addIssue({ code: 'custom', path: [`dia-${dia}`], message: error });
      }
      // También con error: si el día se repite, hay que saber que ya había aparecido.
      dias.set(dia, { dia, apertura: String(apertura), cierre: String(cierre) });
    }
    return [...dias.values()];
  });

export type Horario = z.infer<typeof Horario>;
