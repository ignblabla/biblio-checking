# Mi guía de SDD con Claude Code

> Documento vivo. Versión: v0 (Módulo 1). Escrito con mis palabras, no copiado.

## 1. Qué es SDD

Spec-Driven Development es una forma de trabajar en la que, antes de escribir código, describo por escrito qué tiene que hacer el sistema y cómo sabré que funciona. Esa especificación es la **fuente de verdad**: si el código y la spec no coinciden, el código está mal (o la spec se actualiza primero, de forma consciente). Separo siempre el **qué** (spec: comportamiento, reglas y criterios de aceptación, sin tecnología) del **cómo** (plan: arquitectura, datos, librerías). Uso el nivel **spec-anchored**: la spec no se tira después de implementar, sino que vive en el repo y evoluciona junto al código con cada cambio. Lo elijo porque *spec-first* (escribir la spec, usarla una vez y olvidarla) deja documentación que miente al cabo de unas semanas, y *spec-as-source* (que el código se genere solo desde la spec y nunca se toque a mano) todavía es demasiado frágil para un proyecto real y para mi nivel.

## 2. Por qué importa más con un agente

1. **El agente no sabe lo que no le digo, y rellena los huecos inventando.** Si pido "haz la reserva de puestos", Claude Code decidirá por su cuenta cuántas horas se puede reservar, si se puede reservar en el pasado o qué pasa al cancelar. Con la spec (p. ej. "RF-03: máximo 4 h por reserva; no se puede reservar una franja ya iniciada") esas decisiones las tomo yo, no él.
2. **Genera mucho código muy rápido, y sin un criterio no puedo revisarlo.** Puede entregarme en dos minutos el flujo de pago con 300 líneas. Sin criterios de aceptación ("Given un pago rechazado, When el usuario confirma, Then la reserva no se crea y el puesto sigue libre") no tengo con qué compararlo y acabaría aceptándolo "porque parece que funciona".
3. **No recuerda entre sesiones; la spec sí.** Hoy implemento la reserva y la semana que viene la lista de espera en otra sesión. Si la regla "al cancelar, se avisa al primero de la lista de espera" solo estaba en un chat antiguo, se pierde. En `spec.md` y `CLAUDE.md` la lee en cada sesión.
4. **Los casos límite no salen solos.** Un agente programa el camino feliz. La doble reserva simultánea del mismo puesto o una reserva que cruza la hora de cierre de la biblioteca solo se implementan bien si están escritos como requisitos.

## 3. Artefactos y su propósito

| Artefacto | Pregunta que responde | Qué NO debe contener |
|---|---|---|
| spec.md | ¿Qué debe hacer esta feature, para quién y cómo sabré que está bien? (historias, requisitos con ID, criterios de aceptación, casos límite, fuera de alcance) | Tecnología, nombres de tablas, endpoints, librerías ni código. |
| plan.md | ¿Cómo lo vamos a construir técnicamente para cumplir la spec? (arquitectura, modelo de datos, contratos de API, enlace a cada RF) | Requisitos nuevos que no estén en la spec ni la lista detallada de pasos de trabajo. |
| tasks.md | ¿Qué pasos pequeños y ordenados hay que hacer, y cuándo está hecho cada uno? | Decisiones de diseño sin justificar o tareas sin enlace a un requisito; tampoco el código en sí. |
| CLAUDE.md | ¿Qué reglas permanentes del proyecto debe seguir siempre el agente? (stack, convenciones, comandos, dónde están las specs, cómo trabajar) | Detalles de una feature concreta, historia del proyecto, secretos ni contraseñas. |
| ADR | ¿Por qué tomamos esta decisión importante y qué alternativas descartamos? | Instrucciones de implementación paso a paso; ni se reescribe: si la decisión cambia, se crea un ADR nuevo que lo sustituye. |

## 4. SDD frente a TDD, BDD y vibe coding

No compiten: en mi flujo cada uno ocupa un nivel distinto.

- **SDD es el marco general.** Define el orden: spec → clarificación → plan → tareas → implementación → validación contra la spec.
- **BDD está dentro de la spec.** Escribo los criterios de aceptación en Given/When/Then. Son el puente entre lo que pide el negocio y lo que se puede probar.
- **TDD está dentro de cada tarea.** Al implementar, le pido a Claude Code que primero escriba el test que sale de un criterio de aceptación, lo vea fallar y después escriba el código que lo hace pasar.
- **Vibe coding es lo que evito para el producto.** Pedir cosas al agente sin spec y aceptar lo que funcione a simple vista. Solo lo uso para explorar: un prototipo desechable para ver si una idea de interfaz tiene sentido, que luego tiro y especifico bien.

Ejemplo: la spec dice "RF-05: un puesto no puede tener dos reservas solapadas" (SDD) → criterio "Given una reserva de 10 a 12, When otro usuario reserva de 11 a 13, Then se rechaza" (BDD) → test que falla y código que lo hace pasar (TDD).

## 5. Cuándo NO aplicar SDD completo

Mi criterio: **el proceso debe ser proporcional al riesgo y a la ambigüedad del cambio.** Si el cambio es pequeño, claro, fácil de deshacer y no altera el comportamiento, no hace falta spec + plan + tareas; basta con un commit bien descrito. Si cambia reglas de negocio, datos o algo que el usuario nota, sí.

- **No aplico SDD completo:** cambiar el color del botón "Reservar" o corregir una errata en el texto del email de confirmación. Lo hago directamente.
- **Sí lo aplico:** cambiar la política de cancelación (por ejemplo, reembolso solo si se cancela con 2 h de antelación). Afecta a pagos, notificaciones y a lo que el usuario espera, así que primero actualizo la spec, después el plan y las tareas, y al final el código.

Caso intermedio: un bug. Si el bug revela que la spec no cubría un caso, añado ese caso a la spec y un test; si solo es un fallo de código frente a una spec correcta, basta con el test y la corrección.

## 6. Registro de aprendizajes

| Módulo | Lección clave | Error que cometí / que evitaré |
|---|---|---|
| M1 | La spec es la fuente de verdad y separa el qué del cómo; con un agente es imprescindible porque es lo único que fija las decisiones y lo único que recuerda entre sesiones. | Evitaré meter tecnología en la spec (p. ej. "guardar en la tabla `reservas`") y pedirle código a Claude Code antes de tener criterios de aceptación con los que revisarlo. |