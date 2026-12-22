/**
 * El script de visitas del SDK (`scriptVisitas`) como archivo del propio sitio: así la política de contenido no
 * necesita permitir scripts en línea. Menos de 1 KB, sin cookies; no cuenta si el visitante pidió No Rastrear.
 */
import type { APIRoute } from 'astro';
import { scriptVisitas } from '@plataforma/sdk';

const SCRIPT = scriptVisitas({ endpoint: '/api/visita' });

export const GET: APIRoute = () =>
  new Response(SCRIPT, {
    headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
