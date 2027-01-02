# Item affixes

Diablo Items adds persistent prefixes, suffixes, uniques and set pieces to loot
and newly crafted equipment. Install the Diablo Items Plugin Hub ZIP and restart
the server. Apply the Hub companion patch to the matching TSPS browser client to inspect rolls, set details
and the Fieldbook and to use the Affix Workshop. The source entry at
`plugins/items/DiabloItems.entry.js` is available for packaging.

The client plugin injects affix changes, drawbacks and set thresholds into the
native action text widget. Its frame expands around those lines, and the native
options tab follows its lower-right edge. A muted grey rarity label sits below
the action. The popup has an almost opaque background and moves aside when its
expanded frame would cover the hovered item. It hides while a context menu is
open or an item is being dragged.
Native item totals remain in the equipment screen. Modified inventory and bank
items have a one-pixel outline at 65% opacity around the item sprite. The
outline leaves diagonal corners empty and follows the exact copy through a drag
and release. The base name stays white. Modifier names and headings use the rarity
color in menus, pointer tooltips and the native top-left action label.

| Rarity | Color | Package | Default chance |
| --- | --- | --- | --- |
| Normal | White | Native item | 84.5% |
| Magic | Blue | One prefix or suffix | 13% |
| Rare | Yellow | One prefix and one suffix, with slightly better odds for stronger modifiers | 2% |
| Set | Green | One fixed set-piece identity | 0.4% |
| Unique | Orange | One exclusive unique package | 0.1% |

Magic and Rare use the same compatible affixes and numerical ranges.
Standard, Greater and Exceptional affixes multiply their selection weights by
1, 0.4 and 0.1, respectively. Rare adds 35% weight to favored affixes. The
actual chance depends on the other compatible choices.

Natural rolls also use the base item's highest Attack, Strength, Defence,
Ranged or Magic equip requirement. Items with no requirement use the early band.

| Highest equip level | Greater affix weight multiplier | Exceptional affix weight multiplier | Standard / Greater / Exceptional Set and Unique attempts |
| --- | --- | --- | --- |
| 1–39 or none | 0.60 | 0.10 | 87.8% / 12% / 0.2% |
| 40–69 | 0.85 | 0.30 | 82.4% / 17% / 0.6% |
| 70+ | 1 | 1 | 78% / 20% / 2% |

Set and Unique attempts roll the tier before picking a compatible definition.
An empty tier can fall to a lower tier. At the default 0.1% Unique rate, a
natural Exceptional Unique attempt has a ceiling of 1 in 500,000 on iron gear,
about 1 in 166,667 on rune gear, and 1 in 50,000 on level-70 gear. Explicit
workshop selections can preview any compatible modifier.

## Generation and ownership

Eligibility comes from native equipment definitions. Nonstackable, unnoted
equipment can roll, including jewellery and charged equipment. Ammunition, food,
materials, noted rewards and preset gear do not roll. Affix compatibility follows
the weapon's combat family and usable attack bonuses. Each newly created unit
rolls independently. Incompatible unique or set outcomes stay normal.

After **A Curious Edge**, generation covers NPC rewards, new ground rewards, normal Crafting, Smithing,
Fletching and tiaras, plus crystal singing, gem sickles and bark-armour infusion.
Specialized producers report completion through their existing custom events.
Production events pass the received inventory stacks as `items` using
`addWithReceipt`. A slot replacement passes the object now in the slot as `item`.
Generation checks each output while that copy remains in the inventory.

Every eligible reward records that its generation was checked, including normal
outcomes. Existing gear keeps its current state if it is dropped by hand, lost
on death, or returned to the floor from a declined trade, even if it has never
been checked. Shop purchases get a saved shop-origin marker and stay normal
after banking, trading, saving or dropping.
Banking, login, equipping and trading never generate new rolls. Crafting a new
item from ordinary purchased materials is eligible. Direct trades can transfer
affixed gear before quest completion. It appears as **Strange** equipment until
Meriel teaches the player to recognise affixes.

The item itself stores `diablo-items:variant` in its native metadata. For example:

```json
{
  "version": 2,
  "instanceId": "a-server-generated-uuid",
  "baseItemId": 4151,
  "category": "rare",
  "prefix": { "id": "savage", "rolls": [3, -6] },
  "suffix": { "id": "devotion", "rolls": [2] },
  "unique": null,
  "setPiece": null
}
```

