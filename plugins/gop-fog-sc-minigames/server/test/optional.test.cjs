"use strict";

// The plugin needs neither Summoning nor bots: without them nobody answers its events.

const test = require("node:test");
const assert = require("node:assert/strict");
const Game = require("../src/Game.js");
const Bots = require("../src/bots/Bots.js");
const Plans = require("../src/bots/Plans.js");

/** A server that only passes events on. */
function server(config = {}) {
  const handlers = new Map(), started = [], skills = {};
  const api = {
    core: { Skill: skills, ItemDefinition: { definitions: new Map(), forId: () => ({ getEquipmentType: () => ({}) }) }, WeaponInterfaces: {} },
    onCustomEvent: (name, work) => handlers.set(name, [...handlers.get(name) ?? [], work]),
    emitCustomEvent: (name, event) => (handlers.get(name) ?? []).forEach((work) => work(event)),
    onServerStartup: (work) => started.push(work),
    getPluginConfig: (key, otherwise) => key in config ? config[key] : otherwise,
  };
  Game.start(api, { idOf: () => 1 }, "gop-fog-sc-minigames");
  return { api, skills, start: () => started.forEach((work) => work()) };
}

test("without Summoning there is no skill and no familiar", () => {
  const Summon = require("../src/Summon.js");
  server();
  assert.equal(Summon.services(), null);
  assert.equal(Summon.isSkill(), false);
  assert.equal(Summon.familiarOf({}), null);
});

test("with Summoning its skill, its familiars and its orb are used", () => {
  const Summon = require("../src/Summon.js"), { api, skills } = server(), owner = {}, stranger = {}, calls = [];
  skills.SUMMONING = {};
  api.onCustomEvent("summoning:services", (request) => { request.services = { Familiars: { of: (player) => player === owner ? "wolf" : undefined } }; });
  assert.equal(Summon.isSkill(), true);
  assert.equal(Summon.familiarOf(owner), "wolf");
  assert.equal(Summon.familiarOf(stranger), null);
  Summon.onOrb((player) => player === owner, { call: () => calls.push("call"), cast: () => calls.push("cast") });
  const click = (player, action) => { const event = { player, action, handled: false }; api.emitCustomEvent("summoning:orb", event); return event.handled; };
  assert.equal(click(owner), true);
  assert.equal(click(owner, "cast"), true);
  assert.equal(click(stranger), false);
  assert.deepEqual(calls, ["call", "cast"]);
});

/** Starts a server with bots that knows some plans; what is saved and what waits for a player. */
function withBots(config, known = []) {
  const { api, start } = server(config), saved = [], runs = [];
  Bots.register(api);
  api.onCustomEvent("bots:control", (event) => {
    if (event.action === "plans") event.result = known.map((id) => ({ id }));
    if (event.action === "plan-save") { saved.push(event.plan.id); event.result = event.plan; }
    if (event.action === "plan-deploy") runs.push(event.id);
  });
  start();
  return { saved, runs };
}
const GAMES = ["great-orb-project", "fist-of-guthix", "stealing-creation"];

test("without the Bots plugin nothing happens", () => {
  const { api, start } = server();
  Bots.register(api);
  assert.doesNotThrow(start);
});

test("bots are offered for each game that the world allows, and plans that are there stay", () => {
  delete process.env.BOT_PLANS_RUN;
  delete process.env.DISABLE_PLAYER_BOTS;
  assert.deepEqual(withBots({}).runs, GAMES);
  assert.deepEqual(withBots({ "Bots:allowedActivities": ["castle-wars"] }).runs, []);
  assert.deepEqual(withBots({ "Bots:allowedActivities": ["castle-wars", "fist-of-guthix"] }).runs, ["fist-of-guthix"]);
  assert.deepEqual(withBots({ "GopFogScMinigames:bots": false }).runs, []);
  assert.ok(!withBots({}, ["fist-of-guthix"]).saved.includes("fist-of-guthix"));
});

test("every plan runs a script of this plugin, with parameters that it has, under the game's own activity", () => {
  server();
  const scripts = new Map(["OrbProject", "FistOfGuthix", "StealingCreation"].map((file) => require(`../src/bots/${file}.js`)).map((script) => [script.id, script]));
  assert.deepEqual([...scripts.values()].map(({ activity }) => activity), GAMES);
  for (const plan of Plans.ALL) for (const { script, params } of plan.rows) {
    assert.ok(scripts.has(script), `${plan.id}: ${script}`);
    for (const [name, value] of Object.entries(params)) {
      const { choices, type } = scripts.get(script).params[name];
      assert.ok(choices ? choices.includes(value) : typeof value === type, `${plan.id}: ${name} ${value}`);
    }
  }
});

test("what a bot starts with is all in its plan, by names that a server knows without this plugin", () => {
  server();
  for (const plan of Plans.ALL) for (const { setup } of plan.rows) {
    assert.ok(!Array.isArray(setup) && !setup.attributes?.["gop-fog-sc-minigames:wears"], plan.id);
    for (const item of setup.equipment ?? []) assert.ok(!String([].concat(item)[0]).includes(":"), `${plan.id}: ${item}`);
  }
});

test("a wizard stands with the altar between itself and the orb, and goes aside when that doesn't help", () => {
  server();
  const { stand } = require("../src/bots/OrbProject.js"), altar = { x: 50, y: 50 }, orb = { x: 54, y: 50 };
  assert.deepEqual(stand(orb, altar, true), { x: 48, y: 50 });
  assert.deepEqual([1, 2].map((turn) => stand(orb, altar, true, turn)), [{ x: 50, y: 48 }, { x: 50, y: 52 }]);
  assert.deepEqual(stand(orb, altar, false), { x: 52, y: 50 });
});
