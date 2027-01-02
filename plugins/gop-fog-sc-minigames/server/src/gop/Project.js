"use strict";

// The game: two teams wait in the guild, go through eight rune temples and move their orbs into each altar.

const { id, as, api, core } = require("./Game.js");
const { any, between, tile, at, distance, name, animate, graphic, graphicAt, level, give, strip, worn, wear, every, later, time } = require("./Kit.js");
const Talk = require("./Talk.js");
const { CLOCK, TEAM, WAND, ROBES, ACTIVITY, BARRIER, ALTARS, TILES, GUILD, ESSENCE } = require("./Data.js");
const { other, winner, essence, tokens, penalty, wandFor, full, altarDistance, aim } = require("./Rules.js");
const Windows = require("./Windows.js");

const PENALTY_UNTIL = "gop_penalty_until";
const TEAMS = ["yellow", "green"];
const WANDS = TEAMS.flatMap((team) => [`${team}-attractor`, `${team}-repeller`, `${team}-barrier`]);
const KIT = [...WANDS, ...TEAMS.map((team) => `team-hat-${team}`)];
/** Animations and graphics of a pulse by team, for the three wand strengths. */
const SHOW = {
  yellow: { attract: ["g1755", "g1768", "g1770"], repel: ["g1756", "g1762", "g1764"], shot: "g1758", placed: "g1750", gone: "g1752" },
  green: { attract: ["g1753", "g1767", "g1769"], repel: ["g1754", "g1761", "g1763"], shot: "g1757", placed: "g1749", gone: "g1751" },
};
const ANIMATION = { attract: "a10173", repel: "a10172", leave: "a10180", land: "a10182", place: "a10184", destroy: "a10186", appear: "a10137", vanish: "a10135" };
const GRAPHIC = { leave: "g1771", land: "g1772" };
const TELEPORT = 4;

/** Each player in a team, waiting or playing. */
const members = new Map();
const orbs = new Map();
let games = [], lobby = null, running = false, nextGame = 1;

const memberOf = (player) => members.get(player) ?? null;
const message = (player, text) => player.getPacketSender().sendMessage(text);
const colour = (team) => team === "yellow" ? "Yellow" : "Green";

let TempleClass = null;
/** A copy of one temple for one game. It stays until the game closes it, also while nobody is in it yet. */
function templeClass() {
  return TempleClass ??= class Temple extends core().TemplatedInstanceArea {
    constructor() { super(SQUARE / 8, SQUARE / 8); }
    getName() { return "The Great Orb Project"; }
    postLeave(mobile) { this.remove(mobile); }
  };
}
/** The upper levels hold scenery that is seen from the ground. */
const SQUARE = 64, PLANES = 4;
/** Copies the map square of an altar with all its levels, and says where everything of Data.ALTARS lies in the copy. */
function copyTemple(row) {
  const area = new (templeClass())(), corner = row.altar.map((value) => value >> 6 << 6);
  for (let plane = 0; plane < PLANES; plane++) for (let x = 0; x < SQUARE / 8; x++) for (let y = 0; y < SQUARE / 8; y++) area.setChunk(plane, x, y, { sourceChunkX: corner[0] / 8 + x, sourceChunkY: corner[1] / 8 + y, sourcePlane: plane, rotation: 0 });
  const dx = area.getBaseX() - corner[0], dy = area.getBaseY() - corner[1], [left, right, bottom, top] = row.area;
  return { ...row, temple: area, altar: [row.altar[0] + dx, row.altar[1] + dy], arrival: [row.arrival[0] + dx, row.arrival[1] + dy], area: [left + dx, right + dx, bottom + dy, top + dy] };
}

