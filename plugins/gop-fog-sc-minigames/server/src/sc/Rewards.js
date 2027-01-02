"use strict";

// The rewards mystic's wares: tools and equipment of sacred clay that double experience until they are used up.

const { id, as, api, core } = require("./Game.js");
const Kit = require("./Kit.js");
const { at, distance, give, fits, real } = Kit;
const { shop } = require("./Board.js");
const Talk = require("./Talk.js");
const Lobby = require("./Lobby.js");

/** What is left of an item, 0 to 1, and for a volatile tool what is left when it turns back. */
const USED = "sc_used", TURNS = "sc_turns";
const message = (player, text) => player.getPacketSender().sendMessage(text);
const FULL = 24450, VOLATILE = 1.2, STEP = 0.1, TOOL_LEVEL = 40, RECHARGE = 20;
/** Each tool with the bonus experience that it holds for its skills. */
const TOOLS = [
  { key: "hatchet", label: "Hatchet", skills: { WOODCUTTING: 17500 } },
  { key: "butterfly-net", label: "Butterfly net", skills: { HUNTER: 2500 } },
  { key: "hammer", label: "Hammer", skills: { SMITHING: 32062, CONSTRUCTION: 25375 } },
  { key: "harpoon", label: "Harpoon", skills: { FISHING: 11750 } },
  { key: "fletching-knife", label: "Fletching knife", skills: { FLETCHING: 42500 } },
  { key: "needle", label: "Needle", skills: { CRAFTING: 21950 } },
  { key: "pickaxe", label: "Pickaxe", skills: { MINING: 7000 } },
];
const PARTS = [
  { key: "body", label: "body", forms: { Melee: "sacred-platebody", Ranged: "sacred-body", Magic: "sacred-robe-top" }, price: 30 },
  { key: "legs", label: "legs", forms: { Melee: "sacred-platelegs", Ranged: "sacred-chaps", Magic: "sacred-robe-bottom" }, price: 28 },
  { key: "head", label: "helm", forms: { Melee: "sacred-helm", Ranged: "sacred-coif", Magic: "sacred-hat" }, price: 24 },
  { key: "weapon", label: "weapon", forms: { Melee: "sacred-scimitar", Ranged: "sacred-bow", Magic: "sacred-staff" }, price: 26 },
  // The shields of 2011 have no experience in them: their charge is for the hits they take.
  { key: "shield", label: "shield", forms: { Melee: "sacred-shield-melee", Ranged: "sacred-shield-ranged", Magic: "sacred-shield-magic" }, price: 200, recharge: 200, hits: 6000, empty: "sacred-shield-inactive" },
];
const WARES = [["volatile-tool", "Volatile tool", 20], ["proto-tool", "Proto-tool", 20], ...PARTS.map(({ key, label, forms, price }) => [forms.Melee, key === "weapon" ? "Morphic weapon" : `Morphic ${label}`, price])];
const COMBAT = ["ATTACK", "STRENGTH", "DEFENCE", "HITPOINTS", "RANGED", "MAGIC"];

const tools = new Map(), parts = new Map();
/** The tool someone works with right now, by skill: what the gathering plugins asked for, or the work at hand. */
const working = new WeakMap();

const used = (item) => Math.min(1, Math.max(0, Number(item.getMetaValue(USED)) || 0));
const left = (item) => 1 - used(item);
const holders = (player) => [[player.getInventory(), false], [player.getEquipment(), true]];
function find(player, itemIds) {
  for (const [container, worn] of holders(player).reverse()) {
    const slot = container.getItems().findIndex((item) => item && itemIds.has(item.getId()));
    if (slot >= 0) return { container, slot, worn, item: container.getItems()[slot] };
  }
  return null;
}
/** Another form with the same charge. */
function turn(player, { container, slot, worn }, alias, charge, more = {}) {
  const item = new (core().Item)(alias === null ? -1 : id(alias), alias === null ? 0 : 1);
  if (alias !== null) for (const [key, value] of Object.entries({ [USED]: 1 - charge, ...more })) item.setMetaValue(key, value);
  container.setItem(slot, item).refreshItems();
  if (worn) Kit.refreshWorn(player);
}
const nameOf = (itemId) => core().ItemDefinition.forId(itemId).getName().toLowerCase();

