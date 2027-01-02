"use strict";

// Elriss's shop, and what its tablets, hats, staffs and talismans do.

const { id, as, api, core } = require("./Game.js");
const { count, give, take, fits, worn, wear } = require("./Kit.js");
const { shop } = require("./Board.js");
const { note, choose, run, start: talk } = require("./Talk.js");
const { guild, TALISMANS, RUINS, ESSENCE_NOTE, MAP } = require("./Data.js");

const COLOURS = ["yellow", "green", "blue"], MOST = 50;
const PRICES = { tablets: { "runecrafting-guild": 15, air: 30, mind: 32, water: 34, earth: 36, fire: 37, body: 38, cosmic: 39, chaos: 40, astral: 41, nature: 42, law: 43, death: 44, blood: 45 }, robe: 1000, master: 15000, talisman: 50, rare: 125, staff: 10000, essence: 1 };
/** The robes of 2011: what each part adds to Runecrafting experience, all four together, and the most for one action. */
const MASTER = { hat: 0.008, robe: 0.016, skirt: 0.012, boots: 0.004 }, WHOLE = 0.01, MOST_BONUS = 700;
const MASTER_SLOTS = { hat: "HEAD_SLOT", robe: "BODY_SLOT", skirt: "LEG_SLOT", boots: "FEET_SLOT" };
const RARE = new Set(["cosmic", "chaos", "nature", "law"]);
const title = (text) => text[0].toUpperCase() + text.slice(1);
const message = (player, text) => player.getPacketSender().sendMessage(text);
const say = (player, text) => talk(api(), player, id("elriss"), [note(text)]);

/** [item, name, price] in the order of the window. */
function stock() {
  const rows = [];
  const add = (item, name, price) => rows.push({ item, name, price });
  for (const [key, price] of Object.entries(PRICES.tablets)) add(as("item", key === "runecrafting-guild" ? "runecrafting-guild-teleport" : `${key}-altar-teleport`), key === "runecrafting-guild" ? "Guild teleport" : `${title(key)} teleport`, price);
  for (const row of TALISMANS) if (row.key !== "death" && row.key !== "blood") add(row.talisman, `${title(row.key)} talisman`, RARE.has(row.key) ? PRICES.rare : PRICES.talisman);
  for (const colour of COLOURS) for (const part of ["hat", "robe", "skirt", "gloves"]) add(as("item", `${part}-${colour}`), `${title(colour)} ${part}`, PRICES.robe);
  for (const part of Object.keys(MASTER)) add(as("item", `master-${part}`), `Master ${part}`, PRICES.master);
  add(as("item", "runecrafting-staff"), "Runecrafting staff", PRICES.staff);
  add(ESSENCE_NOTE, "Pure essence", PRICES.essence);
  return rows;
}
function buy(player, row, amount) {
  const wanted = Math.min(Math.trunc(amount), row.item === ESSENCE_NOTE ? 100000 : MOST);
  if (!(wanted > 0)) return;
  if (wanted < amount) message(player, `You may only buy a maximum of ${MOST} items at a time.`);
  if (count(player, "token") < wanted * row.price) return message(player, "You do not have enough tokens to buy that item.");
  if (!fits(player, row.item, wanted)) return message(player, "You don't have enough inventory space.");
  take(player, "token", wanted * row.price);
  give(player, row.item, wanted);
  message(player, "Your purchase has been added to your inventory.");
}

/** Talisman staffs: [item, the talisman's row], and the omni-talisman's things that open every altar. */
const staffs = new Map();
let omni = new Set(), ruins = [];
const entering = new WeakMap();

