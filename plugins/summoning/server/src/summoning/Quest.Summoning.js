"use strict";

// Wolf Whistle, the quest that teaches the skill: the steps, lines and rewards of 2009 (read from 2009scape; the code is this plugin's
// own). It is played in, above and under Pikkupstix's house, which map.json puts back in Taverley.

const { number, summoning, animation, graphic } = require("./Data.Summoning.js");
const Familiars = require("./Familiars.Summoning.js");
const { npc, me, note, run, start: talk } = require("../Talk.js");

const NAME = "Wolf Whistle", KEY = "wolf_whistle", ATTRIBUTE = "summoning:wolf-whistle", VARP = 7961;
/**
 * look: go and see what is upstairs. seen: tell Pikkupstix. started: bring wolf bones. taught: make the pouch and the scrolls.
 * ready: go up with them. scared: it is gone. The first two came later and are saved as `started` with RABBIT beside it, so that who
 * was already in the quest goes on where they were.
 */
const STAGE = { look: 0.3, seen: 0.6, started: 1, taught: 2, ready: 3, scared: 4, done: 5 };
const RABBIT = "summoning:wolf-whistle-rabbit", RABBIT_STAGE = [STAGE.started, STAGE.look, STAGE.seen];
/** The game's script that draws the quest list, with the parts of the list. By itself it only runs for the progress of the game's own quests. */
const DRAW_LIST = 1340, LIST = [2, 4, 6, 5, 7].map((component) => 399 << 16 | component);
const XP = 276, CHARMS = 275;
const WOLF_BONES = 2859, BONES = 2, SHARDS = 7;
const PIKKUPSTIX = number("summoning:pikkupstix"), WOLPERTINGER = number("summoning:giant-wolpertinger");
const EMPTY = number("summoning:pouch"), SPIRIT_SHARDS = number("summoning:spirit-shards"), GOLD = number("summoning:gold-charm"), TRAPDOOR_KEY = number("summoning:trapdoor-key");
const POUCH = number("summoning:spirit-wolf-pouch"), HOWL = number("summoning:howl-scroll");
/** The wolpertinger's corner of the room, where it steps to, and how near the wolf has to be. */
const LAIR = { x: 2921, y: 3444, z: 1 }, NEARER = [2922, 3443], NEAR = 10;
/** The way the game shows an angry face. */
const ANGRY = 614;
const COWER = 2836;

let api = null, core = null, quest = null, gain = null;
const beasts = new Map();
/** Players who watch a scene: they can't walk or close the talk that carries it. */
const held = new Set();

const has = (player, item, amount = 1) => player.getInventory().getAmount(item) >= amount;
/** What is saved for a stage, as [the quest's number, RABBIT], and the stage for what was saved. */
const toSaved = (value) => RABBIT_STAGE.indexOf(value) > 0 ? [STAGE.started, RABBIT_STAGE.indexOf(value)] : [value, 0];
const fromSaved = (saved, rabbit) => saved === STAGE.started ? RABBIT_STAGE[rabbit || 0] : saved;
const stage = (player) => fromSaved(quest.getStage(player), player.getAttribute(RABBIT));
function setStage(player, value) {
  const [saved, rabbit] = toSaved(value);
  player.setAttribute(RABBIT, rabbit);
  quest.setStage(player, saved);
}
/** Who already had the skill keeps it; anyone else learns it in the quest. */
const knows = (player) => !quest || stage(player) >= STAGE.taught || player.getSkillManager().getExperience(summoning(core)) > 0;
/** The trapdoor's key is part of the quest only until the pouch and the scrolls are made. */
const mayUseCellar = (player) => stage(player) >= STAGE.ready || stage(player) !== STAGE.taught && knows(player);
const LOCKED = "You need to start the Wolf Whistle quest to use Summoning. Speak to Pikkupstix in Taverley.";

/**
 * Gives what is missing to make a pouch to summon and one to make scrolls of. The bones are for the player to find. False when
 * there is no room.
 */