// ---- Tools
function becomeTool(player, held, tool, volatile) {
  const charge = left(held.item), level = Object.keys(tool.skills).some((skill) => real(player, skill) >= TOOL_LEVEL);
  if (!level) message(player, `You need level ${TOOL_LEVEL} in ${Object.keys(tool.skills).map((one) => one.toLowerCase()).join(" or ")} to use this tool.`);
  turn(player, held, `${volatile ? "volatile" : "sacred"}-${tool.key}`, charge, volatile ? { [TURNS]: Math.max(0, charge - STEP) } : {});
  message(player, `Your tool transforms into a ${tool.label.toLowerCase()}.`);
}
function transformTool(player, itemId, slot) {
  const held = { container: player.getInventory(), slot, worn: false, item: player.getInventory().getItems()[slot] };
  if (held.item?.getId() !== itemId) return;
  if (itemId === as("item", "volatile-tool")) return becomeTool(player, held, TOOLS[Kit.random(TOOLS.length)], true);
  if (itemId === as("item", "proto-tool")) {
    const pages = [TOOLS.slice(0, 4), TOOLS.slice(4)];
    const still = () => player.getInventory().getItems()[slot] === held.item;
    const ask = (page) => Talk.choose(...pages[page].map((tool) => [tool.label, [Talk.run(() => { if (still()) becomeTool(player, held, tool, false); })]]), ["More...", [Talk.run(() => Talk.start(api(), player, id("rewards-mystic"), [ask(1 - page)]))]]);
    return Talk.start(api(), player, id("rewards-mystic"), [ask(0)]);
  }
  const { volatile } = tools.get(itemId);
  if (!volatile) { turn(player, held, "proto-tool", left(held.item)); return message(player, "Your tool turns back into a proto-tool."); }
  const charge = Math.max(0, Number(held.item.getMetaValue(TURNS)) || 0), percent = Math.round((left(held.item) - charge) * 100);
  Talk.start(api(), player, id("rewards-mystic"), [Talk.note(`If you turn it back now, your tool loses ${percent}% of its charge.`), Talk.choose(["Turn it back.", [Talk.run(() => {
    if (player.getInventory().getItems()[slot] !== held.item) return;
    if (charge <= 0.0001) { turn(player, held, null, 0); return message(player, "Your tool crumbles to dust."); }
    turn(player, held, "volatile-tool", charge);
  })]], ["Keep it as it is."])]);
}
/** Experience in a tool's skill: more of it, and a piece of the charge. */
function toolBonus(event) {
  const { player, skill } = event, work = working.get(player)?.get(skill);
  if (!work || !work.still()) return;
  const held = find(player, work.ids);
  if (!held) return;
  const { tool, volatile } = tools.get(held.item.getId()), name = Object.keys(tool.skills).find((one) => core().Skill[one] === skill);
  if (!name || real(player, name) < TOOL_LEVEL) return;
  const rate = volatile ? VOLATILE : 1, holds = tool.skills[name] * (volatile ? VOLATILE : 1);
  event.multiplier = (Number.isFinite(event.multiplier) ? event.multiplier : 1) * (1 + rate);
  if (event.preview) return;
  const now = left(held.item) - event.experience * rate / holds;
  if (now <= 0) { turn(player, held, null, 0); return message(player, `Your ${nameOf(held.item.getId())} has been used up, and crumbles to dust.`); }
  if (volatile && now <= (Number(held.item.getMetaValue(TURNS)) || 0)) {
    turn(player, held, "volatile-tool", now);
    return message(player, "Your tool turns back into a volatile tool.");
  }
  held.item.setMetaValue(USED, 1 - now);
}
const idsOf = (key) => new Set([as("item", `sacred-${key}`), as("item", `volatile-${key}`)]);
const has = (player, key, skill) => real(player, skill) >= TOOL_LEVEL && find(player, idsOf(key));
function works(player, skill, key, still) {
  if (!working.has(player)) working.set(player, new Map());
  working.get(player).set(core().Skill[skill], { ids: idsOf(key), still });
}
/** Gathering plugins ask for a tool when someone carries none of their own. */
function standIn(list, answer, key, skill, like, move) {
  return (request) => {
    const { player } = request;
    const model = request[list]?.find(like);
    const held = has(player, key, skill), place = held && at(player);
    if (request[answer] || !model || !held) return;
    request[answer] = { ...model, ...move(held.item.getId()) };
    works(player, skill, key, () => { const here = at(player); return here.z === place.z && distance(here, place) <= 1 && !ownTool(player, request[list]); });
  };
}
const ownTool = (player, list) => { const ids = new Set(list.flatMap((row) => row.ids ?? [row.id])); return !!find(player, ids); };

