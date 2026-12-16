# Visión de producto

> Estado: borrador v0.3 · Fecha: 2026-12-16
> Este documento es el filtro de alcance: una feature que no contribuye a esta visión no entra.
> Términos en cursiva: ver `docs/glossary.md`.

## 1. Declaración de visión
Para **estudiantes** que necesitan un sitio fiable donde estudiar
y que hoy pierden tiempo yendo a bibliotecas llenas o encuentran puestos "guardados" por gente que no viene,
**SitioLibre** es una aplicación web de reserva de puestos de estudio
que permite asegurar un *puesto* concreto en una *franja* antes de salir de casa.
A diferencia de las hojas de reserva en papel o de "el primero que llega",
comprueba que cada puesto reservado se usa de verdad (check-in y liberación automática)
y da a cada biblioteca el control de sus propias normas.

## 2. Problema
- **Estudiantes:** incertidumbre ("¿habrá sitio?"), desplazamientos inútiles y puestos ocupados por una mochila sin nadie.
- **Bibliotecas:** sin datos de ocupación real, normas difíciles de aplicar (máximo de horas, ausencias)
  y cambios de horario que los usuarios no conocen a tiempo.

## 3. Personas (proto-personas: hipótesis sin investigación con usuarios)

### P1 · Lucía, estudiante en época de exámenes (principal)
- **Objetivo:** tener un sitio garantizado varias horas al día cerca de casa o de la facultad.
- **Contexto:** usa el móvil, a menudo la noche anterior o de camino; estudia en bloques de 2–4 horas.
- **Frustraciones:** llegar y no encontrar sitio; puestos reservados vacíos; enterarse tarde de un cierre.
- **Necesita:** ver la disponibilidad real, reservar en segundos, recordatorios y poder liberar el puesto si no va.

### P2 · Javier, administrador de biblioteca (principal)
- **Objetivo:** que los puestos se usen y que las normas se cumplan sin tener que vigilar.
- **Contexto:** usa el ordenador en horario laboral; gestiona las salas y horarios de las bibliotecas que tiene asignadas; programa cierres por festivos.
- **Frustraciones:** reservas fantasma, normas aplicadas de forma desigual, quejas por cierres no anunciados.
- **Necesita:** configurar espacios, horarios, cierres y normas, y que las penalizaciones se apliquen solas.

### P3 · Marta, evaluadora técnica del portfolio (secundaria: de la demo, no del producto)
- **Objetivo:** valorar en 10 minutos la calidad del proyecto y del método.
- **Contexto:** abre la demo desde un enlace del CV y no quiere registrarse.
- **Necesita:** cuentas de demo para cada rol, datos realistas y poder probar los flujos clave
  sin dejar la demo rota para el siguiente visitante.

## 4. Flujos principales
1. **Reservar (P1):** consultar disponibilidad → elegir puesto y franja → confirmar → recibir confirmación.
2. **Acudir (P1):** recibir recordatorio → hacer check-in en la ventana → usar el puesto.
   Si no hace check-in, la reserva se libera y se registra una falta.
3. **Gestionar mis reservas (P1):** cancelar, modificar, ver el historial; apuntarse a la lista de espera si no hay sitio.
4. **Administrar (P2):** en sus bibliotecas asignadas, configurar salas y puestos → horarios, cierres y normas → consultar ocupación y faltas.

## 5. Objetivos y métricas (hipótesis)
| Objetivo | Métrica orientativa | Implicación de diseño |
|---|---|---|
| Que los puestos reservados se usen | % de reservas con check-in | Registrar cada transición de estado de la reserva |
| Reducir los puestos fantasma | % de reservas no presentadas | Registrar faltas con fecha y motivo |
| Que reservar sea rápido | Reserva completada en menos de 1 minuto desde abrir la app | Flujo corto, pocas pantallas, prueba E2E del flujo |
| Que sea usable por todos | Cero errores críticos en auditoría de accesibilidad | WCAG 2.2 AA como condición de "hecho" |

En la demo no hay usuarios reales: las métricas no se medirán en producción;
sirven para decidir qué datos guardar y qué flujos optimizar.

## 6. No-objetivos
- No es un sistema de gestión bibliotecaria (préstamo, catálogo de libros).
- Solo puestos individuales: no hay reserva de salas de grupo.
- No hay app nativa: web responsive.
- No procesa pagos reales: pasarela simulada, diseñada para poder sustituirse.
- No envía emails reales en desarrollo ni en la demo.
- No se integra con sistemas de identidad externos (inicio de sesión universitario, Google…).
- Un solo idioma: español.
- Sin comunicación entre usuarios: no hay chat ni mensajería entre estudiantes.
- No hay pantalla de superadministración: bibliotecas, administradores y asignaciones se cargan como datos iniciales (D-01).

## 7. Principios de producto
- **Móvil primero para el estudiante, escritorio para el administrador.**
- **Accesible por defecto:** WCAG 2.2 AA no es una feature, es una condición de toda feature.
- **La regla la pone la biblioteca:** los límites (horas, antelación, ventanas) son configurables, no valores fijos en el código.
- **Siempre una versión funcionando:** cada feature termina desplegada.

## 8. Decisiones abiertas
| ID | Pregunta | Estado |
|---|---|---|
| D-01 | Alcance organizativo: ¿quién crea bibliotecas y administradores, y qué bibliotecas gestiona cada administrador? | **Resuelta (2026-12-16):** cada administrador gestiona solo las bibliotecas que tiene asignadas. Bibliotecas, administradores y asignaciones se crean como datos iniciales, sin pantalla de superadministración. En la interfaz hay dos roles: estudiante y administrador. |
| D-02 | Nombre del producto | **Resuelta (2026-12-16):** SitioLibre. |
| D-03 | ¿Por qué y cuándo se paga una reserva? | Se resolverá en M5 de F09 |