function supply(player) {
  const inventory = player.getInventory(), pouches = Math.max(0, 2 - inventory.getAmount(POUCH) - (has(player, HOWL) ? 1 : 0));
  const wanted = [[GOLD, pouches], [EMPTY, pouches], [SPIRIT_SHARDS, SHARDS * pouches], [TRAPDOOR_KEY, stage(player) > STAGE.taught || player.getAttribute("summoning:trapdoor") ? 0 : 1]];
  const missing = wanted.filter(([item, amount]) => inventory.getAmount(item) < amount);
  if (inventory.getFreeSlots() < missing.length) return false;
  for (const [item, amount] of missing) inventory.adds(item, amount - inventory.getAmount(item));
  return true;
}

function clear(player) {
  const beast = beasts.get(player);
  beasts.delete(player);
  if (beast?.isRegistered() && !core.World.getRemoveNPCQueue().includes(beast)) core.World.getRemoveNPCQueue().push(beast);
}

function release(player) {
  clear(player);
  const beast = api.spawnNpc({ id: WOLPERTINGER, ...LAIR, owner: player, ownerOnly: true, wanderRadius: 0 });
  beast.setFlag("combat:no-retaliate");
  beasts.set(player, beast);
  return beast;
}

// ---- The talks with Pikkupstix ----

const lad = (player) => player.getAppearance?.()?.isMale?.() === false ? "girl" : "boy";

const meeting = (player) => [
  npc("You there! What are you doing here, as if I didn't have enough troubles?"),
  me("I'm just a passing adventurer. Who are you?"),
  npc(`Who am I? My dear ${lad(player)}, I just so happen to be one of the most important druids in this village!`),
  me("Wow, I don't meet that many celebrities."),
  me("What do you do here?"),
  npc("Well, firstly, I-"),
  note("There is a loud crash from upstairs, followed by the tinkling of broken glass."),
  npc("Confound you, lapine menace!", ANGRY),
  me("What was that?"),
  npc("That was the sound of my carefully arranged room being destroyed by a fluffy typhoon of wickedness!"),
  me("What?"),
  me("Wait, I'm good with monsters. Do you want me to go kill it for you?"),
  npc("Well, yes, but it's a little more complicated than that."),
  me("How complicated can it be?"),
  note("A resounding crash comes from upstairs."),
  npc("Complicated enough for me to waste time explaining it to you."),
  npc("Tell me, have you ever heard of Summoning?"),
  me("Not really."),
  npc("Well, some of the concepts I am about to discuss might go over your head, so I'll stick to the basics."),
  note("There is a series of loud crunches from upstairs."),
  npc("Gah! That better not be my wardrobe!", ANGRY),
  npc("Summoners are able to call upon animal familiars for a number of uses. These familiars can help the summoner practice their skills, fight on the battlefield, or offer any number of other benefits."),
  npc("Beneath this house is a monument - an obelisk - that allows us druids to trap this Summoning power."),
  note("A loud gnawing begins upstairs."),
  npc("I chased it upstairs, but I didn't have the necessary Summoning pouch to banish it."),
  npc("I sent my assistant, Stikklebrix, out to bring me what I needed, but he has not returned."),
  npc("If I leave this house, it will come down here, potentially even getting to the obelisk. If that happens, it could call another familiar through and multiply."),
  note("The gnawing stops. There is a crash."),
  me("How fast can it multiply?"),
  npc("Like a rabbit, because it is-"),
  me("A rabbit!"),
  npc("Well yes, rabbit-like, but-"),
  me("Oh, don't worry, I'll deal with this myself. One rabbit stew coming right up."),
  npc("Very well, young fool. You go see how well you do against it.", ANGRY),
  run(() => {
    setStage(player, STAGE.look);
    player.sendMessage(require("../Game.js").main().quests.questStartMessage(player, NAME));
    player.getPacketSender().sendInterfaceRemoval();
  }),
];

