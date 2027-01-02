"use strict";

const { id, as, api: server, core } = require("./Game.js");
const Kit = require("./Kit.js");
const { at, tile, inside, take, give, count, level, random, distance, isAdmin, name } = Kit;
const Maps = require("./Maps.js");
const Talk = require("./Talk.js");
const Data = require("./Data.js");
const { CAMP, PENS, PEOPLE, TEMPLATE, GATHER, FRAGMENTS, TABLES, WIELD, POTIONS, PICKPOCKET, FOOD, ELEMENTAL, CATALYTIC, levelFor } = Data;
const Rules = require("./Rules.js");
const Camp = require("./Camp.js");
const Island = require("./Island.js");
const Familiars = require("./Familiars.js");
const Lobby = require("./Lobby.js");
const People = require("./People.js");
const Rewards = require("./Rewards.js");
const Windows = require("./Windows.js");
const Summon = require("../Summon.js");

const { memberOf, message, ROB, GIVE } = Island;
const VIAL = 229, CLASSES = [1, 2, 3, 4, 5];
const object = (alias) => as("object", alias), item = (alias) => as("item", alias);
const say = (player, text) => Talk.start(server(), player, id("head-mystic"), [Talk.note(text)]);

/** The object ids of the island and what a click on each does: [object, option or null for the first, work]. */
function clicks() {
  const works = new Map(), on = (alias, work) => works.set(object(alias), work);
  on("l39546", (member) => member.game.openKiln(member));
  on("l39547", (member) => member.game.pray(member));
  on("l39602", (member, event, place) => member.game.cross(member, event.object, place, false));
  for (const wall of ["l39611", "l39612", "l39613"]) on(wall, (member, event, place) => member.game.cross(member, event.object, place, true));
  const clay = new Set([FRAGMENTS[0], ...Object.values(GATHER).flatMap(({ looks }) => looks.filter(Boolean).flatMap(([full, half]) => [full, half]))]);
  for (const alias of clay) on(alias, (member, event, place) => member.game.gather(member, event.object, place));
  on("l39533", (member) => inOwnBase(member) && member.game.deposit(member));
  for (const [table, alias] of Object.entries(TABLES)) on(alias, (member) => inOwnBase(member) && takeFrom(member, table));
  ["blue", "red"].forEach((colour, team) => ["a", "b"].forEach((which) => on(`door-${colour}-${which}`, (member, event, place) => member.team === team ? member.game.pass(member, place, event.object.getFace()) : message(member.player, "You can't enter the other team's base."))));
  for (const alias of ["l39615", "l39616", "l39617"]) on(alias, (member, _event, place) => member.game.raise(member, place));
  for (let wall = 0; wall < 60; wall++) on(`wall-${wall}`, (member, event, place) => {
    const { game } = member, { plot } = game.plotOf(place), option = event.option?.toLowerCase();
    if (option === "attack") return game.batter(member, place);
    if (option === "repair") return game.repair(member, place);
    if (plot?.team === member.team) return game.pass(member, place, event.object.getFace());
    message(member.player, "Only the team that built this barrier can go through.");
  });
  return works;
}
function inOwnBase(member) {
  const { plot } = member.game.plotOf(at(member.player));
  return plot?.type === "base" && plot.team === member.team || void message(member.player, "These tables belong to the other team.");
}
/** The things on a table, a page of four at a time. */
function takeFrom(member, table, page = 0) {
  const { game, player, team } = member, rows = game.on(team, table);
  if (!rows.length) return message(player, "There is nothing on this table.");
  const { ItemDefinition } = core(), shown = rows.slice(page * 4, page * 4 + 4);
  const wants = (itemId, amount) => {
    if (amount <= 1) return game.withdraw(member, itemId, 1);
    player.setEnteredAmountAction({ execute: (wanted) => { if (memberOf(player) === member) game.withdraw(member, itemId, wanted); } });
    player.getPacketSender().sendEnterAmountPrompt(`How many would you like to take? (${amount})`);
  };
  Talk.start(server(), player, id("manager-1"), [Talk.choose(...shown.map(([itemId, amount]) => [`${ItemDefinition.forId(itemId).getName()} (${amount})`, [Talk.run(() => { if (memberOf(player) === member) wants(itemId, amount); })]]),
    rows.length > 4 && ["More...", [Talk.run(() => takeFrom(member, table, (page + 1) * 4 < rows.length ? page + 1 : 0))]])]);
}