class Project {
  constructor() {
    Object.assign(this, { number: nextGame++, altar: -1, clock: 0, score: { yellow: 0, green: 0 }, winners: [], orbs: new Set(), barriers: new Set(), portal: null, place: null, temples: new Set(), teams: { yellow: new Set(), green: new Set() } });
  }
  get players() { return [...this.teams.yellow, ...this.teams.green]; }
  get started() { return this.altar >= 0; }
  get inRound() { return this.started && this.clock >= CLOCK.roundStart && this.clock < CLOCK.roundEnd; }
  /** In the temple of this round. */
  holds(place) { return this.started && this.place.temple.contains(tile(place)); }
  /** In a temple of this game, this round's or the one before it. */
  owns(place) { const where = tile(place); return [...this.temples].some((temple) => temple.contains(where)); }
  closeTemple(temple) { if (this.temples.delete(temple) && !temple.isDestroyed()) temple.destroy(); }
  spawn(alias, place, temple) {
    if (!temple) return api().spawnNpc({ id: as("npc", alias), ...place });
    const npc = core().NPC.create(as("npc", alias), tile(place));
    temple.enter(npc);
    core().World.getAddNPCQueue().push(npc);
    return npc;
  }
  say(text) { for (const member of this.players) message(member.player, text); }

  tick() {
    if (!this.started) return this.wait();
    this.clock++;
    if (this.clock === CLOCK.portalClose) this.closePortal();
    if (this.clock === CLOCK.roundStart) for (const team of TEAMS) for (let orb = 0; orb < TEAM.orbs; orb++) this.addOrb(team);
    if (this.inRound) this.play();
    if (this.clock === CLOCK.roundEnd) this.endRound();
    if (this.clock === CLOCK.barriersGone) this.clearBarriers();
    if (this.clock >= CLOCK.nextPortal) {
      if (this.altar + 1 >= ALTARS.length) return this.end();
      this.nextAltar();
    }
    for (const member of this.players) this.watch(member);
  }
  wait() {
    // Who leaves the guild while the team still waits has left the team, which costs nothing yet.
    for (const { player } of this.players) if (!inGuild(at(player))) leave(player, { back: false });
    const ready = TEAMS.every((team) => this.teams[team].size >= Project.least);
    if (!ready) { this.clock = 0; return; }
    this.clock++;
    if (this.clock < CLOCK.lobby) return;
    lobby = null;
    this.nextAltar();
    for (const member of this.players) Project.hurry(member);
  }
  nextAltar() {
    const from = this.started ? { x: this.place.arrival[0], y: this.place.arrival[1], z: 0 } : TILES.portal;
    const before = this.place?.temple ?? null;
    this.altar++;
    this.place = copyTemple(ALTARS[this.altar]);
    this.temples.add(this.place.temple);
    this.clock = 0;
    this.score = { yellow: 0, green: 0 };
    if (this.portal) api().removeNpc(this.portal);
    this.portal = this.spawn("portal", from, before);
    for (const member of this.players) {
      member.barrier = null;
      member.arrived = false;
      member.player.getPacketSender().sendEntityHint(this.portal);
    }
  }
  closePortal() {
    if (this.portal) api().removeNpc(this.portal);
    this.portal = null;
    // Who has gone elsewhere meanwhile has left the project, and is not fetched back.
    for (const member of this.players) this.watch(member);
    for (const member of this.players) if (!member.arrived && !member.travelling) {
      message(member.player, "You are pulled through the portal.");
      member.player.getPacketSender().sendInterfaceRemoval();
      this.travel(member);
    }
    // Everyone has gone through: the copy of the temple before can go.
    const old = [...this.temples].filter((temple) => temple !== this.place.temple);
    later(TELEPORT + 2, () => old.forEach((temple) => this.closeTemple(temple)));
  }
  travel(member) {
    const { player } = member, { altar } = this;
    member.travelling = true;
    member.hold = null;
    // The server sends bots away from a guild without a real player: the ones of this game go along with the first who leaves it.
    if (this.altar === 0 && !player.isPlayerBot()) for (const bot of this.players) if (bot.player.isPlayerBot() && !bot.arrived && !bot.travelling) this.travel(bot);
    player.getMovementQueue().reset();
    animate(player, `animations/${ANIMATION.leave}`);
    graphic(player, `graphics/${GRAPHIC.leave}`);
    later(TELEPORT, () => {
      member.travelling = false;
      if (members.get(player) !== member || this.altar !== altar) return;
      const [x, y] = this.place.arrival;
      // Marked before the move: whoever is outside the temple after it has left.
      member.arrived = true;
      this.place.temple.enter(player);
      player.moveTo(tile({ x, y }));
      animate(player, `animations/${ANIMATION.land}`);
      graphic(player, `graphics/${GRAPHIC.land}`);
      player.getPacketSender().clearHintArrow();
    });
  }

