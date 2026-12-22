/**
 * Tienda (sprint 13a): tipos de /v1/tienda/* y los ayudantes que no son llamadas a la API. La vitrina (catálogo,
 * producto y carrito) la arma el sitio con `crearCliente(...)`; el pago (`/pagar`) y la página del pedido
 * (`/compra/<token>`) son de la plataforma, con la marca del cliente, y se sirven en el dominio del sitio con
 * `reenviarTienda`. Ver docs/tienda-en-sitios.md.
 *
 * Todos los montos van en CENTAVOS (enteros): 950 = $9,50. Los precios ya incluyen el IVA.
 */

/** Una foto del catálogo con sus tamaños (para `srcset`), de menor a mayor. */
export interface FotoTienda {
  src: string;
  width: number | null;
  height: number | null;
  alt: string;
  variantes: { src: string; width: number; height: number }[];
}

export interface CategoriaTienda {
  id: string;
  slug: string;
  nombre: string;
  /** Slug de la categoría padre (hasta dos niveles), o null si es de primer nivel. */
  padre: string | null;
  /** Productos publicados en la categoría (una categoría padre cuenta también los de sus subcategorías). */
  productos: number;
}

/** El descuento automático que se aplica (la etiqueta es «−15 %» o «−$3,00»). */
export interface DescuentoAplicado {
  nombre: string;
  etiqueta: string;
}

/** Un producto en una lista (GET /v1/tienda/productos). */
export interface ProductoResumen {
  id: string;
  slug: string;
  nombre: string;
  descripcionCorta: string | null;
  categoria: { slug: string; nombre: string } | null;
  destacado: boolean;
  foto: FotoTienda | null;
  /** Rango de precios de sus variantes (iguales si hay un solo precio). */
  precio: { desde: number; hasta: number };
  /** El mismo rango con el descuento automático vigente (igual a `precio` si no hay). */
  precioConDescuento: { desde: number; hasta: number };
  /** El «precio anterior» más alto (se muestra tachado), o null. */
  precioAnterior: number | null;
  descuento: DescuentoAplicado | null;
  /** Cuántas variantes tiene. */
  variantes: number;
  /** Todas sus variantes sin stock disponible. */
  agotado: boolean;
}

export interface VarianteTienda {
  /** El id que se manda al carrito. */
  id: string;
  /** Un valor por opción, en el orden de `opciones` («Molido», «500 g»). */
  opciones: string[];
  /** «Molido · 500 g» (vacío si el producto no tiene opciones). */
  etiqueta: string;
  sku: string | null;
  precio: number;
  precioAnterior: number | null;
  precioConDescuento: number;
  descuento: DescuentoAplicado | null;
  /** Stock disponible (lo reservado por pedidos sin pagar ya está restado). */
  disponible: number;
  agotado: boolean;
}

/** Un producto con todo (GET /v1/tienda/productos/:slug). */
export interface ProductoTienda extends Omit<ProductoResumen, 'variantes'> {
  descripcion: string | null;
  fotos: FotoTienda[];
  opciones: { nombre: string; valores: string[] }[];
  variantes: VarianteTienda[];
  necesitaEnvio: boolean;
}

export interface PaginaDeProductos {
  productos: ProductoResumen[];
  total: number;
  pagina: number;
  porPagina: number;
}

export interface OpcionesProductos {
  /** Slug de la categoría. */
  categoria?: string | undefined;
  /** Busca en el nombre y la descripción corta. */
  buscar?: string | undefined;
  pagina?: number | undefined;
  /** Hasta 100 (por defecto 24). */
  porPagina?: number | undefined;
}

export interface LineaCarrito {
  variante: string;
  producto: { id: string; slug: string; nombre: string };
  etiqueta: string;
  foto: FotoTienda | null;
  cantidad: number;
  /** Stock disponible de la variante (la cantidad ya se ajustó si había menos). */
  disponible: number;
  precioUnitario: number;
  precioAnterior: number | null;
  /** precioUnitario × cantidad. */
  subtotal: number;
  /** Descuento automático + el del código en esta línea. */
  descuento: number;
  total: number;
}

/**
 * El carrito, con los totales calculados SIEMPRE en el servidor. `avisos` explica lo que cambió solo («Ya no hay
 * stock de…», «El código X venció»): muéstralos. El envío se calcula en el pago, con la dirección.
 */