Unique packages store their definition ID and numerical rolls in `unique`.
Set pieces store `{ "setId": "sigons-guard", "pieceId": "head" }` in
`setPiece`. A set or unique cannot also have random prefixes or suffixes.
Version 1 affixes still load. Existing affix IDs and effect ordering are retained.

Native cloning and saves preserve exact rolls and UUIDs through banking, notes,
equipping, direct trades, death, dropping and pickup. Different rolled instances
cannot merge in the bank. Supported state changes keep the same identity and
rolls through charging, depletion, degradation, repair, imbues, and cosmetic
variants. Broken forms use the repaired item's equipment profile when the broken
definition omits it. Existing charge metadata stays alongside affix metadata.

Affixed gear cannot enter fungible GE orders or NPC shop stock, be melted in the
Foundry, packed into native item sets, or consumed by unsupported conversions.
Ordinary copies beside it remain usable. Native equip, Check, Rub and Teleport
actions remain available. Native charge recipes and repair interactions target
the selected copy. Whip-to-tentacle conversion carries the whip's modifiers to
the upgraded weapon. When the weapon expires, the returned kraken tentacle has
no affixes. Equipment upgrades and dismantling need a preservation path before
accepting affixed inputs. Death protection uses the base item's native value.
Inspect modifiers and exact rolls in the trade offer window before confirming.

## Effects and balance

The pool contains 162 affixes and 57 uniques for new rolls. Positive modifiers
include straightforward stat bonuses, situational effects and costly tradeoffs.
Curses have only drawbacks, roll at lower weights, and use red
modifier names. A curse can roll by itself on Magic gear or alongside another
modifier on Rare gear. The item retains its base rarity.

Each size (3, 4, 5, 6, 7, 8 and 10 pieces) has one melee, one ranged and one magic
set available for new rolls. A piece can roll on equipment of the right slot
and style. Weapons with a native casting interface qualify for magic sets.
Other equipment uses its highest positive attack bonus, with ties qualifying
for each tied style. Gear without positive accuracy uses its highest Attack,
Strength, Ranged or Magic requirement. Defence alone qualifies as melee. Gear
without any of these signals cannot roll a set.

Thresholds count distinct worn pieces and deactivate when pieces are removed.
Each individual piece grants one point or two points of a basic stat.
Full sets give their largest bonuses at completion, with offense, defence or
utility suited to the set. For example, all three Ashen Covenant pieces grant
+16 magic accuracy, +4% magic damage and +3% maximum hit. Its tradeoff is
-5 melee defence and -3 Prayer bonus. Sanguinesti Vigil reaches 2% life steal
at eight pieces. Temple Knight Reliquary reaches 3% damage reduction,
+6 Prayer bonus and 12% slower active Prayer drain at ten pieces. Varrock
Apothecary's Seal carries poison resistance as an armour Unique. Current set
thresholds apply to every saved piece. Existing copies retain their stored
rolls. Kinshra Bulwark keeps the IDs previously used by Sigon's Guard.

Set hovers show the piece's stats, active set effects and the next threshold.
The right-click **View set** action opens the roster and all thresholds.
The catalogs are in `plugins/items/data/diablo-*.json`.

Flat bonuses enter the native equipment totals and combat formulas. The native
Equipment effects panel also shows the individual affixes, uniques, active and
inactive set thresholds, and speed tradeoffs. Its existing passive effects stay
visible, and long modifier lists use its normal scroll area.

Positive bonuses share these full-loadout caps. Drawbacks apply after the caps,
so extra positive rolls cannot erase a penalty beyond its matching cap.

| Effect | Positive cap |
| --- | --- |
| Each accuracy stat | +24 |
| Each defence stat | +36 |
| Melee strength | +6 |
| Ranged strength | +6 |
| Magic damage | +4 percentage points |
| Prayer | +6 |
| Maximum-hit multiplier | +6% |
| Life steal | 2% of actual health lost |
| Run restoration | +50% |
| Incoming damage reduction | 3% |
| Damage reduction for one incoming style | 5% |
| Run energy cost reduction | 16% |
| Active Prayer drain reduction | 12% |
| Rare Find | +20% relative chance |

Attack interval modifiers are exactly one whole game tick on compatible melee
or ranged weapons. Faster gear cannot go below two ticks. It always multiplies
maximum hit by `newTicks / nativeTicks * 0.90` and accuracy by `0.92`, in addition
to its listed drawbacks. This reduces direct DPS before other affixes. Speed
changes affect future attacks and never reset an existing cooldown. Special
attacks and modes that already override the interval retain their timing.

