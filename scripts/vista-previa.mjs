/* eslint-disable no-undef -- script de Node del sitio */
/**
 * La vista previa publicada del sitio (W1): un Worker aparte, `<cliente>-vista`, en `https://<cliente>-vista.equatorial.dev`,
 * SIEMPRE en vista previa (los datos de ejemplo de `plataforma/`), sin llave, sin conexión a la plataforma, con clave,
 * franja «Vista previa» y fuera de los buscadores. Sigue existiendo cuando el sitio ya está conectado: es donde se
 * muestran los cambios de diseño antes de publicarlos. Guía: docs/vista-previa.md (repo de la plataforma).
 *
 *   npm run vista:publicar                 compila, publica y pone la clave; muestra la dirección
 *   npm run vista:publicar -- --solo-clave vuelve a poner la clave (p. ej. después de cambiar VISTA_SECRETO)
 *   npm run vista:clave                    muestra la clave del cliente y la de la agencia
 *   npm run vista:clave -- --solo-cliente  muestra solo la del cliente (la que se le manda; la que da una sesión de Code)
 *   npm run vista:borrar                   borra el Worker de la vista previa (y con él su dirección)
 *
 * El cliente sale de `"cliente"` en package.json (el slug de la plataforma) o de `--cliente <slug>`.
 *
 * LAS CLAVES. Salen de un secreto maestro que tiene solo la agencia, en la variable de entorno `VISTA_SECRETO` (32
 * caracteres o más; nunca en un archivo del repo). De él salen dos claves:
 *  - la del cliente: abre SOLO la vista de ese cliente (se le manda a él);
 *  - la de la agencia: abre todas las vistas (es la de Diego).
 * El Worker guarda solo sus huellas (SHA-256), en el secreto `VISTA_CLAVES`. Cambiar `VISTA_SECRETO` cambia todas las
 * claves: hay que volver a correr `vista:publicar -- --solo-clave` en cada sitio.
 */
import { execFileSync } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const DOMINIO = process.env.VISTA_DOMINIO ?? 'equatorial.dev';
const CLIENTE = /^[a-z0-9](?:[a-z0-9-]{0,40}[a-z0-9])?$/;
const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';

class Problema extends Error {}

function argumentos(argv) {
  const out = { orden: argv[0], cliente: null, soloClave: false, soloCliente: false };
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--cliente') out.cliente = argv[++i];
    else if (argv[i] === '--solo-clave') out.soloClave = true;
    else if (argv[i] === '--solo-cliente') out.soloCliente = true;
    else throw new Problema(`No conozco «${argv[i]}».`);
  }
  return out;
}

function cliente(args) {
  let slug = args.cliente;
  if (!slug) {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    slug = pkg.cliente;
  }
  if (!slug || slug === 'ejemplo' || !CLIENTE.test(slug))
    throw new Problema(
      'Falta el cliente: pon su slug de la plataforma en "cliente" del package.json (o usa --cliente <slug>).',
    );
  return slug;
}

function secreto() {
  const s = process.env.VISTA_SECRETO ?? '';
  if (s.length < 32)
    throw new Problema(
      'Falta VISTA_SECRETO (32 caracteres o más) en tu entorno. Es el secreto de la agencia del que salen las claves: nunca va en el repo.',
    );
  return s;
}

/** 16 caracteres en base32 (80 bits), en grupos de 4: «abcd-efgh-ijkm-nopq». */
function clave(maestro, contexto) {
  const bytes = createHmac('sha256', maestro).update(contexto).digest();
  let bits = '';
  for (const b of bytes.subarray(0, 10)) bits += b.toString(2).padStart(8, '0');
  let s = '';
  for (let i = 0; i < 80; i += 5) s += BASE32[parseInt(bits.slice(i, i + 5), 2)];
  return s.match(/.{4}/g).join('-');
}

const normalizar = (c) => c.toLowerCase().replace(/[^a-z0-9]/g, '');
const huella = (c) => createHash('sha256').update(normalizar(c)).digest('hex');

