/**
 * Lo que el README promete a quien arranca el proyecto en local: los datos de acceso de las cuentas de demo, una entrada
 * por cada mensaje que remite a «Problemas frecuentes» y órdenes que existen. No ejecuta ninguna.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { describe, expect, test } from 'vitest';
import { describirFallo as describirFalloDatos } from '../bd/datos-iniciales.ts';
import { describirFallo as describirFalloMigrar } from '../bd/migrar.ts';
import { CUENTAS_DEMO } from '../modulos/cuentas-demo/servicio.ts';

const RAIZ = resolve(import.meta.dirname, '../../../..');

function leer(ruta: string): string {
  return readFileSync(resolve(RAIZ, ruta), 'utf8');
}

const README = leer('README.md');

/** Celdas de una fila de una tabla de Markdown, sin las comillas de código. */
function leerCeldas(linea: string): string[] {
  return linea
    .split('|')
    .slice(1, -1)
    .map((celda) => celda.trim().replace(/^`(.*)`$/, '$1'));
}

/** Filas de la única tabla del README con esa cabecera. Falla si no hay ninguna o si hay más de una. */
function leerTabla(cabecera: string): string[][] {
  const lineas = README.split(/\r?\n/);
  expect(lineas.filter((linea) => linea === cabecera)).toHaveLength(1);
  // Tras la cabecera va la línea de guiones.
  const filas = lineas.slice(lineas.indexOf(cabecera) + 2);
  const fin = filas.findIndex((linea) => !linea.startsWith('|'));
  return filas.slice(0, fin).map(leerCeldas);
}

/** Texto de una sección, hasta el siguiente encabezado del mismo nivel. */
function leerSeccion(encabezado: string): string {
  const [, resto] = README.split(`\n${encabezado}\n`);
  if (resto === undefined) throw new Error(`el README no tiene la sección ${encabezado}`);
  const nivel = encabezado.slice(0, encabezado.indexOf(' ') + 1);
  return resto.split(`\n${nivel}`)[0] ?? '';
}

describe('README · arranque en local', () => {
  test('CA-F01-07.3: la tabla de cuentas de demo tiene los emails reales y las claves de .env.example', () => {
    const variables = parseEnv(leer('.env.example'));
    const claves = {
      estudiante: variables.CLAVE_DEMO_ESTUDIANTE,
      administrador: variables.CLAVE_DEMO_ADMINISTRADOR,
    };
    const nombres = { estudiante: 'Estudiante', administrador: 'Administrador' };
    expect(claves.estudiante).toBeTruthy();
    expect(claves.administrador).toBeTruthy();

    expect(leerTabla('| Rol | Email | Contraseña |')).toEqual(
      CUENTAS_DEMO.map(({ rol, email }) => [nombres[rol], email, claves[rol]]),
    );
  });

  test('D-F00-23: cada mensaje que remite a «Problemas frecuentes» tiene allí su entrada', () => {
    const entradas = leerSeccion('## Problemas frecuentes')
      .split('\n')
      .filter((linea) => linea.startsWith('|'))
      .map((linea) => linea.split('|')[1] ?? '');
    // Los dos generales, con el texto que escriben los scripts hasta los dos puntos.
    const generales = [describirFalloMigrar, describirFalloDatos].map((describirFallo) => {
      const mensaje = describirFallo(new Error('x'));
      expect(mensaje).toContain('«Problemas frecuentes»');
      return mensaje.slice(0, mensaje.indexOf(':'));
    });

    // Los de `ErrorDatosIniciales`, sin el email ni el rol. El control comprueba que el código los escribe así.
    const deLosDatos = [
      'Ya existe una cuenta con el email',
      'que no es de demo',
      'La cuenta de demo',
      'no tiene el rol',
      'Una cuenta de demo no tiene contraseña guardada',
    ];
    const codigo = leer('apps/api/src/bd/datos-iniciales.ts');
    for (const texto of deLosDatos) expect(codigo).toContain(texto);
    expect(codigo.match(/new ErrorDatosIniciales\(/g)).toHaveLength(3);

    for (const texto of [...generales, ...deLosDatos]) {
      expect(
        entradas.some((entrada) => entrada.includes(texto)),
        texto,
      ).toBe(true);
    }
  });

  test('RNF-F00-01: el arranque son tres comandos, en orden, y la copia del .env va aparte', () => {
    const arranque = leerSeccion('## Arranque en local');
    const bloques = [...arranque.matchAll(/```bash\n([\s\S]*?)```/g)].map(([, orden = '']) =>
      orden.trim().split('\n'),
    );
    expect(bloques.slice(1)).toEqual([
      ['cp .env.example .env'],
      ['pnpm install', 'docker compose up -d --wait', 'pnpm dev'],
    ]);
  });

  test('D-F00-23, D-F01-11: pnpm dev comprueba, migra, carga los datos iniciales y arranca, y se para si algo falla', () => {
    const { scripts } = JSON.parse(leer('package.json')) as { scripts: Record<string, string> };
    expect(scripts.dev?.split(' && ')).toEqual([
      'pnpm --filter api bd:comprobar',
      'pnpm --filter api bd:migrar',
      'pnpm --filter api bd:datos-iniciales',
      'pnpm -r --parallel --if-present run dev',
    ]);
  });

  test.each(['README.md', 'CLAUDE.md'])(
    'RNF-F00-01: todas las órdenes de pnpm de %s existen',
    (ruta) => {
      function leerScripts(paquete: string): string[] {
        const { scripts } = JSON.parse(leer(paquete)) as { scripts: Record<string, string> };
        return Object.keys(scripts);
      }
      const raiz = leerScripts('package.json');
      const api = leerScripts('apps/api/package.json');
      const texto = leer(ruta);

      const deLaApi = [...texto.matchAll(/pnpm --filter api ([a-z0-9:-]+)/g)].map(([, s]) => s);
      // `install` es de pnpm, no de package.json. En CLAUDE.md, `pnpm workspaces` nombra la herramienta.
      const deLaRaiz = [...texto.matchAll(/(?:`|^)pnpm ([a-z0-9]+)/gm)]
        .map(([, s]) => s)
        .filter((s) => s !== 'install');

      expect(deLaApi.length).toBeGreaterThan(4);
      expect(deLaRaiz.length).toBeGreaterThan(4);
      expect(deLaApi.filter((s) => s === undefined || !api.includes(s))).toEqual([]);
      expect(deLaRaiz.filter((s) => s === undefined || !raiz.includes(s))).toEqual([]);
    },
  );
});
