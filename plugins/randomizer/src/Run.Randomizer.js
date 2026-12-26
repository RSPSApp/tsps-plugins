"use strict";

const { randomBytes } = require("node:crypto");
const { DEFAULT_SETTINGS, SKILL_ID_PATTERN, CHAOS_NAMES, chaosEnabled, usesChaos, chaosAllowed, validateSettings } = require("./Settings.Randomizer");
const { decodeRunCode, encodeRunCode, isSeed, runFingerprint } = require("./Seed.Randomizer");

const RANDOMIZER_RUN_ATTRIBUTE = "randomizer:run";
const RUN_VERSION = 2;

let api;

function getRun(player) {
  const run = player?.getAttribute?.(RANDOMIZER_RUN_ATTRIBUTE);
  if (run?.version !== 1 && run?.version !== RUN_VERSION) return null;
  return run.settings && typeof run.settings === "object" && !Array.isArray(run.settings) ? run : null;
}

function getActiveRun(player) {
  const run = getRun(player);
  if (!run) return null;
  const account = { player };
  api.emitCustomEvent("ironman:mode", account);
  return account.locked === true && account.mode === "ironman" ? run : null;
}

function availableSkillIds() {
  const { getRecipeCatalog } = require("./Recipes.Randomizer");
  return [...new Set(getRecipeCatalog(api).map(row => row.skill))].sort();
}

function parseSharedRunCode(code) {
  return decodeRunCode(code, availableSkillIds);
}

function getShareCode(run) {
  return run?.version === RUN_VERSION ? run.shareCode ?? encodeRunCode(run, availableSkillIds) : null;
}

/** Called only when a fresh account confirms its locked Ironman setup. */
function createRun(player, choices = DEFAULT_SETTINGS, shared = null) {
  if (player.getAttribute(RANDOMIZER_RUN_ATTRIBUTE) != null) return null;
  const settings = validateSettings(shared ? shared.settings : choices);
  if (!settings || (shared && !isSeed(shared.seed))) return null;
  if (usesChaos(settings) && !chaosAllowed(api)) return null;

  const seed = shared ? shared.seed : randomBytes(16).toString("hex");
  const itemPools = chaosEnabled(settings, "chaosRecipes") || chaosEnabled(settings, "chaosRewards")
    ? require("./ChaosItems.Randomizer").buildChaosItemPools(api.core) : undefined;
  const { recipes, recipeBonuses } = require("./Recipes.Randomizer").buildRecipeMappings(api, seed, settings, itemPools);
  const loot = require("./Loot.Randomizer").buildLootMapping(api, seed, settings, itemPools);
  const rewards = require("./Rewards.Randomizer").buildRewardMapping(api, seed, settings, itemPools);
  const tables = chaosEnabled(settings, "chaosNpcTables")
    ? require("./Tables.Randomizer").buildNpcTableMapping(api, seed, settings) : null;
  if ([recipes, recipeBonuses, loot, rewards, tables ?? {}].every(mapping => Object.keys(mapping).length === 0)) return null;

  // Save the mappings with the seed so later updates to the game's tables cannot reroll a run.
  const run = {
    version: RUN_VERSION,
    seed,
    settings,
    recipes: Object.freeze(recipes),
    recipeBonuses: Object.freeze(recipeBonuses),
    loot: Object.freeze(loot),
    rewards: Object.freeze(rewards),
    ...(tables && { npcTables: Object.freeze(tables) }),
  };
  if (shared && runFingerprint(run) !== shared.fingerprint) return null;
  const snapshot = Object.freeze({ ...run, shareCode: encodeRunCode(run, availableSkillIds) });
  player.setAttribute(RANDOMIZER_RUN_ATTRIBUTE, snapshot);
  return snapshot;
}

