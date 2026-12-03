# HDPS browser plugin

HDPS ports HDOS graphics and animations to RSPS.app. Its renderer, native format
parsers, translation importer and tests live in this plugin repository. It requires a
compatible host with the browser-plugin SDK, renderer hooks and optional asset store.
HDPS has its own shaders and does not depend on 117 HD.

The six style settings are NPCs, Players, World, Appearance, Item visuals and
Login screen. Players includes equipped gear and chatheads. Item visuals controls
inventory and ground items. Appearance offers OSRS and 2010. The 2010 preset
uses period artwork for the gameframe, status orbs, tabs, and chat. It also
applies the High Detail menu, combat health bars, and click indicators on
both renderers. Build releases include the 2010 artwork for their target cache
revision, so the HUD art updates with the plugin. The 2010 welcome screen uses
staged cache art and model poses with the live world's account information and Play action.
Widget actions and layout follow the live cache. The Login
screen setting switches the
title independently to the scroll menu, native sign-in form, volume control,
and live camera scenes.
The title reads 13 tracks from the cache, or up to 34 desktop tracks from an
optional scene file. Smooth animations works with either model set.
World detail includes an optional render distance from 25 to 160 tiles.
Distant World supplies the distance in scenes where it is active.

## Distribution

The existing Hub format-1 ZIP installs server plugins and has a 1 MiB limit. HDPS
uses a separate `rsps-client-plugin` release manifest. The renderer module
and its geometry worker have separate entries. The cache is a separate,
optional download of about 333 MiB for this source installation and translation
set. Neither module includes native model or texture payloads.

A compatible app can register the HDPS release as a plugin entry. HDPS is
initially off. Its switch opens settings when the asset pack is missing. When the
release configures an external ZIP link, **Download cache** opens it. The user then chooses Import cache
in those settings to import the file. Import verifies the pinned manifest and every
4 MiB chunk before activating it, with progress and cancellation. It streams ZIP entries
into the same plugin storage. Successful import restores the HDPS defaults, enables
the plugin and refreshes its assets in place. These defaults include the 2010 appearance, live
login screen, model replacements, animation smoothing and a 64-tile render distance.
Settings stay locked with feature toggles shown off while the cache is absent.
Removing the cache disables HDPS and locks the settings again.
A failed import preserves the previous installation. Only the optional data uses the
plugin's `rsps-plugin-assets:hdps` browser storage.

To configure an external download for a cache pack you have permission to distribute,
pass its HTTPS URL with `--cache-zip-url`. The URL belongs to the cache manifest pinned
in the release. The ZIP must use standard DEFLATE or stored entries and contain
`manifest.json` at its root plus all files listed by that manifest. To create a ZIP,
run this command from the prepared asset directory:

```sh
7z a -tzip '/absolute/HDPS Cache.zip' manifest.json cache translations.json.gz login-scenes.json LICENSE.runelite \
  -mm=Deflate -mx=9 -mfb=258 -mpass=5 -mmt=2
```

RSPS.app main needs the browser-plugin SDK to load this package. The server-plugin
catalogue workflow publishes server packages. HDPS uses a separate browser release
manifest and leaves cache distribution to the operator.

## Local build

Use an existing RSPS client checkout and its installed dependencies:

```sh
node plugins/hdps/tools/link-sdk.mjs /absolute/tsps/client
```

This creates an ignored `.sdk` link and `tsconfig.local.json`. It does not copy the
client or dependencies. From `plugins/hdps`, run the checks with that SDK:

```sh
node .sdk/node_modules/typescript/bin/tsc -p tsconfig.local.json --noEmit
node .sdk/node_modules/tsx/dist/cli.mjs --tsconfig tsconfig.local.json --test tests/*.test.ts
```

Generate translation metadata and references into the complete native cache:

```sh
node plugins/hdps/.sdk/node_modules/tsx/dist/cli.mjs \
  --tsconfig plugins/hdps/tsconfig.local.json plugins/hdps/tools/import/import-hdos.ts \
  --hdos /absolute/HDOS/hdos --target /absolute/OSRS-cache \
  --cache-id hdps --out /absolute/plugin-assets/translations.json.gz
node plugins/hdps/tools/prepare-cache.mjs \
  /absolute/HDOS/hdos/bin/cache/staged/runescape /absolute/plugin-assets \
  /absolute/plugin-assets/translations.json.gz
node plugins/hdps/tools/build-client.mjs \
  --version RELEASE \
  --out /absolute/plugin-assets/hdps-client/RELEASE \
  --assets /absolute/plugin-assets/hdps/CACHE_VERSION/manifest.json
```

