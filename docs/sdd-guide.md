# Mi guía de SDD con Claude Code

> Documento vivo. Versión: v0.1 (Módulo 1, revisada tras corrección). Escrito con mis palabras, no copiado.

## 1. Qué es SDD

Spec-Driven Development es una forma de trabajar en la que, antes de escribir código, describo por escrito qué tiene que hacer el sistema y cómo sabré que funciona. Esa especificación es la **fuente de verdad**: si el código y la spec no coinciden, el código está mal (o la spec se actualiza primero, de forma consciente). Separo siempre el **qué** (spec: comportamiento, reglas y criterios de aceptación, sin tecnología) del **cómo** (plan: arquitectura, datos, librerías). Uso el nivel **spec-anchored**: la spec no se tira después de implementar, sino que vive en el repo y evoluciona junto al código con cada cambio. Lo elijo porque *spec-first* (escribir la spec, usarla una vez y olvidarla) deja documentación que miente al cabo de unas semanas, y *spec-as-source* (que el código se genere solo desde la spec y nunca se toque a mano) todavía es demasiado frágil para un proyecto real y para mi nivel.

## 2. Por qué importa más con un agente

1. **El agente no sabe lo que no le digo, y rellena los huecos inventando.** Si pido "haz la reserva de puestos", Claude Code decidirá por su cuenta cuántas horas se puede reservar o qué pasa al cancelar. Con la spec esas decisiones las tomo yo, una regla por requisito (p. ej. "RF-03: la duración de una reserva no puede superar el máximo de horas configurado por la biblioteca" y "RF-04: no se puede reservar una franja que ya ha empezado").
2. **Genera mucho código muy rápido, y sin un criterio no puedo revisarlo.** Puede entregarme en dos minutos el flujo de pago con 300 líneas. Sin criterios de aceptación ("Given un pago rechazado, When el usuario confirma, Then la reserva no se crea y el puesto sigue libre") no tengo con qué compararlo y acabaría aceptándolo "porque parece que funciona".
3. **No recuerda entre sesiones; los archivos sí.** `CLAUDE.md` se carga automáticamente en cada sesión; la spec, en cambio, solo la lee si se la indico (en el prompt, en un comando o con una regla en `CLAUDE.md` que diga dónde están las specs). Si una regla como "al cancelar, se avisa al primero de la lista de espera" solo estaba en un chat antiguo, se pierde.
4. **Los casos límite no se deciden solos.** El agente a veces los contempla, pero con reglas que inventa él: puede rechazar o recortar una reserva que cruza el cierre de la biblioteca según le parezca. La doble reserva simultánea o el cruce con el cierre solo se resuelven como yo quiero si están escritos como requisitos.

## 3. Artefactos y su propósito

| Artefacto | Pregunta que responde | Qué NO debe contener |
|---|---|---|
| spec.md | ¿Qué debe hacer esta feature, para quién y cómo sabré que está bien? (historias, requisitos con ID, criterios de aceptación, casos límite, fuera de alcance) | Tecnología, nombres de tablas, endpoints, librerías ni código. |
| plan.md | ¿Cómo lo vamos a construir técnicamente para cumplir la spec? (arquitectura, modelo de datos, contratos de API, enlace a cada RF) | Requisitos nuevos que no estén en la spec ni la lista detallada de pasos de trabajo. |
| tasks.md | ¿Qué pasos pequeños y ordenados hay que hacer, y cuándo está hecho cada uno? | Decisiones de diseño (si aparece una, se vuelve al plan), tareas sin enlace a un requisito ni el código en sí. |
| CLAUDE.md | ¿Qué reglas permanentes del proyecto debe seguir siempre el agente? (stack, convenciones, comandos, dónde están las specs, cómo trabajar) | Detalles de una feature concreta, historia del proyecto, secretos ni contraseñas. |
| ADR | ¿Por qué tomamos esta decisión importante y qué alternativas descartamos? | Instrucciones de implementación paso a paso. No se reescribe: si la decisión cambia, se crea un ADR nuevo y en el antiguo solo se actualiza el estado ("Sustituido por ADR-00XX"). |

## 4. SDD frente a TDD, BDD y vibe coding

No compiten: en mi flujo cada uno ocupa un nivel distinto.

- **SDD es el marco general.** Define el orden: spec → clarificación → plan → tareas → implementación → validación contra la spec.
- **BDD aporta la notación de la spec.** Escribo los criterios de aceptación en Given/When/Then, en lenguaje de negocio. Son el puente entre lo que pide el negocio y lo que se puede probar. No necesito herramientas de BDD (Cucumber, etc.): cada criterio se traduce directamente a tests.
- **TDD está dentro de cada tarea.** Le pido a Claude Code que primero escriba el test que sale de un criterio de aceptación; **yo reviso ese test contra el criterio** antes de dejarle escribir el código; lo vemos fallar y después escribe el código que lo hace pasar.
- **Vibe coding es lo que evito para el producto.** Pedir cosas al agente sin spec y aceptar lo que funcione a simple vista. Solo lo uso para explorar: un prototipo desechable para ver si una idea de interfaz tiene sentido, que luego tiro y especifico bien.

