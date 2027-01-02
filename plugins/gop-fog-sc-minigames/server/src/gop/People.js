"use strict";

// What the wizards of the guild say. Their lines are those of 2008 as recorded by the Void project (docs/SOURCES.md).

const { id, api } = require("./Game.js");
const { count, give, take, gain, real } = require("./Kit.js");
const { npc, me, note, run, choose, start } = require("./Talk.js");
const Project = require("./Project.js");
const { TALISMANS, TIARA, COINS, POUCHES, REPAIRS } = require("./Data.js");

const EXPLAINED = "gop_rules_explained", SHOWN = "gop_talismans_shown", ASKED = "gop_asked_pouches";
const talk = (player, who, steps) => start(api(), player, id(who), steps);
const explained = (player) => player.getAttribute(EXPLAINED) === true;
const teamOf = (player) => Project.memberOf(player)?.team ?? null;
const quit = (player) => ["I want to quit the team.", [run(() => Project.leave(player))]];
const learn = (player) => run(() => player.setAttribute(EXPLAINED, true));

/** Joins after the checks that both senior wizards make; `lines` are their own refusals. */
function tryJoin(player, team, { leader, busy, junk, welcome }) {
  if (Project.penalised(player)) return;
  if (Project.isFull(team)) return talk(player, leader, busy);
  if (!Project.hasRoom(player)) return talk(player, leader, [npc(junk)]);
  if (Project.join(player, team)) talk(player, leader, welcome);
}

// ------------------------------------------------------------------ Wizard Vief, for the yellow orbs

const VIEF_NO = ["No.", [npc("Suit yourself. I'm sure I'll manage without you.")]];
function viefRules(player) {
  return [learn(player),
    npc("It's quite complicated, but a runecrafter of your calibre should have no trouble understanding. After all, most of the people they let in here are highly intelligent."),
    npc("The Runecrafting altars are sources of energy. Every time we craft runes, that energy comes out of the altars and into the essence."),
    npc("Sometimes, too much energy comes out, and it forms into yellow energy orbs that hang in the air. These attract another form of energy from the surrounding space, which manifests as green orbs."),
    npc("The yellow orbs need to be put back into the altar. The green orbs should be kept away. You can move the orbs around by attracting and repelling them using special wands. I'll give you a third wand to create barriers."),
    npc("Barriers will stop green orbs from getting to the altar."),
    npc("Yellow orbs are good, green ones are bad. Got that?", "quiz"), viefMenu()];
}
const viefMenu = () => choose(
  ["Green good, yellow bad. Got it.", [npc("Weren't you paying attention? Yellow orbs are good, green ones are bad! Move the yellow ones next to the altar and keep the green ones away.", "angry")]],
  ["Yellow good, green bad. Got it.", [npc("That's right! I can tell that you belong in the Runecrafting Guild.", "happy"), npc("Acantha's apprentices have it the wrong way round. They'll be trying to get the green orbs to the altars and keep the yellow ones away. You mustn't let them!")]],
  ["What's in it for me, anyway?", [npc("A sensible question. Of course, I know you're busy and I wouldn't expect you to work for nothing. If you succeed in getting more yellow orbs into the altar than the green team gets green orbs, you win the altar."), npc("You will be rewarded with rune essence for the capture. Win the most altars and I'll give you tokens.")]],
  ["How can you be sure you're right?", [npc("I...but...isn't it obvious?", "shock"), npc("You just need to take Wizard Hallam's discoveries about the elemental rune energy signature and then extrapolate to include all rune types. Then, if you apply a Lefebvre transformation to them... I assume you know the Lefebvre equations?"), me("Well, I-", "confused"), npc("Of course you do, I shouldn't have asked. Anyway, if you do that, you'll easily see the signature of an external manifestation of Runecrafting energy. Then you need to apply Wizard Beenay's theory of light..."), note("Wizard Vief continues at length and you don't understand any of it.")]],
);
function viefJoin(player) {
  if (teamOf(player)) return player.getPacketSender().sendMessage("You are already in a team.");
  if (!explained(player)) return talk(player, "vief", [npc("You can't expect to join the team without knowing what you're doing. Haven't I explained this to you before?", "angry"), me("No. What am I supposed to do?"), ...viefRules(player)]);
  talk(player, "vief", [npc("Are you sure you want to join?"), choose(["Yes.", [run(() => viefAccept(player))]], VIEF_NO)]);
}
const viefAccept = (player) => tryJoin(player, "yellow", {
  leader: "vief", busy: [npc("I have enough helpers for the moment. I suppose you could speak to Wizard Acantha to see if she needs help.")],
  junk: "All that junk you're carrying will interfere with the magic. I'll need to give you a hat, put something in your hand, and two things in your inventory.",
  welcome: [npc("Excellent! You are now part of my team.", "happy")],
});
function vief(player) {
  const team = teamOf(player);
  if (team === "green") return talk(player, "vief", [npc("So, you've decided to help 'Wizard' Acantha? I had thought a runecrafter of your calibre would be smart enough to see through her errors. No matter.", "quiz"), choose(quit(player), ["Never mind."])]);
  if (team === "yellow") return talk(player, "vief", [npc("The portal will open any moment. Are you ready?", "quiz"), choose(["I'm ready!", [npc("Excellent. I knew I could count on you.", "happy")]], ["No. What am I supposed to do?", viefRules(player)], quit(player))]);
  talk(player, "vief", [npc("Ah! You'll help me, won't you?", "happy"), choose(["Yes, I'll help.", [run(() => viefJoin(player))]], VIEF_NO, ["Help with what?", [
    npc("You must join The GREAT Orb Project! It's a wonderful name, isn't it? All my idea.", "happy"), npc("Oh, I'm sorry. Haven't I told you what to do yet?"),
    choose(["Yes, you told me what to do.", [npc("Excellent.")]],
      ["Wizard Elriss told me what to do.", [npc("Well, that's something, but I should make sure you have the details right. Remember, you need to get the yellow orbs into the altar. Got that? The yellow ones. Keep the green ones away."), learn(player), viefMenu()]],
      ["Wizard Acantha told me what to do.", [npc("You listened to her? You idiot!", "angry")]],
      ["No. What am I supposed to do?", viefRules(player)])]])]);
}