  /** Every player, every tick: who went away, and the activity that runs down. */
  watch(member) {
    const { player } = member;
    if (!members.has(player)) return;
    if (this.started && !member.travelling && !this.stillThere(member)) return leave(player, { back: false });
    if (!this.inRound || (this.clock - CLOCK.roundStart) % ACTIVITY.every) return;
    member.activity = Math.max(0, member.activity - ACTIVITY.drain);
    if (member.activity === 0) {
      leave(player);
      return Talk.start(api(), player, id("elriss"), [Talk.npc("Hmph! If you're not going to take part in the project then you shall not share in the rewards!")]);
    }
    if (member.activity > ACTIVITY.low) member.warned = false;
    else if (!member.warned) {
      member.warned = true;
      message(player, "<col=ff0000>Warning: Your activity bar is getting low! Help out with the project to refill it!");
    }
  }
  /** In this round's temple once through the portal; until then where it is open: the guild at first, later the temple before. */
  stillThere(member) {
    const place = at(member.player);
    return member.arrived ? this.holds(place) : this.altar === 0 ? inGuild(place) : this.owns(place);
  }
  active(member, amount) { member.activity = Math.min(ACTIVITY.most, member.activity + amount); }

  addOrb(team) {
    const [left, right, bottom, top] = this.place.area, { RegionManager } = core();
    for (let attempt = 0; attempt < 200; attempt++) {
      const place = { x: between(left, right), y: between(bottom, top), z: 0 };
      if (altarDistance(place, this.place.altar) < 3 || RegionManager.getClipping(place.x, place.y, 0, this.place.temple) !== 0 || [...this.orbs].some((orb) => distance(at(orb.npc), place) === 0)) continue;
      const npc = this.spawn(`${team}-orb`, place, this.place.temple);
      const orb = { npc, team, game: this, goal: null, taken: false };
      this.orbs.add(orb);
      orbs.set(npc, orb);
      animate(npc, `animations/${ANIMATION.appear}`);
      return;
    }
  }
  removeOrb(orb) {
    if (!this.orbs.delete(orb)) return;
    orbs.delete(orb.npc);
    api().removeNpc(orb.npc);
  }