const SEEN = [
  me("The teeth!"),
  npc("So, you finally saw what you're against, eh? Not as harmless as you assumed, I take it?"),
  me("Horns! Teeth!"),
  npc("Are you prepared to treat this situation with the gravity it deserves, now?"),
  me("What IS it?"),
  npc("A wolpertinger, and a pretty big one at that."),
  npc("They are spirits that tend to be on the energetic and destructive side when they manifest here, but are a little less violent on the spiritual plane."),
  me("So, what can be done about it? Can't you banish it?"),
  npc("Well, I could, but in order to do so, I'd need a spirit wolf pouch."),
  npc("Wolpertingers are generally afraid of wolves; that's the rabbity-side of them. A spirit wolf will scare it and banish it."),
  npc("The problem is that I don't have any of the necessary spirit wolf pouches, and the only thing keeping the giant wolpertinger upstairs is my presence. If I were to leave, it would amble downstairs to bring more of its kind through, as I said before."),
  me("Well, what if I were to bring you the elements you needed? Would that work?"),
  npc("Not really; I would need to go down to the obelisk in my cellar and use the necessary ingredients to make a spirit wolf pouch and some Howl scrolls, but it may slip out of the front door."),
  npc("You could infuse the pouch yourself, though. Would you like to learn the secrets of Summoning? I can sense the spark within you, urging you to master the art."),
  me("Certainly!"),
  npc("That's wonderful!"),
  me("What do you need me to bring?"),
  npc("You need to bring two lots of wolf bones. I can provide the other items you will need."),
  me("I'll get right on it."),
];

const TEACH = [
  npc("Here are the pouches, spirit shards and charms you will need to make the spirit wolf pouch and Howl scrolls. This key is to the trapdoor over there, which leads to the obelisk."),
  me("What are these things?"),
  npc("Well, the wolf bones, spirit shards and gold charms are all ingredients to go into the pouch."),
  npc("The wolf bones give a solidity to the spirit, the charm attracts the type of familiar that you desire - in this case a gold charm - and the shards are the spirit's focus."),
  npc("You will first need to make two Summoning pouches: one that can be used to summon the spirit wolf, and another to tear open at the obelisk, creating some Howl scrolls. These Howl scrolls will help make the spirit wolf perform a fear-inducing Howl special move."),
  me("Okay, I think I understood that. So, how do I get the obelisk to work?"),
  npc("Well, you stand before the obelisk with the charms, pouches, shards and bones necessary to complete two Summoning pouches. You should then 'use' your empty pouch on the obelisk. Your ingredients will be added to the pouch, mixing with the spirits of a familiar to create a spirit wolf pouch."),
  npc("Creating a scroll is a similar process. By using a Summoning pouch on an obelisk and breaking it open, you are allowing the spirit energy to transform into a different form - some scrolls."),
  npc("Once you have a spirit wolf pouch and some Howl scrolls, you can come upstairs to see me, to find out what must be done with the giant wolpertinger."),
  me("It all sounds simple enough."),
];

const BRIEFING = [
  me("Here is the pouch and scroll."),
  npc("Wonderful! Now, all you have to do is go upstairs and summon the spirit wolf, then the Howl effect."),
  me("That's it?"),
  npc("It's that simple. The spirit wolf will, when you use the Howl scroll, chase away the giant wolpertinger and then disappear. Under normal circumstances, the spirit wolf would follow you around, defend you in combat and often lend you its powers."),
  me("What sort of powers?"),
  npc("Well, for a start, it has the ability to perform a Summoning scroll that forces the opponents to flee. That is what it will use on the giant wolpertinger, with the difference being that the giant wolpertinger will be so scared that it will retreat to its spiritual plane, rather than face the spirit wolf."),
  me("Great! So, how will I make it perform that Summoning scroll?"),
  npc("All you need to do is use the special move button in your Summoning interface, and aim it at the giant wolpertinger, once the spirit wolf has been summoned. The spirit wolf will then perform its special ability."),
  me("What a relief!"),
  npc("Well, I think that I have talked enough. Now you have to put it into practice."),
  me("Wish me luck!"),
];

const drained = (player) => [
  npc("So, how did it go?"),
  me("The spirit wolf scared it away!"),
  npc(`My dear ${lad(player)}, you've done it!`),
  npc("I just hope the damage to my room isn't too bad."),
  me("All in a day's..."),
  me("Woah, I feel a little dizzy."),
  npc("Well, that Summoning was a drain on your rather untrained reserves."),
  npc("Go downstairs to the obelisk, as it will renew your energy."),
  npc("You should do that immediately - you'll be cut off from Summoning while you have no Summoning skill points remaining."),
  me("Woooooah..."),
  npc(`You really need to renew your Summoning skill points at the obelisk, ${player.getUsername()}.`),
];

