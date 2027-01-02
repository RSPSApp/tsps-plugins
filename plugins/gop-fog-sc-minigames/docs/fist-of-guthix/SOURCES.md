# Sources

The letters are used in the other two files.

| | Source | Used for |
| --- | --- | --- |
| **D** | [Darkan server](https://gitlab.com/darkanrs/server), package `fistofguthix` (AGPL-3.0, read at commit `836da83`) | How a match runs, and most of its numbers |
| **W11** | RuneScape Wiki, [*Fist of Guthix* before the Evolution of Combat](https://runescape.wiki/w/Fist_of_Guthix?oldid=4457083) | Rules, prices, what the rewards do |
| **WI** | RuneScape Wiki, pages of the rewards from that time, listed below | Numbers of the rewards |
| **W** | [RuneScape Wiki today](https://runescape.wiki/w/Fist_of_Guthix) | The list of changes, with dates |
| **T** | Tip.It guides, at `https://www.tip.it/runescape/pages/view/<name>.htm` | Checking rules and rewards |
| **Z** | [Zybez news of 2008](https://zybezrunescape.blogspot.com/2008) | What was new at the release |
| **N** | Jagex's own news *Fist of Guthix*, *The Wilderness and Free Trade Return!* and *Fist of Guthix - Centralised Toggles*, copied on the RuneScape Wiki (`Update:`) | Release, place, waiting room |
| **S9** | [2009scape](https://gitlab.com/2009scape/2009scape) (AGPL-3.0, read at commit `76081c3`): only the gloves, no game | Checking how long gloves last: 100 herbs, and 1,000 for the others |
| **V** | [Void](https://github.com/GregHib/void) (BSD-3-Clause), the dialogue files of its Fist of Guthix | What everybody says, word for word as in the original game |
| **J** | `FistOfGuthix.java`, a private server's version, from the Discord user "Melon". The owner of this plugin is allowed to use it | Checking D; which effect belongs to what |
| **C** | [OpenRS2 archive](https://archive.openrs2.org/) | Models, animations, graphics and the maps |

Pages for WI, as `https://runescape.wiki/w/?oldid=<number>`: Battle hood 4410818, top 4410819, bottom 4410820; Combat robes 4438842, top 4350277; Druidic mage hood 4264095, robes 4264086, top 4264096; gloves: irit 4363219, avantoe 4361458, kwuarm 4363460, cadantine 4361942, shark 4433986, swordfish 4450210, dragon slayer 4447978, air 4394279, water 4402650, earth 4433165; shields: adamant berserker 4350273, adamant spike 4317886, rune spike 4416882, rune berserker 4432976; gauntlets: bronze 4330048, iron 4106698, steel 4106699, black 4106700, mithril 4350301, adamant 4350298, rune 4273881, dragon 4194750; coifs: green 4252305, blue 4106678, red 4106665, black 4426325; Fiara 4422391, Reggie 4163399.

web.archive.org, RuneHQ, Fandom and the 2009scape wiki could not be opened while this was made.

## Changes before the Evolution of Combat

All changes that the wiki lists up to 20 November 2012.

| Date | Change | Here |
| --- | --- | --- |
| 9 Apr 2008 | Released, entrance in the Wilderness | The site is under Ferox Enclave, see CHOICES |
| 11 Jun 2008 | Iron and steel gauntlets swap colours | Yes |
| 15 Oct 2008 | Gloves pick nettles; fishing gloves work in Piscatoris | Fishing gloves work everywhere; nettles not |
| 10 Feb 2009 | You can't attack familiars with the stone in your hand | Yes: you attack nothing with it |
| 21 Apr, 19 May, 9 Jun, 18 Aug 2009 | Repairs to messages and chat | The later texts |
| 2 Sep 2009 | Repairs to worn rewards | Does not apply |
| 3 Dec 2009 | Recharging costs less | Yes: the later prices |
| 15 Jun 2010 | No two winners | Yes |
| 1 Sep, 7 Sep, 6 Oct 2010 | Looks of the cave | The looks of 2008 |
| 24 Nov 2010 | A question before you drop the runes | You can't drop them at all |
| 1 Feb 2011 | Entrance to the Gamers' Grotto | See CHOICES |
| 14 Jun 2011 | Repairs to ratings in quick chat | Does not apply |
| 19 Jun 2012 | The shop shows the right price of a druidic mage bottom | Yes |
| 26 Sep 2012 | No dominion markers | Does not apply |

## Assets

| | OpenRS2 cache |
| --- | --- |
| The arena | [527](https://archive.openrs2.org/caches/runescape/527), build 493, 11 April 2008: two days after the release |
| Items, objects, Fiara and their looks | [737](https://archive.openrs2.org/caches/runescape/737), build 521, November 2008 |
| Animations and graphics | [758](https://archive.openrs2.org/caches/runescape/758), build 508, August 2008 |
| The lobby | Old School's own cave under Ferox Enclave, with the things and ground of square 26, 87 of cache 527 |
| The waiting room | Cache 527, square 25, 87 |
| The druids and Reggie | Old School's own models in their colours, see [LOOKS](../LOOKS.md) |

Which animation belongs to which effect was read from cache 758 and from J, which agree: animation 9012 holds the tele-orb (item 12855), and the lengths of the pairs match.

The stance of someone who holds the stone is animations 8997 to 9004 of cache 758 (stand, turn, walk and run), as the item settings of [2009scape](https://gitlab.com/2009scape/2009scape) name them. The plugin sets them while the stone is worn and takes them off after.

| | Out | In |
| --- | --- | --- |
| Tele-orb | Animation 9012, effect 1589 | 9013, 1590 |
| Portal in a house | 9016, 1591 | 9018, 1592 |

Charge is effect 1584, its drain 1583, the winner 1586 with animation 8996, the loser 1585.
