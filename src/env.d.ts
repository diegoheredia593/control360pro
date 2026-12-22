/// <reference types="astro/client" />
// Los secretos y variables del Worker que `wrangler types` no ve (no están en wrangler.jsonc: van con
// `wrangler secret put` o en .dev.vars).
declare namespace Cloudflare {
  interface Env {
    /** La llave del sitio (pk_…). Solo en el servidor. Sin ella, el sitio está en vista previa (src/lib/datos.ts). */
    PLATAFORMA_LLAVE?: string;
    /** Solo en `astro dev`: la dirección pública de la plataforma (en producción va por el service binding). */
    PLATAFORMA_URL?: string;
    /** «si» en el Worker de vista previa publicado (`npm run vista:publicar`): siempre datos de ejemplo y con clave. */
    VISTA_PREVIA?: string;
    /** Las huellas de las claves que abren la vista previa publicada (las pone `npm run vista:publicar`). */
    VISTA_CLAVES?: string;
  }
}
