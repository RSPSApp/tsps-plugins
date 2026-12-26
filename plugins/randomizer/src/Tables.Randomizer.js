"use strict";

const { createHash } = require("node:crypto");
const { getActiveRun } = require("./Run.Randomizer");

const PROTECTED_TABLE = /(?:^|_)(?:tutorial_island|gauntlet|soul_wars)(?:_|$)/i;
const RESTRICTED_VARIANT = /\b(?:diary|slayer task|while on task|quest)\b/i;
const PROTECTED_ROW = /\b(?:quest|on.task|progression|contract|wilderness slayer|bloodthirsty|diary)\b/i;
const CONDITIONAL_NOTE = /\b(?:only (?:dropped|obtained|available|appears)|requires? (?:a|an|the)|during (?:a|an|the)|if (?:a|an|the|you|your)|when (?:a|an|the|you|your))\b/i;
const PROTECTED_ITEM = /\b(?:key|clue|casket|contract|medallion|looting bag)\b/i;

let core;
let preparedTables = new WeakMap();

function tableEnabled(settings) {
  return settings.chaosAll === true || settings.chaosNpcTables === true;
}

function sourceEligible(table) {
  return typeof table?.table_id === "string" && !PROTECTED_TABLE.test(table.table_id) && !table.reward_chain;
}

function portableItem(coreApi, itemId, members) {
  if (!Number.isSafeInteger(itemId) || itemId <= 0 || itemId >= coreApi.CacheDefinitions.getCounts().items) return false;
  const cached = coreApi.CacheDefinitions.getItem(itemId);
  if (!cached || cached.placeholderTemplate >= 0 || (!members && cached.isMembers === true) || PROTECTED_ITEM.test(cached.name)) return false;
  const item = coreApi.ItemDefinition.forId(itemId);
  return item.getId() === itemId && item.isPlayerTradeable() && !item.isNoted();
}

function protectedRow(entry, contextual) {
  return Boolean(entry && (entry.clue_scroll_box || contextual(entry) || PROTECTED_ROW.test(entry.section ?? "") ||
    entry.quantity_alternatives?.some(alternative => alternative.condition) ||
    entry.notes?.some(note => CONDITIONAL_NOTE.test(note))));
}

function stableData(value) {
  if (Array.isArray(value)) return value.map(stableData);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, stableData(value[key])]));
}

// Descriptive fields: a catalogue update that changes only these does not change what a table drops.
const DESCRIPTIVE = new Set(["name", "label", "table_name", "wiki_page", "section", "notes",
  "rarity", "published_rarity", "assumed_rarity", "weight_basis"]);

function rollData(value) {
  if (Array.isArray(value)) return value.map(rollData);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).filter(key => !DESCRIPTIVE.has(key)).sort().map(key => [key, rollData(value[key])]));
}

const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

/** Keep the donor's rolls and weights, leaving any gated or unportable outcomes empty. */
function prepare(coreApi, donor, contextual, describeSharedTables) {
  const members = coreApi.WorldDefinition.isMembersWorld();
  let modes = preparedTables.get(donor);
  if (!modes) preparedTables.set(donor, modes = new Map());
  if (modes.has(members)) return modes.get(members);

  let portable = 0;
  const allowed = (entry) => !protectedRow(entry, contextual) && portableItem(coreApi, entry.item_id, members);
  const copyRow = (entry) => ({ ...entry, quest_requirement: null, location_requirement: null });
  function transfer(entries) {
    return (entries ?? []).flatMap(entry => {
      const copy = copyRow(entry);
      if (entry.nothing) return [copy];
      if (allowed(entry) || (entry.shared_table && !protectedRow(entry, contextual))) {
        portable++;
        if (entry.bonus_drops) copy.bonus_drops = entry.bonus_drops.filter(allowed).map(copyRow);
        return [copy];
      }
      if (!entry.always && Number.isFinite(entry.weight) && entry.weight > 0) {
        return [{ ...copy, nothing: true }];
      }
      return [];
    });
  }
  const table = {
    table_id: donor.table_id,
    wiki_page: donor.wiki_page,
    main_max_roll: donor.main_max_roll,
    rolls: donor.rolls,
    boss: donor.boss,
    entries: transfer(donor.entries),
    tertiary: transfer(donor.tertiary),
    tertiary_groups: donor.tertiary_groups?.map(group => ({ ...group, entries: transfer(group.entries) })),
  };
  const configuration = [table, describeSharedTables?.(table) ?? {}];
  // Runs started on 1.0.0 saved a hash of every field, notes included.
  const prepared = portable
    ? { table, fingerprint: digest(rollData(configuration)), legacyFingerprint: digest(stableData(configuration)) } : null;
  modes.set(members, prepared);
  return prepared;
}

function buildNpcTableMapping(api, seed, settings) {
  if (!tableEnabled(settings)) return {};
  const request = { sources: [] };
  api.emitCustomEvent("npc-drops:catalog", request);
  const contextual = request.isContextualRow ?? (() => false);
  const sources = new Set();
  const donors = new Map();
  for (const { npcId, table, canonical } of request.sources) {
    if (!sourceEligible(table) || !(api.core.NpcDefinition.forId(npcId).getCombatLevel() > 0)) continue;
    const id = table.table_id;
    sources.add(id);
    if (!canonical || donors.has(id) || RESTRICTED_VARIANT.test(table.label ?? "")) continue;
    const result = prepare(api.core, table, contextual, request.describeSharedTables);
    if (result) donors.set(id, result.fingerprint);
  }
  const donorIds = [...donors.keys()].sort();
  const indices = new Map(donorIds.map((id, index) => [id, index]));
  const mapping = Object.create(null);
  for (const source of [...sources].sort()) {
    const original = indices.get(source);
    const alternatives = donorIds.length - Number(original !== undefined);
    if (alternatives < 1) continue;
    const roll = createHash("sha256").update(JSON.stringify(["npc-tables-v1", seed, source])).digest().readUInt32BE(0);
    const offset = roll % alternatives;
    const id = donorIds[original !== undefined && offset >= original ? offset + 1 : offset];
    mapping[source] = Object.freeze({ id, fingerprint: donors.get(id) });
  }
  return mapping;
}

function resolveTable(request) {
  const { player, table, isContextualRow, findTable, describeSharedTables } = request;
  const run = getActiveRun(player);
  if (!run?.npcTables || !tableEnabled(run.settings) || !sourceEligible(table) ||
      !Object.hasOwn(run.npcTables, table.table_id)) return;
  const entry = run.npcTables[table.table_id];
  const donor = findTable(entry?.id);
  if (!sourceEligible(donor) || RESTRICTED_VARIANT.test(donor.label ?? "")) return;
  const prepared = prepare(core, donor, isContextualRow, describeSharedTables);
  if (!prepared || (prepared.fingerprint !== entry.fingerprint && prepared.legacyFingerprint !== entry.fingerprint)) return;
  const members = core.WorldDefinition.isMembersWorld();
  request.replacement = prepared.table;
  request.retain = (drop, row) => protectedRow(row, isContextualRow) || !portableItem(core, drop.itemId, members);
  request.allow = (drop) => portableItem(core, drop.itemId, members);
}

function attach(api) {
  core = api.core;
  preparedTables = new WeakMap();
  api.onCustomEvent("npc-drops:table-override", resolveTable);
}

module.exports = { attach, buildNpcTableMapping };
