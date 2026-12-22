#!/usr/bin/env node
/* eslint-disable no-undef -- comando de Node para el repo del sitio, no parte del Worker ni del navegador */
/**
 * plataforma-sincronizar (sprint 16c): sincroniza el sitio con la plataforma, sin ZIP.
 *
 * Un solo archivo, sin dependencias (Node 18 o más nuevo). Se copia al repo del sitio (por ejemplo a
 * `scripts/plataforma-sincronizar.mjs`) y se agrega a su package.json:
 *
 *     "plataforma:sincronizar": "node scripts/plataforma-sincronizar.mjs"
 *
 * Uso:
 *     npm run plataforma:sincronizar                      muestra las diferencias, aplica lo que solo agrega y
 *                                                         lista lo que queda esperando confirmación en la consola
 *     npm run plataforma:sincronizar -- --revisar         solo muestra; no escribe nada
 *     npm run plataforma:sincronizar -- --destino pruebas contra el entorno de pruebas
 *     npm run plataforma:sincronizar -- --url http://…    contra otra dirección (desarrollo local)
 *     npm run plataforma:sincronizar -- --carpeta ruta    otra carpeta que no sea ./plataforma
 *     npm run plataforma:sincronizar -- --validar         (W1) solo revisa la carpeta contra el formato, con el archivo
 *                                                         y la línea de cada problema: sin llave y sin conectarse.
 *                                                         El sitio lo tiene como `npm run plataforma:validar`.
 *     npm run plataforma:sincronizar -- --catalogo        (W2) sube plataforma/tienda/catalogo.json y sus fotos a la
 *                                                         tienda del cliente (el motor de «Importar catálogo»): agrega
 *                                                         y actualiza lo que cargó el sitio, nunca borra, nunca pisa lo
 *                                                         que el cliente editó y el stock solo se pone al crear. Con
 *                                                         --revisar solo muestra. El sitio lo tiene como
 *                                                         `npm run plataforma:catalogo`.
 *
 * La llave (alcance `sitio:sincronizar`) se lee de la variable PLATAFORMA_LLAVE_SINCRONIZAR o de `.dev.vars`. Nunca va
 * al repo: el comando se niega a correr si la encuentra en un archivo que git sigue.
 *
 * Lee la carpeta `plataforma/` del sitio (formato: docs/formato-sitio.md del repo de la plataforma):
 *
 *     plataforma/paginas.json             { pages: [{ key, name, route, blockPrefixes? }], collections: [...] }
 *     plataforma/bloques.json             [{ key, page, section, label, help, control, level, maxLength, ... }]
 *     plataforma/colecciones/<clave>.json una definición de colección personalizada por archivo
 *     plataforma/formularios/<clave>.json { key, label, active, fields: [...] }
 *     plataforma/semilla/<clave>.json     los elementos de la colección <clave>: [{ idOrigen, slug, estado, orden, datos }]
 *     plataforma/fotos/…                  los archivos de las fotos
 *
 * No hay lista de fotos: una foto se cita desde los datos (el `value` de un bloque de imagen o dentro de `datos`) como
 * { "src": "/fotos/<ruta>", "alt": "…", "width": n, "height": n }, y el comando arma la lista recorriendo esas citas.
 * El cliente lo decide la llave; si existe `plataforma/config.json` y nombra otro cliente, es un error.
 *
 * También acepta el formato del paquete de antes: `plataforma/migracion.json` (el mismo del .zip) con sus fotos en
 * `plataforma/fotos/`. Guía: docs/sincronizar-sitios.md (repo de la plataforma).
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative, resolve, sep } from 'node:path';

const DESTINOS = {
  produccion: 'https://portal.equatorial.dev',
  pruebas: 'https://portal-pruebas.equatorial.dev',
};
const KEY_VAR = 'PLATAFORMA_LLAVE_SINCRONIZAR';
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const COLLECTION_KEY = /^[a-z][a-zA-Z0-9]{1,39}$/;
const FIELD_NAME = /^[a-z][a-zA-Z0-9]{0,39}$/;
const FORM_KEY = /^[a-z][a-zA-Z0-9]*(?:-[a-zA-Z0-9]+)*$/;
const BLOCK_KEY = /^[a-z0-9][a-zA-Z0-9]*(?:\.[a-z0-9][a-zA-Z0-9]*){2}$/;

// ---------------------------------------------------------------------------
// Salida
// ---------------------------------------------------------------------------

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
  if (error instanceof Problem) {
    console.error(`\n${red('✗')} ${error.message}`);
    if (error.hint) console.error(`  ${error.hint}`);
  } else {
    console.error(`\n${red('✗')} Algo salió mal: ${error?.message ?? error}`);
  }
  // exitCode y no process.exit(): en Windows, salir así con conexiones de fetch abiertas hace caer a Node
  // («Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)»). Node sale solo, con este código.
  process.exitCode = 1;
}

// ---------------------------------------------------------------------------
// Argumentos y llave
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = {
    revisar: false,
    validar: false,
    catalogo: false,
    destino: 'produccion',
    url: null,
    carpeta: 'plataforma',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--revisar') args.revisar = true;
    else if (a === '--validar') args.validar = true;
    else if (a === '--catalogo') args.catalogo = true;
    else if (a === '--destino') args.destino = argv[++i];
    else if (a === '--url') args.url = argv[++i];
    else if (a === '--carpeta') args.carpeta = argv[++i];
    else if (a === '--ayuda' || a === '-h' || a === '--help') args.ayuda = true;
    else
      throw new Problem(
        `No conozco la opción «${a}».`,
        'Opciones: --revisar, --validar, --catalogo, --destino pruebas, --url <dirección>, --carpeta <ruta>.',
      );
  }
  if (!args.url && !DESTINOS[args.destino])
    throw new Problem(
      `El destino «${args.destino}» no existe.`,
      'Usa --destino pruebas (o nada, para producción).',
    );
  return args;
}

function git(args, cwd) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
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

/** La llave nunca puede estar en un archivo que git sigue. */
function ensureKeyNotTracked(root, key) {
  const tracked = git(['ls-files', '-z'], root);
  if (tracked === null) return; // No es un repo de git: no hay nada que filtrar.
  for (const file of tracked.split('\0').filter(Boolean)) {
    const path = join(root, file);
    let text;
    try {
      if (statSync(path).size > 2 * 1024 * 1024) continue;
      text = readFileSync(path, 'utf8');
    } catch {
      continue;
    }
    if (text.includes(key))
      throw new Problem(
        `La llave de sincronizar está en ${file}, un archivo que git sigue. No sincronizo así.`,
        `Sácala de ahí (si es .dev.vars: git rm --cached .dev.vars y agrégalo a .gitignore), crea una llave nueva en la consola (ficha → Sitio → Sincronizar) y revoca la vieja en Conexiones.`,
      );
  }
}

