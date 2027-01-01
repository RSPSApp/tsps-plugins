# Client build support

[Unified Hub](../README.md) · [Contributing](CONTRIBUTING.md) · [Release steps](../PLUGIN_GUIDE.md#publish-a-release)

Client publication runs on `main` in `RSPSApp/tsps-plugins` when the repository variable
`UNIFIED_CLIENT_RELEASES` is set to `enabled`. Pull requests run checks only.
The publishing job signs with the repository secret `PLUGIN_SIGNING_KEY` (P-256 PKCS#8).
The verification key is shipped with TSPS. Rotate it in coordination with a client release.
Treat merges to main and workflow edits as client code releases. Plugins run with the
same access as the game client. To roll back, revert the source change on main and let
the checks publish a new signed build. Never force-push the mirror.

The hub reads card icons directly from this repository at the reviewed revision. Plugins without an icon share one [placeholder](missingicon.png) from [RuneLite](https://runelite.net/img/plugin-hub/missingicon.png). The [RuneLite Plugin Hub](https://github.com/runelite/plugin-hub) identifies the upstream repositories and revisions. See each ICON.md for the source and licence. TSPS code is covered by [the original client licence](LICENSE) with upstream notices retained in the plugin directories.
