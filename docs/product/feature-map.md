# Mapa de features

> Estado: v0.3 · Deriva de: `docs/product/vision.md`
> Cada feature es vertical (UI + API + datos + tests) y termina desplegada.

## 1. Story map

| | Acceder | Descubrir | Reservar | Acudir | Gestionar mis reservas | Administrar |
|---|---|---|---|---|---|---|
| **R1 · MVP** | Registro, login, roles, perfil (F01) | Disponibilidad por fecha y franja, vista de sala (F03) | Reservar puesto (F04) | — | Cancelar, historial (F04) | Datos de sus bibliotecas, salas, puestos, horarios (F02) |
| **R2 · Uso real** | | | Normas aplicadas al reservar (F05) | Check-in, no presentado (F06) | Modificar (F06) | Normas y cierres excepcionales (F05) |
| **R3 · Comunicación** | | | | Recordatorio (F07) | Notificaciones, lista de espera (F07, F08) | |
| **R4 · Pagos** | | | Pago simulado (F09) | | Reembolso (F09) | |

F00 (esqueleto andante) no aparece en el mapa porque no aporta valor directo al usuario:
es la base técnica sobre la que se entrega todo lo demás. F10 (diseño visual) tampoco: da su aspecto a todas las
actividades. Su número no indica el orden: se añadió el 2026-12-24 y va entre F01 y F02.

## 2. Features

| ID | Feature | Para quién y para qué | Depende de | MoSCoW | Entrega | Riesgo principal |
|---|---|---|---|---|---|---|
| F00 | Esqueleto andante | Equipo: poder desplegar desde el día 1 | — | Must | R1 | Configuración de entornos gratuitos |
| F01 | Cuentas y roles | P1/P2: identificarse y acceder solo a lo suyo | F00 | Must | R1 | Seguridad (autenticación, autorización por rol y por biblioteca asignada) |
| F10 | Diseño visual | P1/P2/P3: orientarse de un vistazo y confiar en la herramienta | F01 | Should | R1 | Romper la accesibilidad o los flujos de F01 al cambiar el aspecto |
| F02 | Catálogo de espacios | P2: ofrecer los puestos de sus bibliotecas asignadas | F01, F10 | Must | R1 | Autorización sobre recursos: un admin no puede tocar bibliotecas que no tiene asignadas |
| F03 | Disponibilidad | P1: saber si hay sitio y dónde | F02 | Must | R1 | Zonas horarias, rendimiento de la consulta |
| F04 | Reservar y cancelar | P1: asegurarse un puesto | F03 | Must | R1 | **Concurrencia** (doble reserva) |
| F05 | Normas de uso y cierres | P2: aplicar sus reglas sin vigilar | F04 | Should | R2 | Cambia reglas de F04 en funcionamiento |
| F06 | Modificación, check-in y no presentados | P1/P2: que los puestos reservados se usen | F04, F05 | Should | R2 | Máquina de estados, procesos programados |
| F07 | Notificaciones | P1: enterarse a tiempo | F04 | Should | R3 | Tareas en segundo plano, fiabilidad del envío |
| F08 | Lista de espera | P1: conseguir sitio cuando se libera | F07 | Could | R3 | Concurrencia al asignar |
| F09 | Pagos simulados | P2: (motivo pendiente, D-03) | F04 | Could | R4 | Estados del pago, diseño sustituible |

**MVP = R1 (F00–F04 y F10):** un estudiante puede reservar un puesto real sin conflictos
y una biblioteca puede ofrecer sus puestos.

## 3. Dependencias

```mermaid
graph LR
  F00 --> F01 --> F10 --> F02 --> F03 --> F04
  F04 --> F05 --> F06
  F04 --> F06
  F04 --> F07 --> F08
  F04 --> F09
```

## 4. Cuándo una feature está lista para especificarse (Definition of Ready)
- [ ] Sus dependencias están implementadas y desplegadas.
- [ ] Las decisiones abiertas que le afectan (vision.md §8) están resueltas.
- [ ] Contribuye a un flujo de vision.md §4 y no choca con ningún no-objetivo.
- [ ] Los términos que usa están en el glosario.