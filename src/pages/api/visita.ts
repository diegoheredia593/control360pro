/**
 * Visitas sin cookies (api.md de la plataforma, «Visitas»): /visitas.js avisa con sendBeacon y este endpoint lo
 * reenvía a la plataforma DESPUÉS de responder (no hace esperar a nadie). Siempre 202.
 */
import type { APIRoute } from 'astro';
import type { DatosVisita } from '@plataforma/sdk';
import { api } from '../../lib/datos';

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);

export const POST: APIRoute = async ({ request, locals }) => {
  const accepted = new Response(null, { status: 202 });
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return accepted;
  }
  const utm = (body['utm'] ?? {}) as Record<string, unknown>;
  const data: DatosVisita = {
    pagina: text(body['pagina'], 300) ?? '/',
    referente: text(body['referente'], 300),
    utm: {
      source: text(utm['source'], 100),
      medium: text(utm['medium'], 100),
      campaign: text(utm['campaign'], 100),
    },
    anchoPantalla: typeof body['anchoPantalla'] === 'number' ? body['anchoPantalla'] : undefined,
    sitio: new URL(request.url).hostname,
  };
  const cf = (request as Request & { cf?: { country?: string; city?: string } }).cf;
  locals.cfContext.waitUntil(
    api()
      .registrarVisita(data, {
        ip: request.headers.get('cf-connecting-ip') ?? undefined,
        ua: request.headers.get('user-agent') ?? undefined,
        country: cf?.country,
        city: cf?.city,
      })
      .catch((error: unknown) => console.error('visita', error instanceof Error ? error.message : error)),
  );
  return accepted;
};
