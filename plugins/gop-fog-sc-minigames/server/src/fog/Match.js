"use strict";

// One match: two players, two rounds. In one you gather charge with a stone of power, in the other you hunt who does.

const { id, api, core } = require("./Game.js");
const Kit = require("./Kit.js");
const { any, random, tile, at, distance, name, animate, graphic, give, count, strip, worn, wear, every, later, setLevel, level, real } = Kit;
const { ROUND, CHARGE, HOUSE, HOUSES, DISPENSERS, SUPPLIES, STONES, ORB_TICKS, PORTAL_TICKS, RESPAWN, LOBBY, ARENA } = require("./Data.js");
const Rules = require("./Rules.js");
const Windows = require("./Windows.js");

const MATCH_ITEMS = [...STONES, ...SUPPLIES.map(([item]) => item)];
const DRAINED = ["ATTACK", "STRENGTH", "DEFENCE", "RANGED", "MAGIC"];
const SHOW = {
  charge: "graphics/g1584", hurt: "graphics/g1583", winner: "graphics/g1586", loser: "graphics/g1585", portal: "graphics/g1591", portalEnd: "graphics/g1592",
  orb: "graphics/g1589", orbEnd: "graphics/g1590",
  takeStone: 832, teleport: "animations/a9016", appear: "animations/a9018", orbOut: "animations/a9012", orbIn: "animations/a9013", pose: "animations/a8996",
};
/** Each fighter, and how the match ended for them. */
const fighters = new Map();
const matches = new Set();
let onEnd = () => () => {};

const message = (player, text) => player.getPacketSender().sendMessage(text);
const sideOf = (player) => fighters.get(player) ?? null;

class Match {
  constructor(first, second) {
    this.sides = [first, second].map((player) => ({ player, match: this, score: 0, hadTurn: false, house: null, left: -HOUSE.wait, inside: 0, times: 0, last: 0, moving: false, gone: false }));
    Object.assign(this, { phase: "countdown", ticks: ROUND.countdown, elapsed: 0, clock: 0, round: 0, hunted: random(2) });
    matches.add(this);
    for (const side of this.sides) {
      fighters.set(side.player, side);
      Windows.hide(side.player);
      side.player.getPacketSender().sendInterfaceRemoval();
      Kit.showAttack(side.player, true);
      message(side.player, `You have been paired against ${name(this.other(side).player)}. Your supplies must last both rounds.`);
      Kit.restore(side.player);
    }
    this.place();
    every(() => this.tick());
  }
  get quarry() { return this.sides[this.hunted]; }
  get hunter() { return this.sides[1 - this.hunted]; }
  get running() { return this.phase === "round"; }
  other(side) { return this.sides[0] === side ? this.sides[1] : this.sides[0]; }
  isHunted(side) { return this.quarry === side; }

