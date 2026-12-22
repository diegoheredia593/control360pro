/**
 * LA FUENTE LOCAL (modo vista previa): la carpeta `plataforma/` del sitio, leída al compilar. Tiene la misma forma que
 * el cliente de la plataforma (`Cliente` de `@plataforma/sdk`), así que las páginas no saben de dónde vienen los datos.
 *
 * - Páginas y textos: `plataforma/bloques.json`. Colecciones: `plataforma/colecciones/` y `plataforma/semilla/` (los
 *   mismos archivos que se sincronizan, docs/formato-sitio.md). Formularios: `plataforma/formularios/`.
 * - Tienda: `plataforma/tienda/catalogo.json`, en el formato de la importación de la tienda
 *   (docs/formato-importacion-tienda.md del repo de la plataforma).
 * - Eventos, carta y agenda: `plataforma/vista-previa/` (solo para la vista previa: nunca se sincronizan; en la entrega
 *   se cargan en el portal). Ver PLATAFORMA.md.
 *
 * Nunca hace un pedido a la plataforma. Lo que escribe (enviar un formulario, agregar al carrito, comprar, pedir,
 * agendar) lanza `ErrorVistaPrevia`: la página muestra «Vista previa: esto se activa al conectar el sitio» y no manda
 * nada. Nunca simula una compra.
 */
import {
  ErrorApiPlataforma,
  type Bloque,
  type Cartelera,
  type CategoriaTienda,
  type Cliente,
  type Evento,
  type EventoResumen,
  type FotoTienda,
  type GrupoDeOpciones,
  type HorariosLibres,
  type MenuRestaurante,
  type OpcionesProductos,
  type PaginaDeElementos,
  type PaginaDeProductos,
  type Plato,
  type PlatoResumen,
  type ProductoResumen,
  type ProductoTienda,
  type TipoDeCita,
  type VarianteTienda,
} from '@plataforma/sdk';

/** Lo que una página recibe al intentar escribir en vista previa. */
export class ErrorVistaPrevia extends Error {
  constructor() {
    super('Vista previa: esto se activa al conectar el sitio.');
    this.name = 'ErrorVistaPrevia';
  }
}

// ---------------------------------------------------------------------------
// Los archivos (Vite los mete en el Worker al compilar)
// ---------------------------------------------------------------------------

const ARCHIVOS = import.meta.glob<unknown>('/plataforma/**/*.json', { eager: true, import: 'default' });
type Imagen = string | { src: string; width: number; height: number };
const IMAGENES = import.meta.glob<Imagen>('/plataforma/fotos/**/*.{png,jpg,jpeg,webp,PNG,JPG,JPEG,WEBP}', {
  eager: true,
  import: 'default',
});

const leer = (ruta: string): unknown => ARCHIVOS[`/plataforma/${ruta}`];
type Obj = Record<string, unknown>;
const esObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const lista = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(esObj) : []);
const texto = (v: unknown): string => (typeof v === 'string' ? v : '');
const numero = (v: unknown, otro = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : otro);
const centavos = (dolares: unknown): number => Math.round(numero(dolares) * 100);
const noExiste = (que: string) => new ErrorApiPlataforma(404, `${que} no existe en plataforma/.`, null);
/** Fecha fija de los elementos de ejemplo (no hay historial en la vista previa). */
const FECHA = '2026-01-01T00:00:00.000Z';

