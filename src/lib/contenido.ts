/**
 * Ayudantes para mostrar lo que llega de las colecciones y los bloques (los mismos formatos con la plataforma o con
 * la carpeta `plataforma/`): texto, fotos con sus tamaños, texto enriquecido y precios.
 */
import { textoEnriquecido, type TextoEnriquecido } from '@plataforma/sdk';

export const texto = (v: unknown): string => (typeof v === 'string' ? v : '');
export const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export interface FotoVista {
  src: string;
  alt: string;
  width: number | undefined;
  height: number | undefined;
  srcset: string | undefined;
}

/** Una foto de la API (`{ src, alt, width, height, variantes }`) lista para `<img>`; null si no hay. */
export function foto(v: unknown): FotoVista | null {
  if (!v || typeof v !== 'object' || typeof (v as { src?: unknown }).src !== 'string') return null;
  const f = v as { src: string; alt?: unknown; width?: unknown; height?: unknown; variantes?: unknown };
  const variantes = Array.isArray(f.variantes) ? (f.variantes as { src: string; width: number }[]) : [];
  return {
    src: f.src,
    alt: texto(f.alt),
    width: numero(f.width) || undefined,
    height: numero(f.height) || undefined,
    srcset: variantes.length ? variantes.map((x) => `${x.src} ${x.width}w`).join(', ') : undefined,
  };
}

/** Varias fotos (un campo de galería). */
export const fotos = (v: unknown): FotoVista[] =>
  Array.isArray(v) ? v.map(foto).filter((f): f is FotoVista => !!f) : [];

/** Texto enriquecido → HTML (la misma función que usa la plataforma). Vacío si no hay. */
export const html = (v: unknown): string =>
  v && (typeof v === 'string' || Array.isArray(v)) ? textoEnriquecido(v as TextoEnriquecido) : '';

/** 185000 → «$185.000». */
export const dolares = (n: number) =>
  new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

/** «2026-11-02» → «2 de noviembre de 2026». */
export function fecha(v: unknown): string {
  const s = texto(v);
  if (!/^\d{4}-\d{2}(-\d{2})?$/.test(s)) return s;
  const d = new Date(`${s.length === 7 ? `${s}-01` : s}T12:00:00Z`);
  return new Intl.DateTimeFormat('es-EC', {
    timeZone: 'UTC',
    day: s.length === 7 ? undefined : 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d);
}
