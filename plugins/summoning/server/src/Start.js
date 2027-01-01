"use strict";

// The Summoning skill of 2009. Monsters drop charms; at an obelisk a charm, a pouch, spirit shards and one more thing become a
// familiar's pouch, and a pouch becomes ten scrolls for its special move. The points are the skill's current level, as Prayer's are.

const Items = require("./summoning/Items.Summoning.js");
const Familiars = require("./summoning/Familiars.Summoning.js");
const Specials = require("./summoning/Specials.Summoning.js");
const Creation = require("./summoning/Creation.Summoning.js");
const Details = require("./summoning/Details.Summoning.js");
const Actions = require("./summoning/Actions.Summoning.js");
const Headgear = require("./summoning/Headgear.Summoning.js");
const Pets = require("./summoning/Pets.Summoning.js");
const Incubator = require("./summoning/Incubator.Summoning.js");
const Quest = require("./summoning/Quest.Summoning.js");
const House = require("./summoning/House.Summoning.js");
const patch = require("./summoning/map.json");
const People = require("./summoning/People.Summoning.js");
const Potion = require("./summoning/Potion.Summoning.js");
const Content = require("./summoning/Content.Summoning.js");
const { DEFINITIONS } = require("./summoning/Layout.Summoning.js");
const { id, main } = require("./Game.js");
const { FAMILIARS, number, byPouch, byNpc, scrolls, CHARMS, charmsOf, OBELISK, spawns, animation, graphic, summoning } = require("./summoning/Data.Summoning.js");

/** One in this many of the herbs and herb seeds that monsters drop is spirit weed. */
const SPIRIT_WEED_CHANCE = 12;
/** They only renew the points. */
const SMALL_OBELISKS = new Set(patch.objects.filter(row => row.id.startsWith("summoning:small-obelisk-")).map(row => id(row.id)));
/** Bogrog's option that swaps pouches and scrolls for shards. */
const SWAP = 4;