function loadKey(root) {
  const key = process.env[KEY_VAR]?.trim() || readDevVars(root);
  if (!key)
    throw new Problem(
      `Falta la llave de sincronizar.`,
      `Créala en la consola (ficha del cliente → Sitio → Sincronizar) y ponla en ${KEY_VAR} o en .dev.vars como ${KEY_VAR}=pk_…`,
    );
  if (!key.startsWith('pk_'))
    throw new Problem(`La llave de ${KEY_VAR} no parece una llave (empieza con pk_).`);
  ensureKeyNotTracked(root, key);
  return key;
}

// ---------------------------------------------------------------------------
// Leer la carpeta plataforma/
// ---------------------------------------------------------------------------

/** Cada elemento del envío recuerda de qué archivo salió, para decir el archivo y la línea de un error. */
const sources = new Map();
const remember = (path, file, text, start = 0) => sources.set(path, { file, text, start });

function lineAt(text, offset) {
  return text.slice(0, Math.max(0, offset)).split('\n').length;
}

/** La línea de un error de JSON.parse (cada versión de Node lo dice distinto). */
function jsonErrorLine(text, message) {
  const line = message.match(/\(line (\d+) column \d+\)/);
  if (line) return Number(line[1]);
  const pos = message.match(/position (\d+)/);
  if (pos) return lineAt(text, Number(pos[1]));
  if (/end of (JSON )?input/i.test(message)) return text.split('\n').length;
  // «Unexpected token 'o', ..."ias": [\n  oops"... is not valid JSON»: el trozo citado termina poco después del error.
  const near = message.match(/Unexpected token '(.)', (?:\.\.\.)?"([\s\S]*?)"(?:\.\.\.)? is not valid JSON/);
  if (near) {
    const at = text.indexOf(near[2]);
    if (at >= 0) {
      const token = text.indexOf(near[1], at + Math.max(0, near[2].indexOf(near[1], 1)));
      return lineAt(text, token >= 0 ? token : at);
    }
  }
  return 1;
}

function readJson(root, file) {
  const path = join(root, file);
  const text = readFileSync(path, 'utf8');
  try {
    return { value: JSON.parse(text), text };
  } catch (error) {
    throw new Problem(
      `${file}, línea ${jsonErrorLine(text, String(error.message))}: no es un JSON válido (${error.message}).`,
    );
  }
}

const jsonFiles = (dir) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .sort()
    : [];

/** Dónde empieza el elemento `index` de una lista JSON dentro del texto (aprox.: el `{` número index+1). */
function itemOffset(text, index) {
  let depth = 0;
  let seen = -1;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '[' || ch === '{') {
      if (ch === '{' && depth === 1 && ++seen === index) return i;
      depth++;
    } else if (ch === ']' || ch === '}') depth--;
  }
  return 0;
}

const PHOTO_PREFIX = '/fotos/';

/** «archivo, línea N» donde aparece `needle` dentro del elemento `top` del envío (`bloques[3]`). */
function whereIs(top, needle) {
  const src = sources.get(top);
  if (!src) return top;
  const found = src.text.indexOf(needle, src.start);
  return `${src.file}, línea ${lineAt(src.text, found >= 0 ? found : src.start)}`;
}

