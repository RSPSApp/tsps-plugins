"use strict";

const { id, as, api: server, core } = require("./Game.js");
const { at, distance, tile, animate, graphic, later, strip, worn, take, give, isAdmin, real } = require("./Kit.js");
const Maps = require("./Maps.js");
const Talk = require("./Talk.js");
const Project = require("./Project.js");
const People = require("./People.js");
const Rewards = require("./Rewards.js");
const Windows = require("./Windows.js");
const { GUILD, PEOPLE, TILES, TOWER, LEVEL, EXPERIENCE, WAND, guild } = require("./Data.js");

const WELCOMED = "gop_welcomed", CLICK_REACH = 10;

/** Into the guild, for those who finished Rune Mysteries and have the level. */
function enterGuild(player) {
  const quest = { player, key: "rune_mysteries", complete: false };
  server().emitCustomEvent("quest:is-complete", quest);
  const say = (text) => Talk.start(server(), player, id("elriss"), [Talk.note(text)]);
  if (real(player, "RUNECRAFTING") < LEVEL) return say("You must have level 50 Runecrafting to go through this portal.");
  if (!quest.complete && !isAdmin(player)) return say("You need to have completed Rune Mysteries to go through this portal.");
  travel(player, TILES.arrive, [0, 1], () => {
    if (player.getAttribute(WELCOMED) === true) return;
    player.setAttribute(WELCOMED, true);
    later(3, () => Talk.start(server(), player, id("elriss"), [Talk.npc("Welcome to the Runecrafting Guild!")]));
  });
}
const travelling = new WeakSet();
/** `look` is the way that someone faces there, in tiles east and north. */
function travel(player, place, look, after) {
  if (travelling.has(player)) return;
  travelling.add(player);
  player.getMovementQueue().reset();
  animate(player, `animations/${Project.ANIMATION.leave}`);
  graphic(player, `graphics/${Project.GRAPHIC.leave}`);
  later(4, () => {
    travelling.delete(player);
    if (player.isRegistered?.() === false) return;
    player.moveTo(tile(place));
    player.setPositionToFace?.(tile({ ...place, x: place.x + look[0], y: place.y + look[1] }));
    animate(player, `animations/${Project.ANIMATION.land}`);
    graphic(player, `graphics/${Project.GRAPHIC.land}`);
    after?.();
  });
}
/** Out of the guild: on the side of the stairs, with the back to the portal upstairs. Someone in a team is asked first. */
function exitGuild(player) {
  const go = () => travel(player, { x: TOWER.x - 1, y: TOWER.y, z: TOWER.z }, [-1, 0]);
  if (!Project.memberOf(player)) return go();
  Talk.start(server(), player, id("elriss"), [Talk.note("If you return to the Wizards' Tower you will be removed from your Great Orb Project team."), Talk.choose(["Leave", [Talk.run(() => { Project.leave(player); go(); })]], ["Stay"])]);
}

