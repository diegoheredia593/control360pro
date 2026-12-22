# Plantilla de sitios

La base para empezar el sitio de un cliente de la plataforma, sea cual sea su negocio: una tienda, un catálogo con
cotización, servicios, citas, un restaurante, eventos, un blog, una ONG, un portafolio, una inmobiliaria o cursos. Astro
con salida de servidor en Cloudflare Workers, TypeScript estricto y la plataforma por service binding.

**Antes de tocar nada, lee `PLATAFORMA.md`**: el contrato del sitio con la plataforma (qué datos son de quién, las
llaves, lo que nunca se hace y qué se entrega después de cada cambio). Llega con el SDK y no se edita a mano.

El diseño es sobrio y neutro a propósito: es la base sobre la que se diseña, no un tema. Todo lo que define la marca
(colores, tipografías, espacios, radios) está en **`src/styles/marca.css`**, y el pago lo toma de ahí. Todo el contenido
de ejemplo dice «ejemplo» (textos y fotos): se nota a primera vista lo que falta cambiar.

## Empezar el sitio de un cliente

La guía completa, paso a paso, es **`docs/entregar-sitio.md`** del repo de la plataforma. En corto:

```bash
cd agencia-plataforma
npm run plantilla:sitio -- --tipos                                  # los tipos de sitio
npm run plantilla:sitio -- ../cliente-web --tipo servicios --cliente cliente
cd ../cliente-web && git init && npm install && npm run tipos
npm run dev                                                         # vista previa: sin llaves, datos de ejemplo
```

Sin llave el sitio está en **vista previa**: lee la carpeta `plataforma/` y no le pide nada a la plataforma (los
formularios, el carrito y las citas dicen «Vista previa: esto se activa al conectar el sitio»). Así se diseña y se
muestra al cliente (`npm run vista:publicar`, docs/vista-previa.md) antes de que exista en la plataforma.

## Las secciones

Se encienden y se apagan en **`src/lib/secciones.ts`**, y en ningún otro lado. Una sección apagada no sale en el menú
ni en la portada, sus direcciones dan 404 y nunca le pide nada a la plataforma.

| Sección       | Direcciones                                                        | Datos (`plataforma/`)                           | Módulo en la consola   |
| ------------- | ------------------------------------------------------------------ | ----------------------------------------------- | ---------------------- |
| `nosotros`    | `/nosotros`                                                        | bloques `nosotros.*`                            | contenido              |
| `servicios`   | `/servicios`, `/servicios/<slug>`                                  | colección `servicios`                           | contenido              |
| `blog`        | `/blog`, `/blog/<slug>`                                            | colección `blog`                                | contenido              |
| `equipo`      | `/equipo`                                                          | colección `equipo`                              | contenido              |
| `testimonios` | (en la portada)                                                    | colección `testimonios`                         | contenido              |
| `preguntas`   | (en la portada; preguntas frecuentes sin JavaScript)               | colección `preguntas`                           | contenido              |
| `galeria`     | `/galeria`                                                         | colección `galeria`                             | contenido              |
| `listados`    | `/listados`, `/listados/<slug>` (con filtros)                      | colección `listados`                            | contenido              |
| `tienda`      | `/tienda`, `/carrito` (con `'venta'`)                              | `tienda/catalogo.json` (formato de importación) | tienda                 |
| `entradas`    | `/entradas`, `/entradas/<evento>`                                  | `vista-previa/eventos.json`                     | eventos                |
| `carta`       | `/carta`, `/carta/<plato>`, `/pedido`                              | `vista-previa/carta.json`                       | restaurante (y tienda) |
| `agenda`      | `/agendar`, `/agendar/<tipo>` (con `'propia'`)                     | `vista-previa/agenda.json`                      | agenda                 |
| formularios   | `/contacto`, `/cotizar`, `/inscripcion`, `/suscribirse`, `/visita` | `formularios/<clave>.json`                      | formularios            |

`/pagar`, `/compra` y `/assets/tienda-app` son el pago y el pedido de la plataforma: los usan la tienda en venta, las
entradas y la carta. Los nombres del menú que cambian según el negocio («Propiedades» o «Cursos», «Portafolio»,
«Noticias») están en `NOMBRES`, en el mismo archivo.

