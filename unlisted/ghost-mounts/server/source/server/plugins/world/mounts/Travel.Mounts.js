"use strict";

const { blendAngle } = require("../../../../client/game/plugins/mounts/MountGeometry.mjs");
const { BURROW_DIG_END, BURROW_EMERGE_START } = require("../../../../client/game/plugins/mounts/MountBurrow.mjs");
const { CINEMATIC_TAKEOFF_TIME, CINEMATIC_APPROACH_TIME, CINEMATIC_DESCENT_TIME,
  cinematicDeparturePosition, cinematicArrivalPosition } = require("../../../../client/game/plugins/mounts/MountFlight.mjs");
const { centre } = require("./Flight.Mounts");
const burrow = require("./Burrow.Mounts");
const { groundSpeed, planGroundCompanion, startGroundCompanion, tickGroundCompanion } = require("./GroundTravel.Mounts");
const FADE_SLOT = (161 << 16) | 1;
const FADE_GROUP = 174;
const FADE_SCRIPT = 948;
const FADE_CYCLES = 38;
const FADE_TIME = FADE_CYCLES * 20 + 140;
const BOARDING_TIMEOUT = 24000;
const COMPANION_TRAVEL_TIME = 1800;
const COMPANION_APPROACH_TIME = 1150;
const COMPANION_TOUCHDOWN_HOLD = 100;
const COMPANION_FORWARD_TILES = 7;
const COMPANION_DEPARTURE_TILES = 13;
const COMPANION_WALK_TIME = 420;
const COMPANION_OUTBOUND_TIME = 1400;
const COMPANION_OUTBOUND_CLIMB = 700;
const COMPANION_INVISIBLE_HOLD = 180;
const SCENE_TIMEOUT = 6000;
const BURROW_DIG_TIME = 750;
const BURROW_DEPARTURE_TIME = BURROW_DIG_TIME + 750;
const BURROW_ARRIVAL_HOLD = FADE_TIME + 150;
const BURROW_EMERGE_TIME = 900;
const BURROW_ARRIVAL_PROGRESS = .50;
const TRIP_TIMEOUT = 8000;
const FORWARD_TILES = 3;
const DIRECTIONS = [[0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1]];
const trips = new Map();
const companions = new Map();
let nextArrivalToken = Date.now();

const smooth = value => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

function nearbyRuntimeObjects(core, origin) {
  const objects = [];
  for (let mx = (origin.x >> 6) - 1; mx <= (origin.x >> 6) + 1; mx++) {
    for (let my = (origin.y >> 6) - 1; my <= (origin.y >> 6) + 1; my++) {
      for (const object of core.ObjectManager?.objectsInRegion?.(mx, my) ?? []) {
        if (object.getPrivateArea()) continue;
        const loc = core.CacheDefinitions.getObject(object.getId());
        const position = object.getLocation();
        const rotated = (object.getFace() & 1) !== 0;
        const width = (rotated ? loc?.sizeY : loc?.sizeX) ?? 1;
        const depth = (rotated ? loc?.sizeX : loc?.sizeY) ?? 1;
        objects.push({ x: position.getX(), y: position.getY(), width, depth });
      }
    }
  }
  return objects;
}

function clearOfRuntimeObjects(objects, point) {
  return !objects.some(({ x, y, width, depth }) =>
    point.x >= x - 1 && point.x < x + width + 1 &&
    point.y >= y - 1 && point.y < y + depth + 1);
}