export function claves(maestro, slug) {
  return {
    cliente: clave(maestro, `vista-previa:cliente:${slug}`),
    agencia: clave(maestro, 'vista-previa:agencia'),
  };
}

const worker = (slug) => `${slug}-vista`;
const direccion = (slug) => `https://${slug}-vista.${DOMINIO}`;

function correr(comando, args, opciones = {}) {
  return execFileSync(comando, args, { cwd: ROOT, stdio: 'inherit', ...opciones });
}

function ponerClave(slug, maestro) {
  const { cliente: c, agencia: a } = claves(maestro, slug);
  correr('npx', ['wrangler', 'secret', 'put', 'VISTA_CLAVES', '--name', worker(slug)], {
    input: `${huella(c)},${huella(a)}`,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
}

function publicar(slug, maestro) {
  // 1 · Compilar en modo «vista» (wrangler.jsonc → env.vista: sin binding, VISTA_PREVIA=si).
  correr('npx', ['astro', 'build'], { env: { ...process.env, CLOUDFLARE_ENV: 'vista' } });
  // 2 · Ponerle nombre y dirección al Worker compilado, y comprobar que no se conecta a nada.
  const redir = JSON.parse(readFileSync(join(ROOT, '.wrangler', 'deploy', 'config.json'), 'utf8'));
  const ruta = join(ROOT, '.wrangler', 'deploy', redir.configPath);
  const config = JSON.parse(readFileSync(ruta, 'utf8'));
  if (config.vars?.VISTA_PREVIA !== 'si')
    throw new Problema('El build no quedó en modo vista previa. No se publica.');
  if (config.services?.length)
    throw new Problema('El build de la vista previa tiene un binding. No se publica.');
  const host = `${slug}-vista.${DOMINIO}`;
  config.name = worker(slug);
  // Dominio propio y, además, la ruta de ese host: en la zona hay una ruta `*/*` que si no ganaría.
  config.routes = [
    { pattern: host, custom_domain: true },
    { pattern: `${host}/*`, zone_name: DOMINIO },
  ];
  config.workers_dev = false;
  delete config.services;
  writeFileSync(ruta, JSON.stringify(config));
  // 3 · Publicar y poner la clave.
  correr('npx', ['wrangler', 'deploy']);
  ponerClave(slug, maestro);
  console.log(`\n✓ Vista previa publicada: ${direccion(slug)}`);
  console.log(
    '  La clave: npm run vista:clave (la del cliente se le manda a él; la de la agencia abre todas), o\n' +
      '  npm run vista:clave -- --solo-cliente (solo la del cliente).',
  );
}

function main() {
  const args = argumentos(process.argv.slice(2));
  const slug = cliente(args);
  if (args.orden === 'publicar') {
    const maestro = secreto();
    if (args.soloClave) {
      ponerClave(slug, maestro);
      console.log(`✓ Clave puesta en ${worker(slug)} (${direccion(slug)}).`);
    } else publicar(slug, maestro);
  } else if (args.orden === 'clave') {
    const { cliente: c, agencia: a } = claves(secreto(), slug);
    console.log(`Vista previa: ${direccion(slug)}`);
    console.log(`  Clave del cliente (${slug}): ${c}`);
    if (!args.soloCliente) console.log(`  Clave de la agencia (abre todas): ${a}`);
  } else if (args.orden === 'borrar') {
    correr('npx', ['wrangler', 'delete', '--name', worker(slug)]);
    console.log(`✓ Borrado ${worker(slug)}: ${direccion(slug)} ya no responde.`);
  } else throw new Problema('Uso: node scripts/vista-previa.mjs publicar|clave|borrar [--cliente <slug>]');
}

if (existsSync(join(ROOT, 'package.json')) && process.argv[1]?.endsWith('vista-previa.mjs')) {
  try {
    main();
  } catch (error) {
    console.error(`✗ ${error.message}`);
    process.exitCode = 1;
  }
}
