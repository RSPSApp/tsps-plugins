"use strict";

// The mystics: what they say, inside the game and around it.

const { id, api, core } = require("./Game.js");
const Talk = require("./Talk.js");
const { npc, choose, run, start } = Talk;
const { random, name, animate, later, here } = require("./Kit.js");
const Lobby = require("./Lobby.js");
const Rewards = require("./Rewards.js");
const Windows = require("./Windows.js");
const { memberOf } = require("./Island.js");

const TRAINED = "sc_trained";
const talk = (player, who, steps) => start(api(), player, id(who), steps);
const Lines = require("./Lines.js")(Talk, {
  name, carries: Lobby.carries, rewards: (player) => run(() => Rewards.open(player)),
  train: (player) => run(() => player.setAttribute(TRAINED, true)),
  assign: (player) => run(() => { const refusal = Lobby.assign(player); if (refusal) say(player, refusal); }),
});
const say = (player, text) => talk(player, "head-mystic", [Talk.note(text)]);

const head = (player) => talk(player, "head-mystic", [npc(`Welcome, my ${player.getAppearance().isMale() ? "son" : "daughter"}. Praise the Holy Ones for bringing you here.`), ...Lines["head-mystic"].mainMenu(player)]);
function join(player) {
  talk(player, "head-mystic", [npc("You should wait in one of the starting enclosures to the west and I will guide you through when it is safe.")]);
}
/** Nobody goes through the portal from this side. */
function portal(player) {
  talk(player, "head-mystic", [npc("No. The other end of the portal is shifting. You would be horribly injured if you entered."),
    npc("You should instead wait in the starting enclosure to the west and I will guide you through when it is safe."),
    player.getAttribute(TRAINED) !== true && npc("If you'd like to be trained so you can understand what is happening here, come and speak to me.")]);
}
/** What the other mystics of the camp say first. */
const GREETING = { "mystic-1": [npc("Greetings, adventurer.")], "mystic-3": [npc("Hail, Holy Ones!")], "mystic-2": [npc("What ya want?", "bored")], "mystic-5": [npc("Soon they'll be finished.", "shifty")] };
const mystic = (player, who) => talk(player, who, [...GREETING[who], ...Lines[who].mainMenu(player)]);
/** "Teleport" of the mystic who loves the revenants: a blow, and you wake up where you would after dying. You lose nothing. */
const struck = new WeakSet();
function teleport(player, npc) {
  if (struck.has(player) || memberOf(player) || Lobby.penOf(player) >= 0) return;
  struck.add(player);
  const { Animation, GameConstants } = core(), request = { player, spell: true, location: null };
  player.getMovementQueue().reset().setBlockMovement(true);
  npc?.performAnimation(new Animation(401));
  animate(player, 836);
  later(4, () => {
    struck.delete(player);
    player.getMovementQueue().setBlockMovement(false);
    if (!here(player)) return;
    api().emitCustomEvent("respawn-point:location", request);
    animate(player, -1);
    player.moveTo(request.location ?? GameConstants.DEFAULT_LOCATION.clone());
  });
}
/** A menu shows five things at most, so a longer list goes on behind "More...". */
function recharging(player, list, from = 0) {
  const many = list.length - from > 4, shown = list.slice(from, from + (many ? 3 : 4));
  return [choose(...shown.map((one) => [Windows.title(Rewards.nameOf(one.item.getId())), [run(() => Rewards.recharge(player, one))]]),
    many && ["More...", [run(() => talk(player, "rewards-mystic", recharging(player, list, from + 3)))]], ["Never mind."])];
}
function rewards(player) {
  const list = Rewards.worn(player), steps = Lines["rewards-mystic"].menu(player), menu = steps.pop();
  // Since 6 September 2011 worn things could be recharged.
  if (list.length) menu.options.splice(2, 0, ...choose(["Can you recharge something for me?", [npc(`Of course. That costs ${Rewards.RECHARGE} points for each item, and 200 for a shield.`), ...recharging(player, list)]]).options);
  talk(player, "rewards-mystic", [...steps, menu]);
}
/** The mystic in each base heals you, shows what clay is left and lets you quit. */
function manager(player, who) {
  const member = memberOf(player);
  if (!member) return;
  player.heal(Math.max(0, player.getSkillManager().getMaxLevel(core().Skill.HITPOINTS) - player.getHitpoints()));
  talk(player, who, [npc(random(4) === 0 ? "It's close. It could be anyone's game." : "Get a move on! Gather some clay before the other team takes it all!"), choose(
    ["Show me the remaining clay.", [run(() => clay(player))]],
    ["I want to quit!", [npc("Are you sure you want to quit? You will not score any points if you leave."), choose(["Yes, I want to quit.", [run(() => { if (memberOf(player) === member) member.game.leave(player); })]], ["No, I want to stay."])]],
    ["Never mind."])]);
}
function clay(player) {
  const { game } = memberOf(player) ?? {};
  if (!game) return;
  const NAMES = { rocks: "rocks", trees: "trees", pools: "pools", swarms: "swarms", fragments: "fragments" };
  const rows = game.survey().map(([key, count]) => { const [kind, type] = key.split(" "); return `Class ${kind} ${NAMES[type]}: ${count} ${count === 1 ? "place" : "places"}`; });
  Windows.page(player, "Sacred clay that is left", rows.length ? rows.slice(0, Windows.LINES) : ["All of the clay has been gathered."]);
}

module.exports = { head, join, portal, teleport, rewards, mystic, manager, clay, TRAINED };
