/**
 * Los eventos en el sitio (sprint 19a-2): los textos de cada estado y la ruta de una página de evento. La cartelera, la
 * página y la compra (`src/pages/entradas/`, `src/pages/api/entradas.ts`) leen todo de la plataforma con la llave del
 * servidor: nunca el cupo, solo `left` (cuántas se pueden pedir) y el estado de cada localidad.
 */
import type { EstadoEvento, EstadoLocalidad } from '@plataforma/sdk';

export const ESTADO_EVENTO: Record<EstadoEvento, string> = {
  'a-la-venta': 'A la venta',
  agotado: 'Agotado',
  pausado: 'Venta pausada',
  'venta-cerrada': 'Venta cerrada',
  pasado: 'Ya pasó',
  terminado: 'Terminado',
  cancelado: 'Cancelado',
};

export const ESTADO_LOCALIDAD: Record<EstadoLocalidad, string> = {
  disponible: 'Disponible',
  agotada: 'Agotada',
  'venta-cerrada': 'Venta cerrada',
};

/** El slug de un evento (letras, números y guiones; también con tilde o eñe). */
export const EVENT_SLUG = /^[\p{L}\p{N}_-]{1,120}$/u;

/** Los avisos de la página del evento: un código, nunca un texto que venga en la dirección. */
export const AVISOS: Record<string, string> = {
  elige: 'Elige al menos una entrada.',
  localidades: 'Algo cambió mientras elegías (una localidad se agotó o cerró). Revisa y vuelve a intentar.',
  cerrado: 'La venta de este evento ya no está abierta.',
  // W1: en vista previa no se compra nada.
  vista: 'Vista previa: esto se activa al conectar el sitio.',
};