  /** One tick of a round: the wands that are held on an orb, then the orbs. */
  play() {
    for (const member of this.players) this.hold(member);
    for (const orb of [...this.orbs]) this.move(orb);
  }
  hold(member) {
    const { hold, player } = member;
    if (!hold) return;
    const { orb } = hold;
    if (!this.orbs.has(orb) || orb.taken) return this.letGo(member);
    if (distance(at(player), at(orb.npc)) <= WAND.range) return this.pulse(member, orb, hold.attract);
    // The orb drifted out of reach: the wand's owner walks after it.
    member.following = true;
    core().PathFinder.calculateEntityRoute?.(player, orb.npc, WAND.range);
    member.following = false;
  }
  letGo(member) {
    member.hold = null;
  }
  /** A click with a wand. Your own orb you hold on to; an orb of the others gets one pulse. */
  use(member, orb, attract) {
    const { player, team } = member;
    if (!this.inRound || !this.orbs.has(orb) || orb.taken || !this.holds(at(player))) return;
    this.letGo(member);
    player.getMovementQueue().reset();
    if (orb.team !== team) {
      if (this.clock >= CLOCK.roundEnd - WAND.deaf) return message(player, `The ${orb.team} orbs have stopped responding to ${team} wands.`);
      this.pulse(member, orb, attract);
      return this.active(member, ACTIVITY.other);
    }
    // Two of a team can hold the same orb, and get in each other's way: it goes where the last pulse sends it.
    member.hold = { orb, attract };
    this.pulse(member, orb, attract);
  }
  pulse(member, orb, attract) {
    const { player, team } = member, from = at(player), to = at(orb.npc);
    const wand = wandFor(level(player, "RUNECRAFTING") + robeLevels(player)), show = SHOW[team], kind = attract ? "attract" : "repel";
    member.helped.add(this.altar);
    this.active(member, ACTIVITY.own);
    player.setMobileInteraction?.(orb.npc);
    animate(player, `animations/${ANIMATION[kind]}`);
    graphic(player, `graphics/${show[kind][wand.size]}`);
    const { Projectile } = core();
    if (attract) new Projectile(tile(to), tile(from), player, id(`graphics/${show.shot}`), 0, 45, 31, 31, this.place.temple).withAngle(0).sendProjectile();
    else new Projectile(tile(from), tile(to), orb.npc, id(`graphics/${show.shot}`), 0, 45, 31, 35, this.place.temple).withAngle(0).sendProjectile();
    const goal = aim(to, from, wand.tiles, attract);
    if (goal) Object.assign(orb, { goal, speed: wand.speed });
  }
  move(orb) {
    if (orb.taken) return;
    const queue = orb.npc.getMovementQueue(), place = at(orb.npc);
    if (altarDistance(place, this.place.altar) <= 1) return this.absorb(orb);
    if (!orb.goal) return;
    const steps = orb.speed === 1.5 ? 1 + this.clock % 2 : orb.speed;
    queue.reset();
    queue.setScriptedRun(steps > 1);
    let here = { ...place };
    for (let step = 0; step < steps; step++) {
      const next = this.step(queue, here, orb.goal);
      if (!next) { if (!step) orb.goal = null; break; }
      queue.addSteps(tile(next));
      here = next;
      if (altarDistance(here, this.place.altar) <= 1) break;
    }
  }
  /** Straight to its goal, else along a wall; a barrier or a pillar stops it. */
  step(queue, from, goal) {
    const dx = Math.sign(goal.x - from.x), dy = Math.sign(goal.y - from.y);
    for (const [x, y] of [[dx, dy], [dx, 0], [0, dy]]) {
      if (!x && !y) continue;
      const next = { x: from.x + x, y: from.y + y, z: from.z };
      if (queue.canWalkTo(tile(next), tile(from))) return next;
    }
    return null;
  }
  absorb(orb) {
    orb.taken = true;
    orb.goal = null;
    orb.npc.getMovementQueue().reset();
    const { altar } = this;
    later(2, () => {
      if (!this.orbs.has(orb) || this.altar !== altar) return;
      animate(orb.npc, `animations/${ANIMATION.vanish}`);
      if (this.inRound) {
        this.score[orb.team]++;
        this.addOrb(orb.team);
      }
      later(2, () => this.removeOrb(orb));
    });
  }

  endRound() {
    const won = winner(this.score);
    this.winners.push(won);
    for (const orb of [...this.orbs]) this.removeOrb(orb);
    for (const member of this.players) {
      this.letGo(member);
      const amount = essence(this.score[member.team], this.score[other(member.team)]);
      message(member.player, won ? `The ${won} team wins the ${this.place.name} altar, ${Math.max(this.score.yellow, this.score.green)} orbs to ${Math.min(this.score.yellow, this.score.green)}.` : `The ${this.place.name} altar is a draw.`);
      give(member.player, ESSENCE, amount);
    }
  }
  end() {
    const finished = this.winners.length === ALTARS.length;
    games = games.filter((game) => game !== this);
    this.clear();
    for (const member of this.players) {
      const { player, team } = member, { helped } = member, { winners } = this;
      if (!finished) message(player, "You did not have enough players to continue the game.");
      out(member);
      if (this.owns(at(player))) player.moveTo(tile(TILES.back));
      if (winners.length) reward(player, team, winners, helped, finished);
    }
    this.teams.yellow.clear();
    this.teams.green.clear();
    later(2, () => { for (const temple of [...this.temples]) this.closeTemple(temple); });
  }
  clear() {
    for (const orb of [...this.orbs]) this.removeOrb(orb);
    this.clearBarriers();
    if (this.portal) api().removeNpc(this.portal);
    this.portal = null;
  }

