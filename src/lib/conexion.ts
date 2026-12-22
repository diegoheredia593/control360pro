/**
 * La conexión con la plataforma, desde el SERVIDOR del sitio (la llave nunca llega al navegador). Las páginas no la
 * usan directo: pasan por `src/lib/datos.ts`, que decide si los datos vienen de aquí o de la carpeta `plataforma/`
 * (vista previa).
 *
 * - `clientePlataforma()`: el cliente de `/v1` (contenido, tienda, eventos, carta, agenda, formularios, visitas).
 * - `pagoPlataforma(request)`: el pago, el pedido y sus recursos como contenido para el diseño del sitio
 *   (docs/tienda-en-sitios.md §5 del repo de la plataforma).
 *
 * En producción todo va por el service binding `PLATAFORMA` (wrangler.jsonc). En `astro dev` no hay binding: se usa la
 * dirección pública de `PLATAFORMA_URL` (.dev.vars). La plataforma reconoce al cliente por la llave, nunca por el host.
 */
import { env } from 'cloudflare:workers';
import { contenidoTienda, crearCliente, type Cliente, type Plataforma } from '@plataforma/sdk';

/** Por el binding el host no importa: lo que cuenta es la llave. */
const BINDING_URL = 'https://plataforma';

function binding(): Plataforma {
  if (env.PLATAFORMA && !import.meta.env.DEV) return env.PLATAFORMA;
  const base = env.PLATAFORMA_URL?.replace(/\/$/, '');
  if (!base) throw new Error('Falta PLATAFORMA_URL en .dev.vars (en astro dev no hay service binding).');
  return {
    fetch: (request) => {
      const url = new URL(request.url);
      return fetch(new Request(`${base}${url.pathname}${url.search}`, request));
    },
  };
}

function key(): string {
  if (!env.PLATAFORMA_LLAVE)
    throw new Error('Falta PLATAFORMA_LLAVE: en local, en .dev.vars; publicado, con `wrangler secret put`.');
  return env.PLATAFORMA_LLAVE;
}

let client: Cliente | undefined;

export function clientePlataforma(): Cliente {
  client ??= crearCliente({
    url: `${BINDING_URL}/v1`,
    llave: key(),
    fetch: ((input: RequestInfo | URL, init?: RequestInit) =>
      binding().fetch(new Request(input, init))) as typeof fetch,
  });
  return client;
}

/** El pago (`/pagar…`), el pedido (`/compra/…`) y sus recursos (`/assets/tienda-app/…`), por el reenvío con la llave. */
export const pagoPlataforma = (request: Request) =>
  contenidoTienda(request, { plataforma: binding(), llave: key() });
