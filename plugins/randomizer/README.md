# Randomizer Ironman

By GhostScape.

Install the release ZIP through **Plugins** and restart the server. Keep the
built-in Ironman, NPC Drops, and Staff Crowns plugins enabled. This package
requires the [TSPS account-mode and reward hooks](https://github.com/RSPSApp/tsps/pull/7779).

From a checkout of this repository:

```sh
npm ci
python3 scripts/package-plugin.py randomizer
```

Upload `dist/randomizer-1.0.1.zip` to a TSPS build that includes the required hooks.

Select **Randomizer Ironman** in the account mode picker and click **Continue**. On
Tutorial Island, open Ironman setup with Paul. With Tutorial Island disabled, the picker
appears during character creation. Use the **Skilling**, **Skills**, **Loot**, and **Chaos** tabs
to set the rules, then click **Review run** and **Start run**. Use `::randomizer` to
review the rules in game.

The character's standard Ironman mode is locked. The web client shows a dice badge beside the character's name in chat. Native RuneLite
uses the stock chatbox menus and Ironman helmet. The server generates a seed when the player confirms a new run
and saves the settings and item mappings with the character. Logging out or updating the
drop catalog does not reroll the mapping. Other characters use their own settings or the
ordinary rewards.

If you disable the plugin, existing characters keep their Ironman lock and use
ordinary rewards. Re-enable it and restart the world to resume their saved run.
An administrator can use `::ironman unlock <player>` to remove the lock from an
online character. The character remains a standard Ironman, and Randomizer stops
changing their rewards and showing its chat badge. Their saved rules and share code
remain available through `::randomizer`.

Use `::randomizer seed` to display your share code. A friend can click **Enter run code**
during Randomizer setup on a fresh character, enter the code, and review the rules
before starting. Both characters get the same item swaps and roll for loot
independently. Setup rejects a code if the current catalogs cannot reproduce its swaps.
Codes with custom skill exclusions also depend on the world's custom skill list. Runs
created before share codes were added keep their saved mappings. The web client's
optional Chat Paste plugin supports pasting the code into the setup prompt.

| Setting | Default | Other options |
| --- | --- | --- |
| Skilling types | Production, gathering and skill rewards on | Toggle each independently |
| Included skills | All supported skills | Toggle individual skills |
| Which skills can swap | Prefer swaps across skills, with within-skill matches as a fallback | Cross-skill only or within each skill only |
| Skill levels | Match exact levels | Match a 10-level band (1–10, 11–20, and so on) |
| Gathering payout | Keep the original resource and award a bonus when there is room | Replace the original resource |
| Monster drop pools | Slayer monsters, Slayer bosses and other bosses on, regular monsters off | Toggle each independently |
| Personal loot | Clue caskets and Barrows chest equipment off | Toggle each independently |
| Loot balance | Match narrower value and, for monster drops, difficulty tiers | Allow wider tiers within the same loot pool |

Production covers eligible Cooking, Crafting, Smithing, Fletching, Herblore, Runecrafting
and Construction recipes. Gathering covers Fishing, Mining, Woodcutting, Farming and
Hunter. Skill activities and rewards include Wilderness Agility rewards, firelighters
and Wintertodt, Thieving, Sailing salvage, and Slayer's broad ammunition rewards.
Combat skills, including Prayer, are outside the skilling pool. Custom skills opt in from
their own plugins. Taming currently follows its usual reward rules.

A level 20 Iron scimitar recipe can yield another level 20 product. The action still uses
the usual bars, checks Smithing and gives Smithing XP. The original chances, tools and
requirements apply. Production, gathering and skill rewards have separate pools, with
matching item forms and separate free-to-play and members outputs. An action with no
compatible partner keeps its normal result. Tutorial actions, quest items and critical
unlock items retain their usual behavior.

Under the balanced rules, the four monster groups keep separate drop pools. The clue casket option
exchanges compatible rewards within each clue tier. The Barrows option swaps equipment
within the same brother's set. Roll chances, quantities, item form, guaranteed drops and
achievement milestones stay intact. Shared rewards and bespoke loot outside the supported
sources follow their standard tables.

### Chaos rules

A new run can use Chaos only when the server owner turns on **Allow Chaos rules** in the
plugin's settings. It is off by default, because a Chaos run can turn cheap recipes into any
tradeable item, a player can search for a seed that gives the item they want, and dropped items
can reach other accounts. Runs that already started keep their rules.

On a world that allows it, choose any combination of the three individual rules, or enable
**True chaos**. The setup shows overridden settings as **Locked**. Turning a Chaos rule
off during setup restores your previous choices. The final run keeps the rules you confirm.

| Chaos rule | Effect | Settings it overrides |
| --- | --- | --- |
| Recipe chaos | Eligible skilling outputs can become items across skills, levels and value tiers. Gathering replaces the original resource. | Skilling types, included skills, skill scope, level matching and gathering payout |
| Loot-table chaos | An eligible monster rolls a different monster's drop table for your character, including across regular, Slayer and boss pools. | The four monster pool switches |
| Treasure chaos | Eligible clue casket and Barrows rewards can become items across ordinary reward tiers. | Clue casket and Barrows switches |
| True chaos | Enables all three rules. It also swaps eligible items rolled from monster tables across item and difficulty tiers. | The three individual Chaos choices and all the settings they override |

Loot balance applies to the pools still using balanced rules. It locks when both
monster tables and treasure use Chaos.

Item swaps keep a compatible item form and the original amount, XP and requirements.
For example, a Bronze scimitar recipe can produce a Twisted bow on a members' world.
Quest and tutorial rewards, restricted items and shared loot keep their progression rules.
Encounter-specific payouts are only eligible where the encounter uses the supported drop path.
A Chaos run's `R2-` share code includes its Chaos rules and table assignments. Existing
balanced `R1-` codes still work. If a donor table changes incompatibly, its assigned monster
uses the ordinary table until the recorded donor is available again.

### Opting in from a skill plugin

A skill plugin can publish supported award sources through the `skilling:recipe-catalog`
event's `recipes` array. Each row provides a stable `key` identifying the source and
original item, the `itemId`, a lowercase `skill` ID such as `gem-cutting`, the required
`level`, and the `amount` per action. Declare `members: true` for a members-only item or
activity, and set `form` to `single`, `stack`, or `note` to match the item. Use
`production`, `gathering`, or `rewards` for the `category`. An optional `pool`
can keep different types of custom results apart within that category. If conflicting
recipes advertise the same key, Randomizer leaves that recipe out.

Publish the same catalogue for every account mode. Randomizer's eligibility rules for
built-in skills and its reward bands live in this package. The shared TSPS award events
retain the original activity checks, grant amounts, and output provenance. The plugin
adds custom skills that publish eligible rows to character creation automatically.

See the [TSPS reward provider reference](https://github.com/RSPSApp/tsps/pull/7779)
for the host's output and grant event contracts.