export interface Carrito {
  /** Guárdalo donde quieras (cookie del sitio, sesión…): la plataforma no pone cookies. Vence a los 30 días. */
  token: string;
  lineas: LineaCarrito[];
  codigo: { codigo: string; etiqueta: string; aplicado: boolean } | null;
  /**
   * Sprint 17d-1: el promotor del carrito (llegó con su enlace o escribió su código). `descuento` es el suyo, si tiene
   * («Código de Ana · −10 %»); no se suma a otro código: `aplicado` dice si es el que se aplica. Va siempre al pago.
   */
  promotor: {
    codigo: string;
    nombre: string;
    descuento: { etiqueta: string; aplicado: boolean } | null;
  } | null;
  /** `descuentoCodigo` es el del código o, si ganó, el del promotor. */
  totales: { subtotal: number; descuentoAutomatico: number; descuentoCodigo: number; total: number };
  articulos: number;
  avisos: string[];
  /** URL absoluta del pago (en el dominio de la tienda). */
  urlPago: string;
}

/** Lo mínimo de un service binding de Cloudflare (`env.PLATAFORMA`). */
export interface Plataforma {
  fetch(request: Request): Promise<Response>;
}

export interface OpcionesReenvio {
  /** El service binding al Worker de la plataforma. */
  plataforma: Plataforma;
  /** La llave del sitio (pk_...) con el alcance `tienda:carrito`. Del entorno, nunca en el código. */
  llave: string;
}

/** Las rutas que el sitio reenvía (y nada más): la vitrina básica, el pago, el pedido y sus recursos. */
const RUTAS_TIENDA =
  /^\/(?:tienda(?:\/[^/]+){0,2}|pagar(?:\/[^/]+)?|compra\/[^/]+(?:\/[^/]+)?|assets\/tienda-app\/[^/]+)$/;

/** ¿Esta ruta es de la tienda de la plataforma (`/tienda…`, `/pagar…`, `/compra/…` o sus recursos)? */
export const esRutaDeTienda = (ruta: string): boolean => RUTAS_TIENDA.test(ruta);

/**
 * Para el Worker del sitio: si la petición es de la tienda (`/tienda…`, `/pagar…`, `/compra/…` o
 * `/assets/tienda-app/…`), la reenvía tal cual a la plataforma por el service binding, con la llave del sitio, y devuelve su respuesta; si no, null (el
 * sitio sigue con lo suyo). La URL no cambia: la página, sus formularios y sus recursos quedan en el dominio del
 * cliente. Sin una llave válida la plataforma responde 401.
 *
 *   const respuesta = await reenviarTienda(request, { plataforma: env.PLATAFORMA, llave: env.PLATAFORMA_LLAVE });
 *   if (respuesta) return respuesta;
 */
export async function reenviarTienda(request: Request, opciones: OpcionesReenvio): Promise<Response | null> {
  const url = new URL(request.url);
  if (!esRutaDeTienda(url.pathname)) return null;
  return opciones.plataforma.fetch(await peticionReenviada(request, url, opciones, {}));
}

/** La petición del navegador, tal cual, con la llave del sitio y sin sus cookies. */
async function peticionReenviada(
  request: Request,
  url: URL,
  opciones: OpcionesReenvio,
  extra: Record<string, string>,
): Promise<Request> {
  const headers = new Headers(request.headers);
  headers.set('X-Plataforma-Reenvio', 'tienda');
  headers.set('Authorization', `Bearer ${opciones.llave}`);
  for (const [nombre, valor] of Object.entries(extra)) headers.set(nombre, valor);
  // Las cookies del sitio no son de la plataforma: no viajan.
  headers.delete('Cookie');
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  return new Request(url.toString(), {
    method: request.method,
    headers,
    body: hasBody ? await request.arrayBuffer() : null,
    redirect: 'manual',
  });
}

// ---------------------------------------------------------------------------
// El pago y el pedido DENTRO del diseño del sitio (sprint 17a-1)
// ---------------------------------------------------------------------------

/** Las rutas del pago y del pedido (con sus recursos): las que tienen modo contenido. */
const RUTAS_PAGO = /^\/(?:pagar(?:\/[^/]+)?|compra\/[^/]+(?:\/[^/]+)?|assets\/tienda-app\/[^/]+)$/;

