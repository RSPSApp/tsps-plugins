"use strict";

// Mends the ruined lobby of Stealing Creation in the dungeon under Ferox Enclave. What stands there is made of the pieces of the mystics'
// camp as it was in the Gamers' Grotto, in the order that it had there. Rows are [object, x, y, plane, shape, turn].

const { CAMP, PENS, HUT, SHOP, TENT, YARD, PORTAL, ROCKS } = require("./Data.js");
const Dungeon = require("../Dungeon.js");

const WALL = 0, CORNER = 2, POST = 3, HUNG = 5, PLAIN = 10, TILTED = 11, TURNS = { west: 0, north: 1, east: 2, south: 3 };
const SLOPE = 12, ROOF_CORNER = 16, FLAT = 17, EAVES = 18;
const own = (alias) => `stealing-creation:${alias}`;
const around = ({ minX, maxX, minY, maxY }) => ({ minX: minX - 1, maxX: maxX + 1, minY: minY - 1, maxY: maxY + 1 });
const range = (from, to) => Array.from({ length: to - from + 1 }, (_one, index) => from + index);

/** The four sides of an area, clockwise, each as [name, its tiles]. */
const sides = ({ minX, maxX, minY, maxY }) => [
  ["west", range(minY, maxY).map((y) => [minX, y])], ["north", range(minX, maxX).map((x) => [x, maxY])],
  ["east", range(minY, maxY).reverse().map((y) => [maxX, y])], ["south", range(minX, maxX).reverse().map((x) => [x, minY])],
];
const corners = ({ minX, maxX, minY, maxY }) => [["west", minX, maxY], ["north", maxX, maxY], ["east", maxX, minY], ["south", minX, minY]];
const STEP = { west: [-1, 0], north: [0, 1], east: [1, 0], south: [0, -1] };

/** A wall stands on the tiles around an area, against the area. `piece` names it by side, x, y, place on the side and length of the side. */
function ring(area, post, piece) {
  const walls = sides(area).flatMap(([side, tiles]) => tiles.map(([x, y], index) => {
    const at = [x + STEP[side][0], y + STEP[side][1]], found = piece(side, ...at, index, tiles.length);
    return found && [own(found[0]), ...at, 0, found[1] ?? WALL, TURNS[side] + 2 & 3];
  }).filter(Boolean));
  return [...walls, ...corners(around(area)).map(([side, x, y]) => [own(post), x, y, 0, POST, TURNS[side] + 2 & 3])];
}

function pen(area, team) {
  const { stile, gate } = area, out = Math.sign(gate - stile.x), turn = out > 0 ? 3 : 1, before = gate + out;
  const look = ["l39734", "l39733"][team], statues = [["l39735", "l39738"], ["l39736", "l39737"]][team];
  const fence = ring(area, "l39728", (side, x, y, index, length) => x === gate && y === stile.y ? null : [index === 0 ? "l39731" : index === length - 1 ? "l39732" : "l39728"]);
  return [...fence, [own(area.stiles[0]), Math.min(gate, stile.x), stile.y, 0, PLAIN, turn],
    [own(look), gate, stile.y + 1, 0, PLAIN, turn], [own("l39761"), gate, stile.y - 1, 0, PLAIN, turn],
    [own(statues[0]), before, area.maxY, 0, PLAIN, turn], [own(statues[1]), before, area.minY, 0, PLAIN, 1]];
}