function start(api) {
  Maps.lay(api, GUILD.x, GUILD.y, require("./guild.json"));
  Windows.start();
  Rewards.start();
  for (const attribute of ["gop_penalty_until", People.EXPLAINED, People.SHOWN, People.ASKED, WELCOMED]) api.persistAttribute(attribute);

  // A piece of the wall, as in 2008: the portal takes the place of Old School's piece there.
  const WALL = 12695;
  const portal = as("object", "guild-portal");
  api.registerDefinitionSource("object_spawns", { name: "great-orb-project-portal", load: () => [{ id: WALL, position: TOWER, type: 0, face: 0, remove: true }, { id: portal, position: TOWER, type: 0, face: 0 }] });
  api.registerDefinitionSource("npc_spawns", { name: "great-orb-project-wizards", load: () => PEOPLE.map(([who, x, y]) => ({ id: id(who), x: guild(x, y).x, y: guild(x, y).y, level: GUILD.plane, wanderRadius: who.startsWith("wizard") ? 2 : 1 })) });

  api.onObjectInteraction((event) => {
    const { player, objectId } = event;
    if (event.handled) return;
    const handle = (work) => { event.handled = true; work(); };
    if (objectId === portal) return handle(() => enterGuild(player));
    if (objectId === as("object", "l38279")) return handle(() => exitGuild(player));
    if (objectId === as("object", "l38315")) return handle(() => Rewards.study(player));
    if (["l38322", "l38323", "l38324"].some((one) => objectId === as("object", one))) return handle(() => {
      player.getPacketSender().sendMessage("You search the books...");
      later(2, () => player.getPacketSender().sendMessage("None of them look very interesting."));
    });
    if (["l38327", "l38329", "l38330", "l38331"].some((one) => objectId === as("object", one))) return handle(() => player.getPacketSender().sendMessage("You'd better not touch the wizards' equipment."));
    const member = Project.memberOf(player);
    if (objectId === as("object", "barrier-yellow") || objectId === as("object", "barrier-green")) return handle(() => {
      if (!member) return;
      const place = event.location ?? at(player);
      if (event.clickType !== 1) member.game.destroyBarrier(member, place);
      else member.game.passBarrier(member, place);
    });
  });
  // A barrier can be destroyed from where you stand.
  api.onObjectRoute((event) => {
    release(event.player);
    if (event.clickType !== 1 && (event.objectId === as("object", "barrier-yellow") || event.objectId === as("object", "barrier-green"))) event.approachRange = 15;
  });

  const people = { vief: [People.vief, People.viefJoin], acantha: [People.acantha, People.acanthaJoin], elriss: [(player) => People.elriss(player, Rewards.open), Rewards.open], korvak: [People.korvak, People.repair] };
  for (const [who, [talk, other]] of Object.entries(people)) {
    api.onNpcClick([id(who)], 1, ({ player }) => { talk(player); return true; });
    api.onNpcClick([id(who)], 3, ({ player }) => { other(player); return true; });
  }
  for (let number = 1; number <= 8; number++) {
    const who = `wizard-${number}`;
    api.onNpcClick([id(who)], 1, ({ player }) => { People.wizard(player, who); return true; });
    api.onNpcClick([id(who)], 3, ({ player }) => { People.wizardJoin(player, who); return true; });
  }

  const orbIds = new Set([as("npc", "yellow-orb"), as("npc", "green-orb")]), gate = as("npc", "portal");
  api.onNpcRoute((event) => {
    release(event.player);
    if (!orbIds.has(event.npcId)) return;
    event.range = Math.max(WAND.range, CLICK_REACH);
    event.ignoreProjectileClip = true;
  });
  api.onWalkRoute((event) => release(event.player));
  api.onNpcInteraction((event) => {
    const { player, npc, npcId, clickType } = event;
    if (event.handled) return;
    if (npcId === gate) {
      event.handled = true;
      const member = Project.memberOf(player);
      // Two games can have their first portal open at the same spot: either click is for your own.
      if (!member?.game.portal || distance(at(member.game.portal), at(npc)) > 1) return player.getPacketSender().sendMessage(member && !member.game.started ? "This portal is for a game that has already begun. Yours opens when your teams are ready." : "The portal is only for members of the Great Orb Project.");
      if (member.travelling) return;
      player.getPacketSender().sendMessage("You enter the portal.");
      return member.game.travel(member);
    }
    if (!orbIds.has(npcId)) return;
    event.handled = true;
    const member = Project.memberOf(player), orb = Project.orbs.get(npc);
    if (!member || orb?.game !== member.game) return;
    if (clickType === ORB.change) { swap(player, member.team, holds(player, member.team) !== "attractor"); return useWand(member, orb, holds(player, member.team) === "attractor"); }
    useWand(member, orb, clickType === ORB.attract);
  });

  api.onItemAction((event) => {
    const { player, itemId, option } = event, member = Project.memberOf(player);
    if (event.handled || option !== "Make-barrier" || !barriers().has(itemId)) return;
    event.handled = true;
    if (member) member.game.makeBarrier(member);
    else strip(player, Project.KIT);
  });
  // The wands belong to the game: destroying one leaves the team.
  const kit = new Set(Project.KIT.map((one) => as("item", one)));
  api.onItemDropPolicy((event) => {
    if (!kit.has(event.itemId) || event.handled) return;
    event.handled = true;
    event.dropToGround = false;
    const { player } = event;
    if (!Project.memberOf(player)) return strip(player, Project.KIT);
    Talk.start(server(), player, id("elriss"), [Talk.note("Without your wands you can't take part. Do you want to leave your team?"), Talk.choose(["Leave the team.", [Talk.run(() => Project.leave(player))]], ["Stay."])]);
  });
  api.onCanEquip((event) => {
    const member = Project.memberOf(event.player), item = event.item?.getId?.();
    if (!member) { if (kit.has(item)) event.allow = false; return; }
    const { HEAD_SLOT, WEAPON_SLOT } = core().Equipment;
    if (event.slot === HEAD_SLOT || event.slot === WEAPON_SLOT && !kit.has(item)) refuse(event);
  });
  api.onCanUnequip((event) => {
    if (kit.has(event.item?.getId?.()) && Project.memberOf(event.player) && !(event.replacement && kit.has(event.replacement.getId?.() ?? event.replacement))) refuse(event);
  });
  api.onCanBank((event) => { if (Project.memberOf(event.player)?.game.started) event.allow = false; });
  api.onCanTrade((event) => { if (Project.memberOf(event.player)?.game.started) event.allow = false; });

  api.onCanGainExperience((event) => {
    if (event.skill !== core().Skill.RUNECRAFTING) return;
    const member = Project.memberOf(event.player);
    if (member?.game.holds(at(event.player))) event.multiplier = (Number.isFinite(event.multiplier) ? event.multiplier : 1) * EXPERIENCE;
  });
  api.onCustomEvent("great-orb-project:playing", (request) => { if (Project.memberOf(request.player)?.game.started) request.result = true; });

  for (const gone of ["onPlayerLogout", "onPlayerDisconnect"]) api[gone](({ player }) => Project.leave(player));
  // A server that stopped in the middle of a game: its altars are gone, so back to the guild.
  // No random event finds anyone in a team.
  api.onCustomEvent("random-events:eligibility", (request) => { if (Project.memberOf(request.player)) request.allowed = false; });
  api.onPlayerLogin(({ player }) => { if (strip(player, Project.KIT) && !Project.inGuild(at(player))) player.moveTo(tile(TILES.back)); });

  api.registerCommand("gop", (event) => {
    const { player, parts = [] } = event, [, what] = parts;
    event.handled = true;
    if (!isAdmin(player)) return;
    if (what === "start") { Project.Project.least = 1; const game = Project.memberOf(player)?.game; if (game && !game.started) game.clock = 95; return; }
    if (what === "players") { Project.Project.least = Math.max(1, Number(parts[2]) || 2); return player.sendMessage(`A game needs ${Project.Project.least} players on each team.`); }
    if (what === "skip") { const game = Project.memberOf(player)?.game; if (game?.started) game.clock = Math.max(game.clock, 223); return; }
    if (what === "in") return player.moveTo(tile(TILES.back));
    player.sendMessage("::gop in | start | skip | players <number>");
  }, core().PlayerRights?.ADMINISTRATOR, "The Great Orb Project: in, start, skip, players <number>.");
}

