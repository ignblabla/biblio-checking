import { createHmac } from 'node:crypto';
import { and, eq, gt, gte, isNull, lte, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { ConexionBd } from '../bd/conexion.ts';
import { intentoInicioSesion } from '../bd/esquema.ts';

/** Fallos por ventana a partir de los cuales se bloquea la combinación de email e IP (RF-F01-02, D-F01-05). */
export const MAXIMO_FALLOS = 5;
/** Duración de la ventana fija, que empieza en el primer fallo (C-04): `[primer_fallo, primer_fallo + 15 min)`. */
export const DURACION_VENTANA_MS = 15 * 60 * 1000;
/** Duración del bloqueo desde el fallo que lo provoca (CA-F01-02.3): `[fallo, fallo + 15 min)`. */
export const DURACION_BLOQUEO_MS = 15 * 60 * 1000;

/**
 * Prefijo de la huella: `BETTER_AUTH_SECRET` también firma las cookies de Better Auth, y el prefijo evita que una
 * huella pueda coincidir con otra firma hecha con el mismo secreto.
 */
const DOMINIO_HUELLA = 'intento_inicio_sesion:';

/** Lo que el limitador necesita del log de la app. */
export type LogLimite = Pick<FastifyBaseLogger, 'warn'>;

/**
 * Huella de una combinación de email e IP (D-F01-05): HMAC-SHA-256 en hexadecimal, con el email **normalizado**
 * (recortado y en minúsculas), para que `Ana@Ejemplo.es` y ` ana@ejemplo.es ` compartan contador. Sin IP, la IP va
 * vacía y el contador es solo por email (C-05). El array JSON separa email e IP sin ambigüedad. La tabla guarda
 * esta huella en la columna `clave`: nunca el email (P-03).
 */
export function calcularHuellaIntento(secreto: string, email: string, ip: string | null): string {
  const datos = JSON.stringify([email.trim().toLowerCase(), ip ?? '']);
  return createHmac('sha256', secreto).update(`${DOMINIO_HUELLA}${datos}`).digest('hex');
}

export type OpcionesLimite = {
  conexion: Pick<ConexionBd, 'bd'>;
  /** `BETTER_AUTH_SECRET` (plan de F01, §6). */
  secreto: string;
  log: LogLimite;
  /** Reloj inyectable (D-F01-05): los tests lo avanzan sin esperar. */
  ahora?: () => Date;
};

/** Limitador de inicio de sesión por email e IP (D-F01-05). */
export type LimiteInicioSesion = ReturnType<typeof crearLimiteInicioSesion>;

/**
 * Crea el limitador de inicio de sesión por email e IP (RF-F01-02, D-F01-05, C-04 a C-06). Cada intento se anota
 * **antes** de comprobar la contraseña, en una sola sentencia: así la BD garantiza que nunca se comprueban más de
 * `MAXIMO_FALLOS` contraseñas por ventana, también con intentos simultáneos.
 */
export function crearLimiteInicioSesion({
  conexion,
  secreto,
  log,
  ahora = () => new Date(),
}: OpcionesLimite) {
  const { bd } = conexion;
  const tabla = intentoInicioSesion;
  let esAvisoSinIpEscrito = false;

  /** Huella de la combinación; sin IP, avisa en el log una vez por instancia y sin el email (C-05). */
  function obtenerHuella(email: string, ip: string | null): string {
    if (ip === null && !esAvisoSinIpEscrito) {
      esAvisoSinIpEscrito = true;
      log.warn(
        { origen: 'limite-inicio-sesion' },
        'sin ip del cliente: el limite de inicio de sesion cuenta solo por email',
      );
    }
    return calcularHuellaIntento(secreto, email, ip);
  }

  /**
   * Resta un intento anotado que no ha llegado a comprobar la contraseña, o que se ha rechazado por superar el
   * máximo. Si era el último, borra la fila (`fallos` ≥ 1). Si coincide con otra petición, como mucho se pierde un
   * descuento: el intento cuenta como fallo (a favor de la seguridad).
   */
  async function descontarPorHuella(huella: string): Promise<void> {
    const restadas = await bd
      .update(tabla)
      .set({ fallos: sql`${tabla.fallos} - 1` })
      .where(and(eq(tabla.clave, huella), gt(tabla.fallos, 1)))
      .returning({ clave: tabla.clave });
    if (restadas.length === 0) {
      await bd.delete(tabla).where(and(eq(tabla.clave, huella), lte(tabla.fallos, 1)));
    }
  }

  return {
    /**
     * *Hook* `before`: anota el intento con un único `INSERT … ON CONFLICT DO UPDATE` (D-F01-05). En la misma
     * sentencia: si la combinación está bloqueada, no cambia nada; si la ventana ha terminado, la reinicia con este
     * intento; si no, suma uno. `esPermitido` es falso si está bloqueada o si ya había `MAXIMO_FALLOS` intentos
     * fallidos o en curso (C-06): en ese caso se descuenta esta anotación.
     */
    async anotarIntento(email: string, ip: string | null): Promise<{ esPermitido: boolean }> {
      const huella = obtenerHuella(email, ip);
      const instante = ahora();
      const finVentanaVigente = new Date(instante.getTime() - DURACION_VENTANA_MS);
      const estaBloqueada = sql`${tabla.bloqueadoHasta} > ${instante.toISOString()}::timestamptz`;
      const haTerminadoVentana = sql`${tabla.primerFallo} <= ${finVentanaVigente.toISOString()}::timestamptz`;

      const [fila] = await bd
        .insert(tabla)
        .values({ clave: huella, fallos: 1, primerFallo: instante, bloqueadoHasta: null })
        .onConflictDoUpdate({
          target: tabla.clave,
          set: {
            fallos: sql`case when ${estaBloqueada} then ${tabla.fallos} when ${haTerminadoVentana} then 1 else ${tabla.fallos} + 1 end`,
            primerFallo: sql`case when ${estaBloqueada} then ${tabla.primerFallo} when ${haTerminadoVentana} then ${instante.toISOString()}::timestamptz else ${tabla.primerFallo} end`,
            bloqueadoHasta: sql`case when ${estaBloqueada} then ${tabla.bloqueadoHasta} when ${haTerminadoVentana} then null else ${tabla.bloqueadoHasta} end`,
          },
        })
        .returning({ fallos: tabla.fallos, bloqueadoHasta: tabla.bloqueadoHasta });
      if (fila === undefined) throw new Error('el intento de inicio de sesión no se ha anotado');

      if (fila.bloqueadoHasta !== null && fila.bloqueadoHasta.getTime() > instante.getTime()) {
        return { esPermitido: false };
      }
      if (fila.fallos > MAXIMO_FALLOS) {
        await descontarPorHuella(huella);
        return { esPermitido: false };
      }
      return { esPermitido: true };
    },

    /**
     * *Hook* `after`, credenciales incorrectas: la anotación se queda como fallo y, si ya hay `MAXIMO_FALLOS` en la
     * ventana y no hay bloqueo, bloquea la combinación durante `DURACION_BLOQUEO_MS` desde ahora (CA-F01-02.3).
     */
    async confirmarFallo(email: string, ip: string | null): Promise<void> {
      const instante = ahora();
      await bd
        .update(tabla)
        .set({ bloqueadoHasta: new Date(instante.getTime() + DURACION_BLOQUEO_MS) })
        .where(
          and(
            eq(tabla.clave, obtenerHuella(email, ip)),
            gte(tabla.fallos, MAXIMO_FALLOS),
            isNull(tabla.bloqueadoHasta),
          ),
        );
    },

    /** *Hook* `after`, intento que no ha comprobado la contraseña (otro origen, datos no válidos): deja de contar. */
    async descontarIntento(email: string, ip: string | null): Promise<void> {
      await descontarPorHuella(obtenerHuella(email, ip));
    },

    /** *Hook* `after`, inicio de sesión correcto: borra los intentos de la combinación (D-F01-05). */
    async eliminarIntentos(email: string, ip: string | null): Promise<void> {
      await bd.delete(tabla).where(eq(tabla.clave, obtenerHuella(email, ip)));
    },
  };
}
