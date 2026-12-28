// Prueba una lista de mutaciones contra los tests de un paquete.
// Uso: node mutaciones.mjs <repositorio> <lista.mjs>
//
// La lista está en el scratchpad y exporta:
//   PAQUETE     opcional: 'apps/api' (por defecto), 'apps/web', 'packages/compartido' o 'e2e'
//   TESTS       archivos de test, relativos al paquete
//               Con 'e2e' cada uno es una expresión regular, y debe elegir un solo archivo: 'formularios.spec.ts' también
//               elige 'envio-formularios.spec.ts'. Para evitarlo: '(?<!envio-)formularios.spec.ts'
//   MUTACIONES  [{ nombre, cambios: [{ archivo, original, mutado }], esperados }]
//               archivo: relativo al paquete · original: debe aparecer una sola vez; se aplican en orden
//               esperados: cada texto debe estar en el título de algún test que falle
//               Si falla un test que no corresponde a ninguno, sale como NO ESPERADO: solo informa
//
// Con 'e2e' se muta el código de la aplicación (archivo: '../apps/web/src/…' o '../apps/api/src/…'). En cada ejecución
// se compila la web y Playwright arranca la API de la copia.
//
// Solo LEE el repositorio: copia sus archivos a `copia-mutaciones`, junto a la lista, muta la copia y la borra al final.
import { execFileSync, execSync, spawnSync } from 'node:child_process';
import console from 'node:console';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { connect } from 'node:net';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

function abortar(mensaje) {
  console.error(`ABORTADO: ${mensaje}`);
  process.exit(1);
}

/** `relative` no distingue mayúsculas en Windows: `c:\` y `C:\` son la misma unidad. */
function estaDentro(carpeta, ruta) {
  const relativa = relative(carpeta, ruta);
  return relativa !== '..' && !relativa.startsWith(`..${sep}`) && !isAbsolute(relativa);
}

function esTexto(valor) {
  return typeof valor === 'string' && valor !== '';
}

function esListaDe(valor, esValido) {
  return Array.isArray(valor) && valor.length > 0 && valor.every(esValido);
}

// --- Argumentos: rutas reales, con los enlaces ya resueltos -------------------------------------------------------
const [repositorio, archivoLista] = process.argv.slice(2);
if (!repositorio || !existsSync(join(repositorio, 'pnpm-workspace.yaml'))) {
  abortar('indica la raíz del repositorio');
}
if (!archivoLista || !existsSync(archivoLista)) abortar('indica el archivo con la lista');

const REPO = realpathSync.native(repositorio);
const LISTA = realpathSync.native(archivoLista);
const COPIA = join(dirname(LISTA), 'copia-mutaciones');
const INFORME = join(dirname(LISTA), 'informe-vitest-mutaciones.json');
if (estaDentro(REPO, LISTA)) abortar('la lista y la copia no pueden estar dentro del repositorio');

const PAQUETES = ['apps/api', 'apps/web', 'packages/compartido', 'e2e'];
const { PAQUETE = 'apps/api', TESTS, MUTACIONES } = await import(pathToFileURL(LISTA).href);
if (!PAQUETES.includes(PAQUETE)) abortar(`PAQUETE debe ser uno de: ${PAQUETES.join(', ')}`);
const RUTA_PAQUETE = join(COPIA, PAQUETE);

/** Un cambio solo puede escribir dentro de la copia. */
function esCambio(cambio) {
  return (
    esTexto(cambio?.archivo) &&
    esTexto(cambio.original) &&
    typeof cambio.mutado === 'string' &&
    estaDentro(COPIA, join(RUTA_PAQUETE, cambio.archivo))
  );
}

function esMutacion(mutacion) {
  return (
    esTexto(mutacion?.nombre) &&
    esListaDe(mutacion.cambios, esCambio) &&
    esListaDe(mutacion.esperados, esTexto)
  );
}

function ejecutarSql(sql) {
  return execFileSync(
    'docker',
    ['exec', 'sitiolibre-bd-1', 'psql', '-U', 'sitiolibre', '-d', 'sitiolibre', '-At', '-c', sql],
    { encoding: 'utf8' },
  )
    .split(/\r?\n/)
    .filter((linea) => linea !== '');
}