// ------------------------------------------------------------------ Wizard Acantha, for the green orbs

const ACANTHA_NO = ["No.", [npc("Humph. The youth today have no sense of adventure.", "angry")]];
function acanthaRules(player) {
  return [learn(player),
    npc("When we began formally studying the rune altars, we saw a spike in the energy fields surrounding altars when there is an increase in rune production.", "happy"),
    npc("When an essence is used on the altar, energy is transferred and bound into the essence, creating a rune."),
    npc("As with all transfers of energy, some is lost in the process. This lost energy, manifested as green orbs, needs to be returned to the altar to keep them well maintained."),
    npc("When the green energy escapes during the transfer, yellow energy particles in the air gather around the pure green energy. They form into opposing orbs and must be kept away as they are impure energy forms.", "sad"),
    npc("I need you to put the green orbs back in the altar. I will give you two wands to move the orbs around and a third wand to create barriers to prevent those pesky yellow orbs from getting in."),
    npc("To further this cause, we've set up a project to repair the altars. I wanted to just call it The Orb Project, but the buffoon wanted it to sound grander, so now it's The Great Orb Project. As if it needed an adjective."), acanthaMenu()];
}
const acanthaMenu = () => choose(
  ["Okay, okay. Green orbs into the altar, yellow orbs away.", [npc("Well, at least you aren't as thick as that Wizard Vief. Make sure to stop his apprentices putting yellow orbs into altars. Use your wands intelligently and you'll come out victorious.", "happy")]],
  ["Right, yellow orbs into altar, green orbs away.", [npc("Read my lips, whippersnapper! NO YELLOW ORBS IN THE ALTAR.", "angry"), me("Eek!", "scared"), me("Okay, okay. Green orbs into the altar, yellow orbs away.", "bored")]],
  ["So, what do I get for all this hard work?", [npc("Aaaah, a true mercenary. Although we cannot agree scientifically, Vief and I have decided to reward those who help us. If you get more green orbs into the altar than the yellow team gets yellow orbs, you win the altar."), npc("You will receive rune essence each round you win. The team who wins the most altars will receive tokens which you can give to Wizard Elriss in exchange for a reward. I don't know the exact details, so it's best to speak to her.")]],
  ["How can you be sure about which orb is good?", [npc("Do you think I got to where I am today on false calculations? I researched it, that's how I know!", "angry"), npc("There was a time when my opinion was respected and accepted without question. Age steals that from you.", "sad"), npc("I will not explain my findings to fools. If you want to see how I reached my conclusions you should keep up with the scientific wizarding community. I have no time for laziness!", "angry"), npc("Wizard Vief, in an attempt to progress his career, has decided to disagree with my findings and cast doubt upon my ability as a wizard. What better way to attract attention to one's self than disagree with those more knowledgeable? Pay no attention to that man, he's a buffoon.")]],
);
const acanthaAccept = (player, welcome) => tryJoin(player, "green", {
  leader: "acantha", busy: [npc("I'm glad you see things my way and want to keep the yellow orbs out. I have enough helpers for the moment, however. I suppose you could speak to 'Wizard' Vief to see if he needs help. Just remember: green is good!")],
  junk: "You need your head, right hand and two free inventory slots, or I can't give you the necessary equipment.", welcome,
});
function acanthaJoin(player) {
  if (teamOf(player)) return talk(player, "acantha", [npc("What do you think you're up to? You're already on a team.", "confused")]);
  if (!explained(player)) return talk(player, "acantha", [npc("How do you expect to be of any use to my team if you don't know what you're doing? Settle down and let me explain what's going on.", "angry"), me("Sure. What am I supposed to do?", "confused"), ...acanthaRules(player)]);
  talk(player, "acantha", [npc("Are you sure you want to join?"), choose(["Yes.", [run(() => acanthaAccept(player, [npc("You have chosen...wisely. Green orbs will save the altars.", "happy")]))]], ACANTHA_NO)]);
}
const acanthaWelcome = (player) => [npc("I knew you were an intelligent one. Here are your wands. When each team has enough people, Wizard Elriss will open the portal and you can get started. While we wait, shall I tell you what you need to do?"),
  ...explained(player) ? [choose(
    ["You already told me what to do.", [npc("I know that! I'm not senile, you know. Repetition is good for understanding. Tell me what you know, Smarty Pants."), me("Errr, green orbs good, yellow orbs bad.", "scared"), npc("You won't be winning any awards for verbosity, but you got the gist of it.", "laugh")]],
    ["Wizard Elriss told me what to do.", [npc("She's no fool, even if she is a little young for her position. Repeat it back to me, so I know you learned your lesson."), me("I use the wands you gave me to attract and repel the orbs towards the altar.", "quiz"), npc("Not just any orbs! Only put green orbs into the altar. Do well and you will be rewarded for your efforts.", "angry"), acanthaMenu()]],
    ["Wizard Vief told me what to do.", [npc("That two-bit hack? That boy will quote you all kinds of algorithms and equations that other people have discovered. He's done nothing to forward the science of Runecrafting. I'll bet he told you to put yellow orbs into the altar."), me("Is that wrong?", "confused"), npc("It's completely wrong. He's misinterpreted Wizard Hallam's discoveries about the elemental rune energy signature. That man was as crazy as Wizard Korvak over there. He really should have been reading the discoveries of Wizard Fowl in the interpretation of dimensional energy."), npc("At any rate, the yellow orbs contain a centre of energy that is harmful to rune altars. They must be kept away. Green orbs must be put back to counteract the triangulated force of dimensional weight opposed against..."), note("You lose focus on the conversation and let her prattle on.")]],
    ["Sure. What am I supposed to do?", acanthaRules(player)])] : [me("Sure. What am I supposed to do?", "confused"), ...acanthaRules(player)]];
