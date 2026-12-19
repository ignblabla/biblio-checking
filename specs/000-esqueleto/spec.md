# F00 · Esqueleto andante — Especificación

> Estado: **v0.3 · implementada** (validada en traceability.md) · Fecha: 2026-12-19 (v0.2 clarificada el 2026-12-16, ver §9; v0.3: RNF-F00-02 precisa "pull request hacia `main`", alineado con el plan §8 en T-F00-12)
> Rama: `feature/000-esqueleto` · Feature: F00 (`docs/product/feature-map.md`)
> Relacionado con: `docs/product/vision.md` §7 ("siempre una versión funcionando"), ADR-0001, ADR-0002, ADR-0003

## 1. Problema

Antes de construir funcionalidades de negocio necesitamos una base técnica que funcione de extremo a extremo:
una web y una API que se comunican, una base de datos conectada, verificaciones automáticas en cada cambio
y una demo pública desplegada. Sin ella, cada feature se integraría y desplegaría por primera vez al final,
cuando los problemas de entorno (planes gratuitos, configuración, despliegue) son más caros de corregir.

F00 no aporta valor directo a estudiantes ni administradores: su valor es **reducir el riesgo** y permitir
que cada feature posterior termine desplegada.

## 2. Actores

| Actor | Descripción |
|---|---|
| Desarrollador | El propietario del proyecto y Claude Code, trabajando en local. |
| Evaluadora (P3) | Persona que abre la demo pública desde un enlace (vision.md §3). |
| Sistema de integración continua | Proceso automático que verifica cada cambio. |

## 3. Historias de usuario

- **HU-F00-01** · Como **desarrollador**, quiero levantar la web, la API y la base de datos en local siguiendo
  unas pocas instrucciones, para empezar a trabajar sin configuraciones manuales.
- **HU-F00-02** · Como **desarrollador**, quiero que cada cambio se verifique automáticamente,
  para no integrar código que rompe el proyecto.
- **HU-F00-03** · Como **evaluadora**, quiero abrir la demo pública y ver que está en marcha,
  para saber que el proyecto funciona de verdad.
- **HU-F00-04** · Como **desarrollador**, quiero consultar si la API y la base de datos están operativas,
  para diagnosticar problemas en la demo.

## 4. Requisitos funcionales

### RF-F00-01 · Consulta de salud del sistema
La API ofrece una consulta pública de *salud del sistema* que indica si la API está en marcha, si puede
comunicarse con la base de datos y qué *versión desplegada* está en servicio. (HU-F00-04)

- **CA-F00-01.1** (todo operativo)
  Given la API y la base de datos funcionan
  When se consulta la salud del sistema
  Then la respuesta indica éxito, con estado general "ok" y base de datos "ok"
- **CA-F00-01.2** (base de datos inaccesible)
  Given la API funciona y la base de datos no responde
  When se consulta la salud del sistema
  Then la respuesta indica "servicio no disponible", con estado general "degradado" y base de datos "error"
  And la respuesta llega en 5 segundos o menos
- **CA-F00-01.3** (sin fuga de información)
  Given cualquier estado del sistema
  When se consulta la salud del sistema
  Then la respuesta no contiene datos de conexión, credenciales, nombres de servidores internos ni trazas de error
- **CA-F00-01.4** (versión)
  Given la versión desplegada es el commit `abc1234`
  When se consulta la salud del sistema
  Then la respuesta incluye la versión `abc1234`
  And en una ejecución local sin versión desplegada, la versión es `local`

### RF-F00-02 · Página de inicio con el estado del sistema
La web muestra una página de inicio con el nombre del producto y el estado del sistema, obtenido de la
consulta de salud al cargar la página. (HU-F00-03)

- **CA-F00-02.1** (operativo)
  Given el sistema está operativo
  When la evaluadora abre la página de inicio
  Then ve el nombre "SitioLibre" y el texto "Sistema operativo"
- **CA-F00-02.2** (degradado)
  Given la base de datos no responde
  When la evaluadora abre la página de inicio
  Then ve el texto "Sistema con incidencias"
- **CA-F00-02.3** (API inaccesible)
  Given la API no responde
  When la evaluadora abre la página de inicio
  Then ve el texto "No se puede conectar con el servidor"
- **CA-F00-02.4** (accesibilidad del estado)
  Given cualquiera de los tres estados anteriores
  Then el estado se comunica con texto (no solo con color)
  And los lectores de pantalla anuncian el estado cuando se carga

### RF-F00-03 · Versión visible en la página de inicio
La página de inicio muestra la versión desplegada, para comprobar qué versión está en la demo. (HU-F00-03, P-02)

- **CA-F00-03.1**
  Given la consulta de salud informa de la versión `abc1234`
  When la evaluadora abre la página de inicio
  Then ve el texto "Versión abc1234"
- **CA-F00-03.2**
  Given la API no responde
  When la evaluadora abre la página de inicio
  Then no se muestra ninguna versión (solo el mensaje de CA-F00-02.3)

## 5. Requisitos no funcionales

Cada RNF indica cómo se verifica: **[test]** automático, **[CI]** en la integración continua o **[revisión]** manual.

