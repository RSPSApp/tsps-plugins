"use strict";

const { blendAngle } = require("../../../../client/game/plugins/mounts/MountGeometry.mjs");
const { angleDelta, centre } = require("./Flight.Mounts");
const { createSearch, distance } = require("./Navigation.Mounts");

const GROUND_SPEED_LIMIT = 2.35; // Tiles per 600 ms game tick. Players run at two.
const GROUND_SPEED_MIN = 2.15;
const OFFSCREEN_DISTANCE = 16;
const MAX_EXIT_DISTANCE = 20;
const MAX_DETOUR = 8;
const MAX_NODES = 2000;
const TURN_MS_PER_UNIT = 0.4;
const FINISH_HOLD_MS = 200;
const HEADINGS = [0, 1, -1, 2, -2, 3, -3, 4];
const DIRECTIONS = [[0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1]];

const opposite = rotation => (rotation + 1024) & 2047;
const fine = point => ({ x: centre(point.x), y: centre(point.y), elevation: 0 });
const key = ({ x, y, rotation }) => (x * 16384 + y) * 2048 + rotation;
const smooth = t => t * t * (3 - 2 * t);

const groundSpeed = mount => Math.max(GROUND_SPEED_MIN, Math.min(GROUND_SPEED_LIMIT, mount.speed));

function nextPoint(from, direction) {
  const [dx, dy] = DIRECTIONS[direction];
  return { x: from.x + dx, y: from.y + dy, z: from.z, rotation: direction * 256 };
}

function canWalk(query, from, to, owner) {
  const { rotation } = to;
  if (!query.clearsBody(to, owner, rotation, 0)) return false;
  // A companion that already shares the owner's tile can step away from it.
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  if (query.clearsBody(from, owner, rotation, 0) && !query.clearsBody(middle, owner, rotation, 0)) return false;
  const edge = query.edge(from, to);
  return edge?.jumpHeight === 0 && edge.rotation === rotation;
}

/** Steps for the riders' shared search time. See Searches.Mounts.js. */
function* planGroundCompanion(origin, owner, rotation, arriving, query, offscreenDistance = OFFSCREEN_DISTANCE) {
  if (origin.z !== owner.z || !query.stand(origin, rotation)) return null;
  const radius = Math.min(MAX_EXIT_DISTANCE, Math.max(OFFSCREEN_DISTANCE, offscreenDistance));
  const preferred = arriving ? opposite(rotation) : rotation;
  const order = HEADINGS.map(offset => (Math.round(preferred / 256) + offset + 8) % 8);
  const start = { ...origin, rotation };
  const startDistance = distance(start, owner);
  const targetDistance = Math.max(radius, startDistance + 1);
  const goal = point => distance(point, owner) >= targetDistance;
  // The arrival approaches an empty anchor and stops facing the last leg.
  const walk = (from, to) => canWalk(query, arriving && (from === start || from.g === 0)
    ? { ...from, rotation: to.rotation } : from, to, owner);

  function corridor(outward) {
    const offscreen = distance(outward.at(-1), owner) >= offscreenDistance;
    // The ground footprint is symmetric around its center. Reversing the
    // cleared departure also clears the turns and edges of the approach.
    const path = arriving ? outward.reverse().map((point, i, reversed) =>
      ({ ...point, rotation: opposite((reversed[i - 1] ?? point).rotation) })) : outward;
    return { ground: true, path, offscreen };
  }

  // Most calls can use a straight run. Search around obstacles only when all
  // direct lanes close before they reach the edge of the view.
  for (const direction of order) {
    yield;
    const line = [start];
    for (let step = 0; step < radius + 2; step++) {
      const from = line.at(-1), next = nextPoint(from, direction);
      if (!walk(from, next)) break;
      line.push(next);
      if (goal(next)) return corridor(line);
    }
  }

  const search = yield createSearch(start, owner, walk, {
    accept: goal,
    candidate: point => distance(point, start) > 0,
    heuristic: point => Math.max(0, targetDistance - distance(point, owner)),
    neighbors: from => order.map(direction => nextPoint(from, direction)),
    keyOf: key,
    limit: MAX_NODES,
    maxDistance: radius + MAX_DETOUR,
  });
  const path = search.path();
  return path?.length ? corridor([start, ...path]) : null;
}

