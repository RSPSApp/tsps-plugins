"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { compile, MAX_BYTES } = require("./mounts/Zones.Mounts");
const { createClearance } = require("./mounts/Clearance.Mounts");
const { createGround, isGround, traversalPosition, JUMP_DURATION, BURROW_DURATION } = require("./mounts/Ground.Mounts");
const navigation = require("./mounts/Navigation.Mounts");
const interactions = require("./mounts/Interactions.Mounts");
const travel = require("./mounts/Travel.Mounts");
const flight = require("./mounts/Flight.Mounts");
const followJourney = require("./mounts/Follow.Mounts");
const { createSearches, inTurns } = require("./mounts/Searches.Mounts");
const burrow = require("./mounts/Burrow.Mounts");
const DEFAULT_ZONES = require("./data/mount-zones.json");
const RIDER_POSES = require("./data/mount-rider-poses.json");
const { boardingPlan, boardingPosition, blendAngle, rotateOffset, groundedMountSeat } = require("../../../client/game/plugins/mounts/MountGeometry.mjs");
const { DEFAULT_MOUNTS, STARTER_WHISTLES, validatePresets } = require("./mounts/Presets.Mounts");
const { paletteFields, WOUNDED_RIDER_SEQUENCE, KNOCK_OFF_FALL_MS } = require('../../../client/game/plugins/mounts/MountAppearance.mjs');
const { FLIGHT_TAKEOFF_DELAY, FLIGHT_TAKEOFF_RISE_SPEED, FLIGHT_LANDING_TURN_DURATION,
  flightLandingDuration, flightLandingProgress } = require('../../../client/game/plugins/mounts/MountFlight.mjs');
const studioTools=require('./mounts/Tools.Mounts');
const native=require('./mounts/Native.Mounts');

// Cache 242 assets. The server owns flight, inventory actions and travel rules.
const CHANNEL = "mounts";
const MAX_STATE_BYTES = 16_384;
const SOURCE = "ghost-mounts";
const SELECTED_ATTRIBUTE = "mounts:selected";
const FOLLOWER_NPC_VARP=447; // Cache gameval follower_npc, also used by native pet menus.
const WILDERNESS_NO_FLY_ZONE = "wilderness-surface";
const REVIEWED_LANDING_ZONES = new Map(STARTER_WHISTLES.flatMap(whistle => whistle.destinations.map(
  ({ x, y, z, wilderness, reviewedLandingZones = [] }) => [
    `${x},${y},${z}`, [...(wilderness ? [WILDERNESS_NO_FLY_ZONE] : []), ...reviewedLandingZones],
  ])));
const MOUNTS = DEFAULT_MOUNTS.map(m=>({...m}));
const DIRECTIONS = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, -1], [-1, 1]];
const APPROACH_STEPS = 18;
const LANDING_HISTORY = 32;
const TOUCHDOWN_HOLD = 1000;
const KNOCK_OFF_STUN_TICKS = 6;
const KNOCK_OFF_STUN_GRAPHIC = 245;
const KNOCK_OFF_STUN_HEIGHT = 62;
const KNOCK_OFF_STUN_SLOT = 7;
const KNOCK_OFF_LANDING_CLEARANCE = 40;
const NO_RETALIATE = "combat:no-retaliate";
const FLIGHT_CLIMB_SPEED = 1.2;
const FLIGHT_DESCENT_SPEED = .8;
const FLIGHT_CLEARANCE_LOOKAHEAD = 3;
const FLIGHT_DESCENT_HOLD_TIME = 250;
const FLIGHT_CLEARANCE_MARGIN = 96;
const ARRIVAL_GROUND_RADIUS = 12;
const MAX_FLIGHT_OBSTACLE_HEIGHT = 1200;
const COMPANION_FOLLOW_RANGE = 24; // The native NPC interaction range.
const COMPANION_BURROW_FOLLOW_DISTANCE = 6;
const COMPANION_AIR_FOLLOW_DISTANCE = 10;
const COMPANION_PLACEMENT_RADIUS = 6;
const COMPANION_FOLLOW_RADIUS = 2;
const COMPANION_JOURNEY_RETRY_TIME = 1500;
const CASTLE_WARS = "Castle Wars"; // The live game's area. Its lobby and waiting rooms have their own names.
const CASTLE_WARS_REFUSAL = "You can't use a mount in a Castle Wars game.";
const FLIGHT_SEARCH_LIMIT = 5000; // Enough for flights across a loaded scene, also around no-fly zones and high buildings.
const GROUND_SEARCH_LIMIT = 1800; // Counts each heading on a tile separately.
const LANDING_SEARCH_LIMIT = 2500; // Every tile within 24 of the rider.
const SEARCH_INTERVAL = 600; // One path search per rider in a game tick.
const SEARCH_ALLOWANCE = 4; // Milliseconds for all riders' searches together, each time the 50 ms timer runs.
const SEARCH_RESERVE = 12; // Milliseconds saved up while nobody searches, so an ordinary click is answered at once.
const SEARCH_SLICE = 1; // Milliseconds before the next rider's search has its turn.
const states = new Map();
const subscribers = new Map();
const activeStreams = new Set();
const deferredReplays = new WeakMap();
const searches = createSearches({ allowance: SEARCH_ALLOWANCE, reserve: SEARCH_RESERVE, slice: SEARCH_SLICE });
const plans = new Map(); // What a player who isn't riding waits for: boarding, a call or their companion's next way.
let timer;
let ready = false;
let zonesReady = false, presetsReady = false;
let policy = compile();
let hasCompletedQuest;
let zoneFile;
let zoneStamp = "";
let nextZoneRead = 0;
let ceiling, ground;
let presetFile,presetStamp="",rejectedPresetStamp="";
let boardingSerial=Date.now();

function tile(p) { return { x: p.getX(), y: p.getY(), z: p.getZ() }; }
function same(a, b) { return a.x === b.x && a.y === b.y && a.z === b.z; }
function distance(a, b) { return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)); }
function tell(player, text) { player.getPacketSender().sendMessage(text); }
function send(api, player, data) { player.getSession().sendClientPacket(api.core.encodePluginMessage(CHANNEL, data)); }
function publicWorld(api, player, permission = states.get(player)?.travelGround) {
  const p = tile(player.getLocation());
  return player.isRegistered() && player.getHitpoints() > 0 && !player.getPrivateArea()
    && publicTile(api.core, p, permission)
    && mountArea(player.getArea()) && !api.core.BoatManager?.getBoatAboard(player);
}
// A rule of its own: ground riding ignores no-fly zones, and a mount would outrun and hide a Castle Wars flag carrier.
function inCastleWars(area) { return area?.getName?.() === CASTLE_WARS; }
function mountArea(area) { return area?.countsAsMainWorld?.() !== false && !inCastleWars(area); }
function publicTile(core, p, permission) {
  const valid = navigation.valid(p) || permission?.underground && navigation.groundTile(p) &&
    distance(p, permission) <= ARRIVAL_GROUND_RADIUS;
  return valid && mountArea(core.AreaManager?.get(new core.Location(p.x, p.y, p.z)));
}
function refusal(api, player, grounded = false) {
  if (!ready) return "Mount assets are unavailable in this cache.";
  if (states.get(player)?.fall) return "You are still stunned.";
  if (inCastleWars(player.getArea())) return CASTLE_WARS_REFUSAL;
  if (!publicWorld(api, player)) return "Mounts can only travel on the public ground floor.";
  const p=tile(player.getLocation());
  const permission = grounded ? states.get(player)?.travelGround : undefined;
  if (!grounded && !permittedTraversal(api.core, p, undefined, player)) return "This is a no-fly zone.";
  if (!(grounded ? walkableGround(api.core,p,permission,player) : landable(api.core,p))) return "Find clear ground before mounting.";
  if (!player.getMovementQueue().getMobility().canMove() || player.getForceMovement() || player.isNeedsPlacement()) return "You can't mount while your movement is restricted.";
  if (inCombat(player)) return "You can't mount during combat.";
  const pet=currentPet(api,player);
  if(pet?.isRegistered?.()&&pet!==states.get(player)?.follower)return 'Put away your current follower before calling a mount.';
  return null;
}

/** Unknown maps fail closed: RegionManager.getClipping alone returns zero for missing regions. */
function loaded(core, p) { return core.RegionManager.getRegion(p.x, p.y)?.isLoaded() === true; }
function openAir(core, p, player) {
  if (!loaded(core, p) || policy.mode(p.x, p.y, undefined, player) === "deny" ||
      !mountArea(core.AreaManager?.get(new core.Location(p.x, p.y, 0)))) return false;
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
    const sample={x:p.x+dx,y:p.y+dy,z:0},height=ceiling?.top(sample);
    if(!loaded(core,sample)||height===null||height>=MAX_FLIGHT_OBSTACLE_HEIGHT)return false;
  }
  return true;
}
function canStep(core, from, to, player, open = p => openAir(core, p, player)) {
  if (from.z !== 0 || to.z !== 0 || distance(from, to) !== 1) return false;
  const positions = [from, to];
  if (from.x !== to.x && from.y !== to.y) positions.push({ x:from.x,y:to.y },{ x:to.x,y:from.y });
  return positions.every(open);
}

/** Every edge is checked both during planning and again while travelling. */
function flightSearch(core, start, end, player, options) {
  // Neighbouring steps share most of their tiles, so check each tile once per search.
  const tiles = new Map();
  const open = p => {
    const key = p.x * 16384 + p.y;
    if (!tiles.has(key)) tiles.set(key, openAir(core, p, player));
    return tiles.get(key);
  };
  const stop = options ? undefined : navigation.stopDistance(end, open);
  return { stop, ...navigation.createSearch(start, end, (from, to) => canStep(core, from, to, player, open),
    { limit: FLIGHT_SEARCH_LIMIT, accept: p => distance(p, end) <= stop, ...options }) };
}

function catalog() { return MOUNTS.map(({palette,whistle,shadowFaces,walkBounds,jumpBounds,...m})=>({ ...m, ...(whistle ? { whistleItemId: whistle.itemId } : {}) })); }
let catalogueRevision=0;
function sendCatalog(api,player){
  const mounts=catalog(),data={type:'catalog',mounts,ready:ready&&mounts.length>0};
  const json=JSON.stringify(data);
  if(Buffer.byteLength(json)<14000){send(api,player,data);return;}
  const revision=++catalogueRevision;
  const parts=[];
  let rows=[],size=2;
  for(const mount of mounts){
    const bytes=Buffer.byteLength(JSON.stringify(mount));
    if(bytes>12998){
      // One mount with long animation tracks can exceed a packet on its own.
      const encoded=Buffer.from(json).toString('base64'),count=Math.ceil(encoded.length/12000);
      for(let part=0;part<count;part++){
        send(api,player,{type:'catalog-fragment',revision,count,part,ready:data.ready,bytes:encoded.slice(part*12000,(part+1)*12000)});
      }
      return;
    }
    if(size+bytes+(rows.length?1:0)>13000){parts.push(rows);rows=[];size=2;}
    size+=bytes+(rows.length?1:0);
    rows.push(mount);
  }
  if(rows.length)parts.push(rows);
  for(let part=0;part<parts.length;part++)send(api,player,{type:'catalog-part',revision,count:parts.length,part,mounts:parts[part],ready:data.ready});
}
function snapshot(player, state) {
  const action=state.fall??state.arrival??state.landing??state.boarding,phase=action?.phase??"flight";
  const jumpProgress = state.cinematicBurrow ?? (state.groundEdge?.jumpHeight ? state.groundEdge.progress : undefined);
  return { index: player.getIndex(), mount: state.mount.id, riding: state.riding&&(phase==="flight"||phase==="lower"),
    shadowElevation:state.grounded?0:Math.min(Math.max(0,state.elevation-4),ceiling?.top(state.expected??tile(player.getLocation()))??0),npcIndex:state.fall ? -1 : state.follower?.getIndex?.()??-1,bodyX:state.follower?.getLocation?.().getX()*128+64,bodyY:state.follower?.getLocation?.().getY()*128+64,
    x:phase==="approach"?action.side.x*128+64:state.x, y:phase==="approach"?action.side.y*128+64:state.y,
    boardingToken:state.boarding?.token,z:0,elevation:state.elevation,rotation:state.rotation,bodyRotation:action?.rotation??state.rotation,moving:state.cinematicMoving||isMoving(state),phase,progress:action?.progress??1,
    ...((state.grounded || state.boarding) && !isGround(state.mount) ? { grounded: true } : {}),
    ...(state.takingOff && phase === "flight" ? { takingOff: true, takeoffProgress: state.takeoffProgress ?? 0 } : {}),
    ...(jumpProgress !== undefined ? { jumpProgress } : {}),
    ...(state.cinematicBurrow !== undefined || state.groundEdge?.burrowing ? { burrowing: true } : {}),
    ...(state.departure ? { departure: true } : {}),
    ...(state.arrival ? { arrival: true, arrivalToken: state.arrival.token } : {}) };
}
function publish(api, player, now = performance.now()) {
  const origin = tile(player.getLocation());
  const own = states.get(player), area = player.getPrivateArea(), candidates = [];
  const selected = own?.mount.id ?? player.getAttribute(SELECTED_ATTRIBUTE);
  const data = { type: "state", sampleTime: Math.round(now), selected: MOUNTS.some(m => m.id === selected) ? selected : MOUNTS[0]?.id ?? "",
    following: followJourney.mode(own?.follower), actors: [], companions: [] };
  for (const [rider, state] of states) {
    if (state.inTransit || (!state.riding && !state.boarding && !state.fall)) continue;
    const p = tile(rider.getLocation());
    const range = distance(origin, p);
    if (p.z !== origin.z || range > 32 || rider.getPrivateArea() !== area || !publicWorld(api, rider)) continue;
    candidates.push({ row: snapshot(rider, state), range: rider === player ? -1 : range, list: data.actors, limit: 64 });
  }
  const follower = own?.follower?.getIndex?.();
  for (const row of [...travel.companionPresentations(origin), ...followJourney.presentations(origin)]) {
    const range = distance(origin, { x: Math.floor(row.x / 128), y: Math.floor(row.y / 128) });
    candidates.push({ row, range: row.index === follower ? -1 : range, list: data.companions, limit: 32 });
  }
  candidates.sort((a, b) => a.range - b.range || a.row.index - b.row.index);
  let bytes = Buffer.byteLength(JSON.stringify({ channel: CHANNEL, data }));
  for (const { row, list, limit } of candidates) {
    if (list.length >= limit) continue;
    const size = Buffer.byteLength(JSON.stringify(row)) + (list.length ? 1 : 0);
    if (bytes + size > MAX_STATE_BYTES) continue;
    list.push(row);
    bytes += size;
  }
  send(api, player, data);
}
function removeFollower(api, state) {
  if (!state?.follower) return;
  followJourney.cancel(state.follower);
  travel.cancelCompanion(state.follower);
  api.removeNpc(state.follower);
  state.follower = null;
  const player = state.owner;
  if (player) syncNativeFollower(player, currentPet(api, player));
}
function syncNativeFollower(player,npc){const index=npc?.isRegistered?.()?npc.getIndex?.()??-1:-1;player.getPacketSender().sendConfig?.(FOLLOWER_NPC_VARP,index>0?((npc.getId?.()??0)<<16)|index:-1);}
function currentPet(api, player) {
  const request = { player, pet: null };
  api.emitCustomEvent?.("pets:current", request);
  return request.pet;
}
function answerFollower(request) {
  const follower = states.get(request.player)?.follower;
  if (!request.pet && follower?.isRegistered()) request.pet = follower;
}
/**
 * Works on `steps` in the riders' shared search time, in place of this player's earlier plan. `done` gets the result.
 * Most plans are done when this returns. Returns whether this one still needs time.
 */
