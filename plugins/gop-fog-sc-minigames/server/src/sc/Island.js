"use strict";

// One game: an island of 64 plots for two teams, who take clay, make things of it and bring them to their base.

const { id, as, core, api } = require("./Game.js");
const Kit = require("./Kit.js");
const { random, tile, at, distance, name, animate, graphic, give, take, count, level, every, later, wear } = Kit;
const { SIZE, TEMPLATE, TEAMS, CLOCK, GATHER, FRAGMENTS, PICK_UP, levelFor, TABLES, KILN, SCORE, BARRIER, KILN_SHELTER, AGILITY, CAMP } = require("./Data.js");
const Maps = require("./Maps.js");
const Rules = require("./Rules.js");
const Windows = require("./Windows.js");
const Familiars = require("./Familiars.js");
const Summon = require("../Summon.js");

const message = (player, text) => player.getPacketSender().sendMessage(text);
const SIDE = 8;
const SHOW = { build: "animations/a10589", pass: "animations/a10584", passBlue: "graphics/g1870", passRed: "graphics/g1871", climb: 839, jump: 6132, pray: 645 };
/** In a base: where its people come in and where its mystic stands. */
const ENTRY = [[4, 5], [4, 2]], MANAGER = [[4, 2], [3, 5]];
const DOORS = [
  [["door-blue-a", 1, 3, 7], ["door-blue-b", 1, 4, 7], ["door-blue-a", 2, 7, 4], ["door-blue-b", 2, 7, 3]],
  [["door-red-a", 3, 4, 0], ["door-red-b", 3, 3, 0], ["door-red-a", 0, 0, 3], ["door-red-b", 0, 0, 4]],
];
/** The ring of a barrier: [x, y, shape, turn, door] within its plot. */
const RING = (() => {
  const low = 1, high = 6, ring = [[low, low, 1, 1], [low, high, 1, 2], [high, high, 1, 3], [high, low, 1, 0]];
  for (const more of [1, 4]) ring.push([low, low + more, 0, 2], [high, low + more, 0, 0], [low + more, low, 0, 1], [low + more, high, 0, 3]);
  ring.push([low, low + 3, 0, 2, 0], [low, low + 2, 0, 2, 1], [high, low + 3, 0, 0, 1], [high, low + 2, 0, 0, 0], [low + 2, low, 0, 1, 0], [low + 3, low, 0, 1, 1], [low + 2, high, 0, 3, 1], [low + 3, high, 0, 3, 0]);
  return ring;
})();
const wallAlias = (kind, team, damage) => `wall-${(kind - 1) * 12 + damage * 2 + team}`;
const gateAlias = (kind, team, which) => `wall-${(kind - 1) * 12 + 8 + which * 2 + team}`;
/** The tile on the inside of a gate or door, by the way it faces. */
const through = ({ x, y }, face) => [{ x: x - 1, y }, { x, y: y + 1 }, { x: x + 1, y }, { x, y: y - 1 }][face];

const games = new Set(), places = new Map();
const memberOf = (player) => places.get(player) ?? null;
let onEnd = () => () => {};
let AreaClass = null;
function areaClass() {
  return AreaClass ??= class Island extends core().TemplatedInstanceArea {
    constructor() { super(SIZE, SIZE); }
    getName() { return "Stealing Creation"; }
    isMulti() { return true; }
    allowSummonPet() { return false; }
  };
}

let kept = null;
/** What the tables keep: item id to [table, how much one counts]. */
function worth(itemId) {
  if (!kept) {
    kept = new Map();
    const { ItemDefinition } = core(), put = (item, table) => kept.set(id(item), [table, ItemDefinition.forId(id(item)).getValue()]);
    for (let kind = 1; kind <= 5; kind++) {
      put(`clay-${kind}`, "clay");
      for (const row of KILN) put(row.item(kind), row.table);
    }
  }
  return kept.get(itemId) ?? null;
}

