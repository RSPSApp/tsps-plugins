# Choices

What was decided where the sources differ or Old School needs something else.

## Altars of its own for every game

Every game plays in private copies of the temples. Others crafting runes at an altar are not in the way, and games can run side by side. A copy is an instance of Old School's own altar with all four of its levels: part of what you see from the ground, like the top stones of the Chaos altar's arches, lies on the upper ones.

The wiki of 2011 (W11) says that several games could run at the same altar: one of them could be at the altar itself, and the others at a copy. Nobody could see which, so here every game gets a copy.

## The sources differ

| Subject | Found | Here |
| --- | --- | --- |
| Tokens of an altar where you did not help | Void gives 10; W11 says you must help | 0 |
| Two of a team on one orb | Void: the first controls it; W11: both pull at it and get in each other's way | W11: the last pulse counts |
| One game at a time | 2009scape: one in the whole world, at the real altars, by videos; W11: several | Several, each with its own altars |
| After the orbs came | 2009scape: 50 ticks until late players are pulled in, a round of 200 ticks; V: 75 and 225, counted from the opening of the portal | V, which is the same two minutes of orbs |
| Removing a barrier of the others | V: 1 in 4; 2009scape: 1 in 2, marked there as a guess | 1 in 4 |
| Reach of the wands | V: 7 tiles; 2009scape: 10 | 7 |
| Teleporting away | W11: leaving has a penalty | Counts as leaving |
| Elriss on tokens for winning | Her line and the wiki's table are not the same | The table |
| Old School's Wrath altar | Did not exist | Omni-items open it too |

## Left out

- **Worlds for free players**: they had six altars, without chaos and nature. Here everyone plays all eight.
- **The window of the map table**: the same facts are told in a dialogue.
- **Distracting the eyes in the Abyss** with Runecrafting Guild items.
- **Death and blood talismans** are not sold by Elriss, as in 2008.

## Master runecrafter robes

They came in August 2011, for 15,000 tokens a part. The wiki page on them, of 2012, has the numbers: 5% more experience for all four parts, which was 2.5% until 26 September 2012. The last form before the Evolution of Combat is used. Their looks come from a cache of that month.

## Places

- The guild lies on an unused square of Old School's map (`1152,4992`, floor 2).
- The portal upstairs stands where it stood in 2008 (`3107,3160`, floor 1).

## Licence

Void is BSD 3-Clause; its notice is in `server/LICENSE`. 2009scape is AGPL-3.0: it was only read to check numbers, and nothing was copied.

## Nothing in the server was changed

Where the server had no hook, the plugin does it itself:

- It registers its map square with the server, as squares in unused places are not picked up.
- It gives worn items their type and weapon window as the server's own objects; the plugin cache leaves them as names.
- It shows *Enter* on the ruins to wearers of staffs and omni-items one tick after login or a change of clothes, as only tiaras are known there.
