import type { CampoError } from 'compartido/errores';

/** Lo que se necesita de un esquema de Zod, sin añadir Zod como dependencia de la web. */
type Esquema<Datos> = {
  safeParse(valor: unknown):
    | { success: true; data: Datos }
    | {
        success: false;
        error: { issues: ReadonlyArray<{ path: readonly PropertyKey[]; message: string }> };
      };
};

export type ResultadoValidacion<Datos> =
  { esValido: true; datos: Datos } | { esValido: false; campos: CampoError[] };

/**
 * Valida un formulario con un esquema de `compartido` y devuelve el primer mensaje de cada campo, como hace la API
 * (D-F01-10). Es solo una ayuda al usuario: quien decide es la API.
 */
export function validarFormulario<Datos>(
  esquema: Esquema<Datos>,
  valores: unknown,
): ResultadoValidacion<Datos> {
  const resultado = esquema.safeParse(valores);
  if (resultado.success) {
    return { esValido: true, datos: resultado.data };
  }
  const campos: CampoError[] = [];
  for (const { path, message } of resultado.error.issues) {
    const campo = path[0];
    if (typeof campo === 'string' && !campos.some((existente) => existente.campo === campo)) {
      campos.push({ campo, mensaje: message });
    }
  }
  return { esValido: false, campos };
}
