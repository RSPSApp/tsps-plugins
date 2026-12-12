"use strict";

const { buildPermutation } = require("./Permutation.Randomizer");
const { getActiveRun } = require("./Run.Randomizer");
const { buildChaosItemPools, canAwardChaosItem, describeChaosItem, pickChaosItem } = require("./ChaosItems.Randomizer");
const BOSS_NAMES = new Set(require("./boss-names.json"));

const OPTION_BY_CLASS = { r: "lootRegular", s: "lootSlayer", b: "lootBoss", sb: "lootSlayerBoss" };
const PROTECTED_SOURCE = /(?:^|_)(?:tutorial_island|scavenger_beast|gauntlet|soul_wars)(?:_|$)/;
const PROTECTED_ITEM = /\b(?:coins?|tokkul|numulite|platinum token|ashes?|bones?|clue|defender|key|talisman|tablet|totem|shard|fragment|sigil|unsired|pouch|scroll|contract|trophy|heads?|pages?|scales?|mutagen|blighted|gout tuber|ecumenical|looting bag|bruma|tephra)\b/i;
const MATERIAL = /\b(?:ore|bars?|planks?|logs?|hide|dragonhide|leather|essence|gems?|flax|sand|cloth|wool|coal|limpwurt root|snape grass|pure essence)\b/i;
const PROTECTED_SECTION = /\b(?:quest|on.task|progression|contract|wilderness|bloodthirsty)\b/i;
const AMOUNT_LIMITS = [1, 5, 25, 100, 500];
const VALUE_LIMITS = [100, 1_000, 10_000, 100_000, 1_000_000, 10_000_000];
const BOSS_LEVEL_LIMITS = [150, 350, 600, 1_000];
const MONSTER_LEVEL_LIMITS = [20, 50, 100, 150, 250];
const SLAYER_LEVEL_LIMITS = [24, 49, 74, 89];
const EQUIPMENT_LEVEL_LIMITS = [19, 39, 59, 74, 84];

let core;

function classEnabled(settings, scope) {
  return settings[OPTION_BY_CLASS[scope]] ?? (scope === "sb" && settings.lootBoss);
}

function bracket(value, limits) {
  const index = limits.findIndex((limit) => value <= limit);
  return index < 0 ? limits.length : index;
}

function describeSource(coreApi, { npcId, boss, table }) {
  if (!Number.isInteger(npcId) || !table?.table_id || PROTECTED_SOURCE.test(table.table_id)) return null;
  const definition = coreApi.NpcDefinition.forId(npcId);
  const combat = definition.getCombatLevel();
  if (!Number.isSafeInteger(combat) || combat <= 0) return null;
  const slayer = definition.getSlayerLevel();
  // The drop data includes level-1 task targets such as the King Black Dragon. Only an actual
  // Slayer level requirement changes a monster's pool.
  const requiresSlayer = slayer > 1;
  // Some bosses, including Scurrius, lack the cache's boss parameter on their combat forms.
  if (boss || BOSS_NAMES.has(table.wiki_page)) {
    const combatTier = bracket(combat, BOSS_LEVEL_LIMITS);
    if (requiresSlayer) return { scope: "sb", difficulty: `${combatTier}.${bracket(slayer, SLAYER_LEVEL_LIMITS)}` };
    return { scope: "b", difficulty: combatTier };
  }
  if (requiresSlayer) return { scope: "s", difficulty: bracket(slayer, SLAYER_LEVEL_LIMITS) };
  return { scope: "r", difficulty: bracket(combat, MONSTER_LEVEL_LIMITS) };
}

function family(cached) {
  const name = cached.name;
  if (/ rune$/i.test(name)) return "runes";
  if (/\b(?:seed|spore)\b/i.test(name)) return "seeds";
  if (/^grimy /i.test(name)) return "herbs";
  if (cached.inventoryActions?.includes("Drink")) return "drinks";
  if (cached.inventoryActions?.includes("Eat")) return "food";
  if (MATERIAL.test(name)) return "materials";
  if (cached.wearPos >= 0) return `gear${cached.wearPos}`;
  return null;
}

function describeItem(coreApi, itemId, noted, needsNote = false) {
  if (!Number.isInteger(itemId) || itemId < 1) return null;
  const definition = coreApi.ItemDefinition.forId(itemId);
  if (definition.getId() !== itemId || !definition.isPlayerTradeable() || definition.isNoted()) return null;
  const cached = coreApi.CacheDefinitions.getItem(itemId);
  if (cached.placeholderTemplate >= 0 || PROTECTED_ITEM.test(cached.name)) return null;
  const category = family(cached);
  if (!category) return null;

  if ((noted || needsNote) && !coreApi.ItemDefinition.forId(definition.getNoteId()).isNoted()) return null;
  const form = noted ? "note" : definition.isStackable() ? "stack" : "single";
  const requirements = definition.getRequirements();
  const equipLevel = Math.max(0, definition.getCombatRequirement(), ...(requirements ?? []));
  return {
    itemId,
    form,
    category,
    members: cached.isMembers === true,
    value: bracket(definition.getGrandExchangeValue(), VALUE_LIMITS),
    equip: bracket(equipLevel, EQUIPMENT_LEVEL_LIMITS),
  };
}

function hasProtectedContext(entry) {
  return entry.nothing || entry.shared_table || entry.roll_group || entry.bonus_drops?.length ||
      entry.clue_scroll_box || entry.quest_requirement || entry.location_requirement || entry.notes?.length ||
      entry.quantity_alternatives?.length || PROTECTED_SECTION.test(entry.section ?? "");
}

