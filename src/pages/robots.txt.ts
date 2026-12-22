/** W1: en vista previa los buscadores no entran a nada; conectado, todo menos el pago, el carrito y el pedido. */
import type { APIRoute } from 'astro';
import { vistaPrevia } from '../lib/datos';

export const GET: APIRoute = () =>
  new Response(
    vistaPrevia()
      ? 'User-agent: *\nDisallow: /\n'
      : 'User-agent: *\nDisallow: /pagar\nDisallow: /compra/\nDisallow: /carrito\nDisallow: /pedido\nDisallow: /api/\n',
    { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } },
  );