Ejemplo: la spec dice "RF-05: un puesto no puede tener dos reservas solapadas" (SDD) → criterio "Given una reserva de 10 a 12, When otro usuario reserva de 11 a 13, Then se rechaza" (BDD) → test que falla y código que lo hace pasar (TDD).

## 5. Cuándo NO aplicar SDD completo

Mi criterio: **el proceso debe ser proporcional al riesgo y a la ambigüedad del cambio.** Si el cambio es pequeño, claro, fácil de deshacer, no altera el comportamiento y no incumple ningún requisito (incluidos los no funcionales), no hace falta spec + plan + tareas; basta con un commit bien descrito. Si cambia reglas de negocio, datos o algo que el usuario nota, sí.

- **No aplico SDD completo:** cambiar el color del botón "Reservar" manteniendo el contraste mínimo de WCAG 2.2 AA, o corregir una errata en el texto del email de confirmación. Lo hago directamente.
- **Sí lo aplico:** cambiar la política de cancelación (por ejemplo, reembolso solo si se cancela con 2 h de antelación). Afecta a pagos, notificaciones y a lo que el usuario espera, así que primero actualizo la spec, después el plan y las tareas, y al final el código.

Caso intermedio: un bug. Si el bug revela que la spec no cubría un caso, añado ese caso a la spec y un test; si solo es un fallo de código frente a una spec correcta, basta con el test y la corrección.

## 6. Registro de aprendizajes

| Módulo | Lección clave | Error que cometí / que evitaré |
|---|---|---|
| M1 | La spec es la fuente de verdad y separa el qué del cómo; con un agente fija las decisiones que si no inventaría él. | Metí dos comportamientos (check-in y liberación) en un solo RF → **un requisito, un comportamiento verificable**. |
| M1 | Cada afirmación de un requisito necesita al menos un criterio que la verifique. | La liberación por no presentarse no tenía ningún CA → no se podía verificar. |
| M1 | Los errores se concentran en los límites; uso intervalos semiabiertos [inicio, fin). | No definí si los extremos de la ventana estaban incluidos ni probé "demasiado pronto". |
| M1 | Un escenario BDD también está en lenguaje de negocio; lo ejecutable es su automatización. | Confundí el escenario con el test. |
| M1 | `CLAUDE.md` se carga solo; la spec hay que indicársela al agente. | Di por hecho que Claude Code leía la spec en cada sesión. |
| M1 | Un criterio solo verifica lo que hace su requisito. | En CA-CHK-01.7 exigí "no presentado", que es efecto de otro RF y de un proceso que se ejecuta aparte → test que falla a veces. |
| M2 | La visión es un filtro de alcance: §6 descarta lo explícito; si no aparece, decido con visión, personas y flujos (§1, §3, §4), y busco la necesidad de fondo antes de rechazar. | Justifiqué un rechazo con los no-objetivos cuando no estaba en ellos. |
| M2 | El glosario fija un concepto = una palabra = un identificador; los términos con doble sentido se desambiguan explícitamente. | "Disponible" como campo del puesto habría bloqueado puestos libres en otras franjas. |
| M3 | CLAUDE.md = reglas permanentes y transversales (<200 líneas), que remiten a specs y ADR sin copiarlos; los ADR guardan las opciones descartadas. | Riesgo: poner reglas de negocio de una feature en CLAUDE.md → doble fuente de verdad y valores fijos en el código. |
| M3 | El cliente no es de confianza: toda regla se valida en el servidor con datos del servidor; la BD arbitra la concurrencia. | — |
| M5 | Clarificar = convertir cada ambigüedad en una decisión escrita, aunque sea "riesgo aceptado, se revisa en X". Las preguntas valiosas son las que nadie había escrito. | Confundí "resolver el problema" con "eliminar la ambigüedad". |
| M6 | El plan traduce cada RF/RNF a decisiones concretas, con trazabilidad y estrategia de pruebas por criterio; solo las decisiones difíciles de revertir merecen ADR. | — |
| M7 | Tarea = un commit, revisable en ≤30 min, que deja todo en verde, con requisitos, alcance/fuera, tests, "hecho cuando" y commit. Las tareas humanas también van en la lista. | — |
| M8 | Implementar con el agente: plan antes de código, revisión archivo a archivo, `git status` y `git add` explícitos; cada error del proceso se convierte en regla de la skill. | Aceptar comandos sin pensar en qué pasa si fallan a mitad; dejar que el agente elija en silencio la interpretación más permisiva. |
| M8 | Las herramientas (extensiones, asistentes de configuración, prompts de proveedores) intentan hacer cosas por ti: si no está en el plan, no se hace; los secretos nunca pasan por el repo, el chat ni el agente. | — |