  tick() {
    if (this.phase === "over") return false;
    this.clock++;
    for (const side of this.sides) if (!side.gone && !side.moving && side.player.getHitpoints() > 0 && !Rules.inArena(at(side.player))) { this.forfeit(side, { stay: true }); return false; }
    if (this.phase === "countdown" || this.phase === "break") {
      if (--this.ticks > 0) { if (this.ticks <= 3) for (const { player } of this.sides) player.forceChat(String(this.ticks)); }
      else this.begin();
    } else this.play();
    for (const { player, gone } of this.sides) if (!gone) stance(player, holdsStone(player));
    if (this.phase !== "over") this.draw();
    return this.phase !== "over";
  }
  /** Each side beside a stone dispenser, the hunter at the one that is farthest from the hunted. */
  place() {
    const start = any(DISPENSERS), far = DISPENSERS.reduce((best, one) => distance(one, start) > distance(best, start) ? one : best);
    for (const [side, dispenser] of [[this.quarry, start], [this.hunter, far]]) {
      this.move(side, beside(dispenser));
      side.player.getMovementQueue().setBlockMovement(true);
    }
  }
  move(side, place) {
    side.moving = true;
    side.player.moveTo(tile(place));
    later(1, () => { side.moving = false; });
  }
  begin() {
    Object.assign(this, { phase: "round", elapsed: 0 });
    Object.assign(this.quarry, { hadTurn: true, times: 0, last: 0 });
    for (const side of this.sides) { side.player.getMovementQueue().setBlockMovement(false); side.player.forceChat("Go!"); }
    message(this.quarry.player, `<col=007f00>You are the hunted. Take a stone from a dispenser and wield it to gather charge.`);
    message(this.hunter.player, `<col=7f0000>You are the hunter. Kill ${name(this.quarry.player)} before they gather ${CHARGE.most} charges.`);
    this.hint();
  }
  play() {
    const side = this.quarry, { player } = side;
    this.elapsed++;
    if (this.elapsed % CHARGE.every === 0) this.pulse(side);
    if (!this.running) return;
    if (side.house && ++side.inside % HOUSE.every === 0) hurt(player, HOUSE.damage);
    if (this.elapsed >= ROUND.ticks) this.endRound("Time is up");
  }
  pulse(side) {
    const { player } = side;
    if (player.getHitpoints() <= 0 || side.house || side.moving || !holdsStone(player)) { side.last = 0; return; }
    const charge = Rules.rate(at(player)), before = Rules.stoneFor(side.score);
    side.score = Math.min(CHARGE.most, side.score + charge);
    side.last = charge;
    graphic(player, SHOW.charge);
    const stage = Rules.stoneFor(side.score);
    if (stage !== before) wear(player, "WEAPON_SLOT", STONES[stage]);
    if (++side.times % CHARGE.hurt === 0) {
      const [levels, hitpoints] = Rules.toll(charge);
      for (const skill of DRAINED) setLevel(player, skill, Math.max(Math.min(level(player, skill), Math.ceil(real(player, skill) * CHARGE.floor)), level(player, skill) - levels));
      graphic(player, SHOW.hurt);
      hurt(player, hitpoints);
    }
    if (side.score >= CHARGE.most) this.endRound(`${name(player)} has gathered all ${CHARGE.most} charges`);
  }

