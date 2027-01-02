"use strict";

// Reggie's shop and what its things do. docs/MECHANICS.md has the numbers and where they come from.

const { id, as, api, core } = require("./Game.js");
const { count, give, take, fits, worn, wear, gain } = require("./Kit.js");
const { shop } = require("./Board.js");

const STAGES = [100, 80, 60, 40, 20, 0], USED = "fog_used";
const message = (player, text) => player.getPacketSender().sendMessage(text);
const title = (text) => text[0].toUpperCase() + text.slice(1).replaceAll("-", " ");

/** What wears out in stages: [alias, price, price to recharge, uses for each stage, slot, what uses it]. */
const WORN = [
  ...[["druidic-mage", [100, 300, 200], 700, "cast"], ["combat", [50, 150, 100], 20, "saved"], ["battle", [250, 1500, 1000], 100, "saved"]].flatMap(([set, prices, uses, by]) =>
    [["hood", "HEAD_SLOT"], ["top", "BODY_SLOT"], ["bottom", "LEG_SLOT"]].map(([part, slot], index) => ({ alias: `${set}-${part}`, set, price: prices[index], recharge: prices[index] / 10, uses, slot, by }))),
  ...[["green", 150], ["blue", 200], ["red", 300], ["black", 500]].map(([colour, price]) => ({ alias: `${colour}-coif`, price, recharge: price / 10, uses: 700, slot: "HEAD_SLOT", by: "fight" })),
  ...[["adamant-spikeshield", 50], ["adamant-berserker-shield", 100], ["rune-spikeshield", 200], ["rune-berserker-shield", 300]].map(([alias, price]) => ({ alias, price, recharge: price / 10, uses: 700, slot: "SHIELD_SLOT", by: "fight" })),
];
const SETS = { battle: 0.2, combat: 0.075 };
/** Both sets supply these runes only. */
const SUPPLIED = [558, 560, 562, 565];
const GAUNTLETS = [["bronze", 15, 3], ["iron", 30, 5], ["steel", 50, 8], ["black", 75, 13], ["mithril", 100, 17], ["adamant", 150, 25], ["rune", 200, 35], ["dragon", 300, 50]];
const HERB = { irit: [75, 209], avantoe: [100, 211], kwuarm: [200, 213], cadantine: [200, 215] };
const FISH = { swordfish: 371, shark: 383 };
const RUNES = { air: [556, 5], water: [555, 6], earth: [557, 6.5] };
const GLOVES = [...Object.entries(HERB).map(([key, [price]]) => [`${key}-gloves`, price, 100]), ...Object.keys(FISH).map((key) => [`${key}-gloves`, 200, 1000]), ["dragon-slayer-gloves", 200, 1000], ...Object.keys(RUNES).map((key) => [`${key}-runecrafting-gloves`, 75, 1000])];
const GRIMY = [199, 201, 203, 205, 207, 3049, 209, 211, 213, 3051, 215, 2485, 217, 219];
const DRAGON = { experience: 1.15, attack: 1.1, special: 0.9 };
const BIND = { chance: 0.15, spells: ["bind", "snare", "entangle"] };

/** Item id to what it is and how worn. */
const pieces = new Map(), gloves = new Map(), gauntlets = new Map(), broken = new Map();


