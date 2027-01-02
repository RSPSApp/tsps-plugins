# Mechanics

Times are in ticks of 0.6 seconds. The letters are in [SOURCES.md](SOURCES.md). The numbers are in `server/src/sc/Data.js`, the calculations in `Rules.js`.

## Joining

| Rule | Source |
| --- | --- |
| No items, nothing worn, no followers | W11, D |
| 5 players in each team; the game starts 200 ticks after that | W11, D |
| You can't join the team with the higher levels | W, D |
| A game lasts 2,000 ticks (20 minutes). It ends a minute after the last clay | W11, D |
| Leaving early: no new game for 500 ticks (5 minutes). Darkan has 10 minutes | W11 |

## The island

| Rule | Source |
| --- | --- |
| 8 by 8 plots, blue's base in the south-west, red's in the north-east | D |
| 30% of the plots hold clay, 20% something in the way, and there are one or two kilns in each half | D |
| One plot of class 5 at least | D |
| A plot of clay has 60 pieces, and looks half empty from 30 | D, C |
| Rift: 40 Agility to jump. Wall: 60 Agility to climb | W11, D |
| Fog: nobody sees you in it. Altar: fills your prayer, and your Summoning points if the world has that skill | W11 |

## Clay

| Class | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| Level to gather, make or wear | 1 | 20 | 40 | 60 | 80 |
| Points for each piece gathered, and again when it is made into something | 15 | 30 | 45 | 60 | 75 |
| Ticks for a piece, before level and tool | 10 | 90 | 125 | 175 | 241 |
| What a tool of that class takes off | 20 | 51 | 65 | 101 | 151 |

- Your level comes off too; it is never faster than 2 ticks (D).
- Class 1 is picked up by hand as fragments (W11, D).
- Rocks use Mining, trees Woodcutting, pools Fishing and swarms Hunter (W11).

## The kiln

One clay makes one thing of its class. Arrows come by 15, runes by 15 for each class, clay deposit scrolls by the class (W11, D).

| Skill | Things | Source |
| --- | --- | --- |
| Smithing | Hatchet, pickaxe, helm, platelegs, platebody, dagger, scimitar, warhammer | W11, D |
| Crafting | Harpoon, net, coif, chaps, body, hat, robes, staff | W11, D |
| Fletching, Runecrafting | Bow and arrows, runes | W11, D |
| Cooking, Herblore, Construction | Food, potions, barriers | W11, D |

Nobody can attack you for 17 ticks after you open a kiln (W11 says that you are safe, D has the time).

## Scores

| | Points | Source |
| --- | --- | --- |
| Gathering and making | See above | W11, D |
| Putting something on a table of the base, less what you take out | 2 for each value of it: 30 for class 1 clay and up | W11, D |
| Damage | 5 for each | D |
| Winning | 10% more | W11, D |

Reward points: 1 for each 1,000 up to 19. From 20,000 it is 20, and one more at 22,000, 26,000, 34,000, 50,000, 82,000 and 146,000 (W11, D).

## Each other

| Rule | Source |
| --- | --- |
| A barrier takes 4 pieces. It has 4 hitpoints for each class and loses one every 64 ticks | W11, D |
| Your team goes through its gates, the others have to break it | W11 |
| A piece repairs it | W11, D |
| Behind your own barrier or in your base nobody can attack you | W11 |
| Pickpocketing goes by Thieving | W11, D |
| Who dies drops everything but the cape, and comes back at the nearest barrier of the team or the base. Protect Item keeps the most valuable thing | W11 |
| Food heals 4 for each class | W11, D |
| Potions have as many doses as their class | C |
| Clay familiars carry 1, 6, 12, 18 or 24 things and fight along. You command them with a click on them | W11 |
| No experience in the game, no trading, no teleports | W11 |
| The mystic in the base heals you and shows what clay is left | W11 |

## Rewards

| Reward | Points | Source |
| --- | --- | --- |
| Volatile tool, proto-tool | 20 | W11, WI |
| Morphic helm, weapon, legs, body | 24, 26, 28, 30 | W11, WI |
| Morphic shield | 200 | WI |
| Recharging: a tool or piece, a shield | 20, 200 | W11, WI |

- **Proto-tool**: you choose what it becomes, and can change it. It doubles the experience of its skill, from level 40, until it has given this much: pickaxe 7,000, hatchet 17,500, harpoon 11,750, net 2,500, knife 42,500, needle 21,950, hammer 32,062 (Smithing) or 25,375 (Construction) (WI).
- **Volatile tool**: chooses for itself, gives 1.2 times as much bonus, and turns back after each tenth of its charge (WI).
- **Equipment**: each piece gives 24,450 bonus experience while you fight, then it is empty. It can take the form for melee, ranged or magic. What you wear changes together (W11, WI).
- **Shield**: no experience. Hits wear it out, and its forms are against melee, ranged and magic. 65 Defence (WI).
- Equipment gives no double experience in Pest Control (W11).