/** Takes something out of the pack of someone on the other team. */
function pickpocket(member, target) {
  const { player, game } = member, rival = game.members.get(target), { player: victim } = rival ?? {};
  if (!rival || rival.team === member.team) return message(player, "You can only pickpocket the other team.");
  if (distance(at(player), at(victim)) > 1) return message(player, "You need to stand next to someone to pick their pocket.");
  if (player.getCombat().getTarget() || core().CombatFactory?.inCombat?.(player)) return message(player, "You can't do that while you are fighting.");
  if (game.sheltered(rival) || rival.hidden) return message(player, "You can't reach them there.");
  if (member.robbed > game.clock) return;
  member.robbed = game.clock + PICKPOCKET.delay;
  const own = level(player, "THIEVING"), theirs = level(victim, "THIEVING");
  if (theirs - own > PICKPOCKET.gap) return message(player, `You need a Thieving level of at least ${theirs - PICKPOCKET.gap} to pickpocket ${name(victim)}.`);
  player.getMovementQueue().reset();
  player.setPositionToFace?.(victim.getLocation());
  Kit.animate(player, 881);
  const loot = victim.getInventory().getItems().filter((one) => one && one.getId() > 0);
  if (!loot.length || !Rules.picks(own, theirs, random)) return message(player, `You fail to pick ${name(victim)}'s pocket.`);
  const { itemId, amount } = ((one) => ({ itemId: one.getId(), amount: one.getAmount() }))(loot[random(loot.length)]);
  if (!Kit.fits(player, itemId, amount)) return message(player, "You don't have enough inventory space.");
  take(victim, itemId, amount);
  give(player, itemId, amount);
  message(player, `You pick ${name(victim)}'s pocket.`);
}
/** Whether someone of the same team stands near; says so if not. */
function friend({ player, game, team }, target) {
  if (game.members.get(target)?.team !== team) return void message(player, "You cannot give an item to a player on the opposite team!");
  return distance(at(player), at(target)) <= 3 || void message(player, "They are too far away.");
}
function hand(member, target, itemId, amount) {
  const { player } = member;
  if (!friend(member, target)) return;
  if (!Kit.fits(target, itemId, amount)) return message(player, `${name(target)} can't carry that.`);
  take(player, itemId, amount);
  give(target, itemId, amount);
  message(target, `${name(player)} gives you something.`);
}
/** It gives back what it carries first. */
function sendAway(member) {
  if (member.familiar.load.length) Familiars.unload(member);
  Familiars.dismiss(member, "You send your familiar away.");
}
/** What a clay familiar can do for its owner: its talk option, and the details of the orb. */
function ask(member) {
  const { player, familiar } = member, still = (work) => [Talk.run(() => { if (member.familiar === familiar) work(member); })];
  Talk.start(server(), player, id(`familiar-${familiar.kind}`), [Talk.choose(["Store my clay.", still(Familiars.store)], ["Give me what you carry.", still(Familiars.unload)], ["Go away.", still(sendAway)], ["Nothing."])]);
}
/** The orb of the Summoning plugin does for a clay familiar what it does for any other. */
function orb() {
  const order = (work) => (player) => { const member = memberOf(player); member.familiar ? work(member) : message(player, "You don't have a follower."); };
  const cast = order((member) => count(member.player, "deposit-scroll") ? Familiars.send(member) : message(member.player, "You don't have a deposit scroll."));
  Summon.onOrb((player) => memberOf(player) !== null, {
    call: order(Familiars.call), details: order(ask), talk: order(ask), burden: order(ask), take: order(Familiars.unload), cast,
    dismiss: order(sendAway),
  });
}
const meals = new WeakMap();
function eat(player, kind) {
  const now = core().World.getProcessCycle();
  if (!memberOf(player) || player.getHitpoints() <= 0 || (meals.get(player) ?? 0) > now) return;
  meals.set(player, now + FOOD.delay);
  take(player, `food-${kind}`);
  Kit.animate(player, 829);
  player.getCombat().delayAttack?.(FOOD.delay);
  const before = player.getHitpoints();
  player.heal(FOOD.heal * kind);
  message(player, player.getHitpoints() > before ? "You eat the food. It heals some health." : "You eat the food.");
}