function startPlan(player, kind, steps, done = () => {}) {
  const job = { rider: player, kind, readyAt: -Infinity, usable: () => plans.get(player) === job && player.isRegistered(),
    advance: inTurns(steps, (result, at) => {
      if (plans.get(player) === job) plans.delete(player);
      done(result, at);
    }) };
  plans.set(player, job);
  searches.add(job, performance.now());
  return plans.get(player) === job;
}
function planning(player, kind) { return plans.get(player)?.kind === kind; }

function* follow(api, player, state) {
  if (state.riding || state.boarding || state.follower?.isRegistered() || !publicWorld(api, player)
    || currentPet(api, player)?.isRegistered?.()) return;
  const p = tile(player.getLocation());
  // On open ground it comes back where its owner stands. Only a search for another place can be out of date by its end.
  const here = groundQuery(state, false).canLeave(p, 0);
  const destination = here ? { ...p, rotation: 0 } : yield* summonTile(p, state.mount, state.travelGround, player);
  if (!destination || states.get(player) !== state || !publicWorld(api, player) || currentPet(api, player)?.isRegistered?.() ||
      !here && !companionFits(state, destination)) return;
  const npc = api.spawnNpc({ id: state.mount.groundId, ...destination, wanderRadius: 0, owner: player });
  if (!npc) return;
  npc.setPet(true);npc.setMovementSteps?.(2);
  faceCompanion(api.core, npc, destination.rotation);
  state.follower = npc;
  syncNativeFollower(player,npc);
}
function companionHeadings(rotation) {
  const turn = Math.round(rotation / 256);
  return [0, 1, -1, 2, -2, 3, -3, 4].map(offset => ((turn + offset) * 256) & 2047);
}

function faceCompanion(core, npc, rotation) {
  const angle = rotation * Math.PI / 1024;
  const direction = core.Direction?.fromDeltas(-Math.round(Math.sin(angle)), -Math.round(Math.cos(angle)));
  if (direction) npc.setDirection?.(direction);
}

/** Whether a companion still has room at this place, close to its owner. */
function companionFits(state, place) {
  const owner = tile(state.owner.getLocation()), query = groundQuery(state, false);
  return place.z === owner.z && distance(place, owner) <= COMPANION_PLACEMENT_RADIUS &&
    query.stand(place, place.rotation) && query.clearsBody(place, owner, place.rotation, 0);
}

function* summonTile(p, mount, permission, player) {
  const space = ground.query(mount, { rider: false, permission, player });
  // Keep the usual beside-player spawn first, then try the other nearby tiles.
  const offsets = DIRECTIONS.map(([x, y]) => [x * 2, y * 2]);
  for (let radius = 1; radius <= COMPANION_PLACEMENT_RADIUS; radius++) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dy = -radius; dy <= radius; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius ||
            radius === 2 && (!dx || !dy || Math.abs(dx) === Math.abs(dy))) continue;
        offsets.push([dx, dy]);
      }
    }
  }
  const headings = companionHeadings(0);
  let standing;
  for (const [dx, dy] of offsets) {
    yield;
    const anchor = { x: p.x + dx, y: p.y + dy, z: p.z };
    for (const rotation of headings) {
      if (!space.stand(anchor, rotation) || !space.clearsBody(anchor, p, rotation, 0)) continue;
      const placement = { ...anchor, rotation };
      if (space.canLeave(anchor, rotation)) return placement;
      standing ??= placement;
    }
  }
  return standing;
}

function runsOnCall(mount) {
  return isGround(mount) && mount.whistle?.travelStyle !== "burrow";
}

function* groundCallPath(state, destination) {
  const player = state.owner;
  const offscreenDistance = (player.getNpcViewDistance?.() ?? 15) + 1;
  const corridor = yield* travel.planGroundCompanion(destination, tile(player.getLocation()), destination.rotation, true,
    groundQuery(state, false), offscreenDistance);
  return corridor?.path;
}

function walkFollower(api, npc, path) {
  const queue = npc.getMovementQueue();
  queue.reset();
  for (const step of path?.slice(0, 2) ?? []) queue.addCheckpoint(new api.core.Location(step.x, step.y, step.z));
  return !!path?.length;
}

/** Returns whether the companion is on its way, or nothing if it has moved meanwhile. */
function* routeFollower(api, state, from, owner, called) {
  if (distance(owner, from) <= 2) return true;
  const npc = state.follower;
  const search = yield groundQuery(state, false).plan({ ...from, rotation: facingRotation(npc) }, owner, {
    accept: p => distance(p, owner) <= 2,
    walkOnly: true,
    limit: 120,
  });
  if (!npc.isRegistered() || !same(tile(npc.getLocation()), from)) return undefined;
  const path = search?.path();
  const closest = path?.at(-1) ?? from;
  const catchUpDistance = isGround(state.mount) ? COMPANION_BURROW_FOLLOW_DISTANCE : COMPANION_AIR_FOLLOW_DISTANCE;
  if (distance(from, owner) > catchUpDistance && distance(closest, owner) > 2) {
    const started = yield* startFollowerJourney(api, state, from);
    if (started !== false) return started;
  }
  if (called && distance(closest, owner) > COMPANION_PLACEMENT_RADIUS) return false;
  return walkFollower(api, npc, path);
}

function* returnFollower(api, player, state, called = false) {
  const { follower, mount, travelGround } = state;
  // The player and the companion can move, or the companion leave, while the way takes several turns.
  while (states.get(player) === state && follower.isRegistered() && publicWorld(api, player, travelGround)) {
    const result = yield* bringFollower(api, player, state, called);
    if (result !== undefined) return result;
  }
  return false;
}

function* bringFollower(api, player, state, called) {
  const { follower, mount, travelGround } = state;
  const owner = tile(player.getLocation());
  const from = tile(follower.getLocation());
  const name = mount.name.toLowerCase();
  if (followJourney.mode(follower)) return true;
  if (from.z === owner.z && (distance(from, owner) <= COMPANION_FOLLOW_RANGE || !called && canSustainFollow(mount))) {
    const close = distance(from, owner) <= 2;
    const reachable = yield* routeFollower(api, state, from, owner, called);
    if (reachable === undefined) return undefined;
    if (!called || reachable) {
      if (called) tell(player, close ? `Your ${name} is already nearby.` : `You call your ${name} over.`);
      return reachable;
    }
  }
  const destination = yield* summonTile(owner, mount, travelGround, player);
  if (!same(tile(follower.getLocation()), from)) return undefined;
  if (!destination) {
    if (called) tell(player, `Find clear ground before calling your ${name} back.`);
    return false;
  }
  const path = runsOnCall(mount) ? yield* groundCallPath(state, destination) : undefined;
  if (states.get(player) !== state || !follower.isRegistered() || !same(tile(follower.getLocation()), from) ||
      !companionFits(state, destination)) return undefined;
  if (runsOnCall(mount)) {
    const start = path?.[0] ?? destination;
    follower.telejump(new api.core.Location(start.x, start.y, start.z));
    faceCompanion(api.core, follower, start.rotation);
    walkFollower(api, follower, path?.slice(1));
  } else if (!(yield* stageCompanion(api, player, state, true, destination))) {
    follower.getMovementQueue().reset();
    follower.telejump(new api.core.Location(destination.x, destination.y, destination.z));
    faceCompanion(api.core, follower, destination.rotation);
  }
  if (called) tell(player, `You call your ${name} back to you.`);
  return true;
}

/** The mount this player can call now. If there is none, the player is told why. */
function callable(api, player, id) {
  const chosen=MOUNTS.find(m=>m.id===id);if(!chosen){tell(player,'That mount is unavailable.');return null;}
  const previous=states.get(player);
  if(previous?.riding||previous?.boarding||previous?.landing || travel.isCompanionStaged(previous?.follower) ||
      followJourney.mode(previous?.follower) && previous.mount !== chosen){tell(player,'Land before calling another mount.');return null;}
  const reason=refusal(api,player,true);if(reason){tell(player,reason);return null;}
  return publicWorld(api, player, previous?.mount === chosen ? previous.travelGround ?? null : null) ? chosen : null;
}

/** Returns false if the mount can't be called. The player gets a message once it is on its way. */
function summon(api, player, id) {
  if (!callable(api, player, id)) return false;
  const kind = `call:${id}`;
  if (planning(player, kind) || followJourney.mode(states.get(player)?.follower)) return true;
  let result;
  return startPlan(player, kind, callSteps(api, player, id), called => { result = called; }) || result === true;
}

function* callSteps(api, player, id) {
  let result, first = true;
  while (result === undefined) {
    // The first check was a moment ago, in the click that asked for this.
    const chosen = first ? MOUNTS.find(mount => mount.id === id) : callable(api, player, id);
    if (!chosen) return false;
    first = false;
    result = yield* callMount(api, player, chosen);
  }
  return result;
}

/** Returns whether the mount is on its way, or nothing if the player has moved meanwhile. */
function* callMount(api, player, chosen) {
  const previous=states.get(player),p=tile(player.getLocation());
  const permission = previous?.mount === chosen ? previous.travelGround : undefined;
  if (previous?.mount === chosen && previous.follower?.isRegistered()) return yield* returnFollower(api, player, previous, true);
  const destination=yield* summonTile(p,chosen,permission,player);
  if(!destination){tell(player,'There is not enough clear ground to call your mount.');return false;}
  const state = { owner: player, mount: chosen, riding: false, path: [], x: p.x * 128 + 64,
    y: p.y * 128 + 64, elevation: 0, rotation: 0, travelGround: permission };
  const running = runsOnCall(chosen);
  const approach = running ? yield* groundCallPath(state, destination) : undefined;
  if (states.get(player) !== previous || !companionFits(state, destination)) return undefined;
  if (!MOUNTS.includes(chosen) || !callable(api, player, chosen.id)) return false;
  const start = approach?.[0] ?? destination;
  const follower=api.spawnNpc({id:chosen.groundId,...start,wanderRadius:0,owner:player});
  if(!follower){tell(player,'Your mount could not be called.');return false;}
  removeFollower(api,previous);
  follower.setPet(true);follower.setMovementSteps?.(2);
  faceCompanion(api.core, follower, start.rotation);
  state.follower = follower;
  states.set(player, state);
  syncNativeFollower(player,follower);
  if (running) walkFollower(api, follower, approach?.slice(1));
  else yield* stageCompanion(api, player, state, true);
  player.setAttribute(SELECTED_ATTRIBUTE,chosen.id);tell(player,`You call your ${chosen.name.toLowerCase()}. Choose Ride to climb aboard.`);return true;
}
function dismount(api, player, follower = true) {
  const state = states.get(player);
  if (!state) return true;
  if (state.boarding) cancelBoarding(api, player, state);
  if(state.landing){releaseBoarding(player,state.landing);state.landing=null;}
  if (state.riding && follower) {
    const location = tile(player.getLocation());
    const canLand = state.arrival ? whistleLanding(api.core, location, player) : riderLanding(api.core, location, state);
    if (!canLand) {
      tell(player, state.grounded ? "Find clear ground before dismounting." : "Find open ground with clear sky above it before landing."); return false;
    }
  }
  if (state.riding) {
    state.riding = false;
    if (state.suppressedRetaliation) player.removeFlag?.(NO_RETALIATE);
    state.path = [];
    state.search = undefined;
    state.groundEdge = undefined;
    state.pending = null;
    player.getMovementQueue().setExternalMovement(false);
    player.getMovementQueue().reset();
    player.setDisplayedEquipment(state.equipment ? Object.fromEntries(state.equipment) : null);
    player.performAnimation(api.core.Animation.DEFAULT_RESET_ANIMATION);
    if (!state.arrival) player.setNeedsPlacement(true);
    if(state.follower?.isRegistered()){
      state.follower.setNpcTransformationId?.(state.mount.groundId);
    }
    if(api.core.encodeFinePosition){
      const p=tile(player.getLocation()),packet=api.core.encodeFinePosition({index:player.getIndex(),seq:0,x:p.x*128+64,y:p.y*128+64,
        level:p.z,rotation:state.rotation,active:false,moving:false,running:false,blocked:false});
      for(const viewer of [player,...(player.getLocalPlayers?.()??[])])viewer.getSession().sendClientPacket(packet);
    }
  }
  if (follower) {
    const existing = state.follower?.isRegistered() ? state.follower : null;
    if (existing) {
      existing.getMovementQueue().setBlockMovement(false);
      syncNativeFollower(player, existing);
    } else {
      startPlan(player, "follow", follow(api, player, state));
    }
  } else removeFollower(api, state);
  if (subscribers.has(player)) publish(api, player);
  return true;
}
function landable(core, p) { return loaded(core,p)
  && !(core.RegionManager.getClipping(p.x,p.y,0,null) & core.RegionManager.BLOCKED_MASK)
  && !core.World?.isPlayerBlockingNpcOnTile?.(new core.Location(p.x,p.y,0), 1, null) && ceiling.openSky(p); }
function landingGround(core, p, player) { return publicTile(core, p) && policy.mode(p.x, p.y, undefined, player) !== "deny" && landable(core, p); }
function permittedTraversal(core, p, permission, player) {
  return publicTile(core, p, permission) && policy.mode(p.x, p.y, undefined, player) !== "deny";
}
function walkableGround(core, p, permission, player) {
  if (!publicTile(core, p, permission)) return false;
  const region = core.RegionManager.getRegion(p.x, p.y);
  return region?.isLoaded() && !region.isWater?.(p.x, p.y, p.z) &&
    !(core.RegionManager.getClipping(p.x, p.y, p.z, null) & core.RegionManager.BLOCKED_MASK) &&
    !core.World?.isPlayerBlockingNpcOnTile?.(new core.Location(p.x,p.y,p.z), 1, null);
}
function riderLanding(core, point, state) {
  return state.grounded ? walkableGround(core, point, state.travelGround, state.owner) :
    landingGround(core, point, state.owner);
}
function groundQuery(state, rider = true) {
  return ground.query(state.mount, { rider, permission: state.travelGround, player: state.owner });
}

function canSustainFollow(mount) {
  return !isGround(mount) || mount.whistle?.travelStyle === "burrow";
}

function burrowFollowTile(core, state, p) {
  const region = core.RegionManager.getRegion(p.x, p.y);
  return permittedTraversal(core, p, state.travelGround, state.owner) && region?.isLoaded() === true &&
    !region.isWater?.(p.x, p.y, p.z);
}

function companionFollowStep(core, journey, from, to) {
  if (journey.mode === "air") return canStep(core, from, to, journey.owner);
  if (from.z !== to.z || distance(from, to) !== 1 || !burrowFollowTile(core, journey.state, from) ||
      !burrowFollowTile(core, journey.state, to)) return false;
  return from.x === to.x || from.y === to.y ||
    burrowFollowTile(core, journey.state, { x: from.x, y: to.y, z: from.z }) &&
    burrowFollowTile(core, journey.state, { x: to.x, y: from.y, z: from.z });
}

