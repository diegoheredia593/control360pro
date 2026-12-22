/**
 * LA ÚNICA CAPA QUE DECIDE DE DÓNDE VIENEN LOS DATOS. Las páginas usan `api()` y `store()` de aquí y no saben si
 * hablan con la plataforma o con la carpeta `plataforma/` del sitio.
 *
 * - Conectado: hay llave (`PLATAFORMA_LLAVE`) → todo va a la plataforma (src/lib/conexion.ts).
 * - Vista previa: no hay llave, o el Worker es una vista previa (`VISTA_PREVIA=si`, la pone `npm run vista:publicar`)
 *   → todo sale de `plataforma/` (src/lib/local.ts) y nada se manda: formularios, carrito, compra, pedido y agenda
 *   muestran AVISO_VISTA_PREVIA. Se ve la franja «Vista previa» y los buscadores no indexan.
 */
import { env } from 'cloudflare:workers';
import { ErrorApiPlataforma, type Cliente, type ResultadoTienda } from '@plataforma/sdk';
import { clientePlataforma, pagoPlataforma } from './conexion';
import { ErrorVistaPrevia, clienteLocal } from './local';

export { ErrorVistaPrevia };

export const AVISO_VISTA_PREVIA = 'Vista previa: esto se activa al conectar el sitio.';

/** ¿Vista previa? (sin llave, o un Worker de vista previa: ese nunca se conecta, aunque tenga llave). */
export function vistaPrevia(): boolean {
  return env.VISTA_PREVIA === 'si' || !env.PLATAFORMA_LLAVE;
}

/** ¿Es el Worker de vista previa publicado en internet (`<cliente>-vista`)? Ese pide la clave. */
export function vistaPublicada(): boolean {
  return env.VISTA_PREVIA === 'si';
}

/** El cliente de datos: el de la plataforma o el de la carpeta `plataforma/`, con la misma forma. */
export function api(): Cliente {
  return vistaPrevia() ? clienteLocal() : clientePlataforma();
}

/** El pago y el pedido de la plataforma dentro del sitio. En vista previa no hay pago: null (la página avisa). */
export async function store(request: Request): Promise<ResultadoTienda | null> {
  return vistaPrevia() ? null : pagoPlataforma(request);
}

/** ¿El error es el de la vista previa (algo que se activa al conectar)? */
export const esVistaPrevia = (error: unknown): error is ErrorVistaPrevia => error instanceof ErrorVistaPrevia;

/**
 * W1: el adelanto de una colección en el inicio, cuando el portal todavía no la tiene (el sitio se conectó antes de
 * sincronizar, o la colección se borró): sin adelanto en vez de un 500 en toda la portada. Cualquier otro error sigue.
 */
export function sinColeccion(error: unknown): { elementos: Record<string, unknown>[] } {
  if (error instanceof ErrorApiPlataforma && error.status === 404) {
    console.error('[inicio] una colección no existe en el portal (¿falta sincronizar?):', error.message);
    return { elementos: [] };
  }
  throw error;
}