/**
 * Cuenta las filas de todas las tablas del esquema public.
 * Lanza un error en vez de abortar: así se ejecuta el `finally` que borra la copia.
 */
function contarFilas() {
  const tablas = ejecutarSql(
    "select tablename from pg_tables where schemaname = 'public' order by tablename",
  );
  if (tablas.length === 0) throw new Error('no hay tablas en el esquema public');
  const sql = tablas.map((t) => `select '${t}', count(*) from public."${t}"`).join(' union all ');
  const filas = Object.fromEntries(ejecutarSql(sql).map((linea) => linea.split('|')));
  if (tablas.some((t) => filas[t] === undefined)) {
    throw new Error('no se han podido contar las filas');
  }
  return filas;
}

/** `archivo:línea` relativo a la copia, o undefined si está fuera de ella o en una dependencia. */
function ubicar(ruta, linea) {
  const partes = relative(COPIA, ruta).split(sep);
  if (!linea || !estaDentro(COPIA, ruta) || partes.includes('node_modules')) return undefined;
  return `${partes.join('/')}:${linea}`;
}

/** Primer archivo de la copia en una pila de Vitest, que ya trae las líneas del archivo original. */
function ubicarEnPila(pila) {
  for (const marco of pila.split('\n')) {
    const [, ruta, linea] = /^ {4}at (?:.*\(|async )?(.+):(\d+):\d+\)?$/.exec(marco) ?? [];
    const lugar = ruta && ubicar(ruta.startsWith('file:') ? fileURLToPath(ruta) : ruta, linea);
    if (lugar) return lugar;
  }
  return undefined;
}

/** Test que falla, con el primer error que tenga línea. Si ninguno la tiene, se dice: nunca se supone. */
function crearFallido(titulo, errores) {
  const error = errores.find(({ lugar }) => lugar) ?? errores[0];
  const lineas = stripVTControlCharacters(error?.mensaje ?? '').split('\n');
  return {
    titulo,
    mensaje: lineas.find((linea) => linea.trim() !== '')?.trim() ?? 'sin mensaje en el informe',
    lugar: error?.lugar ?? 'línea desconocida',
  };
}

/** Sin `esperados` (en el control) no se marca ninguno. */
function describirFallido({ titulo, mensaje, lugar }, esperados) {
  const esEsperado = esperados === undefined || esperados.some((e) => titulo.includes(e));
  const marca = esEsperado ? '' : 'NO ESPERADO: ';
  return `              - ${marca}${titulo}\n                ${mensaje}\n                ${lugar}`;
}

/** Todos los casos de un grupo del informe de Playwright, también los de sus subgrupos. */
function listarCasosE2e({ specs = [], suites = [] }) {
  return [...specs, ...suites.flatMap(listarCasosE2e)];
}

function crearFallidoE2e({ title, tests }) {
  const errores = tests.flatMap((test) => test.results).flatMap((resultado) => resultado.errors);
  return crearFallido(
    title,
    errores.map(({ message, location }) => ({
      mensaje: message,
      lugar: location && ubicar(location.file, location.line),
    })),
  );
}

