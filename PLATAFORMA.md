# PLATAFORMA.md · el contrato de este sitio con la plataforma

Este archivo llega con el SDK (`npm run plataforma:sdk`) y **no se edita a mano**: si lo cambias, la próxima vez vuelve
como estaba y `npm run plataforma:sincronizar` avisa que está atrasado. Lo que es propio de este sitio va en el
README.md, en CLAUDE.md o en AGENTS.md del sitio.

## Qué es este sitio

Un sitio en Astro (servidor en Cloudflare Workers) que muestra los datos de **un** cliente de la plataforma: sus textos,
sus colecciones, su tienda, sus eventos, su carta y su agenda. El cliente los edita en su portal; el sitio los lee con el
SDK (`@plataforma/sdk`, en `vendor/plataforma-sdk/`). El diseño es del sitio; los datos son de la plataforma.

## Las tres reglas que no se rompen

1. **El sitio lee y escribe solo por el SDK, desde el servidor.** Nunca un `fetch` del navegador a la plataforma, nunca
   la llave en el navegador.
2. **Los datos del cliente viven en la plataforma, no en el repo.** En el repo solo va lo que define la forma
   (`plataforma/`: páginas, bloques, colecciones, formularios) y la semilla de ejemplo. Lo que el cliente escribió en su
   portal manda: sincronizar nunca pisa ni borra lo que el cliente cambió.
3. **El pago, el pedido y la cita los hace la plataforma.** El sitio arma el carrito y lleva al pago de la plataforma
   (`/pagar`, dentro del mismo dominio). Nunca cobra por su cuenta ni guarda datos de tarjetas.

## Nunca

- Una llave (`sk_…`, `pk_…`) en el repo, en un commit, en un log o en el navegador. Las llaves son secretos del Worker
  (`npx wrangler secret put PLATAFORMA_LLAVE`) o van en `.dev.vars` (que no se sube).
- Iframes de la plataforma ni HTML de otro origen dentro del sitio.
- Borrar datos del cliente: ni desde el sitio ni con la sincronización (quitar algo de `plataforma/` no lo borra del
  portal; se borra en el portal, a mano, si el cliente quiere).
- Mostrar el cupo de un evento, el stock de un producto ni datos de compradores. El sitio dice «Agotado» o «Pocas
  unidades», nunca un número.

## Cómo se conecta

| Variable del Worker | Qué es                                                                      |
| ------------------- | --------------------------------------------------------------------------- |
| `PLATAFORMA_LLAVE`  | La llave del sitio (secreto). Sin ella el sitio está en **vista previa**.   |
| `PLATAFORMA_URL`    | Opcional: la dirección de la API (por defecto, la de producción).           |
| `VISTA_PREVIA`      | `si` = siempre vista previa, aunque haya llave (la vista previa publicada). |
| `PLATAFORMA`        | Binding al servicio de la plataforma (si no hay, va por `PLATAFORMA_URL`).  |

**Vista previa** (sin llave o con `VISTA_PREVIA=si`): el sitio lee `plataforma/` del repo y nunca le pide nada a la
plataforma. Los formularios, el carrito, los pedidos y las citas muestran «Vista previa: esto se activa al conectar el
sitio» y no mandan nada. Nunca simula una compra.

**Conectado** (con llave): lee del portal del cliente. Una sola capa decide de dónde vienen los datos:
`src/lib/datos.ts`. Las páginas nunca preguntan en qué modo están.

### Alcances de la llave del sitio

| Alcance              | Para qué                                               | Cuándo                         |
| -------------------- | ------------------------------------------------------ | ------------------------------ |
| `contenido:leer`     | Bloques, páginas y colecciones                         | Siempre                        |
| `formularios:enviar` | Contacto, cotización, inscripción…                     | Si hay formularios             |
| `visitas:registrar`  | Métricas sin cookies                                   | Siempre                        |
| `tienda:leer`        | Productos, categorías y la carta del restaurante       | Tienda, catálogo o restaurante |
| `tienda:carrito`     | Carrito y pago (tienda, entradas, pedidos de la carta) | Si se vende algo               |
| `eventos:leer`       | Cartelera y página de cada evento                      | Eventos                        |
| `agenda:reservar`    | Tipos de cita, horarios y reservar                     | Agenda propia                  |