/** ¿Esta ruta es del pago (`/pagar…`), del pedido (`/compra/…`) o de sus recursos (`/assets/tienda-app/…`)? */
export const esRutaDelPago = (ruta: string): boolean => RUTAS_PAGO.test(ruta);

/** Lo que el sitio dibuja dentro de su diseño (ver `contenidoTienda`). */
export interface ContenidoDelPago {
  tipo: 'contenido';
  /** El código HTTP de la página del sitio: 200, o 4xx cuando el formulario vuelve con errores (422) o un aviso. */
  estado: number;
  /** «Finalizar compra», «Pago», «Tu pedido»…: para el `<title>` del sitio. */
  titulo: string;
  /** `checkout` (el formulario), `pay` (transferencia o enlace), `tracking` (el pedido) o `message` (un aviso). */
  pagina: string;
  /**
   * El contenido, ya escapado por la plataforma: `<div class="tp" …>…</div>`. Se inserta TAL CUAL (en Astro,
   * `<Fragment set:html={…} />`). Es HTML de la plataforma y de nadie más: nunca lo mezcles con texto del navegador.
   */
  html: string;
  /** Hojas de estilo para el `<head>` (direcciones del propio sitio: viajan por el reenvío). */
  estilos: string[];
  /** Scripts, con `defer`, después del contenido. Sin ellos todo funciona igual (formularios normales). */
  scripts: string[];
  /** Cabeceras para la respuesta del sitio (`Cache-Control: no-store`, `Referrer-Policy`, `X-Robots-Tag`). */
  cabeceras: Record<string, string>;
}

/**
 * - `contenido`: dibújalo dentro de tu diseño.
 * - `respuesta`: devuélvela tal cual (una redirección después de un envío, el CSS o el JS, el resumen en JSON).
 * - `no-encontrado`: el carrito o el pedido no existe (o no es de este cliente): muestra tu 404.
 */
export type ResultadoTienda =
  ContenidoDelPago | { tipo: 'respuesta'; respuesta: Response } | { tipo: 'no-encontrado' };

const CABECERAS_DEL_CONTENIDO = ['Cache-Control', 'Referrer-Policy', 'X-Robots-Tag'];

/**
 * Para la página del sitio que atiende `/pagar…` y `/compra/…` (GET y POST): le pide a la plataforma, por el service
 * binding y con la llave, el CONTENIDO del pago o del pedido para dibujarlo dentro del diseño del sitio. Los envíos
 * del formulario (POST) pasan igual: vuelven como redirección (`respuesta`) o como el mismo formulario con sus errores
 * (`contenido`, estado 422). Devuelve null si la ruta no es del pago. Ver docs/tienda-en-sitios.md.
 *
 *   const r = await contenidoTienda(Astro.request, { plataforma: env.PLATAFORMA, llave: env.PLATAFORMA_LLAVE });
 *   if (!r || r.tipo === 'no-encontrado') return Astro.rewrite('/404');
 *   if (r.tipo === 'respuesta') return r.respuesta;
 *   // r.html dentro del diseño; r.estilos en el <head>; r.scripts al final; r.cabeceras y r.estado en la respuesta.
 */
export async function contenidoTienda(
  request: Request,
  opciones: OpcionesReenvio,
): Promise<ResultadoTienda | null> {
  const url = new URL(request.url);
  if (!esRutaDelPago(url.pathname)) return null;
  const respuesta = await opciones.plataforma.fetch(
    await peticionReenviada(request, url, opciones, { 'X-Plataforma-Formato': 'contenido' }),
  );
  if (respuesta.headers.get('X-Plataforma-Contenido') === '1') {
    const datos = (await respuesta.json()) as Omit<ContenidoDelPago, 'tipo' | 'estado' | 'cabeceras'>;
    const cabeceras: Record<string, string> = {};
    for (const nombre of CABECERAS_DEL_CONTENIDO) {
      const valor = respuesta.headers.get(nombre);
      if (valor) cabeceras[nombre] = valor;
    }
    return {
      tipo: 'contenido',
      estado: respuesta.status,
      titulo: datos.titulo,
      pagina: datos.pagina,
      html: datos.html,
      estilos: datos.estilos,
      scripts: datos.scripts,
      cabeceras,
    };
  }
  if (respuesta.status === 404) return { tipo: 'no-encontrado' };
  return { tipo: 'respuesta', respuesta };
}

