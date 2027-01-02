"use strict";

// Puts the places of 2008 on map squares that Old School's map doesn't use, and changes things on a square that it does use,
// in the two files of a square (floor and objects).
//
// floor row:  [x, y, plane, height, overlay, shape, turn, flags, underlay]
// object row: [object, x, y, plane, shape, turn]; an object of this plugin has its name

/** What the games changed on Old School's own squares: a second change goes on from the first. */
const changed = new Map();

/** One set for each game: `game` is its Game.js, which knows the names of its things. */
module.exports = ({ id, as }) => {
  const SIDE = 64, PLANES = 4, BLOCKED = 1, RAISED = 2, ROOF = 4, GROUND = 49;
  const regionOf = (x, y) => (x >> 6) << 8 | y >> 6;

  const numbered = (rows) => rows.map(([object, x, y, plane, shape, turn]) => [typeof object === "number" ? object : as("object", object.split(":")[1]), plane << 12 | x << 6 | y, shape << 2 | turn]);

  function writeFloor(tiles) {
    const bytes = [], wide = (value) => bytes.push(value >> 8, value & 255);
    for (const { height, overlay, shape, turn, flags, underlay } of tiles) {
      if (overlay) { wide(2 + shape * 4 + turn); wide(overlay); }
      if (flags) wide(GROUND + flags);
      if (underlay) wide(81 + underlay);
      if (height === null) wide(0);
      else { wide(1); bytes.push(height); }
    }
    return Uint8Array.from(bytes);
  }

  function writeObjects(rows) {
    const bytes = [];
    const smart = (value) => value < 128 ? bytes.push(value) : bytes.push(value + 32768 >> 8, value & 255);
    const long = (value) => {
      for (; value >= 32767; value -= 32767) smart(32767);
      smart(value);
    };
    let object = -1, tile = 0;
    for (const [number, place, kind] of [...rows].sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
      if (number !== object) {
        if (object >= 0) smart(0);
        long(number - object);
        object = number;
        tile = 0;
      }
      smart(place - tile + 1);
      tile = place;
      bytes.push(kind);
    }
    if (rows.length) smart(0);
    smart(0);
    return Uint8Array.from(bytes);
  }

  /** The tiles of a square in the order that they are written: plane, x, y. */
  function readFloor(bytes) {
    let at = 0;
    const wide = () => { const value = (bytes[at] & 255) << 8 | bytes[at + 1] & 255; at += 2; return value; };
    return Array.from({ length: PLANES * SIDE * SIDE }, () => {
      const tile = { height: null, overlay: 0, shape: 0, turn: 0, flags: 0, underlay: 0 };
      for (let value = wide(); value !== 0; value = wide()) {
        if (value === 1) { tile.height = bytes[at++] & 255; break; }
        if (value <= GROUND) { tile.overlay = wide(); tile.shape = value - 2 >> 2; tile.turn = value - 2 & 3; }
        else if (value <= 81) tile.flags = value - GROUND;
        else tile.underlay = value - 81;
      }
      return tile;
    });
  }
  /** The objects of a square: [object, place, kind]. */
  function readObjects(bytes) {
    const rows = [];
    let at = 0;
    const smart = () => (bytes[at] & 255) < 128 ? bytes[at++] & 255 : ((bytes[at++] & 255) << 8 | bytes[at++] & 255) - 32768;
    const long = () => { let total = 0, part = smart(); for (; part === 32767; part = smart()) total += part; return total + part; };
    for (let object = -1, step = long(); step !== 0; step = long()) {
      object += step;
      for (let place = 0, next = smart(); next !== 0; next = smart()) { place += next - 1; rows.push([object, place, bytes[at++] & 255]); }
    }
    return rows;
  }

  /** The two files of a new square. What the rows don't name is empty and can't be walked on. */
  function square({ floor, objects }) {
    const tiles = Array.from({ length: PLANES * SIDE * SIDE }, (_tile, index) => ({ height: index < SIDE * SIDE ? 1 : 0, overlay: 0, shape: 0, turn: 0, flags: index < SIDE * SIDE ? BLOCKED : 0, underlay: 0 }));
    for (const [x, y, plane, height, overlay, shape, turn, flags, underlay] of floor) tiles[plane * SIDE * SIDE + x * SIDE + y] = { height: height ?? (plane ? null : 1), overlay, shape, turn, flags, underlay };
    return [writeFloor(tiles), writeObjects(numbered(objects))];
  }

  /** Lays a square whose south-west corner is the tile (x, y). */
  function lay(api, x, y, data) {
    const [terrain, objects] = square(data);
    const region = regionOf(x, y);
    if (!api.replaceMapRegionData(region, terrain, objects)) return false;
    // The game's own cache has no map here, and the server indexes the squares it knows after the plugins load:
    // without this the client shows the place, but the server has no walls or objects in it.
    const { RegionManager } = api.core;
    const index = () => {
      RegionManager.registerReplacementRegion(region);
      RegionManager.reloadRegion(region);
    };
    index();
    api.onServerStartup(index);
    return true;
  }

  /**
   * Changes Old School's own square whose south-west corner is the tile (x, y), and leaves the rest of it as it is.
   * `gone(object row)` picks what goes, `added` are object rows, `roofs` are [x, y] of tiles that now have a roof over them,
   * `ground` are [x, y, plane, what changes] of tiles whose floor is another.
   * `paint(x, y, tile, what stands there)` is asked for every tile of the floor that players walk on, and gives { underlay, objects, ... } or nothing;
   * `beneath` is the underlay below a raised floor: nobody sees it, but the client blends it into the ground beside it.
   * Planes are as players see them: where a square has a raised floor, its file keeps the ground one plane higher.
   */
  function change(api, x, y, { gone, added, roofs = [], ground = [], paint }) {
    const region = regionOf(x, y), { terrainData, objectData } = changed.get(region) ?? api.core.CacheMaps.getRegion(region) ?? {};
    if (!terrainData || !objectData) throw new Error(`The map square ${region} isn't in the game's cache`);
    const tiles = readFloor(terrainData), raised = (east, north) => tiles[SIDE * SIDE + east * SIDE + north].flags & RAISED ? 1 : 0;
    for (const [east, north] of roofs) tiles[east * SIDE + north].flags |= ROOF;
    for (const [east, north, plane, change] of ground) Object.assign(tiles[(plane + raised(east, north)) * SIDE * SIDE + east * SIDE + north], change);
    const kept = readObjects(objectData).filter(([object, place, kind]) => { const east = place >> 6 & 63, north = place & 63; return !gone([object, east, north, (place >> 12) - raised(east, north), kind >> 2, kind & 3]); });
    const painted = [];
    if (paint) {
      const stands = new Map(), all = [...kept.map(([object, place, kind]) => [object, place >> 6 & 63, place & 63, (place >> 12) - raised(place >> 6 & 63, place & 63), kind >> 2]), ...added];
      for (const [object, east, north, plane, shape] of all) if (plane === 0) stands.set(east * SIDE + north, [...stands.get(east * SIDE + north) ?? [], [object, shape]]);
      for (let east = 0; east < SIDE; east++) for (let north = 0; north < SIDE; north++) {
        const tile = tiles[raised(east, north) * SIDE * SIDE + east * SIDE + north];
        const { objects = [], beneath, ...change } = tile.underlay && paint(east, north, { ...tile, raised: raised(east, north) === 1 }, stands.get(east * SIDE + north) ?? []) || {};
        Object.assign(tile, change);
        const low = tiles[east * SIDE + north];
        if (beneath && low !== tile && low.underlay) low.underlay = beneath;
        painted.push(...objects.map(([object, shape, turn]) => [object, east, north, 0, shape, turn]));
      }
    }
    const files = { terrainData: writeFloor(tiles), objectData: writeObjects([...kept, ...numbered([...added, ...painted].map(([object, east, north, plane, ...kind]) => [object, east, north, plane + raised(east, north), ...kind]))]) };
    if (!api.replaceMapRegionData(region, files.terrainData, files.objectData)) return false;
    changed.set(region, files);
    return true;
  }

  /**
   * Lets instances copy their chunks from a square laid here. The server reads a template once, from the game's own cache only,
   * and keeps what it read: it is handed this square for that one reading.
   */
  function offer(api, x, y, data) {
    const { CacheMaps, getTemplateRegion } = api.core, region = regionOf(x, y), own = Object.getOwnPropertyDescriptor(CacheMaps, "getRegion");
    const [terrainData, objectData] = square(data);
    CacheMaps.getRegion = (wanted) => wanted === region ? { terrainData, objectData } : own.value.call(CacheMaps, wanted);
    try { if (!getTemplateRegion(region)) throw new Error(`Stealing Creation could not read its island (map square ${region})`); }
    finally { Object.defineProperty(CacheMaps, "getRegion", own); }
  }

  /** A client only knows a laid square once it has been near it; an island copied from one is black without this. */
  const send = (api, player, x, y) => api.core.MapRegionReplacementManager.sendReplacementToPlayer(player, regionOf(x, y));

  return { lay, change, offer, send, square, regionOf, readFloor, readObjects, writeFloor, writeObjects, id, SIDE };
};