function* companionPath(core, journey, from, owner) {
  const search = yield navigation.createSearch(from, owner, (a, b) => companionFollowStep(core, journey, a, b), {
    accept: p => distance(p, owner) <= COMPANION_FOLLOW_RADIUS,
    validTile: journey.mode === "burrow" && journey.state.travelGround?.underground ? navigation.groundTile : navigation.valid,
    limit: 1200,
  });
  return search.path();
}

function companionCanLand(core, journey, p, rotation, query = groundQuery(journey.state, false)) {
  const safe = journey.mode === "air" ? landingGround(core, p, journey.owner) : burrowFollowTile(core, journey.state, p);
  return safe && query.stand(p, rotation) && query.clearsBody(p, tile(journey.owner.getLocation()), rotation, 0);
}

function* companionLanding(core, journey, from, owner) {
  const query = groundQuery(journey.state, false);
  const headings = companionHeadings(journey.rotation);
  let anchor, rotation;
  const search = yield navigation.createSearch(from, owner, (a, b) => companionFollowStep(core, journey, a, b), {
    accept(p) {
      if (distance(p, owner) > COMPANION_PLACEMENT_RADIUS) return false;
      rotation = headings.find(heading => companionCanLand(core, journey, p, heading, query));
      if (rotation === undefined) return false;
      anchor = { x: p.x, y: p.y, z: p.z };
      return true;
    },
    candidate: () => false,
    validTile: journey.mode === "burrow" && journey.state.travelGround?.underground ? navigation.groundTile : navigation.valid,
    limit: 1200,
  });
  const path = search.path();
  return path && { anchor, rotation, path };
}

const FOLLOW_RULES = {
  valid: (api, journey) => ready && publicWorld(api, journey.owner) && (journey.mode === "air"
    ? permittedTraversal(api.core, journey.expected, undefined, journey.owner) && loaded(api.core, journey.expected)
    : burrowFollowTile(api.core, journey.state, journey.expected)),
  canStep: companionFollowStep,
  route(api, journey, from, owner, done) {
    startPlan(journey.owner, "follow", companionPath(api.core, journey, from, owner), done);
  },
  findLanding(api, journey, from, owner, done) {
    startPlan(journey.owner, "land", companionLanding(api.core, journey, from, owner), done);
  },
  canLand: companionCanLand, clearance: flightClearance, remove: removeFollower,
};

/** Returns whether the companion has set off, or nothing if it has moved meanwhile. */
function* startFollowerJourney(api, state, from) {
  const { owner, follower, mount } = state;
  if (!canSustainFollow(mount) || travel.isCompanionStaged(follower)) return false;
  const target = tile(owner.getLocation()), now = performance.now(), prior = state.followAttempt;
  if (prior && now < prior.retryAt && same(from, prior.from) && same(target, prior.target)) return false;
  state.followAttempt = { from, target, retryAt: now + COMPANION_JOURNEY_RETRY_TIME };
  const mode = isGround(mount) ? "burrow" : "air", rotation = facingRotation(follower);
  const supported = mode === "air" ? landingGround(api.core, from, owner) : burrowFollowTile(api.core, state, from);
  if (!supported || !groundQuery(state, false).stand(from, rotation)) return false;
  const path = yield* companionPath(api.core, { state, owner, mode }, from, target);
  if (!follower.isRegistered() || !same(tile(follower.getLocation()), from)) return undefined;
  if (!path?.length) return false;
  const height = mode === "air" ? flightClearance(api.core, from, mount)
    : -Math.min(4096, Math.max(256, (mount.jumpBounds?.height ?? mount.walkBounds?.height ?? 0) + 32));
  if (!followJourney.start(api, state, mode, rotation, height, performance.now())) return false;
  state.followAttempt = undefined;
  const action = mode === "air" ? "follows overhead. Use its whistle to land it." : "follows underground. Use its whistle to bring it up.";
  tell(owner, `Your ${mount.name.toLowerCase()} can't reach you on foot and ${action}`);
  return true;
}

function followerMode(player) {
  return followJourney.mode(states.get(player)?.follower);
}

function landFollower(api, player) {
  const state = states.get(player);
  let refused = false;
  const answer = landing => {
    if (landing) return;
    refused = true;
    tell(player, "Your mount needs a clear, reachable spot nearby to return to the ground.");
  };
  if (state && publicWorld(api, player)) followJourney.requestLanding(api, state, FOLLOW_RULES, answer);
  else answer(false);
  return !refused;
}

function whistleLanding(core, destination, player) {
  const { x, y, z } = destination;
  if (!ready || !navigation.valid(destination) || !mountArea(core.AreaManager?.get(new core.Location(x, y, z)))) return false;
  // Shipped teleports may land at reviewed walking tiles inside flight exclusions.
  // Only explicitly approved zones at the exact coordinates are ignored; all other restrictions still apply.
  const ignoredZones = REVIEWED_LANDING_ZONES.get(`${x},${y},${z}`);
  return policy.mode(x, y, ignoredZones, player) !== 'deny' && landable(core, destination);
}
function startFlight(api, player, id, rotation = 0, initialElevation, started = performance.now(), departure = false) {
  const chosen = MOUNTS.find(m => m.id === id || m.name.toLowerCase() === id.toLowerCase());
  if (!chosen) { tell(player, "Unknown mount."); return false; }
  return startRide(api, player, chosen, rotation, initialElevation, started, { departure, grounded: isGround(chosen) });
}

function startRide(api, player, chosen, rotation, initialElevation, started, { departure, grounded }) {
  const reason = refusal(api, player, grounded);
  if (reason) { tell(player, reason); return false; }
  const permission = states.get(player)?.travelGround;
  if (grounded && !ground.query(chosen, { permission, player }).stand(tile(player.getLocation()), rotation)) {
    tell(player, "There isn't enough room for your mount here."); return false;
  }
  if (!subscribers.has(player)) { tell(player, "Your client does not support mount presentation."); return false; }
  return enterRide(api, player, chosen, rotation, initialElevation, started, { departure, grounded, permission });
}

function enterRide(api, player, chosen, rotation, initialElevation, started, { departure, arrival, grounded = false, permission }) {
  const previous = states.get(player);
  plans.delete(player);
  if (previous?.riding) dismount(api, player, false);
  const npcId = grounded ? chosen.groundRideId ?? chosen.npcId : chosen.npcId;
  const creature=previous?.follower?.isRegistered()?previous.follower:api.spawnNpc({id:npcId,...tile(player.getLocation()),wanderRadius:0,owner:player});
  if(!creature){tell(player,'Your mount could not be called.');return false;}
  creature.setPet(true);creature.setMovementSteps?.(2);creature.setNpcTransformationId?.(npcId);creature.setFollowing(null);creature.setMobileInteraction(null);creature.getMovementQueue().reset();creature.getMovementQueue().setBlockMovement(true);
  api.emitCustomEvent?.("player:world-input",{player,packet:{type:"interaction_stop"},handled:false});
  const p = tile(player.getLocation());
  const state = { owner:player,mount: chosen, riding: true, grounded, path: [], x: p.x * 128 + 64, y: p.y * 128 + 64,
    expected: p, lastLanding: p, landingHistory: [], launchLanding: p, elevation: initialElevation ?? chosen.flightHeight, rotation, at: started, lastClick: -Infinity, lastSearch: -Infinity, riseAfter:initialElevation===0?started+FLIGHT_TAKEOFF_DELAY:0, takingOff:initialElevation===0,
    equipment: player.getDisplayedEquipment(), follower: creature, departure, arrival, travelGround: permission };
  if (grounded) {
    state.elevation = 0;
    state.takingOff = false;
  }
  if (arrival) {
    state.x = arrival.from.x * 128 + 64;
    state.y = arrival.from.y * 128 + 64;
  }
  player.getMovementQueue().reset();
  player.getMovementQueue().walkToReset();
  if (!arrival) player.getCombat().reset();
  player.setFollowing(null);
  player.setMobileInteraction(null);
  player.closeInterruptibleInterfaces();
  player.performAnimation(api.core.Animation.DEFAULT_RESET_ANIMATION);
  // Mount presentation supplies the sitting pose. Keep the native idle ready
  // for the frame where presentation releases the rider after dismounting.
  player.setDisplayedEquipment({ [api.core.Equipment.WEAPON_SLOT]: -1, [api.core.Equipment.SHIELD_SLOT]: -1 });
  player.setAttribute(SELECTED_ATTRIBUTE, chosen.id);
  // A retaliation queues pursuit before the next attack-permission check.
  state.suppressedRetaliation = !player.hasFlag?.(NO_RETALIATE);
  if (state.suppressedRetaliation) player.setFlag?.(NO_RETALIATE);
  states.set(player, state);
  syncNativeFollower(player,creature);
  if (!departure && !arrival) {
    tell(player, `You mount your ${chosen.name.toLowerCase()}. Click your mount to dismount.`);
  }
  publish(api, player);
  return true;
}

// Boarding uses ordinary ground clipping even inside reviewed flight areas. A climb
// must never become a way through a locked wall, fence or door.
function groundStep(core, from, to, grounded = false, permission, player) {
  const clear = point => grounded ? walkableGround(core, point, permission, player) : landingGround(core, point, player);
  if (distance(from,to)!==1 || !clear(from) || !clear(to)) return false;
  if (from.x!==to.x && from.y!==to.y && (!clear({x:from.x,y:to.y,z:0})
    || !clear({x:to.x,y:from.y,z:0}))) return false;
  if(!core.RegionManager.canMove(from.x,from.y,to.x,to.y,0,1,1,null))return false;
  return true;
}
function flightCorridor(core, origin, mount, rotation, player, options) {
  return travel.planCorridor(core, origin, mount, rotation,
    (core, from, to) => groundStep(core, from, to, false, undefined, player),
    (core, from, to) => canStep(core, from, to, player), clearance, options);
}
function destinationFit(core, mount, destination, player, preferred = 0) {
  const digging = mount.whistle.travelStyle === "burrow";
  const permission = digging ? { ...destination, underground: true } : undefined;
  const stand = ground.query(mount, { permission, player }).stand;
  if (digging) {
    if (!ready || !permittedTraversal(core, destination, permission, player)) return null;
    const heading = burrow.emergenceHeading(core, destination, preferred, stand);
    return heading === null ? null : { heading, permission };
  }
  if (!whistleLanding(core, destination, player)) return null;
  const facing = Math.round(preferred / 256);
  const headings = [preferred, ...[0, 1, -1, 2, -2, 3, -3, 4].map(step => ((facing + step) * 256) & 2047)];
  const heading = headings.find(rotation => stand(destination, rotation));
  return heading === undefined ? null : { heading, permission };
}

function whistleTravel(api, player, chosen, destination, recheck, teleport) {
  const now = performance.now();
  if (!travel.fadeAvailable(player) || !subscribers.has(player)) {
    tell(player, "You can't start a mount teleport right now.");
    return;
  }
  if (inCombat(player)) {
    tell(player, "You can't travel by mount during combat.");
    return;
  }
  const previous = states.get(player);
  if (previous?.riding && previous.mount !== chosen) return;
  if (!previous?.riding) mount(api, player, chosen.id);
  else if (previous.grounded) stopJourney(player, previous);
  else {
    previous.pending = null;
    setJourney(previous, [], now);
  }
  const rider = states.get(player);
  if (!planning(player, "board") && (rider?.mount !== chosen || !rider.riding && !rider.boarding)) return;
  const burrowing = chosen.whistle.travelStyle === "burrow";
  travel.begin(api, player, { destination, mount: chosen, teleport, recheck, now, burrowing,
    dismiss: parkWhistleRider,
    abortTransit: () => {
      const state = states.get(player);
      if (state?.inTransit) removeMount(api, player);
    },
    prepareDeparture: at => {
      if (planning(player, "board")) return undefined;
      const state = states.get(player);
      if (state?.mount !== chosen || !state.follower?.isRegistered()) return null;
      if (state.boarding || player.isNeedsPlacement() || isMoving(state) || state.takingOff) return undefined;
      if (!state.riding || !publicWorld(api, player) || !same(tile(player.getLocation()), state.expected)) return null;
      if (inCombat(player)) return null;
      if (!recheck()) return null;
      const origin = state.expected;
      const stationary = isGround(chosen) || state.grounded && policy.mode(origin.x, origin.y, undefined, player) === "deny";
      const corridor = burrowing || stationary
        ? { path: [], rotation: state.rotation, height: 0, high: 0, burrowing, stationary: !burrowing }
        : (!state.grounded || landingGround(api.core, origin, player)) &&
          flightCorridor(api.core, origin, chosen, state.rotation, player, { airborne: !state.grounded });
      if (!corridor) {
        tell(player, "Find open sky before starting the flight.");
        return null;
      }
      stopJourney(player, state);
      state.departure = true;
      if (!stationary && !burrowing) {
        state.grounded = false;
        state.travelGround = undefined;
        state.follower.setNpcTransformationId?.(chosen.npcId);
        state.riseAfter = at;
      }
      return { origin, corridor, state };
    }
  });
}

function parkWhistleRider(api, player, trip) {
  const state = states.get(player);
  if (!state?.riding) return;
  state.inTransit = true;
  state.transitDestination = trip.destination;
  state.departure = undefined;
  state.cinematicBurrow = undefined;
  state.cinematicMoving = false;
  player.getMovementQueue().setExternalMovement(false);
  publish(api, player);
}

function guardWhistleArrival(api, { player, previous, location }) {
  const state = states.get(player);
  if (!state?.inTransit || !state.transitDestination || !same(tile(location), state.transitDestination) ||
      !same(tile(player.getLocation()), state.transitDestination)) return;
  if (destinationFit(api.core, state.mount, state.transitDestination, player, state.rotation)) return;
  // The core teleport arrives on a later game tick. Recheck before the new tile reaches the client.
  const origin = tile(previous), core = api.core;
  const fallback = riderLanding(core, origin, state) ? origin : recordedLanding(core, state) ?? origin;
  player.setLocation(new core.Location(fallback.x, fallback.y, fallback.z));
  tell(player, "That mount whistle destination is unavailable.");
}

