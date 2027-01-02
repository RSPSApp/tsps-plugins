"use strict";

const { id, as, api } = require("./Game.js");
const { FONT, COLOUR, board, button, well, window, register, open, isOpen, write, forget, showHud, hideHud, ops, uid } = require("./Board.js");
const { time, count, name } = require("./Kit.js");
const { KILN } = require("./Data.js");

const HUD = id("hud"), TEAMS = id("teams"), OVEN = id("kiln"), RESULT = id("result"), GIVING = id("give");
// A higher number is drawn over a lower one: the texts of the buttons lie over their images, which count from 1000.
const AT = { title: 10, line: 11, page: 20, text: 22, kind: 3000, layer: 60, item: 100, clay: 90 };
const LINES = 15, COLUMNS = 8, CELL = { w: 58, h: 42 };
const title = (text) => text[0].toUpperCase() + text.slice(1).replaceAll("-", " ");
/** What does not fit under its picture in full. */
const SHORT = { "butterfly-net": "Net", "robe-bottom": "Skirt", "elemental-rune": "Elemental", "catalytic-rune": "Catalytic", "deposit-scroll": "Scroll", "super-attack-potion": "Attack", "super-strength-potion": "Strength" };
const caption = (name) => SHORT[name] ?? title(name.replace("-potion", ""));
const chosen = new WeakMap();

/** Who someone is giving things to. */
const takers = new WeakMap();
const PACK = 28, ROW = 7;

function start(onMake, onGive) {
  const hud = board(HUD, 190, 74, { centred: false, x: 6, y: 22 });
  well(hud, 0, 0, 190, 74);
  hud.text("", 4, 3, 182, 14, { component: AT.title, fontId: FONT.bold });
  for (let line = 0; line < 3; line++) hud.text("", 4, 20 + line * 17, 182, 14, { component: AT.line + line, textColor: COLOUR.white });
  register(api(), hud, { overlay: true });

  const teams = board(TEAMS, 210, 74, { centred: false, x: 6, y: 22 });
  well(teams, 0, 0, 210, 74);
  teams.text("", 4, 3, 202, 14, { component: AT.title, fontId: FONT.bold });
  for (let line = 0; line < 3; line++) teams.text("", 4, 20 + line * 17, 202, 14, { component: AT.line + line, textColor: COLOUR.white });
  register(api(), teams, { overlay: true });

  // The kiln: a button for each class of clay and a layer of things to make behind each.
  const oven = window(OVEN);
  well(oven, 10, 74, 468, 226);
  for (let kind = 1; kind <= 5; kind++) {
    button(oven, `Class ${kind}`, 14 + (kind - 1) * 93, 42, 88, 26, AT.kind + kind, ["Select"]);
    const layer = oven.layer(12, 76, 464, 222, AT.layer + kind, kind > 1 ? { hidden: true, isHidden: true } : {});
    KILN.forEach((row, index) => {
      const x = index % COLUMNS * CELL.w, y = Math.floor(index / COLUMNS) * 44, amount = row.amount(kind);
      oven.image(null, x + 11, y, 36, 32, { parent: layer, component: AT.item + (kind - 1) * 40 + index, itemId: as("item", row.item(kind)), itemQuantity: amount, itemQuantityMode: amount > 1 ? 1 : 0, borderType: 1, spriteShadow: 0x333333, name: `<col=ff9040>${title(row.name)}`, ...ops(["Make-1", "Make-5", "Make-X", "Make-All"]) });
      oven.text(caption(row.name), x, y + 31, CELL.w, 12, { parent: layer });
    });
  }
  oven.text("", 10, 304, 468, 20, { component: AT.clay, fontId: FONT.bold });
  register(api(), oven, { title: "Creation kiln" });
  api().onInterfaceActionButton([1, 2, 3, 4, 5].map((kind) => uid(OVEN, AT.kind + kind)), (event) => {
    if (!isOpen(event.player, OVEN)) return;
    event.handled = true;
    choose(event.player, (event.buttonId & 0xffff) - AT.kind);
  });
  api().onInterfaceActionButton([1, 2, 3, 4, 5].flatMap((kind) => KILN.map((_row, index) => uid(OVEN, AT.item + (kind - 1) * 40 + index))), (event) => {
    if (!isOpen(event.player, OVEN)) return;
    event.handled = true;
    const spot = (event.buttonId & 0xffff) - AT.item, kind = Math.floor(spot / 40) + 1, option = event.opId ?? event.action;
    const make = (amount) => { onMake(event.player, KILN[spot % 40], kind, amount); clayLeft(event.player); };
    if (option !== 3) return make(option === 1 ? 1 : option === 2 ? 5 : 28);
    event.player.setEnteredAmountAction({ execute: (amount) => { make(amount); openKiln(event.player); } });
    event.player.getPacketSender().sendEnterAmountPrompt("How many do you want to make?");
  });

  const result = window(RESULT);
  well(result, 10, 42, 468, 282);
  result.text("", 16, 45, 456, 20, { component: AT.page, fontId: FONT.bold });
  for (let line = 0; line < LINES; line++) result.text("", 16, 67 + line * 17, 456, 16, { component: AT.text + line, fontId: FONT.normal, textColor: COLOUR.white });
  register(api(), result, { title: "Stealing Creation" });

  const giving = window(GIVING, 400, 260);
  well(giving, 10, 66, 380, 178);
  giving.text("", 10, 42, 380, 20, { component: AT.title, fontId: FONT.bold });
  for (let slot = 0; slot < PACK; slot++) giving.image(null, 24 + slot % ROW * 52, 74 + Math.floor(slot / ROW) * 42, 36, 32, { component: AT.item + slot, itemId: -1, itemQuantity: 0, itemQuantityMode: 2, borderType: 1, spriteShadow: 0x333333, ...ops(["Give", "Give-5", "Give-All"]) });
  register(api(), giving, { title: "Give items" });
  api().onInterfaceActionButton(Array.from({ length: PACK }, (_none, slot) => uid(GIVING, AT.item + slot)), (event) => {
    const { player } = event, taker = takers.get(player);
    if (!isOpen(player, GIVING) || !taker) return;
    event.handled = true;
    const held = player.getInventory().getItems()[(event.buttonId & 0xffff) - AT.item];
    if (held?.getId() > 0) onGive(player, taker, held.getId(), [1, 5][(event.opId ?? event.action) - 1] ?? Infinity);
    fillGive(player);
  });
}