/** `/fotos/x.png` (como se cita en los datos) → la dirección del archivo dentro del sitio compilado. */
function archivoDeFoto(src: string): { url: string; width: number | null; height: number | null } | null {
  if (!src.startsWith('/fotos/')) return null;
  let ruta = src.split(/[?#]/)[0] ?? src;
  try {
    ruta = decodeURIComponent(ruta);
  } catch {
    // se usa tal cual
  }
  const img = IMAGENES[`/plataforma${ruta}`];
  if (!img) return null;
  return typeof img === 'string'
    ? { url: img, width: null, height: null }
    : { url: img.src, width: img.width, height: img.height };
}

/** Una foto citada `{ src: "/fotos/…", alt, width, height }` → la forma de la API (`src` del sitio, `variantes`). */
function foto(v: unknown): { src: string; width: number; height: number; alt: string; variantes: [] } | null {
  if (!esObj(v) || typeof v['src'] !== 'string') return null;
  const archivo = archivoDeFoto(v['src']);
  return {
    src: archivo?.url ?? v['src'],
    width: numero(v['width'], archivo?.width ?? 0),
    height: numero(v['height'], archivo?.height ?? 0),
    alt: texto(v['alt']),
    variantes: [],
  };
}

/** Recorre un valor y cambia cada foto citada por su forma de la API. */
function conFotos(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(conFotos);
  if (!esObj(v)) return v;
  if (typeof v['src'] === 'string' && v['src'].startsWith('/fotos/')) return foto(v);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, conFotos(x)]));
}

/** Un texto enriquecido escrito como texto plano → párrafos (lo mismo que hace `plataforma:sincronizar`). */
function enriquecido(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  const parrafos = v
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.replace(/\s*\r?\n\s*/g, ' ').trim())
    .filter(Boolean);
  return parrafos.length ? parrafos.map((text) => ({ type: 'paragraph', content: [{ text }] })) : null;
}

/** Una foto de la tienda (`"tienda/cafe.png"`, relativa a plataforma/fotos/) → FotoTienda. */
function fotoTienda(nombre: string, alt: string): FotoTienda {
  const src = `/fotos/${nombre.replace(/^fotos\//, '')}`;
  const archivo = archivoDeFoto(src);
  return {
    src: archivo?.url ?? src,
    width: archivo?.width ?? null,
    height: archivo?.height ?? null,
    alt,
    variantes: [],
  };
}

// ---------------------------------------------------------------------------
// Contenido: bloques y colecciones
// ---------------------------------------------------------------------------

function bloques(paginas?: string[]): Record<string, Bloque> {
  const salida: Record<string, Bloque> = {};
  for (const b of lista(leer('bloques.json'))) {
    const pagina = texto(b['page']);
    if (paginas && !paginas.includes(pagina)) continue;
    const valor = b['control'] === 'rich' ? enriquecido(b['value']) : conFotos(b['value']);
    salida[texto(b['key'])] = { pagina, seccion: texto(b['section']), valor: valor ?? null };
  }
  return salida;
}

interface Campo {
  name: string;
  control: string;
}

function definicion(clave: string): { campos: Campo[]; slugField?: string; sortBy: unknown } | null {
  const def = leer(`colecciones/${clave}.json`);
  if (!esObj(def)) return null;
  const campos = lista(def['fields']).map((c) => ({ name: texto(c['name']), control: texto(c['control']) }));
  const slugField = typeof def['slugField'] === 'string' ? def['slugField'] : undefined;
  return { campos, sortBy: def['sortBy'] ?? 'order', ...(slugField ? { slugField } : {}) };
}

function elementos(clave: string): Obj[] {
  const def = definicion(clave);
  const semilla = leer(`semilla/${clave}.json`);
  if (!def) throw noExiste(`La colección «${clave}»`);
  const ricos = new Set(def.campos.filter((c) => c.control === 'rich').map((c) => c.name));
  return lista(semilla)
    .filter((e) => (e['estado'] ?? 'visible') === 'visible')
    .map((e) => {
      const datos = esObj(e['datos']) ? e['datos'] : {};
      const campos = Object.fromEntries(
        Object.entries(datos).map(([k, v]) => [k, ricos.has(k) ? enriquecido(v) : conFotos(v)]),
      );
      return {
        ...campos,
        id: `local-${clave}-${texto(e['idOrigen'])}`,
        slug: typeof e['slug'] === 'string' ? e['slug'] : null,
        orden: numero(e['orden']),
        creadoEn: texto(e['creado']) || FECHA,
        actualizadoEn: texto(e['actualizado']) || texto(e['creado']) || FECHA,
      };
    });
}

