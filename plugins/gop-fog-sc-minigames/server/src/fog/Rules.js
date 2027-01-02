"use strict";

// The parts of the game that only calculate, so they can be tested without a server.

const { ARENA, HOUSES, CHARGE, TOKENS, RATING, LEFT } = require("./Data.js");

const fromCentre = ({ x, y }) => Math.hypot(x - ARENA.x + 0.5 - ARENA.centre, y - ARENA.y + 0.5 - ARENA.centre);
const rate = (place) => CHARGE.rates.find(([tiles]) => fromCentre(place) < tiles)[1];
const inArena = ({ x, y, z }) => z === 0 && x >= ARENA.x && y >= ARENA.y && x < ARENA.x + ARENA.width && y < ARENA.y + ARENA.height;
/** [levels, hitpoints] that the stone takes at a rate of charge. */
const toll = (charge) => CHARGE.drain.find(([from]) => charge >= from).slice(1);
/** The house with an energy barrier on this tile, and the tile behind it. */
function doorway({ x, y }) {
  for (const house of HOUSES) for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) {
    if (x === house.x + dx && y === house.y + dy) return { house, inner: { x: house.x + dx / 2, y: house.y + dy / 2, z: 0 }, outer: { x, y, z: 0 } };
  }
  return null;
}
const houseAt = ({ x, y }) => HOUSES.find((house) => Math.max(Math.abs(x - house.x), Math.abs(y - house.y)) <= 1) ?? null;
const stoneFor = (score) => Math.min(4, Math.floor(score / CHARGE.stage));
const victor = (a, b) => a > b ? 0 : b > a ? 1 : -1;
function tokens({ won, own, totalLevel, marks }) {
  const plain = won ? Math.min(TOKENS.most, TOKENS.won + Math.floor(own / TOKENS.charge) + Math.floor(totalLevel / TOKENS.levels)) : TOKENS.lost;
  return marks > 0 ? Math.floor(plain / 2) : plain;
}
const rating = (won, own, other) => (won ? 1 : -1) * Math.min(RATING.most, RATING.change + Math.floor(Math.abs(own - other) / RATING.margin));
/** What the player who stays gets when the other leaves. */
const compensation = ({ score, hadTurn, hunted }) => Math.min(CHARGE.most, !hadTurn ? Math.max(score, LEFT.unseen) : hunted ? score + LEFT.middle : score);
/** One line of the scoreboard. */
function report(a, b, winner, quitter, name) {
  if (quitter) return `${name(winner)} defeated ${name(quitter)}, who forfeited`;
  if (!winner) return `${name(a)} drew with ${name(b)} (${a.score} each)`;
  const loser = winner === a ? b : a;
  return `${name(winner)} (${winner.score}) defeated ${name(loser)} (${loser.score})`;
}

module.exports = { fromCentre, rate, inArena, toll, doorway, houseAt, stoneFor, victor, tokens, rating, compensation, report, FORFEIT: RATING.forfeit, MARKS: TOKENS.marks };
