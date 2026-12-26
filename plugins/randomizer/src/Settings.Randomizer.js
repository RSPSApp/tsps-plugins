"use strict";

const SKILL_ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const RECIPE_SCOPES = ["mixed", "cross-skill", "same-skill"];
// The share code stores these switches in this order.
const TOGGLES = [
  "recipeProduction", "recipeGathering", "recipeRewards",
  "lootSlayer", "lootBoss", "lootSlayerBoss", "lootRegular", "lootClues", "lootBarrows",
];
// R2 adds these four switches in this order, leaving R1's format unchanged.
const CHAOS_TOGGLES = ["chaosAll", "chaosRecipes", "chaosNpcTables", "chaosRewards"];
const CHAOS_NAMES = {
  chaosAll: "True chaos",
  chaosRecipes: "Recipe chaos",
  chaosNpcTables: "Loot-table chaos",
  chaosRewards: "Treasure chaos",
};
const DEFAULT_SETTINGS = Object.freeze({
  recipeScope: "mixed",
  recipeLevels: "exact",
  recipeProduction: true,
  recipeGathering: true,
  recipeRewards: true,
  gatheringMode: "bonus",
  disabledSkills: Object.freeze([]),
  lootSlayer: true,
  lootBoss: true,
  lootSlayerBoss: true,
  lootRegular: false,
  lootClues: false,
  lootBarrows: false,
  lootBalance: "tier",
});

function validateSettings(settings) {
  if (settings == null ||
      !RECIPE_SCOPES.includes(settings.recipeScope) ||
      !["exact", "bands"].includes(settings.recipeLevels) ||
      !["bonus", "replace"].includes(settings.gatheringMode) ||
      !["tier", "class"].includes(settings.lootBalance) ||
      !Array.isArray(settings.disabledSkills) || settings.disabledSkills.length > 30 ||
      settings.disabledSkills.some(skill => typeof skill !== "string" || !SKILL_ID_PATTERN.test(skill)) ||
      TOGGLES.some(key => typeof settings[key] !== "boolean") ||
      CHAOS_TOGGLES.some(key => settings[key] !== undefined && typeof settings[key] !== "boolean") ||
      ![...TOGGLES, ...CHAOS_TOGGLES].some(key => settings[key])) return null;

  const { recipeScope, recipeLevels, gatheringMode, lootBalance } = settings;
  const toggles = Object.fromEntries(TOGGLES.map(key => [key, settings[key]]));
  const chaos = settings.chaosAll ? { chaosAll: true }
    : Object.fromEntries(CHAOS_TOGGLES.filter(key => settings[key]).map(key => [key, true]));
  const disabledSkills = Object.freeze([...new Set(settings.disabledSkills)].sort());
  return Object.freeze({ recipeScope, recipeLevels, gatheringMode, disabledSkills, lootBalance, ...toggles, ...chaos });
}

const chaosEnabled = (settings, mode) => Boolean(settings.chaosAll || settings[mode]);

const usesChaos = (settings) => CHAOS_TOGGLES.some(key => settings[key]);
/** The server's switch for new Chaos runs, off by default. */
const chaosAllowed = (api) => api.getPluginConfig("Randomizer:allowChaos", false) === true;

module.exports = { DEFAULT_SETTINGS, RECIPE_SCOPES, SKILL_ID_PATTERN, TOGGLES, CHAOS_TOGGLES,
  CHAOS_NAMES, chaosEnabled, usesChaos, chaosAllowed, validateSettings };
