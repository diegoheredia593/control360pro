# CLAUDE.md · sitio de un cliente de la plataforma

Lee primero **`PLATAFORMA.md`** (el contrato con la plataforma; no se edita) y después `README.md` (las secciones y
cada archivo). Responde y escribe en español; el código, en inglés o en español como ya está.

## Las tres reglas

1. **Los datos pasan solo por `src/lib/datos.ts`** (`api()`, `store()`): nunca un `fetch` a la plataforma, nunca la
   llave en el navegador, nunca una página que pregunte en qué modo está.
2. **La forma vive en `plataforma/`, los datos en el portal.** Una colección, un bloque o un formulario nuevo se define
   en `plataforma/` y se sincroniza; lo que el cliente escribió en su portal manda.
3. **El pago, el pedido y la cita los hace la plataforma.** El sitio manda variantes y cantidades, nunca montos.

## Nunca

- Llaves (`pk_…`, `sk_…`) en el repo, en un commit, en un log o en el navegador.
- Iframes de la plataforma ni HTML de otro origen.
- Borrar datos del cliente (ni desde el sitio ni con la sincronización).
- Mostrar el cupo, el stock o datos de compradores.
- Publicar (`npm run deploy`) o sincronizar sin que Diego diga «sí» (después de ver el `--revisar`).

## Después de un cambio, qué entrego

- Cambié `src/`: `npm run check` y el commit. Para publicar, `npm run vista:publicar` (para mostrarlo) o
  `npm run deploy` (con Diego).
- Cambié `plataforma/`: `npm run plataforma:validar` y `npm run plataforma:sincronizar -- --revisar`; muestra el
  resumen y espera el «sí».
- Encendí o apagué una sección: `src/lib/secciones.ts` (y borra sus archivos, README «Apagar una sección»).
- Al terminar: qué cambió, qué comando falta correr y quién tiene que aprobarlo.