/** What hangs on the walls inside a hut, by side and place on the side. */
const HANGINGS = { west: { 0: "l39758", last: "l39758" }, north: { 1: "l39760", last: "l39756" }, east: { 0: "l39756", last: "l39757" }, south: { 0: "l39757", last: "l39760" } };
function hut(area, inside) {
  const { door, minX, maxX, minY, maxY } = area, frame = new Map([[door.y + 2, ["l39742"]], [door.y + 1, ["l39744", POST]], [door.y, ["l39743", POST]], [door.y - 1, ["l39741"]]]);
  const walls = ring(area, "l39739", (_side, x, y) => x === door.x ? frame.get(y) ?? ["l39739"] : ["l39739"]);
  const beside = new Map([[door.y + 2, "l39749"], [door.y - 1, "l39750"]]), open = (side, y) => side === "west" && (y === door.y || y === door.y + 1);
  const lining = sides(area).flatMap(([side, tiles]) => tiles.slice(1, -1).map(([x, y], index) => {
    if (open(side, y)) return null;
    return [own(side === "west" && beside.get(y) || ["l39745", "l39746"][index & 1]), x, y, 0, WALL, TURNS[side]];
  }).filter(Boolean));
  const hung = sides(area).flatMap(([side, all]) => {
    const tiles = all.slice(1, -1).filter(([, y]) => !open(side, y)), { last, ...rest } = HANGINGS[side];
    const row = new Map([...Object.entries(rest).map(([index, alias]) => [Number(index), alias]), [tiles.length - 1, last]]);
    return tiles.flatMap(([x, y], index) => row.has(index) ? [[own(row.get(index)), x, y, 0, HUNG, TURNS[side]]] : []);
  });
  const bones = corners(area).map(([side, x, y]) => [own("l39745"), x, y, 0, CORNER, TURNS[side]]);
  const posts = [door.y - 1, door.y + 2].map((y) => [own("l39761"), door.x, y, 0, PLAIN, 1]);
  const roof = (x, y, shape, turn, alias = "l39751") => [own(alias), x, y, 1, shape, turn];
  /** The awning over the door. */
  const over = (side, y) => side !== "west" ? undefined : y === door.y + 1 ? "l39754" : y === door.y ? "l39755" : undefined;
  const cover = [
    ...sides(area).flatMap(([side, tiles]) => [
      ...tiles.slice(1, -1).map(([x, y]) => roof(x, y, SLOPE, TURNS[side] + 2 & 3, over(side, y))),
      ...tiles.map(([x, y], index) => roof(x + STEP[side][0], y + STEP[side][1], EAVES, TURNS[side] + 2 & 3, index === 0 ? "l39753" : index === tiles.length - 1 ? "l39752" : over(side, y))),
    ]),
    ...corners(area).map(([side, x, y]) => roof(x, y, ROOF_CORNER, TURNS[side] + 2 & 3)),
    ...range(minX + 1, maxX - 1).flatMap((x) => range(minY + 1, maxY - 1).map((y) => roof(x, y, FLAT, 0))),
  ];
  return [...walls, ...lining, ...hung, ...bones, ...posts, ...inside.map(([alias, x, y, turn]) => [own(alias), x, y, 0, PLAIN, turn]), ...cover];
}

const BEDS = [["l39530", 3188, 10004, 0], ["l39530", 3189, 10004, 0], ["l39530", 3190, 10004, 0], ["l39532", 3191, 10000, 1], ["l39532", 3190, 9999, 0], ["l39531", 3188, 9999, 1], ["l39531", 3187, 9999, 0], ["l39763", 3191, 10004, 0], ["l39763", 3191, 10001, 2]];
const STORES = [["l39532", 3175, 10004, 2], ["l39532", 3175, 10003, 1], ["l39531", 3174, 10004, 3], ["l39531", 3175, 10001, 1], ["l39532", 3174, 10001, 0], ["l39763", 3173, 10004, 0]];

/** The palisade that stood around the camp, here around the mystics' stores on the ledge. It is open to the east. */
function yard() {
  const stakes = ["l39727", "l39726", "l39722", "l39725", "l39724", "l39723", "l39721"];
  const fence = ring(YARD, "l39721", (side, x, y) => side === "east" ? null : [stakes[(x * 3 + y * 5) % stakes.length]]);
  const inside = [["l39531", 3145, 10015, 2], ["l39532", 3146, 10015, 2], ["l39532", 3145, 10014, 1], ["l39531", 3145, 10011, 0], ["l39532", 3146, 10011, 1], ["l39532", 3148, 10015, 3], ["l39763", 3149, 10011, 0], ["l39763", 3149, 10015, 0]];
  return [...fence, ...inside.map(([alias, x, y, turn]) => [own(alias), x, y, 0, PLAIN, turn])];
}

/** Torches on both sides of the way to the portal. */
const torches = () => [10004, 10012, 10015].flatMap((y) => [PENS[1].out.x, PENS[0].out.x].map((x) => [own("l39763"), x, y, 0, PLAIN, 0]));

/**
 * The portal on its platform. Its steps are on the side of the pens and the entrance, as in 2008, and where the ruin has them. These are the
 * tiles of the original; all of it is turned half round with the camp. The platform is a raised floor: what stands under it is one plane lower than it.
 */