function startWhistleArrival(api, player, mount, destination, requested, now, token) {
  const heading = requested.rotation ?? requested.heading;
  const state = states.get(player);
  if (!MOUNTS.includes(mount) || !subscribers.has(player) || !state?.inTransit || state.mount !== mount ||
      !state.follower?.isRegistered() || !same(tile(player.getLocation()), destination)) return null;
  const fit = destinationFit(api.core, mount, destination, player, heading);
  if (!fit || !publicWorld(api, player, fit.permission)) return null;
  const digging = mount.whistle.travelStyle === "burrow", stationary = isGround(mount) && !digging;
  let plan;
  if (digging || stationary) {
    plan = { path: [], rotation: fit.heading, high: 0, height: 0, burrowing: digging, stationary };
  } else {
    const core = api.core;
    const reverse = (fit.heading + 1024) & 2047;
    const planned = flightCorridor(core, destination, mount, reverse, player, { verticalOnly: !landingGround(core, destination, player) });
    // A horizontal approach must also fit the mount's grounded heading at touchdown.
    plan = planned && ground.query(mount, { permission: fit.permission, player }).stand(destination, (planned.rotation + 1024) & 2047)
      ? planned : flightCorridor(core, destination, mount, reverse, player, { verticalOnly: true });
    if (!plan) return null;
    plan.rotation = (plan.rotation + 1024) & 2047;
  }
  const from = plan.path.at(-1) ?? destination;
  Object.assign(state, {
    inTransit: false, transitDestination: undefined, grounded: isGround(mount), travelGround: fit.permission,
    expected: destination, lastLanding: destination, launchLanding: destination, landingHistory: [],
    x: from.x * 128 + 64, y: from.y * 128 + 64, elevation: plan.high, rotation: plan.rotation,
    arrival: { token, phase: "lower", progress: 0, rotation: plan.rotation, from },
    cinematicMoving: false,
  });
  if (digging) travel.stageBurrowArrival(state);
  if (!isGround(mount)) state.follower.setNpcTransformationId?.(mount.npcId);
  state.follower.telejump(new api.core.Location(destination.x, destination.y, destination.z));
  syncNativeFollower(player, state.follower);
  publish(api, player);
  return { state, plan };
}

function finishWhistleArrival(api, player, keepRider) {
  const state = states.get(player);
  if (!state) return;
  const arrival = state.arrival;
  state.arrival = undefined;
  state.cinematicBurrow = undefined;
  state.cinematicMoving = false;
  if (!keepRider || !arrival) {
    removeMount(api, player);
    return;
  }
  const p = tile(player.getLocation());
  state.x = p.x * 128 + 64;
  state.y = p.y * 128 + 64;
  state.at = performance.now();
  touchDown(api, player, state, { anchor: p, stayMounted: true }, state.at);
}
function boardingClear(core, board, mount, grounded, player) {
  const { permission } = board;
  if (grounded && (!walkableGround(core, board.side, permission, player) ||
      !ground.query(mount, { permission, player }).stand(board.anchor, board.rotation ?? 0))) return false;
  let from=board.side;
  while(!same(from,board.anchor)) {
    const next={x:from.x+Math.sign(board.anchor.x-from.x),y:from.y+Math.sign(board.anchor.y-from.y),z:0};
    if(!groundStep(core,from,next,grounded,permission,player))return false;
    from=next;
  }
  if(mount){
    // Rider offsets must not carry the boarding presentation through a wall or exclusion.
    const offset=(board.plan??boardingPlan(mount,board.rotation??0)).seat;
    const target={x:board.anchor.x*128+64+offset.x,y:board.anchor.y*128+64+offset.z};
    const sx=board.side.x*128+64,sy=board.side.y*128+64,count=Math.max(1,Math.ceil(Math.max(Math.abs(target.x-sx),Math.abs(target.y-sy))/32));
    let previous=board.side;
    for(let i=1;i<=count;i++){
      const next={x:Math.floor((sx+(target.x-sx)*i/count)/128),y:Math.floor((sy+(target.y-sy)*i/count)/128),z:0};
      if(!same(previous,next)&&!groundStep(core,previous,next,grounded,permission,player))return false;
      previous=next;
    }
  }
  return true;
}
function releaseBoarding(player,board) {
  const queue=player.getMovementQueue();
  if(board.lockGeneration!==undefined && queue.getBlockMovementGeneration()===board.lockGeneration)queue.setBlockMovement(false);
}
function cancelBoarding(api,player,state) {
  const board=state.boarding;if(!board)return;
  releaseBoarding(player,board);state.boarding=null;state.elevation=0;
  player.getMovementQueue().reset();
  player.performAnimation(api.core.Animation.DEFAULT_RESET_ANIMATION);
  if(board.phase!=="approach")player.setNeedsPlacement(true);
  if(state.follower?.isRegistered()) {
    state.follower.getMovementQueue().setBlockMovement(false);
  }
  publish(api,player);
}
function facingRotation(npc) {
  let direction=npc?.getFacingDirection?.();
  if(!direction?.getX()&&!direction?.getY())direction=npc?.getFace?.()?.getDirection?.();
  return direction ? Math.round(Math.atan2(-direction.getX(),-direction.getY())*1024/Math.PI)&2047 : 0;
}
/** What this player needs to climb aboard now. If they can't, they are told why. */
function boardable(api,player,id) {
  const chosen=MOUNTS.find(m=>m.id===id||m.name.toLowerCase()===id.toLowerCase());
  if(!chosen){tell(player,"Unknown mount.");return;}
  const plan=boardingPlan(chosen);
  if(!plan.valid){tell(player,plan.error);return;}
  const previous=states.get(player);
  const existing=previous?.mount===chosen&&previous.follower?.isRegistered()?previous.follower:null;
  const permission = previous?.mount === chosen ? previous.travelGround : undefined;
  if (!publicWorld(api, player, permission ?? null)) {
    if (inCastleWars(player.getArea())) tell(player, CASTLE_WARS_REFUSAL);
    return;
  }
  if (followJourney.mode(existing)) {tell(player,"Bring your mount back to the ground before riding it.");return;}
  if (followJourney.mode(previous?.follower)) {tell(player,"Land your other mount before riding this one.");return;}
  if(previous?.boarding||previous?.landing || travel.isCompanionStaged(existing))return;
  const reason=refusal(api,player,true);
  if(reason){tell(player,reason);return;}
  if(!subscribers.has(player)){tell(player,"Your client does not support mount presentation.");return;}
  if(previous?.riding){tell(player,`${previous.grounded ? "Dismount" : "Land"} before mounting again.`);return;}
  return {chosen,existing,permission,previous,p:tile(player.getLocation()),at:existing&&tile(existing.getLocation())};
}
/** The nearest side of the mount that the player can walk to, or nothing. */
function* findBoard(core,player,{chosen,existing,permission,p}) {
  const offset=chosen.approachSide==="right"?[1,0]:chosen.approachSide==="rear"?[0,1]:[-1,0];
  const candidates=[];
  if(existing)candidates.push(tile(existing.getLocation()));
  if(!existing)for(const [dx,dy] of [[-offset[0]*(chosen.approachDistance+1),-offset[1]*(chosen.approachDistance+1)],...DIRECTIONS.map(([x,y])=>[x*2,y*2])])candidates.push({x:p.x+dx,y:p.y+dy,z:0});
  const sidesAvailable=["left","right","rear","front"],rotation=facingRotation(existing);
  // A search that finds no way has been everywhere the player can walk to, so the others only need to look there.
  let explored;
  for(const anchor of candidates){
    if(distance(p,anchor)>6||!existing&&same(anchor,p))continue;
    const sideTile=side=>{const plan=boardingPlan({...chosen,approachSide:side},rotation);return{x:anchor.x+plan.side.x/128,y:anchor.y+plan.side.z/128,z:0};};
    const sides=[chosen.approachSide,...sidesAvailable.filter(side=>side!==chosen.approachSide).sort((a,b)=>distance(p,sideTile(a))-distance(p,sideTile(b)))];
    for(const side of sides){
      const mount={...chosen,approachSide:side};
      const candidate={anchor,mount,rotation,plan:boardingPlan(mount,rotation),side:sideTile(side),permission};
      yield;
      if(explored&&!explored.visited(candidate.side)||!boardingClear(core,candidate,mount,true,player))continue;
      const search=yield navigation.createSearch(p,candidate.side,(from,to)=>groundStep(core,from,to,true,permission,player),{
        candidate:()=>false,maxDistance:APPROACH_STEPS,limit:Infinity,validTile:permission?.underground ? navigation.groundTile : navigation.valid});
      const walk=search.path();
      if(walk)return {...candidate,walk};
      explored=search;
    }
  }
}
function mount(api,player,id) {
  const ride=boardable(api,player,id);
  if(!ride)return;
  if(!startPlan(player,"board",boardingSteps(api,player,id,ride)))return;
  // A way that takes longer to find starts where the player and the mount are now.
  for(const queue of [player,ride.existing].map(actor=>actor?.getMovementQueue()))queue?.reset();
  player.getMovementQueue().walkToReset();
  player.setFollowing(null);player.setMobileInteraction(null);
}
function* boardingSteps(api,player,id,ride) {
  let board;
  for(;;){
    board=yield* findBoard(api.core,player,ride);
    const now=boardable(api,player,id);
    if(!now)return;
    const unmoved=same(now.p,ride.p)&&now.chosen===ride.chosen&&now.previous===ride.previous&&now.existing===ride.existing&&
      (!now.at||same(now.at,ride.at));
    ride=now;
    if(unmoved)break;
  }
  if(!board){tell(player,"There isn't enough open ground to stand beside your mount.");return;}
  const {chosen,existing,permission,previous,p}=ride;
  const npc=existing??api.spawnNpc({id:chosen.groundId,...board.anchor,wanderRadius:0,owner:player});
  if(!npc){tell(player,"Your mount could not be summoned.");return;}
  api.emitCustomEvent?.("player:world-input",{player,packet:{type:"interaction_stop"},handled:false});
  if(!existing)removeFollower(api,previous);
  const state={owner:player,mount:chosen,riding:false,path:[],x:p.x*128+64,y:p.y*128+64,elevation:0,rotation:0,follower:npc,travelGround:permission};
  states.set(player,state);player.setAttribute(SELECTED_ATTRIBUTE,chosen.id);
  npc.setPet(true);npc.setMovementSteps?.(2);npc.setFollowing(null);npc.setMobileInteraction(null);npc.getMovementQueue().reset();npc.getMovementQueue().setBlockMovement(true);
  syncNativeFollower(player,npc);
  state.boarding={...board,token:++boardingSerial,phase:"approach",progress:0,started:performance.now(),previous:p};
  const queue=player.getMovementQueue();
  queue.reset();queue.walkToReset();player.getCombat().reset();
  player.setFollowing(null);player.setMobileInteraction(null);player.closeInterruptibleInterfaces();
  // Feed the checked route into normal walking so the client sees genuine steps and its usual destination flag.
  queue.setRoute(true);
  for(const step of board.walk)queue.addCheckpoint(new api.core.Location(step.x,step.y,step.z));
  queue.syncDestinationFlagToRoute();
  if(board.walk.length)tell(player,`You walk to the side of your ${chosen.name.toLowerCase()}.`);
  publish(api,player);
}
function tickBoarding(api,player,state,now) {
  const b=state.boarding,p=tile(player.getLocation()),queue=player.getMovementQueue();
  const blocked=b.phase!=="approach" ? queue.getBlockMovementGeneration()!==b.lockGeneration : !queue.getMobility().canMove();
  if(!ready || !publicWorld(api,player) || player.getForceMovement() || player.getCombat().getAttacker() || player.getCombat().getTarget()
    || !state.follower?.isRegistered() || !same(tile(state.follower.getLocation()),b.anchor) || blocked || !boardingClear(api.core,b,b.mount??state.mount,true,player)
    || now-b.started>12000 || (b.phase!=="approach" ? !same(p,b.side) : distance(p,b.previous)>2)) {
    cancelBoarding(api,player,state);return;
  }
  b.previous=p;
  if(b.phase==="approach") {
    if(!same(p,b.side)){b.arrivedAt=undefined;b.walkReady=false;return;}
    // Tile sync arrives before the native client finishes its final walk/run
    // segment. Keep ordinary movement in control for that entire game tick.
    b.arrivedAt??=now;
    if(now-b.arrivedAt+1e-6<600||!b.walkReady)return;
    queue.reset();queue.walkToReset();queue.setBlockMovement(true);b.lockGeneration=queue.getBlockMovementGeneration();
    b.phase="face";b.started=now;player.performAnimation(api.core.Animation.DEFAULT_RESET_ANIMATION);
    b.climbRotation=Math.round(Math.atan2(b.side.x-b.anchor.x,b.side.y-b.anchor.y)*1024/Math.PI)&2047;state.rotation=b.climbRotation;
  }
  const duration=b.phase==="face"?300:b.phase==="walk"?b.plan.walkDuration:b.phase==="settle"?state.mount.settleDuration:state.mount.mountDuration;
  const raw=Math.min(1,Math.max(0,(now-b.started+1e-6)/Math.max(1,duration)));
  b.progress=raw;const pose=b.phase==="face"?{...b.plan.side,y:0}:boardingPosition(b.mount??state.mount,b.phase,raw,b.rotation);
  state.x=b.anchor.x*128+64+pose.x;state.y=b.anchor.y*128+64+pose.z;state.elevation=pose.y;
  if(b.phase==="settle")state.rotation=blendAngle(b.climbRotation,(b.rotation+Math.round(state.mount.riderYaw*2048/360))&2047,raw*raw*(3-2*raw));
  if(raw<1)return;
  if(b.phase==="face"){b.phase=b.plan.walkDuration>0?"walk":"climb";b.started=now;b.progress=0;return;}
  if(b.phase==="walk"){b.phase="climb";b.started=now;b.progress=0;return;}
  if(b.phase==="climb"){b.phase="settle";b.started=now;b.progress=0;return;}
  releaseBoarding(player,b);state.boarding=null;
  player.setLocation(new api.core.Location(b.anchor.x,b.anchor.y,0));
  if(!same(tile(player.getLocation()),b.anchor)){removeFollower(api,state);publish(api,player);return;}
  queue.setExternalMovement(false,true);
  if(!startRide(api,player,state.mount,b.rotation,0,now,{grounded:true})){
    state.boarding=b;
    cancelBoarding(api,player,state);
  }
}

function landingExit(core,anchor,state,rotation=state.rotation,acceptSide=()=>true,stayMounted=false,extraReach=0){
  const profile = state.mount;
  if (!riderLanding(core, anchor, state) ||
    !groundQuery(state).stand(anchor, rotation)) return null;
  if (stayMounted) return { anchor, rotation, mount: profile, stayMounted };
  const sides = [profile.approachSide, ...["left","right","rear","front"].filter(side => side !== profile.approachSide)];
  for (const approachSide of sides) {
    for (let offset = 0; offset <= extraReach; offset++) {
      const mount = { ...profile, approachSide, approachDistance: profile.approachDistance + offset };
      const plan = boardingPlan(mount, rotation);
      const board = { anchor, rotation, side: { x: anchor.x + plan.side.x / 128, y: anchor.y + plan.side.z / 128, z: 0 }, permission: state.travelGround };
      if (acceptSide(board.side) && boardingClear(core, board, mount, state.grounded, state.owner)) return { ...board, mount, plan };
    }
  }
  return null;
}
function beginLanding(api,player,state,exit,now=performance.now()){
  const queue=player.getMovementQueue();queue.reset();queue.walkToReset();queue.setExternalMovement(false);queue.setBlockMovement(true);
  const willTurn = !state.grounded && state.rotation !== exit.rotation;
  state.path=[];state.flightEdge=undefined;state.flightSpeeds=undefined;state.flightSpeed=0;
  state.takingOff = false;
  state.search = undefined;
  state.landing={...exit,phase:"lower",progress:0,started:now,fromElevation:state.elevation,
    fromX:state.x,fromY:state.y,fromRotation:state.rotation,turnDuration:willTurn?FLIGHT_LANDING_TURN_DURATION:0,lockGeneration:queue.getBlockMovementGeneration()};
  publish(api,player);return true;
}
function isMoving(state) {
  return !!state.groundEdge || state.path.length > 0;
}