class Game {
  constructor(teams) {
    this.members = new Map();
    this.plots = Rules.island();
    this.area = new (areaClass())();
    this.stock = [new Map(), new Map()];
    this.scores = [];
    this.managers = [];
    Object.assign(this, { left: CLOCK.game, clock: 0, over: false });
    this.build();
    teams.forEach((players, team) => players.forEach((player) => this.join(player, team)));
    games.add(this);
    every(() => this.tick());
  }
  build() {
    const { area, plots } = this, last = (SIZE - 1) * SIDE;
    for (let x = 0; x < SIZE; x++) for (let y = 0; y < SIZE; y++) {
      const [chunkX, chunkY] = Rules.chunkOf(plots[x][y]);
      area.setChunk(0, x, y, { sourceChunkX: TEMPLATE.chunkX + chunkX, sourceChunkY: TEMPLATE.chunkY + chunkY, sourcePlane: 0, rotation: plots[x][y].turn });
    }
    DOORS.forEach((doors, team) => doors.forEach(([alias, turn, x, y]) => this.place(as("object", alias), x + team * last, y + team * last, 0, turn)));
    MANAGER.forEach(([x, y], team) => {
      const npc = core().NPC.create(id(`manager-${1 + random(5)}`), area.tile(x + team * last, y + team * last, 0));
      area.enter(npc);
      core().World.getAddNPCQueue().push(npc);
      this.managers.push(npc);
    });
  }
  place(object, x, y, shape, turn) {
    const { GameObject, ObjectManager } = core();
    ObjectManager.register(new GameObject(object, this.area.tile(x, y, 0), shape, turn, this.area), true);
  }
  local(place) { return { x: place.x - this.area.getBaseX(), y: place.y - this.area.getBaseY() }; }
  plotOf(place) { const { x, y } = this.local(place), column = Math.floor(x / SIDE), row = Math.floor(y / SIDE); return { column, row, x: x - column * SIDE, y: y - row * SIDE, plot: this.plots[column]?.[row] ?? null }; }
  spot(column, row, x, y) { const place = this.area.tile(column * SIDE + x, row * SIDE + y, 0); return { x: place.getX(), y: place.getY(), z: 0 }; }

  join(player, team) {
    const score = Rules.newScore(team, name(player)), member = { player, team, score, game: this, familiar: null, work: null, hidden: false, moving: 0, kiln: 0, robbed: 0 };
    this.scores.push(score);
    this.members.set(player, member);
    places.set(player, member);
    player.setAttribute("sc_inside", true);
    player.getPacketSender().sendInterfaceRemoval();
    Kit.restore(player);
    Maps.send(api(), player, TEMPLATE.x, TEMPLATE.y);
    this.area.enter(player);
    player.moveTo(tile(this.entrance(member)));
    this.cape(member);
    Kit.showAttack(player, true);
    player.getPacketSender().sendPlayerOption(ROB, "Pickpocket", false);
    player.getPacketSender().sendPlayerOption(GIVE, "Give-to", false);
    message(player, `You are on the ${TEAMS[team]} team. Gather sacred clay, make things of it at a creation kiln and bring them to your base!`);
  }
  cape(member) { wear(member.player, "CAPE_SLOT", `cape-${TEAMS[member.team]}`); }
  entrance({ team }) { const last = team * (SIZE - 1), [x, y] = ENTRY[team]; return this.spot(last, last, x, y); }

  tick() {
    if (this.over) return false;
    this.clock++;
    this.left--;
    for (const member of [...this.members.values()]) {
      const { player } = member;
      if (!this.area.contains(player.getLocation()) && !member.dying) { this.leave(player, { stay: true }); continue; }
      this.hide(member);
      this.labour(member);
      Familiars.tick(member, this.clock);
    }
    if (this.over) return false;
    if (this.clock % BARRIER.decay === 0) for (let column = 0; column < SIZE; column++) for (let row = 0; row < SIZE; row++) this.wear(column, row);
    if (this.left <= 0) { this.end(); return false; }
    if (this.clock % 2 === 0) this.draw();
    return true;
  }
  draw() {
    const [blue, red] = [0, 1].map((team) => this.scores.filter((one) => one.team === team).reduce((sum, one) => sum + Rules.total(one), 0));
    for (const { player, team, score } of this.members.values()) Windows.drawGame(player, { team, left: this.left, own: Rules.total(score), blue, red });
  }

  /** In the fog nobody sees you. */
  hide(member) {
    const { plot, x, y } = this.plotOf(at(member.player)), hidden = plot?.type === "fog" && x >= 1 && x <= 4 && y >= 1 && y <= 4;
    if (hidden === member.hidden) return;
    member.hidden = hidden;
    member.player.setAppearanceHidden(hidden);
    if (!hidden) return;
    for (const { player } of this.members.values()) if (player.getCombat().getTarget() === member.player) { player.getCombat().reset(); message(player, "Your target is nowhere to be found."); }
  }
  /** Behind their own walls nobody can be attacked. */
  sheltered(member) {
    const { plot, x, y } = this.plotOf(at(member.player));
    if (!plot || plot.team !== member.team) return false;
    return plot.type === "base" || x >= 2 && x <= 5 && y >= 2 && y <= 5;
  }
  atKiln(member) { return member.kiln > this.clock; }
  hurt(member, damage) { if (damage > 0) member.score.damage += damage; }

