# SitioLibre

Aplicación web para reservar puestos de estudio en bibliotecas. Se desarrolla con Spec-Driven Development:
cada feature parte de su especificación, en [`specs/`](specs/).

Estado actual: cuentas y roles (F01). Puedes registrarte, iniciar sesión, cambiar tu perfil y, como administrador, ver
tus bibliotecas. Todavía no se puede reservar.

## Requisitos

- [Node.js](https://nodejs.org/) 26
- [pnpm](https://pnpm.io/) 12: `npm install -g pnpm@12.29.0`
- [Docker](https://www.docker.com/) con Docker Compose, en marcha (en Windows y macOS, con Docker Desktop abierto)

## Arranque en local

### 1. Clona el repositorio

```bash
git clone https://github.com/ignblabla/biblio-checking.git
cd biblio-checking
```

### 2. Crea tu archivo `.env`

> **Imprescindible, solo la primera vez.** Sin este archivo, `pnpm dev` no arranca.

```bash
cp .env.example .env
```

En el símbolo del sistema de Windows (`cmd`), usa `copy .env.example .env`. No hace falta cambiar ningún valor.

Si ya tenías un `.env` de una versión anterior, compáralo con `.env.example` y copia las variables que falten.

### 3. Arranca el proyecto con tres comandos

```bash
pnpm install
docker compose up -d --wait
pnpm dev
```

1. `pnpm install` instala las dependencias.
2. `docker compose up -d --wait` arranca la base de datos y espera a que esté lista.
3. `pnpm dev` prepara la base de datos (tablas, bibliotecas y cuentas de demo) y arranca la API y la web. Se queda en
   marcha: no cierres esa terminal.

### 4. Comprueba que funciona

Abre <http://localhost:5173>. Debes ver "Sistema operativo" y "Versión local".

Pulsa "Iniciar sesión" y entra con una de estas cuentas de demo:

| Rol | Email | Contraseña |
|---|---|---|
| Estudiante | `estudiante@sitiolibre.example` | `clave-local-del-estudiante-de-demo` |
| Administrador | `administrador@sitiolibre.example` | `clave-local-del-administrador-de-demo` |

Con la de administrador, el menú muestra además "Administración", con las bibliotecas Central y Norte.

> **Estas contraseñas son públicas:** están en este repositorio y solo valen en tu ordenador. No las uses en ningún
> despliegue.

Son las de `.env.example`. Si las cambias en tu `.env`, el siguiente `pnpm dev` las actualiza y cierra las sesiones de
esas cuentas. Las cuentas de demo no se pueden modificar desde la web: para probar el perfil, regístrate con otro email.

### Parar y volver a arrancar

Para parar, pulsa `Ctrl+C` y después ejecuta `docker compose down`. Los datos se conservan. Para volver a arrancar,
repite `docker compose up -d --wait` y `pnpm dev`.

Por seguridad, `pnpm dev` solo funciona con una base de datos local: no pongas en `.env` la dirección de la demo.

## Variables de entorno

Están en tu `.env`. [`.env.example`](.env.example) las explica todas, con sus valores para desarrollo. Las de las cuentas:

| Variable | Obligatoria | Para qué sirve |
|---|---|---|
| `BETTER_AUTH_SECRET` | Sí | Firma las cookies de sesión. 32 caracteres o más. El de `.env.example` es público: no lo uses en ningún despliegue |
| `URL_PUBLICA` | No | Dirección desde la que se usa la web. Se rechazan los envíos desde cualquier otra |
| `CABECERA_IP_CLIENTE` | No | Cabecera con la IP del cliente, para los límites de intentos |
| `MODO_DEMO` | No | Con `true`, la página de inicio de sesión muestra las cuentas de demo. En local, `false` |
| `CLAVE_DEMO_ESTUDIANTE` | Sí, para `pnpm dev` | Contraseña de la cuenta de demo de estudiante. De 15 a 128 caracteres |
| `CLAVE_DEMO_ADMINISTRADOR` | Sí, para `pnpm dev` | Contraseña de la cuenta de demo de administrador. De 15 a 128 caracteres |

## Scripts

Se ejecutan desde la raíz del repositorio.

| Comando | Qué hace |
|---|---|
| `pnpm dev` | Comprueba la base de datos, aplica las migraciones, carga los datos iniciales y arranca la API y la web en modo desarrollo. Si un paso falla, se para ahí |
| `pnpm tipos` | Comprueba los tipos de TypeScript |
| `pnpm lint` | Ejecuta ESLint y comprueba el formato con Prettier |
| `pnpm test` | Ejecuta los tests unitarios y de integración (necesita la base de datos en marcha) |
| `pnpm build` | Compila la web |
| `pnpm e2e` | Compila la web y ejecuta los tests E2E (necesita la base de datos en marcha) |
| `pnpm --filter api start` | Arranca la API, que también sirve la web compilada |
| `pnpm --filter api bd:comprobar` | Comprueba que la base de datos local responde |
| `pnpm --filter api bd:generar` | Genera una migración a partir del esquema de Drizzle |
| `pnpm --filter api bd:migrar` | Aplica las migraciones pendientes |
| `pnpm --filter api bd:datos-iniciales` | Carga las bibliotecas y las cuentas de demo. Se puede repetir: solo añade lo que falta y actualiza las contraseñas de demo |
| `pnpm --filter api bd:preparar-e2e` | Borra y crea la base de datos de los tests E2E. Lo ejecuta `pnpm e2e`: no hace falta lanzarlo a mano |

### Ver la aplicación compilada

En este modo la web está en <http://localhost:3000>, no en el 5173. Hay que indicarlo en `URL_PUBLICA`; si no, el registro
y el inicio de sesión fallan con "Petición no válida". Para antes `pnpm dev`, que usa el mismo puerto.

En bash (Linux, macOS o Git Bash):

```bash
pnpm build
URL_PUBLICA=http://localhost:3000 pnpm --filter api start
```

En PowerShell:

```powershell
pnpm build
$env:URL_PUBLICA = 'http://localhost:3000'
pnpm --filter api start
```

En PowerShell, la variable se queda puesta en esa ventana. Cuando pares la API, quítala; si no, `pnpm dev` rechazará los
inicios de sesión:

```powershell
Remove-Item Env:URL_PUBLICA
```

Si vuelves a compilar la web, reinicia la API.

### Tests E2E

Instala Chromium antes de ejecutarlos por primera vez:

```bash
pnpm --filter e2e exec playwright install chromium
pnpm e2e
```

Usan una base de datos propia, `sitiolibre_e2e`, en el mismo PostgreSQL de Docker. **Se borra y se crea de nuevo en cada
`pnpm e2e`**: no guardes nada en ella. La de desarrollo, `sitiolibre`, no se toca.

Usan el puerto 3100, así que pueden ejecutarse con `pnpm dev` en marcha. En Windows pueden aparecer al final líneas
`[WebServer] … Command failed`: es Playwright al parar la API y no afecta al resultado.

## Problemas frecuentes

Busca aquí el texto que has visto en la terminal o en la página.

### Al arrancar

| Mensaje | Causa y solución |
|---|---|
| `failed to connect to the docker API` | Docker Desktop no está abierto. Ábrelo, espera a que indique "Engine running" y repite el comando. |
| Docker indica que el puerto 5432 está ocupado | Lo usa otro PostgreSQL, instalado en el sistema o en otro contenedor. Páralo y repite `docker compose up -d --wait`. |
| `No se puede conectar con la base de datos` | El contenedor no está en marcha. Ejecuta `docker compose up -d --wait` y repite `pnpm dev`. |
| `Configuración no válida. Revisa estas variables de entorno: …` | Falta el archivo `.env`, o las variables que nombra el mensaje faltan o no son correctas. Si no tienes `.env`, créalo: `cp .env.example .env` (en `cmd`, `copy .env.example .env`). Si es de una versión anterior, compáralo con `.env.example` y copia lo que falte. |
| `DATABASE_URL no apunta a una base de datos local` | Tu `.env` apunta a otro servidor. Usa el valor de `.env.example`. |
| `No se han podido aplicar las migraciones: …` | Con `ECONNREFUSED`, la base de datos no está en marcha: `docker compose up -d --wait`. Con otro código, lo más probable es que tu base de datos tenga tablas que no coinciden con esta versión, por ejemplo de otra rama (`42P07`: la tabla ya existe). No se ha aplicado ninguna migración pendiente. [Empieza de cero](#empezar-de-cero-con-la-base-de-datos-local). |
| `Ya existe una cuenta con el email … que no es de demo` | Alguien se ha registrado en tu base de datos local con el email de una cuenta de demo. No se ha cambiado nada. [Empieza de cero](#empezar-de-cero-con-la-base-de-datos-local). |
| `La cuenta de demo … no tiene el rol …` o `Una cuenta de demo no tiene contraseña guardada` | Se han cambiado a mano los datos de una cuenta de demo. [Empieza de cero](#empezar-de-cero-con-la-base-de-datos-local). |
| `No se han podido cargar los datos iniciales: …` | Fallo al crear las bibliotecas o las cuentas de demo. No queda nada a medias: repite `pnpm dev`. Si vuelve a fallar, [empieza de cero](#empezar-de-cero-con-la-base-de-datos-local). |
| `EADDRINUSE` en el puerto 3000 | Otro programa usa el puerto de la API. Ciérralo; no cambies `PORT`, porque en desarrollo la web busca la API en el 3000. |
| `la web no esta compilada` al ejecutar `pnpm dev` | Es normal en desarrollo: la web la sirve Vite en el puerto 5173, no la API. No hay que hacer nada. |

### En la página

| Mensaje | Causa y solución |
|---|---|
| "No se puede conectar con el servidor" nada más arrancar | La API aún no estaba lista. Recarga la página. |
| El navegador no puede conectar con `127.0.0.1:5173` | Con `pnpm dev`, la web puede escuchar solo en `localhost`. Abre <http://localhost:5173>. |
| "Petición no válida" al registrarte o iniciar sesión | La dirección del navegador no es la de `URL_PUBLICA`. Con `pnpm dev`, abre <http://localhost:5173>, no `127.0.0.1`, y comprueba que no te queda `URL_PUBLICA` puesta en la terminal. En el puerto 3000, sigue [estos pasos](#ver-la-aplicación-compilada). |
| "Email o contraseña incorrectos" con una cuenta de demo | Usa las contraseñas de tu `.env`. Si las acabas de cambiar, para y repite `pnpm dev`. |
| "Demasiados intentos. Vuelve a intentarlo más tarde" | Tras 5 inicios de sesión fallidos con un email, hay que esperar 15 minutos. Los registros tienen un límite de 10 por hora. |

### Empezar de cero con la base de datos local

> **Atención: esto borra todos los datos de tu base de datos local**, incluidas las cuentas que hayas registrado. No se
> pueden recuperar. No afecta a la demo pública.

Desde la raíz del repositorio:

```bash
docker compose down -v
docker compose up -d --wait
pnpm dev
```

`pnpm dev` vuelve a crear las tablas, las bibliotecas y las cuentas de demo.

## Demo

<https://sitiolibre.onrender.com>

La demo pública usa servicios gratuitos que se suspenden cuando nadie los usa: la primera visita puede tardar
alrededor de un minuto.

## Licencia de la letra

La web usa la letra [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next), con licencia
[SIL Open Font License 1.1](https://openfontlicense.org). Copyright 2020-2024 The Atkinson Hyperlegible Next Project
Authors.
