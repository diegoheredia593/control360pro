/**
 * LAS SECCIONES DEL SITIO: se encienden y se apagan aquí, y en ningún otro lado.
 *
 * Una sección apagada no sale en el menú ni en la portada, sus direcciones dan 404 y nunca le pide nada a la
 * plataforma. Para sacarla del repo del todo (sus páginas y sus datos de ejemplo en `plataforma/`), ver «Apagar una
 * sección» en README.md. `npm run plantilla:sitio -- <carpeta> --tipo <tipo>` (repo de la plataforma) ya entrega el
 * sitio con las secciones del tipo elegido y sin los archivos de las apagadas.
 */

export interface Secciones {
  /** Página «Nosotros» (textos editables: plataforma/bloques.json, página `nosotros`). */
  nosotros: boolean;
  /** Colección `servicios`: lista y página de cada servicio, con «Pedir cotización». */
  servicios: boolean;
  /** Colección `blog`: artículos o noticias, con su página. El nombre del menú: NOMBRES.blog. */
  blog: boolean;
  /** Colección `equipo`: las personas, con su cargo y su foto. */
  equipo: boolean;
  /** Colección `testimonios`: en la portada y en Servicios (no tiene página propia). */
  testimonios: boolean;
  /** Colección `preguntas`: las preguntas frecuentes, en la portada (abren y cierran sin JavaScript). */
  preguntas: boolean;
  /** Colección `galeria`: álbumes o proyectos con sus fotos. El nombre del menú: NOMBRES.galeria. */
  galeria: boolean;
  /** Colección `listados`: propiedades, cursos… con filtros. El nombre del menú: NOMBRES.listados. */
  listados: boolean;
  /**
   * Los productos de la tienda de la plataforma.
   * - `'venta'`: con carrito y pago.
   * - `'catalogo'`: sin pago; cada producto lleva «Pedir cotización» (formulario `cotizacion`).
   */
  tienda: 'venta' | 'catalogo' | false;
  /** La cartelera y las entradas de los eventos (se pagan en el pago de la plataforma, dentro del sitio). */
  entradas: boolean;
  /** La carta del restaurante, con pedidos (para llevar, a domicilio) que se pagan en el pago de la plataforma. */
  carta: boolean;
  /**
   * La agenda.
   * - `'propia'`: elegir el tipo de cita, el día y la hora dentro del sitio (SDK).
   * - `'enlace'`: un botón a la página para agendar de la plataforma (AGENDA_ENLACE).
   */
  agenda: 'propia' | 'enlace' | false;
  /** Los formularios (plataforma/formularios/<clave>.json): llegan a la bandeja del portal del cliente. */
  formularios: {
    contacto: boolean;
    /** «Pedir cotización» de un producto o servicio. */
    cotizacion: boolean;
    /** Inscripción a un curso o actividad. */
    inscripcion: boolean;
    /** Suscribirse a las novedades (en el pie y en el blog). */
    suscripcion: boolean;
    /** Pedir una visita a una propiedad (desde un listado). */
    visita: boolean;
  };
}

// secciones:inicio — tipo «Servicios» (combinaciones/servicios.json de la plantilla). Cambia lo que haga falta.
export const SECCIONES: Secciones = {
  nosotros: true,
  servicios: true,
  blog: false,
  equipo: false,
  testimonios: false,
  preguntas: true,
  galeria: true,
  listados: false,
  tienda: false,
  entradas: false,
  carta: false,
  agenda: 'propia',
  formularios: { contacto: true, cotizacion: true, inscripcion: false, suscripcion: false, visita: false },
};

/** Cómo se llaman en el menú las secciones que cambian de nombre según el negocio. */
export const NOMBRES = {
  blog: 'Blog',
  galeria: 'Eventos',
  listados: 'Listados',
  tienda: 'Tienda',
};

/** El formulario al que lleva cada elemento de `listados` («Pedir una visita», «Inscribirme»…). */
export const FORMULARIO_LISTADOS: 'visita' | 'inscripcion' | 'cotizacion' = 'visita';