| ID | Requisito | Verificación |
|---|---|---|
| **RNF-F00-01** | **Entorno local reproducible:** con Node.js 26, pnpm y Docker instalados, se levantan web, API y base de datos siguiendo el README con un máximo de 3 comandos tras clonar y copiar `.env.example` a `.env`; la instalación de dependencias cuenta como comando. (HU-F00-01) | [revisión] en un clon limpio |
| **RNF-F00-02** | **Integración continua:** cada push a cualquier rama y cada pull request hacia `main` ejecutan comprobación de tipos, lint y todos los tests, incluido el test E2E de la página de inicio. (HU-F00-02) | [CI] |
| **RNF-F00-03** | **Despliegue continuo de la demo:** cada integración en la rama principal con la CI en verde despliega la demo automáticamente, sin pasos manuales. Si la CI falla, no se despliega. (P-01) | [revisión] en el primer despliegue |
| **RNF-F00-04** | **Mismo origen:** web y API se sirven desde el mismo origen; las rutas de la web cargan la aplicación (incluso al recargar una ruta interna) y las rutas inexistentes de la API responden "no encontrado" con el formato de error uniforme. (ADR-0001) | [test] |
| **RNF-F00-05** | **Secretos y configuración:** ningún secreto en el repositorio; todas las variables documentadas en `.env.example`; si falta una variable obligatoria, la API no arranca y lo indica con un mensaje claro. | [test] + [revisión] |
| **RNF-F00-06** | **Logs estructurados:** cada petición deja un registro con identificador de petición, método, ruta, código de respuesta y duración, sin datos personales ni secretos. | [test] |
| **RNF-F00-07** | **Errores uniformes:** toda respuesta de error de la API tiene el mismo formato (código y mensaje legible) y nunca incluye trazas internas. | [test] |
| **RNF-F00-08** | **Migraciones:** existe un mecanismo de migraciones versionadas; al desplegar se aplican antes de servir la nueva versión, y si fallan la versión anterior sigue en servicio. (ADR-0002) | [revisión] en el primer despliegue |
| **RNF-F00-09** | **Accesibilidad base:** la página de inicio declara el idioma español, tiene título de página y un encabezado principal, y cumple el contraste de WCAG 2.2 AA. | [test] automático de accesibilidad |
| **RNF-F00-10** | **Rama principal protegida:** solo se integra mediante pull request con la CI en verde; no se permiten pushes directos, tampoco del propietario. (P-04) | [revisión] de la configuración de GitHub |

Criterios de los RNF verificables por test:

- **CA-RNF-F00-04.1** Given la aplicación desplegada o en local, When se recarga el navegador en una ruta interna de la web, Then se muestra la aplicación (no un error del servidor).
- **CA-RNF-F00-04.2** Given cualquier estado, When se pide una ruta de la API que no existe, Then se responde "no encontrado" con el formato de error uniforme.
- **CA-RNF-F00-05.1** Given falta una variable de entorno obligatoria, When se arranca la API, Then no arranca y el mensaje indica qué variable falta (sin mostrar valores de otras).
- **CA-RNF-F00-06.1** Given se atiende una petición, Then queda un registro con identificador de petición, método, ruta, código y duración.
- **CA-RNF-F00-07.1** Given se produce un error inesperado en la API, When se responde al cliente, Then la respuesta usa el formato uniforme, con un mensaje genérico y sin trazas.

## 6. Casos límite

- **Base de datos en reposo** (el plan gratuito la suspende tras unos minutos sin uso): la primera consulta tarda más,
  pero debe completarse dentro del límite de CA-F00-01.2.
- **Servidor de la demo dormido** (plan gratuito): la primera visita tras inactividad tarda ~1 minuto.
  No lo controlamos; se documentará en el README.
- **Recarga en una ruta interna** de la web: cubierto por CA-RNF-F00-04.1.
- **Migración fallida al desplegar:** cubierto por RNF-F00-08.

## 7. Fuera de alcance

- Cualquier funcionalidad de negocio, tabla de dominio o autenticación (F01 en adelante).
- Datos de demo y cuentas de demo (F01/F02).
- Dominio propio para la demo.
- Monitorización y alertas automáticas.
- Tests E2E más allá de la página de inicio.
- Entorno intermedio de pruebas (*staging*): solo local, CI y demo (P-03).
- Actualización automática del estado en la página de inicio sin recargar.
- Límite de frecuencia de la consulta de salud (riesgo aceptado, ver C-05; se revisará en M10).

## 8. Preguntas abiertas

Ninguna. Todas resueltas en §9.

## 9. Clarificaciones

### Sesión 2026-12-16

| ID | Pregunta / ambigüedad | Decisión | Impacto en la spec |
|---|---|---|---|
| P-01 | ¿Despliegue automático o manual? | Automático al integrar en la rama principal con la CI en verde | RNF-F00-03 |
| P-02 | ¿Mostrar la versión desplegada? | Sí, solo el identificador corto del commit | RF-F00-01 (CA-F00-01.4), nuevo RF-F00-03 |
| P-03 | ¿Entorno de *staging*? | No: local, CI y demo | Fuera de alcance |
| P-04 | ¿Proteger la rama principal? | Sí, sin excepciones (repositorio público) | Nuevo RNF-F00-10 |
| C-01 | "3 comandos": ¿cuentan la instalación de dependencias y la copia del `.env`? | La instalación de dependencias cuenta; copiar `.env.example` no | RNF-F00-01 |
| C-02 | ¿La página de inicio refresca el estado sola? | No: se consulta al cargar | RF-F00-02, fuera de alcance |
| C-03 | ¿La CI ejecuta también el test E2E? | Sí, el de la página de inicio | RNF-F00-02 |
| C-04 | ¿Qué versión se muestra en local? | `local` | CA-F00-01.4 |
| C-05 | La consulta de salud es pública y cada consulta usa la base de datos (consume horas del plan gratuito de Neon y puede usarse para abusar del servicio). ¿Se limita? | No en F00: riesgo aceptado y documentado | Fuera de alcance; revisar en M10 |