/** Compila la web en la copia y ejecuta Playwright allí. Devuelve lo mismo que `ejecutarTests`. */
function ejecutarTestsE2e() {
  const rutaWeb = join(COPIA, 'apps/web');
  const compilacion = spawnSync(
    process.execPath,
    [join(rutaWeb, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'],
    { cwd: rutaWeb, encoding: 'utf8', timeout: 60_000 },
  );
  if (compilacion.status !== 0) {
    // Sin esto se probaría la web de la compilación anterior, sin la mutación.
    const salida = `La web no compila\n${compilacion.stdout}${compilacion.stderr}`;
    return { cargado: false, total: 0, fallidos: [], salida };
  }
  const proceso = spawnSync(
    process.execPath,
    [
      join(RUTA_PAQUETE, 'node_modules', '@playwright', 'test', 'cli.js'),
      'test',
      ...TESTS,
      '--reporter=json',
      // Un reintento ocultaría un test que falla solo a veces.
      '--retries=0',
      // Menor que `timeout`: así es Playwright quien termina, y cierra su API.
      '--global-timeout=150000',
    ],
    {
      cwd: RUTA_PAQUETE,
      encoding: 'utf8',
      timeout: 180_000,
      env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: INFORME },
    },
  );
  if (!existsSync(INFORME)) {
    return { cargado: false, total: 0, fallidos: [], salida: proceso.stdout + proceso.stderr };
  }
  const informe = JSON.parse(readFileSync(INFORME, 'utf8'));
  const casos = informe.suites.flatMap(listarCasosE2e);
  const estados = casos.flatMap((caso) => caso.tests.map((test) => test.status));
  return {
    cargado:
      // Errores fuera de los tests: la API no arranca, un archivo no carga o se agota el tiempo.
      informe.errors.length === 0 &&
      informe.suites.length === TESTS.length &&
      // 'skipped' también es el estado de un test que no ha llegado a ejecutarse.
      estados.every((estado) => estado === 'expected' || estado === 'unexpected'),
    total: casos.length,
    fallidos: casos.filter((caso) => !caso.ok).map(crearFallidoE2e),
    salida: informe.errors.map((error) => error.message).join('\n') + proceso.stderr,
  };
}

/** Ejecuta los tests en la copia. `cargado` es false si no se han podido ejecutar todos los archivos. */
function ejecutarTests() {
  rmSync(INFORME, { force: true });
  if (PAQUETE === 'e2e') return ejecutarTestsE2e();
  const proceso = spawnSync(
    process.execPath,
    [
      join(RUTA_PAQUETE, 'node_modules', 'vitest', 'vitest.mjs'),
      'run',
      ...TESTS,
      '--reporter=json',
      `--outputFile=${INFORME}`,
    ],
    { cwd: RUTA_PAQUETE, encoding: 'utf8', timeout: 180_000 },
  );
  if (!existsSync(INFORME)) {
    return { cargado: false, total: 0, fallidos: [], salida: proceso.stdout + proceso.stderr };
  }
  const informe = JSON.parse(readFileSync(INFORME, 'utf8'));
  const casos = informe.testResults.flatMap((archivo) => archivo.assertionResults);
  return {
    cargado:
      informe.testResults.length === TESTS.length &&
      informe.testResults.every((archivo) => archivo.assertionResults.length > 0),
    total: casos.length,
    fallidos: casos
      .filter((caso) => caso.status === 'failed')
      .map(({ title, failureMessages }) =>
        crearFallido(
          title,
          failureMessages.map((pila) => ({ mensaje: pila, lugar: ubicarEnPila(pila ?? '') })),
        ),
      ),
    salida: proceso.stderr,
  };
}

function hayAlguienEn(puerto) {
  return new Promise((resolver) => {
    const conexion = connect(puerto, '127.0.0.1');
    conexion.once('connect', () => {
      conexion.destroy();
      resolver(true);
    });
    conexion.once('error', () => resolver(false));
  });
}

/** Copia sin archivos ignorados: ni .env ni node_modules. Las dependencias se instalan en la propia copia. */
function crearCopia() {
  const archivos = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
    cwd: REPO,
    encoding: 'utf8',
  })
    .split('\0')
    .filter((archivo) => archivo !== '' && existsSync(join(REPO, archivo)));
  for (const archivo of archivos) {
    mkdirSync(dirname(join(COPIA, archivo)), { recursive: true });
    cpSync(join(REPO, archivo), join(COPIA, archivo));
  }
  execSync('pnpm install --offline --frozen-lockfile', { cwd: COPIA, stdio: 'inherit' });
}

/** Aplica los cambios en orden. Devuelve false si algún texto original no aparece exactamente una vez. */
function aplicarCambios({ nombre, cambios }, contenidos) {
  for (const { archivo, original, mutado } of cambios) {
    const ruta = join(RUTA_PAQUETE, archivo);
    const contenido = readFileSync(ruta, 'utf8');
    if (contenido.split(original).length !== 2) {
      console.log(`ERROR       ${nombre}: un texto original no aparece exactamente una vez`);
      return false;
    }
    // Se guarda el contenido anterior al primer cambio de cada archivo, que es el que hay que restaurar.
    if (!contenidos.has(ruta)) contenidos.set(ruta, contenido);
    writeFileSync(
      ruta,
      contenido.replace(original, () => mutado),
    );
  }
  return true;
}