function acantha(player) {
  const team = teamOf(player);
  if (team === "green") return talk(player, "acantha", [npc("The portal will open any moment. Are you ready?", "quiz"), choose(["I'm ready!", [npc("Good, preparation is the key to success. Keep those yellow orbs away.", "happy")]], ["No. What am I supposed to do?", acanthaRules(player)], ["I want to quit the team.", [npc("The youth of today, they can't commit to anything."), run(() => Project.leave(player))]])]);
  if (team === "yellow") return talk(player, "acantha", [npc("So, you've decided to help 'Wizard' Vief?", "quiz"), choose(quit(player), ["Never mind."])]);
  talk(player, "acantha", [npc("You look slightly more intelligent than the rest of these goons. Will you help me?", "happy"), choose(["Yes, I'll help.", [run(() => acanthaAccept(player, acanthaWelcome(player)))]], ACANTHA_NO,
    ["Help with what?", [npc("Don't you keep up with the Runecrafting Theory Journal? We've been making major discoveries! The youth of today are so lazy. Shall I tell you about it?"), me("Sure. What am I supposed to do?", "confused"), ...acanthaRules(player)]])]);
}

// ------------------------------------------------------------------ the blue wizards, who put you on the smaller team

function wizardJoin(player, who) {
  if (teamOf(player)) return talk(player, who, [npc("You're already on a team. Wait for the portal to open and then go through.")]);
  if (!explained(player)) return talk(player, who, [npc("You need to have the rules explained before you can join the project. Speak to one of the senior wizards.")]);
  if (Project.penalised(player)) return;
  if (!Project.hasRoom(player)) return talk(player, who, [npc("You need your head, right hand and two free inventory slots, or you won't be able to hold the necessary equipment.")]);
  const team = Project.smaller();
  if (!Project.join(player, team)) return talk(player, who, [npc("Both teams have enough helpers for the moment.")]);
  talk(player, who, [npc(`I've put you on Wizard ${team === "yellow" ? "Vief" : "Acantha"}'s team. You'll need to attract the ${team} orbs into the altar.`)]);
}
function wizard(player, who) {
  if (teamOf(player)) return talk(player, who, [npc("Hello!", "happy"), choose(quit(player), ["Never mind."])]);
  talk(player, who, [npc("Hello!", "happy"), choose(["I want to join the orb project!", [npc("You can speak to Wizard Acantha or Wizard Vief if you want to join a particular team. Or if you like I could assign you to whichever team has fewer members."),
    choose(["Please assign me to a team.", [run(() => wizardJoin(player, who))]], ["I'll talk to one of the wizards.", [npc("Okay!", "happy")]])]], ["Never mind."])]);
}

