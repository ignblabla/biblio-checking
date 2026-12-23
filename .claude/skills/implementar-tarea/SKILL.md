---
description: Implementa UNA tarea de tasks.md siguiendo el flujo SDD del proyecto (leer spec/plan/tareas, proponer plan, implementar, verificar y resumir). Uso: /implementar-tarea [carpeta-feature] [ID-tarea], p. ej. /implementar-tarea 000-esqueleto T-F00-02
argument-hint: [carpeta-feature] [ID-tarea]
disable-model-invocation: true
---

# Implementar la tarea $1 de la feature `specs/$0/`

Sigue estos pasos en orden. Si cualquier comprobación falla, **para y explícame qué pasa**; no sigas por tu cuenta.

## 1. Comprobar el contexto

1. La rama actual (`git branch --show-current`) debe ser `feature/$0`.
2. Deben existir `specs/$0/spec.md`, `specs/$0/plan.md` y `specs/$0/tasks.md`.
3. La tarea `$1` debe existir en `tasks.md`, y todas sus dependencias deben estar marcadas como ✅.
4. Si el responsable de la tarea es 🧑 (manual), no la implementes: dime que es una tarea manual y resume sus pasos.
5. `git status` debe estar limpio. Si hay cambios sin commitear, avísame antes de empezar.

## 2. Leer

Lee completos `specs/$0/spec.md`, `specs/$0/plan.md` y `specs/$0/tasks.md`. Lee `docs/glossary.md` antes de
nombrar cualquier concepto del dominio, y los ADR que cite el plan para esta tarea.

## 3. Proponer un plan y esperar aprobación

Antes de crear o modificar nada, preséntame:
- IDs que cubre (tarea, RF/RNF, CA) y si alguno queda cubierto solo en parte.
- Archivos que vas a crear o modificar, y por qué cada uno.
- Dependencias que vas a instalar, con versión exacta y motivo. Solo las que permite el plan.
- Tests que vas a escribir, uno por criterio, con el ID del CA en el nombre del test.
- Cómo vas a comprobar el "Hecho cuando" de la tarea.

Si la tarea es ambigua, o si para hacerla necesitas una decisión que no está en `plan.md`, **pregúntame**
antes de proponer el plan, con opciones y tu recomendación. Una decisión nueva se escribe primero en el plan,
no en el código: **no edites `plan.md` ni `spec.md` tú**; propón el texto exacto, yo lo actualizo y hago commit,
y después continúas. Ante dos interpretaciones válidas, no elijas en silencio la más permisiva: pregunta.

**No implementes nada hasta que apruebe el plan.**

## 4. Implementar

- Respeta el "Alcance" y el "Fuera" de la tarea. Nada más, aunque parezca útil: propónlo en el resumen.
- Crea y modifica los archivos del repositorio **solo con la herramienta de edición, archivo a archivo**, nunca con
  comandos de shell (`cat >`, `echo >`, `sed -i`, here-docs…) ni con scripts, para que pueda revisar cada archivo.
  Única excepción: `pnpm exec prettier --write <archivos concretos>`, solo para corregir formato en archivos
  que ya has tocado en esta tarea, nunca sobre carpetas ni todo el repo; dilo en el resumen.
- Ejecuta los comandos **de uno en uno**, cada uno con un propósito claro.
- Los scripts de shell que borran, mueven o sobrescriben archivos empiezan con `set -euo pipefail` y comprueban
  el directorio de trabajo antes de escribir; aborta si no es el esperado. Las pruebas que modifican archivos
  (mutaciones, casos negativos) se hacen en una copia temporal, nunca en el repositorio.
- Las mutaciones usan **siempre** el script común, ya aprobado. En cada tarea escribe en el scratchpad solo su lista
  (`PAQUETE`, opcional: `apps/api` por defecto, `apps/web`, `packages/compartido` o `e2e`; `TESTS` y `MUTACIONES`;
  formato en la cabecera del script) y enséñame solo esa lista antes de ejecutarlo:
  `node .claude/skills/implementar-tarea/scripts/mutaciones.mjs . <lista.mjs>`.
  Cada lista cubre un solo paquete: si una tarea toca dos, son dos listas. Con `e2e`, los tests son de Playwright y se
  muta el código de la web o de la API: úsalo para lo que solo se ve en un navegador.
- **Nunca** crees enlaces (symlink o junction) al repositorio ni a sus `node_modules`: al borrar la copia se podría
  borrar el original.
- Enséñame **entero** cualquier script antes de ejecutarlo por primera vez. Si cambias un script ya aprobado
  (aunque sea una línea, aunque haya fallado), enséñame el diff y espera mi aprobación antes de volver a ejecutarlo.
  Comprobar solo la sintaxis (`node --check`) no sustituye a enseñarlo.
- No modifiques `specs/`, `docs/` ni `CLAUDE.md`, salvo lo indicado en el paso 6.
- Nunca debilites, borres ni omitas un test para que pase. Si crees que un test está mal, para y explícalo.
- En tests de permisos, un recurso "ajeno" debe **pertenecer a otro usuario**; no basta con que no sea de nadie.
- Si un test comprueba que algo **no** aparece (en un log, una respuesta, una lista), demuestra también que se podía
  encontrar: la misma búsqueda lo encuentra donde sí está.

## 5. Verificar

1. Ejecuta `pnpm tipos`, `pnpm lint` y `pnpm test`, **de uno en uno** (nunca en paralelo ni encadenados); todos deben
   terminar con código 0.
2. Comprueba el "Hecho cuando" de la tarea, punto por punto.
3. Cuando la tarea configure una herramienta o una regla, comprueba también que **falla** ante un caso incorrecto.
4. Ejecuta `git status` y confirma que solo han cambiado los archivos del plan aprobado.

## 6. Cerrar

1. En `specs/$0/tasks.md`, cambia el estado de `$1` de ⬜ a ✅. Es la **única** modificación permitida en `specs/`.
2. Dame este resumen:

```
## $1 · <título>
**Estado:** terminada, sin commit
**IDs cubiertos:** … (indica los parciales)
**Archivos:** … (creados / modificados)
**Verificación:** tabla comprobación → resultado
**Decisiones tomadas:** … (quién la tomó: yo / tú / el plan)
**Fuera de alcance detectado:** propuestas que NO he implementado
**Consecuencias en otras tareas:** decisiones de esta tarea que afectan a tareas posteriores
**Dudas abiertas:** …
**Commit propuesto:** el mensaje indicado en tasks.md
```

3. **No hagas commit.**