function portal() {
  const { middle: { x, y } } = PORTAL, under = -1, post = "l39762";
  return [
    ["l39515", 1, 1, 0, PLAIN, 0], ["l39516", 0, -2, 0, PLAIN, 0], ["l39518", 0, 0, under, PLAIN, 0], ["l39518", 1, 0, under, PLAIN, 0], ["l39518", 1, -1, under, PLAIN, 0],
    ["l39520", 0, 1, under, PLAIN, 0], ["l39520", 1, 1, under, PLAIN, 0], ["l39521", -1, 0, under, PLAIN, 0], ["l39523", -1, -1, under, PLAIN, 0], ["l39523", 0, -1, under, PLAIN, 0], ["l39524", -1, 1, under, PLAIN, 0],
    [post, -2, -1, 0, TILTED, 0], [post, -2, 0, 0, PLAIN, 1], [post, -2, 1, 0, PLAIN, 1], [post, -2, 2, 0, TILTED, 1], [post, -1, 2, 0, PLAIN, 2], [post, 0, 2, 0, PLAIN, 2], [post, 1, 2, 0, PLAIN, 2],
    [post, 2, 2, 0, TILTED, 2], [post, 2, 1, 0, PLAIN, 3], [post, 2, 0, 0, PLAIN, 3], [post, 2, -1, 0, TILTED, 3], [post, -1, -2, 0, PLAIN, 0], [post, 1, -2, 0, PLAIN, 0],
  ].map(([alias, east, north, plane, shape, turn]) => [own(alias), x - east, y - north, plane, shape, turn + 2 & 3]);
}

/** The yard and red's pen lean against the cave's wall in one corner: no post fits there. */
const TAKEN = (x, y) => x === 3144 && y === 10010 || x === 3157 && y === 10011;
const objects = () => [...PENS.flatMap(pen), ...hut(HUT, BEDS), ...hut(SHOP, STORES), ...portal(), ...torches(), ...yard()].filter(([, x, y]) => !TAKEN(x, y));
/** The tent goes with its roof and the crates behind it. */
const tent = { ...TENT, roof: true };
/** The roofs of 2008 lie low: the plane above the huts is hardly higher than the ground. */
const low = () => [HUT, SHOP].map(around).flatMap(({ minX, maxX, minY, maxY }) => range(minX, maxX + 1).flatMap((x) => range(minY, maxY + 1).map((y) => [x, y, 1, { height: 1 }])));
const roofs = () => [HUT, SHOP].flatMap(({ minX, maxX, minY, maxY }) => range(minX, maxX).flatMap((x) => range(minY, maxY).map((y) => [x, y])));

/**
 * The ground of the camp, as in 2008: brown dirt, darker along the rock, with worn grey stone between the portal, the pens and the huts. It is all ground that
 * the client blends, so a path has no hard edge; it is wider than it looks.
 */
const DIRT = 63, LIGHT = 64, DARK = 35, STONE = 171, BLACK = 42;
const WORN = 2.6, FRAY = 1;
const PATHS = [
  [[3166, 10021], [3164, 10015], [3165.5, 10011], [3165.5, 10004]], [[3163, 10008], [3168, 10008]], [[3166, 10004], [3170, 10002]], [[3166, 10012], [3177, 10012], [3179, 10008], [3181, 10002], [3184, 10002]],
  [[3164, 10004], [3161, 10002], [3154, 10002]], [[3154, 10002], [3151, 10007], [3151, 10013]],
  [[3154, 10002], [3154, 9996], [3160, 9990], [3172, 9990], [3182, 9995], [3181, 10002]],
];
function toPath(x, y) {
  const far = ([[ax, ay], [bx, by]]) => {
    const [dx, dy] = [bx - ax, by - ay], along = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - ax - along * dx, y - ay - along * dy);
  };
  return Math.min(...PATHS.flatMap((path) => path.slice(1).map((to, index) => far([path[index], to]))));
}
const on = (area, x, y) => x >= area.minX && x <= area.maxX && y >= area.minY && y <= area.maxY;
function paint(x, y, { rock, overlay }) {
  if (!on(CAMP, x, y) || x >= 3178 && y >= 10011) return null;
  if (rock) return { underlay: DARK, beneath: DIRT };
  const patch = Dungeon.chance(x >> 1, y >> 1), pen = PENS.some((one) => on(one, x, y));
  if (pen) return { overlay: 0, shape: 0, turn: 0, beneath: DIRT, underlay: patch > 0.6 ? LIGHT : DIRT };
  // Worn floors of the ruins lay before the hut and where the pens were.
  const bare = overlay && overlay !== BLACK && !on(HUT, x, y) ? { overlay: 0, shape: 0, turn: 0 } : {};
  if (overlay !== BLACK && !on(HUT, x, y) && toPath(x, y) < WORN + (patch - 0.5) * FRAY) return { ...bare, underlay: STONE, beneath: DIRT };
  return { ...bare, underlay: DIRT, beneath: DIRT };
}

/** Only a little rubble is left on the ground, away from the paths. */
const sweep = (x, y) => on(CAMP, x, y) && (toPath(x, y) < 1.5 || Dungeon.chance(x, y, 3) < 0.6);

const lay = (api, Maps) => Dungeon.mend(api, Maps, { sweep, rocks: ROCKS, open: [CAMP], cleared: [...[...PENS, HUT, SHOP, PORTAL, YARD].map(around), tent], added: objects(), roofs: roofs(), ground: low(), paint });

module.exports = { lay, objects };
