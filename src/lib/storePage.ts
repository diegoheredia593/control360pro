/**
 * El pago (`/pagar…`) y la página del pedido (`/compra/<token>`) DENTRO del diseño del sitio
 * (docs/tienda-en-sitios.md §5, repo de la plataforma). La plataforma hace todo lo del pago y entrega el contenido; el
 * sitio lo pone dentro de su marco (components/StoreContent.astro). GET y POST llegan a la misma página: un envío
 * vuelve como redirección (se devuelve tal cual) o como el mismo formulario con sus errores (se dibuja). Funciona sin
 * JavaScript.
 *
 * W1: en vista previa no hay pago (`vista: true`): la página muestra «Vista previa: esto se activa al conectar el
 * sitio». Nunca se simula una compra.
 */
import type { AstroGlobal } from 'astro';
import type { ContenidoDelPago } from '@plataforma/sdk';
import { store, vistaPrevia } from './datos';

export async function storePage(
  Astro: AstroGlobal,
): Promise<
  | { response: Response; content?: never; vista?: never }
  | { response?: never; content: ContenidoDelPago | null; vista: boolean }
> {
  if (vistaPrevia()) {
    Astro.response.headers.set('Cache-Control', 'no-store');
    return { content: null, vista: true };
  }
  const result = await store(Astro.request);
  // Una redirección después de un envío, el resumen en JSON que pide el JS: tal cual (y con cabeceras que se pueden
  // tocar: las de una respuesta del binding no se pueden cambiar).
  if (result?.tipo === 'respuesta')
    return { response: new Response(result.respuesta.body, result.respuesta) };
  const content = result?.tipo === 'contenido' ? result : null;
  Astro.response.status = content ? content.estado : 404;
  // no-store siempre; con QR en pantalla, Referrer-Policy: no-referrer. Se copian tal cual.
  for (const [name, value] of Object.entries(content?.cabeceras ?? { 'Cache-Control': 'no-store' }))
    Astro.response.headers.set(name, value);
  return { content, vista: false };
}