  // ---- Clay
  gather(member, object, place) {
    const { player } = member, { plot, column, row } = this.plotOf(place), source = plot && GATHER[plot.type];
    if (!source || Rules.look(plot.left) === 2) return;
    const skill = plot.kind === 1 ? "HUNTER" : source.skill;
    if (level(player, skill) < levelFor(plot.kind)) return message(player, `You need a ${Windows.title(skill.toLowerCase())} level of ${levelFor(plot.kind)} to collect this level of clay.`);
    if (!player.getInventory().getFreeSlots()) return message(player, "You don't have enough inventory space for more clay.");
    const tool = plot.kind === 1 ? 0 : bestTool(player, source);
    player.getMovementQueue().reset();
    member.work = { plot, column, row, source, skill, tool, object, place, from: at(player), next: this.clock + Rules.gatherDelay(plot.kind, level(player, skill), tool) };
    animate(player, this.motion(member.work));
  }
  motion({ plot, source, tool }) { return `animations/a${plot.kind === 1 || !tool ? PICK_UP : source.animation + tool - 1}`; }
  labour(member) {
    const { player, work } = member;
    if (!work) return;
    const here = at(player);
    if (here.x !== work.from.x || here.y !== work.from.y || player.getHitpoints() <= 0 || player.getCombat().getTarget()) { member.work = null; return; }
    if (this.clock < work.next) { if ((work.next - this.clock) % 4 === 0) animate(player, this.motion(work)); return; }
    const { plot } = work;
    if (plot.left <= 0 || !player.getInventory().getFreeSlots()) { member.work = null; animate(player, -1); return; }
    give(player, `clay-${plot.kind}`);
    member.score.gathering += SCORE.clay * plot.kind;
    if (random(plot.kind + 1) === 0) this.use(work);
    work.next = this.clock + Rules.gatherDelay(plot.kind, level(player, work.skill), work.tool);
    if (plot.left > 0) animate(player, this.motion(work));
  }
  /** One of a plot's sixty is gone. */
  use({ plot, source, object, place }) {
    const before = Rules.look(plot.left);
    plot.left--;
    const now = Rules.look(plot.left), looks = plot.kind === 1 ? FRAGMENTS : source.looks[plot.kind - 1];
    if (now !== before && looks[now] !== looks[before]) {
      const where = this.local(place);
      this.place(as("object", looks[now]), where.x, where.y, object.getType(), object.getFace());
    }
    if (plot.left === 0 && this.left > CLOCK.last && this.plots.every((column) => column.every((one) => !(one.left > 0)))) {
      this.left = CLOCK.last;
      for (const { player } of this.members.values()) message(player, "<col=ff0000>All of the sacred clay has been gathered. The game will end in one minute!");
    }
  }
  make(member, row, kind, wanted) {
    const { player } = member, amount = Math.min(Math.trunc(wanted), count(player, `clay-${kind}`));
    if (!(amount > 0)) return message(player, "You have no clay of that class to process.");
    // With a Summoning skill on the server a pouch asks for it, as the game did.
    const skill = row.skill ?? (row.name === "pouch" && Summon.isSkill() ? "SUMMONING" : null);
    if (skill && level(player, skill) < levelFor(kind)) return message(player, `You need a ${Windows.title(skill.toLowerCase())} level of ${levelFor(kind)} to work that quality of clay.`);
    take(player, `clay-${kind}`, amount);
    give(player, row.item(kind), row.amount(kind) * amount);
    member.score.processing += SCORE.clay * kind * amount;
  }
  openKiln(member) {
    member.kiln = this.clock + KILN_SHELTER;
    member.player.getMovementQueue().reset();
    Windows.openKiln(member.player);
  }