// ------------------------------------------------------------------ Wizard Elriss, who runs the guild

const elrissRules = () => [
  npc("The Orb Proj...I beg your pardon, The Great Orb Project? It's truly fascinating. Wizards Acantha and Vief have found that energy leaks out of some of the Runecrafting altars. They are recruiting teams of experienced runecrafters, such as yourself, to force the energy back in."),
  npc("Join one of the teams by speaking to Wizard Acantha or Wizard Vief. When the wizards have enough helpers, I will open a portal to the Air Altar."),
  npc("The energy appears in the form of floating orbs. These can be moved by means of wands that attract or repel them. Acantha or Vief will give you one of each wand."),
  npc("Your goal is to move the correct colour orb to the altar stone, while keeping the other orbs away. Wizard Acantha favours the green orbs, while Wizard Vief favours the yellow ones."),
  npc("You will also have a third wand, which allows you to create magical barriers to block the opposing team's orbs."),
  npc("After two minutes, the team that absorbed the most orbs wins that altar. I then open the portal to the next altar in the sequence. After you have visited all eight altars, you will be returned here."),
];
const ELRISS_REWARDS = ["What's in it for me?", [npc("A fair question. We have agreed on a token scheme that allows you to choose from several rewards. When you return from the last altar, your senior wizard will give you a number of tokens.", "happy"),
  npc("You will get 100 tokens per altar that your team captured, provided that you contributed to the capture in some way. You will get an extra 200 tokens if your team captured more altars overall, or 100 extra if it is a draw."), npc("You can exchange the tokens for rewards by speaking to me.")]];
const ELRISS_COLOUR = ["Which colour orb is best?", [npc("Wizard Acantha believes that the green orbs are best. Wizard Vief believes that the yellow ones are. You should help out the wizard whose team you join."), me("But what do you think?", "quiz"), npc("Does it matter?", "quiz"),
  choose(["Of course it matters.", [npc("Of course it does, of course it does. Be careful which team you join, then. I'll accept your reward tokens, either way.")]], ["No, I suppose not.", [npc("No. The important thing is that the orbs get pushed back into the altars, whatever colour they are.")]], ["Never mind."])]];
