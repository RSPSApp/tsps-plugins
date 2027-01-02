"use strict";

// The Great Orb Project: joins a team in the Runecrafters' Guild, goes through each portal, and pulls the orbs of its team into the altar.

const { ALTARS, TOWER, TILES, GUILD, WAND } = require("../gop/Data.js");
const Windows = require("../gop/Windows.js");
const { apart, nearest, hash, me, wait, until, pack, worn, locs, npcs, walk, tap, use, talk, answer, pageOf, again } = require("./Play.js");

/** One in so many turns (`guards`) a bot keeps the other team's orbs away, and the ticks of a turn. By turns, as a small team could be all guards. */
const GUARDS = 5, TURN = 25;
/** Ticks that one click on an orb is given before the next. */
const PULL = 6;
/** Ticks without progress after which it tries something else, and the activity below which it makes a barrier. */
const PATIENCE = 14, LOW = 55;
const PEOPLE = { yellow: /^Wizard Vief$/, green: /^Wizard Acantha$/ };

const teamOf = (ctx) => (worn(ctx, /^(Yellow|Green) (attractor|repeller)$/) ?? pack(ctx, /^(Yellow|Green) (attractor|repeller)$/)[0])?.name.split(" ")[0].toLowerCase() ?? null;
const inGuild = (ctx) => { const { x, y, z } = me(ctx); return z === GUILD.plane && x >> 6 === GUILD.x >> 6 && y >> 6 === GUILD.y >> 6; };
/** The portal of its own game, which has the hint arrow: in the guild that of a game before it can still be open. */
const portal = (ctx) => {
  const hint = ctx.sdk.client.read.getHintArrow();
  return hint?.kind === "npc" && npcs(ctx, /^Portal$/).find(({ index }) => index === hint.index) || null;
};
const orbs = (ctx, team) => npcs(ctx, new RegExp(`^${team} orb$`, "i"));

/** The middle of the altar here: each copy of a temple lies as its original does. */
function middle(ctx) {
  const here = me(ctx), from = ctx.sdk.client.read.getTemplateTile();
  const row = from && ALTARS.find(({ altar }) => altar[0] >> 6 === from.x >> 6 && altar[1] >> 6 === from.y >> 6);
  return row ? { x: row.altar[0] + here.x - from.x + 1, y: row.altar[1] + here.y - from.y + 1 } : null;
}
/** Where to stand: an orb comes towards who attracts it, so its altar has to lie between them, and a repelled one goes the other way. `turn` stands a quarter aside, for an orb that is held up by a pillar. */
function stand(orb, altar, far, turn = 0) {
  const x = Math.sign(orb.x - altar.x), y = Math.sign(orb.y - altar.y), side = far ? -2 : 2;
  const [dx, dy] = turn === 1 ? [-y, x] : turn === 2 ? [y, -x] : [x, y];
  const place = { x: altar.x + side * dx, y: altar.y + side * dy };
  if (!far || apart(place, orb) <= WAND.range) return place;
  // Too far off for the wand: first it is led closer, from a place between the two.
  const step = WAND.range - 1, gone = Math.max(Math.abs(orb.x - altar.x), Math.abs(orb.y - altar.y));
  return { x: Math.round(orb.x - (orb.x - altar.x) * step / gone) + (turn ? dx : 0), y: Math.round(orb.y - (orb.y - altar.y) * step / gone) + (turn ? dy : 0) };
}
/** Whether it is this bot's turn to keep the other team's orbs away. */
const guarding = ({ sdk, state, params }) => hash(`${Math.floor(sdk.client.read.tick() / TURN)} ${state.number}`) % params.guards === 0;
/** Keeps whether an orb gets anywhere: after a while in which it came no nearer to the altar, it is pulled from another side, and other orbs go first. */
function follow({ sdk, state }, orb, altar) {
  const now = sdk.client.read.tick(), orbs = state.orbs ??= new Map(), gone = apart(orb, altar);
  const seen = orbs.get(orb.index) ?? orbs.set(orb.index, { nearest: gone, since: now, turn: 0 }).get(orb.index);
  if (gone < seen.nearest) Object.assign(seen, { nearest: gone, since: now });
  else if (now - seen.since > PATIENCE) Object.assign(seen, { nearest: gone, since: now, turn: seen.turn + 1 });
  return seen.turn;
}
/** How busy the game says it is, in percent. */
const activity = ({ sdk }) => Number(/(\d+)%/.exec(sdk.client.read.getWidgetText(Windows.BUSY) ?? "")?.[1] ?? 100);

