"use strict";

// Furnishes Old School's closed site of Fist of Guthix as the lobby of 2008 was. Its wrecked table and shelves are what is
// left of the shop, and the bays in the southern wall are where the scoreboards stood. Rows are [object, x, y, plane, shape, turn].

const { LOBBY, ROCKS } = require("./Data.js");
const Dungeon = require("../Dungeon.js");

const own = (number) => `fist-of-guthix:l${number}`;
const SHELF = 30209, SMALL_SHELF = 30210, SPEARS = 30211, COUNTER = 30212, CRATES = 30207, CRATE = 30208, BARRELS = 30206;
const STRAIGHT = 10, TILTED = 11;

/** The shop, and the stacks of crates beside it and beside the scoreboards. The bay in the north-east is Fiara's. */
const FURNITURE = [
  [SMALL_SHELF, 3178, 10030, 1], [CRATES, 3179, 10030, 0], [SHELF, 3180, 10030, 1], [COUNTER, 3179, 10028, 3],
  [SPEARS, 3176, 10028, 2], [SPEARS, 3182, 10029, 2, TILTED], [CRATE, 3177, 10029, 2, TILTED], [CRATE, 3175, 10028, 2], [CRATES, 3174, 10028, 3, TILTED], [CRATE, 3176, 10029, 2],
  [CRATE, 3186, 10030, 2], [CRATES, 3185, 10030, 2], [CRATE, 3189, 10028, 2, TILTED], [CRATE, 3189, 10029, 2], [BARRELS, 3190, 10029, 2],
  [CRATES, 3174, 10022, 2], [CRATE, 3173, 10022, 2], [CRATE, 3175, 10023, 0, TILTED], [CRATES, 3180, 10022, 2, TILTED], [CRATE, 3181, 10022, 3, TILTED],
  [CRATES, 3182, 10022, 2], [CRATE, 3188, 10023, 2, TILTED], [CRATES, 3188, 10022, 2, TILTED], [CRATE, 3189, 10022, 2],
];
/** The passageway has a piece of Old School's own wall on each side of its mouth: these two pieces make way for it. */
const OPENED = [0, 1].map((step) => [31559, LOBBY.passage.x, LOBBY.passage.y + step, 0, 0, 0]);

/**
 * Old School's southern wall has two bays for the three scoreboards of 2008. This is the third, a copy of the one west of it: behind the
 * three tiles from `x`, the wall stands one tile further back.
 */
const WALL = 31559, TOP = 39713, FILLING = 31560, BLACK = 42, EARTH = 56, UNDER_ROOF = 8;
function bay(x, y) {
  const wall = [[x - 1, y, 9, 1], [x - 1, y - 1, 1, 1], ...[0, 1, 2].map((step) => [x + step, y - 1, 0, 1]), [x + 3, y - 1, 1, 0], [x + 3, y, 9, 0]];
  const row = [-1, 0, 1, 2, 3].map((step) => x + step), bare = { overlay: 0, shape: 0, turn: 0 };
  // The edge of the floor is cut along the wall: below is what lies before the wall, above is the top of the rock behind it.
  const cut = (shape, turn, flags = 0) => ({ overlay: BLACK, shape, turn, underlay: EARTH, flags });
  return {
    gone: [
      ...row.flatMap((east) => [[WALL, east, y, 0, 0, 1], [TOP, east, y, 1, 0, 1], [FILLING, east, y - 1, 0, 10, 0]]),
      // What lay on top of the rock.
      [23362, x - 1, y - 1, 1, 22, 3], [31569, x - 1, y - 1, 1, 10, 3], [31570, x + 3, y - 1, 1, 10, 2],
    ],
    added: wall.flatMap(([east, north, shape, turn]) => [[WALL, east, north, 0, shape, turn], [TOP, east, north, 1, shape, turn]]),
    // The top of the rock was the floor there. The ground below it comes first, as it is counted from that floor.
    ground: [
      ...[[8, 2, 7, 2], [6, 3, 6, 1], [6, 3, 6, 1], [6, 3, 6, 1], [8, 1, 7, 1]].flatMap(([shape, turn, above, aboveTurn], step) => [
        [row[step], y - 1, -1, cut(shape, turn)], [row[step], y - 1, 0, cut(above, aboveTurn, UNDER_ROOF)],
      ]),
      [x - 1, y, 0, cut(7, 0)], [x - 1, y, 1, cut(8, 0, UNDER_ROOF)], [x + 3, y, 0, cut(7, 3)], [x + 3, y, 1, cut(8, 3, UNDER_ROOF)],
      ...[0, 1, 2].flatMap((step) => [[x + step, y, 0, { ...bare, underlay: EARTH }], [x + step, y, 1, { ...bare, underlay: 0, flags: 0 }]]),
    ],
  };
}
const THIRD = bay(LOBBY.scores[2].x, LOBBY.scores[2].y);

/** The floor of 2008: the same ground and pebbles as in the waiting room, on about four of five tiles. */
const GROUND = 189, PEBBLES = [30183, 30183, 30183, 30183, 30181, 30181, 30182];
/** South of the lobby a closed part of the cave has the same ground: the client blends colours over five tiles. */
const POCKET = { minX: 3178, minY: 10011 };
function paint(x, y, { raised, rock, overlay, things }) {
  if (x < LOBBY.minX - 3 || y < LOBBY.minY - 1 && x < POCKET.minX || y < POCKET.minY) return null;
  if (raised) return { beneath: GROUND };
  if (y > LOBBY.maxY + 1) return { underlay: GROUND };
  const bare = rock || overlay || things.length || Dungeon.chance(x, y) > 0.78;
  return { underlay: GROUND, objects: bare ? [] : [[own(PEBBLES[Math.floor(Dungeon.chance(x, y, 1) * PEBBLES.length)]), 22, Math.floor(Dungeon.chance(x, y, 2) * 4)]] };
}

const objects = () => FURNITURE.map(([number, x, y, turn, shape = STRAIGHT]) => [own(number), x, y, 0, shape, turn]);
/** The ruins, rocks and rubble of the lobby go; further west, in the corridor, only the rocks. */
const lay = (api, Maps) => Dungeon.mend(api, Maps, { rocks: [...ROCKS, ...OPENED, ...THIRD.gone], open: [LOBBY], cleared: [{ ...LOBBY, minX: LOBBY.minX - 2 }], added: [...objects(), ...THIRD.added], ground: THIRD.ground, paint });

module.exports = { lay, objects };