function drinks(api) {
  const NAMES = { prayer: "Prayer potion", energy: "Energy potion", "super-attack": "Super attack", "super-strength": "Super strength", ranging: "Ranging potion", defence: "Defence potion", magic: "Magic potion" };
  for (const potion of POTIONS) {
    const chain = [5, 4, 3, 2, 1].map((doses) => item(`${potion}-potion-${doses}`));
    if (NAMES[potion]) api.emitCustomEvent("potions:register-copy", { name: NAMES[potion], chain, pours: false });
    // Mends the familiar, and gives Summoning points where there is a Summoning skill.
    else api.emitCustomEvent("potions:register", { name: "Summoning potion (sacred clay)", chains: [chain], emptyItemId: VIAL, chuggable: false, effect: (player) => {
      const familiar = memberOf(player)?.familiar;
      if (Summon.isSkill()) Kit.setLevel(player, "SUMMONING", Math.max(level(player, "SUMMONING"), Math.min(Kit.real(player, "SUMMONING"), level(player, "SUMMONING") + Math.floor(Kit.real(player, "SUMMONING") / 4) + 7)));
      if (familiar) familiar.npc.setHitpoints(Math.min(familiar.row.hitpoints, familiar.npc.getHitpoints() + Math.ceil(familiar.row.hitpoints / 4) + 7));
    } });
  }
  const all = new Set(POTIONS.flatMap((potion) => CLASSES.map((doses) => item(`${potion}-potion-${doses}`))));
  // The glass shatters with the last dose.
  api.onCustomEvent("potions:drunk", ({ player, itemId }) => { if (all.has(itemId) && memberOf(player)) Kit.later(1, () => { if (memberOf(player)) take(player, VIAL, count(player, VIAL)); }); });
}

