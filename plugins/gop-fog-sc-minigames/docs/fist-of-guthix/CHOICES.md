# Choices

What was decided where the sources differ or Old School needs something else.

## The entrance

In 2008 the way in was in level 7 Wilderness, and from 1 February 2011 in the Gamers' Grotto. Old School has neither, but its [dungeon under Ferox Enclave](https://oldschool.runescape.wiki/w/Ferox_Enclave_Dungeon) has the closed site of Fist of Guthix. That site is the lobby here, as the owner of this plugin asked, furnished as the lobby of 2008 was (map square 26, 87 of cache 527):

- The cave keeps its shape and walls. Its boulders, stalagmites, wrecked table and broken shelves go.
- The shop, the druids, 19 stacks of crates and the spears stand as they did in 2008, closer together: the cave is smaller. 2008 had 18 stacks.
- The floor is the ground and pebbles of 2008.
- The three scoreboards of 2008 stand along the southern wall, each in a bay of its own. Old School's cave has two bays left, eight tiles apart; the plugin makes the third one near Fiara, nine tiles on, as a copy of the one beside it.
- The banker with the bank on their back walks around, as in 2008 ([wiki](https://runescape.wiki/w/Banker_(Maximillian_Sackville))). Guides only say "near Fiara".
- Fiara stands in the bay in the north-east, beside the passageway. That is the alcove of 2008: Void and 2009scape both have them at `1714,5602`, with the passageway at `1719,5598`.
- The passageway is in the eastern wall, as in 2008. It is made of two pieces of Old School's own cave wall with the mouth of 2008 in it.

**The waiting room** is the hall of 2008 (map square 25, 87), 50 by 35 tiles, with its benches, punchbags and the entrance that nobody can open. It is a place of its own, on a square that Old School's map doesn't use. Everyone waits in the same hall; only the arena is made anew for each round.

The arena lies on unused squares of Old School's map, from `1152,5248`.

## The sources differ

| Subject | Found | Here |
| --- | --- | --- |
| A tie | W11: both lose rating and get 1 token | The same |
| Both gather 5,000 | W11, trivia: both lose 2 rating and get 3 tokens | Counts as any tie |
| Losing | W11 and J: 1 token "for good effort"; Darkan: only from 1,000 charge | 1 |
| Forfeiting | W11: fewer tokens "from the next game"; Darkan: three games | The next game |
| The last three seconds | Darkan counts down before the first round only, J before both | Before both |
| A bandage | J: you can't attack for 3 ticks | The same |
| Distances for the charge | J: up to 6, 12, 19, 26 and 33 tiles; Darkan: as in MECHANICS | Darkan |
| Damage in a house | J: 4 every 10 ticks; Darkan: 3 every 8; W11 (30 of ten times as many life points every 5 seconds) | 3 every 8, which is 4.8 seconds |
| Tokens of the winner, rating | J has formulas of its own | W11 and Darkan, which agree with each other |
| Players needed | 16 or 8 in the real waiting room | The same; admins can lower it with `::fog players` |

## What people say

The words are those of the original game (V). Two things differ: Fiara's tour of the cave is told where you stand, without the camera that flew over the arena, and recharging goes by using the worn thing on Reggie.

## Estimates

No source had these numbers:

- The chance of 15% of the druidic robes.
- How long druidic robes, coifs and shields last: 700 uses for each stage.
- Defence of the adamant shield (35), and how much partly worn things lose (about a third).

## Left out

- The staff of light's 50% chance to save runes together with battle robes, as Old School's staff of light is another item.
- Nettles with the gloves.
- Ratings in quick chat, and the high scores table. The scoreboard shows your own rating.

## Summoning

The plugin doesn't need Summoning. With it, you may bring a familiar, pouches and scrolls, as in 2008 (the rules about familiars are in the list of changes). Two things follow from the server and that plugin:

- Familiars of the Summoning plugin fight only in multicombat, and the arena is an area for one against one. So they come along, but don't attack there.
- Like you, a familiar can't be used against anyone but your opponent, and not while you hold the stone.

## Nothing in the server was changed

Where the server had no hook, the plugin does it itself:

- It registers its map squares with the server, as squares in unused places are not picked up.
- It gives worn items their type and weapon window as the server's own objects; the plugin cache leaves them as names, and someone who wears such an item could not log in.

## Licence

Darkan's code is AGPL-3.0. Nothing was copied from it: this plugin is written from scratch for another language and server. It was read for how the game behaves and for its numbers. Whoever publishes this should know that.
