/**
 * Los tipos del texto enriquecido SIN zod, para la copia del SDK que va a los sitios (sprint 17a-1,
 * `packages/sdk/paquete.mjs`). En la plataforma salen de `packages/core/src/content/schema.ts` (`z.infer`); en el sitio,
 * `nucleo/richText.ts` los importa de aquí. `packages/sdk/test/schema.tipos.ts` falla si dejan de ser los mismos.
 */
export interface Inline {
  text: string;
  bold?: boolean | undefined;
  italic?: boolean | undefined;
  link?: string | undefined;
}

export type RichTextNode =
  { type: 'paragraph'; content: Inline[] } | { type: 'list'; ordered: boolean; items: Inline[][] };

export type RichText = RichTextNode[];