function start(api) {
  Camp.lay(api, Maps);
  Maps.lay(api, TEMPLATE.x, TEMPLATE.y, require("./template.json"));
  Maps.offer(api, TEMPLATE.x, TEMPLATE.y, require("./template.json"));
  Windows.start((player, row, kind, amount) => { const member = memberOf(player); if (member) member.game.make(member, row, kind, amount); },
    (player, target, itemId, amount) => { const member = memberOf(player); if (member) hand(member, target, itemId, Math.min(amount, count(player, itemId))); });
  Lobby.start();
  Rewards.start();
  api.persistAttribute(Lobby.POINTS, 0);
  api.persistAttribute(Lobby.BETRAYED, 0);
  api.persistAttribute("sc_inside", false);
  api.persistAttribute(People.TRAINED, false);

  const spawn = (one, place) => ({ id: one, position: place, type: 10, face: 0 });
  api.registerDefinitionSource("object_spawns", { name: "stealing-creation-deposit-box", load: () => [spawn(object("l39830"), CAMP.deposit)] });
  api.registerDefinitionSource("npc_spawns", { name: "stealing-creation-mystics", load: () => PEOPLE.map(([who, place]) => ({ id: id(who), x: place.x, y: place.y, level: place.z, wanderRadius: 1 })) });

  const works = clicks(), stiles = new Map(PENS.flatMap((pen, team) => pen.stiles.map((alias) => [object(alias), team])));
  api.onObjectInteraction((event) => {
    const { player, objectId } = event, where = event.location ?? event.object?.getLocation?.();
    if (event.handled || !where) return;
    const place = { x: where.x ?? where.getX(), y: where.y ?? where.getY(), z: where.z ?? 0 }, handle = (work) => { event.handled = true; work(); };
    if (stiles.has(objectId)) return handle(() => { const refusal = Lobby.climb(player, stiles.get(objectId)); if (refusal) say(player, refusal); });
    if (objectId === object("l39830")) return handle(() => depositBox(event));
    if (objectId === object("l39531") || objectId === object("l39532")) return handle(() => message(player, "You find nothing of interest."));
    if (objectId === object("l39515")) return handle(() => People.portal(player));
    const work = works.get(objectId), member = memberOf(player);
    if (!work) return;
    handle(() => { if (member && player.getHitpoints() > 0) work(member, event, place); });
  });

  for (const [who, talk] of Object.entries({ "head-mystic": People.head, "rewards-mystic": People.rewards, ...Object.fromEntries([1, 2, 3, 5].map((one) => [`mystic-${one}`, (player) => People.mystic(player, `mystic-${one}`)])) })) api.onNpcClick([id(who)], 1, ({ player }) => { talk(player); return true; });
  api.onNpcClick([id("mystic-2")], 3, ({ player, npc }) => { People.teleport(player, npc); return true; });
  api.onNpcClick([id("head-mystic")], 3, ({ player }) => { People.join(player); return true; });
  api.onNpcClick([id("rewards-mystic")], 3, ({ player }) => { Rewards.open(player); return true; });
  for (const kind of CLASSES) {
    api.onNpcClick([id(`manager-${kind}`)], 1, ({ player }) => { People.manager(player, `manager-${kind}`); return true; });
    api.onNpcClick([id(`manager-${kind}`)], 3, ({ player }) => { if (memberOf(player)) People.clay(player); return true; });
    const own = (player, npc) => { const member = memberOf(player); return member?.familiar?.npc === npc ? member : void message(player, "That isn't your familiar."); };
    api.onNpcClick([id(`familiar-${kind}-fight`)], 1, ({ player, npc }) => {
      const member = own(player, npc);
      if (member) ask(member);
      return true;
    });
    api.onNpcClick([id(`familiar-${kind}-fight`)], 3, ({ player, npc }) => { const member = own(player, npc); if (member) Familiars.store(member); return true; });
  }

  const foods = new Map(CLASSES.map((kind) => [item(`food-${kind}`), kind])), pouches = new Map(CLASSES.map((kind) => [item(`pouch-${kind}`), kind]));
  api.onItemAction((event) => {
    const { player, itemId, option } = event, member = memberOf(player);
    if (event.handled) return;
    if (foods.has(itemId) && option === "Eat") { event.handled = true; return eat(player, foods.get(itemId)); }
    if (pouches.has(itemId) && option === "Summon") { event.handled = true; return member && Familiars.summon(member, pouches.get(itemId)); }
    if (itemId === item("deposit-scroll") && option === "Use-on-familiar") { event.handled = true; if (member) Familiars.send(member); }
  });
  api.onItemOnObject((event) => {
    const member = memberOf(event.player), itemId = event.itemId ?? event.item?.getId?.();
    if (event.handled || !member || (event.objectId ?? event.object?.getId?.()) !== object("l39533")) return;
    event.handled = true;
    if (inOwnBase(member)) member.game.deposit(member, itemId);
  });
  api.onItemOnPlayer((event) => {
    const member = memberOf(event.player);
    if (event.handled || !member || !event.target) return;
    event.handled = true;
    const held = event.player.getInventory().getItems()[event.slot];
    if (held?.getId() === event.itemId) hand(member, event.target, event.itemId, held.getAmount());
  });
  api.onPlayerOption((event) => {
    const member = memberOf(event.player);
    if (event.handled || !member || event.option !== ROB && event.option !== GIVE) return;
    event.handled = true;
    if (event.option === ROB) return pickpocket(member, event.target);
    if (friend(member, event.target)) Windows.openGive(event.player, event.target);
  });
  const capes = new Set([item("cape-blue"), item("cape-red")]);
  api.onItemDropPolicy((event) => {
    if (event.handled || !memberOf(event.player)) return;
    event.handled = !(event.dropToGround = !capes.has(event.itemId));
  });

  orb();
  drinks(api);
  fighting(api, capes);

  for (const gone of ["onPlayerLogout", "onPlayerDisconnect"]) api[gone](({ player }) => { memberOf(player)?.game.leave(player); if (Lobby.leave(player)) player.moveTo(tile(CAMP.arrive)); });
  // A server that stopped in the middle of a game: what was made there stays there.
  api.onPlayerLogin(({ player }) => {
    if (player.getAttribute("sc_inside") === true && !memberOf(player)) {
      player.setAttribute("sc_inside", false);
      Island.empty(player);
      player.moveTo(tile(CAMP.arrive));
    } else if (PENS.some((pen) => inside(at(player), pen))) player.moveTo(tile(CAMP.arrive));
  });

  api.registerCommand("sc", (event) => {
    const { player, parts = [] } = event, [, what, value, more] = parts, member = memberOf(player);
    event.handled = true;
    if (!isAdmin(player)) return;
    if (what === "in") return player.moveTo(tile(CAMP.arrive));
    if (what === "players") { Lobby.settings.least = Math.max(1, Number(value) || Data.LEAST); return player.sendMessage(`A game needs ${Lobby.settings.least} players on each team.`); }
    if (what === "start") return Lobby.hurry();
    if (what === "skip") { if (member) member.game.left = Math.min(member.game.left, 5); return; }
    if (what === "points") return player.setAttribute(Lobby.POINTS, Math.max(0, Number(value) || 0));
    if (what === "give" && member) return give(player, value, Math.max(1, Number(more) || 1));
    player.sendMessage("::sc in | start | skip | players <number> | points <number> | give <name> <number>");
  }, core().PlayerRights?.ADMINISTRATOR, "Stealing Creation: in, start, skip, players, points, give.");
}

