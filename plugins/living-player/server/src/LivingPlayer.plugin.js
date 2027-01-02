"use strict";

// Living Player: the bot script, its settings and the handlers the server calls. What a character does is in Play and Live.
const Settings = require("./Settings.LivingPlayer");
const Window = require("./Window.LivingPlayer");
const Town = require("./Town.LivingPlayer");
const { NOTE } = require("./Memory.LivingPlayer");
const { run } = require("./Play.LivingPlayer");

// The settings an owner sees in the server's Plugins panel. Read by the packager as it is written here: literal values only.
const CONFIG = {
    "LivingPlayer:maxCharacters": { type: "number", default: 100, min: 1, max: 1200, integer: true, label: "Most characters at once", help: "Living Players that play at the same time. Others stand by until one leaves. More characters cost server time and memory." },
    "LivingPlayer:starterSet": { type: "enum", default: "basic", values: [{ value: "basic", label: "Coins, basic gear and tools" }, { value: "coins", label: "Coins only" }, { value: "none", label: "Nothing" }], label: "Starter set", help: "What a new character finds in its bank, once. Characters already made keep what they have." },
    "LivingPlayer:starterCoins": { type: "number", default: 5000, min: 0, max: 100000000, integer: true, label: "Starter coins", help: "The coins in the starter set." },
    "LivingPlayer:namePrefix": { type: "string", default: "Living", label: "Name prefix", help: "What the names of new characters start with, up to 8 letters." },
    "LivingPlayer:members": { type: "boolean", default: true, label: "Members content", help: "Living Players use members content on a members world. Off: free-to-play content only." },
    "LivingPlayer:quests": { type: "boolean", default: true, label: "Quests", help: "Living Players follow quest guides through the Player SDK." },
    "LivingPlayer:combat": { type: "boolean", default: true, label: "Combat", help: "Living Players fight monsters. Off: they run from whatever attacks them." },
    "LivingPlayer:grandExchange": { type: "boolean", default: true, label: "Grand Exchange", help: "Living Players may buy and sell on the Grand Exchange." },
    "LivingPlayer:unfinishedQuests": { type: "boolean", default: false, label: "Try unfinished quests", help: "Living Players also try the quests they cannot yet finish. They may get stuck in one for hours." },
    "LivingPlayer:wilderness": { type: "boolean", default: true, label: "Wilderness", help: "Living Players may train, shop and fight in the Wilderness. Off: only a quest leads them there." },
    "LivingPlayer:trainFishing": { type: "boolean", default: true, label: "Fishing", help: "Living Players train Fishing." },
    "LivingPlayer:trainCooking": { type: "boolean", default: true, label: "Cooking", help: "Living Players train Cooking." },
    "LivingPlayer:trainWoodcutting": { type: "boolean", default: true, label: "Woodcutting", help: "Living Players train Woodcutting." },
    "LivingPlayer:trainFiremaking": { type: "boolean", default: true, label: "Firemaking", help: "Living Players train Firemaking." },
    "LivingPlayer:trainMining": { type: "boolean", default: true, label: "Mining", help: "Living Players train Mining." },
    "LivingPlayer:trainSmithing": { type: "boolean", default: true, label: "Smithing", help: "Living Players train Smithing." },
    "LivingPlayer:trainCrafting": { type: "boolean", default: true, label: "Crafting", help: "Living Players train Crafting." },
    "LivingPlayer:trainFletching": { type: "boolean", default: true, label: "Fletching", help: "Living Players train Fletching." },
    "LivingPlayer:trainRunecrafting": { type: "boolean", default: true, label: "Runecrafting", help: "Living Players train Runecrafting." },
    "LivingPlayer:trainHerblore": { type: "boolean", default: true, label: "Herblore", help: "Living Players train Herblore." },
    "LivingPlayer:trainFarming": { type: "boolean", default: true, label: "Farming", help: "Living Players train Farming." },
    "LivingPlayer:trainAgility": { type: "boolean", default: true, label: "Agility", help: "Living Players train Agility." },
    "LivingPlayer:trainThieving": { type: "boolean", default: true, label: "Thieving", help: "Living Players train Thieving." },
    "LivingPlayer:trainHunter": { type: "boolean", default: true, label: "Hunter", help: "Living Players train Hunter." },
    "LivingPlayer:trainSlayer": { type: "boolean", default: true, label: "Slayer", help: "Living Players take Slayer tasks. This needs Combat too." },
    "LivingPlayer:trainConstruction": { type: "boolean", default: true, label: "Construction", help: "Living Players train Construction." },
    "LivingPlayer:trainPrayer": { type: "boolean", default: true, label: "Prayer", help: "Living Players bury bones for Prayer." },
    "LivingPlayer:trainMagic": { type: "boolean", default: true, label: "Magic", help: "Living Players use spells, to train and to fight." },
};