const refreshed = (player) => [
  npc("Feeling refreshed?"),
  me("Yeah, that does feel a lot better!"),
  me("Won't my energy renew on its own?"),
  npc("Not really. Your Summoning skill points need to be renewed at the obelisks or mini obelisks scattered around the world, while your special move bar will recharge slowly over time."),
  npc("The special move bar is like your special attack bar, not only because it is useful when attacking, but because it recharges slowly over time."),
  npc("To help you on your way, I can tell you that I know of two other obelisks you can use."),
  npc("One is guarded by the ogres in Gu'Tanoth, and the other is on the coast near Brimhaven. There will be others, however."),
  me("Thanks for the information."),
  npc(`My dear ${lad(player)}, it was nothing.`),
  npc("Well, from your actions, you have proved yourself worthy to learn the secrets of Summoning."),
  npc("Speak to me on the subject if you wish to learn more about it. In the meantime, I will use my power to grant you access to the skill."),
  npc("Here is a little something to help you start your Summoning training."),
  me("Thanks!"),
  run(() => quest.complete(player)),
];

const NO_ROOM = npc("You have your hands full. Make some room in your pack and speak to me again.");

/** The quest's part of a talk with Pikkupstix. False when he has only his everyday things to say. */
function talkTo(player, asked = false) {
  const say = (...steps) => talk(api, player, PIKKUPSTIX, steps), now = stage(player);
  if (now >= STAGE.done || !now && !asked && knows(player)) return false;
  if (!now) say(...meeting(player));
  else if (now === STAGE.look) say(npc("Have you met the monster upstairs?"), me("No, not yet."), npc("What are you waiting for? I need to get that monster out of my room."), me("Sorry, I'll go right now."));
  else if (now === STAGE.seen) say(...SEEN, run(() => {
    setStage(player, STAGE.started);
    player.getPacketSender().sendInterfaceRemoval();
  }));
  else if (now === STAGE.started) {
    if (!has(player, WOLF_BONES, BONES)) say(npc("You need to bring two lots of wolf bones. I can provide the other items you will need."));
    else say(me("I have the wolf bones right here."), npc(`Splendid, dear ${lad(player)}.`), run(() => {
      if (!supply(player)) return say(NO_ROOM);
      setStage(player, STAGE.taught);
      say(...TEACH);
    }));
  } else if (now === STAGE.taught) {
    if (has(player, POUCH) && has(player, HOWL)) say(...BRIEFING, run(() => {
      setStage(player, STAGE.ready);
      player.getPacketSender().sendInterfaceRemoval();
    }));
    else say(supply(player) ? npc("You need to bring me a wolf pouch and a howl scroll.") : NO_ROOM);
  } else if (now === STAGE.ready) say(supply(player) ? npc("Hurry up! Go remove the wolpertinger at last!") : NO_ROOM);
  else {
    const skills = player.getSkillManager(), skill = summoning(core);
    say(...(skills.getCurrentLevel(skill) < skills.getMaxLevel(skill) ? drained : refreshed)(player));
  }
  return true;
}

// ---- The room upstairs ----

/** Ends the scene: the player can move again and looks through their own eyes. */
function letGo(player) {
  if (!held.delete(player)) return;
  player.getMovementQueue().reset().setBlockMovement(false);
  player.getPacketSender().sendCameraReset();
}
function hold(player) {
  held.add(player);
  player.getMovementQueue().reset().setBlockMovement(true);
}
/** The rates the server's own quest scenes cut with. */
const AT_ONCE = { rate: 232, rate2: 232 };
const look = (player, [x, y, height], [toX, toY, toHeight]) =>
  player.getPacketSender().sendCameraMoveTo(x, y, height, AT_ONCE).sendCameraLookAt(toX, toY, toHeight, AT_ONCE);
/** From the far wall to the player, and from behind the player to the beast. */
const AT_PLAYER = [[2922, 3441, 420], [2926, 3442, 120]], AT_BEAST = [[2927, 3441, 560], [2922, 3445, 60]];
const shout = (player, text) => player.forceChat(text);