// ---- Equipment
function transformPart(player, itemId, slot, worn) {
  const container = worn ? player.getEquipment() : player.getInventory(), item = container.getItems()[slot];
  if (item?.getId() !== itemId) return;
  if (left(item) <= 0) return message(player, "This has no charge left to transform. The rewards mystic can recharge it.");
  const now = parts.get(itemId).form;
  const pick = (form) => Talk.run(() => {
    if (container.getItems()[slot] !== item) return;
    // What you wear changes together.
    const pieces = worn ? player.getEquipment().getItems().map((one, index) => ({ container, slot: index, worn: true, item: one })).filter((one) => parts.has(one.item?.getId()) && left(one.item) > 0) : [{ container, slot, worn: false, item }];
    for (const piece of pieces) turn(player, piece, parts.get(piece.item.getId()).part.forms[form], left(piece.item));
    message(player, `Your sacred clay transforms into ${form === "Magic" ? "a mage's" : form === "Ranged" ? "a ranger's" : "a warrior's"} equipment.`);
  });
  const allowed = (form) => !worn || real(player, form === "Melee" ? "ATTACK" : form.toUpperCase()) >= TOOL_LEVEL;
  Talk.start(api(), player, id("rewards-mystic"), [Talk.choose(...["Melee", "Ranged", "Magic"].filter((form) => form !== now).map((form) => [form, [allowed(form) ? pick(form) : Talk.note(`You need level ${TOOL_LEVEL} ${form === "Melee" ? "Attack" : form} to wear that.`)]]), ["Cancel"])]);
}
function partBonus(event) {
  const { player } = event, charged = player.getEquipment().getItems().filter((item) => parts.has(item?.getId()) && !parts.get(item.getId()).part.hits && left(item) > 0);
  const nowhere = { player, allowed: true };
  api().emitCustomEvent("stealing-creation:double-experience", nowhere);
  if (!charged.length || !nowhere.allowed || /pest control/i.test(player.getArea()?.getName?.() ?? "")) return;
  event.multiplier = (Number.isFinite(event.multiplier) ? event.multiplier : 1) * 2;
  if (event.preview) return;
  for (const item of charged) {
    const now = left(item) - event.experience / charged.length / FULL;
    item.setMetaValue(USED, now <= 0 ? 1 : 1 - now);
    if (now <= 0) message(player, `<col=ff0000>Your ${nameOf(item.getId())} has run out of charge.`);
  }
}

/** A hit on someone with a shield of sacred clay. */
function block({ target }) {
  const player = target?.isPlayer?.() ? target : null, item = player && Kit.worn(player, "SHIELD_SLOT"), part = parts.get(item?.getId())?.part;
  if (!part?.hits || left(item) <= 0) return;
  const now = left(item) - 1 / part.hits;
  if (now > 0.000001) return item.setMetaValue(USED, 1 - now);
  turn(player, find(player, new Set([item.getId()])), part.empty, 0);
  message(player, "<col=ff0000>Your sacred clay shield has run out of charge.");
}

// ---- The shop
const costOf = (itemId) => parts.get(itemId)?.part.recharge ?? RECHARGE;
const known = (itemId) => tools.has(itemId) || parts.has(itemId) || itemId === as("item", "proto-tool") || itemId === as("item", "volatile-tool");
function buy(player, row) {
  if (Lobby.points(player) < row.number) return message(player, `You need ${row.number} reward points for that, but you only have ${Lobby.points(player)}.`);
  if (!fits(player, row.item)) return message(player, "You don't have enough inventory space.");
  Lobby.spend(player, row.number);
  give(player, row.item);
  message(player, `You exchange ${row.number} points for a ${row.name.toLowerCase()}.`);
}
const worn = (player) => player.getInventory().getItems().map((item, slot) => ({ item, slot })).filter(({ item }) => known(item?.getId()) && used(item) > 0);
function recharge(player, { item, slot }) {
  if (player.getInventory().getItems()[slot] !== item) return false;
  const cost = costOf(item.getId());
  if (Lobby.points(player) < cost) { message(player, `You need ${cost} reward points to recharge that.`); return false; }
  Lobby.spend(player, cost);
  turn(player, { container: player.getInventory(), slot, worn: false }, tools.get(item.getId())?.volatile ? "volatile-tool" : aliasOf(item.getId()), 1);
  message(player, `The mystic recharges your ${nameOf(item.getId())}.`);
  return true;
}
const aliases = new Map(), aliasOf = (itemId) => aliases.get(itemId);
function chargeText(player, item) {
  message(player, `Your ${nameOf(item.getId())} has ${Math.ceil(left(item) * 100)}% of its charge left.`);
}