function committedFlightEdge(state) {
  if (state.flightEdge?.moving) return state.flightEdge;
  const to = state.path[0];
  if (state.grounded || !to || !(state.flightSpeed > 1e-7)) return undefined;
  const from = state.expected;
  return { from, to, heading: flight.heading(to.x - from.x, to.y - from.y), moving: false };
}

/**
 * A search from where the rider can next change course. Without options it is for a click on the ground: it ends as near
 * to that tile as a mount can stop, and `stop` is that distance.
 */
function ridingSearch(core, state, end, options) {
  if (!state.grounded) {
    const start = committedFlightEdge(state)?.to ?? state.expected;
    return { start, ...flightSearch(core, start, end, state.owner, options) };
  }
  const start = state.groundEdge?.to ?? { ...state.expected, rotation: state.rotation }, query = groundQuery(state);
  const stop = options ? undefined : navigation.stopDistance(end, query.fits);
  return { start, stop, ...query.plan(start, end, { limit: GROUND_SEARCH_LIMIT, accept: p => distance(p, end) <= stop, ...options }) };
}

function flightClickSearch(core, state, end) {
  const edge = committedFlightEdge(state);
  if (!edge || !state.flightSpeed) return ridingSearch(core, state, end);
  const requestedHeading = flight.heading(end.x - edge.to.x, end.y - edge.to.y);
  if (same(end, edge.to) || Math.abs(flight.angleDelta(edge.heading, requestedHeading)) < 768) return ridingSearch(core, state, end);

  // Keep enough of the existing checked straight path to brake before a reversal.
  // The following edges still pass the normal flight checks when traversed.
  const prefix = [], stoppingDistance = flight.brakingDistance(state.mount, state.flightSpeed);
  let from = edge.to;
  let available = flight.length(flight.centre(from.x) - state.x, flight.centre(from.y) - state.y);
  for (let i = 1; available < stoppingDistance && i < state.path.length; i++) {
    const to = state.path[i];
    if (flight.heading(to.x - from.x, to.y - from.y) !== edge.heading || !canStep(core, from, to, state.owner)) break;
    prefix.push(to);
    from = to;
    available += 128;
  }
  return { start: from, prefix, ...flightSearch(core, from, end, state.owner) };
}

function canSearch(api, state) {
  const player = state.owner;
  return states.get(player) === state && state.riding && !state.landing && !state.fall && !travel.has(player) &&
    publicWorld(api, player) && same(tile(player.getLocation()), state.expected) &&
    !player.getForceMovement() && player.getMovementQueue().getMobility().canMove();
}
/**
 * Queues a path search for this rider in place of an earlier one. `begin` runs when its turn comes and returns the
 * search, or nothing if none is needed. `done` gets the path, or null, and the search.
 * Until its first turn the rider keeps to the current journey. One that needs more turns stops where the search starts.
 */
function requestSearch(api, state, now, { begin, done, ...request }) {
  let search, held = false;
  const job = { ...request, rider: state.owner, readyAt: state.lastSearch + SEARCH_INTERVAL,
    usable: () => state.search === job,
    advance(at, until) {
      if (!canSearch(api, state)) { state.search = undefined; return true; }
      if (!search) {
        state.lastSearch = at;
        search = begin(at);
        if (!search) { if (state.search === job) state.search = undefined; return true; }
      }
      if (search.run && !search.run(until)) {
        if (!held) {
          held = true;
          state.pending = null;
          setJourney(state, search.prefix ?? [], at);
          state.search = job;
        }
        return false;
      }
      // What is left of the way to the tile where the search started.
      const ahead = held ? state.path.slice(committedFlightEdge(state) ? 1 : 0) : search.prefix ?? [];
      const path = search.path?.();
      state.search = undefined;
      done(path && [...ahead, ...path], search, at);
      return true;
    } };
  state.search = job;
  searches.add(job, now);
}

function setJourney(state, path, now = performance.now(), showDestination = false) {
  state.search = undefined;
  const edge = committedFlightEdge(state);
  state.flightEdge = edge;
  state.path = edge ? [edge.to, ...path] : path;
  state.at = now;
  if (!state.grounded) {
    state.flightSpeeds = flight.endpointSpeeds(state.mount, edge?.from ?? state.expected, state.path);
    if (!state.path.length) state.flightSpeed = 0;
  }
  const end = showDestination ? path.at(-1) ?? edge?.to ?? state.groundEdge?.to : undefined;
  state.owner.getMovementQueue().setExternalDestination?.(state, end);
}
function stopJourney(player,state){
  state.search = undefined;
  state.path=[];
  state.flightEdge = undefined;
  state.flightSpeeds = undefined;
  state.flightSpeed = 0;
  state.pending=null;
  const queue = player.getMovementQueue();
  queue.setExternalDestination?.(state);
  queue.setExternalMovement(false);
}
function interactionTarget(core,player,packet,original){
  const target=interactions.target(core,packet);
  if(!target||!publicTile(core,target,states.get(player)?.travelGround))return null;
  if(target.entity&&(target.entity.getPrivateArea?.()??null)!==(player.getPrivateArea()??null))return null;
  if(original&&target.entity!==original.entity)return null;
  return target;
}
function interactionExit(api,player,state,anchor,packet,original,rotation){
  const core=api.core,target=interactionTarget(core,player,packet,original);
  if(!target||!state.grounded&&!permittedTraversal(core,target,undefined,player)||distance(anchor,target)>1)return null;
  return landingExit(core,anchor,state,rotation,side=>distance(side,target)<=3);
}
function canReplay(api,player,pending){
  if(!ready||!publicWorld(api,player)||player.isNeedsPlacement()||player.busy?.()
    ||!player.getMovementQueue().getMobility().canMove())return false;
  const target=interactionTarget(api.core,player,pending.packet,pending.target),p=tile(player.getLocation());
  const state=states.get(player);
  return target&&same(p,pending.landingTile)&&(!pending.requiresFlightClearance||permittedTraversal(api.core,target,undefined,player))&&
    (state ? riderLanding(api.core,p,state) : landingGround(api.core,p,player))&&distance(p,target)<=3;
}
function replayAfterPlacement(api, player, state, now) {
  const pending = state.afterLanding;
  if (!pending) return;
  if (now >= pending.expires) {
    state.afterLanding = null;
    return;
  }
  if (player.isNeedsPlacement()) return;
  state.afterLanding = null;
  if (!canReplay(api, player, pending)) return;
  deferredReplays.set(pending.packet, pending);
  api.core.dispatchClientMessages?.(player, [pending.packet]);
}
function noLandingMessage(state) {
  return `There is no reachable clear ground to ${state.grounded ? "dismount" : "land"}.`;
}
function finishJourney(api,player,state,now){
  if(!state.pending)return;
  const {kind,packet,target,mountId,landingRotation}=state.pending;
  if (kind === "takeoff") {
    state.pending = null;
    takeOff(api, player, mountId, now);
    return;
  }
  const rotation = landingRotation ?? state.rotation;
  const exit=kind==="interaction"?interactionExit(api,player,state,state.expected,packet,target,rotation)
    :landingExit(api.core,state.expected,state,rotation,undefined,kind==="touch-down");
  if(!exit){
    state.pending=null;
    tell(player,kind==="interaction"?"There is no reachable clear ground near that target.":noLandingMessage(state));
    return;
  }
  beginLanding(api,player,state,exit,now);
}
function takeOff(api, player, id, now = performance.now()) {
  const state = states.get(player);
  if (!state?.riding || id !== undefined && id !== state.mount.id) {
    tell(player, "Ride this mount before using its whistle to fly.");
    return false;
  }
  if (isGround(state.mount)) { tell(player, "This mount cannot fly."); return false; }
  if (!state.grounded) { tell(player, "Your mount is already taking off or flying."); return false; }
  if (state.landing || travel.has(player)) return false;
  if (id !== undefined && (!state.mount.whistle || !player.getInventory().contains(state.mount.whistle.itemId))) {
    tell(player, "You need the whistle in your inventory.");
    return false;
  }
  if (state.groundEdge) {
    state.path = [];
    state.search = undefined;
    state.pending = { kind: "takeoff", mountId: id };
    return true;
  }
  const reason = refusal(api, player, true);
  if (reason) { tell(player, reason); return false; }
  if (!permittedTraversal(api.core, state.expected, undefined, player)) {
    tell(player, "This is a no-fly zone.");
    return false;
  }
  if (!landingGround(api.core, state.expected, player) || !Number.isFinite(flightClearance(api.core, state.expected, state.mount))) {
    tell(player, "Find open ground with clear sky before taking off.");
    return false;
  }
  stopJourney(player, state);
  state.grounded = false;
  state.travelGround = undefined;
  state.takingOff = true;
  state.takeoffProgress = 0;
  state.riseAfter = now + FLIGHT_TAKEOFF_DELAY;
  state.at = now;
  state.launchLanding = state.expected;
  rememberLanding(state, state.expected);
  state.follower?.setNpcTransformationId?.(state.mount.npcId);
  syncNativeFollower(player, state.follower);
  publish(api, player);
  return true;
}

function requestDismount(api,player){
  if (travel.has(player)) return false;
  const state=states.get(player);
  return state?.riding ? requestLanding(api,player,state,false) : dismount(api,player);
}

function landMounted(api, player, id) {
  const state = states.get(player);
  if (!state?.riding || state.mount.id !== id) {
    tell(player, "Ride this mount before using its whistle to land.");
    return false;
  }
  if (state.grounded || travel.has(player)) return false;
  return requestLanding(api, player, state, true);
}

function requestLanding(api, player, state, stayMounted, now = performance.now()) {
  if (state.landing || state.search?.landing || ["land", "touch-down"].includes(state.pending?.kind)) return true;
  if (!player.getMovementQueue().getMobility().canMove()) return false;
  let landingRotation;
  const findExit = p => landingExit(api.core, p, state, p.rotation ?? landingRotation, undefined, stayMounted);
  // Lands here if there is room, else returns the tile to search from.
  const landHere = at => {
    const committed = state.groundEdge ?? committedFlightEdge(state);
    // Ground edges retain their actual arrival heading. A flying mount can turn in
    // the air to the heading that was checked for the grounded body.
    landingRotation = state.grounded ? undefined : state.rotation;
    const anchor = committed?.to ?? state.expected;
    const exit = !committed && findExit(anchor);
    if (!exit) return anchor;
    beginLanding(api, player, state, exit, at);
  };
  if (!landHere(now)) return true;
  requestSearch(api, state, now, { landing: true,
    begin(at) {
      const anchor = landHere(at), acceptable = p => !!findExit(p);
      return anchor && ridingSearch(api.core, state, anchor, { accept: acceptable, candidate: acceptable,
        ...(!state.grounded && { limit: LANDING_SEARCH_LIMIT }) });
    },
    done(path, search, at) {
      if (!path) { state.pending = null; tell(player, noLandingMessage(state)); return; }
      state.pending = { kind: stayMounted ? "touch-down" : "land", landingRotation };
      setJourney(state, path, at);
      if (path.length) tell(player, state.grounded ? 'Your mount walks to the nearest clear spot.' : 'Your mount flies to the nearest clear landing spot.');
    } });
  return true;
}
function queueInteraction(api,player,state,packet,now){
  const request = { ...packet };
  const findTarget = () => {
    const target=interactionTarget(api.core,player,request);
    if(!target)tell(player,`${state.grounded ? "Dismount" : "Land"} before using that action.`);
    else if(!state.grounded&&!permittedTraversal(api.core,target,undefined,player))tell(player,"You are attempting to enter a no fly zone.");
    else return target;
  };
  let target = findTarget(), landingRotation;
  if (!target) return;
  requestSearch(api, state, now, {
    begin() {
      target = findTarget();
      landingRotation = state.grounded ? undefined : state.rotation;
      return target && ridingSearch(api.core, state, target, {
        accept:p=>distance(p,target)<=1&&!!landingExit(api.core,p,state,p.rotation ?? landingRotation,side=>distance(side,target)<=3),
        candidate:()=>false,
      });
    },
    done(path) {
      if(!path){tell(player,"There is no reachable clear ground near that target.");return;}
      state.pending={kind:"interaction",packet:request,target,landingRotation,requiresFlightClearance:!state.grounded};setJourney(state,path);
      if(!isMoving(state))finishJourney(api,player,state,state.at);
    } });
}

function touchDown(api, player, state, landing, now) {
  state.grounded = true;
  state.takingOff = false;
  state.elevation = 0;
  state.at = now;
  rememberLanding(state, landing.anchor);
  state.follower?.setNpcTransformationId?.(state.mount.groundRideId ?? state.mount.npcId);
  syncNativeFollower(player, state.follower);
  if (landing.stayMounted) {
    releaseBoarding(player, landing);
    state.landing = null;
    state.pending = null;
  } else {
    landing.touchedDown = true;
    landing.started = now;
  }
  publish(api, player);
}

function beginClimbDown(api, player, state, landing, now) {
  const npc = state.follower?.isRegistered() ? state.follower
    : api.spawnNpc({ id: state.mount.groundId, ...landing.anchor, wanderRadius: 0, owner: player });
  if (!npc) { recover(api, player, state); return; }
  npc.setNpcTransformationId?.(state.mount.groundRideId ?? state.mount.npcId);
  if (!same(tile(npc.getLocation()), landing.anchor)) {
    npc.telejump(new api.core.Location(landing.anchor.x, landing.anchor.y, 0));
  }
  npc.setPet(true);
  faceCompanion(api.core, npc, landing.rotation);
  npc.setMovementSteps?.(2);
  npc.setFollowing(null);
  npc.setMobileInteraction(null);
  npc.getMovementQueue().reset();
  npc.getMovementQueue().setBlockMovement(true);
  state.follower = npc;
  landing.phase = "exit-settle";
  landing.touchedDown = false;
  landing.started = now;
  landing.progress = 0;
  state.elevation = landing.plan.seat.y;
  state.x = landing.anchor.x * 128 + 64 + landing.plan.seat.x;
  state.y = landing.anchor.y * 128 + 64 + landing.plan.seat.z;
  state.rotation = (landing.rotation + Math.round(landing.mount.riderYaw * 2048 / 360)) & 2047;
}

