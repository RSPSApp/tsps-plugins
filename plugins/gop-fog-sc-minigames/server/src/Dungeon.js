"use strict";

// The dungeon under Ferox Enclave (one map square), where Old School keeps the closed lobby of Fist of Guthix and the ruined one of
// Stealing Creation. Each game opens and mends its own part; the rest of the square stays what Old School's cache says.

const CORNER = { x: 3136, y: 9984 };

/**
 * `rocks` are [object, x, y] that lay in the way, or [object, x, y, plane, shape, turn] of a piece of the cave's wall. `cleared` are areas whose loose things and
 * ruined walls go: with `gravel` what lies flat on the ground stays, with `roof` what is above goes too.
 * From `open` areas only loose rocks go. `sweep(x, y)` says where rubble on the ground goes. `paint` lays another floor: see Maps.js, and here with `rock`, whether the cave's own wall stands there. `added` is [object, x, y, plane, shape, turn].
 */
function mend(api, Maps, { rocks = [], cleared = [], open = [], added, roofs = [], ground = [], paint, sweep = () => false }) {
  const inWay = new Set(rocks.map((row) => row.join()));
  const within = (x, y, plane, shape) => cleared.some((area) => x >= area.minX && x <= area.maxX && y >= area.minY && y <= area.maxY && (plane === 0 || area.roof && plane === 1) && !(area.gravel && shape === GRAVEL));
  const loose = (object, x, y) => LOOSE.has(object) && open.some((area) => x >= area.minX && x <= area.maxX && y >= area.minY && y <= area.maxY);
  return Maps.change(api, CORNER.x, CORNER.y, {
    gone: ([object, east, north, plane, shape, turn]) => {
      const row = [object, CORNER.x + east, CORNER.y + north];
      if (shape === GRAVEL && plane === 0 && sweep(row[1], row[2])) return true;
      return plane === 0 && inWay.has(row.join()) || inWay.has([...row, plane, shape, turn].join()) || plane === 0 && loose(object, row[1], row[2]) || !CLIFFS.has(object) && within(row[1], row[2], plane, shape);
    },
    added: added.map(([object, x, y, ...rest]) => [object, x - CORNER.x, y - CORNER.y, ...rest]),
    roofs: roofs.map(([x, y]) => [x - CORNER.x, y - CORNER.y]),
    ground: ground.map(([x, y, ...rest]) => [x - CORNER.x, y - CORNER.y, ...rest]),
    paint: paint && ((east, north, tile, things) => paint(CORNER.x + east, CORNER.y + north, { ...tile, rock: things.some(([object]) => CLIFFS.has(object)), things })),
  });
}
/** The cave's own walls, and the top of them. */
const CLIFFS = new Set([31559, 31560, 39713]), GRAVEL = 22;
/** Boulders and stalagmites. */
const LOOSE = new Set([14450, 14451, 14452, 14453, 14454, 14455, 31569, 31570]);

/** The same number from 0 to 1 for a tile every time: what lies where must be the same after a restart. */
const chance = (x, y, salt = 0) => { const wave = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453; return wave - Math.floor(wave); };

module.exports = { mend, chance, CORNER };