/** Aplica una mutación, ejecuta los tests y restaura los archivos. Devuelve si la han detectado los tests esperados. */
function probarMutacion(mutacion, totalControl) {
  const { nombre, esperados } = mutacion;
  const contenidos = new Map();
  let resultado;
  try {
    if (!aplicarCambios(mutacion, contenidos)) return false;
    resultado = ejecutarTests();
  } finally {
    for (const [ruta, contenido] of contenidos) writeFileSync(ruta, contenido);
  }
  const descripciones = resultado.fallidos.map((fallido) => describirFallido(fallido, esperados));
  if (!resultado.cargado || resultado.total !== totalControl) {
    // Un error de carga no demuestra que un test detecte la mutación.
    console.log(`ERROR       ${nombre}: no se han ejecutado todos los tests`);
    console.log([...descripciones, resultado.salida].join('\n'));
    return false;
  }
  if (resultado.fallidos.length === 0) {
    console.log(`SOBREVIVE   ${nombre}`);
    return false;
  }
  const ausentes = esperados.filter((e) => !resultado.fallidos.some((f) => f.titulo.includes(e)));
  console.log(
    `${ausentes.length === 0 ? 'DETECTADA  ' : 'OTRO TEST  '} ${nombre} (${resultado.fallidos.length})`,
  );
  for (const descripcion of descripciones) console.log(descripcion);
  for (const ausente of ausentes) console.log(`              FALTA: ${ausente}`);
  return ausentes.length === 0;
}

// --- Comprobaciones previas: aún no hay copia que borrar ----------------------------------------------------------
if (!esListaDe(TESTS, esTexto)) abortar('TESTS debe ser una lista de archivos');
if (!esListaDe(MUTACIONES, esMutacion)) {
  abortar('MUTACIONES está vacía, o alguna está incompleta o sale de la copia');
}
if (existsSync(COPIA)) abortar(`ya existe ${COPIA}`);
if (await hayAlguienEn(3000)) abortar('hay algo en el puerto 3000: para "pnpm dev" (misma BD)');
if (PAQUETE === 'e2e' && (await hayAlguienEn(3100))) {
  abortar('hay algo en el puerto 3100: lo necesita la API de los E2E');
}

// --- Copia, control, mutaciones y filas ---------------------------------------------------------------------------
let esCorrecto = true;
try {
  crearCopia();
  const filasAntes = contarFilas();
  console.log('Filas antes:  ', JSON.stringify(filasAntes));

  const control = ejecutarTests();
  if (!control.cargado || control.fallidos.length > 0) {
    const descripciones = control.fallidos.map((fallido) => describirFallido(fallido));
    console.error(['CONTROL FALLIDO', ...descripciones, control.salida].join('\n'));
    esCorrecto = false;
  } else {
    console.log(`Control: ${control.total} tests en verde\n`);
    let detectadas = 0;
    for (const mutacion of MUTACIONES) {
      if (probarMutacion(mutacion, control.total)) detectadas += 1;
    }
    console.log(`\nDetectadas: ${detectadas} de ${MUTACIONES.length}`);
    if (detectadas !== MUTACIONES.length) esCorrecto = false;
  }

  const filasDespues = contarFilas();
  console.log('\nFilas después:', JSON.stringify(filasDespues));
  // Se miran las tablas de los dos recuentos: también es un error que aparezca o desaparezca una.
  for (const tabla of Object.keys({ ...filasAntes, ...filasDespues })) {
    if (filasAntes[tabla] !== filasDespues[tabla]) {
      console.error(`FILAS DISTINTAS en ${tabla}: ${filasAntes[tabla]} → ${filasDespues[tabla]}`);
      esCorrecto = false;
    }
  }
} catch (error) {
  console.error('ERROR INESPERADO', error);
  esCorrecto = false;
} finally {
  // COPIA es una ruta fija junto a la lista, y no existía al empezar: la ha creado esta ejecución.
  rmSync(COPIA, { recursive: true, force: true });
  rmSync(INFORME, { force: true });
  console.log(existsSync(COPIA) ? `\nNO SE HA BORRADO ${COPIA}` : '\nCopia borrada');
  if (existsSync(COPIA)) esCorrecto = false;
}
console.log(esCorrecto ? 'RESULTADO: correcto' : 'RESULTADO: con errores');
process.exit(esCorrecto ? 0 : 1);