/** The clicks of an orb, in the order of its options in the cache. */
const ORB = { attract: 1, repel: 2, change: 3 };
const barriers = () => new Set([as("item", "yellow-barrier"), as("item", "green-barrier")]);
const refuse = (event) => { event.allow = false; event.player.getPacketSender().sendMessage("You need that for the Great Orb Project."); };
/** A new click lets go of the orb that a wand holds on to. */
function release(player) {
  const member = Project.memberOf(player);
  if (member?.hold && !member.following) member.game.letGo(member);
}
const holds = (player, team) => worn(player, "WEAPON_SLOT")?.getId() === as("item", `${team}-repeller`) ? "repeller" : "attractor";
function swap(player, team, attract) {
  const [now, next] = attract ? ["repeller", "attractor"] : ["attractor", "repeller"];
  if (holds(player, team) === next) return;
  take(player, `${team}-${next}`);
  require("./Kit.js").wear(player, "WEAPON_SLOT", `${team}-${next}`);
  give(player, `${team}-${now}`);
  player.getPacketSender().sendMessage("Swapping wands.");
}
/** The other wand than the one you hold is taken in hand first. */
function useWand(member, orb, attract) {
  swap(member.player, member.team, attract);
  member.game.use(member, orb, attract);
}

module.exports = { start };