/** Con `agenda: 'enlace'`: la dirección de «Tu página para agendar» (portal → Agenda → Ajustes). */
export const AGENDA_ENLACE = '';
// secciones:fin

const f = SECCIONES.formularios;
const pago = SECCIONES.tienda === 'venta' || SECCIONES.entradas || SECCIONES.carta;

/**
 * Qué sección es dueña de cada dirección. Una dirección de una sección apagada da 404 (src/middleware.ts) sin pasar por
 * su página: así la sección no le pide nada a la plataforma aunque su archivo siga en el repo.
 */
const RUTAS: [RegExp, boolean][] = [
  [/^\/nosotros\/?$/, SECCIONES.nosotros],
  [/^\/servicios(?:\/|$)/, SECCIONES.servicios],
  [/^\/blog(?:\/|$)/, SECCIONES.blog],
  [/^\/equipo\/?$/, SECCIONES.equipo],
  [/^\/galeria\/?$/, SECCIONES.galeria],
  [/^\/listados(?:\/|$)/, SECCIONES.listados],
  [/^\/tienda(?:\/|$)/, SECCIONES.tienda !== false],
  [/^\/(?:carrito\/?$|api\/carrito$)/, SECCIONES.tienda === 'venta'],
  // El pago y el pedido de la plataforma: los usan la tienda, las entradas y la carta.
  [/^\/(?:pagar|compra|assets\/tienda-app)(?:\/|$)/, pago],
  [/^\/(?:entradas(?:\/|$)|api\/entradas$)/, SECCIONES.entradas],
  [/^\/(?:carta(?:\/|$)|pedido\/?$|api\/pedido$)/, SECCIONES.carta],
  [/^\/agendar(?:\/|$)/, SECCIONES.agenda === 'propia'],
  [/^\/contacto\/?$/, f.contacto],
  [/^\/cotizar\/?$/, f.cotizacion],
  [/^\/inscripcion\/?$/, f.inscripcion],
  [/^\/suscribirse\/?$/, f.suscripcion],
  [/^\/visita\/?$/, f.visita],
];

/** ¿La dirección es de una sección apagada? */
export function rutaApagada(ruta: string): boolean {
  return RUTAS.some(([patron, encendida]) => !encendida && patron.test(ruta));
}

/** Una entrada del menú principal. */
export interface EntradaMenu {
  href: string;
  texto: string;
}

/** El menú principal, solo con las secciones encendidas, en el orden en que se muestran. */
export function menu(): EntradaMenu[] {
  const items: (EntradaMenu | false)[] = [
    SECCIONES.servicios && { href: '/servicios', texto: 'Servicios' },
    SECCIONES.listados && { href: '/listados', texto: NOMBRES.listados },
    SECCIONES.tienda !== false && {
      href: '/tienda',
      texto: SECCIONES.tienda === 'catalogo' && NOMBRES.tienda === 'Tienda' ? 'Catálogo' : NOMBRES.tienda,
    },
    SECCIONES.carta && { href: '/carta', texto: 'Carta' },
    SECCIONES.entradas && { href: '/entradas', texto: 'Eventos' },
    SECCIONES.galeria && { href: '/galeria', texto: NOMBRES.galeria },
    SECCIONES.nosotros && { href: '/nosotros', texto: 'Nosotros' },
    SECCIONES.blog && { href: '/blog', texto: NOMBRES.blog },
    SECCIONES.equipo && { href: '/equipo', texto: 'Equipo' },
    SECCIONES.agenda === 'propia' && { href: '/agendar', texto: 'Agendar' },
    SECCIONES.agenda === 'enlace' && !!AGENDA_ENLACE && { href: AGENDA_ENLACE, texto: 'Agendar' },
    f.contacto && { href: '/contacto', texto: 'Contacto' },
    SECCIONES.tienda === 'venta' && { href: '/carrito', texto: 'Carrito' },
    SECCIONES.carta && { href: '/pedido', texto: 'Tu pedido' },
  ];
  return items.filter((i): i is EntradaMenu => !!i);
}
