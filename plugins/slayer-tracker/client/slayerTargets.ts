/**
 * The monsters of the tasks the cache doesn't link them to. An NPC carries one task id at most, and
 * none of the bosses carries the id of its boss task.
 *
 * These are the server's own lists (tsps, `server/plugins/skills/data/slayer-masters.json`, `bosses`
 * and `taskNpcs`), so what is marked is what counts.
 */

/** By the boss task's number (`SLAYER_TARGET_BOSSID`). */
export const BOSS_NPCS: Readonly<Record<number, readonly string[]>> = {
    1: ["Kree'arra"],
    2: ["Commander Zilyana"],
    3: ["General Graardor"],
    4: ["K'ril Tsutsaroth"],
    5: ["Dagannoth Rex", "Dagannoth Prime", "Dagannoth Supreme"],
    6: ["Giant Mole"],
    7: ["Kalphite Queen"],
    8: ["King Black Dragon"],
    9: ["Callisto", "Artio"],
    10: ["Venenatis", "Spindel"],
    11: ["Vet'ion", "Calvar'ion"],
    12: ["Chaos Elemental"],
    13: ["Chaos Fanatic"],
    14: ["Crazy archaeologist"],
    15: ["Scorpia"],
    16: ["Zulrah"],
    17: ["Ahrim the Blighted", "Dharok the Wretched", "Guthan the Infested", "Karil the Tainted", "Torag the Corrupted", "Verac the Defiled"],
    18: ["Kraken"],
    19: ["Thermonuclear smoke devil"],
    20: ["Cerberus"],
    21: ["Abyssal Sire"],
    22: ["Dusk", "Dawn"],
    23: ["Vorkath"],
    24: ["Alchemical Hydra"],
    25: ["Sarachnis"],
    26: ["Phantom Muspah"],
    27: ["Vardorvis"],
    28: ["Duke Sucellus"],
    29: ["The Whisperer"],
    30: ["The Leviathan"],
    31: ["Araxxor"],
    32: ["Shellbane gryphon"],
    33: ["Maggot King"],
};

/** By the task's id: names, or ids where other monsters share the name. They count besides those with the task's id. */
export const TASK_NPCS: Readonly<Record<number, readonly (string | number)[]>> = {
    10: ["Monkey Zombie", "Undead chicken", "Undead cow", "Undead Druid", "Undead one", "Vorkath", "Zogre", "Zombie rat", "Zombie pirate", "Armoured zombie", "Undead Lumberjack", "Zombie swab", "Sorebones", "Undead Zealot"],
    12: ["Death wing", "Revenant imp", "Revenant goblin", "Revenant pyrefiend", "Revenant hobgoblin", "Revenant cyclops", "Revenant hellhound", "Revenant demon", "Revenant ork", "Revenant dark beast", "Revenant knight", "Revenant dragon", "Revenant maledictus"],
    18: ["Frenzied ice troll runt", "Frenzied ice troll male", "Frenzied ice troll female", "Frenzied ice troll grunt"],
    20: ["Zogre", "Skogre", "Mogre"],
    30: ["Demonic gorilla", "Skotizo"],
    31: [5054, 6613, 6614, 12107, 12108],
    69: ["Fever spider"],
    84: ["Brine rat"],
    97: ["TzTok-Jad"],
    105: ["TzKal-Zuk"],
    114: ["Temple Spider"],
    115: ["Undead Druid"],
    116: ["Sulphur Lizard"],
    117: ["Brutal black dragon"],
    120: ["Zombie pirate"],
    124: ["Araxyte", "Araxxor", "Dreadborn Araxyte"],
    125: ["Sand Crab"],
    127: ["Bronze dragon", "Iron dragon", "Steel dragon", "Mithril dragon", "Adamant dragon", "Rune dragon"],
    131: ["Venator", "Blood-starved venator"],
};