Life steal uses applied damage, excludes reflected hits and overkill, uses
fractional stochastic rounding, and cannot heal beyond missing Hitpoints.

### Combat mechanics

Signature uniques add mechanics to ordinary PvM attacks or to incoming monster hits.
Bloodwake boosts one melee hit every 12 ticks by up to 18 damage and deals half
the damage landed back to the wearer. Stormpin spends three extra arrows to
ricochet to a nearby monster in multicombat. Bloodglass halves spell damage
and drains Prayer to heal the caster.

Each seven-piece set unlocks a mechanic at completion. TzHaar Crucible turns
damage taken into a counterstrike. Fremennik Wayfinders rewards moving between
shots with a follow-up that costs run energy. Ourania Circuit converts Magic
levels and run energy into Prayer when the caster alternates spells.
Follow-up hits use native monster defenses and give kill credit. They grant
zero combat XP and activate on eligible public monsters outside boss encounters.

The shared Magic and Rare pool also includes Crushing Blow, Deadly Strike,
burn, poison, binds, execute damage, monster banes, reflection, resource recovery
on kills and ammunition or rune conservation. On-hit costs and effects use the
weapon and armour worn when the attack started. Sundering drains only a small
share of a monster's base Defence and spends Prayer only if the drain applies.
Furnace Gavel, Pitkeeper's Debt, Snowpiercer and TzHaar Echo also spend Prayer.
Borrowed Fury restores 5% special energy on a qualifying monster kill, with a
75-tick cooldown that survives relogs.

Elemental marks convert a weapon's damage to fire, water, air or earth. On
ordinary public monsters weak to that element, the weapon gains a damage bonus
equal to a share of the target's fixed weakness. For example, Rillbound uses 40%
of the target's water weakness, up to +16% damage and +3 damage per target per
attack. A fire giant has 100% water weakness, which reaches the +16% cap. An imp
has 10% water weakness, which gives +4% before rounding. The mark is always
present, with no chance roll, resource cost or cooldown. A spell that already
matches the weapon's element
keeps its native weakness bonus once. One Diablo damage modifier can raise
each attack roll, and normal defences still apply. Menaphite Sun Court's
fifth piece unlocks Fire conversion.

Ossuary Keeper and the four-piece Arceuus Ossuary can raise a short-lived melee
skeleton on a monster kill. Each summon costs 2 Prayer, lasts eight ticks and
can do at most four total damage across two melee swings. Separate kills in the
same area attack can raise separate skeletons. Up to twelve can be active per
player, alongside a normal Arceuus thrall.

The Far Watch and Short-sighted change ranged or spell reach by one tile
against ordinary monsters. Hosidius Hearth and Hollow Teeth change food
healing by up to two HP. Bell-ringing can delay a monster's next attack by a
tick at a Prayer cost. Fumbling can delay the wearer's next attack by a tick.

Curses can cause a misfire, self-poison, HP or Prayer loss, brittle armour,
longer monster binds, faster Prayer or run drain, and worse loot odds. Crushing
Blow shows its added damage in a charcoal hitsplat beside the base hit.
Elemental bonuses use their own colored hitsplat beside the base hit, and the
elemental impact still appears on hits that earn no bonus. Resource and status effects use native
spot animations where the effect has no visible impact of its own.

Lodestar increases the default Rare chance from 2% to 2.4% on eligible gear
that drops to the player who made the killing attack. Misfortune lowers it
to 1.5%. Both use the gear worn at attack launch and only adjust the Rare
affix roll on an item the monster already dropped.

### Progression audit