/** Igual que la plataforma: «campo:asc|desc», o el orden de la definición (manual o por un campo). */
function ordenar(items: Obj[], orden: string | undefined, sortBy: unknown): Obj[] {
  let campo = 'orden';
  let dir = 1;
  if (orden && /^[a-zA-Z0-9]+:(asc|desc)$/.test(orden)) {
    const [c, d] = orden.split(':');
    campo = c ?? 'orden';
    dir = d === 'desc' ? -1 : 1;
  } else if (esObj(sortBy) && typeof sortBy['field'] === 'string') {
    campo = sortBy['field'];
    dir = sortBy['direction'] === 'asc' ? 1 : -1;
  }
  const valor = (o: Obj) => {
    const v = o[campo];
    return esObj(v) ? texto(v['slug']) : (v as string | number | null | undefined);
  };
  return [...items].sort((a, b) => {
    const x = valor(a) ?? '';
    const y = valor(b) ?? '';
    return (x < y ? -1 : x > y ? 1 : 0) * dir;
  });
}

const coleccion = (async (
  clave: string,
  opciones: {
    pagina?: number;
    porPagina?: number;
    ordenarPor?: string;
    filtro?: Record<string, string>;
  } = {},
): Promise<PaginaDeElementos<Obj>> => {
  const def = definicion(clave);
  let items = elementos(clave);
  for (const [campo, valor] of Object.entries(opciones.filtro ?? {}))
    items = items.filter((i) => {
      const v = i[campo];
      return (esObj(v) ? texto(v['slug']) : String(v ?? '')) === valor;
    });
  items = ordenar(items, opciones.ordenarPor, def?.sortBy);
  const porPagina = Math.min(100, Math.max(1, opciones.porPagina ?? 20));
  const pagina = Math.max(1, opciones.pagina ?? 1);
  return {
    coleccion: clave,
    paginaActual: pagina,
    porPagina,
    totalElementos: items.length,
    totalPaginas: Math.max(1, Math.ceil(items.length / porPagina)),
    elementos: items.slice((pagina - 1) * porPagina, pagina * porPagina),
  };
}) as unknown as Cliente['coleccion'];

const elemento = (async (clave: string, slug: string) => {
  const def = definicion(clave);
  if (!def?.slugField) return null;
  return elementos(clave).find((e) => e['slug'] === slug) ?? null;
}) as unknown as Cliente['elemento'];

// ---------------------------------------------------------------------------
// Tienda: plataforma/tienda/catalogo.json (formato de la importación de la tienda)
// ---------------------------------------------------------------------------

interface Catalogo {
  categorias: CategoriaTienda[];
  productos: ProductoTienda[];
}

let catalogo: Catalogo | undefined;

