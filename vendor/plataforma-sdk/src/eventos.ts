/**
 * Sprint 19a-2 — los eventos en el sitio a la medida del cliente: los tipos de `GET /v1/eventos` y
 * `GET /v1/eventos/:slug`, lo que devuelve el carrito del evento y los datos estructurados (schema.org `Event`) que
 * arma la MISMA función que la página de la plataforma (`eventJsonLd`, de `@plataforma/core/eventJsonLd`; en la copia
 * del sitio, `./nucleo/eventJsonLd`).
 *
 * Nunca el cupo: de cada localidad sale solo `left` (cuántas se pueden pedir ahora, como mucho el máximo por pedido)
 * y su estado. Guía: docs/eventos-en-sitios.md.
 */
import { eventJsonLd, jsonForScript } from './nucleo/eventJsonLd';

export type EstadoEvento =
  'a-la-venta' | 'agotado' | 'pausado' | 'venta-cerrada' | 'pasado' | 'terminado' | 'cancelado';

export type EstadoLocalidad = 'disponible' | 'agotada' | 'venta-cerrada';

export interface ImagenEvento {
  /** URL absoluta (la imagen pública de la plataforma). */
  src: string;
  /** null en las imágenes subidas antes del 19a-2 (su tamaño no se guardó). */
  width: number | null;
  height: number | null;
}

/** Un evento en la cartelera. */
export interface EventoResumen {
  slug: string;
  nombre: string;
  /** ISO 8601 (UTC). */
  fecha: string;
  /** Ya escritos en la zona del cliente: «sábado 5 de diciembre · 21:00» y «5 dic · 21:00». */
  fechaTexto: { larga: string; corta: string };
  lugar: string;
  /** El flyer (o, sin flyer, la foto del lugar). */
  flyer: ImagenEvento | null;
  estado: EstadoEvento;
  /** «Desde $X» en centavos, con IVA: la localidad más barata abierta y con lugar; null si no se vende. */
  desde: number | null;
  /** La dirección pública del evento (en el sitio si el sitio declara los eventos). */
  url: string;
}

export interface Cartelera {
  /** A la venta, del más cercano al más lejano. */
  proximos: EventoResumen[];
  /** Los que ya pasaron (como mucho 24), del más reciente al más viejo. */
  pasados: EventoResumen[];
  /** La dirección pública de la cartelera. */
  cartelera: string;
}

export interface LocalidadEvento {
  id: string;
  nombre: string;
  /** En centavos, con IVA. */
  precio: number;
  color: string;
  estado: EstadoLocalidad;
  /** Cuántas se pueden pedir ahora: min(lo que queda, máximo por pedido). Nunca el cupo. 0 si no se vende. */
  left: number;
}

/** Un evento con todo, para su página. Un borrador nunca sale (404 → `evento()` da null). */
export interface Evento extends EventoResumen {
  zonaHoraria: string;
  direccion: string | null;
  /** El enlace «Cómo llegar» (el del mapa que puso el cliente, o uno de Google Maps con la dirección). */
  mapa: string | null;
  descripcion: string | null;
  artistas: { nombre: string; foto: ImagenEvento | null; enlace: string | null }[];
  preguntas: { pregunta: string; respuesta: string }[];
  imagenCompartir: ImagenEvento | null;
  imagenLugar: ImagenEvento | null;
  reprogramado: { fechaAnterior: string } | null;
  /** El texto del estado cuando no se vende («La venta está pausada…»), o null. */
  aviso: string | null;
  maximoPorPedido: number;
  organizador: { nombre: string };
  localidades: LocalidadEvento[];
}

/** Lo que devuelve `crearCarritoEvento` y `ponerPromotorEvento`. */
export interface CarritoEvento {
  /** Guárdalo (cookie del sitio): con él vuelve a `urlPago`. La plataforma no pone cookies. */
  token: string;
  /** El promotor que quedó en el carrito (si el `ref` valía para ESTE evento). */
  promotor: { codigo: string; nombre: string } | null;
  /** `/pagar?carrito=…` en el dominio del sitio (17a-1): redirige ahí al comprador. */
  urlPago: string;
}

export interface OpcionesDatosEstructurados {
  /** La URL de la página del evento (por defecto `evento.url`). */
  url?: string;
  /** La URL del sitio del organizador, si quieres que salga. */
  urlOrganizador?: string | null;
}

/**
 * Los datos estructurados del evento (schema.org `Event`) listos para `<script type="application/ld+json">`:
 * `objeto` para inspeccionarlo y `json` ya escapado para meterlo dentro del `<script>` sin riesgo.
 */
export function datosEstructuradosEvento(
  evento: Evento,
  opciones: OpcionesDatosEstructurados = {},
): { objeto: Record<string, unknown>; json: string } {
  const objeto = eventJsonLd({
    name: evento.nombre,
    description: evento.descripcion,
    url: opciones.url ?? evento.url,
    startsAt: new Date(evento.fecha),
    rescheduledFrom: evento.reprogramado ? new Date(evento.reprogramado.fechaAnterior) : null,
    cancelled: evento.estado === 'cancelado',
    venue: evento.lugar,
    venueAddress: evento.direccion,
    images: [evento.flyer?.src, evento.imagenCompartir?.src].filter((s): s is string => !!s),
    organizer: { name: evento.organizador.nombre, url: opciones.urlOrganizador ?? null },
    offers: evento.localidades.map((l) => ({
      name: l.nombre,
      priceCents: l.precio,
      available: l.estado === 'disponible',
    })),
  });
  return { objeto, json: jsonForScript(objeto) };
}
