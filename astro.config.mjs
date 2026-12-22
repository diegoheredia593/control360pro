// @ts-check
// Plantilla de tienda (sprint 17a-1): Astro con salida de servidor en Cloudflare Workers, como los sitios de clientes.
import cloudflare from '@astrojs/cloudflare';
import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'server',
  // Sin KV ni sesiones de Astro: el carrito vive en la plataforma y el sitio solo guarda su token en una cookie propia.
  session: false,
  adapter: cloudflare({ imageService: 'passthrough' }),
  // Un formulario solo se acepta desde el mismo sitio (también los del pago, que llegan reenviados).
  security: { checkOrigin: true },
  devToolbar: { enabled: false },
});