function leerCatalogo(): Catalogo {
  if (catalogo) return catalogo;
  const archivo = leer('tienda/catalogo.json');
  if (!esObj(archivo)) throw noExiste('La tienda (tienda/catalogo.json)');
  const cats = lista(archivo['categorias']).map((c) => ({
    slug: texto(c['slug']),
    nombre: texto(c['nombre']),
    padre: texto(c['padre']) || null,
  }));
  const productos: ProductoTienda[] = lista(archivo['productos'])
    .filter((p) => p['estado'] === 'Publicado')
    .map((p) => {
      const slug = texto(p['slug']);
      const nombre = texto(p['nombre']);
      const cat = cats.find((c) => c.slug === texto(p['categoria']));
      const variantes: VarianteTienda[] = lista(p['variantes']).map((v) => {
        const opciones = Array.isArray(v['opciones']) ? v['opciones'].map(String) : [];
        const precio = centavos(v['precio']);
        const anterior = centavos(v['precioAnterior']);
        const agotado = numero(v['stock']) <= 0;
        return {
          id: texto(v['sku']),
          opciones,
          etiqueta: opciones.join(' · '),
          sku: texto(v['sku']) || null,
          precio,
          precioAnterior: anterior > precio ? anterior : null,
          precioConDescuento: precio,
          descuento: null,
          // Nunca el stock real: en la vista previa, «disponible» o «agotado».
          disponible: agotado ? 0 : 99,
          agotado,
        };
      });
      const fotos = [
        ...new Set(
          lista(p['variantes']).flatMap((v) => (Array.isArray(v['fotos']) ? v['fotos'].map(String) : [])),
        ),
      ]
        .slice(0, 10)
        .map((f) => fotoTienda(f, nombre));
      const precios = variantes.map((v) => v.precio);
      const rango = { desde: precios.length ? Math.min(...precios) : 0, hasta: Math.max(...precios, 0) };
      const anteriores = variantes.map((v) => v.precioAnterior ?? 0);
      return {
        id: slug,
        slug,
        nombre,
        descripcionCorta: texto(p['descripcionCorta']) || null,
        descripcion: texto(p['descripcion']) || null,
        categoria: cat ? { slug: cat.slug, nombre: cat.nombre } : null,
        destacado: p['destacado'] === true,
        foto: fotos[0] ?? null,
        fotos,
        precio: rango,
        precioConDescuento: rango,
        precioAnterior: Math.max(...anteriores, 0) || null,
        descuento: null,
        opciones: lista(p['opciones']).map((o) => ({
          nombre: texto(o['nombre']),
          valores: Array.isArray(o['valores']) ? o['valores'].map(String) : [],
        })),
        variantes,
        agotado: variantes.every((v) => v.agotado),
        necesitaEnvio: true,
      };
    });
  const categorias = cats.map((c) => ({
    id: c.slug,
    ...c,
    productos: productos.filter(
      (p) =>
        p.categoria?.slug === c.slug || cats.some((h) => h.padre === c.slug && h.slug === p.categoria?.slug),
    ).length,
  }));
  catalogo = { categorias, productos };
  return catalogo;
}

const resumen = (p: ProductoTienda): ProductoResumen => ({
  ...p,
  variantes: p.variantes.length,
});

function productos(opciones: OpcionesProductos = {}) {
  const { categorias, productos: todos } = leerCatalogo();
  const hijas = new Set(categorias.filter((c) => c.padre === opciones.categoria).map((c) => c.slug));
  const q = (opciones.buscar ?? '').toLowerCase();
  const items = todos.filter(
    (p) =>
      (!opciones.categoria ||
        p.categoria?.slug === opciones.categoria ||
        hijas.has(p.categoria?.slug ?? '')) &&
      (!q || `${p.nombre} ${p.descripcionCorta ?? ''}`.toLowerCase().includes(q)),
  );
  const porPagina = Math.min(100, Math.max(1, opciones.porPagina ?? 24));
  const pagina = Math.max(1, opciones.pagina ?? 1);
  const salida: PaginaDeProductos = {
    productos: items.slice((pagina - 1) * porPagina, pagina * porPagina).map(resumen),
    total: items.length,
    pagina,
    porPagina,
  };
  return salida;
}

// ---------------------------------------------------------------------------
// Eventos: plataforma/vista-previa/eventos.json
// ---------------------------------------------------------------------------

const ZONA = 'America/Guayaquil';

/** Las fechas de ejemplo se escriben relativas a hoy («dentroDeDias») para que la vista previa nunca envejezca. */
function fechaDeEjemplo(dias: number, hora: string): Date {
  const hoy = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const base = new Date(`${hoy}T${/^\d{2}:\d{2}$/.test(hora) ? hora : '20:00'}:00-05:00`);
  return new Date(base.getTime() + dias * 86_400_000);
}