/** Recorre un valor (el `value` de un bloque o los `datos` de un elemento) y anota cada foto citada. */
function collectPhotos(value, top, list) {
  if (Array.isArray(value)) {
    for (const v of value) collectPhotos(v, top, list);
    return;
  }
  if (!value || typeof value !== 'object') return;
  if (typeof value.src === 'string' && value.src.startsWith(PHOTO_PREFIX)) {
    const origen = value.src;
    if (list.some((p) => p.origen === origen)) return;
    let archivo;
    try {
      archivo = decodeURIComponent(origen.slice(PHOTO_PREFIX.length).split(/[?#]/)[0]);
    } catch {
      archivo = origen.slice(PHOTO_PREFIX.length);
    }
    list.push({
      origen,
      archivo,
      alt: typeof value.alt === 'string' ? value.alt.trim() : '',
      ancho: value.width,
      alto: value.height,
      desde: whereIs(top, JSON.stringify(origen)),
    });
    return;
  }
  for (const v of Object.values(value)) collectPhotos(v, top, list);
}

/**
 * Un texto enriquecido escrito como texto plano («Primer párrafo.\n\nSegundo.») pasa al formato de la plataforma:
 * un párrafo por bloque separado con una línea en blanco. Vacío = sin valor. Lo demás se manda tal cual.
 */
function richFromPlain(value) {
  if (typeof value !== 'string') return { value, converted: false };
  const paragraphs = value
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.replace(/\s*\r?\n\s*/g, ' ').trim())
    .filter(Boolean);
  return {
    value: paragraphs.length ? paragraphs.map((text) => ({ type: 'paragraph', content: [{ text }] })) : null,
    converted: true,
  };
}

/** Pasa a párrafos los textos enriquecidos escritos como texto plano (bloques `rich` y campos `rich` de la semilla). */
function normalizeRichText(payload) {
  let count = 0;
  for (const b of payload.bloques) {
    if (b?.control !== 'rich') continue;
    const r = richFromPlain(b.value);
    if (r.converted) {
      b.value = r.value;
      count++;
    }
  }
  const richFields = new Map(
    payload.colecciones.map((c) => [
      c?.key,
      (c?.fields ?? []).filter((f) => f?.control === 'rich').map((f) => f.name),
    ]),
  );
  for (const e of payload.elementos) {
    for (const name of richFields.get(e?.coleccion) ?? []) {
      if (!e.datos || !(name in e.datos)) continue;
      const r = richFromPlain(e.datos[name]);
      if (r.converted) {
        e.datos[name] = r.value;
        count++;
      }
    }
  }
  return count;
}

function readFolder(root, folder) {
  const base = resolve(root, folder);
  const rel = (f) => relative(root, join(base, f)).replaceAll('\\', '/');
  if (!existsSync(base))
    throw new Problem(
      `No encuentro la carpeta ${folder}/ en ${root}.`,
      'Corre el comando desde la raíz del repo del sitio, o usa --carpeta.',
    );

  const payload = {
    version: 1,
    cliente: null,
    sitio: { repo: null, commit: null },
    colecciones: [],
    formularios: [],
    bloques: [],
    elementos: [],
    fotos: [],
    paginas: null,
  };
  const photoFiles = [];

  // El cliente lo decide la llave. `config.json` es opcional: si existe y nombra otro cliente, la plataforma lo rechaza.
  if (existsSync(join(base, 'config.json'))) {
    const { value } = readJson(root, rel('config.json'));
    payload.cliente = typeof value?.cliente === 'string' && value.cliente ? value.cliente : null;
  }

  const legacy = existsSync(join(base, 'migracion.json'));
  if (legacy) {
    const { value, text } = readJson(root, rel('migracion.json'));
    for (const kind of ['colecciones', 'formularios', 'bloques', 'elementos']) {
      (value[kind] ?? []).forEach((item, i) => {
        remember(
          `${kind}[${payload[kind].length}]`,
          rel('migracion.json'),
          text,
          itemOffset(text.slice(text.indexOf(`"${kind}"`)), i) + text.indexOf(`"${kind}"`),
        );
        payload[kind].push(item);
      });
    }
    for (const foto of value.fotos ?? [])
      photoFiles.push({
        origen: foto.origen,
        archivo: foto.ruta.replace(/^fotos\//, ''),
        alt: foto.alt,
        ancho: foto.ancho,
        alto: foto.alto,
        desde: rel('migracion.json'),
      });
  } else {
    for (const f of jsonFiles(join(base, 'colecciones'))) {
      const { value, text } = readJson(root, rel(`colecciones/${f}`));
      remember(`colecciones[${payload.colecciones.length}]`, rel(`colecciones/${f}`), text);
      payload.colecciones.push(value);
    }
    for (const f of jsonFiles(join(base, 'formularios'))) {
      const { value, text } = readJson(root, rel(`formularios/${f}`));
      remember(`formularios[${payload.formularios.length}]`, rel(`formularios/${f}`), text);
      payload.formularios.push(value);
    }
    if (existsSync(join(base, 'bloques.json'))) {
      const { value, text } = readJson(root, rel('bloques.json'));
      if (!Array.isArray(value))
        throw new Problem(`${rel('bloques.json')}: tiene que ser una lista de bloques.`);
      value.forEach((b, i) => {
        remember(`bloques[${payload.bloques.length}]`, rel('bloques.json'), text, itemOffset(text, i));
        payload.bloques.push(b);
      });
    }
    // semilla/<clave>.json: los elementos de la colección <clave>; la colección sale del nombre del archivo.
    for (const f of jsonFiles(join(base, 'semilla'))) {
      const file = rel(`semilla/${f}`);
      const coleccion = f.replace(/\.json$/, '');
      const { value, text } = readJson(root, file);
      if (!Array.isArray(value)) throw new Problem(`${file}: tiene que ser una lista de elementos.`);
      value.forEach((e, i) => {
        const at = `${file}, línea ${lineAt(text, itemOffset(text, i))}`;
        if (!e || typeof e !== 'object' || Array.isArray(e))
          throw new Problem(`${at}: cada elemento es un objeto { idOrigen, slug, estado, orden, datos }.`);
        if (e.coleccion !== undefined && e.coleccion !== coleccion)
          throw new Problem(
            `${at}: el elemento dice ser de «${e.coleccion}», pero está en semilla/${f}.`,
            `Cada archivo de semilla/ lleva solo elementos de la colección de su nombre.`,
          );
        remember(`elementos[${payload.elementos.length}]`, file, text, itemOffset(text, i));
        payload.elementos.push({ coleccion, ...e });
      });
    }
    // Las fotos no tienen lista propia: se citan desde los datos como { src: "/fotos/<ruta>", alt, width, height }.
    payload.bloques.forEach((b, i) => collectPhotos(b?.value, `bloques[${i}]`, photoFiles));
    payload.elementos.forEach((e, i) => collectPhotos(e?.datos, `elementos[${i}]`, photoFiles));
  }
  if (existsSync(join(base, 'paginas.json'))) {
    const { value, text } = readJson(root, rel('paginas.json'));
    remember('paginas', rel('paginas.json'), text);
    payload.paginas = value;
  }

  // Fotos: huella, peso, medidas.
  const photos = [];
  const photosDir = join(base, 'fotos');
  photoFiles.forEach((f) => {
    const where = f.desde;
    if (!f.origen || !f.archivo) throw new Problem(`${where}: cada foto necesita «origen» y «archivo».`);
    if (!f.alt)
      throw new Problem(
        `${where}: la foto ${f.origen} no tiene «alt».`,
        'Escribe qué muestra la foto: { "src": "…", "alt": "…", "width": n, "height": n }.',
      );
    const path = resolve(photosDir, f.archivo);
    if (!path.startsWith(photosDir + sep))
      throw new Problem(`${where}: la foto ${f.origen} apunta fuera de ${rel('fotos')}/.`);
    if (!existsSync(path) || !statSync(path).isFile())
      throw new Problem(
        `${where}: cita ${f.origen}, pero no encuentro ${rel(`fotos/${f.archivo}`)}.`,
        'Agrega el archivo a plataforma/fotos/ o corrige la ruta en «src».',
      );
    const bytes = readFileSync(path);
    if (bytes.byteLength > MAX_PHOTO_BYTES)
      throw new Problem(
        `La foto ${rel(`fotos/${f.archivo}`)} pesa ${(bytes.byteLength / 1024 / 1024).toFixed(1)} MB: el máximo es 2 MB.`,
        'Achícala (por ejemplo a 2000 px de ancho en WebP) y vuelve a correr el comando.',
      );
    const size = imageSize(bytes);
    if (!size) throw new Problem(`La foto ${rel(`fotos/${f.archivo}`)} no es PNG, JPG ni WebP.`);
    photos.push({
      origen: f.origen,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      bytes: bytes.byteLength,
      ancho: Number(f.ancho) || size.width,
      alto: Number(f.alto) || size.height,
      alt: String(f.alt),
      path,
    });
  });
  payload.fotos = photos.map(({ path: _path, ...p }) => p);
  return { payload, photos };
}

/** Ancho y alto de un PNG, JPG o WebP leyendo su cabecera. */
function imageSize(b) {
  if (b.length > 24 && b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG')
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
        return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
      i += 2 + len;
    }
    return null;
  }
  if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = b.toString('ascii', 12, 16);
    if (chunk === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (chunk === 'VP8L') {
      const v = b.readUInt32LE(21);
      return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Validación local (antes de mandar nada): claves mal formadas con su archivo y su línea
// ---------------------------------------------------------------------------

/** «archivo, línea N» de una ruta del envío (`colecciones[2].fields[1].name`), buscando el valor dentro del elemento. */
function locate(payload, path) {
  const top = path.match(/^([a-z]+(?:\[\d+\])?)/)?.[1];
  const src = top ? sources.get(top) : null;
  if (!src) return path;
  let value = payload;
  for (const part of path.match(/[^.[\]]+/g) ?? []) value = value?.[/^\d+$/.test(part) ? Number(part) : part];
  let offset = src.start;
  if (value !== undefined && typeof value !== 'object') {
    const found = src.text.indexOf(JSON.stringify(value), src.start);
    if (found >= 0) offset = found;
  }
  return `${src.file}, línea ${lineAt(src.text, offset)}`;
}

function checkKeys(payload) {
  const issues = [];
  const bad = (path, message) => issues.push(`${locate(payload, path)}: ${message}`);
  payload.colecciones.forEach((c, i) => {
    if (!COLLECTION_KEY.test(c?.key ?? ''))
      bad(
        `colecciones[${i}].key`,
        `la clave «${c?.key}» de la colección empieza con minúscula y solo lleva letras y números.`,
      );
    const walk = (fields, path) =>
      (fields ?? []).forEach((f, j) => {
        if (!FIELD_NAME.test(f?.name ?? ''))
          bad(
            `${path}[${j}].name`,
            `el campo «${f?.name}» empieza con minúscula y solo lleva letras y números.`,
          );
        if (f?.fields) walk(f.fields, `${path}[${j}].fields`);
      });
    walk(c?.fields, `colecciones[${i}].fields`);
  });
  payload.formularios.forEach((f, i) => {
    if (!FORM_KEY.test(f?.key ?? ''))
      bad(`formularios[${i}].key`, `la clave «${f?.key}» del formulario no es válida.`);
  });
  payload.bloques.forEach((b, i) => {
    if (!BLOCK_KEY.test(b?.key ?? ''))
      bad(`bloques[${i}].key`, `la clave «${b?.key}» no tiene el formato pagina.seccion.campo.`);
  });
  if (issues.length)
    throw new Problem(
      issues.length === 1 ? 'Hay una clave mal formada:' : `Hay ${issues.length} claves mal formadas:`,
      issues.slice(0, 20).join('\n  '),
    );
}

// ---------------------------------------------------------------------------
// W1 · `--validar`: la carpeta contra el formato, sin llave y sin conectarse
// ---------------------------------------------------------------------------

// Las mismas listas que la plataforma (packages/core): las vigila packages/sdk/test/validar.test.mjs.
const CUSTOM_CONTROLS = [
  'text',
  'textLong',
  'rich',
  'slug',
  'date',
  'url',
  'link',
  'number',
  'checkbox',
  'option',
  'options',
  'textList',
  'image',
  'gallery',
  'video_youtube',
  'videos_youtube',
  'relation',
  'group',
];
const FORM_FIELD_TYPES = ['text', 'email', 'phone', 'textLong', 'option', 'file'];
const BLOCK_CONTROLS = ['text', 'textLong', 'rich', 'url', 'image'];
const BLOCK_LEVELS = ['content', 'system'];
const ITEM_STATES = ['visible', 'hidden', 'scheduled'];
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const filled = (v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0);

/** Revisa la forma de todo lo que se va a mandar (lo que la plataforma rechazaría), con archivo y línea. */
function checkShapes(payload) {
  const issues = [];
  const bad = (path, message) => issues.push(`${locate(payload, path)}: ${message}`);

  // Colecciones
  const collections = new Map();
  payload.colecciones.forEach((c, i) => {
    const at = `colecciones[${i}]`;
    if (!isObj(c)) return bad(at, 'cada colección es un objeto.');
    if (collections.has(c.key)) bad(`${at}.key`, `la colección «${c.key}» está dos veces.`);
    collections.set(c.key, c);
    for (const prop of ['label', 'singular'])
      if (typeof c[prop] !== 'string' || !c[prop].trim()) bad(`${at}.${prop}`, `falta «${prop}».`);
    if (!['f', 'm'].includes(c.gender)) bad(`${at}.gender`, '«gender» es "f" o "m".');
    const fields = Array.isArray(c.fields) ? c.fields : [];
    if (!fields.length) bad(`${at}.fields`, 'agrega al menos un campo.');
    const names = new Set();
    fields.forEach((f, j) => {
      const fp = `${at}.fields[${j}]`;
      if (names.has(f?.name)) bad(`${fp}.name`, `el campo «${f?.name}» está repetido.`);
      names.add(f?.name);
      if (!CUSTOM_CONTROLS.includes(f?.control))
        bad(`${fp}.control`, `el tipo «${f?.control}» no existe (usa: ${CUSTOM_CONTROLS.join(', ')}).`);
      if (['option', 'options'].includes(f?.control) && !(Array.isArray(f.options) && f.options.length))
        bad(`${fp}.options`, 'un campo de opción necesita al menos una opción.');
      if (f?.control === 'slug' && !fields.some((x) => x?.name === f.from))
        bad(`${fp}.from`, 'un campo slug necesita «from» con el nombre de otro campo.');
      if (typeof f?.required !== 'boolean' && f?.required !== undefined)
        bad(`${fp}.required`, '«required» es true o false.');
    });
    if (!names.has(c.titleField))
      bad(`${at}.titleField`, `el campo «${c.titleField}» no existe en la colección.`);
    if (c.slugField !== undefined) {
      const f = fields.find((x) => x?.name === c.slugField);
      if (!f || f.control !== 'slug' || f.required !== true)
        bad(`${at}.slugField`, `«${c.slugField}» tiene que ser un campo slug obligatorio.`);
    }
    if (isObj(c.sortBy) && !names.has(c.sortBy.field))
      bad(`${at}.sortBy`, `no se puede ordenar por «${c.sortBy.field}»: no existe.`);
  });

  // Formularios
  const forms = new Set();
  payload.formularios.forEach((f, i) => {
    const at = `formularios[${i}]`;
    if (!isObj(f)) return bad(at, 'cada formulario es un objeto.');
    if (forms.has(f.key)) bad(`${at}.key`, `el formulario «${f.key}» está dos veces.`);
    forms.add(f.key);
    if (typeof f.label !== 'string' || !f.label.trim()) bad(`${at}.label`, 'falta «label».');
    const fields = Array.isArray(f.fields) ? f.fields : [];
    if (!fields.length || fields.length > 30) bad(`${at}.fields`, 'un formulario lleva de 1 a 30 campos.');
    const names = new Set();
    fields.forEach((c, j) => {
      const fp = `${at}.fields[${j}]`;
      if (!FIELD_NAME.test(c?.name ?? ''))
        bad(`${fp}.name`, `el campo «${c?.name}» empieza con minúscula y solo lleva letras y números.`);
      if (names.has(c?.name)) bad(`${fp}.name`, `el campo «${c?.name}» está repetido.`);
      names.add(c?.name);
      if (typeof c?.label !== 'string' || !c.label.trim()) bad(`${fp}.label`, 'falta «label».');
      if (!FORM_FIELD_TYPES.includes(c?.type))
        bad(`${fp}.type`, `el tipo «${c?.type}» no existe (usa: ${FORM_FIELD_TYPES.join(', ')}).`);
      if (c?.type === 'option' && !(Array.isArray(c.options) && c.options.length))
        bad(`${fp}.options`, 'un campo de opción necesita al menos una opción.');
      if (c?.type !== 'option' && c?.options !== undefined)
        bad(`${fp}.options`, 'solo los campos de tipo "option" llevan opciones.');
      // Sprint X1: el campo «Archivo» fija hasta cuántos archivos (1 a 5) y de cuántos MB cada uno (1 a 10).
      if (c?.type !== 'file' && (c?.maxFiles !== undefined || c?.maxMb !== undefined))
        bad(`${fp}`, 'solo los campos de tipo «file» llevan maxFiles y maxMb.');
      if (c?.type === 'file') {
        if (c.maxFiles !== undefined && !(Number.isInteger(c.maxFiles) && c.maxFiles >= 1 && c.maxFiles <= 5))
          bad(`${fp}.maxFiles`, 'debe ser un número entero de 1 a 5.');
        if (c.maxMb !== undefined && !(Number.isInteger(c.maxMb) && c.maxMb >= 1 && c.maxMb <= 10))
          bad(`${fp}.maxMb`, 'debe ser un número entero de 1 a 10 (MB por archivo).');
      }
    });
  });

  // Bloques
  const blocks = new Set();
  payload.bloques.forEach((b, i) => {
    const at = `bloques[${i}]`;
    if (!isObj(b)) return bad(at, 'cada bloque es un objeto.');
    if (blocks.has(b.key)) bad(`${at}.key`, `el bloque «${b.key}» está dos veces.`);
    blocks.add(b.key);
    for (const prop of ['page', 'section'])
      if (typeof b[prop] !== 'string' || !b[prop].trim())
        bad(`${at}.${prop}`, `falta «${prop}» (el nombre que ve el cliente en su portal).`);
    if (!BLOCK_CONTROLS.includes(b.control))
      bad(`${at}.control`, `el control «${b.control}» no existe (usa: ${BLOCK_CONTROLS.join(', ')}).`);
    if (!BLOCK_LEVELS.includes(b.level)) bad(`${at}.level`, '«level» es "content" o "system".');
    if (typeof b.label !== 'string' || !b.label.trim()) bad(`${at}.label`, 'falta «label».');
    if (typeof b.required !== 'boolean') bad(`${at}.required`, '«required» es true o false.');
    if (!Number.isInteger(b.order)) bad(`${at}.order`, '«order» es un número entero.');
    if (b.maxLength !== null && !Number.isInteger(b.maxLength))
      bad(
        `${at}.maxLength`,
        '«maxLength» es un entero o null (null si no tiene límite, como una foto); va siempre, también en null.',
      );
    if (
      typeof b.value === 'string' &&
      Number.isInteger(b.maxLength) &&
      b.control !== 'rich' &&
      b.value.length > b.maxLength
    )
      bad(`${at}.value`, `el texto pasa de ${b.maxLength} caracteres.`);
  });

  // Elementos de semilla
  const ids = new Set();
  payload.elementos.forEach((e, i) => {
    const at = `elementos[${i}]`;
    const def = collections.get(e.coleccion);
    if (!def)
      return bad(
        at,
        `la colección «${e.coleccion}» no está en colecciones/ (agrega colecciones/${e.coleccion}.json).`,
      );
    if (typeof e.idOrigen !== 'string' || !e.idOrigen)
      bad(`${at}.idOrigen`, 'cada elemento necesita «idOrigen» (un texto único y fijo).');
    else if (ids.has(e.idOrigen)) bad(`${at}.idOrigen`, `«${e.idOrigen}» está repetido.`);
    ids.add(e.idOrigen);
    if (!ITEM_STATES.includes(e.estado ?? 'visible'))
      bad(`${at}.estado`, `«estado» es ${ITEM_STATES.join(', ')}.`);
    if (e.orden !== undefined && !Number.isInteger(e.orden))
      bad(`${at}.orden`, '«orden» es un número entero.');
    if (!isObj(e.datos)) return bad(`${at}.datos`, '«datos» es un objeto con los campos de la colección.');
    if (def.slugField) {
      const slug = e.datos[def.slugField];
      if (typeof slug !== 'string' || !SLUG.test(slug))
        bad(
          `${at}.datos.${def.slugField}`,
          'la dirección va en minúsculas, números y guiones («mi-servicio»).',
        );
      else if (e.slug !== undefined && e.slug !== null && e.slug !== slug)
        bad(`${at}.slug`, `«slug» (${e.slug}) y datos.${def.slugField} (${slug}) tienen que ser iguales.`);
    }
    for (const f of Array.isArray(def.fields) ? def.fields : []) {
      const v = e.datos[f.name];
      const fp = `${at}.datos.${f.name}`;
      if (f.required && !filled(v)) {
        bad(at, `falta «${f.name}» (es obligatorio en ${e.coleccion}).`);
        continue;
      }
      if (!filled(v)) continue;
      if (f.control === 'number' && typeof v !== 'number')
        bad(fp, `«${f.name}» es un número (sin comillas).`);
      if (f.control === 'checkbox' && typeof v !== 'boolean') bad(fp, `«${f.name}» es true o false.`);
      if (f.control === 'option' && !(f.options ?? []).some((o) => o.value === v))
        bad(
          fp,
          `«${v}» no es una opción de «${f.name}» (${(f.options ?? []).map((o) => o.value).join(', ')}).`,
        );
      if (f.control === 'date' && !/^\d{4}-\d{2}(-\d{2})?$/.test(String(v)))
        bad(fp, `«${f.name}» es una fecha AAAA-MM-DD.`);
      if (f.control === 'image' && !(isObj(v) && typeof v.src === 'string'))
        bad(fp, `«${f.name}» es una foto { "src": "/fotos/…", "alt": "…" }.`);
      if (
        f.control === 'gallery' &&
        !(Array.isArray(v) && v.every((x) => isObj(x) && typeof x.src === 'string'))
      )
        bad(fp, `«${f.name}» es una lista de fotos [{ "src": "/fotos/…", "alt": "…" }].`);
    }
    for (const name of Object.keys(e.datos))
      if (!(def.fields ?? []).some((f) => f.name === name))
        bad(`${at}.datos.${name}`, `«${name}» no es un campo de ${e.coleccion}.`);
  });

  // Páginas
  if (payload.paginas !== null) {
    const pg = payload.paginas;
    if (!isObj(pg) || !Array.isArray(pg.pages))
      bad('paginas', 'paginas.json es { "pages": [...], "collections": [...] }.');
    else {
      const keys = new Set();
      pg.pages.forEach((p, i) => {
        if (
          !isObj(p) ||
          typeof p.key !== 'string' ||
          typeof p.name !== 'string' ||
          typeof p.route !== 'string'
        )
          bad('paginas', `la página ${i + 1} necesita «key», «name» y «route».`);
        else if (keys.has(p.key)) bad('paginas', `la página «${p.key}» está dos veces.`);
        else keys.add(p.key);
      });
      for (const c of Array.isArray(pg.collections) ? pg.collections : []) {
        if (!collections.has(c?.collection))
          bad('paginas', `«collections» nombra «${c?.collection}», que no está en colecciones/.`);
        for (const page of [c?.page, ...(Array.isArray(c?.alsoOn) ? c.alsoOn : [])])
          if (!keys.has(page))
            bad(
              'paginas',
              `«collections» pone «${c?.collection}» en la página «${page}», que no está en «pages».`,
            );
      }
    }
  }
  return issues;
}

/** La tienda de ejemplo (`tienda/catalogo.json`, formato de la importación de la tienda): lo básico, con su línea. */
function checkCatalog(root, folder) {
  const file = relative(root, join(resolve(root, folder), 'tienda', 'catalogo.json')).replaceAll('\\', '/');
  if (!existsSync(join(root, file))) return [];
  const { value, text } = readJson(root, file);
  const issues = [];
  const start = Math.max(0, text.indexOf('"productos"'));
  const where = (i) => `${file}, línea ${lineAt(text, start + itemOffset(text.slice(start), i))}`;
  if (value?.version !== 1) issues.push(`${file}: «version» es 1.`);
  const photos = join(resolve(root, folder), 'fotos');
  const skus = new Set();
  (Array.isArray(value?.productos) ? value.productos : []).forEach((p, i) => {
    const at = where(i);
    if (typeof p?.nombre !== 'string' || !p.nombre.trim())
      issues.push(`${at}: el producto necesita «nombre».`);
    if (!['Publicado', 'Borrador'].includes(p?.estado))
      issues.push(`${at}: «estado» es "Publicado" o "Borrador".`);
    const variants = Array.isArray(p?.variantes) ? p.variantes : [];
    if (!variants.length) issues.push(`${at}: el producto necesita al menos una variante.`);
    for (const v of variants) {
      if (typeof v?.sku !== 'string' || !v.sku) issues.push(`${at}: cada variante necesita «sku».`);
      else if (skus.has(v.sku)) issues.push(`${at}: el SKU «${v.sku}» está repetido.`);
      skus.add(v?.sku);
      if (!(Number(String(v?.precio).replace(',', '.')) >= 0))
        issues.push(`${at}: «precio» de ${v?.sku} no es un número.`);
      if (!Number.isInteger(v?.stock) || v.stock < 0)
        issues.push(`${at}: «stock» de ${v?.sku} es un entero (0 o más).`);
      for (const f of Array.isArray(v?.fotos) ? v.fotos : [])
        if (!existsSync(join(photos, String(f).replace(/^fotos\//, ''))))
          issues.push(`${at}: la foto «${f}» de ${v?.sku} no está en ${folder}/fotos/.`);
    }
  });
  return issues;
}

/** Los archivos de `vista-previa/` (solo para la vista previa, nunca se sincronizan): que sean JSON válido. */
function checkPreviewFiles(root, folder) {
  const dir = join(resolve(root, folder), 'vista-previa');
  for (const f of jsonFiles(dir)) readJson(root, relative(root, join(dir, f)).replaceAll('\\', '/'));
}

/**
 * X1: el horario de la agenda de la vista previa (`vista-previa/agenda.json`): `desde`/`hasta` en HH:MM y, por día de la
 * semana (0 = domingo … 6 = sábado), un horario distinto en `porDia`.
 */
function checkPreviewAgenda(root, folder) {
  const path = join(resolve(root, folder), 'vista-previa', 'agenda.json');
  if (!existsSync(path)) return [];
  const file = `${folder}/vista-previa/agenda.json`;
  const horario = readJson(root, relative(root, path).replaceAll('\\', '/')).value?.horario;
  if (horario === undefined) return [];
  if (!isObj(horario)) return [`${file}: «horario» es un objeto.`];
  const issues = [];
  const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
  const tramo = (h, at) => {
    for (const k of ['desde', 'hasta'])
      if (h[k] !== undefined && !HORA.test(String(h[k])))
        issues.push(`${file}: ${at}«${k}» va en HH:MM (p. ej. "09:00").`);
    if (HORA.test(String(h.desde)) && HORA.test(String(h.hasta)) && h.desde >= h.hasta)
      issues.push(`${file}: ${at}«desde» tiene que ser antes de «hasta».`);
  };
  tramo(horario, '');
  if (horario.porDia !== undefined) {
    if (!isObj(horario.porDia)) issues.push(`${file}: «porDia» es un objeto por día de la semana (0 a 6).`);
    else
      for (const [dia, h] of Object.entries(horario.porDia)) {
        if (!/^[0-6]$/.test(dia))
          issues.push(`${file}: «porDia» usa los días 0 (domingo) a 6 (sábado), no «${dia}».`);
        else if (!isObj(h))
          issues.push(`${file}: porDia «${dia}» es { "desde": "HH:MM", "hasta": "HH:MM" }.`);
        else tramo(h, `porDia «${dia}»: `);
      }
  }
  return issues;
}

/** Lo mismo que `--validar`, sin imprimir: lo usa también la sincronización antes de mandar nada. */
function assertValid(root, folder, payload) {
  checkPreviewFiles(root, folder);
  const issues = [
    ...checkShapes(payload),
    ...checkCatalog(root, folder),
    ...checkPreviewAgenda(root, folder),
  ];
  if (issues.length)
    throw new Problem(
      issues.length === 1
        ? `Hay un problema en ${folder}/:`
        : `Hay ${issues.length} problemas en ${folder}/:`,
      issues.slice(0, 40).join('\n  ') + (issues.length > 40 ? `\n  … y ${issues.length - 40} más` : ''),
    );
}

function validate(root, folder) {
  const { payload, photos } = readFolder(root, folder);
  checkKeys(payload);
  assertValid(root, folder, payload);
  warnGuide(root);
  console.log(
    `${green('✓')} ${folder}/ está bien: ${payload.colecciones.length} colección(es), ${payload.elementos.length} elemento(s) de semilla, ${payload.formularios.length} formulario(s), ${payload.bloques.length} bloque(s) y ${photos.length} foto(s).`,
  );
}

/**
 * W1: `PLATAFORMA.md` (el contrato del sitio con la plataforma) llega con el SDK, en `vendor/plataforma-sdk/`. Si el de
 * la raíz del sitio es otro, está atrasado (o alguien lo editó): `npm run plataforma:sdk` lo pone al día.
 */
function warnGuide(root) {
  const fresh = join(root, 'vendor', 'plataforma-sdk', 'PLATAFORMA.md');
  if (!existsSync(fresh)) return;
  const local = join(root, 'PLATAFORMA.md');
  const read = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
  if (existsSync(local) && read(local) === read(fresh)) return;
  console.log(
    `${yellow('!')} ${
      existsSync(local)
        ? 'PLATAFORMA.md está atrasado respecto de la plantilla'
        : 'Falta PLATAFORMA.md en la raíz del sitio'
    }: corre ${bold('npm run plataforma:sdk')} (lo pone al día; no se edita a mano).`,
  );
}

// ---------------------------------------------------------------------------
// La plataforma
// ---------------------------------------------------------------------------

async function call(base, key, method, path, body, contentType = 'application/json') {
  let res;
  try {
    res = await fetch(`${base}/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': contentType },
      body,
    });
  } catch (error) {
    throw new Problem(
      `No pude conectar con ${base}: ${error.cause?.code ?? error.message}.`,
      'Revisa tu conexión o la dirección (--destino / --url).',
    );
  }
  const data = await res.json().catch(() => null);
  return { status: res.status, data, retryAfter: Number(res.headers.get('Retry-After')) || null };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Sprint 17a-1: avisa si el SDK del sitio (`vendor/plataforma-sdk/`, lo trae `npm run plataforma:sdk`) está atrasado
 * frente al de la plataforma. Solo avisa: nunca detiene la sincronización (y si la plataforma no lo sabe, calla).
 */
async function warnSdk(base, key, root) {
  let version = null;
  try {
    const res = await fetch(`${base}/v1/sitio/sdk/version`, { headers: { Authorization: `Bearer ${key}` } });
    // El cuerpo se lee siempre (también en un 404): así no queda una conexión a medias.
    const data = await res.json().catch(() => null);
    if (res.ok) version = data?.version ?? null;
  } catch {
    return warnGuide(root);
  }
  if (typeof version !== 'string') return warnGuide(root);
  let local;
  try {
    local = readFileSync(join(root, 'vendor', 'plataforma-sdk', 'VERSION'), 'utf8').trim();
  } catch {
    local = null;
  }
  if (local === version) return warnGuide(root);
  console.log(
    `${yellow('!')} ${
      local
        ? `El SDK del sitio está atrasado (${local} → ${version})`
        : 'El sitio no tiene el SDK en vendor/plataforma-sdk/ (una copia a mano se atrasa sin avisar)'
    }: corre ${bold('npm run plataforma:sdk')}.`,
  );
}

/**
 * Como `call`, pero ante el tope por minuto de la plataforma (429) espera lo que ella dice y vuelve a intentar solo,
 * mostrando la cuenta regresiva, en vez de pedir que corran el comando de nuevo.
 */
async function patientCall(base, key, method, path, body, contentType, progress = '', { retry5xx = 0 } = {}) {
  let failures = 0;
  for (let attempt = 0; ; attempt++) {
    const res = await call(base, key, method, path, body, contentType);
    // W1: un error pasajero del almacenamiento (500/502/503) en algo que se puede repetir sin efecto doble (una foto va
    // con su huella): se reintenta unas veces antes de rendirse.
    if (res.status >= 500 && failures < retry5xx) {
      failures++;
      await sleep(2000 * failures);
      continue;
    }
    if (res.status !== 429 || attempt >= 30) return res;
    const wait = Math.min(Math.max(res.retryAfter ?? 20, 1), 90);
    if (!process.stdout.isTTY) {
      console.log(`  ${progress}tope de la plataforma por minuto: sigo solo en ${wait} s…`);
      await sleep(wait * 1000);
      continue;
    }
    for (let s = wait; s > 0; s--) {
      process.stdout.write(
        `\r  ${progress}${dim(`tope de la plataforma por minuto: sigo solo en ${s} s…`)}\u001b[K`,
      );
      await sleep(1000);
    }
    process.stdout.write('\r\u001b[K');
  }
}

function explain(res, payload) {
  const msg = res.data?.error ?? `La plataforma respondió ${res.status}.`;
  if (res.status === 401)
    return new Problem(
      'La llave no sirve: está revocada o mal copiada.',
      'Crea otra en la consola (ficha del cliente → Sitio → Sincronizar).',
    );
  if (res.status === 403)
    return new Problem(
      'Esta llave no tiene permiso para sincronizar.',
      'Es la llave normal del sitio (la que lee el contenido). Crea la llave de sincronizar en la consola: ficha → Sitio → Sincronizar.',
    );
  if (res.status === 404 && /cliente/.test(msg))
    return new Problem(
      msg,
      'La llave decide el cliente. Si plataforma/config.json nombra otro, corrígelo o bórralo (no hace falta).',
    );
  if (res.status === 422 && Array.isArray(res.data?.issues))
    return new Problem(
      msg,
      res.data.issues
        .slice(0, 20)
        .map((i) => `${locate(payload, i.path)} (${i.path}): ${i.message}`)
        .join('\n  '),
    );
  return new Problem(msg);
}

function printChanges(report) {
  const list = report.cambios ?? [];
  const groups = [
    ['agrega', green('+'), 'Se aplica solo (agrega)'],
    ['inocuo', green('~'), 'Se aplica solo (ajuste)'],
    ['destructivo', yellow('!'), 'Espera confirmación en la consola (borra, renombra o cambia de tipo)'],
  ];
  for (const [kind, mark, title] of groups) {
    const items = list.filter((c) => c.kind === kind);
    if (!items.length) continue;
    console.log(`\n${bold(title)}`);
    for (const c of items.slice(0, 60)) console.log(`  ${mark} ${c.message}`);
    if (items.length > 60) console.log(dim(`  … y ${items.length - 60} más`));
  }
  if (report.elementos?.nuevos)
    console.log(`\n${green('+')} ${report.elementos.nuevos} elemento(s) de semilla nuevos.`);
  for (const w of report.advertencias ?? []) console.log(yellow(`  aviso: ${w.ref} — ${w.motivo}`));
}

// ---------------------------------------------------------------------------
// W2: el catálogo de la tienda (`npm run plataforma:catalogo`)
// ---------------------------------------------------------------------------

/** Un .zip (deflate) con los archivos dados, sin dependencias: lo que lee «Importar catálogo». */
export function zipFiles(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, bytes } of files) {
    const nameBytes = Buffer.from(name, 'utf8');
    const data = deflateRawSync(bytes);
    const crc = crc32(bytes) >>> 0;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6); // nombres en UTF-8
    head.writeUInt16LE(8, 8);
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt32LE(bytes.length, 22);
    head.writeUInt16LE(nameBytes.length, 26);
    locals.push(head, nameBytes, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(bytes.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);
    offset += head.length + nameBytes.length + data.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

/** El paquete de `plataforma/tienda/`: catalogo.json en la raíz y, bajo fotos/, las fotos que cita (de plataforma/fotos/). */
export function catalogPackage(root, folder) {
  const base = resolve(root, folder);
  const file = join(base, 'tienda', 'catalogo.json');
  if (!existsSync(file))
    throw new Problem(
      `Este sitio no tiene ${folder}/tienda/catalogo.json.`,
      'Es el catálogo de la tienda en el formato de la importación (docs/formato-importacion-tienda.md).',
    );
  const issues = checkCatalog(root, folder);
  if (issues.length)
    throw new Problem(
      issues.length === 1
        ? 'Hay un problema en el catálogo:'
        : `Hay ${issues.length} problemas en el catálogo:`,
      issues.slice(0, 40).join('\n  '),
    );
  const raw = readFileSync(file);
  const catalog = JSON.parse(raw.toString('utf8'));
  const photos = new Set();
  for (const p of catalog.productos ?? [])
    for (const v of p.variantes ?? [])
      for (const f of v.fotos ?? []) photos.add(String(f).replace(/^fotos\//, ''));
  const files = [{ name: 'catalogo.json', bytes: raw }];
  for (const path of [...photos].sort())
    files.push({ name: `fotos/${path}`, bytes: readFileSync(join(base, 'fotos', path)) });
  return { zip: zipFiles(files), products: (catalog.productos ?? []).length, photos: photos.size };
}

const ACTIONS = {
  create: [green('+'), 'Se crea'],
  update: [green('~'), 'Se actualiza'],
  skip: [yellow('='), 'No se toca'],
  error: [red('✗'), 'No se carga'],
};

function printCatalogReview(r) {
  const c = r.counts ?? {};
  console.log(
    `\n${bold('Productos')}: ${c.create ?? 0} nuevo(s), ${c.update ?? 0} por actualizar, ${c.unchanged ?? 0} sin cambios, ${c.skip ?? 0} que no se tocan, ${c.error ?? 0} con error.`,
  );
  for (const item of (r.items ?? []).slice(0, 80)) {
    const [mark, label] = ACTIONS[item.action] ?? ['·', item.action];
    const detail = item.message ?? (item.changes?.length ? item.changes.join(', ') : '');
    console.log(`  ${mark} ${label}: ${item.ref}${detail ? dim(` — ${detail}`) : ''}`);
  }
  for (const e of r.fatal ?? []) console.log(red(`  ✗ ${e.ref}: ${e.message}`));
  for (const e of r.errors ?? []) console.log(red(`  ✗ ${e.ref}: ${e.message}`));
  for (const w of r.warnings ?? []) console.log(yellow(`  aviso: ${w.ref} — ${w.message}`));
  console.log(
    dim(
      '  El stock solo se pone al crear un producto; lo que el cliente cambió en su portal no se toca y nada se borra.',
    ),
  );
}

async function uploadCatalog(base, key, root, args) {
  const { zip, products, photos } = catalogPackage(root, args.carpeta);
  const remote = git(['remote', 'get-url', 'origin'], root);
  const repo = remote ? remote.replace(/\.git$/, '').replace(/^.*[:/]([^/]+\/[^/]+)$/, '$1') : basename(root);
  const commit = git(['rev-parse', 'HEAD'], root);
  const origen = `${repo}${commit ? `@${commit.slice(0, 12)}` : ''}`;
  console.log(`${bold('Catálogo')} ${origen} → ${base} (${products} producto(s), ${photos} foto(s))`);
  const send = (revisar) =>
    patientCall(
      base,
      key,
      'POST',
      `/sitio/catalogo?${new URLSearchParams({ origen, ...(revisar ? { revisar: '1' } : {}) })}`,
      zip,
      'application/zip',
    );
  const review = await send(true);
  if (review.status !== 200) {
    if (review.data?.revision) printCatalogReview(review.data.revision);
    throw explain(review, {});
  }
  printCatalogReview(review.data.revision);
  if (args.revisar) {
    console.log('\nModo revisar: no se escribió nada.');
    return;
  }
  const started = await send(false);
  if (started.status !== 202) throw explain(started, {});
  const id = started.data.id;
  for (let i = 0; i < 400; i++) {
    const res = await call(base, key, 'GET', `/sitio/catalogo/${id}`);
    if (res.status !== 200) throw explain(res, {});
    const p = res.data;
    if (p.estado === 'done' || p.estado === 'failed') {
      const c = p.conteos ?? {};
      console.log(
        `\n${p.estado === 'done' ? green('✓') : red('✗')} Catálogo ${p.estado === 'done' ? 'cargado' : 'con fallas'}: ${c.create ?? 0} creado(s), ${c.update ?? 0} actualizado(s), ${c.unchanged ?? 0} sin cambios, ${c.skip ?? 0} sin tocar, ${c.error ?? 0} con error.`,
      );
      for (const e of p.errores ?? []) console.log(red(`  ✗ ${e.ref}: ${e.message}`));
      if (p.estado === 'failed') process.exitCode = 1;
      return;
    }
    if (process.stdout.isTTY) process.stdout.write(`\r  cargando: ${p.procesados}/${p.total}\u001b[K`);
    await sleep(3000);
  }
  console.log(
    `\n${yellow('!')} Sigue cargando en segundo plano: mira el avance en la consola (ficha → Tienda).`,
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.ayuda) {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]);
    return;
  }
  const root = process.cwd();
  if (args.validar) return validate(root, args.carpeta);
  const base = (args.url ?? process.env.PLATAFORMA_URL ?? DESTINOS[args.destino]).replace(/\/$/, '');
  const key = loadKey(root);
  if (args.catalogo) return uploadCatalog(base, key, root, args);
  const { payload, photos } = readFolder(root, args.carpeta);
  checkKeys(payload);
  assertValid(root, args.carpeta, payload);

  const remote = git(['remote', 'get-url', 'origin'], root);
  payload.sitio.repo = remote
    ? remote.replace(/\.git$/, '').replace(/^.*[:/]([^/]+\/[^/]+)$/, '$1')
    : basename(root);
  const commit = git(['rev-parse', 'HEAD'], root);
  const dirty = git(['status', '--porcelain', '--', args.carpeta], root);
  payload.sitio.commit = commit ? `${commit.slice(0, 12)}${dirty ? '+cambios' : ''}` : null;

  console.log(
    `${bold('Sincronizar')} ${payload.sitio.repo}${payload.sitio.commit ? ` @ ${payload.sitio.commit}` : ''} → ${base}`,
  );
  await warnSdk(base, key, root);
  const plain = normalizeRichText(payload);
  if (plain)
    console.log(
      dim(
        `${plain} texto(s) enriquecido(s) venían como texto plano: se mandan como párrafos (una línea en blanco separa uno de otro).`,
      ),
    );
  const body = JSON.stringify(payload);
  const review = await patientCall(base, key, 'POST', '/sitio/sincronizar?revisar=1', body);
  if (review.status !== 200) throw explain(review, payload);
  const report = review.data;
  if (report.cliente) console.log(dim(`Cliente: ${report.cliente} (lo decide la llave)`));
  printChanges(report);
  if (report.faltan?.length) console.log(`\n${bold('Fotos por subir:')} ${report.faltan.length}`);

  if (args.revisar) {
    console.log(`\n${report.sinCambios ? green('Sin cambios.') : 'Modo revisar: no se escribió nada.'}`);
    if (report.pendientes?.total)
      console.log(`${report.pendientes.total} cambio(s) esperan confirmación en ${report.consola}`);
    return;
  }

  // Fotos: solo las que faltan (la plataforma las reconoce por su huella). Ante el tope por minuto, espera y sigue.
  const missing = new Set((report.faltan ?? []).map((f) => `${f.origen}\u0000${f.sha256}`));
  let sent = 0;
  for (const p of photos) {
    if (!missing.has(`${p.origen}\u0000${p.sha256}`)) continue;
    const q = new URLSearchParams({
      origen: p.origen,
      sha256: p.sha256,
      alt: p.alt,
      ancho: String(p.ancho),
      alto: String(p.alto),
    });
    const res = await patientCall(
      base,
      key,
      'PUT',
      `/sitio/fotos?${q}`,
      readFileSync(p.path),
      'application/octet-stream',
      `fotos subidas: ${sent}/${missing.size} · `,
      { retry5xx: 3 },
    );
    if (res.status !== 200 && res.status !== 201) throw explain(res, payload);
    sent++;
    if (process.stdout.isTTY) process.stdout.write(`\r  fotos subidas: ${sent}/${missing.size}\u001b[K`);
    else if (sent === missing.size || sent % 10 === 0)
      console.log(`  fotos subidas: ${sent}/${missing.size}`);
  }
  if (sent && process.stdout.isTTY) process.stdout.write('\n');

  const applied = await patientCall(base, key, 'POST', '/sitio/sincronizar', body);
  if (applied.status !== 200) throw explain(applied, payload);
  const done = applied.data;
  if (done.sinCambios)
    console.log(`\n${green('✓')} Sin cambios: el sitio y la plataforma ya estaban iguales.`);
  else
    console.log(
      `\n${green('✓')} Sincronizado: ${done.resumen.agrega} agregado(s), ${done.resumen.inocuo} ajuste(s)${sent ? `, ${sent} foto(s)` : ''}.`,
    );
  if (done.pendientes?.total)
    console.log(
      `${yellow('!')} ${done.pendientes.total} cambio(s) esperan tu confirmación en la consola:\n  ${done.consola}`,
    );
}

// Corre como comando; importado (los tests de zipFiles), no hace nada.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(fail);