To include the historical appearance presets, pass the extracted cache roots
with `--ui-2009 /absolute/2009-cache` and `--ui-2010 /absolute/2010-cache`.
The local comparison used OpenRS2 revision 530 (January 2009) and 614
(August 2010). Current widgets keep their own layout and actions. Only verified
name or gameframe role matches replace their sprites.

Pass `--ui-runelite /absolute/interfacestyles` to use the 2010 HUD artwork from
[RuneLite Interface Styles](https://github.com/runelite/runelite/tree/f42b0dab6507c79b482e1c8f794c7cb0ec6454c4/runelite-client/src/main/resources/net/runelite/client/plugins/interfacestyles).
The input directory must contain its `2010` and `rs3` resource folders. Its
numbered sprites replace the matching live cache roles, including the data orb
frames, selected tabs, skill icons and window close controls. The same directory
provides the health bar and click-cross artwork. The pack includes the
[RuneLite license](LICENSE.runelite).

To update the 2010 artwork within an existing translation bundle, pass
`--base-translations /absolute/translations.json.gz --ui-runelite /absolute/interfacestyles`
with `--target` and a separate `--out` file. This keeps the rest of the bundle
intact and lets you rebuild the asset pack without the historical disk cache.

`prepare-cache` snapshots the complete DAT2 and indices, excluding volatile update
journals. It records file and chunk checksums and never changes the installed
HDOS cache. Its output is ignored by Git. Keep published release directories
immutable. The build tool's generated asset URL can be overridden with
`--asset-url` when the code and data are on different hosts or directory levels.

For the desktop login cameras, run the local extractor with a JDK and pass its
output as the fourth argument to `prepare-cache.mjs`:

```sh
node plugins/hdps/tools/import/extract-login-scenes.mjs \
  /absolute/HDOS/hdos/code/client-main.jar /absolute/plugin-assets/login-scenes.json
```

The extractor records the camera builders and supported scripted NPC placements
in a separate JVM. The asset pack includes the generated scene data. The browser
checks that its OSRS cache has the terrain for those paths and uses the mounted
cache tracks as a fallback.

For development, the host's `CLIENT_PLUGIN_DEV_ASSETS_DIR` serves the external
asset root at `/plugin-dev-assets/`. Set `CLIENT_PLUGIN_BUNDLED_RELEASES` in the host
to include the generated release code using its local manifest file and served
URL. Set `requiresAssets` to true for HDPS and rebuild the app. Keep the asset pack
outside the source repository. A cross-origin asset host must support HTTPS,
range requests and CORS for the client origin.

## Native data translation

Models, textures and frames resolve lazily from the mounted full native cache.
The importer uses HDOS's global CRC mapping tables for objects, kits, NPCs, items,
floors and animations. Definitions retain server gameplay metadata. Explicit native
model aliases keep disabled categories on vanilla geometry. HDPS reads floor paint
and material transitions from the native merged terrain when its original tiles
match the active map. Compatible live terrain columns also use authored heights
so rigid scenery pieces meet at their shared edges. Authored floor coverage can
replace blocked surfaces while walkable floors and bridge rules retain gameplay
coverage.

The live scene and login preview reconcile authored scenery by placement. Native
structural additions, removals, rotations and plane changes apply together to
eligible static scenery. Interactive objects, custom regions and server overrides
keep their gameplay ownership. Stock source tags and collision survive visual
layout changes. Updated maps reject incompatible native edits instead of applying
them to unrelated placements. Eligible floor decorations use unoccupied slots.

Translation metadata still contains converted water volumes, sky meshes,
underwater metadata and compatible UI PNGs. It is not entirely reference-only yet.
Full-cache buffers are shared with workers where the browser supports isolation;
other browsers use one geometry worker to avoid a full cache copy per worker.

[Porting notes](PORTING.md) describe supported rendering behavior and remaining
parity work. Screenshots are WIP evidence, not a claim of complete HDOS parity.