function elriss(player, exchange) {
  const member = teamOf(player);
  talk(player, "elriss", [npc("Welcome to the Runecrafting Guild.", "happy"), choose(
    ["What is this place?", [npc("This is the Runecrafting Guild, as I said. I set the guild up several years ago as a place for the most advanced runecrafters to work together."), choose(
      ["Work together towards what?", [npc("Towards a greater understanding of Runecrafting, of course. The basics of Runecrafting were preserved when the first Tower was destroyed, but many of the more advanced secrets remain unknown.")]],
      ["Where are we, exactly?", [npc("You will have noticed that, whenever you use a Runecrafting altar, you enter another place: a self-contained island, or cave, or some other place, which contains the true altar."), npc("These temples are not exactly on Gielinor. They are pocket dimensions unto themselves: areas of folded space created by the energy of the rune altar."), me("So, we're in something similar?"), npc("Quite right. This is a shadow of the Wizards' Tower, created by our own magic. What better place to study the mysteries of Runecrafting?")]],
      ["Never mind."])]],
    ["What can I do here?", [npc("Wizard Acantha and Wizard Vief are running The Great Orb Project. It requires large numbers of runecrafters, so you should speak with them if you want something to do."), choose(
      ["Tell me about Acantha and Vief's project.", [...elrissRules(), learn(player), choose(ELRISS_REWARDS, ELRISS_COLOUR, ["Thanks."])]], ["Never mind."])]],
    ["I've come about the omni-talisman.", [run(() => showTalismans(player))]],
    ["I'd like to exchange my tokens.", [run(() => exchange(player))]],
    member ? quit(player) : ["Never mind."])]);
}

/** Elriss wants to see one of each talisman or tiara; each gives experience once, and all of them the omni-talisman. */
function showTalismans(player) {
  const shown = new Set(String(player.getAttribute(SHOWN) ?? "").split(",").filter(Boolean));
  const held = (row) => count(player, row.talisman) || count(player, row.tiara) || player.getEquipment().contains?.(row.tiara);
  const fresh = TALISMANS.filter((row) => !shown.has(row.key) && held(row));
  if (shown.size === TALISMANS.length) {
    if (count(player, "omni-talisman")) return talk(player, "elriss", [npc("You have already shown me every talisman, and you have your omni-talisman with you. Use it well.")]);
    if (!player.getInventory().getFreeSlots()) return talk(player, "elriss", [npc("You don't have space for the omni-talisman.")]);
    give(player, "omni-talisman");
    return talk(player, "elriss", [me("I seem to have lost my omni-talisman."), npc("Here, take another one. There is no need to show me the talismans again.")]);
  }
  if (!fresh.length) return talk(player, "elriss", [npc(shown.size
    ? `I have already seen those talismans. I would still like to see: ${TALISMANS.filter((row) => !shown.has(row.key)).map((row) => row.key).join(", ")}.`
    : "The omni-talisman opens every altar. Show me one of each talisman, or the tiara made from it: air, mind, water, earth, fire, body, cosmic, chaos, nature, law, death and blood. You may keep them.")]);
  for (const row of fresh) {
    shown.add(row.key);
    gain(player, "RUNECRAFTING", row.experience);
  }
  player.setAttribute(SHOWN, [...shown].join(","));
  const done = shown.size === TALISMANS.length;
  talk(player, "elriss", [npc(`Ah, the ${fresh.map((row) => row.key).join(", ")} ${fresh.length > 1 ? "talismans" : "talisman"}. Most interesting; let me make a note of the energy.`),
    ...done ? [npc("That is every one of them! With what I have learned I can make you an omni-talisman."), run(() => { if (!count(player, "omni-talisman")) give(player, "omni-talisman"); })] : [npc(`There are ${TALISMANS.length - shown.size} more that I would like to see.`)]]);
}

// ------------------------------------------------------------------ Wizard Korvak, who went to the Abyss