function stock() {
  const rows = [];
  for (const row of WORN) rows.push({ item: as("item", `${row.alias}-100`), name: title(row.alias), price: row.price });
  for (const [metal, price] of GAUNTLETS) rows.push({ item: as("item", `${metal}-gauntlets`), name: title(`${metal}-gauntlets`), price });
  for (const [alias, price] of GLOVES) rows.push({ item: as("item", alias), name: title(alias), price, single: true });
  return rows;
}
function owns(player, itemId) {
  return [player.getInventory(), player.getEquipment(), ...(player.getBanks?.() ?? [])].some((container) => container?.getItems?.().some((item) => item?.getId() === itemId));
}
function buy(player, row, amount) {
  let wanted = Math.min(Math.trunc(amount), 28);
  if (!(wanted > 0)) return;
  if (row.single) {
    if (owns(player, row.item)) return message(player, "You can only have one pair of these gloves at a time.");
    wanted = 1;
  }
  if (count(player, "token") < wanted * row.price) return message(player, `You need ${(wanted * row.price).toLocaleString("en-US")} tokens to buy that.`);
  if (!fits(player, row.item, wanted)) return message(player, "You don't have enough inventory space.");
  take(player, "token", wanted * row.price);
  give(player, row.item, wanted);
  message(player, `You buy ${wanted === 1 ? "" : `${wanted} x `}${row.name.toLowerCase()} for ${(wanted * row.price).toLocaleString("en-US")} tokens.`);
}

/** Uses up something that is worn: the next stage once enough uses are gone, and dust after the last for gloves. */
function use(player, slot, amount = 1) {
  const item = worn(player, slot), itemId = item?.getId();
  const piece = pieces.get(itemId), pair = gloves.get(itemId);
  if (!piece && !pair) return;
  const used = (Number(item.getMetaValue(USED)) || 0) + amount;
  if (used < (piece ?? pair).uses) return item.setMetaValue(USED, used);
  if (pair) {
    wear(player, slot, null);
    return message(player, "The charges in your gloves have been used up, and they crumble to dust.");
  }
  if (piece.stage >= 5) return;
  wear(player, slot, `${piece.alias}-${STAGES[piece.stage + 1]}`);
  message(player, piece.stage === 4 ? `Your ${title(piece.alias).toLowerCase()} has fully degraded.` : `Your ${title(piece.alias).toLowerCase()} degrades.`);
}
const charged = (player, slot) => { const piece = pieces.get(worn(player, slot)?.getId()); return piece && piece.stage < 5 ? piece : null; };
const wearsSet = (player, set) => ["HEAD_SLOT", "BODY_SLOT", "LEG_SLOT"].every((slot) => charged(player, slot)?.set === set);
const useSet = (player) => ["HEAD_SLOT", "BODY_SLOT", "LEG_SLOT"].forEach((slot) => use(player, slot));
const pair = (player) => gloves.get(worn(player, "HANDS_SLOT")?.getId())?.key;

/** What a pack full of worn things costs to recharge: [[slot, item to get, cost]]. */
function repairs(player) {
  return player.getInventory().getItems().flatMap((item, slot) => {
    const itemId = item?.getId(), piece = pieces.get(itemId), metal = broken.get(itemId);
    if (metal) return [[slot, metal.item, metal.cost]];
    return piece && (piece.stage > 0 || Number(item.getMetaValue(USED)) > 0) ? [[slot, as("item", `${piece.alias}-100`), piece.recharge]] : [];
  });
}
function recharge(player, slots = null) {
  const list = repairs(player).filter(([slot]) => !slots || slots.includes(slot)), cost = list.reduce((sum, [, , price]) => sum + price, 0);
  if (!list.length || count(player, "token") < cost) return false;
  take(player, "token", cost);
  for (const [slot, item] of list) player.getInventory().setItem(slot, new (core().Item)(item, 1));
  player.getInventory().refreshItems();
  return true;
}
/** Takes the charge out of one thing, so that it can be traded. */
function empty(player, slot) {
  const itemId = player.getInventory().getItems()[slot]?.getId(), piece = pieces.get(itemId), metal = gauntlets.get(itemId);
  const next = metal ? metal.worn : piece && piece.stage < 5 ? as("item", `${piece.alias}-0`) : null;
  if (next === null) return false;
  player.getInventory().setItem(slot, new (core().Item)(next, 1));
  player.getInventory().refreshItems();
  return true;
}
const canRecharge = (itemId) => broken.has(itemId) || pieces.has(itemId);
const canEmpty = (itemId) => gauntlets.has(itemId) || pieces.get(itemId)?.stage < 5;