/** Runs what comes next in a scene, unless the player or the beast has gone. */
function next(player, beast, ticks, action) {
  Familiars.later(ticks, () => {
    if (player.isRegistered?.() !== false && beasts.get(player) === beast) action();
    else letGo(player);
  });
}

function firstSight(player) {
  const beast = release(player), say = (...steps) => talk(api, player, PIKKUPSTIX, steps);
  hold(player);
  next(player, beast, 1, () => {
    look(player, ...AT_PLAYER);
    say(me("Come on then, little fluffy..."), run(() => {
      player.getPacketSender().sendInterfaceRemoval();
      player.setPositionToFace(beast.getLocation());
      next(player, beast, 3, () => say(me("Gigantic..."), me("scary-looking..."), me("razor-fanged..."), me("bunny..."), run(() => {
        player.getPacketSender().sendInterfaceRemoval();
        look(player, ...AT_BEAST);
        next(player, beast, 2, () => beast.forceChat("Mrooowr?"));
        next(player, beast, 5, () => say(me("What is that thing?"), me("Maybe, if I leave quietly, it won't notice me."), run(() => {
          player.getPacketSender().sendInterfaceRemoval();
          noticed(player, beast, say);
        })));
      })));
    }));
  });
}
function noticed(player, beast, say) {
  next(player, beast, 1, () => beast.getMovementQueue().addCheckpoint(new core.Location(...NEARER, 1)));
  next(player, beast, 3, () => {
    beast.setPositionToFace(player.getLocation());
    beast.performGraphic(new core.Graphic(graphic(1522)));
  });
  next(player, beast, 4, () => beast.forceChat("Raaaarw!"));
  next(player, beast, 7, () => {
    look(player, ...AT_PLAYER);
    say(note("A chilling, unnatural fear envelops you!"), run(() => {
      player.performAnimation(new core.Animation(COWER));
      shout(player, "It's coming to get me!");
    }), me("It's coming to get me!"), run(() => {
      player.getPacketSender().sendInterfaceRemoval();
      setStage(player, STAGE.seen);
      flee(player);
    }));
  });
}
function flee(player) {
  const { GROUND, CLIMB_DOWN } = require("./House.Summoning.js");
  player.performAnimation(new core.Animation(CLIMB_DOWN));
  Familiars.later(1, () => {
    if (player.isRegistered?.() !== false) player.moveTo(new core.Location(...GROUND));
    clear(player);
    letGo(player);
  });
}

function secondVisit(player) {
  const beast = release(player), say = (...steps) => talk(api, player, PIKKUPSTIX, steps);
  hold(player);
  next(player, beast, 1, () => {
    look(player, ...AT_PLAYER);
    say(me("Mustn't look round, bunny will eat me. Mustn't look round, bunny will eat me. Mustn't look round, bunny will eat me."),
      me("Okay, I have the spirit wolf pouch, so it can't hurt me..."), me("...I hope."),
      run(() => look(player, ...AT_BEAST)), me("Oh, good. It's too busy gnawing to notice me."),
      run(() => {
        beast.setPositionToFace(player.getLocation());
        beast.forceChat("Raaaarw!");
      }), me("I spoke too soon!"), me("I'll use the spirit wolf pouch. I hope this works."),
      // From here the player summons the wolf, or climbs down again.
      run(() => {
        player.getPacketSender().sendInterfaceRemoval();
        letGo(player);
      }));
  });
}

const facing = (player) => {
  const beast = beasts.get(player);
  return beast?.isRegistered() && stage(player) === STAGE.ready && beast.getLocation().isWithinDistance(player.getLocation(), NEAR) ? beast : null;
};