function face(core, npc, rotation) {
  const [dx, dy] = DIRECTIONS[Math.round(rotation / 256) % 8];
  const direction = core.Direction?.fromDeltas(dx, dy);
  if (direction) npc.setDirection?.(direction);
}

function place(core, npc, point) {
  const location = npc.getLocation();
  if (location.getX() !== point.x || location.getY() !== point.y || location.getZ() !== point.z) {
    npc.telejump(new core.Location(point.x, point.y, point.z));
  }
  face(core, npc, point.rotation);
}

function startGroundCompanion(core, stage, now) {
  const { npc, corridor, arriving, mount } = stage;
  const start = corridor.path[0];
  stage.ground = { index: 0, elapsed: 0, at: now, stepTime: 600 / groundSpeed(mount) };
  stage.rotation = start.rotation;
  stage.position = { ...fine(start), ...(arriving ? {} : { scale: 1 }) };
  stage.moving = false;
  place(core, npc, start);
}

function tickGroundCompanion(core, stage, now) {
  const { npc, corridor, arriving, ground, groundQuery, validOwner } = stage;
  const { path } = corridor;
  if (!npc.isRegistered() || validOwner?.() === false ||
      npc.getMovementQueue().getBlockMovementGeneration?.() !== stage.lock) return false;
  const location = npc.getLocation();
  const current = path[ground.index];
  if (location.getX() !== current.x || location.getY() !== current.y || location.getZ() !== current.z) return false;
  const query = groundQuery();
  stage.moving = false;
  let remaining = Math.min(150, Math.max(0, now - ground.at));
  ground.at = now;
  while (ground.index < path.length - 1) {
    const from = path[ground.index], to = path[ground.index + 1];
    const edge = query.edge(from, to);
    if (edge?.jumpHeight !== 0 || edge.rotation !== to.rotation) return false;
    const turnTime = Math.abs(angleDelta(from.rotation, to.rotation)) * TURN_MS_PER_UNIT;
    const duration = turnTime + ground.stepTime;
    const advance = Math.min(duration - ground.elapsed, remaining);
    ground.elapsed += advance;
    remaining -= advance;
    const moving = ground.elapsed > turnTime;
    const progress = moving ? Math.min(1, (ground.elapsed - turnTime) / ground.stepTime) : 0;
    stage.rotation = turnTime && !moving ? blendAngle(from.rotation, to.rotation, smooth(ground.elapsed / turnTime)) : to.rotation;
    stage.moving = moving && advance > 0;
    stage.position = {
      x: centre(from.x + (to.x - from.x) * progress),
      y: centre(from.y + (to.y - from.y) * progress), elevation: 0,
    };
    if (!arriving) {
      const shrink = Math.min(path.length - 1, corridor.offscreen ? .5 : 1.5);
      stage.position.scale = smooth(Math.min(1, (path.length - 1 - ground.index - progress) / shrink));
    }
    if (ground.elapsed < duration) return undefined;
    ground.index++;
    ground.elapsed = 0;
    place(core, npc, to);
    // Present the waypoint before turning so interpolation does not cut corners.
    if (angleDelta(to.rotation, path[ground.index + 1]?.rotation ?? to.rotation)) return undefined;
  }
  if (!query.stand(path.at(-1), stage.rotation)) return false;
  ground.finishedAt ??= now;
  return now - ground.finishedAt >= FINISH_HOLD_MS ? true : undefined;
}

module.exports = { groundSpeed, planGroundCompanion, startGroundCompanion, tickGroundCompanion };
