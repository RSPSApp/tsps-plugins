# GOP, FOG & SC Minigames

By JP-oss23.

Three minigames of 2008, as they were before the Evolution of Combat: **The Great Orb Project**, **Fist of Guthix** and **Stealing Creation**. One plugin, three separate games. You can play each with [bots](docs/BOTS.md).

## The Great Orb Project

The Runecrafting Guild and its team game. Two teams of wizards push orbs into the altars of eight runecrafting temples, for guild tokens and free runes.

1. **Get in.** You need level 50 Runecrafting and the quest **Rune Mysteries**. Take the **portal on the first floor of the Wizards' Tower**, one staircase up. The portal in the basement is that of Guardians of the Rift.
2. **Join a team.** Talk to **Wizard Vief** (yellow) or **Wizard Acantha** (green). Keep your head, your hand and two places in your pack free. A game starts one minute after both teams have two players.
3. **Go through the portal.** Every game gets altars of its own, so nobody else is there.
4. **Move the orbs.** *Attract* pulls an orb of your colour to you, so stand on the other side of the altar. *Repel* (the other wand in your pack) pushes it away. A higher Runecrafting level moves orbs further.
5. **Be in the way.** You can push the orbs of the other team too, and make a barrier that stops them.
6. **Craft runes.** After each altar you get pure essence for the score. Use it on the altar, for double runecrafting experience during the game.
7. **Move an orb at every altar.** An altar where you did nothing pays no tokens.
8. **Spend tokens** with **Wizard Elriss**: teleport tablets, talismans, robes, the runecrafting staff and essence. **Wizard Korvak** sells and repairs pouches.

Admins: `::gop in` (to the guild), `::gop players 1` (players needed in each team), `::gop start`, `::gop skip` (to the next part).

## Fist of Guthix

One against one, in a cave where a stone of power gathers charge near the Fist of Guthix. First one of you is hunted, then the other. Who gathers the most charge wins tokens for armour, gloves and gauntlets.

1. **Get in.** Go to the dungeon under **Ferox Enclave**. From the stairs the druids' cave is to the east (`::tele 3175 10026`).
2. **Ask Fiara** what this is. She lets you in after that. You bring no food, potions, runes or essence into the arena.
3. **Go through the passageway** in the eastern wall of the lobby, to the waiting room. Players are paired at random.
4. **Hunted:** take a stone from a dispenser and wield it. You gather charge, and more of it the closer you are to the middle. It drains your levels and hitpoints, and you can't fight while you hold it. The small houses hide you, but hurt you.
5. **Hunter:** kill the other before they gather much.
6. **Swap.** After two rounds the highest charge wins.
7. **Spend tokens** with **Reggie**, who also recharges what is worn out.

Both get five bandages, runes for spells and a tele-orb, for both rounds together.

Admins: `::fog in` (to the cave), `::fog players 2` (players needed), `::fog start`, `::fog skip` (to the next part).

## Stealing Creation

Two teams land on an island with nothing but a cape. Everything you use there, from your pickaxe to your armour, you make of sacred clay.

1. **Get in.** The mystics' camp is in the dungeon under **Ferox Enclave** too, south of the stairs (`::tele 3166 10008`).
2. **Bring nothing.** Put everything in the bank deposit box first.
3. **Join a team.** Climb over a stile into a pen: the western one is blue, the eastern one red. The game starts two minutes after both teams have five players, and lasts twenty minutes.
4. **Gather** sacred clay of class 1 to 5 from rocks, trees, pools, swarms and fragments. A higher class needs a higher level and is worth more. A tool makes it faster.
5. **Make things** at a **creation kiln**: tools, armour, weapons, food, potions, barriers, familiars.
6. **Bring them home.** Put things on the tables in your base. Your team can take them again.
7. **Get in their way.** Fight, pick pockets, build barriers around clay and kilns, and break theirs.
8. **Spend points** with the rewards mystic in the camp, on tools and equipment that double your experience.

You can't lose anything of your own. When you die you drop what you carry and come back at a barrier of your team or your base.

Admins: `::sc in` (to the camp), `::sc players 1` (players needed in each team), `::sc start`, `::sc skip` (to the end), `::sc points 100`, `::sc give clay-5 10` (in a game).

## Installation

Install GOP, FOG & SC Minigames from the server Plugin Hub and restart the world. The client loads the visual assets automatically.

- **Summoning is optional.** Stealing Creation has clay familiars of its own, which you command with a click. With the Summoning plugin you can use its orb too. See [how they work together](docs/stealing-creation/CHOICES.md#summoning).
- **Bots are optional**, and your world has to allow them: see [docs/BOTS.md](docs/BOTS.md).

## Testing

Run `yarn plugin:test gop-fog-sc-minigames` from the Hub checkout with `TSPS_ROOT` pointing to a built TSPS checkout.

## How it was made

Every rule and number has its source, and estimates are marked as such. How the people were made to look like Old School is in [docs/LOOKS.md](docs/LOOKS.md).

| | Rules | Choices | Sources |
| --- | --- | --- | --- |
| The Great Orb Project | [MECHANICS](docs/great-orb-project/MECHANICS.md) | [CHOICES](docs/great-orb-project/CHOICES.md) | [SOURCES](docs/great-orb-project/SOURCES.md) |
| Fist of Guthix | [MECHANICS](docs/fist-of-guthix/MECHANICS.md) | [CHOICES](docs/fist-of-guthix/CHOICES.md) | [SOURCES](docs/fist-of-guthix/SOURCES.md) |
| Stealing Creation | [MECHANICS](docs/stealing-creation/MECHANICS.md) | [CHOICES](docs/stealing-creation/CHOICES.md) | [SOURCES](docs/stealing-creation/SOURCES.md) |
