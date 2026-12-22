/**
 * Sprint X1: las preguntas frecuentes (colección `preguntas`). Se muestran con <details>/<summary>: abren y cierran sin
 * JavaScript, con el teclado y con lector de pantalla. Van también como datos estructurados (schema.org `FAQPage`).
 */
import { texto } from './contenido';

export interface Pregunta {
  pregunta: string;
  respuesta: string;
}

export function preguntasDe(elementos: Record<string, unknown>[]): Pregunta[] {
  return elementos
    .map((e) => ({ pregunta: texto(e['pregunta']).trim(), respuesta: texto(e['respuesta']).trim() }))
    .filter((p) => p.pregunta && p.respuesta);
}

/** `FAQPage` listo para meter en <script type="application/ld+json"> (escapado: nada cierra el script). */
export function datosPreguntas(preguntas: Pregunta[]): string | undefined {
  if (!preguntas.length) return undefined;
  const objeto = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: preguntas.map((p) => ({
      '@type': 'Question',
      name: p.pregunta,
      acceptedAnswer: { '@type': 'Answer', text: p.respuesta },
    })),
  };
  return JSON.stringify(objeto)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