| Effects | Early equipment | Mid equipment | Late equipment |
| --- | --- | --- | --- |
| Accuracy, strength, damage and speed | Flat bonuses help starter gear, with the same global caps as higher equipment. Faster variants lose accuracy and maximum hit. | Even +6 melee strength and +6% maximum hit leave rune scimitar's ordinary max below a plain whip at equal effective Strength. | The caps limit stacked armour and set bonuses. Late weapon accuracy, speed and native mechanics still matter. |
| Elemental hits, criticals, banes and execution | Common elemental conversion adds at most 1 to a matching 8-damage hit. Unmatched enemies take normal damage. | The same matching conversion caps at 3 on a 24-damage hit. Rare finishers require injured or correctly typed targets. | The common conversion still caps at 3 on a 48. Unique elemental bonuses cap at 5–6 and require a matching weakness. |
| Crushing Blow and signature bursts | Exceptional natural rolls have a tenth of their late affix weight. Fixed HP or Prayer costs are harder to afford. | Crushing Blow can add up to 12 on a 7% roll, costs 4 HP and has a 12-tick cooldown. | Granite Heart reaches +18 at 12%, costs 6 HP and has a 14-tick cooldown. Special attacks do not trigger these riders. |
| Debuffs, binds, poison and reanimation | Short durations, small drains and weak summons suit ordinary monsters. Native immunities remain active. | A summon spends Prayer and only provides two small attacks. Bind and stat drain stay subject to native restrictions. | Supplemental effects exclude guarded encounters where they could bypass mechanics. A weaker affix never deepens a larger native stat drain. |
| Mitigation, reflection and recovery | Thresholds and Prayer prices prevent frequent free blocks. Poison protection has one dedicated Unique. | Healing and reflection scale from damage actually taken, with per-effect and loadout caps. | Long set completions spend several equipment slots. Borrowed Fury is Exceptional and restores at most 5% per 75 ticks. |
| Conservation, movement, Find and curses | Conservation uses native ammo and spell costs. Pure curses have low weights. | Run and Prayer drain change the amount spent, within loadout caps. | Lodestar and Misfortune only shift the Rare affix chance on eligible loot. They do not multiply the original NPC award. |
| Food and attack timing | The positive food bonus rounds down and gives no benefit on bites healing 8 or less. | Damage-free reach changes are limited to one tile. Bell-ringing only delays an attack already on cooldown. | Better food still gains at most two HP. The timing bonus is capped by both player and monster cooldowns. |

## In-game reference

Wizard Meriel gives you **The Enchanter's Fieldbook** during **A Curious Edge**.
Start the quest by speaking to the injured adventurer at Sani's anvils south of
Varrock west bank. Choose **Read** to browse affixes, curses, Uniques and sets.
Wizard Meriel's accounts appear on the left. The facing panel
shows colour-coded roll ranges, effects and set thresholds from the live
definitions. Scroll the panel to read longer entries. Use **Index** at the
upper left to return to Contents.

## Admin testing

`::affix` or `::affixspawn` opens the administrator-only Affix workshop.
Select carried equipment, then search for a modifier by name or stat. Select
a row to preview its exact rolls, drawbacks or full set bonuses. Use **Apply**
to commit the preview. Replacing or removing one affix preserves the other
affix's rolls.

The workshop shows the Standard, Greater and Exceptional tiers. All compatible
affixes can roll on Magic or Rare items. Power tier labels appear in the
workshop list.

**Loot odds** previews a roll using the world settings. The rarity buttons
preview a forced roll. Right-click for minimum or maximum numerical rolls.
**Clear all** previews removing all modifiers. **Undo** restores the previous
edit on that item during the current workshop session. Edits preserve the item's
UUID where applicable. Applying a preview requires the same item and metadata
that were present when it was rolled.

## Configuration and checks

World `pluginConfig` supports `DiabloItems:generateDrops`, default `true`, and
`DiabloItems:uncommonPercent`, `rarePercent`, `uniquePercent`, `setPercent`, with
defaults shown above. Percentages must be nonnegative and total at most 100.
The existing `uncommonPercent` setting controls Magic rolls. Previous Uncommon
items display as Magic with the same saved rolls.
The generation switch controls both loot and crafting. Turning it off preserves
existing effects and descriptions. Disabling the whole plugin stops those
effects too, while retaining saved metadata.

After the normal server build, run `node --test tests/diablo-items.test.cjs
tests/diablo-signature.test.cjs`. The suites check native transfers, SQLite
reopen, generation provenance, specialized production, charge transitions,
combat caps, set thresholds, speed, life steal and admin selection. They also
check each combat mechanic's trigger, cost and damage in the native hit queue.

From `client/`, run `node --import tsx --test tests/diablo-items.test.ts
tests/mouse-tooltips-plugin.test.ts tests/item-stats-plugin.test.ts` and the
normal TypeScript check. The client tests exercise the real cache scripts for
native mouseover and equipment effects, along with outlines and stale-slot
handling. Full visual playtesting and long-term economy tuning remain manual.
