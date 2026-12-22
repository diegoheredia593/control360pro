# @plataforma/sdk (copia del sitio)

No se edita a mano. La trae la plataforma con

    npm run plataforma:sdk

(`bin/plataforma-sdk.mjs`), que reemplaza esta carpeta entera por la versión vigente. `npm run plataforma:sincronizar`
avisa cuando está atrasada. La versión es la de `VERSION`.

En el `package.json` del sitio:

    "dependencies": { "@plataforma/sdk": "file:vendor/plataforma-sdk" },
    "scripts": {
      "plataforma:sdk": "node vendor/plataforma-sdk/bin/plataforma-sdk.mjs",
      "plataforma:sincronizar": "node vendor/plataforma-sdk/bin/plataforma-sincronizar.mjs"
    }

`npm run plataforma:sdk` copia también `PLATAFORMA.md` (el contrato del sitio con la plataforma) a la raíz del sitio.

Guía: docs/tienda-en-sitios.md, docs/sincronizar-sitios.md y docs/entregar-sitio.md (repo de la plataforma).
