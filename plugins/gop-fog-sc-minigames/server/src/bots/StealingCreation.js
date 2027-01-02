"use strict";

// Stealing Creation: takes the best clay near by, works it at a kiln and brings it to its team's base; some of a team arm themselves and fight.

const { CAMP, PENS, PEOPLE, levelFor, GATHER } = require("../sc/Data.js");
const Rules = require("../sc/Rules.js");
const Windows = require("../sc/Windows.js");
const { id } = require("../sc/Game.js");
const { apart, nearest, inBox, hash, me, wait, until, pack, room, worn, locs, shows, walk, mill, tap, use, click, answer, pageOf, again } = require("./Play.js");

/** Of so many bots one fights. */
const FIGHTERS = 4;
const LOAD = 18, CHUNK = 8;
const TOOLS = Object.values(GATHER).map(({ tool }) => tool), TOOL = /^(Pickaxe|Hatchet|Harpoon|Butterfly[ -]net) \(class (\d)\)$/;
const CLAY = /^Sacred clay \(class (\d)\)$/, SOURCE = /^(Rock|Tree|Pool|Swarm|Fragments) \(class (\d)\)$/;
const SKILL_OF = { Rock: GATHER.rocks, Tree: GATHER.trees, Pool: GATHER.pools, Swarm: GATHER.swarms };
/** What a fighter makes of its first load and wears (the weapon first), and what a gatherer makes, in turn. */
const KITS = { melee: ["scimitar", "platebody", "platelegs", "helm"], ranged: ["bow", "arrows", "body", "chaps", "coif"] };
const ARMS = { melee: /^Scimitar/, ranged: /^Bow/ };
const GEAR = /^(Scimitar|Helm|Platebody|Platelegs|Bow|Arrows|Leather body|Chaps|Coif) \(class (\d)\)$/;
/** The level that a thing asks for, and how much more a source of the clay that it likes is worth to a bot. */
const ASKS = { Scimitar: "ATTACK", Helm: "DEFENCE", Platebody: "DEFENCE", Platelegs: "DEFENCE" }, LIKING = 1.8;
const WARES = ["food", "barrier", "scimitar", "platebody", "platelegs", "helm"];
const TEAMS = ["blue", "red"];

const inGame = (ctx) => worn(ctx, /^Cape$/) !== null && !inBox(me(ctx), CAMP);
const chunk = ({ x, y }) => `${x >> 3}_${y >> 3}`;
const level = ({ sdk }, skill) => sdk.client.read.getSkill(skill === "RUNECRAFTING" ? "Runecraft" : skill)?.level ?? 1;
const clays = (ctx) => pack(ctx, CLAY).map((item) => Number(CLAY.exec(item.name)[1]));
const atHome = (ctx) => chunk(me(ctx)) === chunk(ctx.state.home);