function tickLanding(api,player,state,now){
  const b=state.landing,m=b.mount,queue=player.getMovementQueue();
  if(!publicWorld(api,player)||!same(tile(player.getLocation()),b.anchor)||player.getForceMovement()
    ||player.getCombat().getAttacker()||player.getCombat().getTarget()||queue.getBlockMovementGeneration()!==b.lockGeneration
    ||!riderLanding(api.core,b.anchor,state)
    ||!groundQuery(state).stand(b.anchor,b.rotation)
    ||!b.stayMounted&&!boardingClear(api.core,b,m,state.grounded,player)||now-b.started>12000){recover(api,player,state);return;}
  if (b.touchedDown) {
    if (now >= b.started + TOUCHDOWN_HOLD) beginClimbDown(api, player, state, b, now);
    return;
  }
  const duration=b.phase==="lower"?flightLandingDuration(b.fromElevation):b.phase==="exit-settle"?m.settleDuration:b.phase==="climb-down"?m.mountDuration:b.plan.walkDuration;
  const elapsed=now-b.started+1e-6;
  const turn=b.phase==="lower"?b.turnDuration:0;
  const raw=flightLandingProgress(elapsed-turn,Math.max(1,duration)),t=raw*raw*(3-2*raw);b.progress=raw;
  if(b.phase==="lower"){
    const facing=turn?Math.min(1,Math.max(0,elapsed/turn)):1;
    state.elevation=b.fromElevation*(1-t);state.x=b.fromX+(b.anchor.x*128+64-b.fromX)*t;state.y=b.fromY+(b.anchor.y*128+64-b.fromY)*t;
    state.rotation=blendAngle(b.fromRotation,b.rotation,facing*facing*(3-2*facing));
  }else{
    const phase=b.phase==="exit-settle"?"settle":b.phase==="climb-down"?"climb":"walk",pose=boardingPosition(m,phase,1-raw,b.rotation);
    state.x=b.anchor.x*128+64+pose.x;state.y=b.anchor.y*128+64+pose.z;state.elevation=pose.y;
    const facing=Math.round(Math.atan2(b.side.x-b.anchor.x,b.side.y-b.anchor.y)*1024/Math.PI)&2047;
    state.rotation=b.phase==="exit-settle"?blendAngle((b.rotation+Math.round(m.riderYaw*2048/360))&2047,facing,t):facing;
  }
  if(raw<1)return;
  if(b.phase==="lower"){
    if (state.grounded) beginClimbDown(api, player, state, b, now);
    else touchDown(api, player, state, b, now);
    return;
  }else if(b.phase==="exit-settle")b.phase="climb-down";
  else if(b.phase==="climb-down"&&b.plan.walkDuration>0)b.phase="walk-away";
  else {
    releaseBoarding(player,b);state.landing=null;
    player.setLocation(new api.core.Location(b.side.x,b.side.y,0));
    if(!same(tile(player.getLocation()),b.side)){recover(api,player,state);return;}
    state.expected=b.side;
    queue.setExternalMovement(false,true);
    const pending=state.pending;state.pending=null;dismount(api,player);
    if (pending?.kind === "interaction") {
      // Native actions refuse input during placement. Let the server finish
      // syncing the dismount before replaying the original click.
      state.afterLanding = { ...pending, landingTile: b.side, expires: now + 3000 };
    }
    return;
  }
  b.started=now;b.progress=0;
}

function moveTo(api, player, state, end, now) {
  state.pending = null;
  // Another click on the same tile leaves its search to finish.
  if (state.search?.end && same(state.search.end, end)) return;
  requestSearch(api, state, now, { end,
    begin: () => state.grounded ? ridingSearch(api.core, state, end) : flightClickSearch(api.core, state, end),
    done(path, { start, stop }, at) {
      if (!path || !path.length && !state.groundEdge && !committedFlightEdge(state) && !same(state.expected, end)) {
        stopJourney(player,state);
        tell(player, "Your mount cannot reach that destination.");
        return;
      }
      if (distance(path.at(-1) ?? start, end) > stop) tell(player, "Your mount can't reach that place, so it goes as near as it can.");
      // Preserve fine position on a new click so packet floods cannot add movement.
      setJourney(state,path,at,true);
    } });
}

function input(api, event) {
  const { player, packet } = event, state = states.get(player);
  if (event.handled) return;
  if (travel.has(player)) {
    if (!travel.awaitingBoarding(player) || packet.type === "interaction_stop") {
      event.handled = true;
      return;
    }
    travel.cancelDeparture(player);
  }
  const replay=deferredReplays.get(packet);
  if(replay){
    deferredReplays.delete(packet);
    event.handled=!!(state?.riding||state?.boarding)||!canReplay(api,player,replay);
    return;
  }
  if (state) state.afterLanding = null;
  if(packet.type === "inventory_action" && native.isWhistleUse(MOUNTS, packet))return;
  if(state?.landing){event.handled=true;return;}
  if (planning(player, "board")) plans.delete(player);
  if (state?.boarding) { cancelBoarding(api,player,state); return; }
  if (!state?.riding) return;
  if(packet.type==="teleport"||packet.type==="world_map_click")return;
  if (packet.type === "move") {
    event.handled = true;
    const now = performance.now();
    if (now - state.lastClick < 150) return;
    state.lastClick = now;
    const end = { x: packet.worldX, y: packet.worldY, z: 0 };
    if (!state.grounded && navigation.valid(end) && !permittedTraversal(api.core, end, undefined, player)) {
      tell(player, "You are attempting to enter a no fly zone.");
      return;
    }
    moveTo(api, player, state, end, now);
    return;
  }
  if (packet.type === "interaction_stop") { stopJourney(player,state); event.handled = true; return; }
  if(packet.type==="npc_option"&&state.follower?.isRegistered()&&packet.index===state.follower.getIndex()){
    native.mountedNpcAction(api,NATIVE_SERVICES,player,state,packet.clickType);
    event.handled=true;return;
  }
  if (native.itemTargetsCompanion(packet, state.follower)) {
    event.handled = true;
    tell(player, "Dismount before feeding your mount.");
    return;
  }
  event.handled=true;
  const now=performance.now();
  if(now-state.lastClick<150||!player.getMovementQueue().getMobility().canMove())return;
  state.lastClick=now;
  // Replay through the ordinary server dispatcher only after travel and a safe landing.
  queueInteraction(api,player,state,packet,now);
}
function immediateFlightClick(api, request) {
  const { player } = request, state = states.get(player);
  if (state?.riding && !state.grounded && !state.takingOff && !state.landing && !state.pending && !state.fall &&
      !travel.has(player) && publicWorld(api, player) && same(tile(player.getLocation()), state.expected)) {
    request.immediate = true;
  }
}
function keyboard(api, event) {
  const { player, packet } = event;
  if(event.handled||!packet.active||!(packet.dx||packet.dy))return;
  if (travel.awaitingBoarding(player)) travel.cancelDeparture(player);
  else if (travel.has(player)) { event.handled = true; packet.active = false; return; }
  const state=states.get(player);
  if (planning(player, "board")) plans.delete(player);
  if (state) state.afterLanding = null;
  if(state?.riding){
    requestDismount(api,player);
    packet.active=false;
    event.handled=true;
  }else if(state?.boarding){
    cancelBoarding(api,player,state);
  }
}
function interactionStopped(api,{player}){
  if (travel.has(player)) return;
  const state=states.get(player);
  if (planning(player, "board")) plans.delete(player);
  if (state) state.afterLanding = null;
  if(state?.boarding)cancelBoarding(api,player,state);
  if(state?.riding&&!state.landing)stopJourney(player,state);
}
function receive(api, event) {
  if (event.channel !== CHANNEL || event.handled || !event.player) return;
  event.handled = true;
  const { player, data } = event;
  if (!data || typeof data !== "object" || Array.isArray(data)) return;
  if (data.type === "hello") {
    subscribers.set(player, 0);
    sendCatalog(api,player);
    publish(api, player);
  } else if (data.type === "bye") {
    disconnect(api, { player });
  } else if(data.type==="walk-ready") {
    const b=states.get(player)?.boarding;
    if(b?.phase==="approach"&&data.token===b.token&&same(tile(player.getLocation()),b.side))b.walkReady=true;
  } else if (data.type === "arrival-ready") {
    travel.arrivalReady(player, data.token);
  }
}
function rememberLanding(state, point) {
  if (same(state.lastLanding, point)) return;
  state.landingHistory.push(state.lastLanding);
  if (state.landingHistory.length > LANDING_HISTORY) state.landingHistory.shift();
  state.lastLanding = point;
}

function tickGround(api, player, state, now, elapsed) {
  const core = api.core, query = groundQuery(state);
  let changed = false;
  while (elapsed > 0 && isMoving(state)) {
    if (!state.groundEdge) {
      const from = { ...state.expected, rotation: state.rotation }, to = state.path.shift();
      const duration = to.burrowing ? BURROW_DURATION : to.jumpHeight ? JUMP_DURATION :
        600 * distance(from, to) / travel.groundSpeed(state.mount);
      state.groundEdge = { ...to, from, to, duration, progress: 0 };
    }
    const leg = state.groundEdge;
    const edge = query.edge(leg.from, leg.to);
    if (!edge || edge.rotation !== leg.rotation || (leg.jumpHeight
      ? edge.jumpHeight > leg.jumpHeight || edge.ceilingLimit < leg.jumpHeight
      : edge.jumpHeight > 0)) {
      recover(api, player, state);
      return;
    }
    if (leg.burrowing && leg.progress === 0) burrow.startDig(api, player, leg.from);
    const previousProgress = leg.progress;
    const step = Math.min(elapsed, (1 - leg.progress) * leg.duration);
    const done = step >= (1 - leg.progress) * leg.duration;
    leg.progress = done ? 1 : leg.progress + step / leg.duration;
    if (leg.burrowing && previousProgress < .70 && leg.progress >= .70) burrow.up(api, player, leg.to);
    elapsed -= step;
    const { travel: progress, elevation } = traversalPosition(leg.progress, leg.jumpHeight, leg.burrowing);
    state.x = (leg.from.x + (leg.to.x - leg.from.x) * progress) * 128 + 64;
    state.y = (leg.from.y + (leg.to.y - leg.from.y) * progress) * 128 + 64;
    state.rotation = leg.rotation;
    state.elevation = elevation;
    // Until a jump is complete, the authoritative tile is the takeoff point.
    // Collision, combat and session saves never see a rider inside the obstacle.
    const next = leg.jumpHeight ? (done ? leg.to : leg.from) :
      { x: Math.floor(state.x / 128), y: Math.floor(state.y / 128), z: 0 };
    if (!same(state.expected, next)) {
      player.setLocation(new core.Location(next.x, next.y, next.z));
      if (!same(tile(player.getLocation()), next)) { recover(api, player, state); return; }
      state.expected = next;
      changed = true;
    }
    if (done) {
      state.groundEdge = undefined;
      rememberLanding(state, leg.to);
    }
  }
  if (!isMoving(state) && !query.stand(state.expected, state.rotation)) {
    recover(api, player, state);
    return;
  }
  player.getMovementQueue().setExternalMovement(isMoving(state), changed);
  if (state.follower?.isRegistered() && !same(tile(state.follower.getLocation()), state.expected)) {
    state.follower.telejump(player.getLocation().clone());
  }
  if (!isMoving(state)) {
    player.getMovementQueue().setExternalDestination?.(state);
    if (state.pending) finishJourney(api, player, state, now);
  }
}

function tickTakeoff(state, now, elapsed, clearance) {
  const available = Math.max(0, Math.min(elapsed, now - state.riseAfter));
  const riseTime = Math.min(available, Math.max(0, clearance - state.elevation) / FLIGHT_TAKEOFF_RISE_SPEED);
  state.elevation += riseTime * FLIGHT_TAKEOFF_RISE_SPEED;
  if (now < state.riseAfter) return 0;
  state.takeoffProgress = Math.max(state.takeoffProgress ?? 0, clearance > 0 ? Math.min(1, state.elevation / clearance) : 1);
  if (state.elevation + 1e-7 < clearance) return 0;
  state.elevation = Math.max(state.elevation, clearance);
  state.takingOff = false;
  return available - riseTime;
}

function approachAltitude(state, target, elapsed) {
  if (state.elevation < target) state.elevation = Math.min(target, state.elevation + elapsed * FLIGHT_CLIMB_SPEED);
  else state.elevation = Math.max(target, state.elevation - elapsed * FLIGHT_DESCENT_SPEED);
}

function clearanceLookahead(mount, required) {
  const climbTime = Math.max(0, required - mount.flightHeight) / FLIGHT_CLIMB_SPEED;
  // Allow the full climb at cruise speed, plus a tile for an edge already in progress.
  return Math.max(FLIGHT_CLEARANCE_LOOKAHEAD,
    Math.ceil(climbTime * mount.speed / 600) + 1);
}

function tickFlight(api, player, state, now, elapsed) {
  const core = api.core, currentClearance = flightClearance(core, state.expected, state.mount);
  if (!Number.isFinite(currentClearance)) { recover(api, player, state); return; }
  if (state.takingOff) {
    elapsed = tickTakeoff(state, now, elapsed, currentClearance);
    if (state.takingOff) return;
  }
  let altitude = currentClearance;
  const descentHold = Math.ceil(FLIGHT_DESCENT_HOLD_TIME * state.mount.speed / 600);
  const range = clearanceLookahead(state.mount, MAX_FLIGHT_OBSTACLE_HEIGHT + FLIGHT_CLEARANCE_MARGIN) + descentHold;
  const lookahead = state.path.slice(0, range).map(p => flightClearance(core, p, state.mount));
  for (let i = 0; i < lookahead.length; i++) {
    const required = lookahead[i];
    if (!Number.isFinite(required)) continue;
    const climbRange = clearanceLookahead(state.mount, required);
    if (i < climbRange) altitude = Math.max(altitude, required);
    // Hold the existing height across short gaps without starting a climb early.
    else if (i < climbRange + descentHold) altitude = Math.max(altitude, Math.min(state.elevation, required));
  }

  let changed = false, legIndex = 0;
  while (elapsed > 0 && state.path.length) {
    const next = state.path[0], from = state.flightEdge?.from ?? state.expected;
    const sampledClearance = changed ? undefined : lookahead[legIndex];
    const required = sampledClearance ?? flightClearance(core, next, state.mount);
    if (!Number.isFinite(required) || !canStep(core, from, next, player)) { stopJourney(player, state); break; }
    if (state.elevation < required) {
      const climb = Math.min(elapsed, (required - state.elevation) / FLIGHT_CLIMB_SPEED);
      state.flightSpeed = 0;
      approachAltitude(state, required, climb);
      elapsed -= climb;
      if (elapsed <= 0) break;
    }
    const tx = flight.centre(next.x), ty = flight.centre(next.y), dx = tx - state.x, dy = ty - state.y;
    const length = flight.length(dx, dy);
    const edge = state.flightEdge ??= { from, to: next, heading: flight.heading(dx, dy), moving: false };
    const turning = flight.reversalTime(state, edge.heading, elapsed);
    approachAltitude(state, Math.max(altitude, required), turning);
    elapsed -= turning;
    if (elapsed <= 0) break;
    const step = flight.step(state.mount, state.flightSpeed ?? 0, state.flightSpeeds[0], length, elapsed);
    const done = step.distance === length;
    if (!done && step.distance <= 0) break;
    flight.turn(state, edge.heading, step.time);
    approachAltitude(state, Math.max(altitude, required), step.time);
    state.flightSpeed = step.speed;
    // One diagonal costs one tile, as it does for ordinary RuneScape walking.
    state.x = done ? tx : state.x + dx * step.distance / length;
    state.y = done ? ty : state.y + dy * step.distance / length;
    edge.moving = true;
    elapsed -= step.time;
    const position = { x: Math.floor(state.x / 128), y: Math.floor(state.y / 128), z: 0 };
    if (!same(position, state.expected)) {
      player.setLocation(new core.Location(position.x, position.y, 0));
      // Synchronous area and quest hooks can veto the authoritative movement.
      if (!same(tile(player.getLocation()), position)) { recover(api, player, state); return; }
      state.expected = position;
      changed = true;
      if (landingGround(core, position, player)) rememberLanding(state, position);
    }
    if (done) {
      state.path.shift();
      state.flightSpeeds.shift();
      state.flightEdge = undefined;
      legIndex++;
    }
  }
  if (elapsed > 0) approachAltitude(state, state.path.length ? altitude : flightClearance(core, state.expected, state.mount), elapsed);
  const queue = player.getMovementQueue();
  queue.setExternalMovement(isMoving(state), changed);
  if (state.follower?.isRegistered() && !same(tile(state.follower.getLocation()), state.expected)) {
    state.follower.telejump(player.getLocation().clone?.() ?? player.getLocation());
  }
  if (!state.path.length) {
    state.flightSpeed = 0;
    queue.setExternalDestination?.(state);
    if (state.pending) finishJourney(api, player, state, now);
  }
}

