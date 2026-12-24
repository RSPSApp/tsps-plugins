"use strict";

const flight = require("./Flight.Mounts");
const burrow = require("./Burrow.Mounts");
const journeys = new Map();
const DIG_TIME = 750;
const EMERGE_TIME = 900;
const GROUND_HOLD = 180;
const AIR_RISE_SPEED = .8;
const RETRY_TIME = 750;
const FOLLOW_RADIUS = 2;
const AIR_RESUME_RADIUS = 4;
const AIR_REPATH_TIME = 200;
const OWNER_MOTION_WINDOW = 850;
const AIR_PACE_RESPONSE = 250;
const WORLD_TICK = 600;

const point = location => ({ x: location.getX(), y: location.getY(), z: location.getZ() });
const same = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y && a.z === b.z;
const range = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const ease = t => t * t * (3 - 2 * t);

function start(api, state, mode, rotation, height, now) {
  const { follower: npc, owner, mount } = state;
  if (!npc?.isRegistered() || journeys.has(npc) || !Number.isFinite(height)) return false;
  const queue = npc.getMovementQueue();
  if (!queue.getMobility().canMove()) return false;
  const expected = point(npc.getLocation());
  npc.setFollowing(null);
  npc.setMobileInteraction(null);
  queue.reset();
  queue.setBlockMovement(true);
  journeys.set(npc, { state, npc, owner, mount, mode, expected, rotation, phase: "lift", started: now, at: now,
    lock: queue.getBlockMovementGeneration(), height, startElevation: 0, elevation: 0,
    x: flight.centre(expected.x), y: flight.centre(expected.y), path: [], speed: 0, targetAt: 0, jumpProgress: 0,
    ownerMotion: mode === "air" ? { tile: point(owner.getLocation()), at: now, speed: 0 } : undefined });
  if (mode === "burrow") burrow.startDig(api, owner, expected);
  return true;
}

function cancel(npc) {
  const journey = journeys.get(npc);
  if (!journey) return;
  journeys.delete(npc);
  if (npc.isRegistered()) {
    const queue = npc.getMovementQueue();
    if (queue.getBlockMovementGeneration() === journey.lock) queue.setBlockMovement(false);
  }
}

function assignPath(journey, path) {
  const edge = journey.edge;
  journey.path = edge ? [edge.to, ...path] : path;
  journey.speeds = flight.endpointSpeeds(journey.mount, edge?.from ?? journey.expected, journey.path);
}

/**
 * Runs one of the rules' searches from where the companion can next change course. `done` gets its result. Until then
 * it stops where the search starts, and looks for no other way.
 */
function seek(api, journey, search, to, done) {
  const from = journey.edge?.to ?? journey.expected;
  const seeking = journey.seeking = {};
  search(api, journey, from, to, result => {
    if (journey.seeking !== seeking) return;
    journey.seeking = undefined;
    done(result);
  });
  if (journey.seeking) assignPath(journey, []);
}

function requestLanding(api, state, rules, done) {
  const journey = journeys.get(state.follower);
  if (!journey || journey.state !== state) { done(false); return; }
  if (journey.landing || journey.seeking?.landing) return;
  seek(api, journey, rules.findLanding, point(journey.owner.getLocation()), plan => {
    if (plan) {
      journey.landing = plan;
      assignPath(journey, plan.path);
    }
    done(!!plan);
  });
  if (journey.seeking) journey.seeking.landing = true;
}

function abandonLanding(journey, now) {
  journey.landing = undefined;
  journey.phase = "lift";
  journey.started = now;
  journey.startElevation = journey.elevation;
  journey.path = [];
  journey.edge = undefined;
  journey.speed = 0;
  journey.target = undefined;
}

function animateLift(journey, now) {
  const burrowing = journey.mode === "burrow";
  const duration = burrowing ? DIG_TIME : Math.max(1, Math.abs(journey.height - journey.startElevation) / AIR_RISE_SPEED);
  const progress = Math.min(1, (now - journey.started) / duration);
  journey.elevation = journey.startElevation + (journey.height - journey.startElevation) * (burrowing ? ease(progress) : progress);
  if (burrowing) journey.jumpProgress = progress < 1 ? .30 * progress : .50;
  if (progress >= 1) journey.phase = "follow";
}

function beginLanding(journey, now) {
  journey.phase = "land";
  journey.started = now;
  journey.startElevation = journey.elevation;
  journey.startRotation = journey.rotation;
  journey.turnDuration = journey.rotation === journey.landing.rotation ? 0 : 300;
  journey.emerging = false;
}