function planCorridor(core, origin, mount, rotation, groundStep, canStep, clearance, {
  verticalOnly = false, airborne = false, companion = false, companionWalk,
} = {}) {
  const objects = nearbyRuntimeObjects(core, origin);
  const originHeight = clearance(core, origin);
  if (!Number.isFinite(originHeight) || originHeight >= 1296 || !clearOfRuntimeObjects(objects, origin)) return null;
  const facing = (Math.round(rotation / 256) + 8) % 8;
  const high = Math.max(800, mount.flightHeight + 240);
  let best = { rotation, path: [], height: originHeight, high: Math.max(high, originHeight + 100), airborne };
  if (verticalOnly) return best;
  const range = companionWalk ? COMPANION_DEPARTURE_TILES : companion ? COMPANION_FORWARD_TILES : FORWARD_TILES;
  // Prefer the facing direction, then try progressively wider turns for a clear run.
  for (const offset of [0, 1, -1, 2, -2, 3, -3, 4]) {
    const heading = (facing + offset + 8) % 8, [dx, dy] = DIRECTIONS[heading];
    const path = [];
    let height = originHeight, from = origin;
    for (let step = 1; step <= range; step++) {
      const to = { x: origin.x + dx * step, y: origin.y + dy * step, z: 0 };
      if (!airborne && !groundStep(core, from, to) || !canStep(core, from, to) || !clearOfRuntimeObjects(objects, to)) break;
      const nextHeight = clearance(core, to);
      if (!Number.isFinite(nextHeight)) break;
      height = Math.max(height, nextHeight);
      path.push(to);
      from = to;
    }
    if (!path.length) continue;
    const walk = companionWalk?.(origin, path[0]) === true;
    if ((walk && !best.walk) || (walk === !!best.walk && path.length > best.path.length)) {
      best = { rotation: heading * 256, path, height, high: Math.max(high, height + 100), airborne, ...(walk ? { walk: true } : {}) };
    }
    if (path.length === range && (!companionWalk || walk)) break;
  }
  return best;
}

function fade(player, out) {
  return player.getPacketSender().mountSubInterface(FADE_SLOT, FADE_GROUP, 1, {
    postScripts: [{ scriptId: FADE_SCRIPT, args: out ? [0, 255, 0, 0, FADE_CYCLES] : [0, 0, 0, 255, FADE_CYCLES] }],
  });
}

function ownsFade(player, trip) {
  return trip.fade && player.getPacketSender().getSubInterfaceAt(FADE_SLOT) === trip.fade;
}

function fadeAvailable(player) {
  return !player.getPacketSender().getSubInterfaceAt(FADE_SLOT);
}

function release(player, trip) {
  const queue = player.getMovementQueue();
  if (trip.lock !== undefined && queue.getBlockMovementGeneration() === trip.lock) queue.setBlockMovement(false);
  trip.lock = undefined;
}

function hold(player, trip) {
  const queue = player.getMovementQueue();
  queue.reset();
  queue.walkToReset();
  queue.setBlockMovement(true);
  trip.lock = queue.getBlockMovementGeneration();
}

function cancel(player) {
  const trip = trips.get(player);
  if (!trip) return;
  trips.delete(player);
  release(player, trip);
  trip.cancelTeleport?.();
  trip.cancelTeleport = undefined;
  abortTransit(trip);
  if (trip.state?.cinematicBurrow !== undefined) {
    delete trip.state.cinematicBurrow;
    trip.state.elevation = 0;
  }
  if (trip.fade) player.getPacketSender().closeSubInterfaceMount(trip.fade);
}

function abortTransit(trip) {
  if (trip.transitAborted || !trip.rider?.inTransit) return;
  trip.transitAborted = true;
  trip.abortTransit?.(trip);
}

function cancelDeparture(player) {
  if (["boarding", "departure"].includes(trips.get(player)?.phase)) cancel(player);
}

function begin(api, player, trip) {
  if (!fadeAvailable(player) || !trip.state && !trip.prepareDeparture) return false;
  trips.set(player, trip);
  if (trip.prepareDeparture) {
    trip.phase = "boarding";
    trip.deadline = trip.now + BOARDING_TIMEOUT;
    return true;
  }
  startDeparture(api, player, trip, trip.now);
  return true;
}

function startDeparture(api, player, trip, now) {
  hold(player, trip);
  trip.area = player.getPrivateArea();
  trip.phase = "departure";
  trip.now = now;
  const { state, corridor } = trip;
  trip.stationary = corridor?.stationary === true;
  trip.start = { x: state.x, y: state.y, elevation: state.elevation, rotation: state.rotation };
  if (trip.burrowing) {
    state.cinematicBurrow = 0;
    burrow.startDig(api, player, trip.origin);
  } else if (!trip.stationary) {
    trip.corridor = { ...corridor, high: Math.max(corridor.high, state.elevation + 300) };
  }
}

