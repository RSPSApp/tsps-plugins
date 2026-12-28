# Monster Examine

By ♱ Ghost ♱

Right-click a monster and choose **Examine** to see its combat stats, your estimated hit chance and searchable drop tables.

Install the release ZIP in the server Plugins panel and restart the server. The source entry ends in `.entry.js` so it is not auto-loaded alongside this package.

Use a TSPS build with [native interface controls](https://github.com/RSPSApp/tsps/pull/6742) and [Monster Examine support](https://github.com/RSPSApp/tsps/pull/6743). Enable Monster Examine in the client plugin list to open the window when examining an attackable NPC. If the optional Bestiary server plugin is enabled, the window also shows **Back to Bestiary**, **Find**, and **Clear pins**.

The source is in `server/`. It is a copy from TSPS commit [`7d59c745e4`](https://github.com/RSPSApp/tsps/commit/7d59c745e4) and keeps the same paths. To rebuild the bundled entry and package it, run these commands from the Hub repository root.

```sh
npm ci
node scripts/check-bundles.mjs --write monster-examine
python3 scripts/package-plugin.py monster-examine
```

The bundle includes the local helpers and the TSPS license notice. The Hub ZIP contains the bundled entry and manifest. Remove or disable the installed package through the normal Plugins workflow.

## Screenshots

![Vorkath stats and drop tables](vorkath-examine.webp)
