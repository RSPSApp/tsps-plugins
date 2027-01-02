"use strict";

// Joining, leaving and paying out, with a server and players that only keep what the games read back.

const test = require("node:test");
const assert = require("node:assert/strict");
const Game = require("../src/Game.js");

/** Anything that is asked of it, it takes. */
const any = () => new Proxy(function () {}, { get: (_t, key) => key === Symbol.toPrimitive ? () => 0 : key === "then" ? undefined : any(), apply: () => any(), construct: () => any() });
/** What is given is used; the rest is taken and forgotten. */
const loose = (given) => new Proxy(given, { get: (own, key) => key in own ? own[key] : any() });

const numbers = new Map();
const idOf = (name, kind) => numbers.get(`${kind} ${name}`) ?? numbers.set(`${kind} ${name}`, 60000 + numbers.size).get(`${kind} ${name}`);
const tasks = [];
class Item {
  constructor(itemId, amount) { Object.assign(this, { itemId, amount, meta: {} }); }
  getId() { return this.itemId; }
  getAmount() { return this.amount; }
  getMetaValue(key) { return this.meta[key]; }
  setMetaValue(key, value) { this.meta[key] = value; }
}
const core = loose({
  Item, Task: class { stop() {} }, Location: class { constructor(x, y, z) { Object.assign(this, { x, y, z }); } },
  Equipment: { HEAD_SLOT: 0, BODY_SLOT: 4, LEG_SLOT: 7, WEAPON_SLOT: 3 },
});
const api = loose({ core, getTaskManager: () => ({ submit: (task) => tasks.push(task) }) });
Game.start(api, { idOf }, "gop-fog-sc-minigames");

function container(size) {
  const items = Array.from({ length: size }, () => null);
  const filled = () => items.filter((item) => item && item.itemId > 0);
  return loose({
    getItems: () => items,
    getFreeSlots: () => size - filled().length,
    getAmount: (itemId) => filled().filter((item) => item.itemId === itemId).reduce((sum, item) => sum + item.amount, 0),
    setItem: (slot, item) => { items[slot] = item.itemId > 0 ? item : null; },
    add(item) { const held = filled().find((one) => one.itemId === item.itemId); if (held) held.amount += item.amount; else items[items.indexOf(null)] = item; },
    forceAdd(_player, item) { this.add(item); },
    getAddableAmount: (item) => size > filled().length || filled().some((one) => one.itemId === item.itemId) ? item.amount : 0,
  });
}
function player(at = [0, 0]) {
  let place = at;
  const pack = container(28), equipment = container(14), attributes = new Map();
  return loose({
    pack, equipment, attributes,
    getInventory: () => pack, getEquipment: () => equipment,
    getLocation: () => ({ getX: () => place[0], getY: () => place[1], getZ: () => 0 }),
    moveTo: ({ x, y }) => { place = [x, y]; }, walkTo: (x, y) => { place = [x, y]; },
    where: () => place,
    getAttribute: (key) => attributes.get(key), setAttribute: (key, value) => attributes.set(key, value),
    isPlayer: () => true, isPlayerBot: () => false,
  });
}

test("leaving the guild while the team still waits leaves the team, at no cost", () => {
  const Project = require("../src/gop/Project.js"), { GUILD } = require("../src/gop/Data.js");
  const inside = [(GUILD.x >> 6) * 64 + 20, (GUILD.y >> 6) * 64 + 20];
  const goes = player(inside);
  assert.ok(Project.join(goes, "yellow"));
  const game = Project.memberOf(goes).game;
  goes.walkTo(3222, 3218);
  game.tick();
  assert.equal(Project.memberOf(goes), null);
  assert.equal(goes.attributes.size, 0, "no wait before the next game");
});

