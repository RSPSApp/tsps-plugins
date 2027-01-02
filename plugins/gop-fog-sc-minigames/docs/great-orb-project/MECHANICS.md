# Mechanics

Times are in ticks of 0.6 seconds. The letters are in [SOURCES.md](SOURCES.md). The numbers are in `server/src/gop/Data.js`, the calculations in `Rules.js`.

## Getting in

| Rule | Source |
| --- | --- |
| Level 50 Runecrafting and Rune Mysteries; without them the portal says why | W11, V |
| The portal stood upstairs in the Wizards' Tower in 2008 | W11, C |
| Leaving the guild puts you at `3106,3160`, on the side of the stairs with your back to the portal; entering puts you right before the portal in the guild, facing north, with your back to that one | Darkan (the tile in the tower), Void (both tiles and ways of facing) |
| Old School's own portal in the basement leads to Guardians of the Rift only, and this plugin leaves it alone | |
| Head, hand and two places in the pack must be free: a team hat, an attractor, a repeller and a barrier generator go there | V, W11 |
| Two to five players in a team; nobody can join the larger team | W11, V |
| The game starts 100 ticks after both teams have enough | V |

## A round

| When | What | Source |
| --- | --- | --- |
| 0 | The portal to the next altar opens | V |
| 25 | Three orbs of each colour appear | V, W11 |
| 75 | The portal closes and pulls in whoever is late | V |
| 225 | The round ends, two minutes after the orbs came | V, W11 |
| 227 | The barriers go | V |
| 235 | The next portal opens | V |

The altars: air, mind, water, earth, fire, body, chaos, nature (W11, V).

## Wands

| Runecrafting level, with robes | Tiles for each pulse | Tiles for each tick | Source |
| --- | --- | --- | --- |
| 1 | 2 | 1 | V, W11 |
| 66 | 3 | 1.5 | V, W11 |
| 83 | 4 | 2 | V, W11 |

- Runecrafter gloves, robe and skirt count as 2, 3 and 3 levels in the game (W11).
- Wands reach 7 tiles (V).
- You keep hold of your own orb; an orb of the others gets one pulse for each click (V, W11). Two of a team can pull at the same orb (W11).
- The last 50 ticks of a round, orbs don't answer to the other team (V, W11).
- An orb next to the altar is scored, and a new one appears somewhere else (V).

## Barriers

- One for each player, 7 ticks apart. It stands 2 ticks after the click. Not next to the altar or the way in (V).
- It stops orbs. Players can go through (W11, V).
- You always remove one of your own team; one of the others with a chance of 1 in 4 (V).

## Activity

1000 at most, and 30 less every 5 ticks. A pulse on your own orb gives 15, on one of the others 75, a barrier 100. At 250 you are warned, at 0 you are out (V).

## What a game pays

| | Each player | Source |
| --- | --- | --- |
| Pure essence after an altar | Own orbs less half of theirs, and 1 more | W11, V |
| Altar won, tied, lost | 100, 25, 10 tokens | W11, V |
| Most altars at the end, or as many | 200, 100 tokens | W11, V |
| An altar where you moved no orb | Nothing | W11 |
| Runecrafting during the game | Twice the experience | W11 |

Leaving early means a wait: 10 minutes at the first altar, going down evenly to 1 minute at the last (W11, V).

## The guild

- **Elriss** sells the rewards for tokens, 50 of a thing at a time (essence 100,000), and gives a little experience for each kind of talisman you show. Prices: W11, and 2009scape has the same; they are in `Rewards.js`.
- Tablets: guild 15, air 30, mind 32, water 34, earth 36, fire 37, body 38, cosmic 39, chaos 40, astral 41, nature 42, law 43, death 44, blood 45 tokens.
- **Talisman staffs**: use the runecrafting staff on an altar while you have its talisman. The staff then opens that altar, as a tiara does (W11).
- **Omni-talisman, omni-tiara and omni-staff** open every altar. Show Elriss all talismans for the first (W11).
- **Master runecrafter robes**, 15,000 tokens for each part: hat 0.8%, robe 1.6%, skirt 1.2%, boots 0.4% and 1% more for all four, on all Runecrafting experience, up to 700 for one action (page *Master runecrafter robes* of 2012).
- **Korvak** gives a medium pouch, sells the large (25,000 coins) and giant one (50,000), and repairs them for 9,000 and 12,000 coins (W11, V, S9).
- **The map table** tells where the altar of a talisman is (W11).
