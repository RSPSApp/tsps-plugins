# Monster Examine

By ♱ Ghost ♱

Right-click a monster and choose **Examine** to see its combat stats, your estimated hit chance and searchable drop tables.

Install the release ZIP in the server Plugins panel and restart the server. The source entry ends in `.entry.js` so it is not auto-loaded alongside this package.

Use a TSPS build with [native interface controls](https://github.com/RSPSApp/tsps/pull/6742) and [Monster Examine support](https://github.com/RSPSApp/tsps/pull/6743). Enable Monster Examine in the client plugin list to open the window when examining an attackable NPC. If the optional Bestiary server plugin is enabled, the window also shows **Back to Bestiary**, **Find**, and **Clear pins**.

From the matching TSPS checkout root, with the client dependencies installed, build the bundled entry and package it:

The rebuild script requires [Hub #6](https://github.com/RSPSApp/tsps-plugins/pull/6).

```sh
tsps=/path/to/tsps
hub=/path/to/tsps-plugins
cd "$hub"
npm ci
node scripts/bundle-plugin.mjs "$tsps" monster-examine server/plugins/interface/MonsterExamine.entry.js
python3 scripts/package-plugin.py monster-examine
```

The bundle includes the local helpers and the TSPS license notice. The Hub ZIP contains the bundled entry and manifest. Remove or disable the installed package through the normal Plugins workflow.

## Screenshots

![Vorkath stats and drop tables](vorkath-examine.webp)
