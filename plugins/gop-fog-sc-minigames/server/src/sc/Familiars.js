"use strict";

// Clay familiars: they follow their owner, carry clay, fight along and can be killed.

const { id, core, api } = require("./Game.js");
const { at, distance, level, random, take, give, fits, graphic } = require("./Kit.js");
const { FAMILIARS, levelFor } = require("./Data.js");
const Summon = require("../Summon.js");

const message = (player, text) => player.getPacketSender().sendMessage(text);
const SWING = 4;

/** `member` is the owner's place in the game. */
function summon(member, kind) {
  const { player, game } = member, { NPC } = core();
  if (member.familiar) return message(player, "You already have a follower.");
  if (member.hidden) return message(player, "You cannot summon a familiar while inside the fog.");
  if (Summon.isSkill() && level(player, "SUMMONING") < levelFor(kind)) return message(player, `You need ${levelFor(kind)} Summoning points to summon this familiar.`);
  const row = FAMILIARS[kind - 1], npc = NPC.create(id(`familiar-${kind}-fight`), player.getLocation().clone());
  take(player, `pouch-${kind}`);
  npc.setOwner(player);
  npc.setFollowing(player);
  npc.setMobileInteraction(player);
  npc.setFlag(NPC.WALK_THROUGH_ENTITIES_FLAG);
  npc.setFlag("combat:no-retaliate");
  npc.setMaxHitpoints(row.hitpoints);
  npc.setHitpoints(row.hitpoints);
  game.area.enter(npc);
  core().World.getAddNPCQueue().push(npc);
  member.familiar = { npc, kind, row, load: [], next: 0 };
  message(player, `You summon a clay familiar. It can carry ${row.carries} ${row.carries === 1 ? "thing" : "things"}.`);
}
/** Calls it to its owner. */
function call({ player, familiar }) { familiar.npc.moveTo(player.getLocation().clone()); }
function dismiss(member, text) {
  const { familiar } = member;
  if (!familiar) return;
  member.familiar = null;
  api().removeNpc(familiar.npc);
  if (text) message(member.player, text);
}
/** Puts the clay of the owner's pack on the familiar. */
function store(member) {
  const { player, familiar } = member, clay = new Map([1, 2, 3, 4, 5].map((kind) => [id(`clay-${kind}`), kind]));
  let moved = 0;
  for (const item of [...player.getInventory().getItems()]) {
    if (familiar.load.length >= familiar.row.carries) break;
    // Read first: an item that leaves the pack loses its number.
    const itemId = item?.getId();
    if (!clay.has(itemId)) continue;
    take(player, itemId);
    familiar.load.push(itemId);
    moved++;
  }
  message(player, moved ? `Your familiar takes ${moved} sacred clay (${familiar.load.length}/${familiar.row.carries}).` : familiar.load.length >= familiar.row.carries ? "Your familiar can't carry any more." : "You have no sacred clay for your familiar to carry.");
}
function unload(member) {
  const { player, familiar } = member;
  if (!familiar.load.length) return message(player, "Your familiar isn't carrying anything.");
  while (familiar.load.length && fits(player, familiar.load[0])) give(player, familiar.load.shift());
  message(player, familiar.load.length ? "You can't carry any more." : "You take everything your familiar was carrying.");
}
/** The scroll sends the load to the base. */
function send(member) {
  const { player, familiar, game } = member;
  if (!familiar) return message(player, "You don't have a familiar.");
  if (!familiar.load.length) return message(player, "Your familiar isn't carrying anything.");
  take(player, "deposit-scroll");
  for (const item of familiar.load.splice(0)) game.store(member, item, 1);
  graphic(familiar.npc, "graphics/g1870");
  message(player, "Your familiar sends its load to your team's base.");
}
function tick(member, now) {
  const { player, familiar, game } = member;
  if (!familiar) return;
  const { npc, row } = familiar;
  if (npc.getHitpoints() <= 0) {
    // What it carried falls where it stood.
    for (const item of familiar.load) game.drop(item, 1, npc.getLocation(), player);
    member.familiar = null;
    return message(player, "<col=ff0000>Your clay familiar has been killed.");
  }
  if (!npc.isRegistered()) return;
  if (distance(at(npc), at(player)) > 12) npc.moveTo(player.getLocation().clone());
  const target = player.getCombat().getTarget()?.isPlayer?.() ? player.getCombat().getTarget().getAsPlayer() : null, rival = target && game.members.get(target);
  const fights = rival && rival.team !== member.team && !rival.hidden && !game.sheltered(rival) && target.getHitpoints() > 0;
  if (!fights) { if (npc.getInteractingMobile() !== player) { npc.setFollowing(player); npc.setMobileInteraction(player); } return; }
  if (npc.getInteractingMobile() !== target) { npc.setFollowing(null); npc.setMobileInteraction(target); }
  if (npc.calculateDistance(target) > 1) return core().PathFinder.calculateGroundItemRoute(npc, core().CombatRange.rangedDestination(npc, target, 1));
  if (now < familiar.next) return;
  familiar.next = now + SWING;
  const hit = random(2) ? 0 : 1 + random(row.hit), { HitDamage, HitMask } = core();
  target.getCombat().getHitQueue().addPendingDamage([new HitDamage(hit, hit ? HitMask.RED : HitMask.BLUE)]);
  if (hit) game.hurt(member, Math.min(hit, target.getHitpoints()));
}

module.exports = { summon, call, dismiss, store, unload, send, tick };