function sameTile(location, tile) {
  return location.getX() === tile.x && location.getY() === tile.y && location.getZ() === tile.z;
}

function stillClear(core, origin, corridor, allowed, rules, player) {
  const objects = nearbyRuntimeObjects(core, origin);
  const originAllowed = corridor.airborne ? rules.canFlyFrom ?? allowed : allowed;
  if (!originAllowed(core, origin, player) || !clearOfRuntimeObjects(objects, origin) || rules.clearance(core, origin) > corridor.height) return false;
  let from = origin;
  for (const to of corridor.path) {
    if (!corridor.airborne && !rules.groundStep(core, from, to, player) || !rules.canStep(core, from, to, player) ||
        !clearOfRuntimeObjects(objects, to) || rules.clearance(core, to) > corridor.height) return false;
    from = to;
  }
  return true;
}

function fine(tile) {
  return { x: centre(tile.x), y: centre(tile.y) };
}

function animateDeparture(trip, elapsed) {
  const { state, corridor, origin, start } = trip;
  const end = corridor.path.at(-1) ?? origin;
  const position = cinematicDeparturePosition(start, fine(end), corridor, elapsed, CINEMATIC_TAKEOFF_TIME + FADE_TIME, fine(origin));
  state.cinematicMoving = position.x !== state.x || position.y !== state.y;
  state.rotation = blendAngle(start.rotation, corridor.rotation, smooth(elapsed / 350));
  Object.assign(state, position);
}

function handoff(api, player, trip, now, recover) {
  release(player, trip);
  if (!trip.recheck()) {
    if (trip.state) recover(api, player, trip.state);
    else cancel(player);
    return;
  }
  trip.dismiss(api, player, trip);
  trip.heading = trip.state.rotation;
  trip.rider = trip.state;
  trip.state = undefined;
  trip.phase = "transit";
  trip.deadline = now + TRIP_TIMEOUT;
  const cancelTeleport = trip.teleport(() => {
    if (trips.get(player) !== trip) return;
    trip.cancelTeleport = undefined;
    trip.phase = "arrived";
  });
  if (trips.get(player) === trip && trip.phase === "transit") trip.cancelTeleport = cancelTeleport;
  else if (trips.get(player) !== trip) cancelTeleport?.();
}

function reveal(player, trip, now, phase) {
  trip.fade = fade(player, false);
  trip.phase = phase;
  trip.deadline = now + FADE_TIME;
}

function interruptArrival(player) {
  const trip = trips.get(player);
  if (!trip) return;
  const now = performance.now();
  if (ownsFade(player, trip) && (trip.phase === "await-scene" ||
      (trip.phase === "landing" && now < trip.deadline))) {
    release(player, trip);
    trip.state = undefined;
    if (trip.phase === "await-scene") reveal(player, trip, now, "reveal");
    else trip.phase = "reveal";
  } else cancel(player);
}

function arrivalReady(player, token) {
  const trip = trips.get(player);
  if (trip?.phase === "await-scene" && token === trip.state.arrival.token) trip.sceneReady = true;
}

function burrowDepth(mount) {
  const riderHeight = (mount.groundRiderY ?? mount.riderY) + 200;
  return Math.max(256, riderHeight, (mount.jumpBounds?.height ?? mount.walkBounds?.height ?? 0) + 32);
}

function animateDig(state, elapsed) {
  const progress = Math.min(1, elapsed / BURROW_DIG_TIME);
  state.elevation = -burrowDepth(state.mount) * smooth(progress);
  // Leave visible clods above the buried pair before the fade and through it.
  const buried = smooth((elapsed - BURROW_DIG_TIME) / (BURROW_DEPARTURE_TIME + FADE_TIME - BURROW_DIG_TIME));
  state.cinematicBurrow = BURROW_DIG_END * progress + (.65 - BURROW_DIG_END) * buried;
}

function stageBurrowArrival(state) {
  state.elevation = -burrowDepth(state.mount);
  state.cinematicBurrow = BURROW_ARRIVAL_PROGRESS;
}

