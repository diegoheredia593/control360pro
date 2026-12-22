/**
 * Lo que pasa antes de cada página:
 * - W1: una dirección de una sección apagada (src/lib/secciones.ts) da 404 sin pedirle nada a la plataforma.
 * - W1: en la vista previa publicada (`<cliente>-vista`), sin la clave solo se ve la página para entrar
 *   (src/lib/vista.ts). En toda vista previa, `X-Robots-Tag: noindex` (y robots.txt cerrado, src/pages/robots.txt.ts).
 *
 * Cabeceras de seguridad de TODAS las páginas del sitio. La política de contenido es la mínima que pide el pago dentro
 * del sitio (docs/tienda-en-sitios.md §5): scripts solo del propio sitio (el JS del pago viaja por el reenvío),
 * estilos propios y en atributo, fotos del sitio y de la plataforma, y nada de iframes.
 */
import { defineMiddleware } from 'astro:middleware';
import { cartToken, refFromUrl, saveRef } from './lib/cart';
import { api, vistaPrevia, vistaPublicada } from './lib/datos';
import { EVENT_SLUG } from './lib/eventos';
import { rutaApagada } from './lib/secciones';
import { COOKIE_VISTA, LIBRE, adentro } from './lib/vista';

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "connect-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "object-src 'none'",
].join('; ');

/**
 * Sprint 17d-1: llegó con el enlace de un promotor (`?ref=CODIGO`). Se recuerda 7 días (gana el último), se cuenta la
 * visita y, si ya tiene carrito, se le pone. Nada de esto puede romper la página: un error se ignora.
 *
 * Sprint 19a-2: en la página de un evento (`/entradas/<evento>?ref=`) la visita es la del promotor de ESE evento; la
 * cookie es la misma y el carrito del evento nace con él (`src/pages/api/entradas.ts`).
 */
async function rememberPromoter(context: Parameters<Parameters<typeof defineMiddleware>[0]>[0]) {
  if (context.request.method !== 'GET' || context.url.pathname.startsWith('/api/')) return;
  const ref = refFromUrl(context.url);
  if (!ref) return;
  saveRef(context.cookies, ref, context.url.protocol === 'https:');
  try {
    const sdk = api();
    const userAgent = context.request.headers.get('User-Agent');
    const event = /^\/entradas\/([^/]+)\/?$/.exec(context.url.pathname)?.[1];
    const slug = event ? decodeURIComponent(event) : '';
    if (EVENT_SLUG.test(slug)) {
      await sdk.contarVisitaPromotorEvento(slug, ref, { userAgent });
      return;
    }
    await sdk.contarVisitaPromotor(ref, { userAgent });
    const token = cartToken(context.cookies);
    if (token) await sdk.ponerPromotor(token, ref);
  } catch (error) {
    console.error('[promotor] no se pudo registrar el enlace:', error);
  }
}

export const onRequest = defineMiddleware(async (context, next) => {
  const ruta = context.url.pathname;
  if (vistaPublicada() && !LIBRE.test(ruta) && !(await adentro(context.cookies.get(COOKIE_VISTA)?.value))) {
    // La puerta también lleva noindex: es lo único que ve un buscador.
    const headers = { 'X-Robots-Tag': 'noindex, nofollow' };
    if (context.request.method === 'GET' || context.request.method === 'HEAD')
      return new Response(null, {
        status: 303,
        headers: {
          ...headers,
          Location: `/vista/entrar?volver=${encodeURIComponent(ruta + context.url.search)}`,
        },
      });
    return new Response('Esta vista previa pide una clave.', { status: 401, headers });
  }
  if (rutaApagada(ruta)) return context.rewrite('/404');
  await rememberPromoter(context);
  const response = await next();
  if (vistaPrevia()) response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  const type = response.headers.get('Content-Type') ?? '';
  if (type.startsWith('text/html')) {
    response.headers.set('Content-Security-Policy', CSP);
    response.headers.set('X-Content-Type-Options', 'nosniff');
    if (!response.headers.has('Referrer-Policy')) response.headers.set('Referrer-Policy', 'same-origin');
  }
  return response;
});