test("the Great Orb Project's portal doesn't fetch back who has left the guild", () => {
  const Project = require("../src/gop/Project.js"), { GUILD } = require("../src/gop/Data.js");
  const inside = [(GUILD.x >> 6) * 64 + 20, (GUILD.y >> 6) * 64 + 20];
  const stays = player(inside), goes = player(inside), other = player(inside);
  assert.ok(Project.join(stays, "yellow") && Project.join(goes, "green") && Project.join(other, "green"));
  const game = Project.memberOf(stays).game, travelled = [];
  Object.assign(game, { altar: 0, place: { temple: { contains: () => false } }, travel: (member) => travelled.push(member.player) });
  goes.walkTo(3222, 3218);
  game.closePortal();
  assert.deepEqual(new Set(travelled), new Set([stays, other]));
  assert.equal(Project.memberOf(goes), null);
  assert.deepEqual(goes.where(), [3222, 3218]);
  assert.ok(goes.equipment.getItems().every((item) => !item), "the team hat and wand stay with the project");
});

test("Stealing Creation pays who logs out before being taken home, and only once", () => {
  const Island = require("../src/sc/Island.js"), paid = [];
  Island.listen(() => (member) => paid.push(member.player));
  const first = player(), second = player(), game = Object.create(Island.Game.prototype);
  Object.assign(game, { over: false, members: new Map(), scores: [], home() {}, area: any() });
  for (const [team, one] of [first, second].entries()) game.members.set(one, { player: one, team });
  tasks.length = 0;
  game.end(0);
  game.leave(first);
  assert.deepEqual(paid, [first]);
  for (const task of tasks.splice(0, 1)) task.execute();
  assert.deepEqual(paid, [first, second]);
});

test("Fist of Guthix asks room for the supplies and for the stone", () => {
  const { join } = require("../src/fog/Lobby.js");
  const full = player();
  for (let slot = 0; slot < 20; slot++) full.pack.setItem(slot, new Item(995, 1));
  Object.assign(core, { CacheDefinitions: { getItem: () => null } });
  assert.match(join(full), /You need 9 free inventory spaces/);
});

test("the battle robes keep runes that came from a rune pouch, and use a charge only when they do", () => {
  const Rewards = require("../src/fog/Rewards.js"), handlers = new Map();
  api.onCustomEvent = (name, work) => handlers.set(name, work);
  const server = loose({ core, onCustomEvent: api.onCustomEvent, getTaskManager: api.getTaskManager, emitCustomEvent: (_name, event) => { event.services = any(); } });
  Game.start(server, { idOf }, "gop-fog-sc-minigames");
  Rewards.start();
  const caster = player(), robes = ["hood", "top", "bottom"].map((part) => new Item(idOf(`gop-fog-sc-minigames:fog-battle-${part}-100`, "item"), 1));
  [0, 4, 7].forEach((slot, index) => caster.equipment.setItem(slot, robes[index]));
  const roll = Math.random;
  Math.random = () => 0;
  try {
    const cast = (free) => {
      for (let slot = 0; slot < 28; slot++) caster.pack.setItem(slot, new Item(slot < 28 - free ? 995 : -1, 1));
      handlers.get("magic:spell-cost")({ player: caster, items: [new Item(560, 2)] });
      handlers.get("magic:rune-saving")({ player: caster, offensive: true, saved: false });
      assert.equal(caster.pack.getAmount(560), 0, "nothing is given before the runes are taken");
      handlers.get("magic:cast-committed")({ player: caster });
      return caster.pack.getAmount(560);
    };
    assert.equal(cast(0), 0);
    assert.equal(robes[0].meta.fog_used, undefined);
    assert.equal(cast(1), 2);
    assert.equal(Object.values(robes[0].meta)[0], 1);
    // In a match the cast was paid with the game's catalytic runes: no real rune comes of it.
    require("../src/fog/Match.js").fighters.set(caster, { match: {} });
    const catalytic = idOf("gop-fog-sc-minigames:fog-catalytic-rune", "item");
    assert.equal(cast(2), 0);
    assert.equal(caster.pack.getAmount(catalytic), 2);
  } finally { Math.random = roll; }
});
