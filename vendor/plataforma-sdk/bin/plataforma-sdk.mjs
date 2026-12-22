#!/usr/bin/env node
/* eslint-disable no-undef -- script de Node que corre en el repo del sitio */
/**
 * Trae el SDK vigente de la plataforma a `vendor/plataforma-sdk/` del sitio (sprint 17a-1). Sin copiar a mano, sin
 * publicar un paquete y sin dependencias (Node 18 o más nuevo).
 *
 *     npm run plataforma:sdk                           trae la versión vigente (reemplaza vendor/plataforma-sdk/ entera)
 *     npm run plataforma:sdk -- --revisar              solo dice si está al día
 *     npm run plataforma:sdk -- --destino pruebas      desde el entorno de pruebas
 *     node …/plataforma-sdk.mjs --sitio ../otro-sitio  para otro sitio (desde el repo de la plataforma, por ejemplo)
 *
 * Usa la MISMA llave que `plataforma:sincronizar` (alcance `sitio:sincronizar`): la variable
 * PLATAFORMA_LLAVE_SINCRONIZAR o `.dev.vars` del sitio. Nunca va en el repo.
 *
 * El sitio lo usa como un paquete local: en su package.json, "@plataforma/sdk": "file:vendor/plataforma-sdk". La
 * carpeta se sube al repo del sitio (el build no necesita a la plataforma). Guía: docs/tienda-en-sitios.md.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const DESTINOS = {
  produccion: 'https://portal.equatorial.dev',
  pruebas: 'https://portal-pruebas.equatorial.dev',
};
const KEY_VAR = 'PLATAFORMA_LLAVE_SINCRONIZAR';
const CARPETA = join('vendor', 'plataforma-sdk');
const DEPENDENCIA = 'file:vendor/plataforma-sdk';

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, text) => (color ? `\u001b[${code}m${text}\u001b[0m` : text);
const bold = (t) => paint('1', t);
const green = (t) => paint('32', t);
const yellow = (t) => paint('33', t);
const red = (t) => paint('31', t);
const dim = (t) => paint('2', t);

class Problem extends Error {
  constructor(message, hint) {
    super(message);
    this.hint = hint;
  }
}

function fail(error) {
  console.error(
    `\n${red('✗')} ${error instanceof Problem ? error.message : `Algo salió mal: ${error?.message ?? error}`}`,
  );
  if (error instanceof Problem && error.hint) console.error(`  ${error.hint}`);
  // exitCode y no process.exit(): en Windows, salir así con conexiones de fetch abiertas hace caer a Node
  // («Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)»). Node sale solo, con este código.
  process.exitCode = 1;
}

function parseArgs(argv) {
  const args = { revisar: false, destino: 'produccion', url: null, sitio: '.' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--revisar') args.revisar = true;
    else if (a === '--destino') args.destino = argv[++i];
    else if (a === '--url') args.url = argv[++i];
    else if (a === '--sitio') args.sitio = argv[++i];
    else if (a === '--ayuda' || a === '-h' || a === '--help') args.ayuda = true;
    else
      throw new Problem(
        `No conozco la opción «${a}».`,
        'Opciones: --revisar, --destino pruebas, --url <dirección>, --sitio <carpeta>.',
      );
  }
  if (!args.url && !DESTINOS[args.destino])
    throw new Problem(
      `El destino «${args.destino}» no existe.`,
      'Usa --destino pruebas (o nada, para producción).',
    );
  return args;
}

function readDevVars(root) {
  const file = join(root, '.dev.vars');
  if (!existsSync(file)) return null;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(new RegExp(`^\\s*${KEY_VAR}\\s*=\\s*"?([^"\\s]+)"?\\s*$`));
    if (m) return m[1];
  }
  return null;
}

/** La llave nunca puede estar en un archivo que git sigue (la misma regla que plataforma:sincronizar). */
function ensureKeyNotTracked(root, key) {
  let tracked;
  try {
    tracked = execFileSync('git', ['ls-files', '-z'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return;
  }
  for (const file of tracked.split('\0').filter(Boolean)) {
    const path = join(root, file);
    try {
      if (statSync(path).size > 2 * 1024 * 1024) continue;
      if (readFileSync(path, 'utf8').includes(key))
        throw new Problem(
          `La llave de sincronizar está en ${file}, un archivo que git sigue. No sigo así.`,
          'Sácala de ahí (git rm --cached .dev.vars y agrégalo a .gitignore), crea otra en la consola y revoca la vieja.',
        );
    } catch (error) {
      if (error instanceof Problem) throw error;
    }
  }
}

function loadKey(root) {
  const key = process.env[KEY_VAR]?.trim() || readDevVars(root);
  if (!key)
    throw new Problem(
      'Falta la llave de sincronizar.',
      `Créala en la consola (ficha del cliente → Sitio → Sincronizar) y ponla en ${KEY_VAR} o en .dev.vars.`,
    );
  if (!key.startsWith('pk_'))
    throw new Problem(`La llave de ${KEY_VAR} no parece una llave (empieza con pk_).`);
  ensureKeyNotTracked(root, key);
  return key;
}

async function get(base, key, path) {
  let res;
  try {
    res = await fetch(`${base}/v1${path}`, { headers: { Authorization: `Bearer ${key}` } });
  } catch (error) {
    throw new Problem(
      `No pude conectar con ${base}: ${error.cause?.code ?? error.message}.`,
      'Revisa tu conexión o la dirección (--destino / --url).',
    );
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401)
    throw new Problem('La llave no sirve.', 'Está revocada o mal copiada: crea otra en la consola.');
  if (res.status === 403)
    throw new Problem(
      'Esta llave no tiene permiso para traer el SDK.',
      'Usa la llave de sincronizar, no la del sitio.',
    );
  if (res.status !== 200 || !data)
    throw new Problem(`La plataforma respondió ${res.status}${data?.error ? `: ${data.error}` : ''}.`);
  return data;
}

/** Cada archivo queda dentro de vendor/plataforma-sdk/ (nunca una ruta que se salga). */
function safePath(folder, path) {
  const target = resolve(folder, path);
  if (!/^[\w./-]+$/.test(path) || path.includes('..') || !target.startsWith(`${folder}${sep}`))
    throw new Problem(`La plataforma mandó una ruta que no acepto: «${path}».`);
  return target;
}

function currentVersion(folder) {
  try {
    return readFileSync(join(folder, 'VERSION'), 'utf8').trim() || null;
  } catch {
    return null;
  }
}

/** ¿El package.json del sitio ya usa la copia? */
function dependencyNote(root) {
  try {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    const dep = pkg.dependencies?.['@plataforma/sdk'] ?? pkg.devDependencies?.['@plataforma/sdk'];
    if (dep === DEPENDENCIA) return null;
    return `En el package.json del sitio, "@plataforma/sdk": "${DEPENDENCIA}" (hoy: ${dep ? `"${dep}"` : 'no está'}), y después npm install.`;
  } catch {
    return `Agrega "@plataforma/sdk": "${DEPENDENCIA}" a las dependencias del sitio y corre npm install.`;
  }
}

/**
 * W1: PLATAFORMA.md (el contrato del sitio con la plataforma) va también a la raíz del sitio, donde lo leen las
 * personas y los asistentes. No se edita a mano: `plataforma:sincronizar` avisa si quedó atrasado. ¿Cambió algo?
 */
function copyGuide(root, folder) {
  const guide = join(folder, 'PLATAFORMA.md');
  if (!existsSync(guide)) return false;
  const text = readFileSync(guide, 'utf8');
  const target = join(root, 'PLATAFORMA.md');
  if (existsSync(target) && readFileSync(target, 'utf8') === text) return false;
  writeFileSync(target, text);
  return true;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.ayuda) {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]);
    return;
  }
  const root = resolve(args.sitio);
  const folder = join(root, CARPETA);
  const base = (args.url ?? process.env.PLATAFORMA_URL ?? DESTINOS[args.destino]).replace(/\/$/, '');
  const key = loadKey(root);
  const before = currentVersion(folder);

  if (args.revisar) {
    const { version } = await get(base, key, '/sitio/sdk/version');
    if (before === version) console.log(`${green('✓')} El SDK del sitio está al día (${version}).`);
    else
      console.log(
        `${yellow('!')} El SDK del sitio ${before ? `está atrasado (${before} → ${version})` : `no está en ${CARPETA.split(sep).join('/')}/`}: corre ${bold('npm run plataforma:sdk')}.`,
      );
    return;
  }

  const { version, archivos } = await get(base, key, '/sitio/sdk');
  if (typeof version !== 'string' || !archivos || typeof archivos !== 'object')
    throw new Problem('La respuesta de la plataforma no es un SDK.');
  if (before === version) {
    const repaired = copyGuide(root, folder);
    console.log(
      `${green('✓')} El SDK ya estaba al día (${version}).${repaired ? ' Puse al día PLATAFORMA.md.' : ' No cambié nada.'}`,
    );
    return;
  }
  const targets = Object.entries(archivos).map(([path, text]) => [safePath(folder, path), String(text)]);
  // La carpeta es SOLO del SDK: se reemplaza entera (así no quedan archivos viejos).
  rmSync(folder, { recursive: true, force: true });
  for (const [target, text] of targets) {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
  // W1: PLATAFORMA.md (el contrato del sitio con la plataforma) también va a la raíz del sitio, donde lo leen las
  // personas y los asistentes. No se edita a mano: `plataforma:sincronizar` avisa si quedó atrasado.
  copyGuide(root, folder);
  console.log(
    `${green('✓')} SDK ${before ? `actualizado: ${before} → ${version}` : `traído: ${version}`} (${targets.length} archivos en ${relative(process.cwd(), folder) || '.'}).`,
  );
  const note = dependencyNote(root);
  if (note) console.log(`${yellow('!')} ${note}`);
  console.log(
    dim('Revisa que el sitio compile (npm run check o astro check) y sube la carpeta al repo del sitio.'),
  );
}

main().catch(fail);
