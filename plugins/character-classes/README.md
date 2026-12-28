# Character Classes

Character Classes gives new accounts a permanent choice after appearance and before the regular onboarding. Adventurer uses the standard rules. Each of the 28 combat and skilling specializations pairs two skills with two action-specific XP bonuses and two gameplay perks. Use `::class` to see the saved choice and perks.

## Install

Use the server's **Plugins** panel to install Character Classes, then enable `CharacterClasses` in the world configuration and restart. The world remains opt-in after installation. The package requires a TSPS server with the [shared account, combat, and skills hooks](https://github.com/RSPSApp/tsps/pull/7784). The stock web client uses a resizable picker. Native RuneLite uses stock chatbox menus.

Existing accounts keep their progression. New accounts share their class across their main-profile characters. Seasonal and Hardcore profiles keep their own progression rules. Browser-hosted worlds need `BROWSER_HOST_ACCOUNT_PERSISTENCE=1` and durable storage for the account file. Back up that file alongside the character saves. Disabling or removing the plugin suspends its effects and preserves the saved choice.

## Build and test

Install dependencies in the compatible TSPS checkout and run these commands from the Hub repository root.

```sh
export TSPS_ROOT=/absolute/path/to/tsps
npm ci
node plugins/character-classes/build.mjs
python3 scripts/package-plugin.py character-classes
```

Use `node plugins/character-classes/build.mjs --check` to verify the committed CommonJS entry matches the source. The bundle includes the TSPS widget builder under the accompanying license and reads live food and combat data through the server hooks.

Run the package tests with the TSPS server as the working directory. The cache-backed layout test runs in its client directory.

```sh
hub_root="$PWD"
(cd "$TSPS_ROOT/server" && node --test "$hub_root"/plugins/character-classes/test/*.test.cjs)
(cd "$TSPS_ROOT/client" && ./node_modules/.bin/tsx "$hub_root/plugins/character-classes/test/layout.test.ts")
```
