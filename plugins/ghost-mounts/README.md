# Ghost Mounts

Loot a mount whistle, use **Call** in your inventory, then choose **Ride** on the companion. Flying mounts can **Takeoff** from open ground and **Land** while you stay seated. Choose **Dismount** to get off or **Dismiss** to send a companion away. Some whistles also offer **Teleport** to reviewed destinations. The Equipment tab's **Call follower** recalls the active companion.

## Install

1. Start with TSPS commit [`7df0c6724c`](https://github.com/RSPSApp/tsps/commit/7df0c6724cfe94d81d2d727a4213dcff65cc672b), which includes the actor travel APIs and the shared `follower:call` event. [TSPS server support PR](https://github.com/RSPSApp/tsps/pull/7776)
2. Apply the companion patch at the root of that checkout and rebuild the client. Gameplay requires the input and presentation support in the companion patch. [Companion client patch](ghost-mounts-2.0.3-client.patch)
3. Install `ghost-mounts-2.0.5.zip` from the server's **Plugins** panel, then restart the server and use the rebuilt client. Keep one copy of the Mounts server plugin installed.

```sh
git apply --check /path/to/ghost-mounts-2.0.3-client.patch
git apply /path/to/ghost-mounts-2.0.3-client.patch
```

The defaults use the OSRS revision 242 cache. The companion client detects the installed server plugin when you log in.

Versions 2.0.4 and 2.0.5 only change the server plugin, so they keep using the 2.0.3 companion patch. On a TSPS build without the server support above, the plugin logs which change is missing and stays off.

## Where mounts work

No-fly zones stop flying, not ground riding. A live Castle Wars game is a separate rule: you cannot call, ride or fly a mount there, and entering the game while mounted takes you off it. The lobby is not affected.

A click in a no-fly zone is refused and does not change your current flight. Each rider gets one path search per game tick; a newer click waits for the next one. All riders' searches share a small part of each tick, so a hard one takes several turns and the mount stops for a moment before it moves on. Boarding a mount, calling it, sending it away and its way back to you when it follows use the same share. When a place can't be reached, the mount goes as near as it can and you get a message.

## Mount Studio

Set `CACHE_EDITOR_ENABLED=1` for local TSPS development to open **Mount Studio** from the web panel or cache editor. The service listens on loopback at port 3892 by default. It tries a nearby port if another service is already using that port. The zone map uses Python 3 with Pillow.

Studio can fit rider seats, preview mount animations, edit whistles and colours, and paint flight exclusions. Preset and zone edits reload on the server from `data/mount-presets.json` and `data/mount-zones.json` in the imported plugin directory. For a separate data location, set `GHOST_MOUNTS_DATA_DIR` to an absolute path before starting TSPS.

Set `AGENT_MCP=1` to start Studio for MCP authoring. Connect to `http://localhost:3892/mount-mcp` on the active Studio port and start with `mount_guide`. The tools use the same cache, validation, and saved presets as the browser editor.

## Build the server ZIP

The gameplay and Studio sources are included under `source/`. Use a TSPS checkout with its client development dependencies installed for esbuild. The build does not require a patched client or a copy of the GhostScape development checkout.

```sh
npm ci
node plugins/ghost-mounts/build.mjs /path/to/tsps
python3 scripts/package-plugin.py ghost-mounts
```

The build retains the TSPS BSD 2-Clause notice and writes the Hub's two-file ZIP to `dist/ghost-mounts-2.0.5.zip`. The client patch stays beside the package sources.
