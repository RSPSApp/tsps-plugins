"use strict";

// Fist of Guthix: waits to be paired, gathers charge near the middle while it is hunted, and hunts while it isn't.

const { ARENA, WAITING, LOBBY, CHARGE } = require("../fog/Data.js");
const Windows = require("../fog/Windows.js");
const { apart, nearest, inBox, hash, me, wait, until, pack, worn, locs, npcs, walk, mill, tap, use, click, answer, talk, pageOf, again } = require("./Play.js");

const ARENA_BOX = { minX: ARENA.x, minY: ARENA.y, maxX: ARENA.x + ARENA.width, maxY: ARENA.y + ARENA.height, plane: 0 };
const MIDDLE = { x: ARENA.x + ARENA.centre, y: ARENA.y + ARENA.centre, z: 0 };
/** It heals below this part of its hitpoints, leaves by tele-orb below the second, moves when a hunter is nearer than `near`, and minds charge that it misses by `greed`. */
const TEMPERS = { bold: { heal: 0.45, flee: 0.15, near: 3, greed: 0.9 }, steady: { heal: 0.6, flee: 0.25, near: 5, greed: 0.6 }, careful: { heal: 0.7, flee: 0.35, near: 8, greed: 0.3 } };
/** How far from the middle it runs. */
const RING = [3, 7, 12, 17];
/** From how near a special attack is worth its energy. */
const SPECIAL = { melee: 2, ranged: 7, magic: 7 };
/** The prayer that helps a weapon, and the one that helps against it. */
const PRAYERS = { melee: ["Ultimate Strength", "Protect from Melee"], ranged: ["Eagle Eye", "Protect from Missiles"], magic: ["Mystic Might", "Protect from Magic"] };
const FIGHT = 31, PROTECT = 43, HELPS = 45;
const LINES = { start: ["gl", "Good luck!", "May Guthix watch over us.", "Here we go"], end: ["gg", "Good fight!", "Well played", "Again?"] };
/** What the stone takes the place of. */
const HANDS = [3, 5];
const STONE = /^Stone of power$/;

const text = ({ sdk }, widget) => sdk.client.read.getWidgetText(widget) ?? "";
const inArena = (ctx) => inBox(me(ctx), ARENA_BOX);
const isHunted = (ctx) => /Hunted by/.test(text(ctx, Windows.ROLE));
const handsOf = ({ sdk }) => HANDS.map((slot) => sdk.client.read.getEquipmentItem(slot)).filter((item) => item && !STONE.test(item.name)).map((item) => item.name);
const running = (ctx) => !/Get ready/.test(text(ctx, Windows.NOTE));
/** The other player, by the name that the game shows. */
function opponent(ctx) {
  const name = text(ctx, Windows.OTHER).replace(/<[^>]*>/g, "").split(":")[0].toLowerCase();
  return ctx.sdk.client.read.getNearbyPlayers({ radius: 64 }).find((other) => other.name.toLowerCase() === name) ?? null;
}
const temper = (ctx) => TEMPERS[ctx.params.temper] ?? TEMPERS.steady;
/** How a player fights, by the attack tab of its weapon. */
function styleOf({ sdk }, other) {
  const { read, queries } = sdk.client, tab = String(queries.weaponInterface(other ? read.playerNamed(other.name) : read.self()) ?? "");
  return /BOW/i.test(tab) ? "ranged" : /STAFF|WAND/i.test(tab) ? "magic" : "melee";
}
/** One bot in so many says something at the start and the end. */
function say(ctx, lines) { if (Math.random() < 0.25) tap(ctx, (write) => write.say(lines[Math.floor(Math.random() * lines.length)])); }
/** Keeps one prayer on while it has points: for its own weapon as a hunter, against the other's for the careful when they are hunted. */
function pray(ctx, hunted, style) {
  const { read, write } = ctx.sdk.client, { level = 1 } = read.getSkill("Prayer") ?? {}, tick = read.tick();
  if (hunted && ctx.params.temper !== "careful" || (ctx.state.prayed ?? 0) + 5 > tick) return;
  const name = hunted ? PRAYERS[style][1] : PRAYERS[style][0], needs = hunted ? PROTECT : style === "melee" ? FIGHT : HELPS;
  if (level < needs || read.isPrayerActive(name)) return;
  ctx.state.prayed = tick;
  tap(ctx, () => write.togglePrayer(name));
}
/** The spot near the middle that is farthest from the hunter for what it costs in charge. */
function refuge(hunter, from, greed = TEMPERS.steady.greed) {
  const spots = [];
  for (const ring of RING) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) spots.push({ x: MIDDLE.x + dx * ring, y: MIDDLE.y + dy * ring, z: 0, ring });
  const worth = (spot) => Math.min(20, apart(spot, hunter)) - spot.ring * greed - apart(spot, from) * 0.2;
  return spots.sort((a, b) => worth(b) - worth(a))[0];
}
/** Bandages when it is hurt; whether it used any. */
function heal(ctx) {
  const { hitpoints, maxHitpoints } = me(ctx), tick = ctx.sdk.client.read.tick();
  if (hitpoints <= 0 || hitpoints > maxHitpoints * temper(ctx).heal || (ctx.state.healed ?? 0) + 3 > tick) return false;
  ctx.state.healed = tick;
  return use(ctx, /^Bandages$/, "Heal");
}