La llave de **sincronizar** (`sitio:sincronizar`) es otra: va en `.dev.vars` o en la variable de entorno
`PLATAFORMA_LLAVE_SINCRONIZAR` (nunca en el repo) y solo la usan `plataforma:sincronizar` y `plataforma:sdk`.

## La carpeta `plataforma/`

| Archivo                    | Qué define                                                                                                                                                 |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `paginas.json`             | Las páginas del sitio y en cuál se edita cada colección (menú del portal).                                                                                 |
| `bloques.json`             | Los textos y fotos sueltos que el cliente edita (clave `pagina.seccion.x`); cada bloque lleva todos sus campos, `maxLength` incluido (`null` en una foto). |
| `colecciones/<clave>.json` | Una colección personalizada: sus campos, su orden, su dirección (slug).                                                                                    |
| `semilla/<clave>.json`     | Los elementos de ejemplo de esa colección (solo se crean si no existen).                                                                                   |
| `formularios/<clave>.json` | Un formulario: sus campos (texto, correo, teléfono, texto largo, opción o archivo); lo que llega va a la bandeja del portal.                               |
| `fotos/`                   | Las fotos que citan los bloques y la semilla (`/fotos/…`).                                                                                                 |
| `tienda/catalogo.json`     | Productos de ejemplo, en el formato de la importación de la tienda.                                                                                        |
| `vista-previa/*.json`      | Eventos, carta y agenda de ejemplo: **solo** para la vista previa.                                                                                         |

`plataforma:sincronizar` no sube `tienda/` ni `vista-previa/`. El catálogo de `tienda/` se carga con
`npm run plataforma:catalogo` (primero con `-- --revisar`): agrega y actualiza los productos que cargó el sitio, nunca
borra, nunca toca uno que el cliente cambió en su portal y el stock solo se pone al crear. Los eventos, la carta y la
agenda de `vista-previa/` se cargan en el portal.

## Comandos

```bash
npm run plataforma:validar       # revisa plataforma/ contra el formato (archivo y línea), sin conectarse
npm run plataforma:sincronizar -- --revisar   # qué cambiaría en el portal, sin cambiar nada
npm run plataforma:sincronizar   # aplica lo que agrega; lo que borra o renombra espera en la consola
npm run plataforma:catalogo -- --revisar      # qué productos de tienda/catalogo.json se crearían o actualizarían
npm run plataforma:catalogo      # los carga en la tienda del cliente (nunca borra ni pisa lo que el cliente editó)
npm run plataforma:sdk           # trae el SDK vigente (y este archivo)
npm run check                    # astro check + plataforma:validar
```

## Después de un cambio, qué entrego

| Cambié…                               | Entrego                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------- |
| Diseño, estilos o una página (`src/`) | `npm run check`, commit, y `npm run deploy` (con la aprobación de Diego). |
| Algo de `plataforma/`                 | `plataforma:validar`, `--revisar` a Diego y, con su «sí», sincronizar.    |
| Una colección o un formulario nuevo   | Lo anterior, y después el deploy (la página que lo muestra es nueva).     |
| Una sección encendida o apagada       | `src/lib/secciones.ts`, `npm run check`, commit y deploy.                 |
| `tienda/catalogo.json`                | `plataforma:catalogo -- --revisar` a Diego y, con su «sí», cargarlo.      |
| Productos, eventos, carta o agenda    | Nada en el repo: se cargan en el portal del cliente.                      |

Si `--revisar` muestra algo que no esperabas (sobre todo «quitar»), para y pregunta: el portal del cliente es la
verdad.