function animateBurrowArrival(api, player, trip, now) {
  const { state, destination, landingAt } = trip;
  const elapsed = now - landingAt;
  if (elapsed < BURROW_ARRIVAL_HOLD) {
    state.cinematicBurrow = BURROW_ARRIVAL_PROGRESS + (.69 - BURROW_ARRIVAL_PROGRESS) * smooth(elapsed / BURROW_ARRIVAL_HOLD);
    return false;
  }
  if (trip.emergeAt === undefined) {
    trip.emergeAt = now;
    burrow.up(api, player, destination);
  }
  const progress = Math.min(1, (now - trip.emergeAt) / BURROW_EMERGE_TIME);
  state.elevation = progress >= 1 ? 0 : -burrowDepth(state.mount) * (1 - smooth(progress));
  state.cinematicBurrow = BURROW_EMERGE_START + (1 - BURROW_EMERGE_START) * progress;
  state.arrival.progress = progress;
  return progress >= 1;
}

function animateLanding(trip, elapsed) {
  const { state, destination, arrivalPlan } = trip;
  if (arrivalPlan.stationary) return elapsed >= FADE_TIME;
  const { x, y, elevation, progress } = cinematicArrivalPosition(fine(state.arrival.from), fine(destination),
    arrivalPlan, elapsed, CINEMATIC_APPROACH_TIME, CINEMATIC_DESCENT_TIME);
  state.cinematicMoving = x !== state.x || y !== state.y;
  state.x = x;
  state.y = y;
  state.elevation = elevation;
  state.arrival.progress = progress;
  return elapsed >= CINEMATIC_DESCENT_TIME;
}

function startArrival(api, player, trip, now, rules) {
  const queue = player.getMovementQueue();
  const canStage = sameTile(player.getLocation(), trip.destination) && !player.getForceMovement() &&
    queue.getMobility().canMove() && !player.getCombat().getAttacker() && !player.getCombat().getTarget();
  const plan = { heading: trip.heading };
  if (trip.burrowing || trip.stationary) {
    Object.assign(plan, { burrowing: trip.burrowing, stationary: trip.stationary,
      rotation: trip.heading, from: trip.destination, path: [], height: 0, high: 0 });
  }
  const arrival = canStage && rules.startArrival(api, player, trip.mount, trip.destination,
    plan, now, ++nextArrivalToken, trip);
  if (!arrival) {
    abortTransit(trip);
    if (trips.get(player) === trip) reveal(player, trip, now, "reveal");
    return;
  }
  trip.state = arrival.state;
  trip.arrivalPlan = arrival.plan;
  trip.arrivalArea = player.getPrivateArea();
  hold(player, trip);
  trip.phase = "await-scene";
  trip.deadline = now + SCENE_TIMEOUT;
}

function tickArrival(api, player, trip, now, rules) {
  const queue = player.getMovementQueue(), state = trip.state;
  const stationary = trip.arrivalPlan.burrowing || trip.arrivalPlan.stationary;
  const clear = stationary ? rules.canArrive(api.core, trip.destination, trip, player)
    : stillClear(api.core, trip.destination, trip.arrivalPlan, (core, point) => rules.canArrive(core, point, trip, player), rules, player);
  if (!ownsFade(player, trip) || !sameTile(player.getLocation(), trip.destination) ||
      player.getPrivateArea() !== trip.arrivalArea || player.getForceMovement() || player.isTeleportingReturn?.() ||
      player.getCombat().getAttacker() || player.getCombat().getTarget() || !state.follower?.isRegistered() ||
      queue.getBlockMovementGeneration() !== trip.lock || !clear) {
    rules.recover(api, player, state, false);
    return;
  }
  if (trip.phase === "await-scene") {
    if (trip.sceneReady) {
      reveal(player, trip, now, "landing");
      trip.landingAt = now;
    } else if (now >= trip.deadline) {
      release(player, trip);
      rules.finishArrival(api, player, false);
      if (trips.get(player) === trip) reveal(player, trip, now, "reveal");
    }
    return;
  }
  const finished = trip.arrivalPlan.burrowing ? animateBurrowArrival(api, player, trip, now)
    : animateLanding(trip, now - trip.landingAt);
  if (finished) {
    delete state.cinematicBurrow;
    rules.finishArrival(api, player, true);
    cancel(player);
  }
}