  barrierAt(place) { return [...this.barriers].find((barrier) => barrier.place.x === place.x && barrier.place.y === place.y) ?? null; }
  clearBarriers() { for (const barrier of [...this.barriers]) this.removeBarrier(barrier); }
  removeBarrier(barrier) {
    if (!this.barriers.delete(barrier)) return;
    core().ObjectManager.deregister(barrier.object, true);
    for (const member of this.players) if (member.barrier === barrier) member.barrier = null;
  }
  makeBarrier(member) {
    const { player, team } = member, place = at(player);
    if (!this.inRound || !this.holds(place) || place.z !== 0 || this.barriers.size && [...this.barriers].some((one) => distance(one.place, place) === 0 && one.team === team)) return message(player, "You cannot create a barrier here.");
    if (altarDistance(place, this.place.altar) <= 1) return message(player, "You cannot create a barrier this close to the altar.");
    if (distance(place, { x: this.place.arrival[0], y: this.place.arrival[1] }) <= 1) return message(player, "Please do not block the exit.");
    if (member.barrierAt > this.total()) return;
    member.barrierAt = this.total() + BARRIER.delay;
    this.letGo(member);
    player.getMovementQueue().reset();
    if (member.barrier) this.removeBarrier(member.barrier);
    animate(player, `animations/${ANIMATION.place}`);
    graphicAt(place, `graphics/${SHOW[team].placed}`);
    const { altar } = this;
    later(BARRIER.placed, () => {
      if (!members.has(player) || this.altar !== altar || !this.inRound) return;
      // One that the other team left on the same tile makes room for the new one.
      const old = this.barrierAt(place);
      if (old) this.removeBarrier(old);
      const { GameObject, ObjectManager } = core();
      const barrier = { place, team, object: new GameObject(as("object", `barrier-${team}`), tile(place), 10, between(0, 3), this.place.temple) };
      ObjectManager.register(barrier.object, true);
      this.barriers.add(barrier);
      member.barrier = barrier;
      this.active(member, ACTIVITY.barrier);
    });
  }
  total() { return (this.altar + 1) * CLOCK.nextPortal + this.clock; }
  destroyBarrier(member, place) {
    const barrier = this.barrierAt(place), { player, team } = member;
    if (!barrier || member.destroyAt > this.total()) return;
    member.destroyAt = this.total() + 1;
    this.letGo(member);
    animate(player, `animations/${ANIMATION.destroy}`);
    if (barrier.team !== team && between(1, BARRIER.chance) > 1) return message(player, "You fail to remove the barrier.");
    message(player, "You remove the barrier.");
    graphicAt(barrier.place, `graphics/${SHOW[barrier.team].gone}`);
    this.removeBarrier(barrier);
    this.active(member, ACTIVITY.barrier);
  }
  passBarrier(member, place) {
    const { player } = member, from = at(player);
    if (!this.barrierAt(place) || distance(from, place) > 1) return;
    const to = { x: 2 * place.x - from.x, y: 2 * place.y - from.y, z: 0 }, { RegionManager, ForceMovement, ForceMovementTask, Location } = core();
    if (distance(from, place) === 0 || RegionManager.getClipping(to.x, to.y, 0, this.place.temple) !== 0) return message(player, "You can't pass through the barrier from here.");
    const direction = to.y > from.y ? 0 : to.x > from.x ? 1 : to.y < from.y ? 2 : 3;
    api().getTaskManager().submit(new ForceMovementTask(player, 2, new ForceMovement(tile(from), new Location(to.x - from.x, to.y - from.y, 0), 0, 60, direction, 819)));
  }