/** Casting: the runes of a cast are known just before they are taken. */
const costs = new WeakMap(), owed = new WeakMap();
function saveRunes(event) {
  const { player, offensive, saved } = event;
  if (!offensive || !player?.isPlayer?.()) return;
  if (wearsSet(player, "druidic-mage")) useSet(player);
  const set = ["battle", "combat"].find((one) => wearsSet(player, one)), runes = (costs.get(player) ?? []).filter((item) => SUPPLIED.includes(item.getId()));
  owed.delete(player);
  if (saved || !set || !runes.length || Math.random() >= SETS[set]) return;
  owed.set(player, runes.map((item) => [item.getId(), item.getAmount()]));
}
/**
 * Once the runes are taken, from the pack or a rune pouch, what the robes saved goes into the pack. Before that the pack could not
 * tell a pouch's runes apart: the pouch would still be emptied. Without room for them nothing is saved, and no charge used.
 */
function giveRunes({ player }) {
  const runes = owed.get(player);
  if (!runes) return;
  owed.delete(player);
  const pack = player.getInventory();
  // In a match the game's own runes paid for the cast: those come back, never the rune that the spell names.
  if (require("./Match.js").sideOf(player)) {
    const amount = runes.reduce((sum, [, one]) => sum + one, 0);
    if (!fits(player, "catalytic-rune", amount)) return;
    give(player, "catalytic-rune", amount);
    return useSet(player);
  }
  let given = 0;
  for (const [itemId, amount] of runes) {
    if (!pack.getAmount(itemId) && !pack.getFreeSlots()) continue;
    pack.add(new (core().Item)(itemId, amount), true);
    given++;
  }
  if (given) useSet(player);
}
function betterBind(event) {
  const attacker = event.attacker?.isPlayer?.() ? event.attacker : null;
  if (!attacker || event.forceAccurate || !wearsSet(attacker, "druidic-mage")) return;
  const combat = attacker.getCombat(), spell = combat.getCastSpell?.() ?? combat.getSelectedSpell?.() ?? combat.getPreviousCast?.();
  const called = String(core().CacheDefinitions.getSpellName?.(-1, spell?.spellId?.()) ?? core().CacheDefinitions.getSpellName?.(spell?.spellId?.(), -1) ?? "").toLowerCase();
  if (BIND.spells.includes(called) && Math.random() < BIND.chance) event.forceAccurate = true;
}
function fought({ attacker, target }) {
  for (const one of [attacker, target]) if (one?.isPlayer?.()) for (const slot of ["HEAD_SLOT", "SHIELD_SLOT"]) if (charged(one, slot)?.by === "fight") use(one, slot);
}
/** Gauntlets lose their charge when their owner dies, but not in a safe place. */
function died({ player, itemsLost }) {
  if (!itemsLost) return;
  for (const container of [player.getInventory(), player.getEquipment()]) {
    let changed = false;
    container.getItems().forEach((item, slot) => {
      const found = gauntlets.get(item?.getId());
      if (found) { container.setItem(slot, new (core().Item)(found.worn, 1)); changed = true; }
    });
    if (changed) container.refreshItems();
  }
}
function herbs({ player, drops }) {
  const key = player?.isPlayer?.() && pair(player);
  if (!key || !HERB[key]) return;
  for (const drop of drops) {
    if (!GRIMY.includes(drop.itemId) || Math.random() >= 0.5) continue;
    drop.itemId = HERB[key][1];
    use(player, "HANDS_SLOT");
  }
}
function caught({ player, itemId, amount = 1 }) {
  const key = pair(player);
  if (!key || FISH[key] !== itemId) return;
  gain(player, "FISHING", 100 * amount);
  use(player, "HANDS_SLOT", amount);
}
function crafted({ player, runeId, rolls }) {
  const key = pair(player), [rune, experience] = RUNES[key?.replace("-runecrafting", "")] ?? [];
  if (rune !== runeId || !(rolls > 0)) return;
  // In the Great Orb Project, which doubles everything, the gloves make it three times as much and not four.
  const game = { player, result: false };
  api().emitCustomEvent("great-orb-project:playing", game);
  const left = 1000 - (Number(worn(player, "HANDS_SLOT").getMetaValue(USED)) || 0), essence = Math.min(rolls, left);
  gain(player, "RUNECRAFTING", essence * experience * (game.result ? 0.5 : 1));
  use(player, "HANDS_SLOT", essence);
}
const dragon = (npc) => /dragon|drake|wyvern|hydra|vorkath/i.test(npc.getAsNpc().getDefinition?.()?.getName?.() ?? "");
/** A dragon that is this player's Slayer task, while they wear the gloves for it. */
function hunts(player, npc = player?.getCombat?.().getTarget?.()) {
  if (!player?.isPlayer?.() || pair(player) !== "dragon-slayer" || !npc?.isNpc?.() || !dragon(npc)) return false;
  const request = { player, npc, assignedOnly: true, onTask: false };
  api().emitCustomEvent("slayer:on-task", request);
  return request.onTask === true;
}