function tick(api, now, rules) {
  tickCompanions(api, now, rules);
  for (const [player, trip] of trips) {
    if (!player.isRegistered() || player.getHitpoints() <= 0) {
      cancel(player);
      continue;
    }
    if (trip.phase === "boarding") {
      if (now >= trip.deadline || !fadeAvailable(player) || player.getForceMovement() ||
          player.getCombat().getAttacker() || player.getCombat().getTarget()) {
        cancel(player);
        continue;
      }
      const departure = trip.prepareDeparture(now);
      if (departure === undefined) continue;
      if (departure === null) { cancel(player); continue; }
      Object.assign(trip, departure);
      startDeparture(api, player, trip, now);
      continue;
    }
    if (trip.phase === "arrived" && !player.isNeedsPlacement()) {
      if (!ownsFade(player, trip)) {
        cancel(player);
        continue;
      }
      startArrival(api, player, trip, now, rules);
      continue;
    }
    if (trip.phase === "await-scene" || trip.phase === "landing") {
      tickArrival(api, player, trip, now, rules);
      continue;
    }
    if (trip.phase !== "departure") {
      if (now >= trip.deadline) cancel(player);
      continue;
    }
    const queue = player.getMovementQueue();
    const fromGround = trip.burrowing || trip.stationary;
    const clear = fromGround
      ? rules.canDepartGround?.(api.core, trip.origin, trip) ?? rules.landable(api.core, trip.origin, player)
      : stillClear(api.core, trip.origin, trip.corridor, rules.landable, rules, player);
    if (player.getPrivateArea() !== trip.area || !sameTile(player.getLocation(), trip.origin) || player.getForceMovement()
        || player.isTeleportingReturn?.() || queue.getBlockMovementGeneration() !== trip.lock
        || (trip.fade ? !ownsFade(player, trip) : !fadeAvailable(player))
        || !trip.state.follower?.isRegistered() || !clear) {
      rules.recover(api, player, trip.state);
      continue;
    }
    const elapsed = now - trip.now;
    const departureTime = trip.burrowing ? BURROW_DEPARTURE_TIME : trip.stationary ? 300 : CINEMATIC_TAKEOFF_TIME;
    if (!trip.fade && elapsed >= departureTime) {
      trip.fade = fade(player, true);
      trip.blackAt = now + FADE_TIME;
    }
    if (trip.burrowing) animateDig(trip.state, elapsed);
    else if (!trip.stationary) {
      const visualElapsed = trip.fade ? CINEMATIC_TAKEOFF_TIME + (now - (trip.blackAt - FADE_TIME)) : elapsed;
      animateDeparture(trip, visualElapsed);
    }
    if (trip.fade && now >= trip.blackAt) handoff(api, player, trip, now, rules.recover);
  }
}

function stageCompanion(api, npc, { origin, mount, corridor, arriving, now, complete, permission, startRotation, companionWalk,
  groundQuery, validOwner }) {
  if (!corridor || !npc?.isRegistered() || companions.has(npc)) return false;
  const queue = npc.getMovementQueue();
  if (corridor.ground && (!groundQuery || !queue.getMobility().canMove() || validOwner?.() === false)) return false;
  npc.setFollowing(null);
  npc.setMobileInteraction(null);
  queue.reset();
  queue.setBlockMovement(true);
  const stage = {
    npc, origin, mount, corridor, arriving, started: now, complete, permission, groundQuery, validOwner,
    lock: queue.getBlockMovementGeneration?.(),
  };
  if (corridor.ground) {
    companions.set(npc, stage);
    startGroundCompanion(api.core, stage, now);
    return true;
  }
  stage.rotation = arriving && !corridor.burrowing ? (corridor.rotation + 1024) & 2047 : corridor.rotation;
  stage.end = fine(corridor.path.at(-1) ?? origin);
  stage.start = { ...fine(origin), elevation: 0 };
  if (!arriving && !corridor.burrowing) {
    const walk = corridor.walk ? corridor.path[0] : undefined;
    const initialRotation = startRotation ?? corridor.rotation;
    const angle = Math.abs(((corridor.rotation - initialRotation + 1024) & 2047) - 1024);
    const turnTime = walk ? 480 * angle / 1024 : 0;
    const groundTime = turnTime + (walk ? COMPANION_WALK_TIME : 0);
    stage.departure = {
      initialRotation, turnTime, groundTime, walk, companionWalk,
      launch: walk ? { ...fine(walk), elevation: 0 } : stage.start,
      firstEnd: fine(corridor.path[Math.min(corridor.path.length, COMPANION_FORWARD_TILES) - 1] ?? origin),
      finishAt: groundTime + COMPANION_TRAVEL_TIME + COMPANION_OUTBOUND_TIME + COMPANION_INVISIBLE_HOLD,
    };
  }
  companions.set(npc, stage);
  if (corridor.burrowing && !arriving) {
    const owner = npc.getOwner?.();
    if (owner?.getPacketSender) burrow.startDig(api, owner, origin);
  }
  positionCompanion(stage, now);
  return true;
}