function fillGive(player) {
  const items = player.getInventory().getItems();
  for (let slot = 0; slot < PACK; slot++) { const held = items[slot]; held?.getId() > 0 ? player.getPacketSender().sendItemOnInterfaces(uid(GIVING, AT.item + slot), held.getId(), held.getAmount()) : player.getPacketSender().clearItemOnInterface(uid(GIVING, AT.item + slot)); }
}
/** What you carry, to hand to someone of your team: the window of a trade that goes one way. */
function openGive(player, taker) {
  takers.set(player, taker);
  forget(player, GIVING);
  open(player, GIVING);
  write(player, GIVING, AT.title, `Giving to ${name(taker)}`);
  fillGive(player);
}

const clayLeft = (player) => { const kind = chosen.get(player) ?? 1; write(player, OVEN, AT.clay, `Sacred clay of class ${kind}: ${count(player, `clay-${kind}`)}`); };
function choose(player, kind) {
  const before = chosen.get(player) ?? 1;
  if (before !== kind) {
    player.getPacketSender().sendInterfaceDisplayState(uid(OVEN, AT.layer + before), true);
    player.getPacketSender().sendInterfaceDisplayState(uid(OVEN, AT.layer + kind), false);
  }
  chosen.set(player, kind);
  clayLeft(player);
}
/** Opens on the best clay that the player carries. */
function openKiln(player) {
  forget(player, OVEN);
  open(player, OVEN);
  chosen.set(player, 1);
  choose(player, [5, 4, 3, 2, 1].find((kind) => count(player, `clay-${kind}`)) ?? 1);
}
function drawGame(player, { team, left, own, blue, red }) {
  showHud(player, HUD);
  write(player, HUD, AT.title, team ? "<col=ff4040>Red team" : "<col=66aaff>Blue team");
  write(player, HUD, AT.line, `Time left: ${time(left)}`);
  write(player, HUD, AT.line + 1, `Your score: ${own.toLocaleString("en-US")}`);
  write(player, HUD, AT.line + 2, `<col=66aaff>${blue.toLocaleString("en-US")}</col> - <col=ff4040>${red.toLocaleString("en-US")}</col>`);
}
function drawTeams(player, { team, wait, teams, levels, least }) {
  showHud(player, TEAMS);
  write(player, TEAMS, AT.title, team ? "<col=ff4040>Red team" : "<col=66aaff>Blue team");
  write(player, TEAMS, AT.line, wait > 0 ? `The game starts in ${time(wait)}` : `Each team needs ${least} players`);
  write(player, TEAMS, AT.line + 1, `<col=66aaff>Blue: ${teams[0]}</col>  <col=ff4040>Red: ${teams[1]}</col>`);
  write(player, TEAMS, AT.line + 2, `Combat / skills: ${levels[team].join(" / ")} vs ${levels[1 - team].join(" / ")}`);
}
function page(player, heading, lines) {
  forget(player, RESULT);
  open(player, RESULT);
  write(player, RESULT, AT.page, heading);
  for (let line = 0; line < LINES; line++) write(player, RESULT, AT.text + line, lines[line] ?? "");
}

/** The buttons of the kiln, for who presses them from outside (the bots). */
const kiln = {
  group: OVEN,
  kind: (kind) => uid(OVEN, AT.kind + kind),
  make: (kind, name) => uid(OVEN, AT.item + (kind - 1) * 40 + KILN.findIndex((row) => row.name === name)),
};

module.exports = { kiln, TITLE: uid(HUD, AT.title), RESULT, start, openKiln, openGive, GIVING, drawGame, drawTeams, page, hide: hideHud, kilnOpen: (player) => isOpen(player, OVEN), title, LINES };