/** The deposit box opens as any other; "Deposit-all" banks what someone carries and wears at once. */
function depositBox({ player, option }) {
  if (option?.toLowerCase() !== "deposit-all") return server().emitCustomEvent("bank:open-deposit-box", { player, source: "stealing-creation" });
  if (server().emitCanBank(player, "deposit-box") === false) return;
  const full = [player.getInventory(), player.getEquipment()].filter((container) => container.getValidItems().length > 0);
  if (!full.length) return message(player, "You have nothing to deposit.");
  for (const container of full) core().Bank.depositItems(player, container, true);
  Kit.animate(player, 834);
}

/** Who may do what on the island. */
function fighting(api, capes) {
  const playerOf = (one) => one?.isPlayer?.() ? one.getAsPlayer() : null;
  const sides = (attacker, target) => { const one = memberOf(playerOf(attacker)), two = memberOf(playerOf(target)); return { one, two, same: one && two && one.game === two.game }; };
  const familiarOwner = (npc) => { for (const game of Island.games) for (const member of game.members.values()) if (member.familiar?.npc === npc) return member; return null; };
  api.onCanAttack((event) => {
    const { one, two, same } = sides(event.attacker, event.target), refuse = (text) => { event.allow = false; if (text) event.message = text; };
    if (one && event.target?.isNpc?.()) {
      const owner = familiarOwner(event.target.getAsNpc());
      if (!owner) return refuse("You can't attack that.");
      if (owner.team === one.team) return refuse("You can't attack your own team's familiars.");
      event.allow = true;
      return;
    }
    if (!one && !two) return;
    if (!same || one.game.over) return refuse();
    if (one.team === two.team) return refuse("You can't attack your own team.");
    if (two.hidden) return refuse("Your target is nowhere to be found.");
    if (one.game.sheltered(two)) return refuse("They are safe behind the walls of their team.");
    if (two.game.atKiln(two)) return refuse("They are busy at a creation kiln.");
    if (one.hidden && event.method?.type?.() !== undefined && event.method.type() !== core().CombatType.MELEE) return refuse("You can't aim at anyone from inside the fog.");
    event.allow = true;
  });
  api.onCustomEvent("combat:safe-pvp", (event) => { if (sides(event.attacker, event.target).same) Object.assign(event, { safe: true, place: "Stealing Creation" }); });
  api.onCustomEvent("bounty-hunter:weapon-area", (event) => { if (sides(event.attacker, event.target).same) event.allowed = true; });
  api.onPlayerDealtDamage(({ player, target, hit }) => {
    const member = memberOf(player), rival = memberOf(playerOf(target));
    if (member && rival && rival.game === member.game) member.game.hurt(member, Math.max(0, hit?.getTotalDamage?.() ?? 0));
  });

  /** The runes of the kiln pay for a spell: one kind for the four elements, one for all the rest. */
  const share = (items) => items.reduce(([elemental, catalytic, other], one) => ELEMENTAL.includes(one.getId()) ? [elemental + one.getAmount(), catalytic, other] : CATALYTIC.includes(one.getId()) ? [elemental, catalytic + one.getAmount(), other] : [elemental, catalytic, other + 1], [0, 0, 0]);
  api.registerSpellRuneSource({
    check(player, missing) {
      if (!memberOf(player)) return false;
      const [elemental, catalytic, other] = share(missing);
      return !other && count(player, "elemental-rune") >= elemental && count(player, "catalytic-rune") >= catalytic;
    },
    consume(player, missing) {
      const [elemental, catalytic] = share(missing);
      if (elemental) take(player, "elemental-rune", elemental);
      if (catalytic) take(player, "catalytic-rune", catalytic);
    },
  });
  // Bows and arrows of clay.
  const { RangedWeapon, Ammunition, Graphic, GraphicHeight } = core();
  const like = ["BRONZE", "IRON", "STEEL", "MITHRIL", "ADAMANT"].map((metal) => Ammunition[`${metal}_ARROW`]);
  const arrows = CLASSES.map((kind) => new Ammunition(item(`arrows-${kind}`), new Graphic([19, 18, 20, 21, 22][kind - 1], 0, GraphicHeight.HIGH), [10, 9, 11, 12, 13][kind - 1], like[kind - 1].getStrength()));
  CLASSES.forEach((kind) => new RangedWeapon([item(`bow-${kind}`)], arrows, RangedWeapon.YEW_LONGBOW.getType()));

  const wield = new Map(Object.entries(WIELD).flatMap(([what, skill]) => CLASSES.map((kind) => [item(`${what}-${kind}`), [skill, levelFor(kind)]])));
  api.onCanEquip((event) => {
    const { player } = event, member = memberOf(player), itemId = event.item?.getId?.();
    if (!member) return;
    const [skill, needed] = wield.get(itemId) ?? [];
    if (event.slot === core().Equipment.CAPE_SLOT && !capes.has(itemId)) { event.allow = false; return message(player, "You can't remove your team's colours."); }
    if (skill && Kit.real(player, skill) < needed) { event.allow = false; message(player, `You need level ${needed} ${Windows.title(skill.toLowerCase())} to use this.`); }
  });
  api.onCanUnequip((event) => { if (memberOf(event.player) && capes.has(event.item?.getId?.())) { event.allow = false; message(event.player, "You can't remove your team's colours."); } });

  const busy = (player) => memberOf(player) || Lobby.penOf(player) >= 0;
  api.onCustomEvent("random-events:eligibility", (request) => { if (busy(request.player)) request.allowed = false; });
  api.onCanTeleport((event) => { if (!busy(event.player)) return; event.allow = false; message(event.player, "A magical force prevents you from teleporting from here."); });
  api.onCanTrade((event) => { if (busy(event.player) || event.target && busy(event.target)) event.allow = false; });
  api.onCanBank((event) => { if (busy(event.player)) event.allow = false; });
  api.onCustomEvent("presets:can-use", (event) => { if (event.player && busy(event.player)) { event.allow = false; event.message = "You can't load a preset here."; } });
  api.onCustomEvent("magic:can-telekinetic-grab", (event) => { if (memberOf(event.player)) event.allow = false; });
  api.onCanGainExperience((event) => { if (memberOf(event.player)) event.allow = false; });

  api.onCustomEvent("player:death-began", ({ player, killer }) => {
    const member = memberOf(player);
    if (!member) return;
    member.dying = true;
    member.killer = playerOf(killer);
    const { PrayerHandler } = core();
    member.protects = PrayerHandler.isActivated(player, PrayerHandler.PROTECT_ITEM);
  });
  api.onShouldDropItemsOnDeath((event) => { if (memberOf(event.player) || event.player.getAttribute("sc_inside") === true) event.shouldDrop = false; });
  api.onCustomEvent("player:death-bones", (event) => { if (memberOf(event.player)) event.allow = false; });
  api.onPlayerDeath((event) => {
    const { player } = event, member = memberOf(player);
    if (!member) {
      // The game ended while they fell.
      if (!inside(at(player), CAMP)) return;
      event.handled = true;
      return Kit.restore(player);
    }
    event.handled = true;
    member.game.died(member, playerOf(event.killer) ?? member.killer);
  });
}

module.exports = { start };