/**
 * La URL del pago de un carrito. Con `origen` (p. ej. `https://cumbrecafe.ec`) es absoluta; sin él, relativa al sitio
 * (`/pagar?carrito=…`), que es lo que conviene cuando el sitio reenvía el pago. El carrito también trae `urlPago`.
 */
export function urlDePago(token: string, origen = ''): string {
  return `${origen.replace(/\/+$/, '')}/pagar?carrito=${encodeURIComponent(token)}`;
}

/** Alias en inglés de `urlDePago` (el nombre que usa la documentación del sprint). */
export const checkoutUrl = urlDePago;

/** 950 → «$9,50» (para mostrar los centavos de la API). */
export function formatearPrecio(centavos: number): string {
  return new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' }).format(centavos / 100);
}

// ---------------------------------------------------------------------------
// Restaurante (sprint 20a): /v1/restaurante/*. Mismos alcances que la tienda («tienda:leer» y «tienda:carrito»).
// Nunca hay stock: cada plato está «disponible», «agotado» o «cerrado» (fuera de su horario).
// ---------------------------------------------------------------------------

export type DisponibilidadPlato = 'disponible' | 'agotado' | 'cerrado';
export type FormaDePedir = 'para_llevar' | 'a_domicilio' | 'mesa';

export interface OpcionPlato {
  /** El id que se manda en `opciones` al agregar el plato. */
  id: string;
  nombre: string;
  /** Lo que suma al precio del plato (puede ser 0). */
  precioExtra: number;
  disponible: boolean;
}

/** Un grupo de opciones («Tamaño», «Extras»): elegir entre `minimo` y `maximo` (minimo 0 = opcional). */
export interface GrupoDeOpciones {
  id: string;
  nombre: string;
  minimo: number;
  maximo: number;
  opciones: OpcionPlato[];
}

export interface PlatoResumen {
  id: string;
  nombre: string;
  descripcion: string | null;
  foto: FotoTienda | null;
  /** El precio del plato sin opciones (con IVA). */
  precio: number;
  /** 0, 5 o 15. */
  tarifaIva: number;
  /** «vegetariano», «vegano», «sin_gluten», «sin_lactosa», «picante»… */
  etiquetas: string[];
  disponibilidad: DisponibilidadPlato;
  tieneOpciones: boolean;
}

/** GET /v1/restaurante/platos/:id */
export interface Plato extends PlatoResumen {
  grupos: GrupoDeOpciones[];
}

/** GET /v1/restaurante/menu */
export interface MenuRestaurante {
  abierto: boolean;
  /** «abre hoy a las 18:00» cuando está cerrado; null si está abierto. */
  abre: string | null;
  formas: FormaDePedir[];
  minutosPreparacion: number;
  /** Se puede pedir para llevar a una hora, también con el local cerrado. */
  programar: boolean;
  categorias: { nombre: string; cerrada: boolean; platos: PlatoResumen[] }[];
}

/** Una línea al agregar: el plato, las opciones elegidas (ids), una nota y la cantidad. */
export interface LineaPlato {
  plato: string;
  opciones?: string[];
  nota?: string | null;
  cantidad: number;
}

export interface LineaCarritoRestaurante {
  /** La posición en el carrito: para cambiar la cantidad o quitarla. */
  indice: number;
  plato: { id: string; nombre: string };
  opciones: { id: string; grupo: string; nombre: string; precioExtra: number }[];
  /** «Grande · Aguacate» */
  etiqueta: string;
  nota: string | null;
  cantidad: number;
  /** Plato + opciones, calculado en el servidor. */
  precioUnitario: number;
  total: number;
  disponibilidad: DisponibilidadPlato;
}

export interface CarritoRestaurante {
  token: string;
  lineas: LineaCarritoRestaurante[];
  totales: { subtotal: number };
  articulos: number;
  /** «Se agotó «Ceviche»: lo quitamos de tu pedido.» */
  avisos: string[];
  /** El pago de la plataforma (elige la forma de pedir, la hora o la dirección, y cómo pagar). */
  urlPago: string;
}
