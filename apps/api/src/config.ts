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
};

/** Variable de entorno ausente o con un valor no válido. El mensaje solo nombra variables, nunca valores. */
export class ErrorConfig extends Error {
  override name = 'ErrorConfig';
}

/** Valores por defecto de las variables opcionales: los de la columna "Local" (plan de F00, §5). */
const PUERTO_POR_DEFECTO = 3000;
const ENTORNO_POR_DEFECTO: Config['entorno'] = 'development';
const NIVEL_LOG_POR_DEFECTO: Config['nivelLog'] = 'info';

const VERSION_LOCAL = 'local';
const LONGITUD_VERSION = 7;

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
});

type NombreVariable = keyof z.input<typeof VariablesEntorno>;

const NOMBRES_VARIABLES = Object.keys(VariablesEntorno.shape) as NombreVariable[];

/**
 * Versión desplegada (D-F00-09): los 7 primeros caracteres del commit, tras recortar los espacios.
 * Si no hay commit, está vacío o solo contiene espacios, `local`.
 */
export function obtenerVersion(commit: string | undefined): string {
  const recortado = commit?.trim() ?? '';
  return recortado === '' ? VERSION_LOCAL : recortado.slice(0, LONGITUD_VERSION);
}

/**
 * Valida las variables de entorno (plan de F00, §5) y devuelve la configuración.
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
    // Solo los nombres de las variables: los mensajes de Zod y los valores no salen de aquí.
    const nombres = [...new Set(resultado.error.issues.map((issue) => String(issue.path[0])))];
    throw new ErrorConfig(
      `Configuración no válida. Revisa estas variables de entorno: ${nombres.join(', ')}`,
    );
  }

  const datos = resultado.data;
  return {
    urlBd: datos.DATABASE_URL,
    puerto: datos.PORT ?? PUERTO_POR_DEFECTO,
    entorno: datos.NODE_ENV ?? ENTORNO_POR_DEFECTO,
    nivelLog: datos.LOG_LEVEL ?? NIVEL_LOG_POR_DEFECTO,
    version: obtenerVersion(datos.RENDER_GIT_COMMIT),
  };
}
