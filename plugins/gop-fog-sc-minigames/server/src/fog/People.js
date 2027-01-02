"use strict";

// The people of the lobby: Fiara explains the game, Reggie trades and the druids talk.

const { id, api } = require("./Game.js");
const { npc, choose, run, start: open } = require("./Talk.js");
const Talk = require("./Talk.js");
const { name } = require("./Kit.js");
const { MET } = require("./Lobby.js");
const Rewards = require("./Rewards.js");

const DRUID = "fog_spoke_to_druid", SEEN = "fog_seen_fiara", CALLED = "fog_called_by_fiara", TAUGHT = "fog_taught";
const talk = (player, who, steps) => open(api(), player, id(who), steps);
const is = (attribute) => (player) => player.getAttribute(attribute) === true;
const set = (attribute, value = true) => (player) => run(() => player.setAttribute(attribute, value));
const Lines = require("./Lines.js")(Talk, {
  name, rewards: (player) => run(() => Rewards.open(player)), toldByDruid: is(DRUID), knows: is(MET), know: set(MET), train: set(TAUGHT),
  called: (player) => player.getAttribute(CALLED), callMe: (player, who) => set(CALLED, who)(player),
});

function fiara(player) {
  const lines = Lines.fiara, first = !is(SEEN)(player);
  player.setAttribute(SEEN, true);
  talk(player, "fiara", first ? [...lines.firstTimeDialogue(player), ...lines.beforeTutorialMenu(player)]
    : is(TAUGHT)(player) ? lines.afterTutorialDialogue(player)
      : [Talk.note("As you approach the...big creature thing, it lets out a hiss that sounds partly like a threat and partly like a sigh."), ...is(MET)(player) ? lines.aboutFistOfGuthixMenu(player) : lines.beforeTutorialMenu(player)]);
}
const reggie = (player) => talk(player, "reggie", [npc("Welcome, adventurer. Have you come to have a look at my fine wares?", "happy"), ...Lines.reggie.menu(player)]);
function druid(player, who) {
  const steps = Lines[who].greet(player);
  player.setAttribute(DRUID, true);
  talk(player, who, steps);
}
const coins = (amount) => `${amount.toLocaleString("en-US")} token${amount === 1 ? "" : "s"}`;
/** One thing used on Reggie: he fills it or takes its charge out. */
function handOver(player, itemId, slot) {
  const list = Rewards.repairs(player).filter(([at]) => at === slot), cost = list[0]?.[2];
  if (!Rewards.canRecharge(itemId) && !Rewards.canEmpty(itemId)) return false;
  const same = (work) => run(() => { if (player.getInventory().getItems()[slot]?.getId() === itemId) work(); });
  talk(player, "reggie", [npc("One of mine! What can I do with it?"), choose(
    list.length && [`Recharge it for ${coins(cost)}.`, [same(() => talk(player, "reggie", [Rewards.recharge(player, [slot]) ? npc("There you go, as good as new.") : npc("You don't have enough tokens for that.")]))]],
    Rewards.canEmpty(itemId) && ["Take all its charge out.", [npc("It will be worth trading, but it won't do much until you pay to have it charged again. Are you sure?"), choose(["Yes.", [same(() => { Rewards.empty(player, slot); })]], ["No."])]],
    ["Nothing.", []])]);
  return true;
}

const bank = (player) => player.getBank(player.getCurrentBankTab()).open();
function banker(player) {
  talk(player, "banker", [npc("Good day. How may I help you?"), choose(
    ["I'd like to access my bank account, please.", [run(() => bank(player))]],
    ["Isn't that heavy?", [npc("You get used to it. Somebody has to carry the bank down here.")]],
    ["Goodbye."])]);
}
/** Getorix stops those who don't know yet what the place is. */
const stop = (player) => talk(player, "getorix", [npc("You cannot go in there unless you've talked to Lady Fiara!", "angry")]);

module.exports = { fiara, banker, reggie, handOver, druid, stop, KEPT: [DRUID, SEEN, TAUGHT], CALLED };