/** The wolf has come: it howls at once, as it did in 2009. */
function summoned(player) {
  const beast = facing(player), wolf = Familiars.of(player);
  if (!beast || wolf?.row.special.kind !== "howl") return;
  hold(player);
  look(player, ...AT_BEAST);
  next(player, beast, 1, () => wolf.npc.forceChat("Grrrrrrrrrrrrrrrr..."));
  next(player, beast, 2, () => beast.forceChat("Whiiiiiine!"));
  next(player, beast, 4, () => talk(api, player, PIKKUPSTIX, [me("Get that thing!"), run(() => {
    player.getPacketSender().sendInterfaceRemoval();
    const scrolls = player.getInventory().getAmount(HOWL);
    require("./Specials.Summoning.js").cast(player, gain);
    // Without a scroll there is no howl; the player can go and get one.
    if (player.getInventory().getAmount(HOWL) === scrolls && !beast.howledAt) letGo(player);
  })]));
}

/** The Howl that ends it: the wolf and the beast near each other. */
function onSpecial(request) {
  const { player, familiar } = request, beast = facing(player);
  if (request.done || familiar.row.special.kind !== "howl" || !beast || beast.howledAt) return;
  request.done = beast.howledAt = true;
  hold(player);
  look(player, ...AT_BEAST);
  familiar.npc.setPositionToFace(beast.getLocation());
  next(player, beast, 1, () => beast.performAnimation(new core.Animation(animation(8506))));
  next(player, beast, 4, () => beast.performAnimation(new core.Animation(animation(8507))));
  next(player, beast, 9, () => {
    clear(player);
    setStage(player, STAGE.scared);
    talk(api, player, PIKKUPSTIX, [me("Well, that certainly seems to have got rid of the giant wolpertinger."), me("Come on, let's go tell Pikkupstix."),
      run(() => { if (Familiars.of(player)) Familiars.dismiss(player, "Your spirit wolf vanishes."); }),
      me("They both vanished! I'm sure Pikkupstix will be able to explain this to me."), run(() => {
        player.getPacketSender().sendInterfaceRemoval();
        letGo(player);
      })]);
  });
}

/** The ladder up. `climb` takes what has to happen in the room. */
function goUp(player, climb) {
  const now = stage(player);
  if (now === STAGE.look || now === STAGE.ready) {
    if (Familiars.of(player)) return player.sendMessage("You can't bring a familiar up there.");
    if (now === STAGE.ready && !(has(player, POUCH) && has(player, HOWL))) return talk(api, player, PIKKUPSTIX, [me("I should bring my spirit wolf pouch and howl scroll with me up there.")]);
    return climb(() => now === STAGE.look ? firstSight(player) : secondVisit(player));
  }
  if (now >= STAGE.scared) return climb();
  talk(api, player, PIKKUPSTIX, [note("There is a loud crash from upstairs, followed by the tinkling of broken glass.")]);
}
function goDown(player, climb) {
  if (held.has(player)) return;
  clear(player);
  climb();
}

// ---- The quest list ----

