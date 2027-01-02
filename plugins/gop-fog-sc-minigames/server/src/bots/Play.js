"use strict";

// What the three bot scripts share. A script only reads what its client shows and sends the clicks a player would (`sdk.client`).

const SCENE = 64;
const apart = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const nearest = (from, list) => [...list].sort((a, b) => apart(from, a) - apart(from, b))[0] ?? null;
const inBox = (place, box) => place.x >= box.minX && place.x <= box.maxX && place.y >= box.minY && place.y <= box.maxY && (box.plane === undefined || place.z === box.plane);
/** A number of a player's own, so that bots of one team don't all do the same. */
const hash = (text) => [...text].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7);

const me = ({ sdk }) => sdk.client.read.getPlayer();
const wait = ({ sdk }, ticks = 1) => sdk.client.actions.waitForTicks(ticks);
/** Waits for something; whether it came. */
const until = ({ sdk }, condition, ticks) => sdk.client.actions.waitForCondition(condition, ticks).then(() => true, () => false);
const pack = ({ sdk }, name) => sdk.client.read.getInventory().filter((item) => typeof name === "string" ? item.name === name : name.test(item.name));
const held = (ctx, name) => pack(ctx, name).reduce((sum, item) => sum + (item.amount ?? item.count ?? 1), 0);
const room = ({ sdk }) => 28 - sdk.client.read.getInventory().length;
const worn = ({ sdk }, name) => sdk.client.read.getEquipment().find((item) => item && name.test(item.name)) ?? null;
const locs = ({ sdk }, name, option, radius = SCENE) => sdk.client.read.getNearbyLocs({ radius }).filter((loc) => name.test(loc.name) && loc.options.includes(option));
const npcs = ({ sdk }, name, radius = SCENE) => sdk.client.read.getNearbyNpcs({ radius }).filter((npc) => name.test(npc.name));
const shows = ({ sdk }, group) => sdk.client.read.getInterfaces().some((one) => one.groupId === group);
const walk = ({ sdk }, place, { near = 1, ticks = 60, ...more } = {}) => sdk.client.actions.walkTo(place.x, place.y, near, { z: place.z, run: true, timeoutTicks: ticks, ...more });

/** Waits as people do: finds a place of its own at once, and strolls a little now and then. `room` is where it stays. */
async function mill(ctx, room, reach = 4) {
  const { state } = ctx, here = me(ctx), key = `${room.minX}_${room.minY}`;
  if (state.milled === key && Math.random() > 0.04) return wait(ctx);
  state.milled = key;
  const within = (from, least, most) => { const low = Math.max(least, from - reach), high = Math.min(most, from + reach); return low + Math.floor(Math.random() * (high - low + 1)); };
  return walk(ctx, { x: within(here.x, room.minX, room.maxX), y: within(here.y, room.minY, room.maxY), z: here.z }, { near: 0, ticks: 8, run: false });
}

/** Sends clicks on something that may be gone by now (an orb that was scored, a player who left), which the SDK throws on; whether they were sent. */
function tap({ sdk }, clicks) {
  try { clicks(sdk.client.write); return true; } catch { return false; }
}
/** An option of an item in the pack; whether there is one. */
function use(ctx, name, option) {
  const item = pack(ctx, name)[0];
  return Boolean(item) && tap(ctx, (write) => write.useItem(item.slot, option));
}
/** Clicks an object, and waits for what it brings; whether that came. */
async function click(ctx, loc, option, done, ticks = 30) {
  if (!loc || !tap(ctx, (write) => write.interactLoc(loc.x, loc.y, loc.id, option))) { await wait(ctx); return false; }
  return until(ctx, done, ticks);
}
/** Goes through a talk with the first of `wanted` that is among the options, else the last option, until it ends. */
async function answer(ctx, wanted = [], ticks = 40) {
  const { read } = ctx.sdk.client;
  for (let waited = 0; waited < ticks; waited++) {
    const dialog = read.getDialog();
    if (!dialog) return;
    const options = dialog.options ?? [];
    const pick = wanted.map((one) => options.findIndex((text) => one.test(text))).find((index) => index >= 0);
    tap(ctx, (write) => options.length ? write.clickDialog(pick ?? options.length - 1) : write.continueDialog());
    await wait(ctx);
  }
}
async function talk(ctx, npc, option, wanted) {
  if (!npc || !tap(ctx, (write) => write.interactNpc(npc.index, option))) return void await wait(ctx);
  if (await until(ctx, () => ctx.sdk.client.read.getDialog(), 20)) await answer(ctx, wanted);
}
/** The page after a game: closes it, and says whether the script goes on. */
const pageOf = (group) => ({
  name: "close the result", when: (ctx) => shows(ctx, group),
  async run(ctx) {
    await wait(ctx, 4);
    await ctx.sdk.client.actions.closeInterface();
    ctx.state.games = (ctx.state.games ?? 0) + 1;
    ctx.log(`Played ${ctx.state.games} ${ctx.state.games === 1 ? "game" : "games"}`);
    return ctx.params.again ? undefined : "stop";
  },
});
const again = { type: "boolean", label: "Play again after a game", default: true };

module.exports = { SCENE, apart, nearest, inBox, hash, me, wait, until, pack, held, room, worn, locs, npcs, shows, walk, mill, tap, use, click, answer, talk, pageOf, again };