function showSettings({ player, parts }) {
  const run = getRun(player);
  if (!run) {
    player.sendMessage("Randomizer is an Ironman account option during initial setup.");
    return;
  }
  if (!getActiveRun(player)) player.sendMessage("This Randomizer run is inactive.");
  if (parts?.[1]?.toLowerCase() === "seed") {
    const code = getShareCode(run);
    player.sendMessage(code ? `Randomizer share code: ${code}` : "This run does not have a share code on this world.");
    return;
  }
  const { recipeScope, recipeLevels, recipeProduction, recipeGathering, recipeRewards, gatheringMode, disabledSkills,
    lootSlayer, lootBoss, lootSlayerBoss, lootRegular, lootClues, lootBarrows, lootBalance } = run.settings;
  const activeChaos = Object.keys(CHAOS_NAMES).filter(key => run.settings[key]).map(key => CHAOS_NAMES[key]);
  const recipeChaos = chaosEnabled(run.settings, "chaosRecipes");
  const npcChaos = chaosEnabled(run.settings, "chaosNpcTables");
  const treasureChaos = chaosEnabled(run.settings, "chaosRewards");
  if (activeChaos.length) player.sendMessage(`Chaos rules: ${activeChaos.join(", ")}.`);
  const skilling = [(recipeProduction ?? recipeScope !== "off") && "production", recipeGathering && "gathering",
    recipeRewards && "skill rewards"].filter(Boolean);
  if (recipeChaos) player.sendMessage("Eligible skilling outputs can swap across levels and skills. Gathering replaces the original.");
  else if (skilling.length === 0) player.sendMessage("Skilling swaps are off.");
  else {
    const scope = { "same-skill": "within each skill", "cross-skill": "between skills",
      mixed: "between skills when possible" }[recipeScope];
    const levels = recipeLevels === "exact" ? "the exact same level" : "the same 10-level band";
    const count = Object.keys(run.recipes ?? {}).length + Object.keys(run.recipeBonuses ?? {}).length;
    player.sendMessage(`${count} skilling outputs can change. Swaps are on for ${skilling.join(", ")}.`);
    player.sendMessage(`Skilling outputs swap ${scope} at ${levels}.`);
    if (disabledSkills?.length) player.sendMessage(`Excluded skills are ${disabledSkills.join(", ")}.`);
    if (recipeGathering) player.sendMessage(gatheringMode === "bonus"
      ? "Gathering keeps the original and can give a bonus resource."
      : "Gathering replaces the original resource on eligible actions.");
  }
  if (npcChaos) player.sendMessage(run.settings.chaosAll
    ? "Eligible monsters borrow other monsters' tables. Their eligible rolled items can also swap."
    : "Eligible monsters borrow other monsters' drop tables.");
  if (treasureChaos) player.sendMessage("Eligible clue and Barrows rewards can swap across reward tiers.");
  const groups = [
    !npcChaos && lootSlayer && "Slayer", !npcChaos && lootBoss && "boss",
    !npcChaos && (lootSlayerBoss ?? lootBoss) && "Slayer boss", !npcChaos && lootRegular && "regular monster",
    !treasureChaos && lootClues && "clue casket", !treasureChaos && lootBarrows && "Barrows chest",
  ].filter(Boolean);
  if (groups.length) {
    player.sendMessage(`Loot swaps are on for ${groups.join(", ")} drops. Each group stays separate.`);
    player.sendMessage(lootBalance === "tier"
      ? "Loot swaps match similar monster difficulty and item value."
      : "Loot swaps can span difficulty and value tiers within each group.");
  } else if (!npcChaos && !treasureChaos) player.sendMessage("Loot swaps are off.");
}

function attach(pluginApi) {
  api = pluginApi;
  pluginApi.persistAttribute(RANDOMIZER_RUN_ATTRIBUTE, null);
  pluginApi.registerCommand("randomizer", showSettings, undefined, "View your Randomizer rules or use ::randomizer seed to share them.");
}

module.exports = { attach, createRun, getRun, getActiveRun, getShareCode, parseSharedRunCode,
  validateSettings, DEFAULT_SETTINGS, RANDOMIZER_RUN_ATTRIBUTE, SKILL_ID_PATTERN };