function companionDeparturePosition(stage, elapsed) {
  const { departure, corridor, start, end } = stage;
  const { launch, groundTime, turnTime, initialRotation, firstEnd } = departure;
  if (elapsed < groundTime) {
    stage.rotation = turnTime ? blendAngle(initialRotation, corridor.rotation, smooth(elapsed / turnTime)) : corridor.rotation;
    const walk = smooth((elapsed - turnTime) / COMPANION_WALK_TIME);
    return { x: start.x + (launch.x - start.x) * walk, y: start.y + (launch.y - start.y) * walk, elevation: 0, scale: 1 };
  }
  const airborneTime = elapsed - groundTime;
  const liftTime = COMPANION_TRAVEL_TIME * .31;
  if (airborneTime < COMPANION_TRAVEL_TIME) {
    const lift = cinematicDeparturePosition(launch, firstEnd, corridor, Math.min(airborneTime, liftTime), COMPANION_TRAVEL_TIME);
    const advance = (Math.max(0, airborneTime - liftTime) / (COMPANION_TRAVEL_TIME - liftTime)) ** 1.6;
    const flight = {
      x: lift.x + (firstEnd.x - lift.x) * advance,
      y: lift.y + (firstEnd.y - lift.y) * advance,
      elevation: lift.elevation + (corridor.high - lift.elevation) * advance,
    };
    // A cliff or fence can leave room to lift off without room to turn on the ground.
    stage.rotation = departure.walk ? corridor.rotation
      : blendAngle(initialRotation, corridor.rotation, smooth((flight.elevation - 32) / 164));
    return { ...flight, scale: 1 };
  }
  stage.rotation = corridor.rotation;
  const outward = Math.min(1, (airborneTime - COMPANION_TRAVEL_TIME) / COMPANION_OUTBOUND_TIME);
  const advance = 1 - (1 - outward) ** 1.6;
  return {
    x: firstEnd.x + (end.x - firstEnd.x) * advance,
    y: firstEnd.y + (end.y - firstEnd.y) * advance,
    elevation: corridor.high + COMPANION_OUTBOUND_CLIMB * advance,
    scale: (1 - advance) / (1 + advance * 2),
  };
}

function positionCompanion(stage, now) {
  const elapsed = Math.max(0, now - stage.started);
  if (stage.corridor.burrowing) {
    const ratio = Math.min(1, elapsed / COMPANION_TRAVEL_TIME);
    stage.jumpProgress = stage.arriving ? .65 + .35 * ratio : .34 * ratio;
    const visible = stage.arriving ? smooth((stage.jumpProgress - .70) / .30) : 1 - smooth(stage.jumpProgress / .30);
    stage.position = { ...stage.start, elevation: -burrowDepth(stage.mount) * (1 - visible) };
    stage.moving = false;
    return;
  }
  const next = stage.arriving
    ? cinematicArrivalPosition(stage.end, stage.start, stage.corridor, elapsed, COMPANION_APPROACH_TIME, COMPANION_TRAVEL_TIME - COMPANION_TOUCHDOWN_HOLD)
    : companionDeparturePosition(stage, elapsed);
  stage.moving = !!stage.position && (next.x !== stage.position.x || next.y !== stage.position.y);
  stage.position = { x: next.x, y: next.y, elevation: next.elevation, ...(next.scale !== undefined ? { scale: next.scale } : {}) };
}

