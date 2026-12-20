"use strict";

const { createRecipePolicy, poolFor } = require("./RecipePolicy.Randomizer");
const { buildPermutation } = require("./Permutation.Randomizer");
const { getActiveRun, SKILL_ID_PATTERN } = require("./Run.Randomizer");
const { buildChaosItemPools, canAwardChaosItem, describeChaosItem, pickChaosItem } = require("./ChaosItems.Randomizer");

const SETTING_BY_CATEGORY = {
  production: "recipeProduction",
  gathering: "recipeGathering",
  rewards: "recipeRewards",
};

let api;

function itemDefinition(core, itemId) {
  if (!Number.isSafeInteger(itemId) || itemId < 1) return null;
  const item = core.ItemDefinition.forId(itemId);
  const name = item.getName();
  return item.getId() === itemId && name && name !== "null" ? item : null;
}

function normalizeRecipe(core, recipe) {
  const { key, itemId, level, amount, category = "production", members = false, form = "single" } = recipe;
  const pool = poolFor(recipe);
  const skill = typeof recipe.skill === "string" ? recipe.skill.toLowerCase() : "";
  if (!SKILL_ID_PATTERN.test(skill) || typeof category !== "string" || !Object.hasOwn(SETTING_BY_CATEGORY, category) ||
      !Number.isSafeInteger(level) || level < 1 || !Number.isSafeInteger(amount) || amount < 1 ||
      typeof members !== "boolean" || (pool !== undefined && typeof pool !== "string")) return null;

  const item = itemDefinition(core, itemId);
  if (!item) return null;
  const cached = core.CacheDefinitions.getItem(itemId);
  if (!cached || cached.placeholderTemplate >= 0 || (cached.isMembers === true && !members)) return null;
  const itemForm = item.isNoted() ? "note" : item.isStackable() ? "stack" : "single";
  if (form !== itemForm) return null;
  return { key, itemId, skill, level, amount, category, members, form, pool };
}

function getRecipeCatalog(pluginApi, chaos = false) {
  const catalog = { recipes: [] };
  pluginApi.emitCustomEvent("skilling:recipe-catalog", catalog);
  const eligible = createRecipePolicy(pluginApi.core, chaos);
  const byKey = new Map();
  for (const recipe of catalog.recipes) {
    const key = recipe?.key;
    if (typeof key !== "string" || key.length === 0 || byKey.get(key) === null) continue;
    if (!eligible(recipe)) continue;
    const row = normalizeRecipe(pluginApi.core, recipe);
    const previous = byKey.get(key);
    // A conflicted key cannot identify the source when the skill awards its output.
    byKey.set(key, previous && JSON.stringify(previous) !== JSON.stringify(row) ? null : row);
  }
  return [...byKey.values()].filter(Boolean);
}

function buildRecipeMappings(pluginApi, seed, settings, chaosItemPools) {
  if (settings.chaosAll || settings.chaosRecipes) {
    const { core } = pluginApi;
    const pools = chaosItemPools ?? buildChaosItemPools(core);
    const recipes = Object.create(null);
    for (const row of getRecipeCatalog(pluginApi, true)) {
      const original = describeChaosItem(core, row.itemId);
      if (!original) continue;
      const replacement = pickChaosItem(pools, original, seed, "recipe-chaos-v1", row.key, true);
      if (replacement !== null) recipes[row.key] = replacement;
    }
    return { recipes, recipeBonuses: {} };
  }
  if (!Object.values(SETTING_BY_CATEGORY).some(key => settings[key])) return { recipes: {}, recipeBonuses: {} };
  const disabled = new Set(settings.disabledSkills);
  const eligible = getRecipeCatalog(pluginApi).filter(recipe =>
    settings[SETTING_BY_CATEGORY[recipe.category]] && !disabled.has(recipe.skill));
  const crossSkill = settings.recipeScope !== "same-skill";
  const withinSkillFallback = settings.recipeScope === "mixed";
  const groupFor = recipe => [
    recipe.category,
    settings.recipeLevels === "exact" ? recipe.level : Math.floor((recipe.level - 1) / 10),
    recipe.members === true,
    recipe.amount,
    recipe.form ?? "single",
    recipe.pool,
    crossSkill ? null : recipe.skill,
  ];
  const variantFor = crossSkill ? recipe => recipe.skill : undefined;
  const rewards = buildPermutation(eligible, seed, "recipes-v2", groupFor, variantFor, withinSkillFallback);
  const bonus = Object.create(null);
  if (settings.gatheringMode === "bonus") {
    for (const { key, category } of eligible) {
      if (category === "gathering" && Object.hasOwn(rewards, key)) {
        bonus[key] = rewards[key];
        delete rewards[key];
      }
    }
  }
  return { recipes: rewards, recipeBonuses: bonus };
}

function resolveRecipeOutput(request) {
  const run = getActiveRun(request.player);
  const mapping = request.bonus ? run?.recipeBonuses : run?.recipes;
  if (!mapping || !Object.hasOwn(mapping, request.recipeKey)) return;
  const id = mapping[request.recipeKey];
  const { core } = api;
  if (run.settings.chaosAll || run.settings.chaosRecipes) {
    if (!request.bonus && canAwardChaosItem(core, request.itemId, id)) request.itemId = id;
    return;
  }
  const item = itemDefinition(core, id);
  const original = itemDefinition(core, request.itemId);
  if (!item || !original || item.isStackable() !== original.isStackable() || item.isNoted() !== original.isNoted()) return;
  const cached = core.CacheDefinitions.getItem(id);
  if (!cached || cached.placeholderTemplate >= 0 || (cached.isMembers === true && !core.WorldDefinition.isMembersWorld())) return;
  request.itemId = id;
}

function attach(pluginApi) {
  api = pluginApi;
  pluginApi.onCustomEvent("skilling:recipe-output", resolveRecipeOutput);
  pluginApi.onCustomEvent("skilling:recipe-granted", granted);
}

function granted({ player, recipeKey, itemId, bonus }) {
  const run = getActiveRun(player);
  const mapping = bonus ? run?.recipeBonuses : run?.recipes;
  if (mapping?.[recipeKey] !== itemId) return;
  const name = api.core.ItemDefinition.forId(itemId).getName();
  player.getPacketSender().sendTypedMessage(api.core.ChatType.SPAM,
    bonus ? `Your Randomizer bonus yields ${name}.` : `Your Randomizer recipe yields ${name}.`);
}

module.exports = { attach, buildRecipeMappings, getRecipeCatalog };
