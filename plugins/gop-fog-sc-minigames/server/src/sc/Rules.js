"use strict";

// The parts of the game that only calculate, so they can be tested without a server.

const { SIZE, RESERVED, SKILL_PLOTS, OBSTACLES, SHARE, CLAY_LEFT, LOOK_FULL, PLOT, DIFFICULTY, TOOL, LEAST_DELAY, SCORE } = require("./Data.js");

/** An island of SIZE by SIZE plots: blue's base in the south-west, red's in the north-east, and the rest at random. */
function island(random = (most) => Math.floor(Math.random() * most)) {
  const plots = Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => ({ type: "empty", kind: 0, turn: 0, left: 0, team: -1, wall: 0, health: 0 })));
  const last = SIZE - 1;
  const set = (x, y, more) => Object.assign(plots[x][y], more);
  set(0, 0, { type: "base", team: 0 });
  set(last, last, { type: "base", team: 1, turn: 2 });
  RESERVED.forEach(([x, y], index) => { set(x, y, { type: "reserved", kind: index }); set(last - x, last - y, { type: "reserved", kind: index, turn: 2 }); });
  const scatter = (from, to, more) => {
    const free = [];
    for (let x = from; x < to; x++) for (let y = from; y < to; y++) if (plots[x][y].type === "empty" && !plots[x][y].kind && !plots[x][y].taken) free.push([x, y]);
    if (!free.length) return;
    const [x, y] = free[random(free.length)];
    set(x, y, { taken: true, ...more });
  };
  const skill = Math.floor(SIZE * SIZE * SHARE.skill);
  for (let index = 0; index < skill; index++) {
    const kind = index === skill - 1 ? 5 : random(5);
    scatter(0, SIZE, kind ? { type: SKILL_PLOTS[random(SKILL_PLOTS.length)], kind, turn: random(4), left: CLAY_LEFT } : { type: "empty", turn: random(4) });
  }
  for (let index = 0; index < Math.floor(SIZE * SIZE * SHARE.obstacle); index++) {
    const type = OBSTACLES[random(OBSTACLES.length)];
    scatter(0, SIZE, { type, turn: type === "fog" ? 3 : random(4) });
  }
  for (const [from, to] of [[0, SIZE / 2], [SIZE / 2, SIZE]]) for (let count = 1 + random(2); count > 0; count--) scatter(from, to, { type: "kiln", turn: random(4) });
  return plots;
}
/** The chunk of the template that a plot copies, from the template's south-west corner. */
function chunkOf({ type, kind }) {
  if (type === "reserved") return RESERVED[kind];
  const [x, y] = PLOT[type];
  return SKILL_PLOTS.includes(type) ? [x - kind, y] : [x, y];
}
const look = (left) => left > LOOK_FULL ? 0 : left > 0 ? 1 : 2;
/** Ticks for one piece of clay; `tool` is the class of the tool in use, or 0. */
const gatherDelay = (kind, level, tool) => kind === 1 ? LEAST_DELAY : Math.max(LEAST_DELAY, DIFFICULTY[kind - 1] - level - (tool ? TOOL[tool - 1] : 1));
/** How broken a barrier looks, 0 to 3. */
const damageLook = (health, kind) => Math.min(3, Math.floor(4 - 4 * (health / (kind * 4))));

const newScore = (team, name) => ({ team, name, gathering: 0, processing: 0, deposited: 0, withdrawn: 0, damage: 0, kills: 0, deaths: 0 });
function total(score, winner = -1) {
  const sum = score.gathering + score.processing + (score.deposited - score.withdrawn) * SCORE.deposit + score.damage * SCORE.damage;
  return winner === score.team ? Math.floor(sum * SCORE.win) : sum;
}
function points(sum) {
  const tier = SCORE.tiers.findLastIndex((from) => sum >= from);
  return tier < 0 ? Math.floor(Math.max(0, sum) / SCORE.each) : SCORE.first + tier;
}
function winner(scores) {
  const [blue, red] = [0, 1].map((team) => scores.filter((one) => one.team === team).reduce((sum, one) => sum + total(one), 0));
  return blue > red ? 0 : red > blue ? 1 : -1;
}
/** `roll(n)` gives 0 to n - 1. */
const picks = (level, targetLevel, roll) => Math.round(roll(level + 1) / (roll(Math.max(1, targetLevel)) + 6) * level) > targetLevel;

module.exports = { island, chunkOf, look, gatherDelay, damageLook, newScore, total, points, winner, picks };