function opens(player, key) {
  const head = worn(player, "HEAD_SLOT")?.getId(), hand = worn(player, "WEAPON_SLOT")?.getId();
  return omni.has(head) || omni.has(hand) || staffs.get(hand)?.key === key;
}
/** The ruins show "Enter" to someone who wears what opens them. The server does that for tiaras; this does it after that. */
function syncRuins({ player }) {
  require("./Kit.js").later(1, () => {
    if (player.isRegistered?.() === false) return;
    const sender = player.getPacketSender();
    for (const one of ruins) if (opens(player, one.key) && sender.getVarbit(one.varbit) !== 1) sender.sendVarbit(one.varbit, 1);
  });
}
/** The server asks whether something else than a tiara lets you in ("skillcape:has-perk"), just for the ruins that were clicked. */
function letIn(request) {
  const key = request.skill === "RUNECRAFTING" && entering.get(request.player);
  if (key && (key.talisman || opens(request.player, key.ruins))) request.result = true;
}
function enter(event, talisman) {
  const found = ruins.find((one) => one.ids.has(event.objectId));
  if (!found) return;
  entering.set(event.player, { ruins: found.key, talisman });
  queueMicrotask(() => entering.delete(event.player));
  return found;
}

function useOnObject(event) {
  const { player, itemId } = event;
  if (event.handled) return;
  if (itemId === as("item", "omni-talisman") && enter(event, true)) {
    event.handled = true;
    api().emitObjectInteraction({ player, object: event.object, definition: event.definition, objectId: event.objectId, clickType: 1, option: "Enter", location: event.location, handled: false });
    return;
  }
  // A talisman and the staff at the talisman's own altar.
  const staff = as("item", "runecrafting-staff"), row = TALISMANS.find((one) => one.talisman === itemId);
  if (itemId !== staff && !row) return;
  const key = ALTARS.get(event.objectId);
  if (!key || row && row.key !== key) return;
  const found = TALISMANS.find((one) => one.key === key);
  if (!count(player, staff) || !count(player, found.talisman)) {
    if (itemId === staff) { event.handled = true; message(player, `You need ${/^[aeo]/.test(key) ? "an" : "a"} ${key} talisman to bind to the staff here.`); }
    return;
  }
  event.handled = true;
  take(player, staff);
  take(player, found.talisman);
  give(player, as("item", `${key}-talisman-staff`));
  message(player, "You bind the talisman to the staff.");
}
/** Altar objects of Old School by talisman. */
const ALTARS = new Map([["air", 34760], ["mind", 34761], ["water", 34762], ["earth", 34763], ["fire", 34764], ["body", 34765], ["cosmic", 34766], ["law", 34767], ["nature", 34768], ["chaos", 34769], ["death", 34770], ["blood", 43479]].map(([key, object]) => [object, key]));

function breakTablet(player, item, destination) {
  const { TeleportHandler, TeleportType, Location } = core(), place = new Location(...destination);
  if (!TeleportHandler.checkReqs(player, place)) return;
  TeleportHandler.confirm(player, place, () => {
    if (!count(player, item)) return;
    take(player, item);
    TeleportHandler.teleport(player, place, TeleportType.TELE_TAB, false, () => {});
  }, 20, { item });
}

/** The map table of the guild: a talisman shows where its altar is. */
function readMap(player, key) {
  say(player, key === "omni" ? "All the altars of Gielinor are shown on the map." : `The ${key} altar: ${MAP[key]}`);
}
function study(player) {
  const all = count(player, "omni-talisman") > 0, held = TALISMANS.filter((row) => all || count(player, row.talisman));
  if (!held.length) return say(player, "The map shows the altars of Gielinor to those who hold a talisman above it.");
  const pages = (from) => choose(...held.slice(from, from + 4).map((row) => [`${title(row.key)} altar`, [run(() => readMap(player, row.key))]]), held.length > from + 4 ? ["More...", [run(() => talk(api(), player, id("elriss"), [pages(from + 4)]))]] : ["Never mind."]);
  talk(api(), player, id("elriss"), [pages(0)]);
}

