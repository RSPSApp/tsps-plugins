"use strict";

// What a server's owner sets for every character (the plugin's `config`, declared in LivingPlayer.plugin.js where the packager reads it).
const DEFAULTS = {
    maxCharacters: 100, starterSet: "basic", starterCoins: 5000, namePrefix: "Living",
    members: true, quests: true, unfinishedQuests: false, combat: true, grandExchange: true, wilderness: true,
    trainFishing: true, trainCooking: true, trainWoodcutting: true, trainFiremaking: true, trainMining: true, trainSmithing: true,
    trainCrafting: true, trainFletching: true, trainRunecrafting: true, trainHerblore: true, trainFarming: true, trainAgility: true,
    trainThieving: true, trainHunter: true, trainSlayer: true, trainConstruction: true, trainPrayer: true, trainMagic: true,
};
// Where the panel shows a setting: the skills, what else they may do, or the server's own.
const MAY = new Set(["members", "quests", "unfinishedQuests", "combat", "grandExchange", "wilderness"]);
const groupOf = key => (key.startsWith("train") ? "Skills they may train" : MAY.has(key) ? "What they may do" : "The server");
const PREFIX = "LivingPlayer:";
let read = key => DEFAULTS[key], options = {};
// The host keeps the settings (world.json, the server's own settings page) and reads them when it starts; here they are only read.
function load(api, declared = {}) {
    options = declared;
    read = key => api.getPluginConfig?.(PREFIX + key, DEFAULTS[key]) ?? DEFAULTS[key];
}
const get = key => read(key);

/** Every setting as the panel shows it. */
const listed = () => Object.entries(options).map(([id, { default: _, ...option }]) => { const key = id.slice(PREFIX.length); return { key, group: groupOf(key), ...option, value: get(key) }; });

// Quests no character has played to the end yet: left alone, unless the owner lets them try.
const UNFINISHED = new Set(["mage_arena_ii", "while_guthix_sleeps", "a_night_at_the_theatre", "sins_of_the_father", "the_blood_moon_rises", "a_kingdom_divided",
    "beneath_cursed_sands", "cold_war", "desert_treasure_i", "desert_treasure_ii", "dragon_slayer_ii", "fallen_from_grace", "the_frozen_door", "heroes_quest",
    "in_aid_of_the_myreque", "hopespears_will", "learning_the_ropes", "legends_quest", "monkey_madness_i", "monkey_madness_ii", "mudfoots_big_adventure",
    "my_arms_big_adventure", "rag_and_bone_man_ii", "ratcatchers", "the_red_reef", "secrets_of_the_north", "shield_of_arrav", "song_of_the_elves",
    "the_birds_and_the_wasps", "the_final_dawn", "the_heart_of_darkness", "troubled_tortugans", "writings_on_the_wall"]);
/** Is a quest left alone: quests switched off, held for its own reason (`held`), or one nobody finishes yet? */
const allowed = (key, params) => get(key) && params?.activities?.[key] !== false;
const questHeld = (held, params) => key => !allowed("quests", params) || Boolean(held(key)) || (UNFINISHED.has(key) && !allowed("unfinishedQuests", params));

/** Has the owner switched a skill off for everybody? */
const skillOff = (skill, params) => {
    const name = String(skill).toLowerCase().replace(/^runecraft$/, "runecrafting"), key = "train" + name.charAt(0).toUpperCase() + name.slice(1);
    return Object.hasOwn(DEFAULTS, key) && !allowed(key, params);
};
const RULES = Object.keys(DEFAULTS).filter(key => key.startsWith("train") || ["grandExchange", "combat", "wilderness"].includes(key));
/** An account's rules, without what the owner has switched off. A switch that is on allows no more than the account does. */
const policy = (rules, params) => (RULES.every(key => allowed(key, params)) ? rules : {
    ...rules,
    ...(rules.trains ? { trains: (skill, level) => !skillOff(skill, params) && rules.trains(skill, level) } : {}),
    ...(allowed("wilderness", params) ? {} : { wilderness: false }),
    ...(allowed("grandExchange", params) ? {} : { exchange: false, routes: route => route.via !== "ge" && rules.routes(route) }),
    ...(allowed("combat", params) ? {} : { combat: false, fleeWhenAttacked: true }),
});
/** A character's own parameters: free-to-play when the owner says so for everybody. */
const params = own => (get("members") ? own : { ...own, members: false });

// Who is playing, by name, and when it was last heard of: one whose run ended without a word makes room after SILENT_MS.
const SILENT_MS = 30 * 60000;
const playing = new Map();
function enter(name, now = Date.now()) {
    for (const [other, { at }] of playing) if (now - at > SILENT_MS) playing.delete(other);
    if (!playing.has(name) && playing.size >= get("maxCharacters")) return false;
    playing.set(name, { ...playing.get(name), at: now });
    return true;
}
/** What it does now, for the panel (Window): only of a character that plays. */
const tell = (name, now) => { const known = playing.get(name); if (known) known.now = { ...known.now, ...now }; };
const everyone = () => [...playing].map(([name, { now }]) => [name, now ?? null]);
const leave = name => { playing.delete(name); };
const online = () => playing.size;

module.exports = { DEFAULTS, load, get, listed, UNFINISHED, questHeld, policy, params, enter, tell, everyone, leave, online };