function describeRow(entry, source, item, settings) {
  if (!item || entry.always || hasProtectedContext(entry)) return null;
  const quantity = entry.quantity?.at(-1);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || !Number.isFinite(entry.weight) ||
      !Number.isFinite(entry.out_of) || entry.weight <= 0 || entry.weight >= entry.out_of) return null;

  const chance = entry.weight / entry.out_of;
  const rarity = chance >= 0.1 ? 0 : chance >= 0.01 ? 1 : chance >= 0.001 ? 2 : 3;
  const amount = bracket(quantity, AMOUNT_LIMITS);
  const band = settings.lootBalance === "tier" ? source.difficulty : "any";
  const key = `${source.scope}:${band}:${Number(entry.pre_roll === true)}:${rarity}:${amount}:${Number(entry.noted === true)}:${item.itemId}`;
  const group = [source.scope, band, entry.pre_roll === true, rarity, amount, item.form, item.category, item.members];
  if (settings.lootBalance === "tier") group.push(item.value, item.equip);
  return { key, group, itemId: item.itemId };
}

function chaosDropKey(id, noted) {
  return `${id}:${Number(noted)}`;
}

function eligibleChaosDrop(entry) {
  return Number.isSafeInteger(entry?.item_id) && entry.item_id > 0 && !hasProtectedContext(entry);
}

function buildChaosLootMapping(core, seed, sources, chaosItemPools) {
  const pools = chaosItemPools ?? buildChaosItemPools(core);
  const tables = new Set();
  const itemIds = new Set();
  for (const { table } of sources) {
    if (!table?.table_id || PROTECTED_SOURCE.test(table.table_id) || tables.has(table)) continue;
    tables.add(table);
    for (const entry of table.entries ?? []) {
      if (eligibleChaosDrop(entry)) itemIds.add(entry.item_id);
    }
  }

  const mapping = Object.create(null);
  for (const itemId of itemIds) {
    if (PROTECTED_ITEM.test(core.CacheDefinitions.getItem(itemId)?.name ?? "")) continue;
    // A drop can be banknoted by an encounter or diary too. Retain its credited form.
    for (const noted of [false, true]) {
      const original = describeChaosItem(core, itemId, noted);
      if (!original) continue;
      const key = chaosDropKey(itemId, noted);
      const replacement = pickChaosItem(pools, original, seed, "npc-item-chaos-v1", key);
      if (replacement !== null) mapping[key] = replacement;
    }
  }
  return mapping;
}

function buildLootMapping(api, seed, settings, chaosItemPools) {
  if (!settings.chaosAll && (settings.chaosNpcTables ||
      !Object.keys(OPTION_BY_CLASS).some(scope => classEnabled(settings, scope)))) return {};
  const request = { sources: [] };
  api.emitCustomEvent("npc-drops:catalog", request);
  if (settings.chaosAll) return buildChaosLootMapping(api.core, seed, request.sources, chaosItemPools);
  const byKey = new Map();
  const items = new Map();
  const seen = new Map();
  for (const entry of request.sources) {
    const source = describeSource(api.core, entry);
    if (!source || !classEnabled(settings, source.scope)) continue;
    // Numerous NPC variants share the same table. Once per source class and difficulty is enough.
    const sourceKey = `${source.scope}:${source.difficulty}`;
    let scanned = seen.get(entry.table);
    if (!scanned) seen.set(entry.table, scanned = new Set());
    if (scanned.has(sourceKey)) continue;
    scanned.add(sourceKey);
    for (const row of entry.table.entries ?? []) {
      if (!Number.isInteger(row.item_id)) continue;
      const itemKey = `${row.item_id}:${Number(row.noted === true)}`;
      if (!items.has(itemKey)) items.set(itemKey, describeItem(api.core, row.item_id, row.noted === true));
      const candidate = describeRow(row, source, items.get(itemKey), settings);
      if (candidate) byKey.set(candidate.key, candidate);
    }
  }
  return buildPermutation([...byKey.values()], seed, "npc-loot-v1", (row) => row.group);
}

function resolveChaosLootItems(event, mapping) {
  if (!event.table?.table_id || PROTECTED_SOURCE.test(event.table.table_id)) return;
  for (const drop of event.drops) {
    const entry = event.entryFor(drop);
    if (!eligibleChaosDrop(entry) || entry.item_id !== drop.itemId ||
        PROTECTED_ITEM.test(core.CacheDefinitions.getItem(drop.itemId)?.name ?? "")) continue;
    const noted = Boolean(drop.noted ?? entry.noted);
    const id = mapping[chaosDropKey(drop.itemId, noted)];
    if (Number.isSafeInteger(id) && canAwardChaosItem(core, drop.itemId, id, noted)) drop.itemId = id;
  }
}

function resolveLootItems(event) {
  const run = getActiveRun(event.player);
  if (!run?.loot || !run.settings) return;
  if (run.settings.chaosAll) return resolveChaosLootItems(event, run.loot);
  if (run.settings.chaosNpcTables) return;
  const source = describeSource(core, event);
  if (!source || !classEnabled(run.settings, source.scope)) return;
  for (const drop of event.drops) {
    const entry = event.entryFor(drop);
    if (!entry || entry.item_id !== drop.itemId) continue;
    const original = describeItem(core, drop.itemId, entry.noted === true);
    const row = describeRow(entry, source, original, run.settings);
    if (!row || !Object.hasOwn(run.loot, row.key)) continue;
    const target = describeItem(core, run.loot[row.key], entry.noted === true, drop.noted === true);
    if (target && target.category === original.category && target.form === original.form && target.members === original.members) {
      drop.itemId = target.itemId;
    }
  }
}

function attach(api) {
  core = api.core;
  api.onCustomEvent("npc-drops:resolve-items", resolveLootItems);
}

module.exports = { attach, buildLootMapping };