/** The class of its best tool of a kind, 0 for none. */
const toolOf = (ctx, tool) => Math.max(0, ...[...pack(ctx, TOOL), worn(ctx, TOOL)].map((item) => TOOL.exec(item?.name ?? "")).filter((found) => found && found[1].toLowerCase().replace(" ", "-") === tool).map((found) => Number(found[2])));
/** It makes a set of tools of each class in turn: every class of clay comes out fast with tools of the class below it. Up to what its levels allow. */
function climb(ctx) {
  const now = Math.min(...TOOLS.map((tool) => toolOf(ctx, tool))), able = Math.min(...Object.values(GATHER).map(({ skill }) => Math.floor(level(ctx, skill) / 20) + 1), 5);
  return now < able ? now + 1 : 0;
}
/** The place that gives most for the time it takes, the walk there and its tools counted; each bot has preferences of its own, so that a team spreads. */
function source(ctx, amount, wanted) {
  const here = me(ctx), { shunned, number } = ctx.state, choices = [];
  for (const loc of locs(ctx, SOURCE, "Collect")) {
    const [, name, digit] = SOURCE.exec(loc.name), kind = Number(digit), from = SKILL_OF[name], own = level(ctx, from?.skill ?? "HUNTER");
    if (own < levelFor(kind) || shunned.has(`${loc.x}_${loc.y}`)) continue;
    const delay = Rules.gatherDelay(kind, own, from ? toolOf(ctx, from.tool) : 0);
    choices.push({ loc, kind, delay, worth: kind * amount / (delay * amount + apart(loc, here) / 2 + 10) * (1 + hash(`${number}_${loc.x}_${loc.y}`) % 150 / 100) * (name === ctx.params.likes ? LIKING : 1) });
  }
  const right = choices.filter(({ kind }) => kind === wanted);
  return (right.length ? right : choices).sort((a, b) => b.worth - a.worth)[0] ?? null;
}
/** Through the force field of its base, in or out. */
async function door(ctx) {
  const { home } = ctx.state, inside = atHome(ctx), doors = locs(ctx, /^Force field$/, "Pass-through").filter((loc) => apart(loc, home) <= CHUNK);
  return click(ctx, nearest(me(ctx), doors), "Pass-through", () => atHome(ctx) !== inside, 60);
}
/** A kiln, the class of clay and the thing, as its buttons say. */
async function make(ctx, names, button) {
  const { sdk } = ctx, kiln = nearest(me(ctx), locs(ctx, /^Creation kiln$/, "Process"));
  if (!shows(ctx, Windows.kiln.group) && !await click(ctx, kiln, "Process", () => shows(ctx, Windows.kiln.group), 60)) return false;
  for (const name of names) {
    const kind = Math.max(...clays(ctx));
    if (!(kind > 0)) break;
    if (!tap(ctx, (write) => write.clickComponent(Windows.kiln.kind(kind), 1))) return false;
    await wait(ctx);
    const before = pack(ctx, CLAY).length;
    if (!tap(ctx, (write) => write.clickComponent(Windows.kiln.make(kind, name), button))) return false;
    await until(ctx, () => pack(ctx, CLAY).length < before, 4);
  }
  await sdk.client.actions.closeInterface();
  return true;
}
const CAPE = 1;
/** Who wears the cape of the other team. */
function rivals({ sdk }) {
  const { read } = sdk.client, own = read.getEquipmentItem(CAPE)?.id, capes = TEAMS.map((team) => id(`cape-${team}`));
  return read.getNearbyPlayers({ radius: 15 }).filter(({ equipment }) => capes.includes(equipment?.[CAPE]) && equipment[CAPE] !== own);
}

async function playOn(ctx) {
  const { sdk, state } = ctx, { read } = sdk.client, here = me(ctx);
  if (state.game === undefined) {
    Object.assign(state, { game: read.tick(), home: { x: here.x, y: here.y }, shunned: new Set(), made: 0 });
    return wait(ctx, 1 + state.number % 9);
  }
  if (here.hitpoints < here.maxHitpoints * 0.5 && use(ctx, /^Food \(class \d\)$/, "Eat")) return wait(ctx, 2);
  const { role, kit } = ctx.params, fighter = role === "any" ? state.number % FIGHTERS === FIGHTERS - 1 : role === "fighter", armed = Boolean(worn(ctx, ARMS[kit]));
  // A fighter dresses before it looks for a fight.
  const gear = fighter ? pack(ctx, GEAR).find((item) => {
    const [, name, kind] = GEAR.exec(item.name);
    return !worn(ctx, new RegExp(`^${name}\\b`)) && level(ctx, ASKS[name] ?? "RANGED") >= levelFor(Number(kind));
  }) : null;
  if (gear) return sdk.client.actions.equipItem(gear.name);
  if (fighter && armed) {
    const foe = nearest(here, rivals(ctx));
    if (foe) { if (here.targetIndex !== foe.index) tap(ctx, (write) => write.interactPlayer(foe.index, "Attack")); return wait(ctx, 3); }
  }
  // Enough made, or tools that better ones replaced: to the base with it. The best tool of each kind stays in the pack there.
  const next = climb(ctx), mine = clays(ctx), best = Math.max(0, ...mine), made = pack(ctx, /\(class \d\)$/).filter((item) => !CLAY.test(item.name)).length - TOOLS.filter((tool) => toolOf(ctx, tool)).length;
  if (made >= 8 && best === 0) {
    if (!atHome(ctx)) return door(ctx);
    await click(ctx, nearest(here, locs(ctx, /^Deposit table$/, "Deposit-all")), "Deposit-all", () => pack(ctx, /\(class \d\)$/).length <= TOOLS.length, 15);
    return wait(ctx);
  }
  if (atHome(ctx)) return door(ctx);
  const unarmed = fighter && !armed && next !== 1, climbing = !unarmed && next > 0 && mine.filter((kind) => kind >= next).length >= TOOLS.length;
  // A fighter goes for its arms as soon as it has the clay for them.
  const load = unarmed ? KITS[kit].length : LOAD;
  if (climbing || mine.length >= load || room(ctx) === 0 && best) {
    const wares = climbing ? TOOLS : unarmed ? KITS[kit] : WARES.map((_ware, turn) => WARES[(state.made + state.number + turn) % WARES.length]);
    if (await make(ctx, wares, climbing || unarmed ? 1 : 2)) state.made++;
    return wait(ctx);
  }
  const amount = next > 0 && !unarmed ? TOOLS.length : load, from = source(ctx, amount, next);
  if (!from) return wait(ctx, 2);
  const { loc, delay } = from, before = mine.length, place = `${loc.x}_${loc.y}`;
  if (!tap(ctx, (write) => write.interactLoc(loc.x, loc.y, loc.id, "Collect"))) return wait(ctx);
  if (!await until(ctx, () => clays(ctx).length > before, delay + apart(loc, here) + 15)) { state.shunned.add(place); return undefined; }
  // It goes on by itself until the place changes, the pack is full or somebody comes.
  for (let last = clays(ctx).length, since = read.tick(); read.tick() - since < delay + 4 && clays(ctx).length < amount;) {
    await wait(ctx);
    if (me(ctx).inCombat) break;
    if (clays(ctx).length !== last) [last, since] = [clays(ctx).length, read.tick()];
  }
  return undefined;
}