/** Everything of the skill, once the numbers of its things are known (cache:ready). */
module.exports = {
  start(api) {
    const { core } = api;
    const skill = summoning(core);
    Items.start(api);
    Familiars.start(api);
    Potion.start(api);
    Content.start(api);
    for (const definition of DEFINITIONS) api.registerCustomInterface(definition);
    api.registerDefinitionSource("npc_spawns", { name: "summoning", load: () => spawns.npcs });
    spawns.objects = main().applyMapPatch(api, patch);

    const gain = (player, experience) => player.getSkillManager().addExperiences(skill, experience);
    const levelOf = (player) => player.getSkillManager().getMaxLevel(skill);
    Creation.start(api, gain);
    Details.start(api, gain, Actions.talk);
    Specials.start(api, gain);
    Actions.start(api, gain);
    Headgear.start(api, levelOf, Specials.aimOf);
    Pets.start(api, levelOf);
    Incubator.start(api, levelOf);
    Quest.start(api, gain);
    House.start(api);
    People.start(api, levelOf);

    api.onCustomEvent("npc-drops:roll", ({ npc, drops }) => {
      if (Array.isArray(drops)) for (const drop of drops) if (core.Misc.getRandom(SPIRIT_WEED_CHANCE - 1) === 0) drop.itemId = Potion.spiritWeedFor(drop.itemId);
      const chances = charmsOf[String(npc?.getCurrentDefinition?.()?.getName?.() ?? "").toLowerCase()];
      if (!Array.isArray(drops) || !chances) return;
      let roll = Math.random() * 100;
      const charm = CHARMS.find((_id, index) => (roll -= chances[index]) < 0);
      if (charm !== undefined) drops.push({ itemId: charm, amount: chances[4] ?? 1 });
    });

    api.onObjectInteraction((event) => {
      const small = SMALL_OBELISKS.has(event.objectId);
      if (event.objectId !== OBELISK && !small) return;
      event.handled = true;
      const { player } = event, manager = player.getSkillManager();
      if (!Quest.knows(player)) return player.sendMessage(Quest.LOCKED);
      if (small || event.clickType === 2) {
        if (manager.getCurrentLevel(skill) >= levelOf(player)) return player.sendMessage("You already have full summoning points.");
        player.performAnimation(new core.Animation(animation(8502)));
        player.performGraphic(new core.Graphic(graphic(1308)));
        core.Sounds.sendSound(player, new core.Sound(4214, 1, 0, 0));
        manager.setCurrentLevel(skill, levelOf(player), true);
        return player.sendMessage("You renew your summoning points.");
      }
      Creation.open(player, event.clickType === 3 ? "scrolls" : "pouches");
    });

    api.onItemAction((event) => {
      const { player } = event, manager = player.getSkillManager();
      if (scrolls.has(event.itemId) && event.option === "Cast") {
        event.handled = true;
        const company = FAMILIARS.find((one) => one.company && number(one.scroll) === event.itemId);
        if (company) return api.emitCustomEvent("summoning:company-cast", { player, row: company });
        return Specials.cast(player, gain);
      }
      const row = byPouch.get(event.itemId);
      if (!row || event.option !== "Summon") return;
      event.handled = true;
      if (!Quest.knows(player)) return player.sendMessage(Quest.LOCKED);
      const out = row.company ? null : Familiars.of(player);
      if (!row.company && Pets.hasFollower(player)) return player.sendMessage("You already have a follower.");
      if (out && out.row !== row) return player.sendMessage("You already have a follower.");
      if (levelOf(player) < row.level) return player.sendMessage(`You need a Summoning level of ${row.level} to summon this familiar.`);
      if (manager.getCurrentLevel(skill) < row.points) return player.sendMessage(`You need at least ${row.points} Summoning points to summon this familiar.`);
      // The plugin of a company says itself whether it can come, and brings it.
      if (row.company) {
        const call = { player, row, item: event.itemId, handled: false };
        api.emitCustomEvent("summoning:company-summon", call);
        if (!call.handled) return;
        player.getInventory().deleteNumber(event.itemId, 1);
        manager.setCurrentLevel(skill, manager.getCurrentLevel(skill) - row.points, true);
      } else {
        if (!out && !Familiars.fits(player, row)) return player.sendMessage("Your familiar is too big to fit in this area. Try again somewhere with more room.");
        const { item, itemId, slot } = event, inventory = player.getInventory();
        // NPC registration calls other plugins. Only spend the pouch that started this action.
        const pay = () => {
          if (!player.isRegistered() || player.getHitpoints() <= 0 || player.isLeavingWorld?.()) return false;
          if (!item || inventory.getItems()[slot] !== item || item.getId() !== itemId || item.getAmount() < 1) return false;
          if (Familiars.of(player) !== out || Pets.hasFollower(player) || manager.getCurrentLevel(skill) < row.points) return false;
          const before = inventory.getAmount(itemId);
          inventory.deleteAtSlot(slot, 1);
          if (inventory.getAmount(itemId) !== before - 1) return false;
          manager.setCurrentLevel(skill, manager.getCurrentLevel(skill) - row.points, true);
          return true;
        };
        const summoned = out ? Familiars.renew(player, pay) : Familiars.summon(player, row, undefined, pay);
        if (!summoned) return player.sendMessage("You cannot summon a familiar right now. Please try again.");
      }
      gain(player, row.summonXp);
      Quest.summoned(player);
    });

    api.onNpcInteraction((event) => {
      if (event.npcId === id("summoning:bogrog") && event.clickType === SWAP) {
        event.handled = true;
        return Creation.open(event.player, "swap-pouches");
      }
      const row = byNpc.get(event.npcId);
      if (!row) return;
      event.handled = true;
      const { player, npc } = event;
      if (Familiars.of(player)?.npc !== npc) return player.sendMessage("This is not your familiar.");
      // An option that another plugin gives its familiar.
      if (Details.ownOption(player, event.clickType)) return;
      if (event.clickType === 3 && row.action) Actions.special(player, row.action);
      else if (event.clickType === 3) Details.openBurden(player);
      else if (event.clickType === 4) Specials.cast(player, gain);
      else if (event.clickType === 5) Familiars.dismiss(player);
      else if (event.clickType === 2) Actions.talk(player);
      else Details.openFamiliar(player);
    });
    api.onItemOnNpc((event) => {
      if (!byNpc.has(event.npcId ?? event.target.getId())) return;
      event.handled = true;
      if (Familiars.of(event.player)?.npc !== event.target) return event.player.sendMessage("This is not your familiar.");
      if (!Actions.useItem(event.player, event.item.getId())) Familiars.store(event.player, event.item.getId());
    });

    const orders = { call: Familiars.whistle, guide: Details.openGuide, details: Details.openFamiliar, talk: (player) => { if (Familiars.of(player)?.npc) Actions.talk(player); }, burden: Details.openBurden, dismiss: Familiars.dismiss, take: Familiars.takeItems, cast: (player) => Specials.cast(player, gain) };
    const orderOf = (name) => (Object.hasOwn(orders, name ?? "") ? orders[name] : Familiars.whistle);
    // The orb at the minimap uses the same command (Client.js), and says that it is the orb: a plugin with more summons can do something else then
    // ("summoning:orb" { player, action, handled }).
    api.registerCommand("familiar", ({ player, parts }) => {
      const orb = { player, action: parts[2], handled: false };
      if (parts[1] === "orb") api.emitCustomEvent("summoning:orb", orb);
      if (!orb.handled) orderOf(parts[1] === "orb" ? parts[2] : parts[1])(player);
      return true;
    }, undefined, "Calls your familiar to you; \"details\" shows its tab, \"burden\" what it carries, \"cast\" does its special move, \"take\" gets its items, \"dismiss\" sends it away");
  },
};
