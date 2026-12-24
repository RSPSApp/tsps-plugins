"use strict";

const navigation = require("./Navigation.Mounts");
const { createGeometry } = require("./Geometry.Mounts");
const { groundedMountSeat, rotateOffset } = require("../../../../client/game/plugins/mounts/MountGeometry.mjs");
const { groundSeatTilt } = require("../../../../client/game/plugins/mounts/MountAppearance.mjs");
const { burrowTraversalPosition } = require("../../../../client/game/plugins/mounts/MountBurrow.mjs");
const { actorPoseTilt } = require("../../../../client/rs/model/ActorPoseTilt.mjs");

const TILE = 128;
const SOLID_OBJECT = 0x100;
const DIAGONAL_WALL = 0x55;
const BODY_MARGIN = 12;
const MAX_BODY_HALF_WIDTH = TILE / 2 - 4;
const MAX_BODY_HALF_LENGTH = TILE - 16;
const RIDER_HEIGHT = 176;
const RIDER_RADIUS = 24;
const MAX_JUMP_HEIGHT = 240;
const MAX_STRIDE = 5;
const JUMP_DURATION = 650;
const BURROW_DURATION = 1250;
const STRAIGHT_WALL = 0;
const DIRECTIONS = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, -1], [-1, 1]];
const LOW_FENCE = /\b(?:fence|fencing|railing|hurdle|low wall)\b/i;
const RESTRICTED = /gate|door|shortcut|agility/i;
const rsAngle = Math.PI / 1024;
const isGround = mount => mount?.movement === "ground";
const jumpArc = progress => 4 * progress * (1 - progress);

function traversalPosition(progress, lift, burrowing) {
  if (!burrowing) return { travel: progress, elevation: lift * jumpArc(progress) };
  return burrowTraversalPosition(progress, lift);
}
const center = tile => tile * TILE + TILE / 2;
const tileKey = (x, y) => x * 16384 + y;
const turnDelta = (from, to) => ((to - from + 3072) & 2047) - 1024;
const heading = (dx, dy) => Math.round(Math.atan2(-dx, -dy) / rsAngle) & 2047;
const point = (x, y) => ({ x, y, z: 0 });

