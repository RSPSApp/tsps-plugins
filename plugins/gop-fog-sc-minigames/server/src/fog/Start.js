"use strict";

const { id, as, api: server, core } = require("./Game.js");
const Kit = require("./Kit.js");
const { at, tile, inside, strip, take, isAdmin } = Kit;
const Maps = require("./Maps.js");
const Cave = require("./Cave.js");
const Talk = require("./Talk.js");
const { old, SQUARES, LOBBY, WAITING, PEOPLE, BANDAGE, ELEMENTAL, CATALYTIC, ROUND } = require("./Data.js");
const Rules = require("./Rules.js");
const Match = require("./Match.js");
const Lobby = require("./Lobby.js");
const People = require("./People.js");
const Rewards = require("./Rewards.js");
const Windows = require("./Windows.js");

const { sideOf, message } = Match;
const maps = require("./maps.json");
const object = (alias) => as("object", alias);

/** Dead fighters are the match's business until they stand again, even when it ended in between. */
const falling = new WeakSet();
const nextBandage = new WeakMap();

function bandage(player) {
  if (!sideOf(player)) return message(player, "You can only use these bandages in the arena.");
  const now = core().World.getProcessCycle();
  if (player.getHitpoints() <= 0 || (nextBandage.get(player) ?? 0) > now) return;
  nextBandage.set(player, now + BANDAGE.delay);
  take(player, "bandages");
  player.heal(BANDAGE.heal);
  player.getCombat().delayAttack?.(BANDAGE.delay);
  Kit.animate(player, 829);
  message(player, "You use the bandages to heal yourself.");
}
function useTunnel(player) {
  const side = sideOf(player);
  if (!side) return player.moveTo(tile(LOBBY.arrive));
  Talk.start(server(), player, id("fiara"), [Talk.note("Do you want to leave the arena? You will forfeit the match."), Talk.choose(["Leave the arena.", [Talk.run(() => { if (sideOf(player) === side) side.match.forfeit(side); })]], ["Stay."])]);
}
function enterWaiting(player) {
  if (player.getAttribute(Lobby.MET) !== true) return People.stop(player);
  const refusal = Lobby.join(player);
  if (refusal) Talk.start(server(), player, id("fiara"), [Talk.note(refusal)]);
}