  // ---- The base
  store(member, itemId, amount) {
    const found = worth(itemId);
    if (!found) return false;
    const stock = this.stock[member.team];
    stock.set(itemId, (stock.get(itemId) ?? 0) + amount);
    member.score.deposited += found[1] * amount;
    return true;
  }
  /** Everything but the best tool of each kind. */
  deposit(member, only = null) {
    const { player } = member, keep = new Set(only !== null ? [] : Object.values(GATHER).map((source) => { const tool = [5, 4, 3, 2, 1].find((kind) => count(player, `${source.tool}-${kind}`) && level(player, source.skill) >= levelFor(kind)); return tool ? id(`${source.tool}-${tool}`) : -1; }));
    let moved = 0;
    for (const item of [...player.getInventory().getItems()]) {
      if (!item || item.getId() <= 0 || only !== null && item.getId() !== only || keep.delete(item.getId())) continue;
      const amount = item.getAmount(), itemId = item.getId();
      if (!worth(itemId)) continue;
      take(player, itemId, amount);
      this.store(member, itemId, amount);
      moved += amount;
    }
    message(player, moved ? "You put your things on your team's tables." : "You have nothing to put on the tables.");
  }
  on(team, table) { return [...this.stock[team]].filter(([itemId, amount]) => amount > 0 && worth(itemId)[0] === table); }
  withdraw(member, itemId, wanted) {
    const { player, score, team } = member, stock = this.stock[team], amount = Math.min(Math.trunc(wanted), stock.get(itemId) ?? 0);
    if (!(amount > 0)) return;
    if (Rules.total(score) <= 0) return message(player, "You need a score above zero to take items from your base.");
    if (!Kit.fits(player, itemId, amount)) return message(player, "You don't have enough inventory space.");
    stock.set(itemId, stock.get(itemId) - amount);
    give(player, itemId, amount);
    score.withdrawn += worth(itemId)[1] * amount;
  }

  // ---- Barriers
  /** Walks through a gate or door, to the other side of it. */
  pass(member, place, face) {
    const { player } = member, here = at(player), inner = through(place, face), { TimerKey } = core();
    if (player.getTimers().has(TimerKey.FREEZE)) return message(player, "A mysterious force prevents you from moving.");
    if (member.moving > this.clock) return;
    const near = (one) => here.x === one.x && here.y === one.y, to = near(place) ? inner : near(inner) ? place : distance(here, place) <= distance(here, inner) ? inner : place;
    if (Math.min(distance(here, place), distance(here, inner)) > 1) return message(player, "You can't reach that.");
    member.moving = this.clock + 2;
    player.getMovementQueue().reset();
    animate(player, SHOW.pass);
    graphic(player, member.team ? SHOW.passRed : SHOW.passBlue);
    player.moveTo(tile({ ...to, z: 0 }));
  }
  raise(member, place) {
    const { player, team } = member, { plot, column, row } = this.plotOf(place);
    if (!plot || plot.wall) return;
    const held = [5, 4, 3, 2, 1].filter((kind) => count(player, `barrier-${kind}`) >= BARRIER.cost);
    if (!held.length) return message(player, `You need ${BARRIER.cost} barriers of the same class to build.`);
    const kind = held.find((one) => level(player, "CONSTRUCTION") >= levelFor(one));
    if (!kind) return message(player, `You need a Construction level of ${levelFor(held.at(-1))} to build those barriers.`);
    const middle = this.spot(column, row, 3, 3), rivals = [...this.members.values()].filter((one) => one.team !== team);
    if (rivals.some((one) => distance(at(one.player), middle) <= BARRIER.clear)) return message(player, "You cannot build a barrier while players from the other team are near the pallet.");
    for (const one of rivals) if (distance(at(one.player), place) <= BARRIER.near) { one.player.getMovementQueue().reset().setBlockMovement(true); later(3, () => one.player.getMovementQueue().setBlockMovement(false)); }
    player.getMovementQueue().reset();
    animate(player, SHOW.build);
    later(1, () => {
      if (this.over || plot.wall || count(player, `barrier-${kind}`) < BARRIER.cost) return;
      take(player, `barrier-${kind}`, BARRIER.cost);
      Object.assign(plot, { wall: kind, team, health: kind * BARRIER.health });
      this.show(column, row);
    });
  }
  repair(member, place) {
    const { player, team } = member, { plot, column, row } = this.plotOf(place);
    if (!plot?.wall || plot.team !== team) return message(player, "You can only repair your own team's barriers.");
    if (plot.health >= plot.wall * BARRIER.health) return message(player, "This barrier doesn't need any repairing.");
    const kind = [1, 2, 3, 4, 5].find((one) => one >= plot.wall && count(player, `barrier-${one}`));
    if (!kind) return message(player, `You need a barrier of class ${plot.wall} or higher to repair this barrier.`);
    animate(player, SHOW.build);
    take(player, `barrier-${kind}`);
    plot.health = Math.min(plot.wall * BARRIER.health, plot.health + BARRIER.repair);
    this.show(column, row);
  }
  batter(member, place) {
    const { player, team } = member, { plot, column, row } = this.plotOf(place);
    if (!plot?.wall || plot.team === team) return message(player, "You can't attack your own team's barriers.");
    if (member.moving > this.clock) return;
    member.moving = this.clock + Math.max(1, player.getBaseAttackSpeed());
    animate(player, player.getAttackAnim());
    later(1, () => this.wear(column, row));
  }
  /** One less for a wall, from a blow or from time. */
  wear(column, row) {
    const plot = this.plots[column][row];
    if (!plot.wall || this.over) return;
    const before = Rules.damageLook(plot.health, plot.wall);
    plot.health--;
    if (plot.health <= 1) { Object.assign(plot, { wall: 0, team: -1, health: 0 }); return this.show(column, row); }
    if (Rules.damageLook(plot.health, plot.wall) !== before) this.show(column, row);
  }
  show(column, row) {
    const { wall, team, health } = this.plots[column][row], left = column * SIDE, low = row * SIDE;
    for (const [x, y, shape, turn, gate] of RING) {
      const alias = !wall ? gate === undefined ? "l39615" : gate ? "l39617" : "l39616" : gate === undefined ? wallAlias(wall, team, Rules.damageLook(health, wall)) : gateAlias(wall, team, gate);
      this.place(as("object", alias), left + x, low + y, shape, turn);
    }
  }