function createGround(core, { allowed, traversalAllowed = allowed, headroom }) {
  const geometry = createGeometry(core), bodies = new WeakMap(), riderBounds = new WeakMap();

  function body(mount) {
    if (bodies.has(mount)) return bodies.get(mount);
    const npc = core.CacheDefinitions.getNpc(mount.baseId);
    const bounds = npc?.modelIds?.map(geometry.bounds);
    if (!bounds?.length || bounds.some(row => !row)) return null;
    const scale = mount.groundScale / 128;
    const dimensions = {
      width: Math.max(...bounds.map(row => Math.max(Math.abs(row.minX), Math.abs(row.maxX)) * scale)),
      length: Math.max(...bounds.map(row => Math.max(Math.abs(row.minZ), Math.abs(row.maxZ)) * scale)),
      height: Math.max(...bounds.map(row => -row.minY * scale)),
    };
    bodies.set(mount, dimensions);
    return dimensions;
  }

  function mountedRiderBounds(mount) {
    if (riderBounds.has(mount)) return riderBounds.get(mount);
    const seat = groundedMountSeat(mount);
    function includeRider(bounds, x, top, z) {
      bounds.width = Math.max(bounds.width, Math.abs(seat.x + x) + RIDER_RADIUS);
      bounds.length = Math.max(bounds.length, Math.abs(seat.z + z) + RIDER_RADIUS);
      bounds.height = Math.max(bounds.height, seat.y + top);
    }
    const walk = { width: 0, length: 0, height: 0 };
    includeRider(walk, 0, RIDER_HEIGHT, 0);
    const groundScale = mount.groundScale / 128;
    const yaw = mount.riderYaw * 2048 / 360;
    for (const track of mount.groundSeatAnchor?.tracks ?? []) {
      for (let frame = 0; frame < track.offsets.length; frame++) {
        const [x, y, z] = track.offsets[frame].map(value => value * groundScale);
        const tilt = groundSeatTilt(mount, track.sequence, frame);
        if (tilt) {
          // Measure the rider's clearance cylinder in the posed rider's axes.
          const transform = actorPoseTilt(tilt), feet = transform(0, 0, 0);
          const rise = Math.hypot(transform(RIDER_RADIUS, 0, 0)[1] - feet[1],
            transform(0, 0, RIDER_RADIUS)[1] - feet[1]);
          for (const [leanX, leanY, leanZ] of [feet, transform(0, -RIDER_HEIGHT, 0)]) {
            const lean = rotateOffset(leanX, leanZ, yaw);
            includeRider(walk, x + lean.x, y - leanY + rise, z + lean.z);
          }
        } else {
          includeRider(walk, x, y + RIDER_HEIGHT, z);
        }
      }
    }
    const jump = { width: walk.width, length: Math.max(walk.length, Math.abs(seat.z) + 70),
      height: Math.max(walk.height, seat.y + RIDER_HEIGHT + 28) };
    if (mount.jumpSeat) {
      const scale = mount.groundScale / mount.jumpSeat.scale;
      for (const [x, y, z] of mount.jumpSeat.offsets) includeRider(jump, x * scale, y * scale + RIDER_HEIGHT, z * scale);
    }
    const bounds = { walk, jump };
    riderBounds.set(mount, bounds);
    return bounds;
  }

  function query(mount, { rider = true, permission, player } = {}) {
    const model = body(mount), terrain = new Map(), locations = new Map(), edges = new Map();
    const burrowing = mount.whistle?.travelStyle === "burrow";
    const valid = burrowing && permission?.underground ? navigation.groundTile : navigation.valid;
    const carried = rider ? mountedRiderBounds(mount) : undefined;
    function footprint(bounds, carriedBounds) {
      if (!model) return null;
      // Wings and tails can overhang the walking lane. Keep the rider's clearance and full height.
      const width = Math.min(MAX_BODY_HALF_WIDTH, Math.max(model.width, bounds?.width ?? 0) + BODY_MARGIN);
      const length = Math.min(MAX_BODY_HALF_LENGTH, Math.max(model.length, bounds?.length ?? 0) + BODY_MARGIN);
      return {
        width: Math.max(width, (carriedBounds?.width ?? 0) + BODY_MARGIN),
        length: Math.max(length, (carriedBounds?.length ?? 0) + BODY_MARGIN),
        height: Math.max(model.height, bounds?.height ?? 0, carriedBounds?.height ?? 0) + BODY_MARGIN,
      };
    }
    const walking = footprint(mount.walkBounds, carried?.walk), jumping = footprint(mount.jumpBounds, carried?.jump);
    const turnRadius = walking && Math.hypot(walking.width, walking.length);
    const turning = walking && { width: turnRadius, length: turnRadius, height: walking.height };
    const { RegionManager: region } = core;

    function terrainAt(x, y) {
      const key = tileKey(x, y);
      if (!terrain.has(key)) {
        const p = point(x, y), square = valid(p) && allowed(p, permission, player) ? region.getRegion(x, y) : null;
        if (square?.isLoaded() && !square.isWater?.(x, y, 0) &&
            !(rider && core.World?.isPlayerBlockingNpcOnTile?.(new core.Location(x, y, 0), 1, null))) {
          const clip = region.getClipping(x, y, 0, null);
          terrain.set(key, { x, y, clip, ceiling: headroom(p), traversalAllowed: traversalAllowed(p, permission, player),
            blocked: clip & (region.BLOCKED_MASK | DIAGONAL_WALL) });
        } else terrain.set(key, null);
      }
      return terrain.get(key);
    }

    function objectsAt(x, y) {
      const key = tileKey(x, y);
      if (!locations.has(key)) {
        const objects = (core.MapObjects?.getObjectsAt(new core.Location(x, y, 0), null) ?? []).flatMap(object => {
          const modelType = object.getType(), face = object.getFace() & 3;
          if (!(modelType <= 3 || modelType >= 9 && modelType <= 11)) return [];
          const definition = core.CacheDefinitions.getObject(object.getId());
          if (!definition) return [{ face, modelType, top: Infinity, fence: false }];
          if (object.getDefinition?.()?.isSolid() === false) return [];
          const types = definition.types;
          const models = types?.length
            ? definition.models?.filter((_, i) => types[i] === (modelType === 11 ? 10 : modelType)).flat()
            : definition.models?.flat() ?? definition.modelIds;
          const extents = models?.map(geometry.bounds);
          const top = !extents?.length || extents.some(row => !row) ? Infinity
            : Math.max(0, ...extents.map(row => -row.minY * (definition.modelSizeHeight ?? 128) / 128 - (definition.offsetHeight ?? 0)));
          // Do not jump doors, gates, shortcuts, morphs, or locs supplied by live content.
          const name = `${definition.name ?? ""} ${core.CacheDefinitions.getLocNames?.().get(object.getId()) ?? ""}`.replaceAll("_", " ");
          const fence = (object.isMapOriginal?.() ?? object.isBaseMap?.()) &&
            !definition.transforms?.length && !(definition.actions ?? []).some(Boolean) &&
            LOW_FENCE.test(name) && !RESTRICTED.test(name) && definition.sizeX === 1 && definition.sizeY === 1 &&
            top > 0 && top < 240;
          return [{ face, modelType, top, fence }];
        });
        locations.set(key, objects);
      }
      return locations.get(key);
    }

    function boundaryFence(a, b) {
      const deltaX = b.x - a.x;
      const faceA = deltaX ? 2 : 1, faceB = deltaX ? 0 : 3;
      const rows = [
        ...objectsAt(a.x, a.y).filter(row => row.modelType <= 3 && (row.face === faceA || row.modelType === 2 && ((row.face + 1) & 3) === faceA)),
        ...objectsAt(b.x, b.y).filter(row => row.modelType <= 3 && (row.face === faceB || row.modelType === 2 && ((row.face + 1) & 3) === faceB)),
      ];
      return rows.length && rows.every(row => row.fence && row.modelType === STRAIGHT_WALL)
        ? Math.max(...rows.map(row => row.top)) : null;
    }

    function occupancy(x, y, rotation, dimensions, visit) {
      if (!dimensions) return false;
      const c = Math.cos(rotation * rsAngle), s = Math.sin(rotation * rsAngle);
      const outerX = Math.abs(c) * dimensions.width + Math.abs(s) * dimensions.length;
      const outerY = Math.abs(s) * dimensions.width + Math.abs(c) * dimensions.length;
      const halfTile = TILE / 2, tileProjection = halfTile * (Math.abs(c) + Math.abs(s));
      let walls;
      for (let tx = Math.floor((x - outerX) / TILE); tx <= Math.floor((x + outerX) / TILE); tx++) {
        for (let ty = Math.floor((y - outerY) / TILE); ty <= Math.floor((y + outerY) / TILE); ty++) {
          const dx = center(tx) - x, dy = center(ty) - y;
          // Separating axes of the mount's oriented rectangle and the world tile.
          if (Math.abs(dx * c - dy * s) >= dimensions.width + tileProjection ||
              Math.abs(dx * s + dy * c) >= dimensions.length + tileProjection) continue;
          const data = terrainAt(tx, ty);
          if (!data) return false;
          if (!visit(data)) return false;
          if (data.clip & 0xaa) (walls ??= []).push(data);
        }
      }
      for (const a of walls ?? []) {
        for (const [dx, dy, mask] of [[1, 0, 0x8], [0, 1, 0x2], [-1, 0, 0x80], [0, -1, 0x20]]) {
          if (!(a.clip & mask)) continue;
          const tx = a.x + dx, ty = a.y + dy;
          const ox = center(tx) - x, oy = center(ty) - y;
          if (Math.abs(ox) >= outerX + halfTile || Math.abs(oy) >= outerY + halfTile ||
              Math.abs(ox * c - oy * s) >= dimensions.width + tileProjection ||
              Math.abs(ox * s + oy * c) >= dimensions.length + tileProjection) continue;
          const b = terrainAt(tx, ty);
          if (!b || !visit(...(dx + dy > 0 ? [a, b] : [b, a]))) return false;
        }
      }
      return true;
    }

    function clear(x, y, rotation, dimensions = walking) {
      return occupancy(x, y, rotation, dimensions, (a, b) => !b && !a.blocked && a.ceiling >= dimensions.height);
    }

    function edge(from, to) {
      if (!walking || !valid(from) || !valid(to)) return null;
      const dx = to.x - from.x, dy = to.y - from.y, length = Math.max(Math.abs(dx), Math.abs(dy));
      if (!length || length > MAX_STRIDE || (length > 1 && dx !== 0 && dy !== 0)) return null;
      let rotation = heading(dx, dy);
      const x = center(from.x), y = center(from.y);
      const turn = turnDelta(from.rotation ?? rotation, rotation);
      if (turn && !clear(x, y, 0, turning)) {
        const steps = Math.ceil(Math.abs(turn) * rsAngle * turnRadius / 10);
        for (let i = 0; i <= steps; i++) {
          if (clear(x, y, rotation - turn * (1 - i / steps))) continue;
          // An aligned mount can retrace a step even when the lane is too tight to turn in.
          if (length !== 1 || turn !== -1024) return null;
          rotation = from.rotation;
          break;
        }
      }
      const dimensions = length === 1 ? walking : jumping;
      // Translation follows the mount's local length axis. A longer rectangle
      // at the midpoint covers the entire path without sampling each walk frame.
      const sweep = { ...dimensions, length: dimensions.length + Math.hypot(dx, dy) * TILE / 2 };
      const walkable = clear(x + dx * TILE / 2, y + dy * TILE / 2, rotation, sweep);
      if (length === 1) {
        return walkable && region.canMove(from.x, from.y, to.x, to.y, 0, 1, 1, null)
          ? { rotation, jumpHeight: 0 } : null;
      }
      if (walkable) return null;

      let jumpHeight = 0, obstacle, ceilingLimit = burrowing ? Infinity : MAX_JUMP_HEIGHT;
      const samples = length * 16;
      for (let i = 0; i <= samples; i++) {
        const progress = i / samples, lift = burrowing ? 1 : jumpArc(progress);
        if (!occupancy(x + dx * TILE * progress, y + dy * TILE * progress, rotation, dimensions, (a, b) => {
          if (!a.traversalAllowed || b && !b.traversalAllowed) return false;
          if (a.ceiling < dimensions.height) return false;
          if (!burrowing && lift > 0) ceilingLimit = Math.min(ceilingLimit, (a.ceiling - dimensions.height) / lift);
          if (!b && !a.blocked) return true;
          if (progress === 0 || progress === 1) return false;
          let top, row;
          if (b) {
            if ((b.x !== a.x) !== (dx !== 0)) return false;
            top = boundaryFence(a, b);
            row = (dx ? b.x : b.y) * 2;
          } else {
            if (a.blocked !== SOLID_OBJECT) return false;
            const rows = objectsAt(a.x, a.y).filter(object => object.modelType >= 9);
            top = rows.length && rows.every(object => object.fence)
              ? Math.max(...rows.map(object => object.top)) : null;
            row = (dx ? a.x : a.y) * 2 + 1;
          }
          if (top == null || (obstacle !== undefined && row !== obstacle)) return false;
          obstacle = row;
          jumpHeight = burrowing ? dimensions.height + 12 : Math.max(jumpHeight, Math.ceil((top + 10) / lift));
          return jumpHeight <= ceilingLimit;
        })) return null;
      }
      return jumpHeight && jumpHeight <= ceilingLimit
        ? { rotation, jumpHeight, ceilingLimit, burrowing: burrowing && jumpHeight > 0 } : null;
    }

    function cachedEdge(from, to) {
      const key = `${from.x},${from.y},${from.rotation}:${to.x},${to.y}`;
      if (!edges.has(key)) edges.set(key, edge(from, to));
      return edges.get(key);
    }

    /** A search for navigation's caller to run, or null if the mount does not fit where it stands. */
    function plan(start, end, { walkOnly = false, ...options } = {}) {
      if (!walking || !clear(center(start.x), center(start.y), start.rotation)) return null;
      return navigation.createSearch(start, end, () => true, {
        limit: 1800,
        ...options,
        validTile: valid,
        keyOf: p => tileKey(p.x, p.y) * 2048 + p.rotation,
        neighbors(from) {
          const next = [];
          for (const [dx, dy] of DIRECTIONS) {
            const step = point(from.x + dx, from.y + dy), walk = cachedEdge(from, step);
            if (walk) next.push({ ...step, ...walk });
            if (walkOnly || dx && dy) continue;
            if (walk && cachedEdge({ ...step, ...walk }, point(step.x + dx, step.y + dy))) continue;
            for (let stride = 2; stride <= MAX_STRIDE; stride++) {
              const landing = point(from.x + dx * stride, from.y + dy * stride), jump = cachedEdge(from, landing);
              if (jump) {
                next.push({ ...landing, ...jump });
                break;
              }
            }
          }
          return next;
        },
      });
    }

    function route(start, end, options) {
      const search = plan(start, end, options);
      search?.run();
      return search?.path() ?? null;
    }

    function clearsBody(anchor, target, rotation, margin) {
      if (!walking) return false;
      const angle = rotation * rsAngle, c = Math.cos(angle), s = Math.sin(angle);
      const x = (target.x - anchor.x) * TILE, y = (target.y - anchor.y) * TILE;
      return Math.abs(x * c - y * s) >= walking.width + margin ||
        Math.abs(x * s + y * c) >= walking.length + margin;
    }
    const stand = (p, direction) => clear(center(p.x), center(p.y), direction);
    const fits = p => [0, 1, 2, 3, 4, 5, 6, 7].some(side => stand(p, side * 256));
    function canLeave(p, rotation) {
      return stand(p, rotation) && DIRECTIONS.some(([dx, dy]) =>
        cachedEdge({ ...p, rotation }, point(p.x + dx, p.y + dy)));
    }
    return { stand, fits, canLeave, clearsBody, edge, plan, route };
  }

  return { query };
}

module.exports = { createGround, isGround, traversalPosition, JUMP_DURATION, BURROW_DURATION };