function animateLanding(api, journey, now) {
  const burrowing = journey.mode === "burrow";
  const duration = burrowing ? EMERGE_TIME : Math.max(300, journey.startElevation / AIR_RISE_SPEED);
  const elapsed = now - journey.started;
  const progress = Math.min(1, Math.max(0, (elapsed - journey.turnDuration) / duration));
  const facing = journey.turnDuration ? Math.min(1, elapsed / journey.turnDuration) : 1;
  const turn = flight.angleDelta(journey.startRotation, journey.landing.rotation);
  journey.rotation = (journey.startRotation + Math.round(turn * ease(facing)) + 2048) & 2047;
  journey.elevation = journey.startElevation * (1 - ease(progress));
  if (burrowing && elapsed >= journey.turnDuration) {
    if (!journey.emerging) burrow.up(api, journey.owner, journey.expected);
    journey.emerging = true;
    journey.jumpProgress = .70 + .30 * progress;
  }
  if (progress < 1) return;
  const angle = journey.rotation * Math.PI / 1024;
  const direction = api.core.Direction?.fromDeltas(-Math.round(Math.sin(angle)), -Math.round(Math.cos(angle)));
  if (direction) journey.npc.setDirection?.(direction);
  journey.phase = "hold";
  journey.started = now;
}

function updatePath(api, journey, owner, now, rules) {
  if (journey.landing || journey.seeking) return;
  const air = journey.mode === "air", unchanged = same(owner, journey.target);
  const retryAt = !air || unchanged ? journey.targetAt : (journey.plannedAt ?? -Infinity) + AIR_REPATH_TIME;
  if (now < retryAt || unchanged && journey.path.length) return;
  const radius = air && !journey.path.length ? AIR_RESUME_RADIUS : FOLLOW_RADIUS;
  if (range(journey.expected, owner) <= radius && !journey.edge) {
    assignPath(journey, []);
    return;
  }
  seek(api, journey, rules.route, owner, path => {
    assignPath(journey, path ?? []);
    journey.target = owner;
    journey.plannedAt = now;
    const reached = path?.length && range(path.at(-1), owner) <= FOLLOW_RADIUS;
    journey.targetAt = now + (air && reached ? AIR_REPATH_TIME : RETRY_TIME);
  });
}

function paceAirFollow(journey, owner, now, elapsed) {
  const previous = journey.ownerMotion;
  if (!same(owner, previous.tile)) {
    const step = range(owner, previous.tile);
    // World movement arrives in discrete one- or two-tile updates. Larger
    // relocations provide a new target without implying a running speed.
    const speed = step <= 2 && owner.z === previous.tile.z ?
      step * WORLD_TICK / Math.max(WORLD_TICK, now - previous.at) : 0;
    journey.ownerMotion = { tile: owner, at: now, speed };
  }
  const motion = journey.ownerMotion;
  const gap = flight.length(flight.centre(owner.x) - journey.x, flight.centre(owner.y) - journey.y) / 128;
  const walking = now - motion.at <= OWNER_MOTION_WINDOW ? motion.speed : 0;
  // Match the owner's pace at the trailing distance and close a larger gap
  // without repeatedly braking to a stale tile behind a moving owner.
  const chase = walking ? Math.max(.8, walking + (gap - AIR_RESUME_RADIUS) * .75) : Math.max(2, gap - FOLLOW_RADIUS);
  const desired = journey.landing ? 1 : Math.min(1, chase / journey.mount.speed);
  const current = journey.pace ?? desired;
  journey.pace = current + (desired - current) * Math.min(1, elapsed / AIR_PACE_RESPONSE);
  return journey.pace;
}