  takeStone(side) {
    const { player } = side;
    if (!this.running || !this.isHunted(side)) return message(player, "Only the hunted may take a stone from the dispenser.");
    if (holdsStone(player) || STONES.some((stone) => count(player, stone))) return message(player, "You already have a stone.");
    if (!player.getInventory().getFreeSlots()) return message(player, "You need a free inventory space to take a stone.");
    animate(player, SHOW.takeStone);
    give(player, STONES[Rules.stoneFor(side.score)]);
    message(player, "You take a stone from the dispenser. Wield it to begin gathering charge.");
  }
  pass(side, place) {
    const door = Rules.doorway(place) ?? nearDoor(at(side.player)), { player } = side;
    if (!door || side.moving) return;
    if (side.house) {
      if (side.house !== door.house) return;
      this.step(side, door.outer, () => { side.house = null; side.left = this.clock; player.setAppearanceHidden(false); this.hint(); });
      return;
    }
    if (!this.running || !this.isHunted(side)) return message(player, "Only the hunted may enter the houses.");
    if (this.clock - side.left < HOUSE.wait) return message(player, "You must wait before entering another house.");
    if (distance(at(player), door.outer) > 1) return message(player, "You need to stand next to the barrier to pass through it.");
    this.step(side, door.inner, () => this.enter(side, door.house));
  }
  step(side, to, after) {
    const { player } = side;
    side.moving = true;
    player.moveTo(tile(to));
    later(1, () => { side.moving = false; if (!side.gone && this.phase !== "over") after(); });
  }
  /** Inside a house nobody sees you and nobody can attack you, but it hurts. */
  enter(side, house) {
    const { player } = side, chaser = this.hunter.player;
    side.house = house;
    side.inside = 0;
    player.getCombat().reset();
    player.setAppearanceHidden(true);
    if (chaser.getCombat().getTarget() === player) { chaser.getCombat().reset(); chaser.getMovementQueue().resetFollow(); }
    hurt(player, Math.floor(player.getHitpoints() * HOUSE.entry));
    this.hint();
  }
  portal(side) {
    const { player, house } = side;
    if (!house || side.moving || !this.isHunted(side)) return;
    if (side.score < HOUSE.cost) return message(player, `You need at least ${HOUSE.cost} charges to activate the portal.`);
    side.score -= HOUSE.cost;
    const next = Math.random() < HOUSE.chance ? any(HOUSES.filter((one) => one !== house)) : null;
    const to = next ? any([[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => ({ x: next.x + x, y: next.y + y }))) : openGround();
    this.jump(side, to, PORTAL_TICKS, [SHOW.teleport, SHOW.portal, SHOW.appear, SHOW.portalEnd], () => {
      if (next) { side.house = next; side.inside = 0; return message(player, "The portal carries you to another house."); }
      side.house = null;
      side.left = this.clock;
      player.setAppearanceHidden(false);
      message(player, "The portal's energy fizzles and throws you out into the open!");
      this.hint();
    });
  }
  orb(side) {
    const { player } = side;
    if (!this.running || this.elapsed >= ROUND.ticks - ORB_TICKS) return message(player, "You can only use the tele-orb while a round is under way.");
    if (side.house) return message(player, "You can't use the tele-orb inside a house.");
    if (side.moving || player.getHitpoints() <= 0) return;
    Kit.take(player, "tele-orb");
    this.jump(side, { x: ARENA.x + ARENA.centre - 2 + random(4), y: ARENA.y + ARENA.centre - 2 + random(4) }, ORB_TICKS, [SHOW.orbOut, SHOW.orb, SHOW.orbIn, SHOW.orbEnd], () => {});
  }
  jump(side, to, ticks, [out, outSpot, back, backSpot], after) {
    const { player } = side, { round } = this;
    side.moving = true;
    player.getMovementQueue().reset().setBlockMovement(true);
    player.getCombat().reset();
    animate(player, out);
    graphic(player, outSpot);
    later(ticks, () => {
      if (side.gone || this.phase === "over" || this.round !== round || !this.running) { side.moving = false; return; }
      player.moveTo(tile(to));
      player.getMovementQueue().setBlockMovement(false);
      animate(player, back);
      graphic(player, backSpot);
      later(1, () => { side.moving = false; });
      after();
    });
  }

  died(side) {
    const { player } = side;
    Kit.restore(player);
    if (!this.running) return;
    if (this.isHunted(side)) {
      message(player, `You have been killed. Your charge for this round stands at ${side.score}.`);
      message(this.hunter.player, `You have killed ${name(player)}!`);
      side.moving = true;
      later(1, () => { side.moving = false; });
      return this.endRound(`${name(player)} has been killed`);
    }
    const target = at(this.quarry.player), far = DISPENSERS.filter((one) => distance(one, target) >= RESPAWN);
    this.move(side, beside(any(far.length ? far : DISPENSERS)));
    message(player, "You have been killed. The hunt goes on.");
    this.hint();
  }
  endRound(reason) {
    if (!this.running) return;
    const { quarry } = this;
    this.phase = "break";
    this.ticks = ROUND.break;
    for (const { player } of this.sides) message(player, `<col=7f7f00>${reason}. ${name(quarry.player)} finished the round with ${quarry.score} charges.`);
    for (const side of this.sides) {
      strip(side.player, STONES);
      side.house = null;
      side.left = -HOUSE.wait + this.clock;
      side.player.setAppearanceHidden(false);
      if (side.player.getHitpoints() > 0) Kit.restore(side.player);
    }
    if (this.round === 1) return this.finish();
    this.round++;
    this.hunted = 1 - this.hunted;
    this.place();
    this.hint();
  }
  finish() {
    const [a, b] = this.sides, won = Rules.victor(a.score, b.score), winner = won < 0 ? null : this.sides[won];
    this.end(winner, null);
  }
  /** Someone goes through a forfeit tunnel, logs out or is taken out of the arena. `stay`: they are somewhere else already. */
  forfeit(side, { stay = false } = {}) {
    if (this.phase === "over") return this.leave(side, stay);
    const rest = this.other(side);
    rest.score = Rules.compensation({ score: rest.score, hadTurn: rest.hadTurn, hunted: this.running && this.isHunted(rest) });
    message(rest.player, `<col=7f7f00>${name(side.player)} has left the arena. You win by forfeit with ${rest.score} charges.`);
    this.end(rest, side, () => this.leave(side, stay));
  }
  /** Pays both sides at once; who stayed sees the result after the break. */
  end(winner, quitter, first = () => {}) {
    this.phase = "over";
    for (const side of this.sides) { strip(side.player, MATCH_ITEMS); stance(side.player, false); side.player.getMovementQueue().setBlockMovement(true); }
    const show = onEnd(this, winner, quitter);
    first();
    if (quitter) show(quitter);
    later(ROUND.break, () => {
      for (const side of this.sides) {
        if (side.gone) continue;
        this.leave(side);
        show(side);
        reveal(side.player, side === winner);
      }
    });
  }
  leave(side, stay = false) {
    const { player } = side;
    if (side.gone) return;
    side.gone = true;
    stance(player, false);
    fighters.delete(player);
    if (this.sides.every((one) => !fighters.has(one.player))) matches.delete(this);
    cleanUp(player);
    if (!stay) player.moveTo(tile(LOBBY.arrive));
  }
  hint() {
    for (const side of this.sides) {
      const target = this.other(side), sender = side.player.getPacketSender();
      if (!this.running || side === this.hunter && target.house) sender.clearHintArrow();
      else sender.sendPlayerHint(target.player);
    }
  }
  draw() {
    for (const side of this.sides) {
      const rest = this.other(side), hunted = this.isHunted(side);
      const note = this.phase !== "round" ? "Get ready!" : hunted && !holdsStone(side.player) ? "Wield a stone of power!" : hunted && side.house ? "The house is hurting you!" : "";
      Windows.drawMatch(side.player, { hunted, own: side.score, other: rest.score, name: name(rest.player), elapsed: this.running ? this.elapsed : 0, note });
    }
  }
}

/** How someone stands, turns, walks and runs with the stone in both hands, as in 2008, in the order the appearance has them. */
const STANCE = [8998, 9000, 8997, 9001, 9002, 9003, 9004];
const stances = new WeakMap();
function stance(player, holding) {
  const mine = stances.get(player);
  if (holding === (!!mine && player.getRenderAnimations() === mine)) return;
  if (holding) {
    const set = STANCE.map((one) => Kit.id(`animations/a${one}`));
    stances.set(player, set);
    player.setRenderAnimations(set);
  } else {
    stances.delete(player);
    if (!mine || player.getRenderAnimations() !== mine) return;
    player.setRenderAnimations(null);
  }
  player.getUpdateFlag().flag(Kit.core().Flag.APPEARANCE);
}
const holdsStone = (player) => STONES.some((stone) => id(stone) === worn(player, "WEAPON_SLOT")?.getId());
const hurt = (player, amount) => { if (amount > 0) player.getCombat().getHitQueue().addPendingDamage([new (core().HitDamage)(amount, core().HitMask.RED)]); };
const isFree = ({ x, y }) => core().RegionManager.getClipping(x, y, 0, null) === 0;
const beside = ({ x, y }) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].map(([dx, dy]) => ({ x: x + dx, y: y + dy, z: 0 })).filter(isFree).sort((a, b) => Rules.fromCentre(a) - Rules.fromCentre(b))[0] ?? { x, y: y - 1, z: 0 };
function nearDoor(place) {
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) { const door = Rules.doorway({ x: place.x + x, y: place.y + y }); if (door) return door; }
  return null;
}
/** Free ground between the houses. */
function openGround() {
  for (let attempt = 0; attempt < 300; attempt++) {
    const place = { x: ARENA.x + ARENA.centre - 20 + random(40), y: ARENA.y + ARENA.centre - 20 + random(40), z: 0 }, far = Rules.fromCentre(place);
    if (far >= 9 && far <= 20 && !Rules.houseAt(place) && !Rules.doorway(place) && isFree(place)) return place;
  }
  return { x: ARENA.x + ARENA.centre, y: ARENA.y + ARENA.centre + 10, z: 0 };
}
/** Takes the things of the game off someone and makes them an ordinary player again. */
function cleanUp(player) {
  strip(player, MATCH_ITEMS);
  Windows.hide(player);
  player.setAppearanceHidden(false);
  player.getMovementQueue().setBlockMovement(false);
  if (player.isRegistered?.() === false) return;
  Kit.restore(player);
  Kit.showAttack(player, false);
  player.getPacketSender().clearHintArrow();
}
/** How it went, for everyone in the lobby to see. */
const reveal = (player, won) => later(2, () => {
  if (player.isRegistered?.() === false) return;
  if (won) animate(player, SHOW.pose);
  graphic(player, won ? SHOW.winner : SHOW.loser);
});
const supply = (player) => { for (const [item, amount] of SUPPLIES) give(player, item, amount); };
/** Bandages take one place each; the runes and the orb one place for all. */
/** Room for the supplies, and one space more for the stone of whoever is hunted. */
const SUPPLY_SLOTS = 1 + SUPPLIES.reduce((sum, [item, amount]) => sum + (item === "bandages" ? amount : 1), 0);

module.exports = { Match, MATCH_ITEMS, SUPPLY_SLOTS, fighters, matches, sideOf, supply, cleanUp, holdsStone, message, listen: (work) => { onEnd = work; } };
