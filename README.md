# SitioLibre

Aplicación web para reservar puestos de estudio en bibliotecas. Se desarrolla con Spec-Driven Development:
cada feature parte de su especificación, en [`specs/`](specs/).

Estado actual: base técnica del proyecto (F00). La web muestra el estado del sistema; todavía no se puede reservar.

## Requisitos

- [Node.js](https://nodejs.org/) 26
- [pnpm](https://pnpm.io/) 12: `npm install -g pnpm@12.29.0`
- [Docker](https://www.docker.com/) con Docker Compose, en marcha (en Windows y macOS, con Docker Desktop abierto)

## Arranque en local

**1. Clona el repositorio:**

```bash
git clone https://github.com/ignblabla/biblio-checking.git
cd biblio-checking
```

**2. Crea tu archivo `.env`.** Solo hace falta la primera vez, pero es imprescindible: sin él, `pnpm dev` no arranca.

```bash
cp .env.example .env
```

En el símbolo del sistema de Windows (`cmd`), usa `copy .env.example .env`.

**3. Arranca el proyecto con tres comandos:**

```bash
pnpm install
docker compose up -d --wait
pnpm dev
```

Abre <http://localhost:5173>: debe mostrar "Sistema operativo" y "Versión local".

`pnpm dev` comprueba que la base de datos responde, aplica las migraciones pendientes y arranca la API y la web.
Por seguridad, solo funciona con una base de datos local: no pongas en `.env` la dirección de la demo.

Para parar, pulsa `Ctrl+C` y después ejecuta `docker compose down`. Los datos se conservan.

## Scripts

Se ejecutan desde la raíz del repositorio.

| Comando | Qué hace |
|---|---|
| `pnpm dev` | Comprueba la base de datos, aplica las migraciones y arranca la API y la web en modo desarrollo |
| `pnpm tipos` | Comprueba los tipos de TypeScript |
| `pnpm lint` | Ejecuta ESLint y comprueba el formato con Prettier |
| `pnpm test` | Ejecuta los tests unitarios y de integración (necesita la base de datos en marcha) |
| `pnpm build` | Compila la web |
| `pnpm e2e` | Compila la web y ejecuta los tests E2E (necesita la base de datos en marcha) |
| `pnpm --filter api start` | Arranca la API, que también sirve la web compilada |
| `pnpm --filter api bd:comprobar` | Comprueba que la base de datos local responde |
| `pnpm --filter api bd:generar` | Genera una migración a partir del esquema de Drizzle |
| `pnpm --filter api bd:migrar` | Aplica las migraciones pendientes |

### Ver la aplicación compilada

```bash
pnpm build
pnpm --filter api start
```

La API sirve la web en <http://localhost:3000>. Si vuelves a compilar la web, reinicia la API.

### Tests E2E

Instala Chromium antes de ejecutarlos por primera vez:

```bash
pnpm --filter e2e exec playwright install chromium
pnpm e2e
```

Usan el puerto 3100, así que pueden ejecutarse con `pnpm dev` en marcha. En Windows pueden aparecer al final líneas
`[WebServer] … Command failed`: es Playwright al parar la API y no afecta al resultado.

## Problemas frecuentes

| Síntoma | Causa y solución |
|---|---|
| `failed to connect to the docker API` | Docker Desktop no está abierto. Ábrelo, espera a que indique "Engine running" y repite el comando. |
| `No se puede conectar con la base de datos` | El contenedor no está en marcha. Ejecuta `docker compose up -d --wait` y repite `pnpm dev`. |
| Docker indica que el puerto 5432 está ocupado | Lo usa otro PostgreSQL, instalado en el sistema o en otro contenedor. Páralo y repite `docker compose up -d --wait`. |
| `Configuración no válida. Revisa estas variables de entorno: DATABASE_URL` | Falta el archivo `.env` o su valor no es correcto. Cópialo de nuevo: `cp .env.example .env` (en `cmd`, `copy .env.example .env`). |
| `DATABASE_URL no apunta a una base de datos local` | Tu `.env` apunta a otro servidor. Usa el valor de `.env.example`. |
| `EADDRINUSE` en el puerto 3000 | Otro programa usa el puerto de la API. Ciérralo; no cambies `PORT`, porque en desarrollo la web busca la API en el 3000. |
| La página muestra "No se puede conectar con el servidor" nada más arrancar | La API aún no estaba lista. Recarga la página. |
| `la web no esta compilada` al ejecutar `pnpm dev` | Es normal en desarrollo: la web la sirve Vite en el puerto 5173, no la API. No hay que hacer nada. |

## Demo

<https://sitiolibre.onrender.com>

La demo pública usa servicios gratuitos que se suspenden cuando nadie los usa: la primera visita puede tardar
alrededor de un minuto.
