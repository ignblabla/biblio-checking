import { DatosRegistro, type Rol } from 'compartido/cuentas';
import { z } from 'zod';

/** Valores aceptados en `NODE_ENV` (plan de F00, §5). */
export const ENTORNOS = ['development', 'production', 'test'] as const;

/** Valores aceptados en `LOG_LEVEL`: los niveles de pino (plan de F00, §5). */
export const NIVELES_LOG = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** Configuración de la aplicación con la que arranca la API, leída de las variables de entorno. */
export type Config = {
  urlBd: string;
  puerto: number;
  entorno: (typeof ENTORNOS)[number];
  nivelLog: (typeof NIVELES_LOG)[number];
  version: string;
  secretoAuth: string;
  urlPublica: string;
  cabeceraIpCliente: string;
  esModoDemo: boolean;
  /** Claves de las cuentas de demo; `null` si faltan, solo posible con `esModoDemo` a `false`. */
  claveDemoEstudiante: string | null;
  claveDemoAdministrador: string | null;
};

/** Variable de entorno ausente o con un valor no válido. El mensaje solo nombra variables, nunca valores. */
export class ErrorConfig extends Error {
  override name = 'ErrorConfig';
}

/**
 * Qué hacer si falla un script de `pnpm dev` (D-F00-23): con un `ErrorConfig` y con cualquier otro error. Empiezan por "En
 * local" porque dos de esos scripts también se ejecutan en Render, donde no se debe copiar nada de `.env.example`.
 */
export const AYUDA_ENV =
  'En local, compara tu .env con .env.example y copia las variables que falten.';
export const AYUDA_README = 'En local, mira «Problemas frecuentes» en el README.';

/** Valores por defecto de las variables opcionales: los de la columna "Local" (F00, §5, y F01, §6). */
const PUERTO_POR_DEFECTO = 3000;
const ENTORNO_POR_DEFECTO: Config['entorno'] = 'development';
const NIVEL_LOG_POR_DEFECTO: Config['nivelLog'] = 'info';
const URL_PUBLICA_POR_DEFECTO = 'http://localhost:5173';
const CABECERA_IP_CLIENTE_POR_DEFECTO = 'x-forwarded-for';

const VERSION_LOCAL = 'local';
const LONGITUD_VERSION = 7;
const LONGITUD_MINIMA_SECRETO = 32;

/**
 * Indica si el valor es exactamente un origen `http` o `https` (plan de F01, §6). Se compara el texto original:
 * `z.url` recorta los espacios. Sin comodines, porque Better Auth los interpretaría como un patrón de orígenes.
 */
function esOrigenExacto(valor: string): boolean {
  return (
    /^https?:\/\//.test(valor) &&
    !valor.includes('*') &&
    URL.canParse(valor) &&
    new URL(valor).origin === valor
  );
}

const VariablesEntorno = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, hostname: /.+/ }),
  PORT: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(65535))
    .optional(),
  NODE_ENV: z.enum(ENTORNOS).optional(),
  LOG_LEVEL: z.enum(NIVELES_LOG).optional(),
  RENDER_GIT_COMMIT: z.string().optional(),
  BETTER_AUTH_SECRET: z.string().min(LONGITUD_MINIMA_SECRETO),
  URL_PUBLICA: z.string().refine(esOrigenExacto).optional(),
  CABECERA_IP_CLIENTE: z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .optional(),
  MODO_DEMO: z.enum(['true', 'false']).optional(),
  // Si están, con las mismas longitudes que en un registro (plan de F01, §6).
  CLAVE_DEMO_ESTUDIANTE: DatosRegistro.shape.clave.optional(),
  CLAVE_DEMO_ADMINISTRADOR: DatosRegistro.shape.clave.optional(),
});

type NombreVariable = keyof z.input<typeof VariablesEntorno>;

const NOMBRES_VARIABLES = Object.keys(VariablesEntorno.shape) as NombreVariable[];

