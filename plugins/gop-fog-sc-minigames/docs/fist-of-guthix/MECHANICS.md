# Mechanics

Times are in ticks of 0.6 seconds. The letters are in [SOURCES.md](SOURCES.md). The numbers are in `server/src/fog/Data.js`, the calculations in `Rules.js`.

## Waiting

| Rule | Source |
| --- | --- |
| Talk to Fiara before you can enter | W11 |
| Pairs are made at random, not by level | W11 |
| 16 waiting: paired after 25 ticks. 8 waiting: after 100 ticks | N, D |
| 250 players at most | N |
| No food, potions, runes, essence, rune pouch or noted items, and room in the pack for the supplies | W11, D |
| Supplies: 5 bandages, 300 catalytic and 1,000 elemental runes, a tele-orb, for both rounds together | W11, D |

## The match

| Rule | Source |
| --- | --- |
| Two rounds of 1,000 ticks (10 minutes). Who is hunted first is random | W11, D |
| You start at stone dispensers far from each other | W11 |
| A round ends at 5,000 charge, when the hunted dies, or when time is up | W11 |
| If the hunter dies, they come back at least 20 tiles away and the round goes on | W11, D |
| Levels, hitpoints and prayer are full again at every round | W11 |
| Ammunition is not used up | W11 |
| You can only attack your own opponent, in multicombat | W11 |
| The hunted can't attack, and may only cast Vengeance, Cure Me and Dream | W11 |
| Binds work half as long on the hunted | W11 |
| No trading, dropping, alchemy or teleports | W11 |

## Charge

Every 5 ticks while you wield the stone, by your distance from the middle of the Fist:

| Tiles | under 4 | under 8 | under 18 | under 26 | under 34 | further |
| --- | --- | --- | --- | --- | --- | --- |
| Charge | 28 | 21 | 15 | 10 | 6 | 3 |

- Every sixth time it takes levels and hitpoints: 3 levels and 2 hitpoints at a charge of 28, 2 and 2 at 21, else 1 and 1. Levels don't go under half (D).
- The stone looks stronger with every 1,000 charge (C, D).
- Near the middle your run energy comes back faster (W11).

## Houses, portals and the tele-orb

| Rule | Source |
| --- | --- |
| Only the hunted can enter. Nobody sees or attacks them there, and they gather nothing | W11 |
| Entering takes a tenth of your hitpoints, and you lose 3 every 8 ticks | D |
| 34 ticks before you can enter one again | D; W11 says that there was a wait |
| The portal costs 20 charge. It goes to another house, or 1 in 10 times into the open | D |
| The tele-orb brings you to the middle, once | W11 |
| A bandage heals 15 hitpoints, and you can't attack for 3 ticks | D, W11; the 3 ticks from J |

## The result

| | Tokens | Source |
| --- | --- | --- |
| Winner | 1, and 1 for each 500 charge, and 1 for each 250 total levels, 25 at most | W11, D |
| Loser, or a tie | 1 | W11, J |
| Who forfeits | 0, and half for the next match | W11; the half from D |

- Rating: 10 up or down, and 1 more for each 500 between you, 20 at most. Forfeiting costs 20 (D; W11 says only that it goes by the difference).
- If the other leaves, you win with your charge; at least 500 if you were not hunted yet, or 150 more if you are hunted now (D).
- A scoreboard lists the last fifty games on the world since it started, as in 2008 (V, J). Below them it has your own rating.

## Reggie's shop

| Reward | Tokens | What it does | Source |
| --- | --- | --- | --- |
| Druidic mage hood, top, bottom | 100, 300, 200 | 15% of binds always hit | WI; the 15% is an estimate |
| Combat hood, top, bottom | 50, 150, 100 | 7.5% chance to save mind, chaos, death and blood runes | WI |
| Battle hood, top, bottom | 250, 1,500, 1,000 | 20% chance to save them | WI |
| Green, blue, red, black coif | 150, 200, 300, 500 | Ranged headgear | WI |
| Adamant spike and berserker shield | 50, 100 | Shields | WI |
| Rune spike and berserker shield | 200, 300 | Shields | WI |
| Gauntlets, bronze to dragon | 15 to 300 | Good gloves that wear out when you die somewhere dangerous | WI |
| Irit, avantoe, kwuarm, cadantine gloves | 75, 100, 200, 200 | Half of the grimy herbs that monsters drop become this one, 100 times | WI |
| Swordfish, shark gloves | 200 | 100 Fishing experience more for each, 1,000 times | WI |
| Dragon slayer gloves | 200 | On a Slayer task of dragons: 15% more Slayer experience, 10% more accuracy, special attacks cost a tenth less, 1,000 kills | WI |
| Air, water, earth runecrafting gloves | 75 | Twice the experience for 1,000 essence; in the Great Orb Project half of that on top of its own doubling | WI |

- Robes, coifs and shields go through the stages 100, 80, 60, 40, 20 and 0%. Battle robes: 100 casts a stage, combat robes 20, the others 700.
- Recharging costs a tenth of the price. Gauntlets have a price of their own.
- You can empty something to trade it.
- One pair of each kind of gloves at a time.