function tick(api, now = performance.now()) {
  if(zoneFile && now >= nextZoneRead){nextZoneRead=now+1000;readZones(api);readPresets(api);}
  travel.tick(api, now, { groundStep: (core, from, to, player) => groundStep(core, from, to, false, undefined, player),
    canStep, clearance, landable: (core, p, player) => ready && landingGround(core, p, player), recover,
    canFlyFrom: (core, p, player) => ready && permittedTraversal(core, p, undefined, player),
    canArrive: (core, p, trip, player) => !!destinationFit(core, trip.mount, p, player, trip.state?.rotation ?? trip.heading),
    canDepartGround: (_core, p, trip) => ready && groundQuery(trip.state).stand(p, trip.state.rotation),
    canCompanionBurrow: (_core, p, stage, player) => ready && ground.query(stage.mount, { permission: stage.permission, rider: false, player }).stand(p, stage.corridor.rotation),
    startArrival: startWhistleArrival, finishArrival: finishWhistleArrival });
  followJourney.tick(api, now, FOLLOW_RULES);
  searches.refill(now);
  for (const [player, state] of states) {
    if (travel.has(player) && !travel.awaitingBoarding(player)) continue;
    if (state.fall) {
      tickFall(api, player, state, now);
      continue;
    }
    if(state.landing){tickLanding(api,player,state,now);continue;}
    if (state.boarding) { tickBoarding(api,player,state,now); continue; }
    if (!state.riding) { replayAfterPlacement(api, player, state, now); continue; }
    const elapsed = Math.min(150, Math.max(0, now - state.at)); state.at = now;
    if (!publicWorld(api, player) || !same(tile(player.getLocation()), state.expected)
      || player.getForceMovement()) {
      if (inCastleWars(player.getArea())) tell(player, CASTLE_WARS_REFUSAL);
      recover(api, player, state); continue;
    }
    if (!state.grounded && !permittedTraversal(api.core,state.expected,undefined,player)) {
      recover(api,player,state);continue;
    }
    if (!player.getMovementQueue().getMobility().canMove()) {
      if (state.groundEdge) recover(api, player, state);
      else stopJourney(player,state);
      continue;
    }
    if (state.grounded) tickGround(api, player, state, now, elapsed);
    else tickFlight(api, player, state, now, elapsed);
  }
  for (const [player, last] of subscribers) {
    const wasActive = activeStreams.delete(player);
    if (!player.isRegistered()) { subscribers.delete(player); continue; }
    // Nearby riders stream at 20 Hz. Quiet clients get a one-second heartbeat.
    const origin = tile(player.getLocation());
    const near = travel.companionPresentations(origin).length > 0 || followJourney.presentations(origin).length > 0 ||
      [...states].some(([rider, state]) => (state.riding || state.boarding || state.fall) && distance(tile(rider.getLocation()), tile(player.getLocation())) <= 32);
    if (near) activeStreams.add(player);
    // The simulation timer already sets the active rate. A second 50 ms gate
    // would drop a snapshot whenever a callback runs slightly early.
    if (near || wasActive || now - last >= 1000) { subscribers.set(player, now); publish(api, player, now); }
  }
}
function flightClearance(core,p,mount){return Math.max(mount.flightHeight,clearance(core,p));}
function clearance(core,p){
  let height=0;
  // Allow room for the creature's body and wings before reaching an obstacle's tile.
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
    const sample={x:p.x+dx,y:p.y+dy,z:0},region=core.RegionManager.getRegion(sample.x,sample.y);
    if (region?.isLoaded() !== true) return Infinity;
    const top=ceiling.top(sample);
    if (top===null || top>=MAX_FLIGHT_OBSTACLE_HEIGHT) return Infinity;
    if(top>0)height=Math.max(height,top+FLIGHT_CLEARANCE_MARGIN);
    for(let z=1;z<4;z++)if(region?.isUnderRoof?.(sample.x,sample.y,z))height=Math.max(height,(z+1)*240+FLIGHT_CLEARANCE_MARGIN);
  }
  return height;
}
function recordedLanding(core, state) {
  const spawn = core.GameConstants?.DEFAULT_LOCATION;
  const history = [state.lastLanding, ...state.landingHistory.toReversed(), state.launchLanding, spawn && tile(spawn)];
  return history.find(point => point && riderLanding(core, point, state));
}
function recover(api,player,state,keepFollower=true){
  if (state.arrival) {
    travel.interruptArrival(player);
    if (!keepFollower) { finishWhistleArrival(api, player, false); return; }
    state.arrival = undefined;
    state.grounded = true;
  }
  travel.cancel(player);
  state.departure = undefined;
  state.cinematicMoving = false;
  state.cinematicBurrow = undefined;
  const core=api.core,current=tile(player.getLocation());
  const clear = point => riderLanding(core, point, state);
  // External teleports own their destination. Interrupted ground jumps recover on the last walked tile.
  if(same(current,state.expected)&&!player.getPrivateArea()&&player.getArea()?.countsAsMainWorld?.()!==false
    &&(state.groundEdge||!clear(current))){
    const fallback = recordedLanding(core, state);
    if(fallback){
      player.setLocation(new core.Location(fallback.x,fallback.y,0));
      player.getMovementQueue().setExternalMovement(false,true);
    }
  }
  const destination = tile(player.getLocation());
  const safeGround = keepFollower && publicWorld(api, player) && clear(destination);
  if (safeGround && state.follower?.isRegistered()) {
    if (!groundQuery(state,false).stand(destination, state.rotation)) removeFollower(api, state);
    else if (!same(tile(state.follower.getLocation()), destination)) state.follower.telejump(player.getLocation().clone());
  }
  dismount(api, player, safeGround);
}
function readZones(api){
  try{
    const stat=fs.existsSync(zoneFile)?fs.statSync(zoneFile):null;
    const stamp=stat?`${stat.mtimeMs}:${stat.size}`:"missing";
    if(stamp===zoneStamp)return;
    zoneStamp=stamp;
    if(stat?.size>MAX_BYTES)throw new Error("Zone file exceeds 1 MiB");
    const next=compile(stat?JSON.parse(fs.readFileSync(zoneFile,"utf8")):DEFAULT_ZONES, hasCompletedQuest);
    policy=next;zonesReady=true;ready=presetsReady;
    for (const [player, state] of states) {
      if (state.riding && !state.inTransit && (state.arrival ? !destinationFit(api.core, state.mount, state.expected, player, state.rotation) :
        !state.grounded && !permittedTraversal(api.core,state.expected,undefined,player))) recover(api, player, state);
    }
  }catch(error){
    console.error(`[Mounts] Flight zones rejected: ${error.message}`);
    // Never continue obstacle-crossing with a damaged policy file.
    zonesReady=false;ready=false;for(const [player,state]of states)if(state.riding)recover(api,player,state);
  }
}
function sync({ player, view }) {
  const state = states.get(player);
  if (state?.riding && !state.inTransit) view.finePosition = { index: player.getIndex(), seq: 0, x: Math.round(state.x), y: Math.round(state.y),
    level: 0, rotation: state.rotation, active: true, moving: state.cinematicMoving||isMoving(state), running: false, blocked: false };
}
function removeMount(api, player) {
  const state = states.get(player);
  if (state?.fall) clearFall(player, state);
  if (state?.riding && !state.inTransit) recover(api, player, state, false);
  else dismount(api, player, false);
  states.delete(player);
}
function* stageCompanion(api, player, state, arriving, destination) {
  const { follower: npc, mount, travelGround: permission } = state;
  if (!npc?.isRegistered() || travel.isCompanionStaged(npc) || followJourney.mode(npc)) return false;
  const origin = destination ?? tile(npc.getLocation()), rotation = destination?.rotation ?? facingRotation(npc);
  const digging = mount.whistle?.travelStyle === "burrow";
  const running = runsOnCall(mount);
  const core = api.core;
  const companionWalk = !arriving && !digging && !running ? (from, to) =>
    !!groundQuery(state, false).edge({ ...from, rotation }, to) : undefined;
  let corridor;
  if (running) {
    const offscreenDistance = (player.getNpcViewDistance?.() ?? 15) + 1;
    corridor = yield* travel.planGroundCompanion(origin, tile(player.getLocation()), rotation, arriving,
      groundQuery(state, false), offscreenDistance);
    if (!npc.isRegistered()) return false;
    // It has walked on meanwhile, and sets off from there instead.
    if (!destination && !same(tile(npc.getLocation()), origin)) return yield* stageCompanion(api, player, state, arriving);
  } else if (digging) {
    corridor = { rotation, path: [], burrowing: true };
  } else if (landingGround(core, origin, player)) {
    corridor = flightCorridor(core, origin, mount, arriving ? (rotation + 1024) & 2047 : rotation, player,
      { companion: true, companionWalk });
  }
  if (!corridor) return false;
  if (arriving && !running) {
    const query = groundQuery(state, false);
    const canLand = heading => query.stand(origin, heading);
    if (!canLand(digging ? rotation : (corridor.rotation + 1024) & 2047)) {
      if (digging || !canLand(rotation)) return false;
      corridor = flightCorridor(core, origin, mount, (rotation + 1024) & 2047, player, { verticalOnly: true });
      if (!corridor) return false;
    }
  }
  if (destination) {
    npc.telejump(new core.Location(origin.x, origin.y, origin.z));
    faceCompanion(core, npc, rotation);
  }
  const started = travel.stageCompanion(api, npc, { origin, mount, corridor, arriving, now: performance.now(), permission,
    startRotation: rotation, companionWalk,
    groundQuery: running ? () => groundQuery(state, false) : undefined,
    validOwner: running ? () => publicWorld(api, player, permission) && !inCombat(player) &&
      !player.getForceMovement() && !player.isTeleportingReturn?.() : undefined,
    complete: () => {
      if (!arriving) {
        removeFollower(api, state);
        states.delete(player);
      }
      if (subscribers.has(player)) publish(api, player);
    }
  });
  if (started && subscribers.has(player)) publish(api, player);
  return started;
}
function dismiss(api, { player }, animate = true) {
  travel.cancel(player);
  const state = states.get(player);
  if (animate && (planning(player, "dismiss") || travel.isCompanionStaged(state?.follower))) return;
  plans.delete(player);
  if (animate && state?.follower?.isRegistered() && !state.riding && !state.boarding && !state.fall) {
    startPlan(player, "dismiss", stageCompanion(api, player, state, false), leaving => {
      if (!leaving && states.get(player) === state) removeMount(api, player);
    });
    return;
  }
  removeMount(api, player);
}
function disconnect(api, event) {
  subscribers.delete(event.player);
  activeStreams.delete(event.player);
  dismiss(api, event, false);
}
function inCombat(player) {
  const combat = player.getCombat();
  return combat.getAttacker() || combat.getTarget() || combat.getHitQueue?.()?.isEmpty() === false;
}
function hasFlightProtection(actor) {
  const state = states.get(actor);
  return state?.riding === true && !state.grounded && !travel.has(actor);
}
function attackPermission(event) {
  const { attacker, target } = event;
  const rider = states.get(attacker);
  if ([attacker, target].some(actor => actor && states.get(actor.getOwner?.())?.follower === actor)) {
    event.allow = false;
  } else if (hasFlightProtection(target)) {
    event.allow = false;
    event.message = "You can't attack a player on a flying mount.";
  } else if (rider?.riding) {
    event.allow = false;
    event.message = rider.grounded ? "Dismount before attacking." : "Land before attacking.";
  }
}
function protectFlyingRider({ target, hit }) {
  // Direct combat damage such as a thrall's hit can skip the normal attack pipeline.
  const source = hit.getSource();
  if (source && source !== target && hasFlightProtection(target)) hit.setDamage(0);
}
function clearFall(player, state) {
  player.performGraphicInSlot?.(KNOCK_OFF_STUN_SLOT, null);
  state.fall = undefined;
  state.elevation = 0;
}
function tickFall(api, player, state, now) {
  const fall = state.fall;
  const progress = Math.min(1, Math.max(0, (now - fall.started) / KNOCK_OFF_FALL_MS));
  const stunned = api.core.TimerKey && player.getTimers?.()?.has(api.core.TimerKey.STUN);
  if ((progress >= 1 && !stunned) || !same(fall.tile, tile(player.getLocation())) || player.getForceMovement()) {
    clearFall(player, state);
    return;
  }
  fall.progress = progress;
  // The initial blow pushes the rider beyond the body before the slower drop.
  const drift = 1 - (1 - progress) ** 3;
  state.x = fall.fromX + (fall.tile.x * 128 + 64 - fall.fromX) * drift;
  state.y = fall.fromY + (fall.tile.y * 128 + 64 - fall.fromY) * drift;
  state.elevation = fall.height * (1 - progress * progress);
}
function combatFall(api, player, state, keepLocation = false) {
  const previousElevation = state.groundEdge?.burrowing || state.cinematicBurrow !== undefined ? 0 : state.elevation;
  const height = Math.min(1500, Math.max(0, previousElevation + groundedMountSeat(state.mount).y));
  recover(api, player, state);
  if (state.riding || !player.isRegistered() || player.getHitpoints() <= 0) return;
  const anchor = tile(player.getLocation());
  if (publicWorld(api, player) && walkableGround(api.core, anchor, state.travelGround, player)) {
    const footprint = groundQuery(state, false);
    const exit = !keepLocation && state.follower?.isRegistered() && landingExit(api.core, anchor, state, state.rotation,
      side => footprint.clearsBody(anchor, side, state.rotation, KNOCK_OFF_LANDING_CLEARANCE), false, 2);
    if (exit) player.setLocation(new api.core.Location(exit.side.x, exit.side.y, exit.side.z));
    const landing = tile(player.getLocation());
    if (same(landing, anchor) && !keepLocation) removeFollower(api, state);
    if (same(landing, anchor) || exit && same(landing, exit.side)) {
      const seat = exit ? exit.plan.seat : { x: 0, z: 0 };
      state.x = anchor.x * 128 + 64 + seat.x;
      state.y = anchor.y * 128 + 64 + seat.z;
      state.elevation = height;
      state.fall = { phase: "fall", height, started: performance.now(), progress: 0,
        fromX: state.x, fromY: state.y, tile: landing };
    }
  }
  stunRider(api, player, state, "The attack knocks you off your mount and stuns you.");
}
function stunRider(api, player, state, message) {
  player.performAnimation(new api.core.Animation(WOUNDED_RIDER_SEQUENCE, api.core.Priority?.HIGH));
  api.core.CombatFactory?.stunTicks(player, KNOCK_OFF_STUN_TICKS, true, { graphic: null, message: false });
  // The cache's birds run for 4.48 seconds. Keep their own slot so later
  // incoming spell graphics cannot replace them during the six-tick stun.
  if (state.fall) player.performGraphicInSlot?.(KNOCK_OFF_STUN_SLOT,
    new api.core.Graphic(KNOCK_OFF_STUN_GRAPHIC, 0, KNOCK_OFF_STUN_HEIGHT));
  tell(player, message);
  if (subscribers.has(player)) publish(api, player);
}
function interruptTravelForCombat(api, player) {
  const state = states.get(player);
  const before = tile(player.getLocation());
  const wasPlacement = player.isNeedsPlacement();
  if (state?.inTransit) {
    // The native move may have completed immediately before the attack. If so, recover on the destination.
    if (state.transitDestination && same(before, state.transitDestination)) {
      const fit = destinationFit(api.core, state.mount, before, player, state.rotation);
      state.expected = state.lastLanding = state.launchLanding = before;
      state.landingHistory = [];
      state.grounded = true;
      state.travelGround = fit?.permission;
      state.elevation = 0;
    }
    state.inTransit = false;
    state.transitDestination = undefined;
  }
  travel.cancel(player);
  if (state?.riding) {
    tell(player, "Your mount teleport has been interrupted.");
    combatFall(api, player, state, true);
  } else if (state?.boarding) {
    cancelBoarding(api, player, state);
    const x = before.x * 128 + 64, y = before.y * 128 + 64;
    state.x = x;
    state.y = y;
    state.fall = { phase: "fall", height: 0, started: performance.now(), progress: 0, fromX: x, fromY: y, tile: before };
    stunRider(api, player, state, "The attack interrupts your mount teleport and stuns you.");
  }
  // A swing is about to queue its hit. Dismounting at the same authoritative tile must not hide its target from combat.
  if (!wasPlacement && same(before, tile(player.getLocation()))) player.setNeedsPlacement(false);
}
function attackStarted(api,{attacker,target}) {
  if (states.get(attacker)?.riding || hasFlightProtection(target)) return;
  if (travel.has(target)) interruptTravelForCombat(api, target);
  for (const player of new Set([attacker, target])) {
    travel.cancelDeparture(player);
    if (planning(player, "board")) plans.delete(player);
    const state = states.get(player);
    if (state?.boarding) cancelBoarding(api,player,state);
  }
}
function knockOffRider(api, { target, hit }) {
  const state = states.get(target);
  if (!state || target.getHitpoints() <= 0) return;
  const source = hit.getSource();
  if (!source || source === target || hit.getHealthLost() <= 0) return;
  if (travel.has(target)) interruptTravelForCombat(api, target);
  else if (state.riding && state.grounded && !state.inTransit) combatFall(api, target, state);
}
function command(api, { player, parts }) {
  if (!parts[1]) {
    tell(player, MOUNTS.map(m => `${m.id}: ${m.speed} tiles/tick`).join(" | "));
    tell(player, "Developer commands: ::mount <name>, ::mountfly, ::dismount, ::mountdismiss.");
  } else mount(api, player, parts.slice(1).join(" ").toLowerCase());
  return true;
}
function flyCommand(api, { player }) { takeOff(api, player); return true; }
function landCommand(api, { player }) { requestDismount(api, player); return true; }
function dismissCommand(api, event) { dismiss(api, event); return true; }
function startup(api) {
  api.core.CacheDefinitions.registerRigAnimations(RIDER_POSES, SOURCE);
  nextZoneRead=0;
  hasCompletedQuest = (player, key) => {
    const request = { player, key, complete: false };
    api.emitCustomEvent?.("quest:is-complete", request);
    return request.complete === true;
  };
  presetFile=path.join(process.env.GHOST_MOUNTS_DATA_DIR || path.join(__dirname,"data"),"mount-presets.json");presetStamp="";rejectedPresetStamp="";
  readPresets(api);
  ceiling=createClearance(api.core);
  ground=createGround(api.core, { allowed: (p, permission) => publicTile(api.core, p, permission),
    traversalAllowed: (p, permission, player) => permittedTraversal(api.core, p, permission, player), headroom: p => ceiling.headroom(p) });
  zoneFile=path.join(process.env.GHOST_MOUNTS_DATA_DIR || path.join(__dirname,"data"),"mount-zones.json");zoneStamp="";readZones(api);
  timer = setInterval(() => { try { tick(api); } catch (error) { console.error("[Mounts]", error); shutdown(api); } }, 50);
  timer.unref();
}
function registerAssets(api,mounts){
  const cache = api.core.CacheDefinitions;
  const movementOverrides = {
    basTypeId: -1, walkBackSeqId: -1, walkLeftSeqId: -1, walkRightSeqId: -1,
    runSeqId: -1, runBackSeqId: -1, runLeftSeqId: -1, runRightSeqId: -1,
    crawlSeqId: -1, crawlBackSeqId: -1, crawlLeftSeqId: -1, crawlRightSeqId: -1,
    turnLeftSeqId: -1, turnRightSeqId: -1, isInteractable: true,
  };
  const rows = mounts.flatMap(m => [
    {kind:"npc",id:m.npcId,baseId:m.flyingBaseId,fields:{name:m.name,size:1,combatLevel:0,actions:native.mountedActions(m,false),
      ...movementOverrides,isFollower:true,allowTileOverlap:true,transforms:null,drawMapDot:false,widthScale:m.scale,heightScale:m.scale,idleSeqId:isGround(m) ? m.idle : m.fly,walkSeqId:isGround(m) ? m.follow : m.fly,...(m.shadowFaces?.length?{modelFaceFilter:{exclude:m.shadowFaces}}:{}),...paletteFields(m,'flying')}},
    {kind:"npc",id:m.groundId,baseId:m.baseId,fields:{name:`${m.name} companion`,size:1,combatLevel:0,actions:native.companionActions(m),
      ...movementOverrides,isFollower:true,allowTileOverlap:true,transforms:null,drawMapDot:false,rotationSpeed:32,widthScale:m.groundScale,heightScale:m.groundScale,idleSeqId:m.idle,walkSeqId:m.follow,...paletteFields(m,'ground')}},
  ]);
  for (const m of mounts) {
    if (m.groundRideId === undefined) continue;
    const companion = rows.find(row => row.id === m.groundId);
    const shadow = m.baseId === m.flyingBaseId && m.shadowFaces?.length ? { modelFaceFilter: { exclude: m.shadowFaces } } : {};
    rows.push({ ...companion, id: m.groundRideId,
      fields: { ...companion.fields, ...shadow, name: m.name, actions: native.mountedActions(m,true) } });
  }
  for(const m of mounts)if(m.shadowFaces?.length)rows.push({kind:'npc',id:m.shadowId,baseId:m.flyingBaseId,fields:{name:'Projected shadow',actions:[null,null,null,null,null],transforms:null,isInteractable:false,drawMapDot:false,widthScale:m.scale,heightScale:m.scale,modelFaceFilter:{include:m.shadowFaces,flatten:true}}});
  for(const row of rows)if(!cache.getNpc(row.baseId)?.modelIds?.length)throw new Error(`Missing mount asset ${row.baseId}`);
  if (mounts.some(mount => mount.whistle?.travelStyle === "burrow")) rows.push(burrow.dirtDefinition);
  const whistleRows = mounts.filter(mount => mount.whistle).map(native.definition);
  for (const row of whistleRows) {
    if (!cache.hasItem(row.baseId)) throw new Error(`Missing whistle appearance item ${row.baseId}`);
  }
  rows.push(...whistleRows);
  cache.registerCustomDefinitions(rows, SOURCE);
  for (const row of whistleRows) {
    api.core.ItemDefinition.registerCustom(row.id, -1, { tradeable: false, sellable: false, stackable: false, dropable: true });
  }
  const affectedNpcIds = new Set([...MOUNTS, ...mounts].flatMap(mount => [mount.npcId, mount.groundId, mount.shadowId, mount.groundRideId]));
  for (const id of affectedNpcIds) if (id !== undefined) api.core.NpcDefinition?.invalidateCache(id);
}

