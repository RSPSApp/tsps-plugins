"use strict";

// The two pens of the mystics' camp, and the game that starts from them.

const { api } = require("./Game.js");
const Kit = require("./Kit.js");
const { at, tile, inside, here, level, every } = Kit;
const { PENS, LEAST, CLOCK, SKILLS } = require("./Data.js");
const Rules = require("./Rules.js");
const Windows = require("./Windows.js");
const Summon = require("../Summon.js");
const { Game, games, memberOf, message, listen } = require("./Island.js");

const POINTS = "sc_points", BETRAYED = "sc_betrayed";
const pens = [new Set(), new Set()];
const away = new WeakMap();
const settings = { least: LEAST };
let wait = 0, running = false;

const points = (player) => Math.max(0, Number(player.getAttribute(POINTS)) || 0);
const spend = (player, amount) => player.setAttribute(POINTS, points(player) - amount);
const penOf = (player) => pens.findIndex((pen) => pen.has(player));
const sum = (team, kind) => [...pens[team]].reduce((total, player) => total + SKILLS[kind].reduce((levels, skill) => levels + level(player, skill), 0), 0);
const strength = (team) => [sum(team, "combat"), sum(team, "skill")];
const carries = (player) => [player.getInventory(), player.getEquipment()].some((container) => container.getItems().some((item) => item && item.getId() > 0));
/** A pet or a familiar. What a random event sends after a player doesn't count. */
function follower(player) {
  const request = { player, pet: null };
  api().emitCustomEvent("pets:current", request);
  return Boolean(request.pet) || Summon.familiarOf(player) !== null;
}

/** Into a pen; returns why not, or null. */
function join(player, team) {
  if (memberOf(player) || penOf(player) >= 0) return null;
  const [own, rest] = [team, 1 - team].map((one) => strength(one).reduce((a, b) => a + b, 0)), left = Math.ceil((Number(player.getAttribute(BETRAYED) ?? 0) - Date.now()) / 60000);
  if (left > 0) return `You have betrayed the mystics and must wait ${left} ${left === 1 ? "minute" : "minutes"}.`;
  if (own > rest) return "This team is too strong for you to join at present.";
  if (carries(player) || follower(player)) return "You may not take any items or followers into Stealing Creation. You can use the nearby bank deposit box to empty your inventory and worn items.";
  pens[team].add(player);
  run();
  return null;
}
function leave(player) {
  const team = penOf(player);
  if (team < 0) return false;
  pens[team].delete(player);
  Windows.hide(player);
  return true;
}
/** Over a stile, in or out. */
function climb(player, team) {
  const inPen = penOf(player) === team;
  if (inPen) leave(player);
  else {
    const refusal = join(player, team);
    if (refusal) return refusal;
  }
  const to = inPen || penOf(player) !== team ? PENS[team].out : PENS[team].enter;
  player.getMovementQueue().reset();
  Kit.animate(player, 839);
  player.moveTo(tile(to));
  return null;
}
/** A mystic puts you in the pen of the weaker team. */
function assign(player) {
  const [blue, red] = [0, 1].map((team) => strength(team).reduce((a, b) => a + b, 0)), team = blue < red ? 0 : red < blue ? 1 : pens[0].size > pens[1].size ? 1 : 0, refusal = join(player, team);
  if (refusal || penOf(player) < 0) return refusal;
  player.getMovementQueue().reset();
  player.moveTo(tile(PENS[team].enter));
  return null;
}
/** Whether something else than the stile took them out of the pen: for some ticks, as climbing takes the server one. */
function outside(player, team) {
  away.set(player, inside(at(player), PENS[team]) ? 0 : (away.get(player) ?? 0) + 1);
  return away.get(player) > 2;
}
function run() {
  if (running) return;
  running = true;
  every(() => {
    pens.forEach((pen, team) => { for (const player of [...pen]) if (!here(player) || outside(player, team)) leave(player); });
    if (!pens[0].size && !pens[1].size) { wait = 0; running = false; return false; }
    if (!pens.every((pen) => pen.size >= settings.least)) wait = 0;
    else if (!wait) wait = CLOCK.wait;
    else if (--wait === 0) { begin(); return true; }
    const teams = pens.map((pen) => pen.size), levels = [0, 1].map(strength);
    pens.forEach((pen, team) => { for (const player of pen) Windows.drawTeams(player, { team, wait, teams, levels, least: settings.least }); });
    return true;
  });
}
function begin() {
  const teams = pens.map((pen) => [...pen].filter((player) => !carries(player) && here(player)));
  for (const player of pens.flatMap((pen) => [...pen])) leave(player);
  wait = 0;
  new Game(teams);
}

/** Who did best, and what everyone gets. */
function ended(game, won) {
  const { scores } = game, totals = new Map(scores.map((score) => [score, Rules.total(score, won)]));
  const top = (key, low = false) => scores.reduce((best, score) => { const value = key(score); return !best || (low ? value < best[1] : value > best[1]) ? [score, value] : best; }, null);
  const award = (text, key, low) => { const found = top(key, low); return `${text}: ${found && (low || found[1] > 0) ? `${found[0].name} (${found[1].toLocaleString("en-US")})` : "nobody"}`; };
  const awards = [["Most clay gathered", (one) => one.gathering], ["Most clay processed", (one) => one.processing], ["Most deposited", (one) => one.deposited - one.withdrawn], ["Most damage", (one) => one.damage], ["Most kills", (one) => one.kills], ["Most deaths", (one) => one.deaths], ["Best score", (one) => totals.get(one)], ["Worst score", (one) => totals.get(one), true]].map((row) => award(...row));
  const team = [0, 1].map((side) => scores.filter((score) => score.team === side).reduce((total, score) => total + totals.get(score), 0));
  return ({ player, score }) => {
    const own = totals.get(score), gained = Rules.points(own);
    player.setAttribute(POINTS, points(player) + gained);
    Windows.page(player, won < 0 ? "It's a draw!" : won === score.team ? "Your team won!" : "Your team lost.", [
      `Blue team: ${team[0].toLocaleString("en-US")}   Red team: ${team[1].toLocaleString("en-US")}`,
      `Your score: ${own.toLocaleString("en-US")}${won === score.team ? " (with 10% for winning)" : ""}`,
      `You receive ${gained} reward ${gained === 1 ? "point" : "points"}. You now have ${points(player)}.`, "", ...awards]);
  };
}

const start = () => listen(ended);

module.exports = { start, join, leave, climb, assign, carries, penOf, points, spend, settings, pens, begin, POINTS, BETRAYED, hurry: () => { if (wait > 2) wait = 2; }, games, message };