const tasks = [
  pageOf(Windows.RESULT),
  { name: "talk", when: (ctx) => ctx.sdk.client.read.getDialog(), run: (ctx) => answer(ctx, [/nothing|no\b/i]) },
  { name: "play", when: inGame, run: playOn },
  {
    name: "wait in the pen", when: (ctx) => PENS.some((pen) => inBox(me(ctx), pen)),
    run: (ctx) => { delete ctx.state.game; return mill(ctx, PENS.find((pen) => inBox(me(ctx), pen)), 3); },
  },
  {
    name: "join a team", when: (ctx) => inBox(me(ctx), CAMP),
    async run(ctx) {
      const { params, state } = ctx, team = params.team === "any" ? (state.number + (state.tries ?? 0)) % 2 : TEAMS.indexOf(params.team), pen = PENS[team], here = me(ctx);
      const stile = nearest(here, locs(ctx, /^Stile$/, "Climb-over").filter((loc) => loc.x >= pen.minX - 1 && loc.x <= pen.maxX + 1));
      if (await click(ctx, stile, "Climb-over", () => inBox(me(ctx), pen) || ctx.sdk.client.read.getDialog(), 25) && inBox(me(ctx), pen)) { state.tries = 0; return; }
      // The team is too strong for now, or it may not play yet: the mystic says which.
      const said = ctx.sdk.client.read.getDialog()?.text ?? "";
      state.tries = (state.tries ?? 0) + 1;
      if (/items or followers/i.test(said)) throw new Error("Stealing Creation takes nobody with items or a follower: an empty pack and nothing worn");
      await answer(ctx);
      await wait(ctx, 5);
    },
  },
  {
    name: "go to the camp",
    async run(ctx) {
      const walked = await walk(ctx, CAMP.arrive, { ticks: 3000 });
      if (!walked.success) throw new Error(`Could not reach the camp under Ferox Enclave: ${walked.message}`);
    },
  },
];

module.exports = {
  id: "stealing_creation",
  name: "Stealing Creation",
  description: "Plays Stealing Creation: joins a team, gathers the best clay near by, works it at a kiln and brings it to the base; some arm themselves with sword or bow and fight. It needs an empty pack and nothing worn.",
  activity: "stealing-creation",
  params: {
    team: { type: "choice", label: "Team", choices: ["any", ...TEAMS], default: "any" },
    role: { type: "choice", label: "Role", choices: ["any", "gatherer", "fighter"], default: "any" },
    likes: { type: "choice", label: "Goes first for", choices: ["any", ...Object.keys(SKILL_OF)], default: "any" },
    kit: { type: "choice", label: "Arms itself with", choices: Object.keys(KITS), default: "melee" }, again },
  onStart({ sdk, state }) { state.number = hash(sdk.client.read.getPlayer().name); },
  tasks,
};