/** Solo los nombres de las variables: los mensajes de Zod y los valores no salen de aquí. */
function crearErrorConfig(nombres: readonly string[]): ErrorConfig {
  return new ErrorConfig(
    `Configuración no válida. Revisa estas variables de entorno: ${[...new Set(nombres)].join(', ')}`,
  );
}

/**
 * Claves de las cuentas de demo, por rol. Lanza `ErrorConfig` con las que faltan: las exigen `bd:datos-iniciales`,
 * siempre, y la API con `MODO_DEMO=true` (plan de F01, §6).
 */
export function obtenerClavesDemo(
  config: Pick<Config, 'claveDemoEstudiante' | 'claveDemoAdministrador'>,
): Record<Rol, string> {
  const { claveDemoEstudiante: estudiante, claveDemoAdministrador: administrador } = config;
  if (estudiante === null || administrador === null) {
    throw crearErrorConfig([
      ...(estudiante === null ? ['CLAVE_DEMO_ESTUDIANTE'] : []),
      ...(administrador === null ? ['CLAVE_DEMO_ADMINISTRADOR'] : []),
    ]);
  }
  return { estudiante, administrador };
}

/**
 * Versión desplegada (D-F00-09): los 7 primeros caracteres del commit, tras recortar los espacios.
 * Si no hay commit, está vacío o solo contiene espacios, `local`.
 */
export function obtenerVersion(commit: string | undefined): string {
  const recortado = commit?.trim() ?? '';
  return recortado === '' ? VERSION_LOCAL : recortado.slice(0, LONGITUD_VERSION);
}

/**
 * Valida las variables de entorno (planes de F00, §5, y F01, §6) y devuelve la configuración.
 * Una variable con valor vacío cuenta como ausente. Lanza `ErrorConfig` si alguna falta o no es válida.
 */
export function obtenerConfig(variables: Readonly<Record<string, string | undefined>>): Config {
  const presentes: Partial<Record<NombreVariable, string>> = {};
  for (const nombre of NOMBRES_VARIABLES) {
    const valor = variables[nombre];
    if (valor !== undefined && valor !== '') {
      presentes[nombre] = valor;
    }
  }

  const resultado = VariablesEntorno.safeParse(presentes);
  if (!resultado.success) {
    const nombres = resultado.error.issues.map((issue) => String(issue.path[0]));
    // Un error en otra variable no oculta las claves de demo que faltan.
    const ausentes =
      presentes.MODO_DEMO === 'true'
        ? (['CLAVE_DEMO_ESTUDIANTE', 'CLAVE_DEMO_ADMINISTRADOR'] as const).filter(
            (nombre) => presentes[nombre] === undefined,
          )
        : [];
    throw crearErrorConfig([...nombres, ...ausentes]);
  }

  const datos = resultado.data;
  const config: Config = {
    urlBd: datos.DATABASE_URL,
    puerto: datos.PORT ?? PUERTO_POR_DEFECTO,
    entorno: datos.NODE_ENV ?? ENTORNO_POR_DEFECTO,
    nivelLog: datos.LOG_LEVEL ?? NIVEL_LOG_POR_DEFECTO,
    version: obtenerVersion(datos.RENDER_GIT_COMMIT),
    secretoAuth: datos.BETTER_AUTH_SECRET,
    urlPublica: datos.URL_PUBLICA ?? URL_PUBLICA_POR_DEFECTO,
    cabeceraIpCliente: datos.CABECERA_IP_CLIENTE ?? CABECERA_IP_CLIENTE_POR_DEFECTO,
    esModoDemo: datos.MODO_DEMO === 'true',
    claveDemoEstudiante: datos.CLAVE_DEMO_ESTUDIANTE ?? null,
    claveDemoAdministrador: datos.CLAVE_DEMO_ADMINISTRADOR ?? null,
  };
  if (config.esModoDemo) obtenerClavesDemo(config);
  return config;
}