function publishDefinitions(api) {
  const datasets = api.core.CacheDefinitions.getCustomDefinitionDatasets();
  for (const player of api.core.World?.getPlayers?.() ?? []) {
    for (const dataset of datasets) player?.getPacketSender?.().sendContentData?.('server', [dataset]);
  }
}

function readPresets(api){
  let stamp;
  try{
    const stat=fs.statSync(presetFile,{throwIfNoEntry:false});
    stamp=stat?`${stat.ino}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`:"default";
    if(stamp===presetStamp||stamp===rejectedPresetStamp)return;
    if(stat?.size>MAX_BYTES)throw new Error("Preset file exceeds 1 MiB");
    const document=validatePresets(stat?JSON.parse(fs.readFileSync(presetFile,"utf8")):{version:1,mounts:DEFAULT_MOUNTS},
      id => api.core.CacheDefinitions.getNpc(id)?.modelIds);
    const previous = new Map(MOUNTS.map(mount => [mount.id, mount]));
    const mounts = document.mounts.map(mount => {
      const active = previous.get(mount.id);
      return active && JSON.stringify(active) === JSON.stringify(mount) ? active : mount;
    });
    if (presetsReady && mounts.length === MOUNTS.length && mounts.every((mount,index) => mount === MOUNTS[index])) {
      presetStamp=stamp;rejectedPresetStamp="";return;
    }
    // The cache validates a whole source before replacing its definitions. Do that
    // before changing the active catalogue or disturbing companions.
    registerAssets(api,mounts);
    const byId = new Map(mounts.map(mount => [mount.id,mount]));
    for(const [player,state]of states){
      const current=byId.get(state.mount.id);
      if (current === state.mount) continue;
      plans.delete(player);
      if(state.boarding)cancelBoarding(api,player,state);
      if(state.riding)recover(api,player,state,false);
      travel.cancel(player);
      removeFollower(api,state);
      if(current)state.mount=current;else states.delete(player);
    }
    MOUNTS.splice(0,MOUNTS.length,...mounts);
    presetStamp=stamp;rejectedPresetStamp="";presetsReady=true;ready=zonesReady;
    publishDefinitions(api);
    for(const player of subscribers.keys())sendCatalog(api,player);
  }catch(error){
    rejectedPresetStamp=stamp??"";
    console.error(`[Mounts] Presets rejected${presetsReady?' (keeping the previous catalogue)':''}: ${error.message}`);
  }
}
function shutdown(api) {
  clearInterval(timer); ready = false; zonesReady=false;presetsReady=false;
  for (const player of states.keys()) dismiss(api, { player }, false);
  travel.shutdown();
  subscribers.clear();
  activeStreams.clear();
  searches.clear();
  plans.clear();
  policy=compile();hasCompletedQuest=undefined;zoneFile=undefined;zoneStamp="";
  ceiling=undefined;ground=undefined;
  presetFile=undefined;presetStamp="";rejectedPresetStamp="";
  api.core.CacheDefinitions?.registerRigAnimations?.([], SOURCE);
}
function regionLoaded(event){ceiling?.invalidate(event);}
function processFollower(api, { player }) {
  const state = states.get(player);
  if (!state || state.riding || state.boarding || state.fall) return;
  if (state.mount.whistle && !native.holdsWhistle(player, state.mount)) {
    if (state.follower?.isRegistered()) tell(player, "Your mount leaves. You no longer have its whistle with you.");
    dismiss(api, { player }, false);
    return;
  }
  if (!publicWorld(api, player)) { removeFollower(api, state); return; }
  if (plans.has(player) || travel.isCompanionStaged(state.follower) || followJourney.mode(state.follower)) return;
  startPlan(player, "follow", followSteps(api, player, state));
}
function* followSteps(api, player, state) {
  yield* follow(api, player, state);
  if (state.follower?.isRegistered()) yield* returnFollower(api, player, state);
}

const NATIVE_SERVICES = {mounts:MOUNTS,states,summon,mount,fly:takeOff,touchDown:landMounted,land:requestDismount,dismiss,
  isReady:()=>ready,canArrive:(core,mount,destination,player)=>!!destinationFit(core,mount,destination,player),
  isTraveling:travel.has,isCompanionStaged:travel.isCompanionStaged,isInCombat:inCombat,travel:whistleTravel,
  followMode:followerMode,landFollower};

module.exports = {
  name: "Mounts", category: "@ Ghost Plugins @",
  members: true,
  description: "Lootable mount whistles, native companions, ground riding, flight and cinematic travel.",
  register(api) {
    if (typeof api.core?.CacheDefinitions?.registerRigAnimations !== "function") {
      console.error("[Mounts] Not started. This TSPS server lacks the mount support from https://github.com/RSPSApp/tsps/pull/7776. Install a TSPS build that includes it, then restart the server.");
      return;
    }
    native.attach(api,NATIVE_SERVICES);
    api.onCustomEvent('cache-editor:tools',studioTools.contribute);
    api.onCustomEvent('WorldAdmin:tools',studioTools.shortcut);
    api.onCustomEvent('agent-mcp:register',studioTools.registerMountMcp);
    api.onServerStartup(studioTools.start.bind(null,api));
    api.onServerShutdown(studioTools.stop);
    api.persistAttribute(SELECTED_ATTRIBUTE, "scarab");
    api.onServerStartup(startup.bind(null, api));
    api.onServerShutdown(shutdown.bind(null, api));
    api.onRegionLoaded(regionLoaded);
    api.onCustomEvent("network:plugin-message", receive.bind(null, api));
    api.onCustomEvent("player:immediate-move", immediateFlightClick.bind(null, api));
    api.onCustomEvent("player:world-input", input.bind(null, api));
    api.onCustomEvent("player:before-movement-input", keyboard.bind(null, api));
    api.onCustomEvent("player:movement-input", keyboard.bind(null, api));
    api.onCustomEvent("player:interaction-stop", interactionStopped.bind(null, api));
    api.onCustomEvent("player:sync-view", sync);
    api.onCustomEvent("pets:current", answerFollower);
    api.onCustomEvent("combat:attack-started", attackStarted.bind(null, api));
    api.onCustomEvent("combat:damage-apply", protectFlyingRider);
    api.onCustomEvent("combat:damage-applied", knockOffRider.bind(null, api));
    api.onPlayerProcess(processFollower.bind(null, api));
    api.onPlayerLocationChange(guardWhistleArrival.bind(null, api));
    api.onPlayerDeath(event => dismiss(api, event, false));
    api.onPlayerLogout(disconnect.bind(null, api));
    api.onPlayerDisconnect(disconnect.bind(null, api));
    api.onCanAttack(attackPermission);
    api.registerCommand("mount", command.bind(null, api), api.core.PlayerRights.OWNER, "Developer: test mount boarding");
    api.registerCommand("mountfly", flyCommand.bind(null, api), api.core.PlayerRights.OWNER, "Developer: take flight on a grounded mount");
    api.registerCommand("dismount", landCommand.bind(null, api), api.core.PlayerRights.OWNER, "Developer: test mount landing");
    api.registerCommand("mountdismiss", dismissCommand.bind(null, api), api.core.PlayerRights.OWNER, "Developer: remove mount companion");
  },
  _test: { MOUNTS, canStep, flightSearch, searches, tick, receive, input, mount, startFlight, takeOff, landMounted, landFollower, dismount, requestDismount, summon, native, startup, shutdown, states, subscribers, sync,
    setPolicy:document=>{policy=compile(document, hasCompletedQuest);},clearance,landable,whistleLanding },
};
