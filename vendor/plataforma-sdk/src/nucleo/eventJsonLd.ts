/**
 * Sprint 19a-1 (en su propio archivo desde el 19a-2) — los datos estructurados (schema.org `Event`) de la página de un
 * evento. Puro y SIN dependencias: lo usa la página de la plataforma (`worker/routes/ticketPages.ts`) y el SDK del
 * sitio (`@plataforma/core/eventJsonLd`, copiado a `vendor/plataforma-sdk/src/nucleo/`), así los dos arman lo mismo.
 *
 * Nunca el cupo: las ofertas solo llevan el precio y si está disponible o agotada (regla del 15a).
 */

export type PublicEventState =
  'open' | 'soldout' | 'closed' | 'rescheduled' | 'cancelled' | 'past' | 'paused';

export interface EventJsonLdInput {
  name: string;
  description: string | null;
  url: string;
  startsAt: Date;
  /** null = nunca se reprogramó. */
  rescheduledFrom: Date | null;
  cancelled: boolean;
  venue: string;
  venueAddress: string | null;
  images: string[];
  organizer: { name: string; url: string | null };
  /** Solo precio y si está disponible: nunca el cupo. */
  offers: { name: string; priceCents: number; available: boolean }[];
}

/** El objeto `Event` para `<script type="application/ld+json">` (sin cupo, sin datos de nadie). */
export function eventJsonLd(input: EventJsonLdInput): Record<string, unknown> {
  const status = input.cancelled
    ? 'https://schema.org/EventCancelled'
    : input.rescheduledFrom
      ? 'https://schema.org/EventRescheduled'
      : 'https://schema.org/EventScheduled';
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: input.name,
    ...(input.description ? { description: input.description.slice(0, 500) } : {}),
    url: input.url,
    startDate: input.startsAt.toISOString(),
    ...(input.rescheduledFrom ? { previousStartDate: input.rescheduledFrom.toISOString() } : {}),
    eventStatus: status,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: input.venue,
      ...(input.venueAddress ? { address: input.venueAddress } : {}),
    },
    ...(input.images.length ? { image: input.images } : {}),
    organizer: {
      '@type': 'Organization',
      name: input.organizer.name,
      ...(input.organizer.url ? { url: input.organizer.url } : {}),
    },
    offers: input.offers.map((o) => ({
      '@type': 'Offer',
      name: o.name,
      price: (o.priceCents / 100).toFixed(2),
      priceCurrency: 'USD',
      availability: o.available ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
      url: input.url,
    })),
  };
}

/** El JSON para dentro de un `<script>`: sin `<` (no puede cerrar la etiqueta ni abrir otra). */
export const jsonForScript = (value: unknown): string =>
  JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/[\u2028\u2029]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16)}`);