  status() {
    if (!this.started && !this.clock) return "Waiting for players to join.";
    if (!this.started) return `Starting in ${time(CLOCK.lobby - this.clock)}`;
    if (this.clock >= CLOCK.roundEnd) return "Waiting for portal to open.";
    if (this.clock < CLOCK.roundStart) return this.portal ? "The portal is open!" : "Waiting for orbs to appear.";
    return `${this.place.name} altar: ${time(CLOCK.roundEnd - this.clock)}`;
  }
  draw() {
    const view = { ...this.score, time: this.status(), winners: this.winners };
    for (const member of this.players) Windows.draw(member.player, { ...view, activity: this.started ? member.activity : null });
  }

  static hurry({ player, team }) {
    player.getPacketSender().sendInterfaceRemoval();
    if (!inGuild(at(player))) return;
    const lines = team === "yellow"
      ? ["Don't just stand there. Get into the Air Altar!", "The portal to the first altar is open. Go get those yellow orbs!"]
      : ["Quick, get in there and stop Vief's team! Go in the portal and defend the altar.", "Ah, the portal to the first altar has opened. Better get going!", "Stop dawdling and enter the portal to the Air Altar."];
    Talk.start(api(), player, id(team === "yellow" ? "vief" : "acantha"), [Talk.npc(any(lines))]);
  }
}
Project.least = TEAM.least;

const inGuild = ({ x, y }) => x >> 6 === GUILD.x >> 6 && y >> 6 === GUILD.y >> 6;
/** The robes of the guild make you better with the wands, but only in the game. */
function robeLevels(player) {
  let sum = 0;
  for (const [part, slot] of [["gloves", "HANDS_SLOT"], ["robe", "BODY_SLOT"], ["skirt", "LEG_SLOT"]]) {
    const item = worn(player, slot)?.getId();
    if (["yellow", "green", "blue"].some((one) => as("item", `${part}-${one}`) === item)) sum += ROBES[part];
  }
  return sum;
}

function tick() {
  for (const game of [...games]) game.tick();
  for (const game of games) game.draw();
  if (games.length) return true;
  running = false;
  lobby = null;
  return false;
}
/** The teams that wait now. */
function waiting() {
  if (!lobby) games.push(lobby = new Project());
  if (!running) { running = true; every(tick); }
  return lobby;
}
const sizes = () => ({ yellow: lobby?.teams.yellow.size ?? 0, green: lobby?.teams.green.size ?? 0 });
const isFull = (team) => full(sizes()[team], sizes()[other(team)]);
const smaller = () => { const { yellow, green } = sizes(); return yellow < green ? "yellow" : green < yellow ? "green" : any(TEAMS); };
/** Your head, your hand and two places in your pack. */
const hasRoom = (player) => player.getInventory().getFreeSlots() >= 2 && !["HEAD_SLOT", "WEAPON_SLOT"].some((slot) => worn(player, slot)?.getId() > 0);