const ACTIVITIES = ["auto", "fishing", "woodcutting", "mining", "firemaking", "fletching", "smithing", "agility", "combat", "questing"];

const script = {
    id: "living_player",
    name: "Living Player",
    description: "Characters that play the game for themselves: skills, quests, fights, shops and the Grand Exchange, each with its own goals and memory.",
    params: {
        // A run started on an existing player through the agent MCP is stopped by the host after 10 minutes (Runner DEFAULT_TIMEOUT_MS):
        // give 9 there. A bot the plan logs in runs without that limit.
        minutes: { type: "number", label: "Minutes a run lasts, before the next begins", min: 1, max: 240, default: 60 },
        remember: { type: "boolean", label: "Keep its persona and memory on this account", default: true },
        reroll: { type: "string", label: "A word: a new persona and an empty memory, once per word (the same word again changes nothing; levels and items stay)", default: "" },
        wish: { type: "string", label: "A distant goal, by world key (skills/herblore, quests/druidic-ritual): the planner works toward it", default: "" },
        fight: { type: "string", label: "A monster to prepare for, by world key (preview only)", default: "" },
        train: { type: "string", label: "A skill to look up training methods for (preview only)", default: "" },
        life: { type: "boolean", label: "Play its own life (off: only its persona and goal)", default: true },
        build: { type: "choice", label: "What the account plays for (auto: from its persona)", choices: ["auto", "main", "wealth", "skiller", "pure", "completionist", "def10", "def20", "void", "zerker", "med", "mauler", "defence-pure", "combat-only", "specialist"], default: "auto" },
        act: { type: "boolean", label: "Play (off: only say what it would do next)", default: true },
        activity: { type: "choice", label: "What to do (auto: what this character likes)", choices: ACTIVITIES, default: "auto" },
        method: { type: "string", label: "An exact method by registry key (skill:kind:name), checked and carried through the whole step", default: "" },
        diary: { type: "string", label: "A diary task to play by its key (Objectives.DIARY_TASKS, e.g. diary:lumbridge:easy:oak)", default: "" },
        priority: { type: "choice", label: "Preferred activity in auto mode, with preparation and alternatives", choices: ACTIVITIES, default: "auto" },
        cycles: { type: "number", label: "Steps in a row (it stops early when stuck)", min: 1, max: 200, default: 200 },
        members: { type: "boolean", label: "A member: plays members content on a members world (off: free-to-play content only)", default: true },
        activities: { type: "json", label: "Activities allowed by this plan", default: {} },
        probeChild: { type: "boolean", label: "Run one bounded child call on the current tile (test)", default: false },
    },
    run,
};

function registerScript(event) {
    event.register(script);
}

module.exports = {
    name: "LivingPlayer",
    description: script.description,
    dependsOn: ["Bots"],
    script,
    config: CONFIG,
    register(api) {
        Settings.load(api, CONFIG);
        Window.register(api, Town.register(api));
        api.persistAttribute(NOTE);
        api.onCustomEvent("sdk:collect-scripts", registerScript);
    },
};
