"use strict";

// The dungeon under Ferox Enclave: what changes on Old School's own map square, and what stays.

const test = require("node:test");
const assert = require("node:assert/strict");
const sc = require("../src/sc/Data.js"), fog = require("../src/fog/Data.js");
const { objects } = require("../src/sc/Camp.js");

const names = new Map(), as = (_kind, alias) => names.get(alias) ?? names.set(alias, 60000 + names.size).get(alias);
const Maps = () => require("../src/Maps.js")({ id: () => 0, as });
const inside = ({ x, y }, area) => x >= area.minX && x <= area.maxX && y >= area.minY && y <= area.maxY;

/** A square with a raised floor in its western half, as the real one has: rows are [object, place, kind]. */
function square(maps) {
  const tiles = Array.from({ length: 4 * 64 * 64 }, (_tile, index) => ({ height: index % 7 ? 30 : null, overlay: index % 11 ? 0 : 156, shape: index % 11 ? 0 : 3, turn: index % 11 ? 0 : 2, flags: index >> 12 === 1 && (index >> 6 & 63) < 32 ? 2 : 0, underlay: index % 5 }));
  const rows = [[5, 1 << 12 | 3 << 6 | 4, 40], [5, 1 << 12 | 9 << 6 | 4, 41], [900, 40 << 6 | 7, 3], [70000, 3 << 12 | 63 << 6 | 63, 88]];
  return { terrainData: maps.writeFloor(tiles), objectData: maps.writeObjects(rows), tiles, rows };
}
const server = (files) => {
  const sent = [];
  return { sent, core: { CacheMaps: { getRegion: () => files } }, replaceMapRegionData: (region, terrain, objectData) => sent.push({ region, terrain, objectData }) };
};

test("a square reads back as it was written", () => {
  const maps = Maps(), { terrainData, objectData, tiles, rows } = square(maps);
  assert.deepEqual(maps.readFloor(terrainData), tiles);
  assert.deepEqual(maps.readObjects(objectData), rows);
});

test("a change leaves the rest of a square alone, follows its raised floor, and a second one goes on from it", () => {
  const maps = Maps(), files = square(maps), api = server(files);
  assert.ok(maps.change(api, 64 * 200, 64 * 200, { gone: ([object, x, y, plane]) => object === 5 && x === 3 && y === 4 && plane === 0, added: [["a:post", 2, 2, 0, 10, 1], ["a:post", 50, 2, 1, 10, 0]], roofs: [[2, 2]] }));
  assert.ok(maps.change(api, 64 * 200, 64 * 200, { gone: ([object]) => object === 900, added: [] }));
  const { region, terrain, objectData } = api.sent[1], floor = maps.readFloor(terrain);
  assert.equal(region, 200 << 8 | 200);
  assert.equal(floor[2 * 64 + 2].flags, 4);
  floor[2 * 64 + 2].flags = files.tiles[2 * 64 + 2].flags;
  assert.deepEqual(floor, files.tiles);
  const post = as("object", "post"), order = (rows) => rows.map(String).sort();
  assert.deepEqual(order(maps.readObjects(objectData)), order([files.rows[1], files.rows[3], [post, 1 << 12 | 2 << 6 | 2, 41], [post, 1 << 12 | 50 << 6 | 2, 40]]));
});

test("nobody walks or climbs into a wall: the gates of the pens are open, and no two walls share a tile", () => {
  const rows = objects(), walls = rows.filter(([, , , plane, shape]) => plane === 0 && shape < 4).map(([, x, y]) => `${x},${y}`);
  assert.equal(new Set(walls).size, walls.length);
  for (const pen of sc.PENS) {
    assert.ok(inside(pen.enter, pen) && !inside(pen.out, pen) && inside(pen.out, sc.CAMP));
    assert.ok(!walls.includes(`${pen.gate},${pen.stile.y}`));
    const solid = rows.filter(([object, , , , shape]) => shape === 10 && !object.endsWith(pen.stiles[0])).map(([, x, y]) => `${x},${y}`);
    for (const { x, y } of [pen.enter, pen.out]) assert.ok(!solid.includes(`${x},${y}`));
  }
  assert.ok(inside(sc.CAMP.arrive, sc.CAMP) && !sc.PENS.some((pen) => inside(sc.CAMP.arrive, pen)));
});

test("the waiting room of Fist of Guthix is a place of its own", () => {
  const { LOBBY, WAITING } = fog;
  assert.ok(inside(LOBBY.arrive, LOBBY) && inside(LOBBY.return, LOBBY) && inside(WAITING.arrive, WAITING));
  assert.ok(!inside(WAITING.arrive, LOBBY) && !inside(LOBBY.return, sc.CAMP));
});

test("whoever loses a hunt gets one token, and a forfeit counts for one match", () => {
  const Rules = require("../src/fog/Rules.js"), loser = { won: false, own: 0, totalLevel: 2000 };
  assert.equal(Rules.tokens({ ...loser, marks: 0 }), 1);
  assert.equal(Rules.tokens({ ...loser, marks: 1 }), 0);
  assert.equal(Rules.tokens({ won: true, own: 1000, totalLevel: 1000, marks: 0 }), 7);
  assert.equal(Rules.MARKS, 1);
});