function finishCompanion(npc, notify, success = false) {
  const stage = companions.get(npc);
  if (!stage) return;
  companions.delete(npc);
  if (npc.isRegistered()) {
    const queue = npc.getMovementQueue();
    if (queue.getBlockMovementGeneration?.() === stage.lock) queue.setBlockMovement(false);
  }
  if (notify) stage.complete?.(success);
}

function tickCompanions(api, now, rules) {
  for (const [npc, stage] of companions) {
    if (stage.ground) {
      const finished = tickGroundCompanion(api.core, stage, now);
      if (finished !== undefined) finishCompanion(npc, true, finished);
      continue;
    }
    const owner = npc.getOwner?.();
    const elapsed = now - stage.started;
    const departure = stage.departure;
    const valid = npc.isRegistered() && sameTile(npc.getLocation(), stage.origin) &&
      npc.getMovementQueue().getBlockMovementGeneration?.() === stage.lock &&
      (!departure?.walk || elapsed >= departure.groundTime || departure.companionWalk?.(stage.origin, departure.walk)) &&
      (stage.corridor.burrowing
        ? rules.canCompanionBurrow?.(api.core, stage.origin, stage, owner) ?? rules.landable(api.core, stage.origin, owner)
        : stillClear(api.core, stage.origin, stage.corridor, rules.landable, rules, owner));
    if (!valid) {
      finishCompanion(npc, true);
      continue;
    }
    if (stage.arriving && !stage.corridor.burrowing && !stage.touchedDown && elapsed >= COMPANION_TRAVEL_TIME - COMPANION_TOUCHDOWN_HOLD) {
      // Expose the ground pose before releasing the NPC to native following.
      const [dx, dy] = DIRECTIONS[Math.round(stage.rotation / 256) % 8];
      if (api.core.Direction) npc.setDirection?.(api.core.Direction.fromDeltas(dx, dy));
      stage.touchedDown = true;
    }
    if (elapsed >= (departure?.finishAt ?? COMPANION_TRAVEL_TIME)) {
      finishCompanion(npc, true, true);
      continue;
    }
    positionCompanion(stage, now);
    if (stage.corridor.burrowing && stage.arriving && stage.jumpProgress >= .70 && !stage.emerged) {
      stage.emerged = true;
      if (owner?.getPacketSender) burrow.up(api, owner, stage.origin);
    }
  }
}

function companionPresentations(origin, radius = 32) {
  const rows = [];
  for (const stage of companions.values()) {
    const tile = stage.ground ? stage.corridor.path[stage.ground.index] : stage.origin;
    if (origin && (tile.z !== origin.z || Math.max(Math.abs(tile.x - origin.x), Math.abs(tile.y - origin.y)) > radius)) continue;
    rows.push({
      index: stage.npc.getIndex(), typeId: stage.position.elevation > 0 ? stage.mount.npcId : stage.mount.groundId,
      mount: stage.mount.id, arriving: stage.arriving,
      ...stage.position, z: stage.origin.z,
      rotation: stage.rotation,
      moving: stage.moving,
      ...(stage.corridor.burrowing ? { burrowing: true, jumpProgress: stage.jumpProgress,
        sequence: stage.arriving ? stage.mount.emergeNpcSeq : stage.mount.digNpcSeq } : {}),
    });
  }
  return rows;
}

function shutdown() {
  for (const player of trips.keys()) cancel(player);
  for (const npc of companions.keys()) finishCompanion(npc, true);
}

module.exports = {
  planCorridor, planGroundCompanion, groundSpeed, begin, tick, cancel, cancelDeparture, interruptArrival, fadeAvailable, arrivalReady, stageBurrowArrival, shutdown,
  stageCompanion, companionPresentations, cancelCompanion: npc => finishCompanion(npc, false),
  isCompanionStaged: npc => companions.has(npc),
  awaitingBoarding: player => trips.get(player)?.phase === "boarding",
  has: player => trips.has(player),
};