### Apagar una sección (y sacarla del repo)

1. En `src/lib/secciones.ts`, ponla en `false`. Con eso ya no se ve ni se pide.
2. Para que no quede rastro, borra sus archivos. La lista exacta de cada sección está en
   `combinaciones/secciones.json` del repo de la plataforma (`plantillas/sitio/`); por ejemplo, `servicios`:
   - `src/pages/servicios/`;
   - `plataforma/colecciones/servicios.json`, `plataforma/semilla/servicios.json` y `plataforma/fotos/servicios/`;
   - en `plataforma/paginas.json`, la página `servicios` y su entrada en `collections`; en `plataforma/bloques.json`,
     los bloques `servicios.*`.
3. `npm run check` (compila y valida `plataforma/`).

`npm run plantilla:sitio -- <carpeta> --tipo <tipo>` hace todo esto solo: el sitio nace con las secciones de su tipo y
sin los archivos de las demás. Lo de `src/lib/` y `src/components/` lo comparten varias secciones y se queda.

Quitar algo de `plataforma/` **no lo borra del portal del cliente**: la sincronización nunca borra. Si el cliente ya lo
tenía, se borra en el portal, a mano.

## Qué hace cada parte

| Archivo                                | Qué hace                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------- |
| `src/lib/secciones.ts`                 | Qué secciones van, el menú y qué direcciones son de cada una                    |
| `src/lib/datos.ts`                     | La única capa que decide de dónde vienen los datos (vista previa o conectado)   |
| `src/lib/local.ts`                     | La vista previa: los datos de `plataforma/`, con la misma forma que el SDK      |
| `src/lib/conexion.ts`                  | La conexión con la plataforma (la llave nunca llega al navegador)               |
| `src/lib/vista.ts`, `src/pages/vista/` | La clave de la vista previa publicada                                           |
| `src/lib/formularios.ts`               | Los formularios desde su definición (`plataforma/formularios/`), sin JavaScript |
| `src/lib/storePage.ts`                 | El pago y el pedido de la plataforma dibujados dentro del sitio                 |
| `src/middleware.ts`                    | La puerta de la vista publicada, las secciones apagadas, el promotor, cabeceras |
| `src/layouts/Base.astro`               | Encabezado, menú (también en el celular, sin JavaScript), pie y franja de vista |
| `src/styles/marca.css`                 | La marca (colores, tipografías, radios); la composición propia, en otra hoja    |
| `scripts/vista-previa.mjs`             | `vista:publicar`, `vista:clave`, `vista:borrar`                                 |

- **El pago lo hace la plataforma**: validar, reservar el stock, códigos, el comprobante. El sitio solo lo dibuja.
  Funciona sin JavaScript. Guía: `docs/tienda-en-sitios.md` del repo de la plataforma.
- **Los precios los calcula la plataforma**: el sitio manda variantes (o localidades, o platos) y cantidades, nunca
  montos.
- **Nunca el cupo ni el stock**: el sitio dice «Agotado» o «Pocas unidades», nunca un número.
- **El promotor** (`?ref=CODIGO`): `src/middleware.ts` lo recuerda 7 días y el carrito nace con él
  (`docs/eventos-en-sitios.md`).
- El token de `/compra` no va a los registros: `wrangler.jsonc` apaga los de cada petición (`invocation_logs`).

## Comandos

```bash
npm run dev                      # el sitio en local (vista previa si no hay llave en .dev.vars)
npm run check                    # astro check + plataforma:validar
npm run plataforma:validar       # plataforma/ contra el formato, con archivo y línea, sin conectarse
npm run plataforma:sincronizar   # sube plataforma/ al portal del cliente (primero con -- --revisar)
npm run plataforma:catalogo      # carga tienda/catalogo.json en la tienda del cliente (primero con -- --revisar)
npm run plataforma:sdk           # trae el SDK vigente y PLATAFORMA.md
npm run vista:publicar           # la vista previa en <cliente>-vista.equatorial.dev, con clave
npm run vista:clave              # muestra las claves de la vista previa (necesita VISTA_SECRETO)
npm run vista:clave -- --solo-cliente   # solo la del cliente
npm run deploy                   # publica el sitio (con Diego aprobando)
```