function start(api) {
  for (const square of SQUARES) {
    const [x, y] = square.split("_").map(Number), place = old(x * 64, y * 64);
    Maps.lay(api, place.x, place.y, maps[square]);
  }
  Cave.lay(api, Maps);
  Windows.start();
  Rewards.start();
  Lobby.start();
  for (const attribute of [Lobby.RATING, Lobby.MARKS, Lobby.PLAYED, Lobby.WON]) api.persistAttribute(attribute, 0);
  for (const attribute of [Lobby.MET, ...People.KEPT]) api.persistAttribute(attribute, false);
  api.persistAttribute(People.CALLED, "");

  const passage = object("passageway"), out = object("l30224"), board = object("scoreboard");
  const spawn = (one, place, type = 10) => ({ id: one, position: { x: place.x, y: place.y, z: place.z ?? 0 }, type, face: place.face ?? 0 });
  api.registerDefinitionSource("object_spawns", { name: "fist-of-guthix-lobby", load: () => [spawn(passage, LOBBY.passage), ...LOBBY.scores.map((place) => spawn(board, place))] });
  api.registerDefinitionSource("npc_spawns", { name: "fist-of-guthix-people", load: () => PEOPLE.map(([who, x, y, wanderRadius]) => ({ id: id(who), x, y, level: 0, wanderRadius })) });

  const same = (place, one) => place && place.x === one.x && place.y === one.y;
  api.onObjectInteraction((event) => {
    const { player, objectId } = event, place = event.location ?? event.object?.getLocation?.();
    if (event.handled) return;
    const handle = (work) => { event.handled = true; work(); };
    const spot = place && { x: place.x ?? place.getX(), y: place.y ?? place.getY(), z: place.z ?? 0 };
    if (objectId === passage) return handle(() => enterWaiting(player));
    if (objectId === out) return handle(() => { if (!Lobby.leave(player)) { strip(player, Match.MATCH_ITEMS); player.moveTo(tile(LOBBY.return)); } });
    if (objectId === board) return handle(() => Lobby.scoreboard(player));
    if (objectId === object("l30144") || objectId === object("l30145")) return handle(() => useTunnel(player));
    const side = sideOf(player);
    if (objectId === object("l30143")) return handle(() => side?.match.takeStone(side));
    if (objectId === object("l30141")) return handle(() => side?.match.pass(side, spot));
    if (objectId === object("l30146")) return handle(() => side?.match.portal(side));
  });

  const people = { fiara: People.fiara, banker: People.banker, reggie: People.reggie, getorix: (player) => People.druid(player, "getorix"), pontimer: (player) => People.druid(player, "pontimer"), alran: (player) => People.druid(player, "alran") };
  for (const [who, talk] of Object.entries(people)) api.onNpcClick([id(who)], 1, ({ player }) => { talk(player); return true; });
  api.onNpcClick([id("reggie")], 3, ({ player }) => { Rewards.open(player); return true; });
  api.onItemOnNpc((event) => {
    if (event.handled || event.npcId !== id("reggie")) return;
    if (People.handOver(event.player, event.itemId, event.slot)) event.handled = true;
  });

  api.onItemAction((event) => {
    const { player, itemId, option } = event;
    if (event.handled) return;
    if (itemId === as("item", "bandages") && option === "Heal") { event.handled = true; return bandage(player); }
    if (itemId === as("item", "tele-orb") && option === "Activate") {
      event.handled = true;
      const side = sideOf(player);
      return side ? side.match.orb(side) : message(player, "The tele-orb only works inside the arena.");
    }
  });
  const kit = new Set(Match.MATCH_ITEMS.map((one) => as("item", one))), stones = new Set([1, 2, 3, 4, 5].map((one) => as("item", `stone-${one}`)));
  api.onItemDropPolicy((event) => {
    if (event.handled || !kit.has(event.itemId)) return;
    event.handled = true;
    event.dropToGround = false;
    message(event.player, "You should hold on to that while you take part in the Fist of Guthix.");
  });

  // No random event finds anyone who waits or plays.
  api.onCustomEvent("random-events:eligibility", (request) => { if (sideOf(request.player) || Lobby.waiting.has(request.player)) request.allowed = false; });
  fighting(api, stones);

  for (const gone of ["onPlayerLogout", "onPlayerDisconnect"]) api[gone](({ player }) => {
    const side = sideOf(player);
    if (side) side.match.forfeit(side);
    Lobby.leave(player);
  });
  api.onPlayerLogin(({ player }) => {
    strip(player, Match.MATCH_ITEMS);
    if (Rules.inArena(at(player)) || inside(at(player), WAITING)) player.moveTo(tile(LOBBY.arrive));
  });

  api.registerCommand("fog", (event) => {
    const { player, parts = [] } = event, [, what, value] = parts, side = sideOf(player);
    event.handled = true;
    if (!isAdmin(player)) return;
    if (what === "in") return player.moveTo(tile(LOBBY.arrive));
    if (what === "start") return Lobby.pair();
    if (what === "players") { Lobby.settings.some = Math.max(2, Number(value) || 8); Lobby.settings.least = Math.max(Lobby.settings.some, 16); return player.sendMessage(`Pairing starts with ${Lobby.settings.some} players.`); }
    if (what === "skip") { if (side?.match.running) side.match.elapsed = ROUND.ticks - 2; return; }
    player.sendMessage("::fog in | start | skip | players <number>");
  }, core().PlayerRights?.ADMINISTRATOR, "Fist of Guthix: in, start, skip, players <number>.");
}

