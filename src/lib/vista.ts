/**
 * La clave de la vista previa publicada (`<cliente>-vista.equatorial.dev`, `npm run vista:publicar`).
 *
 * El Worker guarda solo HUELLAS (SHA-256) de las claves que lo abren, en el secreto `VISTA_CLAVES` (separadas por
 * comas): la del cliente y la de la agencia. Las claves salen de un secreto maestro que solo tiene la agencia
 * (`VISTA_SECRETO`, en su computadora): `npm run vista:clave` (scripts/vista-previa.mjs) las calcula. Ninguna clave
 * está en el repo ni en el Worker; con la de un cliente no se abre la vista de otro.
 *
 * Quien entra recibe una cookie propia (`vista`, 30 días, HttpOnly) que es una firma de la huella: el Worker la
 * comprueba sin guardar sesiones. Sin `VISTA_CLAVES`, nadie entra.
 */
import { env } from 'cloudflare:workers';

export const COOKIE_VISTA = 'vista';
const SESION = 'vista-previa:sesion:v1';
const enc = new TextEncoder();

const hex = (buf: ArrayBuffer) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** La clave como se escribe (con guiones, espacios o mayúsculas) → su forma única. */
export const normalizarClave = (clave: string) => clave.toLowerCase().replace(/[^a-z0-9]/g, '');

const huellas = (): string[] =>
  (env.VISTA_CLAVES ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter((h) => /^[0-9a-f]{64}$/.test(h));

async function firma(huella: string): Promise<string> {
  const llave = await crypto.subtle.importKey(
    'raw',
    enc.encode(huella),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return hex(await crypto.subtle.sign('HMAC', llave, enc.encode(SESION)));
}

/** Comparación en tiempo constante (para no dar pistas por cuánto tarda). */
function iguales(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** ¿La clave abre esta vista? Si sí, devuelve el valor de la cookie. */
export async function entrar(clave: string): Promise<string | null> {
  const normal = normalizarClave(clave);
  if (normal.length < 12) return null;
  const huella = hex(await crypto.subtle.digest('SHA-256', enc.encode(normal)));
  const valida = huellas().find((h) => iguales(h, huella));
  return valida ? firma(valida) : null;
}

/** ¿La cookie es de alguien que ya entró con una clave vigente? */
export async function adentro(cookie: string | undefined): Promise<boolean> {
  if (!cookie || !/^[0-9a-f]{64}$/.test(cookie)) return false;
  for (const h of huellas()) if (iguales(await firma(h), cookie)) return true;
  return false;
}

/** ¿El Worker tiene claves? (si no, la página de entrada lo dice). */
export const tieneClaves = () => huellas().length > 0;

/** Lo que se ve sin clave: la página para entrar, robots.txt y el ícono. */
export const LIBRE = /^\/(?:vista\/entrar\/?|robots\.txt|favicon\.svg)$/;