function advance(api, journey, elapsed, now, rules, pace) {
  const { core } = api;
  while (elapsed > 0 && journey.path.length) {
    const next = journey.path[0], from = journey.edge?.from ?? journey.expected;
    if (!rules.canStep(core, journey, from, next)) {
      journey.edge = undefined;
      journey.path = [];
      journey.speed = 0;
      journey.plannedAt = now;
      journey.targetAt = now + RETRY_TIME;
      if (journey.landing) abandonLanding(journey, now);
      return;
    }
    if (journey.mode === "air") {
      const height = rules.clearance(core, next, journey.mount);
      if (!Number.isFinite(height)) return;
      if (journey.elevation < height) {
        const climb = Math.min(elapsed, (height - journey.elevation) / AIR_RISE_SPEED);
        journey.elevation = Math.min(height, journey.elevation + climb * AIR_RISE_SPEED);
        elapsed -= climb;
        if (elapsed <= 0) return;
      }
    }
    const x = flight.centre(next.x), y = flight.centre(next.y), dx = x - journey.x, dy = y - journey.y;
    const distance = flight.length(dx, dy);
    journey.edge ??= { from, to: next };
    const motion = flight.step(journey.mount, journey.speed, journey.speeds[0], distance, elapsed * pace);
    const complete = motion.distance === distance;
    if (!complete && motion.distance <= 0) return;
    const time = motion.time / pace;
    if (distance > 0) flight.turn(journey, flight.heading(dx, dy), time);
    journey.x = complete ? x : journey.x + dx * motion.distance / distance;
    journey.y = complete ? y : journey.y + dy * motion.distance / distance;
    journey.moving ||= motion.distance > 0;
    journey.speed = motion.speed;
    elapsed -= time;
    const p = { x: Math.floor(journey.x / 128), y: Math.floor(journey.y / 128), z: next.z };
    if (!same(journey.expected, p)) {
      journey.npc.telejump(new core.Location(p.x, p.y, p.z));
      if (!same(point(journey.npc.getLocation()), p)) {
        cancel(journey.npc);
        rules.remove(api, journey.state);
        return;
      }
      journey.expected = p;
    }
    if (complete) {
      journey.edge = undefined;
      journey.path.shift();
      journey.speeds.shift();
    }
  }
  if (!journey.path.length) journey.speed = 0;
}

function tick(api, now, rules) {
  for (const journey of journeys.values()) {
    const { npc, owner, state } = journey;
    const elapsed = Math.min(150, Math.max(0, now - journey.at));
    journey.at = now;
    journey.moving = false;
    if (!npc.isRegistered() || state.follower !== npc || !rules.valid(api, journey) ||
        !same(point(npc.getLocation()), journey.expected) || npc.getMovementQueue().getBlockMovementGeneration() !== journey.lock) {
      cancel(npc);
      if (state.follower === npc) rules.remove(api, state);
      continue;
    }
    if (journey.phase === "lift") { animateLift(journey, now); continue; }
    if (journey.phase === "land" || journey.phase === "hold") {
      if (!rules.canLand(api.core, journey, journey.landing.anchor, journey.landing.rotation)) abandonLanding(journey, now);
      else if (journey.phase === "land") animateLanding(api, journey, now);
      else if (now - journey.started >= GROUND_HOLD) cancel(npc);
      continue;
    }
    const target = point(owner.getLocation());
    updatePath(api, journey, target, now, rules);
    if (journey.mode === "air") {
      const floor = Math.max(rules.clearance(api.core, journey.expected, journey.mount),
        journey.path[0] ? rules.clearance(api.core, journey.path[0], journey.mount) : 0);
      if (journey.elevation > floor) journey.elevation = Math.max(floor, journey.elevation - elapsed * AIR_RISE_SPEED);
    }
    const pace = journey.mode === "air" ? paceAirFollow(journey, target, now, elapsed) : 1;
    advance(api, journey, elapsed, now, rules, pace);
    if (!journey.path.length && journey.landing && same(journey.expected, journey.landing.anchor)) {
      if (rules.canLand(api.core, journey, journey.landing.anchor, journey.landing.rotation)) beginLanding(journey, now);
      else abandonLanding(journey, now);
    }
  }
}

function presentations(origin) {
  const rows = [];
  for (const j of journeys.values()) {
    if (j.expected.z !== origin.z || range(j.expected, origin) > 32) continue;
    const landing = j.phase === "land" || j.phase === "hold";
    rows.push({ index: j.npc.getIndex(), mount: j.mount.id, following: j.mode,
      typeId: j.mode === "air" && j.elevation > 0 ? j.mount.npcId : j.mount.groundId,
      x: j.x, y: j.y, z: j.expected.z, elevation: j.elevation, rotation: j.rotation, moving: j.moving === true,
      ...(landing ? { arriving: true } : {}),
      ...(j.mode === "burrow" && j.phase !== "hold" ? { burrowing: true, jumpProgress: j.jumpProgress } : {}) });
  }
  return rows;
}

module.exports = { start, cancel, tick, requestLanding, presentations, mode: npc => journeys.get(npc)?.mode };