/** A large or giant pouch with holes costs coins here; the Dark Mage in the Abyss does it for nothing. */
function repair(player) {
  player.setAttribute(ASKED, true);
  const price = REPAIRS.reduce((sum, [pouch, coins]) => sum + count(player, pouch) * coins, 0);
  if (count(player, COINS) < price) return talk(player, "korvak", [npc(`I want ${price.toLocaleString("en-US")} coins for those. The voices told me the price.`)]);
  if (price) take(player, COINS, price);
  const request = { player, banked: false, repaired: false };
  api().emitCustomEvent("runecrafting:repair-pouches", request);
  talk(player, "korvak", [npc(request.repaired ? "There! All the holes are gone. They were whispering, you know." : "You don't seem to have any pouches in need of repair. Leave me alone!")]);
}
function buyPouch(player, key) {
  const [pouch, price] = POUCHES[key];
  if (!player.getInventory().getFreeSlots()) return player.getPacketSender().sendMessage("You don't have enough space in your inventory.");
  if (count(player, pouch)) return talk(player, "korvak", [npc("You have one! I can see it! It can see ME!")]);
  if (count(player, COINS) < price) return talk(player, "korvak", [npc("That's not enough coins. Count them again. I did. Twice.")]);
  if (price) take(player, COINS, price);
  give(player, pouch);
}
/** Binds the omni-talisman to a tiara or to the staff, for nothing. */
function bind(player) {
  const staff = count(player, "runecrafting-staff"), tiara = count(player, TIARA);
  if (!count(player, "omni-talisman")) return talk(player, "korvak", [npc("An omni-talisman! Bring me one and I'll put it on a tiara or a staff. Elriss has them. She has them all.")]);
  if (!staff && !tiara) return talk(player, "korvak", [npc("And what would I put it on? My head? Bring a tiara or a runecrafting staff.")]);
  const make = (from, to, line) => run(() => {
    if (!count(player, "omni-talisman") || !count(player, from)) return;
    take(player, "omni-talisman"); take(player, from); give(player, to);
    talk(player, "korvak", [npc(line)]);
  });
  talk(player, "korvak", [npc("Ooh, shiny. What shall I put it on?"), choose(tiara && ["The tiara.", [make(TIARA, "omni-tiara", "There! A pretty tiara for a pretty head.")]], staff && ["The runecrafting staff.", [make("runecrafting-staff", "omni-talisman-staff", "There! It won't come off again. Nothing ever does.")]], ["Never mind."])]);
}
function korvak(player) {
  talk(player, "korvak", [npc("AAAAAAAAAAH!", "scared"), npc("Don't sneak up on me like that.", "angry"), me("Uh, sorry.", "confused"), choose(
    ["Why are you so jumpy?", [npc("I am not jumpy! I am insane. There is a difference.", "angry"), me("If you are insane, wouldn't you think you were sane and so be insensible to the insanity that is you?", "confused"), npc("Yebno.", "shifty"), me("Beg your pardon?", "confused"), npc("Yebno. It's a fast way of saying Yes Maybe No. Since I didn't know the answer to your question I gave you all of the answers.", "happy"), me("How did you end up in your rather peculiar mindset?", "quiz"),
      npc("They sent me to the place. They knew the dark wizards were there and someone had betrayed them. Us. So they sent me to spy. To the place.", "scared"), npc("They sent me and would not let me come back.", "sad"), me("Who sent you? What betrayal?", "shifty"), npc("He sits there with the spinning light, always thinking. One of us led them to the place where the pickaxe hammers and so the betrayal happened.", "sad"), npc("Please don't make me talk about it.", "scared"), me("Okay, we don't have to talk about it.", "sad")]],
    ["Can you repair my pouches?", [run(() => repair(player))]],
    player.getAttribute(ASKED) === true && ["Can I have a pouch?", [choose(["Medium pouch (free)", [run(() => buyPouch(player, "medium"))]], ["Large pouch (25,000 coins)", [run(() => buyPouch(player, "large"))]], ["Giant pouch (50,000 coins)", [run(() => buyPouch(player, "giant"))]], ["Never mind."])]],
    ["Can you do something with an omni-talisman?", [run(() => bind(player))]],
    teamOf(player) ? quit(player) : ["Never mind."])]);
}
const level = (player) => real(player, "RUNECRAFTING");

module.exports = { vief, viefJoin, acantha, acanthaJoin, wizard, wizardJoin, elriss, korvak, repair, bind, level, EXPLAINED, SHOWN, ASKED };