/** More Runecrafting experience in the robes of 2011. */
function masterBonus(event) {
  const { player, skill, experience } = event;
  if (event.allow === false || !(experience > 0) || skill !== core().Skill.RUNECRAFTING) return;
  const parts = Object.keys(MASTER).filter((part) => worn(player, MASTER_SLOTS[part])?.getId() === as("item", `master-${part}`));
  if (!parts.length) return;
  const rate = parts.reduce((sum, part) => sum + MASTER[part], parts.length === 4 ? WHOLE : 0);
  event.multiplier = (Number.isFinite(event.multiplier) ? event.multiplier : 1) * (1 + Math.min(rate, MOST_BONUS / experience));
}

let open = null;
function start() {
  const pluginApi = api(), { CacheDefinitions } = core();
  const rows = stock().map((row) => ({ ...row, number: row.price, price: `${row.price.toLocaleString("en-US")} ${row.price === 1 ? "token" : "tokens"}` }));
  open = shop(pluginApi, id("shop"), "Runecrafting Guild rewards", rows, ["Buy-1", "Buy-X"], (player, row, option) => {
    const sold = { ...row, price: row.number };
    if (option !== 2) return buy(player, sold, 1);
    player.setEnteredAmountAction({ execute: (amount) => { buy(player, sold, amount); open(player); } });
    player.getPacketSender().sendEnterAmountPrompt("Enter amount:");
  }, (player) => `Tokens: ${count(player, "token").toLocaleString("en-US")}`);

  for (const row of TALISMANS) staffs.set(as("item", `${row.key}-talisman-staff`), row);
  omni = new Set([as("item", "omni-tiara"), as("item", "omni-talisman-staff")]);
  ruins = Object.entries({ air: 34813, mind: 34814, water: 34815, earth: 34816, fire: 34817, body: 34818, cosmic: 34819, law: 34820, nature: 34821, chaos: 34822, death: 34823, blood: 25380 }).flatMap(([key, object]) => {
    const definition = CacheDefinitions.getObject(object);
    return definition ? [{ key, varbit: definition.transformVarbit, ids: new Set([object, ...(definition.transforms ?? []).filter((one) => one > 0)]) }] : [];
  });
  pluginApi.onCanGainExperience(masterBonus);
  pluginApi.onPlayerLogin(syncRuins);
  pluginApi.onCustomEvent("equipment:changed", syncRuins);
  pluginApi.onCustomEvent("skillcape:has-perk", letIn);
  pluginApi.onBeforeObjectInteraction((event) => { if (!event.handled) enter(event, false); });
  pluginApi.onItemOnObject(useOnObject, { noted: false });

  const tablets = new Map([[as("item", "runecrafting-guild-teleport"), Object.values(guild(1696, 5461))], ...Object.entries(RUINS).map(([key, [x, y]]) => [as("item", `${key}-altar-teleport`), [x, y, 0]])]);
  const goggles = new Map(COLOURS.flatMap((colour) => [[as("item", `hat-${colour}`), as("item", `hat-${colour}-up`)], [as("item", `hat-${colour}-up`), as("item", `hat-${colour}`)]]));
  pluginApi.onItemAction((event) => {
    const { player, itemId, option, slot } = event;
    if (event.handled) return;
    if (option === "Break" && tablets.has(itemId)) { event.handled = true; return breakTablet(player, itemId, tablets.get(itemId)); }
    if (option === "Goggles" && goggles.has(itemId)) {
      event.handled = true;
      // Worn or in the pack: the same hat with its goggles the other way.
      if (player.getInventory().getItems()[slot]?.getId() === itemId) {
        player.getInventory().setItem(slot, new (core().Item)(goggles.get(itemId), 1));
        player.getInventory().refreshItems();
      } else if (worn(player, "HEAD_SLOT")?.getId() === itemId) wear(player, "HEAD_SLOT", goggles.get(itemId));
      return;
    }
    if (option === "Locate" && itemId === as("item", "omni-talisman")) { event.handled = true; message(player, "The omni-talisman pulls in every direction at once."); }
  });
}

module.exports = { start, open: (player) => open(player), study, readMap, buy, stock, PRICES, MASTER, _test: { masterBonus } };