/** Says why someone can't join yet because they left a game, and returns true. */
function penalised(player) {
  const left = Number(player.getAttribute(PENALTY_UNTIL) ?? 0) - Date.now();
  if (left <= 0) return false;
  const minutes = Math.ceil(left / 60000);
  message(player, `You left your last game early. You can't join another for ${minutes} more ${minutes === 1 ? "minute" : "minutes"}.`);
  return true;
}
function join(player, team) {
  if (members.has(player) || isFull(team) || !hasRoom(player)) return false;
  const game = waiting(), member = { player, team, game, activity: ACTIVITY.most, helped: new Set(), hold: null, barrier: null, warned: false, arrived: false, travelling: false, barrierAt: 0, destroyAt: 0 };
  members.set(player, member);
  game.teams[team].add(member);
  wear(player, "HEAD_SLOT", `team-hat-${team}`);
  wear(player, "WEAPON_SLOT", `${team}-attractor`);
  give(player, `${team}-repeller`);
  give(player, `${team}-barrier`);
  game.draw();
  return true;
}
/** Takes someone out of their team, with everything that belongs to the game. */
function out(member) {
  const { player, game, team } = member;
  game.letGo(member);
  members.delete(player);
  game.teams[team].delete(member);
  strip(player, KIT);
  Windows.hide(player);
  player.getPacketSender().clearHintArrow();
}
/** Leaves the team. In a running game that costs a wait before the next one. */
function leave(player, { back = true } = {}) {
  const member = members.get(player);
  if (!member) return;
  const { game } = member, started = game.started;
  if (member.barrier) game.removeBarrier(member.barrier);
  out(member);
  if (!started) {
    if (!game.players.length) { games = games.filter((one) => one !== game); lobby = null; }
    return message(player, "You leave the team.");
  }
  if (back && game.owns(at(player)) || back && !inGuild(at(player))) player.moveTo(tile(TILES.back));
  if (game.winners.length < ALTARS.length) {
    player.setAttribute(PENALTY_UNTIL, Date.now() + penalty(game.altar) * 600);
    if (game.winners.length) reward(player, member.team, game.winners, member.helped, false);
  }
  if (TEAMS.some((team) => game.teams[team].size === 0)) game.end();
}

function reward(player, team, winners, helped, finished) {
  const amount = tokens(team, winners, helped), leader = team === "yellow" ? "vief" : "acantha";
  if (amount) {
    give(player, "token", amount);
    message(player, `Wizard ${team === "yellow" ? "Vief" : "Acantha"} gives you ${amount} tokens.`);
  }
  if (!finished) return;
  const own = winners.filter((one) => one === team).length, theirs = winners.filter((one) => one === other(team)).length;
  const altars = `${own} ${own === 1 ? "altar" : "altars"}`, lazy = helped.size < ALTARS.length;
  const lines = [];
  if (own > theirs && lazy) lines.push("Hmmm, our team did well, but you didn't make much of an effort did you? You must contribute at each altar!");
  else if (team === "yellow") lines.push(own > theirs ? `Excellent! We claimed ${altars} and Acantha's followers only got ${theirs}! This should really put our efforts beyond that of Wizard Acantha's.`
    : own === theirs ? `A draw? Both teams claimed ${altars}.` : own === 0 ? "This was a disaster! I'm making a note here: HUGE FAILURE"
      : any([`Have a nice relaxing trip, did you? You managed to capture ${altars}, so I suppose that's something, but Acantha's followers took ${theirs}!`, `You captured ${altars}, but you let Acantha's followers take ${theirs}! At this rate, the science of Runecrafting will never progress.`]));
  else lines.push(own > theirs ? `Well done! You saved ${altars} and Vief's team only got ${theirs}.`
    : own === theirs ? `A stalemate? I could have done better blindfolded. How can you expect to save the altars when both teams claimed ${altars}?`
      : own === 0 ? `No altars? Did you even pay attention when I explained what you were supposed to do? You let Vief's team get ${theirs} altars.` : `You only saved ${altars}. You let Vief's team get ${theirs} altars.`);
  if (own < theirs && lazy) lines.push("Well, it's no wonder we lost! You didn't make much of an effort did you? You must contribute at each altar if we are to win!");
  later(1, () => {
    Talk.start(api(), player, id(leader), [...lines.map((line) => Talk.npc(line)), Talk.run(() => Windows.result(player, team, winners, amount))]);
  });
}

module.exports = { Project, KIT, WANDS, TEAMS, ANIMATION, GRAPHIC, memberOf, orbs, waiting, isFull, smaller, hasRoom, penalised, join, leave, inGuild, robeLevels, message, colour, games: () => games };
