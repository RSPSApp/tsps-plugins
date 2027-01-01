# Updating an older Hub plugin

The server and client Hubs now share one repository. Start with the [Plugin Hub guide](README.md)
for new plugins. Use these steps when porting an older release.

1. Keep the existing plugin ID and put shared metadata in `plugins/<id>/plugin.json`.
   Move game logic into `server/` and browser code into `client/` under that same folder.
   Keep existing client directory aliases, config keys and startup order.
2. Choose a [client mode](PLUGIN_GUIDE.md#manifest). If two independently installable
   components share an ID, use `standalone` to keep the client listing independent.
   Use `required` when the server needs its companion. List other dependencies in
   `server.requiredClientPlugins`.
3. Move assets into a single [cache folder](PLUGIN_GUIDE.md#optional-cache-assets)
   beside the code directories. Declare paths relative to `cache/` in the root
   manifest. Preserve aliases so saved items still resolve.
4. [Test locally](README.md#which-command-should-i-run) and [publish a new version](README.md#publish-a-plugin).

## Updating a world with older visual assets

Back up the world and update TSPS and the installer first. Older installers can drop
asset pack metadata. Verify the new visual pack is available before replacing the
installed ZIP. Restart and check the assets before reopening the world to players.
Existing definition-only ZIPs still work.