const fechaTexto = (d: Date) => {
  const dia = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('es-EC', { timeZone: ZONA, ...o }).format(d);
  const hora = dia({ hour: '2-digit', minute: '2-digit', hour12: false });
  return {
    larga: `${dia({ weekday: 'long', day: 'numeric', month: 'long' })} · ${hora}`,
    corta: `${dia({ day: 'numeric', month: 'short' }).replace('.', '')} · ${hora}`,
  };
};

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function leerEventos(): Evento[] {
  const archivo = leer('vista-previa/eventos.json');
  if (!Array.isArray(archivo)) throw noExiste('Los eventos (vista-previa/eventos.json)');
  const organizador = texto(bloques(['global'])['global.marca.nombre']?.valor) || 'Organizador';
  return lista(archivo).map((e, i) => {
    const fecha = fechaDeEjemplo(numero(e['dentroDeDias'], 7), texto(e['hora']));
    const pasado = fecha.getTime() < Date.now();
    const localidades = lista(e['localidades']).map((l, j) => ({
      id: uuid(i * 100 + j + 1),
      nombre: texto(l['nombre']),
      precio: centavos(l['precio']),
      color: texto(l['color']) || '#1c1c1a',
      estado: 'disponible' as const,
      left: pasado ? 0 : 10,
    }));
    const flyer = foto(e['flyer']);
    const direccion = texto(e['direccion']) || null;
    return {
      slug: texto(e['slug']),
      nombre: texto(e['nombre']),
      fecha: fecha.toISOString(),
      fechaTexto: fechaTexto(fecha),
      lugar: texto(e['lugar']),
      flyer: flyer && { src: flyer.src, width: flyer.width || null, height: flyer.height || null },
      estado: pasado ? 'pasado' : 'a-la-venta',
      desde: pasado || !localidades.length ? null : Math.min(...localidades.map((l) => l.precio)),
      url: `/entradas/${texto(e['slug'])}`,
      zonaHoraria: ZONA,
      direccion,
      mapa: direccion
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccion)}`
        : null,
      descripcion: texto(e['descripcion']) || null,
      artistas: lista(e['artistas']).map((a) => ({ nombre: texto(a['nombre']), foto: null, enlace: null })),
      preguntas: lista(e['preguntas']).map((p) => ({
        pregunta: texto(p['pregunta']),
        respuesta: texto(p['respuesta']),
      })),
      imagenCompartir: null,
      imagenLugar: null,
      reprogramado: null,
      aviso: null,
      maximoPorPedido: 10,
      organizador: { nombre: organizador },
      localidades,
    };
  });
}

function cartelera(): Cartelera {
  const todos = leerEventos();
  const sinDetalle = ({
    slug,
    nombre,
    fecha,
    fechaTexto: ft,
    lugar,
    flyer,
    estado,
    desde,
    url,
  }: Evento): EventoResumen => ({ slug, nombre, fecha, fechaTexto: ft, lugar, flyer, estado, desde, url });
  return {
    proximos: todos
      .filter((e) => e.estado !== 'pasado')
      .sort((a, b) => a.fecha.localeCompare(b.fecha))
      .map(sinDetalle),
    pasados: todos
      .filter((e) => e.estado === 'pasado')
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .map(sinDetalle),
    cartelera: '/entradas',
  };
}

// ---------------------------------------------------------------------------
// Carta: plataforma/vista-previa/carta.json
// ---------------------------------------------------------------------------

function leerCarta(): { menu: MenuRestaurante; platos: Plato[] } {
  const archivo = leer('vista-previa/carta.json');
  if (!esObj(archivo)) throw noExiste('La carta (vista-previa/carta.json)');
  const platos: Plato[] = [];
  const categorias = lista(archivo['categorias']).map((c) => {
    const delGrupo: PlatoResumen[] = lista(c['platos']).map((p) => {
      const id = texto(p['id']);
      const grupos: GrupoDeOpciones[] = lista(p['grupos']).map((g, i) => ({
        id: `${id}-g${i + 1}`,
        nombre: texto(g['nombre']),
        minimo: numero(g['minimo']),
        maximo: numero(g['maximo'], 1),
        opciones: lista(g['opciones']).map((o, j) => ({
          id: `${id}-g${i + 1}-o${j + 1}`,
          nombre: texto(o['nombre']),
          precioExtra: centavos(o['precioExtra']),
          disponible: true,
        })),
      }));
      const plato: Plato = {
        id,
        nombre: texto(p['nombre']),
        descripcion: texto(p['descripcion']) || null,
        foto: p['foto']
          ? fotoTienda(texto((p['foto'] as Obj)['src']).replace(/^\/fotos\//, ''), texto(p['nombre']))
          : null,
        precio: centavos(p['precio']),
        tarifaIva: 15,
        etiquetas: Array.isArray(p['etiquetas']) ? p['etiquetas'].map(String) : [],
        disponibilidad: p['agotado'] === true ? 'agotado' : 'disponible',
        tieneOpciones: grupos.length > 0,
        grupos,
      };
      platos.push(plato);
      const { grupos: _g, ...sinGrupos } = plato;
      return sinGrupos;
    });
    return { nombre: texto(c['nombre']), cerrada: false, platos: delGrupo };
  });
  const formas = Array.isArray(archivo['formas'])
    ? archivo['formas'].filter((f): f is MenuRestaurante['formas'][number] =>
        ['para_llevar', 'a_domicilio', 'mesa'].includes(String(f)),
      )
    : [];
  return {
    menu: {
      abierto: true,
      abre: null,
      formas,
      minutosPreparacion: numero(archivo['minutosPreparacion'], 30),
      programar: false,
      categorias,
    },
    platos,
  };
}

// ---------------------------------------------------------------------------
// Agenda: plataforma/vista-previa/agenda.json
// ---------------------------------------------------------------------------

interface AgendaLocal {
  tipos: TipoDeCita[];
  dias: number[];
  desde: string;
  hasta: string;
  /** X1: un horario distinto para algún día (`"6": { "desde": "09:00", "hasta": "13:00" }`, el sábado corto). */
  porDia: Record<string, { desde: string; hasta: string }>;
}

function leerAgenda(): AgendaLocal {
  const archivo = leer('vista-previa/agenda.json');
  if (!esObj(archivo)) throw noExiste('La agenda (vista-previa/agenda.json)');
  const horario = esObj(archivo['horario']) ? archivo['horario'] : {};
  const desde = texto(horario['desde']) || '09:00';
  const hasta = texto(horario['hasta']) || '17:00';
  const porDia: AgendaLocal['porDia'] = {};
  if (esObj(horario['porDia']))
    for (const [dia, h] of Object.entries(horario['porDia']))
      if (/^[0-6]$/.test(dia) && esObj(h))
        porDia[dia] = { desde: texto(h['desde']) || desde, hasta: texto(h['hasta']) || hasta };
  return {
    tipos: lista(archivo['tipos']).map((t, i) => {
      const lugar = esObj(t['lugar']) ? t['lugar'] : {};
      const tipo = ['in_person', 'phone', 'video', 'home'].includes(texto(lugar['tipo']))
        ? (texto(lugar['tipo']) as TipoDeCita['lugar']['tipo'])
        : 'in_person';
      // X1: «quien agenda elige con quién»: las personas de ejemplo (nombre y foto de `plataforma/fotos/`).
      const eligeConQuien = t['eligeConQuien'] === true;
      return {
        slug: texto(t['slug']),
        nombre: texto(t['nombre']),
        descripcion: texto(t['descripcion']) || null,
        duracionMin: numero(t['duracionMin'], 30),
        lugar: { tipo, detalle: tipo === 'in_person' ? texto(lugar['detalle']) || null : null },
        anticipacionMinHoras: numero(t['anticipacionMinHoras'], 2),
        ventanaDias: numero(t['ventanaDias'], 30),
        eligeConQuien,
        personas: eligeConQuien
          ? lista(t['personas']).map((p, j) => ({
              id: `p${i}${j}`,
              nombre: texto(p['nombre']),
              foto: archivoDeFoto(texto(p['foto']))?.url ?? null,
            }))
          : [],
        pideDireccion: tipo === 'home',
      };
    }),
    dias: Array.isArray(horario['dias']) ? horario['dias'].map(Number) : [1, 2, 3, 4, 5],
    desde,
    hasta,
    porDia,
  };
}

/**
 * Horarios de ejemplo: los días y horas de `horario`, cada `duracionMin`, en la hora de Ecuador, respetando la
 * anticipación mínima (`anticipacionMinHoras`) y hasta `ventanaDias` días hacia adelante, como la agenda de verdad.
 */
function horariosLibres(
  slug: string,
  opciones: { desde?: string; hasta?: string; persona?: string } = {},
): HorariosLibres {
  const agenda = leerAgenda();
  const tipo = agenda.tipos.find((t) => t.slug === slug);
  if (!tipo) throw noExiste(`El tipo de cita «${slug}»`);
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const ahora = Date.now();
  const primero = ahora + tipo.anticipacionMinHoras * 3_600_000;
  const ultimo = ahora + tipo.ventanaDias * 86_400_000;
  const hoy = fmt.format(new Date(primero));
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(opciones.desde ?? '') ? (opciones.desde as string) : hoy;
  const inicio = new Date(`${desde < hoy ? hoy : desde}T12:00:00-05:00`);
  const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  const dias: HorariosLibres['dias'] = [];
  for (let i = 0; i < 14 && dias.length < 7; i++) {
    const dia = new Date(inicio.getTime() + i * 86_400_000);
    const fecha = fmt.format(dia);
    const semana = new Date(`${fecha}T12:00:00Z`).getUTCDay();
    if (!agenda.dias.includes(semana)) continue;
    const horario = agenda.porDia[String(semana)] ?? { desde: agenda.desde, hasta: agenda.hasta };
    const horarios = [];
    for (
      let m = minutos(horario.desde);
      m + tipo.duracionMin <= minutos(horario.hasta);
      m += tipo.duracionMin
    ) {
      const hora = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      const ini = new Date(`${fecha}T${hora}:00-05:00`);
      if (ini.getTime() < primero || ini.getTime() > ultimo) continue;
      horarios.push({
        inicio: ini.toISOString(),
        fin: new Date(ini.getTime() + tipo.duracionMin * 60_000).toISOString(),
        hora,
      });
    }
    dias.push({ fecha, horarios });
  }
  return {
    zona: ZONA,
    etiquetaZona: 'Hora de Ecuador (GMT-5)',
    tipo,
    persona: tipo.personas.some((p) => p.id === opciones.persona) ? (opciones.persona ?? null) : null,
    desde: dias[0]?.fecha ?? desde,
    hasta: dias.at(-1)?.fecha ?? desde,
    dias,
  };
}

// ---------------------------------------------------------------------------
// El cliente local
// ---------------------------------------------------------------------------

const escribir = async (): Promise<never> => {
  throw new ErrorVistaPrevia();
};
const nada = async (): Promise<void> => undefined;

let cliente: Cliente | undefined;

export function clienteLocal(): Cliente {
  cliente ??= {
    version: async () => 0,
    bloques: async (paginas) => bloques(paginas),
    coleccion,
    elemento,
    enviarFormulario: escribir,
    // Las métricas siguen sin cookies; en la vista previa no se cuenta nada.
    registrarVisita: nada,
    tiposDeCita: async () => ({ zona: ZONA, tipos: leerAgenda().tipos }),
    horariosLibres: async (tipo, opciones) => horariosLibres(tipo, opciones),
    reservarCita: escribir,
    verCita: async () => null,
    cancelarCita: escribir,
    reprogramarCita: escribir,
    categorias: async () => leerCatalogo().categorias,
    productos: async (opciones) => productos(opciones),
    producto: async (slug) => leerCatalogo().productos.find((p) => p.slug === slug) ?? null,
    crearCarrito: escribir,
    ponerPromotor: escribir,
    contarVisitaPromotor: nada,
    verCarrito: async () => null,
    agregarAlCarrito: escribir,
    cambiarCantidad: escribir,
    quitarDelCarrito: escribir,
    aplicarCodigo: escribir,
    quitarCodigo: escribir,
    menuRestaurante: async () => leerCarta().menu,
    plato: async (id) => leerCarta().platos.find((p) => p.id === id) ?? null,
    crearCarritoRestaurante: escribir,
    carritoRestaurante: async () => null,
    agregarPlato: escribir,
    cambiarCantidadPlato: escribir,
    quitarPlato: escribir,
    eventos: async () => cartelera(),
    evento: async (slug) => leerEventos().find((e) => e.slug === slug) ?? null,
    crearCarritoEvento: escribir,
    ponerPromotorEvento: escribir,
    contarVisitaPromotorEvento: nada,
  };
  return cliente;
}
