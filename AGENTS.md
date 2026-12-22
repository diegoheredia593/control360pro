# AGENTS.md

Las instrucciones para asistentes de este sitio están en **`CLAUDE.md`** (las mismas para cualquier asistente) y el
contrato con la plataforma en **`PLATAFORMA.md`**. Léelos antes de cambiar algo.

En corto: los datos solo por `src/lib/datos.ts`; la forma en `plataforma/`, los datos en el portal del cliente; el pago
lo hace la plataforma. Nunca llaves en el repo, iframes, HTML de otro origen, borrar datos del cliente ni mostrar cupo,
stock o datos de compradores. `npm run check` antes de cada commit; publicar y sincronizar, solo con el «sí» de Diego.