  // ---- Obstacles and the altar
  cross(member, object, place, wall) {
    const { player } = member, needed = AGILITY[wall ? "wall" : "rift"];
    if (level(player, "AGILITY") < needed) return message(player, `You need an Agility level of ${needed} to ${wall ? "climb over the wall" : "jump across the rift"}.`);
    if (member.moving > this.clock) return;
    const here = at(player), { plot, column, row } = this.plotOf(place), across = plot.turn % 2 === 0;
    // Across the line of the plot, to the first free tile on the other side.
    const middle = this.spot(column, row, 3, 3), sign = across ? here.x <= middle.x ? 1 : -1 : here.y <= middle.y ? 1 : -1;
    for (let step = 2; step <= 5; step++) {
      const to = across ? { x: here.x + sign * step, y: here.y, z: 0 } : { x: here.x, y: here.y + sign * step, z: 0 };
      if (this.area.getClip(tile(to)) !== 0) continue;
      member.moving = this.clock + 4;
      const { ForceMovement, ForceMovementTask, Location } = core(), direction = across ? sign > 0 ? 1 : 3 : sign > 0 ? 0 : 2;
      player.getMovementQueue().reset();
      api().getTaskManager().submit(new ForceMovementTask(player, 2, new ForceMovement(tile(here), new Location(to.x - here.x, to.y - here.y, 0), 0, 30 * step, direction, wall ? SHOW.climb : SHOW.jump)));
      return;
    }
    message(player, "You can't get across from here.");
  }
  pray(member) {
    const { player } = member;
    animate(player, SHOW.pray);
    Kit.setLevel(player, "PRAYER", Math.max(level(player, "PRAYER"), Kit.real(player, "PRAYER")));
    if (Summon.isSkill()) Kit.setLevel(player, "SUMMONING", Math.max(level(player, "SUMMONING"), Kit.real(player, "SUMMONING")));
    player.setRunEnergy(100);
    player.getPacketSender().sendRunEnergy?.();
    const { familiar } = member;
    if (familiar) familiar.npc.setHitpoints(familiar.row.hitpoints);
    message(player, "The altar restores your prayer and energy.");
  }

