"use strict";

// The waiting room, the pairing and what a match pays.

const { id, core } = require("./Game.js");
const Kit = require("./Kit.js");
const { at, inside, tile, name, strip, give, every, random } = Kit;
const { WAITING, LOBBY, QUEUE } = require("./Data.js");
const Rules = require("./Rules.js");
const Windows = require("./Windows.js");
const { Match, MATCH_ITEMS, SUPPLY_SLOTS, matches, supply, sideOf, message, listen } = require("./Match.js");

const RATING = "fog_rating", MARKS = "fog_marks", MET = "fog_met", PLAYED = "fog_played", WON = "fog_won";
/** How many ticks in a row someone who waits was seen outside the room: coming in takes the server one. */
const away = new WeakMap();
const waiting = new Set(), results = [];
const settings = { least: QUEUE.least, some: QUEUE.some };
let countdown = 0, running = false;

const number = (player, attribute) => Number(player.getAttribute(attribute)) || 0;
const rating = (player) => number(player, RATING);

/** Why an item can't come along, or null. */
function refused(itemId) {
  const { CacheDefinitions, ItemDefinition } = core(), definition = CacheDefinitions.getItem(itemId);
  if (!definition) return false;
  const actions = (definition.inventoryActions ?? []).map((one) => String(one ?? "").toLowerCase());
  return ItemDefinition.forId(itemId).isNoted() || actions.includes("eat") || actions.includes("drink") || /\b(rune|essence)$/i.test(definition.name ?? "") && definition.stackable !== 0 && !actions.includes("wield") || /rune pouch/i.test(definition.name ?? "") || MATCH_ITEMS.some((one) => id(one) === itemId);
}
function forbidden(player) {
  return [...player.getInventory().getItems(), ...player.getEquipment().getItems()].find((item) => item && item.getId() > 0 && refused(item.getId())) ?? null;
}

/** Into the waiting room; returns why not, or null. */
function join(player) {
  if (waiting.size + matches.size * 2 >= QUEUE.most) return "The arena is full at the moment. Try again shortly.";
  const item = forbidden(player);
  if (item) return `You can't take ${item.getDefinition().getName().toLowerCase()} into the arena.`;
  if (player.getInventory().getFreeSlots() < SUPPLY_SLOTS) return `You need ${SUPPLY_SLOTS} free inventory spaces for your match supplies and the stone.`;
  player.getMovementQueue().reset();
  player.moveTo(tile(WAITING.arrive));
  supply(player);
  waiting.add(player);
  message(player, `You enter the waiting room. Matches begin a minute after ${settings.some} players are waiting, or at once with ${settings.least}.`);
  run();
  return null;
}
function leave(player, { stay = false } = {}) {
  if (!waiting.delete(player)) return false;
  strip(player, MATCH_ITEMS);
  Windows.hide(player);
  if (!stay) player.moveTo(tile(LOBBY.return));
  return true;
}
function run() {
  if (running) return;
  running = true;
  every(() => {
    for (const player of [...waiting]) if (!Kit.here(player) || outside(player)) leave(player, { stay: true });
    if (!waiting.size) { countdown = 0; running = false; return false; }
    const most = waiting.size >= settings.least ? QUEUE.soon : waiting.size >= settings.some ? QUEUE.later : 0;
    countdown = most === 0 ? 0 : countdown > 0 ? Math.min(countdown, most) : most;
    if (countdown > 0 && --countdown === 0) pair();
    for (const player of waiting) Windows.drawWait(player, countdown > 0 ? `Pairing in ${Kit.time(countdown)} (${waiting.size} waiting)` : `Waiting for players: ${waiting.size}/${settings.some}`, rating(player));
  });
}
/** Whether something else than the passageway took them away. */
function outside(player) {
  away.set(player, inside(at(player), WAITING) ? 0 : (away.get(player) ?? 0) + 1);
  return away.get(player) > 2;
}

/** Everyone who waits is paired at random; with an odd number the last one waits on. */
function pair() {
  const order = [...waiting];
  for (let last = order.length - 1; last > 0; last--) { const other = random(last + 1); [order[last], order[other]] = [order[other], order[last]]; }
  for (let first = 0; first + 1 < order.length; first += 2) {
    waiting.delete(order[first]);
    waiting.delete(order[first + 1]);
    new Match(order[first], order[first + 1]);
  }
}

/** The end of a match: what each side gets, and the page that says so. */
function paid(match, winner, quitter) {
  const [a, b] = match.sides, pages = new Map();
  results.unshift(Rules.report(a, b, winner, quitter, ({ player }) => name(player)));
  results.length = Math.min(results.length, Windows.GAMES);
  for (const side of match.sides) {
    const { player } = side, rest = match.other(side), won = side === winner, left = side === quitter, marks = number(player, MARKS);
    const tokens = left ? 0 : Rules.tokens({ won, own: side.score, totalLevel: player.getSkillManager().getTotalLevel(), marks });
    const change = left ? -Rules.FORFEIT : Rules.rating(won, side.score, rest.score);
    player.setAttribute(RATING, Math.max(0, rating(player) + change));
    player.setAttribute(MARKS, left ? Math.min(Rules.MARKS, marks + 1) : Math.max(0, marks - 1));
    player.setAttribute(PLAYED, number(player, PLAYED) + 1);
    if (won) player.setAttribute(WON, number(player, WON) + 1);
    if (tokens) give(player, "token", tokens);
    pages.set(side, [left ? "You forfeited" : won ? "You won!" : winner ? "You lost" : "A tie", [
      "", `Your charge: ${side.score}`, `${name(rest.player)}: ${rest.score}`, "",
      left ? "You receive no tokens." : `You receive ${tokens} Fist of Guthix token${tokens === 1 ? "" : "s"}.`,
      marks && !left ? "Your tokens were halved because you left an earlier match." : !winner ? "A tie counts as a loss for both players." : "",
      `Your rating: ${rating(player)} (${change < 0 ? "" : "+"}${change})`]]);
  }
  return (side) => { if (Kit.here(side.player) && !sideOf(side.player)) Windows.page(side.player, ...pages.get(side)); };
}
function scoreboard(player) {
  Windows.scoreboard(player, results.length ? results : ["No games have taken place yet."], `Your rating: ${rating(player)}   Played: ${number(player, PLAYED)}   Won: ${number(player, WON)}`);
}

const start = () => listen(paid);

module.exports = { start, join, leave, pair, waiting, settings, rating, scoreboard, forbidden, refused, RATING, MARKS, MET, PLAYED, WON };
