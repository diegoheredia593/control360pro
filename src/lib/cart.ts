/**
 * El carrito vive en la plataforma; el sitio solo guarda su token en una cookie PROPIA (`HttpOnly`): la plataforma no
 * pone cookies. Vence 30 días después del último cambio, como el carrito.
 */
import type { AstroCookies } from 'astro';

export const CART_COOKIE = 'carrito';
const TOKEN = /^[0-9a-f]{64}$/;

export function cartToken(cookies: AstroCookies): string | null {
  const value = cookies.get(CART_COOKIE)?.value ?? '';
  return TOKEN.test(value) ? value : null;
}

export function saveCartToken(cookies: AstroCookies, token: string, secure: boolean): void {
  cookies.set(CART_COOKIE, token, { path: '/', httpOnly: true, secure, sameSite: 'lax', maxAge: 30 * 86400 });
}

/**
 * Sprint 17d-1: el código del promotor con que llegó el comprador (`?ref=CODIGO`), en una cookie PROPIA del sitio por
 * 7 días (gana el último). La plataforma decide si vale: un código raro se ignora sin romper el carrito.
 */
export const REF_COOKIE = 'promotor';
const REF = /^[A-Za-z0-9_-]{3,32}$/;

export function refFromUrl(url: URL): string | null {
  const ref = url.searchParams.get('ref');
  return ref && REF.test(ref) ? ref.toUpperCase() : null;
}

export function savedRef(cookies: AstroCookies): string | null {
  const value = cookies.get(REF_COOKIE)?.value ?? '';
  return REF.test(value) ? value : null;
}

export function saveRef(cookies: AstroCookies, ref: string, secure: boolean): void {
  cookies.set(REF_COOKIE, ref, { path: '/', httpOnly: true, secure, sameSite: 'lax', maxAge: 7 * 86400 });
}

/**
 * W1: el pedido de la carta (restaurante) también vive en la plataforma; el sitio guarda su token en otra cookie
 * propia (`pedido`).
 */
export const ORDER_COOKIE = 'pedido';
const ORDER_TOKEN = /^[\w-]{16,128}$/;

export function orderToken(cookies: AstroCookies): string | null {
  const value = cookies.get(ORDER_COOKIE)?.value ?? '';
  return ORDER_TOKEN.test(value) ? value : null;
}

export function saveOrderToken(cookies: AstroCookies, token: string, secure: boolean): void {
  cookies.set(ORDER_COOKIE, token, { path: '/', httpOnly: true, secure, sameSite: 'lax', maxAge: 2 * 86400 });
}