let open = null;
function start() {
  const server = api();
  for (const alias of ["proto-tool", "volatile-tool"]) aliases.set(as("item", alias), alias);
  for (const tool of TOOLS) for (const kind of ["sacred", "volatile"]) { const alias = `${kind}-${tool.key}`; tools.set(as("item", alias), { tool, volatile: kind === "volatile" }); aliases.set(as("item", alias), alias); }
  for (const part of PARTS) for (const [form, alias] of Object.entries(part.forms)) { parts.set(as("item", alias), { part, form }); aliases.set(as("item", alias), alias); }
  // One without charge becomes the melee shield again when it is recharged.
  for (const part of PARTS) if (part.empty) { parts.set(as("item", part.empty), { part, form: null }); aliases.set(as("item", part.empty), part.forms.Melee); }
  const rows = WARES.map(([alias, name, price]) => ({ item: as("item", alias), name, number: price, price: `${price} points` }));
  open = shop(server, id("shop"), "Stealing Creation rewards", rows, ["Buy"], (player, row) => buy(player, row), (player) => `Reward points: ${Lobby.points(player)}`);

  const { ItemIdentifiers: I, RangedWeapon, Ammunition, Skill } = core();
  // A yew bow in all but looks.
  const arrows = ["BRONZE", "IRON", "STEEL", "MITHRIL", "ADAMANT", "RUNE"].map((metal) => Ammunition[`${metal}_ARROW`]);
  new RangedWeapon([as("item", "sacred-bow")], arrows, RangedWeapon.YEW_LONGBOW.getType());

  server.onCombatHitResolved(block);

  const animated = (key, anim) => (itemId) => ({ id: itemId, animation: new (core().Animation)(anim) });
  server.onCustomEvent("mining:tool", standIn("pickaxes", "pickaxe", "pickaxe", "MINING", (row) => row.id === I.ADAMANT_PICKAXE, animated("pickaxe", 628)));
  server.onCustomEvent("woodcutting:tool", standIn("axes", "axe", "hatchet", "WOODCUTTING", (row) => row.id === I.ADAMANT_AXE, (itemId) => ({ id: itemId })));
  server.onCustomEvent("fishing:tool", standIn("variants", "variant", "harpoon", "FISHING", (row) => row.ids?.includes(I.HARPOON), (itemId) => ({ ids: [itemId] })));
  // The needle, hammer and knife work along with the ordinary tool: the recipes look for that one (docs/CHOICES.md).
  server.onCustomEvent("crafting:use-thread", ({ player }) => { const { World } = core(), now = World.getProcessCycle(); if (has(player, "needle", "CRAFTING")) works(player, "CRAFTING", "needle", () => World.getProcessCycle() - now <= 1); });
  server.onCustomEvent("smithing:anvil-access", ({ player }) => { const place = at(player); if (has(player, "hammer", "SMITHING")) works(player, "SMITHING", "hammer", () => distance(at(player), place) <= 2); });
  const combat = new Set(COMBAT.map((name) => Skill[name]));
  server.onCanGainExperience((event) => {
    const { player, skill } = event;
    if (event.allow === false || !(event.experience > 0)) return;
    if (combat.has(skill)) return partBonus(event);
    for (const [name, key] of [["CONSTRUCTION", "hammer"], ["FLETCHING", "fletching-knife"], ["HUNTER", "butterfly-net"]]) if (skill === Skill[name] && has(player, key, name) && (name !== "HUNTER" || idsOf(key).has(Kit.worn(player, "WEAPON_SLOT")?.getId()))) works(player, name, key, () => true);
    toolBonus(event);
  });
  server.onItemAction((event) => {
    const { player, itemId, slot, option } = event;
    if (event.handled || !known(itemId)) return;
    const equipped = player.getInventory().getItems()[slot]?.getId() !== itemId;
    if (option === "Count-charges" || option === "Transform") event.handled = true;
    if (option === "Count-charges") { const item = (equipped ? player.getEquipment() : player.getInventory()).getItems()[slot]; if (item?.getId() === itemId) chargeText(player, item); }
    if (option === "Transform") return parts.has(itemId) ? transformPart(player, itemId, slot, equipped) : transformTool(player, itemId, slot);
  });
}

module.exports = { start, open: (player) => open(player), worn, recharge, costOf, nameOf, known, TOOLS, PARTS, WARES, USED, TURNS, RECHARGE, _test: { toolBonus, partBonus, block, left, works } };