/** The journal of 2009: what is done is struck through. !! and ?? are its marks for red. */
function journal(player) {
  const now = stage(player), out = [];
  const red = (text) => text.replace(/!!(.*?)\?\?/g, "<col=800000>$1</col>"), plain = (text) => text.replace(/!!|\?\?/g, "");
  const part = (done, ...lines) => out.push(...lines.map((line) => done ? `<str>${plain(line)}</str>` : red(line)), "");
  if (!now) return [red("I can begin this quest by talking to !!Pikkupstix??, who lives in"), red("!!Taverley??.")];
  part(now > STAGE.look, "Having spoken to !!Pikkupstix??, it seems that all I have to do", "is get rid of the !!little rabbit upstairs in his house??.");
  if (now >= STAGE.seen) part(now > STAGE.seen, "It appears that I have underestimated the rabbit in this", "case; it is some !!huge rabbit-wolf-monster-bird-thing??. I", "think I should speak to !!Pikkupstix?? to find out what is going", "on.");
  if (now >= STAGE.started) part(now > STAGE.started, "I have spoken to !!Pikkupstix??, who has promised to teach me", "the secrets of !!Summoning?? if I can help dismiss the !!giant??", "!!wolpertinger??. To do this, I need to bring him !!2 lots of wolf??", "!!bones??.");
  if (now >= STAGE.taught) {
    part(now > STAGE.taught, "Pikkupstix has given me some !!gold charms??, !!spirit shards??", "and !!pouches??, with which to make a !!spirit wolf pouch?? and", "some !!Howl scrolls??. I will then be able to use them to dismiss", "the !!giant wolpertinger??.");
    if (now === STAGE.taught && has(player, POUCH) && has(player, HOWL)) part(false, "I have infused the spirit wolf pouch and made some Howl", "scrolls. I should speak with !!Pikkupstix?? about how to use", "them.");
    else if (now === STAGE.taught && has(player, POUCH, 2)) part(false, "I have infused the 2 spirit wolf pouches, but I need to", "transform one of them into scrolls at the obelisk.");
    else if (now === STAGE.taught && has(player, TRAPDOOR_KEY)) part(false, "I need to open the !!trapdoor?? with the !!trapdoor key?? that I", "have been given.");
    else part(now > STAGE.taught, "I need to go into Pikkupstix's !!cellar?? and !!infuse a pouch?? at", "the obelisk, using the items I have been given.");
  }
  if (now >= STAGE.ready) part(now > STAGE.ready, "I have been told how to use the spirit wolf pouch and Howl", "scrolls. I should go back upstairs and confront the !!giant??", "!!wolpertinger??.");
  if (now >= STAGE.scared) {
    const skills = player.getSkillManager(), skill = summoning(core), full = now >= STAGE.done || skills.getCurrentLevel(skill) >= skills.getMaxLevel(skill);
    part(full, "I am feeling drained of Summoning skill points and need to", "recharge at the !!obelisk??.");
    if (full) part(now >= STAGE.done, "I have banished the giant !!wolpertinger?? and refreshed my", "Summoning skill points. I should speak with !!Pikkupstix?? to", "get my reward.");
  }
  if (now < STAGE.done) return out.slice(0, -1);
  part(true, "I have been given access to the secrets of Summoning.");
  return [...out, "<col=ff0000>QUEST COMPLETE!</col>"];
}

function start(pluginApi, addExperience) {
  api = pluginApi;
  core = api.core;
  gain = addExperience;
  const { registerQuest } = require("../Game.js").main().quests;
  api.persistAttribute(ATTRIBUTE, 0);
  api.persistAttribute(RABBIT, 0);
  quest = registerQuest(api, {
    key: KEY, name: NAME, varpId: VARP, startedValue: 1, completionValue: STAGE.done, questPoints: 1, completionJingleId: 152,
    list: { rowId: number("summoning:wolf-whistle") },
    scrollItemId: number("summoning:spirit-wolf-pouch"),
    otherRewards: [`${XP} Summoning XP`, `${CHARMS} gold charms`, "Access to the Summoning skill"],
    readStage: (player) => Number(player.getAttribute(ATTRIBUTE)) || 0,
    writeStage(player, value) {
      player.setAttribute(ATTRIBUTE, value);
      // The client has the new progress a tick later.
      Familiars.later(1, () => player.getPacketSender().sendClientScript(DRAW_LIST, ...LIST, 0));
    },
    buildJournal: journal,
    onReward(player) {
      gain(player, XP);
      const charm = number("summoning:gold-charm");
      if (player.getInventory().contains(charm) || player.getInventory().getFreeSlots()) player.getInventory().adds(charm, CHARMS);
      else core.ItemOnGroundManager.registerNonGlobal(player, new core.Item(charm, CHARMS));
    },
  });
  api.onCustomEvent("summoning:special", onSpecial);
  api.onCanAttack?.((event) => {
    if (event.target?.getId?.() !== WOLPERTINGER || !event.target.isNpc()) return;
    event.allow = false;
    event.message = "It would tear you to pieces. You need something that frightens it.";
  });
  for (const hook of ["onPlayerLogout", "onPlayerDeath"]) api[hook](({ player }) => {
    clear(player);
    letGo(player);
  });
  require("../Game.js").main().scenes.holdSceneClicks(api, (player) => held.has(player));
}

module.exports = {
  start, talk: talkTo, isOpen: (player) => !stage(player), knows, mayUseCellar, LOCKED, STAGE, NAME, WOLPERTINGER, WOLF_BONES, BONES,
  needsBones: (player) => stage(player) === STAGE.started, goUp, goDown, summoned, later: Familiars.later,
  toSaved, fromSaved, beastOf: (player) => beasts.get(player) ?? null, quest: () => quest,
};