  // ---- Death
  drop(itemId, amount, location, owner) {
    const { ItemOnGroundManager, Item } = core();
    ItemOnGroundManager.registerLocation(owner, new Item(itemId, amount), location.clone(), this.area);
  }
  died(member, killer) {
    const { player } = member, slayer = killer && this.members.get(killer), cape = id(`cape-${TEAMS[member.team]}`), where = player.getLocation().clone();
    member.dying = false;
    member.score.deaths++;
    if (slayer && slayer.team !== member.team) {
      slayer.score.kills++;
      message(killer, `You have killed ${name(player)}, you now have ${slayer.score.kills} ${slayer.score.kills === 1 ? "kill" : "kills"}.`);
      message(player, `You have been killed by ${name(killer)}.`);
    }
    const lost = [player.getInventory(), player.getEquipment()].flatMap((container) => container.getItems()).filter((item) => item && item.getId() > 0 && item.getId() !== cape).map((item) => [item.getId(), item.getAmount()]);
    // Protect Item saves one of the thing that is worth the most.
    const saved = member.protects ? lost.reduce((best, row) => !best || (worth(row[0])?.[1] ?? 0) > (worth(best[0])?.[1] ?? 0) ? row : best, null) : null;
    if (saved) saved[1]--;
    for (const [itemId, amount] of lost) if (amount > 0) this.drop(itemId, amount, where, slayer ? killer : player);
    empty(player);
    if (saved) give(player, saved[0]);
    Familiars.dismiss(member);
    Kit.restore(player);
    player.moveTo(tile(this.shelter(member, where)));
    this.cape(member);
    member.work = null;
  }
  /** The nearest barrier of the team, else its base. */
  shelter(member, where) {
    const from = { x: where.getX(), y: where.getY() };
    let best = null;
    for (let column = 0; column < SIZE; column++) for (let row = 0; row < SIZE; row++) {
      const plot = this.plots[column][row], spot = this.spot(column, row, 3, 2);
      if (plot.wall && plot.team === member.team && (!best || distance(from, spot) < distance(from, best))) best = spot;
    }
    return best ?? this.entrance(member);
  }

  // ---- Leaving and the end
  leave(player, { stay = false, betray = true } = {}) {
    const member = this.members.get(player);
    if (!member) return;
    this.members.delete(player);
    this.home(member, stay);
    // Gone in the moments between the end and the way home, as by logging out: the points are theirs all the same.
    if (this.over) this.pay?.(member);
    if (betray && !this.over) {
      player.setAttribute("sc_betrayed", Date.now() + CLOCK.left * 600);
      // A team of which nobody is left can't win: the other one does, whatever the scores are.
      if ([0, 1].some((team) => ![...this.members.values()].some((one) => one.team === team))) this.end(1 - member.team);
    }
  }
  home(member, stay = false) {
    const { player } = member;
    places.delete(player);
    Familiars.dismiss(member);
    empty(player);
    Windows.hide(player);
    player.setAppearanceHidden(false);
    player.getMovementQueue().setBlockMovement(false);
    player.setAttribute("sc_inside", false);
    Kit.restore(player);
    player.getPacketSender().sendInterfaceRemoval();
    Kit.showAttack(player, false);
    player.getPacketSender().sendPlayerOption(ROB, "", false);
    player.getPacketSender().sendPlayerOption(GIVE, "", false);
    if (!stay) player.moveTo(tile(CAMP.arrive));
  }
  end(winner = Rules.winner(this.scores)) {
    if (this.over) return;
    this.over = true;
    const show = this.pay = onEnd(this, winner);
    const stayed = [...this.members.values()];
    for (const { player } of stayed) { player.getCombat().reset(); player.getMovementQueue().reset().setBlockMovement(true); }
    later(CLOCK.end, () => {
      for (const member of stayed) {
        if (!this.members.has(member.player)) continue;
        this.members.delete(member.player);
        this.home(member);
        show(member);
      }
      games.delete(this);
      later(3, () => { if (!this.area.isDestroyed()) this.area.destroy(); });
    });
  }
  /** How much clay is left, by class and where. */
  survey() {
    const left = new Map();
    for (const column of this.plots) for (const { type, kind, left: some } of column) if (some > 0) { const key = kind === 1 ? "fragments" : type; left.set(`${kind} ${key}`, (left.get(`${kind} ${key}`) ?? 0) + 1); }
    return [...left].sort();
  }
}

/** The place of "Take-from" in Castle Wars; the clans have the fifth. */
const ROB = 7;
/** The place that "Give-to" had in the original. */
const GIVE = 4;
/** Nothing of the island leaves it, and nobody brought anything of their own. */
function empty(player) {
  for (const container of [player.getInventory(), player.getEquipment()]) { container.resetItems().refreshItems(); }
  Kit.refreshWorn(player);
}
/** The class of the best tool someone can use, worn or carried, or 0. */
function bestTool(player, { tool, skill }) {
  const hand = Kit.worn(player, "WEAPON_SLOT")?.getId();
  return [5, 4, 3, 2, 1].find((kind) => level(player, skill) >= levelFor(kind) && (hand === id(`${tool}-${kind}`) || count(player, `${tool}-${kind}`))) ?? 0;
}

module.exports = { Game, games, memberOf, worth, empty, bestTool, message, ROB, TABLES, GIVE, listen: (work) => { onEnd = work; } };
