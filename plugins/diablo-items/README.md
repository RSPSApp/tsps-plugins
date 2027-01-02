# Diablo Items

Author: GhostScape.

Complete **A Curious Edge** to find and craft affixed equipment. Speak to the injured adventurer at Sani's anvils, south of Varrock west bank. Wizard Meriel teaches you how to recognise enchanted gear and gives you **The Enchanter's Fieldbook**.

- Magic and Rare equipment roll prefixes and suffixes with stats, combat effects and curses.
- Uniques have their own effects. Set pieces have individual stats and unlock stronger bonuses as you equip matching pieces.
- Hover over an item to read its roll. Right-click a set piece and choose **View set** to see the thresholds and your equipped pieces.
- World administrators can use `::affix` to preview and apply compatible rolls in the Affix Workshop.

## Installation

Install the release ZIP in the server **Plugins** panel and restart. Use a server with the [matching TSPS host support](https://github.com/RSPSApp/tsps/pull/7783) and the built-in **Quests** plugin enabled.

The ZIP installs the server plugin. To use item tooltips, rarity outlines, Set Details and the Fieldbook effects panel, apply the [browser companion patch](diablo-items-1.0.0-client.patch) at the root of a compatible TSPS checkout and rebuild its browser client.

```sh
git apply --check /path/to/diablo-items-1.0.0-client.patch
git apply /path/to/diablo-items-1.0.0-client.patch
```

The companion activates when the server sends Diablo Items data. The Affix Workshop also requires the TSPS browser client. Official-client integration is outside this release.

The server's plugin configuration controls the four rarity chances and whether new gear rolls. Turning off new rolls preserves existing effects. Disabling the plugin suspends the effects and leaves the affix metadata in player saves.

## Rebuild and test

The [server source](source/server/plugins/items/DiabloItems.entry.js), data, and tests live in this Hub package. From the Hub root, with client dependencies installed in a compatible TSPS checkout, run the following in a shell. The build borrows TSPS's stateless widget builder and esbuild dependency.

```sh
tsps=/absolute/path/to/tsps
npm ci
build_dir=$(mktemp -d)
trap 'rm -rf -- "$build_dir"' EXIT
cp -a plugins/diablo-items/source/server "$build_dir/"
cp "$tsps/LICENSE" "$build_dir/"
mkdir -p "$build_dir/server/plugins/interface"
cp "$tsps/server/plugins/interface/widgetGroup.js" "$build_dir/server/plugins/interface/"
ln -s "$tsps/client" "$build_dir/client"
node scripts/bundle-plugin.mjs "$build_dir" diablo-items server/plugins/items/DiabloItems.entry.js
python3 scripts/package-plugin.py diablo-items
```

To run the source tests, copy `source/server/` into a disposable compatible TSPS checkout's `server/` directory. Build the server, then run `node --test tests/diablo-*.test.cjs` from that directory. See the [plugin reference](source/server/docs/diablo-items.md) for the catalogue, odds and test notes.