/** Ticks between two reminders that a stone of power keeps its holder from fighting. */
const STONE_REMINDER = 50;
/** Who may do what while a match is on. */
function fighting(api, stones) {
  const pair = (attacker, target) => {
    const one = attacker?.isPlayer?.() ? sideOf(attacker.getAsPlayer()) : null, two = target?.isPlayer?.() ? sideOf(target.getAsPlayer()) : null;
    return { one, two, match: one && two && one.match === two.match ? one.match : null };
  };
  api.onCanAttack((event) => {
    const { one, two, match } = pair(event.attacker, event.target);
    if (!one && !two) return;
    const refuse = (text) => { event.allow = false; if (text) event.message = text; };
    if (!match || !match.running) return refuse("You can't attack yet.");
    // Auto-retaliate tries again on every hit, so it is said once in a while.
    if (Match.holdsStone(one.player)) {
      const said = match.clock - (one.told ?? -STONE_REMINDER) < STONE_REMINDER;
      if (!said) one.told = match.clock;
      return refuse(said ? null : "You can't fight while you hold a stone of power.");
    }
    if (two.house) return refuse("You can't reach them in there.");
    if (one.house) return refuse("You can't attack from inside a house.");
    event.allow = true;
  });
  api.onCustomEvent("combat:safe-pvp", (event) => { const { match } = pair(event.attacker, event.target); if (match?.running) Object.assign(event, { safe: true, place: "Fist of Guthix" }); });
  api.onCustomEvent("bounty-hunter:weapon-area", (event) => { if (pair(event.attacker, event.target).match) event.allowed = true; });
  // Arrows, bolts and thrown weapons come back after a match, so a shot takes none.
  api.onCustomEvent("combat:ammo-saving", (event) => { if (sideOf(event.player)) event.saved = true; });
  api.onCustomEvent("combat:freeze-duration", (event) => { if (event.target?.isPlayer?.() && sideOf(event.target.getAsPlayer())) event.ticks = Math.floor(event.ticks / 2); });

  api.onSpellDisabled((event) => {
    const side = sideOf(event.player);
    if (!side) return;
    if (!side.match.running) { event.disabled = true; return; }
    if (!side.match.isHunted(side)) return;
    const { EffectSpells } = core();
    if (event.spell && (event.spell === EffectSpells.VENGEANCE || ["CURE_ME", "DREAM"].some((one) => EffectSpells[one] && EffectSpells[one] === event.spell))) return;
    event.disabled = true;
    message(event.player, "The hunted may only cast Vengeance, Cure Me and Dream.");
  });
  /** The runes of the game pay for a spell: one kind for the four elements, one for all the rest. */
  const share = (items) => items.reduce(([elemental, catalytic, other], item) => ELEMENTAL.includes(item.getId()) ? [elemental + item.getAmount(), catalytic, other] : CATALYTIC.includes(item.getId()) ? [elemental, catalytic + item.getAmount(), other] : [elemental, catalytic, other + 1], [0, 0, 0]);
  api.registerSpellRuneSource({
    check(player, missing) {
      if (!sideOf(player)) return false;
      const [elemental, catalytic, other] = share(missing);
      return !other && Kit.count(player, "elemental-rune") >= elemental && Kit.count(player, "catalytic-rune") >= catalytic;
    },
    consume(player, missing) {
      const [elemental, catalytic] = share(missing);
      if (elemental) take(player, "elemental-rune", elemental);
      if (catalytic) take(player, "catalytic-rune", catalytic);
    },
  });

  const busy = (player) => sideOf(player) || Lobby.waiting.has(player);
  api.onCanTeleport((event) => { if (!busy(event.player)) return; event.allow = false; message(event.player, "You can't teleport out of here; use the way out to leave."); });
  api.onCanEat((event) => { if (sideOf(event.player)) { event.allow = false; message(event.player, "You can't eat that in the arena; use your bandages."); } });
  api.onCanDrink((event) => { if (sideOf(event.player)) { event.allow = false; message(event.player, "You can't drink that in the arena."); } });
  api.onCanTrade((event) => { if (busy(event.player) || event.target && busy(event.target)) event.allow = false; });
  api.onCanBank((event) => { if (busy(event.player)) event.allow = false; });
  api.onCustomEvent("presets:can-use", (event) => { if (event.player && busy(event.player)) { event.allow = false; event.message = "You can't load a preset here."; } });
  api.onCanEquip((event) => {
    if (!stones.has(event.item?.getId?.())) return;
    const side = sideOf(event.player);
    if (!side?.match.running || !side.match.isHunted(side)) event.allow = false;
    else event.player.getCombat().reset();
  });

  api.onCustomEvent("player:death-began", ({ player }) => { if (sideOf(player)) falling.add(player); });
  api.onShouldDropItemsOnDeath((event) => { if (falling.has(event.player) || sideOf(event.player)) event.shouldDrop = false; });
  api.onCustomEvent("player:death-bones", (event) => { if (falling.has(event.player)) event.allow = false; });
  api.onPlayerDeath((event) => {
    const { player } = event, side = sideOf(player);
    if (!falling.delete(player) && !side) return;
    event.handled = true;
    if (side) return side.match.died(side);
    Kit.restore(player);
    player.moveTo(tile(LOBBY.arrive));
  });
}

module.exports = { start };
