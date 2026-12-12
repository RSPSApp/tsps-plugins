"use strict";

const { buildPermutation } = require("./Permutation.Randomizer");
const { getActiveRun } = require("./Run.Randomizer");
const { buildChaosItemPools, canAwardChaosItem, describeChaosItem, pickChaosItem } = require("./ChaosItems.Randomizer");

const SETTING_BY_SOURCE = { clue: "lootClues", barrows: "lootBarrows" };
const AMOUNT_LIMITS = [1, 5, 25, 100, 500];
const VALUE_LIMITS = [100, 1_000, 10_000, 100_000, 1_000_000, 10_000_000];
const PROTECTED = /\b(?:coins?|key|clue|casket|case|token|talisman|bloodhound)\b/i;

let core;

function band(value, limits) {
  const index = limits.findIndex(limit => value <= limit);
  return index === -1 ? limits.length : index;
}

function describeItem(api, itemId, noted) {
  const item = api.ItemDefinition.forId(itemId);
  if (item.getId() !== itemId || !item.isPlayerTradeable() || item.isNoted()) return null;
  const cached = api.CacheDefinitions.getItem(itemId);
  if (!cached?.name || PROTECTED.test(cached.name) || cached.placeholderTemplate >= 0) return null;
  if (noted && !api.ItemDefinition.forId(item.getNoteId()).isNoted()) return null;
  return {
    members: cached.isMembers === true,
    form: noted ? "note" : item.isStackable() ? "stack" : "single",
    value: band(item.getGrandExchangeValue(), VALUE_LIMITS),
  };
}

function rewardOdds({ source, chance }) {
  if (source !== "clue" || !Number.isFinite(chance)) return null;
  if (chance >= 0.1) return "common";
  if (chance >= 0.01) return "uncommon";
  if (chance >= 0.001) return "rare";
  return "very-rare";
}

function rewardKey(row) {
  const { source, tier, kind, itemId, noted, maxAmount } = row;
  return JSON.stringify([source, tier, kind, itemId, noted, maxAmount, rewardOdds(row)]);
}

function buildRewardMapping(api, seed, settings, chaosItemPools) {
  const chaos = settings.chaosAll || settings.chaosRewards;
  if (!chaos && !Object.values(SETTING_BY_SOURCE).some(option => settings[option])) return {};
  const catalog = { rows: [] };
  api.emitCustomEvent("rewards:loot-catalog", catalog);
  if (chaos) {
    const pools = chaosItemPools ?? buildChaosItemPools(api.core);
    const mapping = Object.create(null);
    for (const row of catalog.rows) {
      if (!Object.hasOwn(SETTING_BY_SOURCE, row.source)) continue;
      if (!describeItem(api.core, row.itemId, row.noted)) continue;
      const original = describeChaosItem(api.core, row.itemId, row.noted);
      if (!original) continue;
      const key = rewardKey(row);
      const replacement = pickChaosItem(pools, original, seed, "reward-chaos-v1", key);
      if (replacement !== null) mapping[key] = replacement;
    }
    return mapping;
  }
  const rows = [];
  for (const row of catalog.rows) {
    if (!settings[SETTING_BY_SOURCE[row.source]]) continue;
    const item = describeItem(api.core, row.itemId, row.noted);
    if (!item) continue;
    const group = [row.source, row.tier, row.kind, item.members, item.form, band(row.maxAmount, AMOUNT_LIMITS)];
    const odds = rewardOdds(row);
    if (odds !== null) group.push(odds);
    if (settings.lootBalance === "tier") group.push(item.value);
    rows.push({ key: rewardKey(row), itemId: row.itemId, group });
  }
  return buildPermutation(rows, seed, "personal-loot", row => row.group);
}

function resolveReward(request) {
  const run = getActiveRun(request.player);
  if (!run?.rewards || !Object.hasOwn(SETTING_BY_SOURCE, request.row.source)) return;
  const chaos = run.settings.chaosAll || run.settings.chaosRewards;
  if (!chaos && !run.settings[SETTING_BY_SOURCE[request.row.source]]) return;
  const id = run.rewards[rewardKey(request.row)];
  if (!Number.isSafeInteger(id)) return;
  const original = describeItem(core, request.row.itemId, request.row.noted);
  if (chaos) {
    if (original && canAwardChaosItem(core, request.row.itemId, id, request.row.noted)) request.itemId = id;
    return;
  }
  const target = describeItem(core, id, request.row.noted);
  if (original && target && original.members === target.members && original.form === target.form) request.itemId = id;
}

function attach(api) {
  core = api.core;
  api.onCustomEvent("rewards:loot-output", resolveReward);
}

module.exports = { attach, buildRewardMapping };
