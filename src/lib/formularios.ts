/**
 * Los formularios del sitio, dibujados desde su definición: `plataforma/formularios/<clave>.json` (la misma que se
 * sincroniza y que el portal muestra en Mensajes). Cambiar un campo es cambiar ese archivo: la página lo sigue sola.
 *
 * Se envían desde el SERVIDOR del sitio (la llave nunca va al navegador), con la IP del visitante para el límite de
 * envíos. Sin JavaScript. En vista previa no se manda nada: se revisan los campos y se muestra el aviso.
 */
import type { AstroGlobal } from 'astro';
import { ErrorApiPlataforma } from '@plataforma/sdk';
import { api, esVistaPrevia } from './datos';

export type TipoCampo = 'text' | 'email' | 'phone' | 'textLong' | 'option' | 'file';

export interface CampoFormulario {
  name: string;
  label: string;
  type: TipoCampo;
  required: boolean;
  max?: number;
  options?: { value: string; label: string }[];
  /** Solo «file»: hasta cuántos archivos (1 por defecto) y de cuántos MB cada uno (5 por defecto). */
  maxFiles?: number;
  maxMb?: number;
}

export interface DefinicionFormulario {
  key: string;
  label: string;
  fields: CampoFormulario[];
}

const DEFINICIONES = import.meta.glob<DefinicionFormulario>('/plataforma/formularios/*.json', {
  eager: true,
  import: 'default',
});

/** Lo mismo que la plataforma cuando la definición no fija un máximo. */
const MAXIMO: Record<TipoCampo, number> = {
  text: 200,
  email: 160,
  phone: 30,
  textLong: 2000,
  option: 80,
  file: 500,
};
/** Sprint X1: lo que acepta un campo «Archivo». La plataforma mira el CONTENIDO; aquí solo se ayuda al navegador. */
export const ACEPTA_ARCHIVOS = '.jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf';
export const archivosMax = (c: CampoFormulario) => Math.min(c.maxFiles ?? 1, 5);
export const megasMax = (c: CampoFormulario) => Math.min(c.maxMb ?? 5, 10);
const EXTENSION = /\.(jpe?g|png|webp|pdf)$/i;
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function definicionFormulario(clave: string): DefinicionFormulario {
  const def = DEFINICIONES[`/plataforma/formularios/${clave}.json`];
  if (!def) throw new Error(`Falta plataforma/formularios/${clave}.json`);
  return def;
}

export const maximo = (c: CampoFormulario) => c.max ?? MAXIMO[c.type];

export interface EstadoFormulario {
  clave: string;
  valores: Record<string, string>;
  /** Por campo; '' = error general. */
  errores: Record<string, string>;
  enviado: boolean;
  /** Vista previa: se revisó, pero no se mandó nada. */
  vistaPrevia: boolean;
}

/**
 * Atiende el formulario `clave` en la página: en un POST revisa los campos y lo envía a la plataforma; en un GET
 * devuelve los valores iniciales (`inicial`, p. ej. el producto elegido en «Pedir cotización»).
 */
export async function procesarFormulario(
  Astro: AstroGlobal,
  clave: string,
  inicial: Record<string, string> = {},
): Promise<EstadoFormulario> {
  const def = definicionFormulario(clave);
  const estado: EstadoFormulario = { clave, valores: {}, errores: {}, enviado: false, vistaPrevia: false };
  for (const c of def.fields) estado.valores[c.name] = (inicial[c.name] ?? '').slice(0, maximo(c));
  if (Astro.request.method !== 'POST') return estado;

  const form = await Astro.request.formData();
  // Sprint X1: los archivos de los campos «Archivo» (un input vacío llega como un File sin nombre ni bytes).
  const archivos: Record<string, File[]> = {};
  for (const c of def.fields)
    if (c.type === 'file')
      archivos[c.name] = form.getAll(c.name).filter((v): v is File => v instanceof File && v.size > 0);
  for (const c of def.fields)
    if (c.type !== 'file')
      estado.valores[c.name] = String(form.get(c.name) ?? '')
        .trim()
        .slice(0, maximo(c));
  // Una trampa para robots: un campo oculto que una persona nunca llena. Se finge éxito.
  if (String(form.get('sitio_web') ?? '')) {
    estado.enviado = true;
    return estado;
  }
  for (const c of def.fields) {
    if (c.type === 'file') {
      const lista = archivos[c.name] ?? [];
      if (c.required && !lista.length) estado.errores[c.name] = 'Adjunta un archivo.';
      else if (lista.length > archivosMax(c)) estado.errores[c.name] = `Máximo ${archivosMax(c)} archivo(s).`;
      else if (lista.some((a) => a.size > megasMax(c) * 1024 * 1024))
        estado.errores[c.name] = `Cada archivo puede pesar hasta ${megasMax(c)} MB.`;
      else if (lista.some((a) => !EXTENSION.test(a.name)))
        estado.errores[c.name] = 'Solo JPG, PNG, WebP o PDF.';
      continue;
    }
    const v = estado.valores[c.name] ?? '';
    if (c.required && !v) estado.errores[c.name] = 'Completa este campo.';
    else if (v && c.type === 'email' && !CORREO.test(v)) estado.errores[c.name] = 'Revisa el correo.';
    else if (v && c.type === 'option' && !c.options?.some((o) => o.value === v))
      estado.errores[c.name] = 'Elige una de las opciones.';
  }
  if (Object.keys(estado.errores).length) {
    Astro.response.status = 422;
    return estado;
  }
  // Los campos de archivo no viajan en los datos: van como archivos. En vista previa, `api()` es la carpeta local:
  // no sube nada y responde con el aviso de siempre.
  const datos = Object.fromEntries(
    Object.entries(estado.valores).filter(([k]) => def.fields.find((c) => c.name === k)?.type !== 'file'),
  );
  const conArchivos = Object.fromEntries(Object.entries(archivos).filter(([, lista]) => lista.length));
  try {
    await api().enviarFormulario(clave, datos, {
      ...(Object.keys(conArchivos).length ? { archivos: conArchivos } : {}),
      ip: Astro.request.headers.get('cf-connecting-ip') ?? undefined,
      pagina: Astro.url.pathname,
    });
    estado.enviado = true;
  } catch (error) {
    if (esVistaPrevia(error)) {
      estado.vistaPrevia = true;
      return estado;
    }
    if (!(error instanceof ErrorApiPlataforma)) throw error;
    Astro.response.status = error.status === 429 ? 429 : 422;
    if (error.status === 429)
      estado.errores[''] = 'Enviaste varios mensajes seguidos. Espera unos minutos y vuelve a intentarlo.';
    else if (error.status === 422)
      for (const e of error.errores) estado.errores[e.campo in estado.valores ? e.campo : ''] = e.mensaje;
    else estado.errores[''] = 'No pudimos enviar tu mensaje. Inténtalo de nuevo en un momento.';
  }
  return estado;
}
