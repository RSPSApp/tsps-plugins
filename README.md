# TSPS Plugin Hub

Build server plugins, client plugins or both in one folder. Start with the wizard or browse [existing plugins](plugins/).

## Create your first plugin

Use Node.js 24, Python 3 and Yarn. Run these commands from the **tsps-plugins** checkout.

```sh
npm ci
yarn plugin:new
```

Choose where your plugin runs, enter its details and pick a category or tag. For this example, use `frost-king` as the ID. The wizard creates only the folders you need.

```text
plugins/frost-king/
├── plugin.json     Name, author, version and settings
├── server/         Game logic
├── client/         Client features
└── cache/          Shared assets such as items, models and sprites
```

For a paired plugin, choose **Required** to load its client code automatically, **Standalone** to list it for players, or **Optional** to let other plugins request it.

## Which command should I run?

| Command | When to use it | What happens |
| --- | --- | --- |
| `yarn plugin:dev frost-king` | While editing | Builds, previews locally and watches for changes until you press Ctrl+C. |
| `yarn plugin:build frost-king` | When you need a package | Builds once and exits. Find the server ZIP in `dist/` and compiled client plugins in `dist/client/`. |
| `yarn plugin:test frost-king` | Before opening a PR | Builds once, then runs the selected plugin’s tests if present. |

Client builds compile and load the full catalogue so imports between plugins work. None of these commands publishes anything.

## Try it in game

Keep [tsps](https://github.com/RSPSApp/tsps) and `tsps-plugins` side by side. Install TSPS dependencies first, then open two terminals.

| In `tsps` | In `tsps-plugins` |
| --- | --- |
| `yarn start` | `yarn plugin:dev frost-king` |

The preview builds and loads the server ZIP automatically. You can skip `plugin:build` and the manual install.

Open the localhost URL printed by TSPS. Save a change to rebuild. Client previews refresh the browser. A changed server ZIP restarts the local world and disconnects players. A failed build leaves the last good preview running.

Use one watcher per checkout. Install dependencies separately and leave the plugin you’re editing uninstalled. **Ctrl+C** ends the preview.

<details>
<summary>Custom paths, older TSPS versions and scripted setup</summary>

Matching worktrees such as `tsps-feature` and `tsps-plugins-feature` pair automatically. Set `TSPS_ROOT` to choose a different checkout or `TSPS_CLIENT` to select its client directory.

Update TSPS for automatic previews. Older checkouts require you to reinstall changed server ZIPs and refresh the client with `?plugin-preview`.

To skip the wizard and create a paired plugin without assets, run `yarn plugin:new frost-king both "Frost King" Sasha required`.

</details>

## Publish a plugin

Sign in with [GitHub CLI](https://cli.github.com/) using `gh auth login`. Start from an up-to-date `main`, keep only your plugin changes in the checkout and bump `plugin.json`’s version for an existing release.

```sh
yarn plugin:submit frost-king
```

This regenerates both listings, runs `plugin:check`, creates a submission branch, commits the plugin folder and listings, pushes and opens a public pull request. Review all new files in the plugin folder first. If you lack write access, the command creates or uses your GitHub fork. Run it again on the same branch to update the PR. GitHub Actions publishes after merge. No ZIP upload is needed.

To submit manually instead, follow these steps.

1. Update the version in `plugin.json` for changes to an existing release.
2. Run `yarn plugin:catalogue` to refresh the listings, then `yarn plugin:check` to validate the Hub.
3. Commit your plugin and any changes to `hub.json` and `catalogue.json`. Open a pull request. GitHub Actions publishes new versions after merge.

[Upgrade an older plugin](MIGRATION.md) · [Manifest and categories](PLUGIN_GUIDE.md#manifest) · [Cache assets](PLUGIN_GUIDE.md#optional-cache-assets) · [Bundling source](PLUGIN_GUIDE.md#include-the-source-of-a-bundled-plugin) · [Client conventions](client-hub/CONTRIBUTING.md) · [Release details](PLUGIN_GUIDE.md#publish-a-release)