const tasks = [
  pageOf(Windows.RESULT),
  {
    name: "talk", when: (ctx) => ctx.sdk.client.read.getDialog(), run: (ctx) => answer(ctx, [/^yes/i, /stay/i]),
  },
  {
    name: "go through the portal", when: (ctx) => teamOf(ctx) && portal(ctx),
    async run(ctx) {
      // Two ticks at the most, so that a team doesn't go through as one.
      await wait(ctx, 1 + ctx.state.number % 2);
      const gate = portal(ctx), from = me(ctx);
      if (!gate) return;
      ctx.state.orbs = null;
      if (!tap(ctx, (write) => write.interactNpc(gate.index, "Enter"))) return wait(ctx);
      await until(ctx, () => apart(me(ctx), from) > 20 && !portal(ctx), 15);
    },
  },
  {
    name: "wait for the game", when: (ctx) => teamOf(ctx) && inGuild(ctx),
    run: (ctx) => apart(me(ctx), TILES.portal) > 3 ? walk(ctx, TILES.portal, { near: 2, ticks: 30, until: () => portal(ctx) !== null }) : wait(ctx),
  },
  {
    name: "move an orb", when: (ctx) => teamOf(ctx) && middle(ctx) && orbs(ctx, teamOf(ctx)).length,
    async run(ctx) {
      const { state } = ctx, team = teamOf(ctx), rival = team === "yellow" ? "green" : "yellow", altar = middle(ctx);
      const guards = guarding(ctx) && orbs(ctx, rival).length > 0, all = orbs(ctx, guards ? rival : team).sort((a, b) => apart(a, altar) - apart(b, altar));
      const turns = (one) => state.orbs?.get(one.index)?.turn ?? 0, least = Math.min(...all.map(turns)), fresh = all.filter((one) => turns(one) === least);
      const orb = fresh.find(({ index }) => index === state.orb) ?? fresh[state.number % fresh.length];
      state.orb = orb.index;
      const place = stand(orb, altar, !guards, guards ? 0 : follow(ctx, orb, altar) % 3);
      if (apart(me(ctx), place) > 1) await walk(ctx, place, { ticks: 8, until: () => !npcs(ctx, / orb$/).some(({ index }) => index === orb.index) });
      if ((activity(ctx) < LOW || guards && Math.random() < 0.15) && use(ctx, / barrier generator$/, "Make-barrier")) await wait(ctx, 3);
      if (!tap(ctx, (write) => write.interactNpc(orb.index, guards ? "Repel" : "Attract"))) return wait(ctx);
      await until(ctx, () => !npcs(ctx, / orb$/).some(({ index }) => index === orb.index), PULL);
    },
  },
  {
    name: "wait at the altar", when: (ctx) => teamOf(ctx),
    async run(ctx) {
      const altar = middle(ctx);
      if (altar && apart(me(ctx), altar) > 4) return walk(ctx, { x: altar.x - 2 + ctx.state.number % 5, y: altar.y - 3 }, { near: 2, ticks: 20 });
      await wait(ctx);
    },
  },
  {
    name: "join a team", when: inGuild,
    async run(ctx) {
      const { params, state } = ctx, team = params.team === "any" ? ["yellow", "green"][(state.number + (state.tries ?? 0)) % 2] : params.team;
      state.tries = (state.tries ?? 0) + 1;
      const wizard = npcs(ctx, PEOPLE[team])[0];
      if (!wizard) return walk(ctx, TILES.back, { ticks: 30 });
      await talk(ctx, wizard, "Join", [/^yes/i, /join/i]);
      if (!teamOf(ctx)) await wait(ctx, 10);
    },
  },
  {
    name: "go to the guild",
    async run(ctx) {
      const walked = await walk(ctx, TOWER, { near: 3, ticks: 3000 });
      if (!walked.success) throw new Error(`Could not reach the portal in the Wizards' Tower: ${walked.message}`);
      const gate = nearest(TOWER, locs(ctx, /^Portal$/, "Enter", 10));
      if (gate) tap(ctx, (write) => write.interactLoc(gate.x, gate.y, gate.id, "Enter"));
      await until(ctx, () => inGuild(ctx), 15);
    },
  },
];

module.exports = {
  id: "great_orb_project",
  name: "Great Orb Project",
  description: "Plays The Great Orb Project: joins a team in the Runecrafters' Guild, follows the portals from altar to altar and pulls its team's orbs in; now and then it repels the other team's. Needs 50 Runecraft and Rune Mysteries.",
  activity: "great-orb-project",
  params: { team: { type: "choice", label: "Team", choices: ["any", "yellow", "green"], default: "any" }, guards: { type: "number", label: "Keeps the others' orbs away one turn in", default: GUARDS, min: 1, max: 20 }, again },
  onStart({ sdk, state }) { state.number = hash(sdk.client.read.getPlayer().name); },
  tasks,
  stand,
};
