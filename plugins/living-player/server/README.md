# Living Player

Characters that play the game for themselves. Each has its own goals, tastes and memory: it trains skills, does quests, fights, shops, uses the bank and the Grand Exchange, and decides what to do next. It sees what a player sees and clicks what a player clicks. Apart from a small starter set, nothing is given to it.

**This is a beta.** Try it on a test server first, and back up `server/data/saves` before you run it on a server people play on.

## What it aims for

- **A world that feels lived in.** Characters with their own plans, not bots in a row at one tree.
- **Fair play.** They walk, fail, die, run out of money and wait like anybody else. They get no hidden help and never touch another player's things.
- **You are in charge.** Nobody plays until you say so, and you decide how many there are and what they may do.
- **Light on the server.** Real players come first: run only as many as your server carries at full speed.

It is not finished, and it does not aim to pass for real people. The [limits](#limits) are below.

### What comes next

1. **As close to a real player as we can get:** whatever a player can do, they can do, with the same controls.
2. **More quests,** until all of them are finished from start to finish.
3. **A better panel,** so you see at a glance who is doing what, who is stuck and why.
4. **Bosses, raids, minigames, clue scrolls, more of Sailing,** and trading and talking with players.

There are no dates: how fast it goes depends on who [helps](#help-make-it-better).

## What you need

- TSPS with [Hub plan support](https://github.com/RSPSApp/tsps/pull/12111) (tested on `c6c236437f`) or newer. If you installed 0.1.1 on an older server, reinstall it after updating so the installer keeps the plan.
- The server's own **Bots** plugin switched on, as it is by default. It logs the characters in and out.
- Quest guidance is built into the TSPS Player SDK.

## Install

1. Open your server's **Plugins** panel and install **Living Player** from the Hub, or upload its ZIP.
2. Restart the server.
3. If you like buttons better than commands: in the game client, open **Configuration → Plugin hub** and install **Living Player Panel**. Only administrators and owners see its button.

## Start some

Installing adds a stopped **Living Players** template under **World**. No character plays until you start one. The commands are for owners and administrators only.

On the untouched template, `::living start` creates ten characters and `::living add 3` creates three. Both use your configured starter set, coins and name prefix. Starting directly from `::bots`, the server panel or the startup list uses the setup saved in the plan itself. Edit it there first if you want a different setup.

For a town from 0.1.0, the next `::living add` or `::living start` adds the activity switches without replacing the existing characters. Removing everyone and adding characters again restores the template switches.

| Command | What it does |
| --- | --- |
| `::living add 10` | Makes ten characters and logs them in at Lumbridge. They are saved, like players. |
| `::living remove 3` | Takes three away and logs them out. Their accounts stay saved, and play again when you add more. With nobody left, the bot plan goes too. |
| `::living stop` | Logs everyone out. They are kept. |
| `::living start` | Brings them back where they were. If you removed some, which of the saved ones come back may differ. |
| `::living status` | How many there are, how many are playing, and whether Quest Helper is missing (known once a character has asked for it) |

After a restart they wait for `::living start`. To have them log in with the server, add some first and put their plan in the server's `.env`:

```
BOT_PLANS_RUN=castle-wars,soul-wars,pest-control,last-man-standing,bounty-hunter,living-players:now
```

The first five are the server's own minigame bots, which come when players start those minigames. They run when there is no such line; with the line, only what it names runs, so leave out what you do not want.

The server starts that plan itself, without asking Living Player, so `maxCharacters` does not hold back how many log in. If the plan has more than that, the others log in and stand still, and still cost what a logged-in character costs. Before you lower the limit, run `::living remove` to match it. The same goes for starting the plan from `::bots` or the server panel.

To have no bots at all come by themselves, put `BOT_PLANS_RUN=` there, with nothing after it.

**Just to try it:** `::bot living_player 5` logs in five where you stand. They are not saved: when they log out, they are gone.

**For more control:** the characters are an ordinary bot plan called **Living Players**, which you can also see and change in `::bots` and in the server panel. What you change there stays when you use `::living`, which only changes how many there are. It leaves a plan alone that has that name and holds anything but saved Living Players. [living-players.json](plans/living-players.json) shows how to write one of your own.

## Settings

Change them in the server's Plugins panel, or in `world.json` under `pluginConfig` with `LivingPlayer:` in front of the name. They count after a restart. The Living Player Panel in the client shows how they stand:

| Setting | Name | Default | What it does |
| --- | --- | --- | --- |
| Most characters at once | `maxCharacters` | 100 | The most that play at once. `::living add` and `::living start` log in no more than this. |
| Starter set | `starterSet` | `basic` | What a new character finds in its bank, once: `basic` (coins, bronze, leather and wizard gear, arrows, runes, tools and food), `coins` or `none`. |
| Starter coins | `starterCoins` | 5,000 | The coins in the starter set |
| Name prefix | `namePrefix` | Living | What new names start with: 1 to 8 letters or digits, a letter first |
| Members content | `members` | on | Off: free-to-play content only |
| Quests | `quests` | on | They follow quest guides through the Player SDK. |
| Try unfinished quests | `unfinishedQuests` | off | They also try the quests they cannot finish yet, and may be stuck in one for hours. |
| Combat | `combat` | on | Off: they do not fight, and run from whatever attacks them. |
| Grand Exchange | `grandExchange` | on | They may buy and sell there. |
| Wilderness | `wilderness` | on | Off: they do not train, shop or fight there. A quest can still lead them in. |
| Each skill | `trainFishing`, `trainMining` and so on | on | Off: nobody trains that skill. They can still gain experience in it from a quest, or gather something a quest or another skill needs. |

Changes to the starter set and the name are for characters you add afterwards.

Each row of a plan can also set the script's own parameters. The useful ones:

| Parameter | Default | What it does |
| --- | --- | --- |
| `build` | `auto` | What the account plays for: `main`, `skiller`, `pure`, `completionist` and others |
| `activity` | `auto` | Hold it to one thing: `fishing`, `mining`, `combat`, `questing` and others |
| `priority` | `auto` | Prefer one thing, and do others when it cannot |
| `members` | on | Off: free-to-play content only |
| `activities` | `{}` | A plan can switch off individual activities. World restrictions always apply. Try unfinished quests is off in the world by default. |
| `remember` | on | Keep its character and memory on the account |

## How many can my server take?

The game moves in steps of 600 ms, called ticks. All work for all players and characters must fit in one. When it does not, the game slows down for everybody, so the second column is the one to watch: stay under about 300 ms and there is room for real players and busy moments.

Measured in December 2026 with new characters that chose for themselves what to do, on a shared 16-thread server with 4 threads for the game. Yours will differ, so start with 10 and work up.

| Characters | Work per tick (of 600 ms) | Game speed | Server memory after an hour |
| --- | --- | --- | --- |
| 1 | 7 to 9 ms | full | 1.5 GB (after 15 minutes) |
| 100 | 70 to 129 ms | full | 3.5 GB |
| 250 | 152 to 283 ms, up to 398 ms while the machine was busy with other work | full; 93% at the busiest | 5.4 GB |
| 500 | 290 to 396 ms | 91 to 100% | 6.5 GB |

These were measured with the server allowed up to 8 GB. It then keeps memory it no longer needs; the next part says how to stop that.

- **Up to 100** is a good choice for most servers: allow 6 GB of free memory, Quest Helper included.
- **Up to 250** needs a fast processor and 8 GB.
- **500** is the most we have tried. Allow 12 GB. Do not plan on it for a server with many players.

More than 100 also needs a higher `maxCharacters`.

### Memory settings

**The server.** For up to 200 characters, put this line in the file `server/.env` (make the file if it is not there) and restart:

```
NODE_OPTIONS=--max-old-space-size=3072
```

With it, 200 characters took 3.4 to 4.3 GB over six hours, where they had grown to 6.1 GB and more without it, at the same speed. Work per tick averaged 182 ms in the first hour, rose to 245 in the fifth and stayed there in the sixth. About 1.5% of the ticks took longer than 600 ms, mostly around 700 and never more than 1,100. Do not go lower. For more than 200 we have not measured a limit: use 4096 for 250, and 8192 for 500.

This works for `yarn start`. `yarn start:prod` sets 8192 itself and ignores the line; to change it there, edit the number in the `start:prod` line of `server/package.json`.

**Quest Helper** is a separate Java program beside the server. As it comes, it follows 128 characters' quests at a time and refuses the rest until a place is free. For more than 100 characters, put these in the `.env` in the main TSPS folder; we used them for 200:

```
QUEST_HELPER_MAX_SESSIONS=250
QUEST_HELPER_HEAP_MB=1280
```

**Restart at least once a day.** Quest Helper's memory keeps growing while it runs. With 200 characters and the lines above it took 1.7 GB after two and a half hours and 2.2 GB after six, and it was still growing by about 125 MB an hour. `QUEST_HELPER_HEAP_MB` does not stop that: it holds one part of the memory, and the growth is in another. At that pace it would take over 4 GB after a day, so with 200 characters restart twice a day if memory is short. A server restart clears it, and the characters go on where they were after `::living start`. When 200 of them log in at once, the game stands still for about 5 seconds. In the six hours after that it paused three more times, for 2 to 5 seconds.

## Limits

| Limit | How much | What happens there |
| --- | --- | --- |
| Characters at once | 100 as it comes; `maxCharacters` takes up to 1,200, but 500 is the most we have tried | The rest stand by |
| Quests followed at once | 128 as it comes, for the whole server | The rest do other things until a place is free |
| Quests they finish | 171 of 204 | The other 33 are left alone, unless you let them try |
| Longest run we have watched | 6 hours, 200 characters, after a restart | Longer is untested: restart at least once a day |
| Changing a setting | Counts after a restart of the server | Until then they go by the old one |
| Getting stuck | A few tries at the same thing | It writes down why, leaves it for a while and does something else |

### What it cannot do yet

- **Bosses, raids and minigames:** none are played.
- **Quests:** a community effort, and not finished. 171 of the 204 we track have been finished from start to finish. The other 33 are left alone unless you switch them on. Among them: Monkey Madness I and II, Desert Treasure I and II, Dragon Slayer II, Song of the Elves, While Guthix Sleeps and Heroes' Quest.
- **Sailing:** simple trips only; no combat at sea.
- **Player-killing:** they do not hunt or duel players.
- **Talking:** they do not hold conversations with players.
- Now and then one gets stuck for a while. It gives up after some tries and does something else.

## Help make it better

Quests and refinement are a community effort. When a character gets stuck, [open an issue](https://github.com/RSPSApp/tsps-plugins/issues) with what it was doing and where. Or repair it yourself: [AGENTS.md](AGENTS.md) has the goals, the limits, the rules and the way of working, for people and for coding agents.

## Credits and licence

By Budbomber. The code is under the BSD 2-Clause licence, as TSPS is.

- Facts about the game are by the [Old School RuneScape Wiki](https://oldschool.runescape.wiki) contributors, under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/). **This Wiki material is for non-commercial use only.** It is built into the plugin (`src/data`, and single values elsewhere), so this covers the plugin as you install it.
- Item and monster data come from [osrsreboxed-db](https://github.com/RSPSApp/osrsreboxed-db).
- Quest steps come from [Quest Helper](https://github.com/Zoinkwiz/quest-helper) by Zoinkwiz (BSD 2-Clause), which runs on your server and is not part of this download.
