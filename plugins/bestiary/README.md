# Bestiary

By ♱ Ghost ♱

Type `::bestiary` in game chat to browse monsters in 3D, search by name or NPC ID, and find known spawn locations on the world map. To open directly to a search, type `::bestiary goblin`.

Install the release ZIP in the server Plugins panel and restart the server. Use a server and client build with the support from [TSPS #6742](https://github.com/RSPSApp/tsps/pull/6742) and [TSPS #6743](https://github.com/RSPSApp/tsps/pull/6743). The source entry ends in `.entry.js` so it is not auto-loaded alongside this package.

You can also open Bestiary from the client Commands list. **Find** places temporary pins for known public spawn locations. Enable Monster Examine in the client plugins to see pins, and install the separate Monster Examine server package to open detailed monster pages.

The source is in `server/`. It is a copy from TSPS commit [`7d59c745e4`](https://github.com/RSPSApp/tsps/commit/7d59c745e4) and keeps the same paths. To rebuild the bundled entry and package it, run these commands from the Hub repository root.

```sh
npm ci
node scripts/check-bundles.mjs --write bestiary
python3 scripts/package-plugin.py bestiary
```

The bundled entry includes its local helpers because Hub ZIPs contain one JavaScript entry and a manifest. Remove or disable the installed package through the normal Plugins workflow.

## Screenshots

![Searchable dragon catalogue](bestiary-window.webp)
