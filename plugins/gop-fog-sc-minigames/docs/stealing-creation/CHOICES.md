# Choices

What was decided where the sources differ or Old School needs something else.

## Places

- In 2008 the camp was in the Wilderness, and from 1 February 2011 in the Gamers' Grotto. Old School has neither, but its [dungeon under Ferox Enclave](https://oldschool.runescape.wiki/w/Ferox_Enclave_Dungeon) has the camp in ruins: two broken pens, a broken hut, the tent and the crates. That is the camp here, mended, as the owner of this plugin asked.
- The camp keeps the order of the original: a way with torches on both sides leads from the entrance between the pens of the two teams, which face each other, to the portal, with a hut beside it. In 2008 one walked north, here south, so all of it is turned half round: blue is on the left of who walks to the portal, red on the right.
- Old School's ruins are not in that order. Red's pen, the portal and the hut with beds stand on ruins of theirs (the ruined platform has its step on this side too). Blue's pen does not: its ruin lies on the ledge, another level, and is the mystics' yard for stores now, with a piece of the palisade that stood around the whole camp.
- The original has two pens for each team, and both huts beside the portal. There is room for one pen each and one hut.
- The platform with crates is the portal again that brings players back, with its steps, skulls and torches. The hut of the reward shop stands east of it, where the wiki puts it; the tent that Old School has there is gone.
- A bank deposit box stands near the portal, as in 2008.
- Besides the head mystic and the rewards mystic, four mystics walk the camp, as in the original. The one with **Teleport** sends you to the place where you would respawn.
- The ground is that of 2008: brown dirt with grey paths between the portal, the pens and the huts. The cave is smaller and has two levels, so the paths follow its stairs.
- The boulders and stalagmites go, and most of the rubble. The cave keeps its shape and walls.
- The plots that the island is made of lie on an unused square of Old School's map (`1152,5760`).

## The sources differ

| Subject | Found | Here |
| --- | --- | --- |
| Size of the island | W11: it varied; Darkan: always 8 by 8 | 8 by 8 |
| Repairing a barrier | W11: with a piece of its own class; Darkan: also a higher one | Its own class or higher |
| Points for the base | W11: 30 to 60 for each class; Tip.It: 15 and 30 | W11 and Darkan |
| The sacred clay bow | One wiki page has the numbers of a yew longbow, another of a yew shortbow | Longbow |
| Taking from the base | | Only with a score above 0, so that nobody can empty it on arrival (D) |
| Magic potion | Since 7 December 2010 5 levels; Old School's gives 4 | 4, as every potion here works like Old School's of the same name |
| Leaving and losing the connection | | Both count as leaving |

## What people say

The words are those of the original game (V). Changed, because the camp or this plugin differs:

- Lines on where things are: the window of the game is in the upper left corner, and the reward shop is the hut east of the portal.
- Raw clay that you hand in counts 30 to 150 for each class, as in our scoring (W11, D); the original line says 15 to 75.
- The lines about the pens for clans are left out, as those pens are.
- An altar gives back Prayer, and Summoning only if that skill is there.

## Estimates

No source had these numbers:

- Hitpoints and hits of the clay familiars.
- How many hits a shield takes (6,000).
- Armour of class 1 to 5 for ranged, worked out from the others.
- Which pen is which colour.
- A game stops when nobody is left in one of the teams. The other team wins, whatever the scores are.

## Left out

- Pens where a clan plays against another.
- Armour that takes off a part of each hit: Old School has no such thing.
- The different colours of the three shields: they were textures that Old School can't draw.

## Summoning

This game has familiars of its own, and **doesn't need the Summoning plugin**. You make a pouch at the kiln, use it, and get a clay familiar that is an NPC of this plugin. Its orders are on the familiar itself: store, take, send the load to the base with a scroll, send away. So no orb and no Summoning window are needed.

If the Summoning plugin is there, the two find each other by events (`server/src/Summon.js`):

| | Without Summoning | With Summoning |
| --- | --- | --- |
| Making a pouch of class 1 to 5 | Anyone | Level 1, 20, 40, 60, 80 |
| Calling the familiar | Free | As many points as that level |
| Orders | Click on the familiar | Also the Summoning orb: call, details, store, take, cast, dismiss |
| Altar | Prayer | Also Summoning points |
| Summoning potion | Heals the familiar | Also gives points |
| Going in with a familiar | | Refused, as in 2008 |

The levels are those of every other thing made of that class (D). The points are an estimate: no source gives them.

## The tools

Sacred pickaxes, hatchets and harpoons work like those of adamant when you carry no ordinary one. For the **hammer, fletching knife and needle** you also need the ordinary tool in your pack: Old School's recipes look for that exact item, and the server has no hook to offer another one. The hammer gives its Smithing bonus at an anvil.

Another plugin can refuse the double experience of the equipment somewhere with the event `stealing-creation:double-experience` (`{ player, allowed }`).

## Nothing in the server was changed

Where the server had no hook, the plugin does it itself:

- It registers its map squares with the server, as squares in unused places are not picked up.
- It offers its square with the plots to the server while an island copies it, as private areas read only the cache. It also sends the square to each player before they go in.
- It keeps random events away from who waits or plays. What such an event sends after somebody is no follower at the stile.
- It gives worn items their type and weapon window as the server's own objects; the plugin cache leaves them as names, and someone who wears such an item could not log in.

## Licence

Darkan's code is GPL-3.0 and AGPL-3.0. Nothing was copied from it: this plugin is written from scratch for another language and server. But its numbers and the way the island is filled follow Darkan closely. Whoever publishes this should know that.
