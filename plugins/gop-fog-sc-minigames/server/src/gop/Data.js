"use strict";

// Every number of the game. docs/MECHANICS.md says where each one comes from.

/** Ticks (0.6 s) after a portal opens. */
const CLOCK = { lobby: 100, roundStart: 25, portalClose: 75, roundEnd: 225, barriersGone: 227, nextPortal: 235 };
const TEAM = { least: 2, most: 5, orbs: 3 };
const WAND = { range: 7, deaf: 50 };
/** Runecrafting level, tiles a pulse moves an orb, tiles it moves each tick, animations and graphics. */
const WANDS = [
  { level: 1, tiles: 2, speed: 1, size: 0 },
  { level: 66, tiles: 3, speed: 1.5, size: 1 },
  { level: 83, tiles: 4, speed: 2, size: 2 },
];
/** The levels that the robes add in the game. */
const ROBES = { gloves: 2, robe: 3, skirt: 3 };
const ACTIVITY = { most: 1000, drain: 30, every: 5, low: 250, own: 15, other: 75, barrier: 100 };
const BARRIER = { delay: 7, placed: 2, chance: 4 };
const TOKENS = { won: 100, tied: 25, lost: 10, most: 200, even: 100 };
/** Ticks that you can't join for: 10 minutes at the first altar, down to 1 at the last. */
const PENALTY = { longest: 1000, shortest: 100 };
const EXPERIENCE = 2;
const LEVEL = 50;

/** The altars in their order. `arrival` is also where the portal to the next one opens; orbs appear in `area`. */
const ALTARS = [
  { key: "air", rune: 556, altar: [2843, 4833], arrival: [2841, 4830], area: [2838, 2850, 4826, 4841] },
  { key: "mind", rune: 558, altar: [2785, 4840], arrival: [2793, 4829], area: [2776, 2796, 4834, 4846] },
  { key: "water", rune: 555, altar: [2715, 4835], arrival: [2725, 4832], area: [2708, 2724, 4830, 4843] },
  { key: "earth", rune: 557, altar: [2657, 4840], arrival: [2655, 4831], area: [2651, 2665, 4831, 4846] },
  { key: "fire", rune: 554, altar: [2584, 4837], arrival: [2577, 4846], area: [2578, 2591, 4833, 4845] },
  { key: "body", rune: 559, altar: [2522, 4839], arrival: [2521, 4835], area: [2515, 2530, 4834, 4846] },
  { key: "chaos", rune: 562, altar: [2270, 4841], arrival: [2271, 4838], area: [2262, 2279, 4837, 4846] },
  { key: "nature", rune: 561, altar: [2399, 4840], arrival: [2400, 4836], area: [2392, 2408, 4835, 4846] },
].map((row) => ({ ...row, name: row.key[0].toUpperCase() + row.key.slice(1) }));

/** The guild of 2008 (1664,5440) lies on this free square of Old School's map. */
const GUILD = { x: 18 << 6, y: 78 << 6, from: [26 << 6, 85 << 6], plane: 2 };
const guild = (x, y) => ({ x: x - GUILD.from[0] + GUILD.x, y: y - GUILD.from[1] + GUILD.y, z: GUILD.plane });

const TILES = { arrive: guild(1696, 5460), back: guild(1696, 5464), portal: guild(1696, 5473), map: guild(1694, 5466) };
const PEOPLE = [["korvak", 1701, 5474], ["vief", 1701, 5465], ["acantha", 1692, 5471], ["elriss", 1692, 5465], ["wizard-1", 1700, 5463], ["wizard-2", 1703, 5467], ["wizard-3", 1692, 5475], ["wizard-4", 1690, 5467]];
/** The portal upstairs in the Wizards' Tower, where it stood in 2008. */
const TOWER = { x: 3107, y: 3160, z: 1 };

/** Talisman, tiara, the experience for showing one to Elriss, and its altar outside (where a tablet takes you). */
const TALISMANS = [
  ["air", 1438, 5527, 9], ["mind", 1448, 5529, 9], ["water", 1444, 5531, 11], ["earth", 1440, 5535, 17], ["fire", 1442, 5537, 27], ["body", 1446, 5533, 50],
  ["cosmic", 1454, 5539, 109], ["chaos", 1452, 5543, 216], ["nature", 1462, 5541, 531], ["law", 1458, 5545, 1428], ["death", 1456, 5547, 4242], ["blood", 1450, 5549, 6957],
].map(([key, talisman, tiara, experience]) => ({ key, talisman, tiara, experience }));
/** Where a tablet lands: beside the ruins of Old School's map, as its talismans know them. */
const RUINS = {
  air: [2983, 3288], mind: [2980, 3511], water: [3182, 3162], earth: [3302, 3477], fire: [3310, 3252], body: [3050, 3442], cosmic: [2405, 4381],
  chaos: [3060, 3585], nature: [2865, 3022], law: [2858, 3378], death: [1863, 4639], blood: [3559, 9780], astral: [2151, 3864],
};
const ESSENCE = 7936, ESSENCE_NOTE = 7937, TIARA = 5525, COINS = 995;
/** Korvak: [pouch, price to buy]. */
const POUCHES = { medium: [5510, 0], large: [5512, 25000], giant: [5514, 50000] };
/** What he asks for a worn pouch. */
const REPAIRS = [[5513, 9000], [5515, 12000]];
const MAP = {
  air: "South-west of Varrock.", earth: "North-east of Varrock.", mind: "Near Goblin Village.", fire: "Near the entrance to the Duel Arena.", cosmic: "Located in Zanaris. Zanaris can be reached through Lumbridge Swamp.",
  nature: "North-east of Shilo Village.", chaos: "South-east of the Dark Warriors' Fortress.", law: "Located on Entrana.", death: "Located in the Light Temple. Reached via the Underground Pass.", blood: "Morytania, beneath the Hollows and Meiyerditch.", body: "Near Barbarian Village.", water: "In Lumbridge Swamp.",
};

module.exports = { CLOCK, TEAM, WAND, WANDS, ROBES, ACTIVITY, BARRIER, TOKENS, PENALTY, EXPERIENCE, LEVEL, ALTARS, GUILD, guild, TILES, PEOPLE, TOWER, TALISMANS, RUINS, ESSENCE, ESSENCE_NOTE, TIARA, COINS, POUCHES, REPAIRS, MAP };