async function gather(ctx) {
  const hunter = opponent(ctx), here = me(ctx), { flee, near, greed } = temper(ctx);
  if (!worn(ctx, STONE)) {
    if (pack(ctx, STONE).length) { ctx.state.hands = handsOf(ctx); use(ctx, STONE, "Wield"); return until(ctx, () => worn(ctx, STONE), 3); }
    return click(ctx, nearest(here, locs(ctx, /^Stone dispenser$/, "Take-stone")), "Take-stone", () => pack(ctx, STONE).length, 25);
  }
  if (heal(ctx)) return wait(ctx);
  if (hunter && apart(here, hunter) <= 10) pray(ctx, true, styleOf(ctx, hunter));
  if (hunter && here.hitpoints < here.maxHitpoints * flee && apart(here, hunter) <= near && use(ctx, /^Tele-orb$/, "Activate")) return wait(ctx, 5);
  const chased = hunter && apart(here, hunter) <= near;
  if (chased || apart(here, MIDDLE) > CHARGE.rates[2][0]) {
    const to = hunter ? refuge(hunter, here, greed) : { ...MIDDLE, x: MIDDLE.x + 3 };
    return walk(ctx, to, { near: 2, ticks: 6 });
  }
  return wait(ctx);
}
async function hunt(ctx) {
  const { sdk, state, params } = ctx, { read } = sdk.client, quarry = opponent(ctx), gone = state.hands?.find((name) => pack(ctx, name).length);
  // The stone took the place of its weapon and shield. What can't go back on isn't tried again.
  if (gone) { state.hands = state.hands.filter((name) => name !== gone); return sdk.client.actions.equipItem(gone); }
  if (heal(ctx)) return wait(ctx);
  if (!quarry) return apart(me(ctx), MIDDLE) > 8 ? walk(ctx, MIDDLE, { near: 5, ticks: 5 }) : wait(ctx);
  const self = read.self(), style = styleOf(ctx), distance = apart(me(ctx), quarry), cost = read.special(self)?.drain ?? 0;
  if (params.spell && style === "magic" && read.autocastSpell(self) !== params.spell && (state.cast ?? 0) + 10 < read.tick()) { state.cast = read.tick(); await sdk.client.actions.setAutocast(params.spell); }
  if (distance <= 10) pray(ctx, false, style);
  // The careful and the steady keep their special attack for a quarry that is hurt.
  const worth = params.temper === "bold" || (read.healthRatio(read.playerNamed(quarry.name)) ?? 1) <= 0.5;
  if (cost && worth && distance <= SPECIAL[style] && read.specialEnergy(self) >= cost && !read.specialActive(self)) tap(ctx, (write) => write.specialAttack());
  if (me(ctx).targetIndex !== quarry.index || !me(ctx).inCombat) tap(ctx, (write) => write.interactPlayer(quarry.index, "Attack"));
  return wait(ctx, 2);
}

/** Before a round: now and then a word to the other, once a game. */
function ready(ctx) {
  if (!ctx.state.greeted) { ctx.state.greeted = true; say(ctx, LINES.start); }
  return wait(ctx);
}
const result = pageOf(Windows.RESULT);

const tasks = [
  { ...result, run: (ctx) => { ctx.state.greeted = false; say(ctx, LINES.end); return result.run(ctx); } },
  { name: "fight", when: (ctx) => inArena(ctx), run: (ctx) => !running(ctx) ? ready(ctx) : isHunted(ctx) ? gather(ctx) : hunt(ctx) },
  { name: "wait to be paired", when: (ctx) => inBox(me(ctx), WAITING), async run(ctx) {
      const { state, sdk } = ctx, gone = state.hands?.find((name) => pack(ctx, name).length);
      if (!gone) return mill(ctx, WAITING, 6);
      state.hands = state.hands.filter((name) => name !== gone);
      await sdk.client.actions.equipItem(gone);
    } },
  { name: "talk", when: (ctx) => ctx.sdk.client.read.getDialog(), run: (ctx) => answer(ctx, [/how|what|tell|yes/i]) },
  {
    name: "enter the waiting room", when: (ctx) => inBox(me(ctx), LOBBY),
    async run(ctx) {
      const { state, sdk } = ctx;
      // Fiara lets nobody through who hasn't spoken to her: it only does so when it is stopped.
      if (state.met === false) { state.met = true; return talk(ctx, npcs(ctx, /^Fiara$/)[0], "Talk-to", [/how|what|tell|yes/i]); }
      const way = nearest(me(ctx), locs(ctx, /^Passageway$/, "Go-through").filter(({ x }) => x === LOBBY.passage.x));
      if (!way) return walk(ctx, LOBBY.return, { ticks: 40 });
      if (await click(ctx, way, "Go-through", () => inBox(me(ctx), WAITING) || sdk.client.read.getDialog(), 25) && inBox(me(ctx), WAITING)) return;
      state.refused = (state.refused ?? 0) + 1;
      if (state.refused >= 5) throw new Error("Fist of Guthix doesn't let it in: no food, potions or runes, and 9 free places in the pack");
      state.met = false;
      await wait(ctx, 5);
    },
  },
  {
    name: "go to the lobby",
    async run(ctx) {
      const walked = await walk(ctx, LOBBY.arrive, { ticks: 3000 });
      if (!walked.success) throw new Error(`Could not reach the lobby under Ferox Enclave: ${walked.message}`);
    },
  },
];

module.exports = {
  id: "fist_of_guthix",
  name: "Fist of Guthix",
  description: "Plays Fist of Guthix: waits to be paired, takes a stone and gathers charge near the middle while it is hunted, and attacks while it hunts, with prayers, special attacks and spells as its levels and weapon allow. It brings its own weapon and no food.",
  activity: "fist-of-guthix",
  params: {
    temper: { type: "choice", label: "Temper", choices: Object.keys(TEMPERS), default: "steady" },
    spell: { type: "string", label: "Spell to autocast with a staff", default: "" },
    again,
  },
  onStart({ sdk, state }) { state.number = hash(sdk.client.read.getPlayer().name); },
  tasks,
  refuge,
};
