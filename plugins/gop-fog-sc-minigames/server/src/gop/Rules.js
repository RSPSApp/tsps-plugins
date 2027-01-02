"use strict";

// The parts of the game that only calculate, so they can be tested without a server.

const { TOKENS, PENALTY, ALTARS, WANDS, TEAM } = require("./Data.js");

const other = (team) => team === "yellow" ? "green" : "yellow";
const winner = ({ yellow, green }) => yellow > green ? "yellow" : green > yellow ? "green" : "";
/** What each player of a team gets after a round. */
const essence = (own, theirs) => Math.max(0, own - Math.floor(theirs / 2)) + 1;
/** The tokens of one player: `winners` of the altars in order, `helped` the altars they moved an orb at. An altar you did not help at pays nothing. */
function tokens(team, winners, helped) {
  let sum = 0;
  winners.forEach((won, index) => { sum += helped.has(index) ? won === team ? TOKENS.won : won === "" ? TOKENS.tied : TOKENS.lost : 0; });
  if (winners.length < ALTARS.length) return sum;
  const own = winners.filter((won) => won === team).length, theirs = winners.filter((won) => won === other(team)).length;
  return sum + (own > theirs ? TOKENS.most : own === theirs ? TOKENS.even : 0);
}
/** How long someone who leaves during altar `index` can't join: it goes down evenly to the last altar. */
const penalty = (index) => Math.round(PENALTY.longest - (PENALTY.longest - PENALTY.shortest) * Math.max(0, index) / (ALTARS.length - 1));
const wandFor = (level) => WANDS.findLast((wand) => wand.level <= level);
/** Nobody may join a full team, or the larger one. */
const full = (own, theirs) => own >= TEAM.most || own > theirs;
/** Tiles between a place and the three by three altar. */
function altarDistance({ x, y }, [left, bottom]) {
  const across = Math.max(left - x, 0, x - left - 2), up = Math.max(bottom - y, 0, y - bottom - 2);
  return Math.max(across, up);
}
/** Where a pulse sends an orb: to you but never on you, or straight away from you. */
function aim(orb, player, tiles, attract) {
  const dx = player.x - orb.x, dy = player.y - orb.y, far = Math.max(Math.abs(dx), Math.abs(dy));
  const steps = attract ? Math.min(tiles, far - 1) : -tiles;
  if (!far || !steps) return null;
  return { x: orb.x + Math.trunc(dx * steps / far), y: orb.y + Math.trunc(dy * steps / far) };
}

module.exports = { other, winner, essence, tokens, penalty, wandFor, full, altarDistance, aim };