let open = null;
function start() {
  const server = api();
  for (const row of WORN) STAGES.forEach((stage, index) => pieces.set(as("item", `${row.alias}-${stage}`), { ...row, stage: index }));
  for (const [alias, , uses] of GLOVES) gloves.set(as("item", alias), { key: alias.replace(/-gloves$/, ""), uses });
  for (const [metal, , cost] of GAUNTLETS) {
    const item = as("item", `${metal}-gauntlets`), gone = as("item", `worn-out-${metal}-gauntlets`);
    gauntlets.set(item, { worn: gone });
    broken.set(gone, { item, cost });
  }
  const rows = stock().map((row) => ({ ...row, number: row.price, price: `${row.price.toLocaleString("en-US")} tokens` }));
  open = shop(server, id("shop"), "Reggie's rewards", rows, ["Buy-1", "Buy-X"], (player, row, option) => {
    const sold = { ...row, price: row.number };
    if (option !== 2) return buy(player, sold, 1);
    player.setEnteredAmountAction({ execute: (amount) => { buy(player, sold, amount); open(player); } });
    player.getPacketSender().sendEnterAmountPrompt("Enter amount:");
  }, (player) => `Tokens: ${count(player, "token").toLocaleString("en-US")}`);

  server.onCustomEvent("magic:spell-cost", ({ player, items }) => costs.set(player, [...items]));
  server.onCustomEvent("magic:rune-saving", saveRunes);
  server.onCustomEvent("magic:cast-committed", giveRunes);
  server.onCombatHitRoll(betterBind);
  server.onCombatHitResolved(fought);
  server.onCustomEvent("player:death-dangerous", died);
  server.onCustomEvent("npc-drops:roll", herbs);
  server.onCustomEvent("fishing:success", caught);
  server.onCustomEvent("runecrafting:success", crafted);
  const stronger = (entity, roll) => hunts(entity) ? Math.floor(roll * DRAGON.attack) : roll;
  server.registerMeleeAttackAccuracyModifier(stronger);
  server.registerRangedAttackAccuracyModifier(stronger);
  server.registerMagicAttackAccuracyModifier(stronger);
  server.onCustomEvent("combat-special:cost", (event) => { if (event.cost > 0 && hunts(event.player)) event.cost = Math.floor(event.cost * DRAGON.special); });
  server.onCustomEvent("slayer:task-kill", (kill) => {
    if (pair(kill.player) !== "dragon-slayer" || !dragon(kill.npc)) return;
    kill.xp *= DRAGON.experience;
    use(kill.player, "HANDS_SLOT");
  });
}

module.exports = { start, open: (player) => open(player), stock, buy, use, repairs, recharge, empty, canRecharge, canEmpty, STAGES, USED, WORN, GLOVES, GAUNTLETS, _test: { saveRunes, giveRunes, herbs, caught, crafted, died, fought } };
