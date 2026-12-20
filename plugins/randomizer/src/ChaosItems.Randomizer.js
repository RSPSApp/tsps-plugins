"use strict";

const { createHash } = require("node:crypto");

const PROTECTED = /\b(?:coins?|tokkul|numulite|bonds?|key|keyring|clue|casket|token|talisman|contract|writ|trinket|pet|voucher)\b/i;
const FORMS = ["single", "stack", "note"];

function noteFor(core, item) {
  const id = item.getNoteId();
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const note = core.ItemDefinition.forId(id);
  return note.getId() === id && note.isNoted() && note.getNoteId() === item.getId() ? id : null;
}

/** Recipes can carry an actual note ID. Loot carries a base ID and a note flag. */
function describeChaosItem(core, itemId, noted = false) {
  if (!Number.isSafeInteger(itemId) || itemId <= 0) return null;
  const item = core.ItemDefinition.forId(itemId);
  if (item.getId() !== itemId) return null;
  const isCertificate = item.isNoted();
  const base = isCertificate ? core.ItemDefinition.forId(item.getNoteId()) : item;
  const baseId = base.getId();
  const cached = core.CacheDefinitions.getItem(baseId);
  if (!Number.isSafeInteger(baseId) || baseId <= 0 || base.isNoted() || !base.isPlayerTradeable() ||
      !cached?.name || cached.name === "null" || cached.placeholderTemplate >= 0 ||
      (cached.isUnlockable && !cached.isTradable) ||
      PROTECTED.test(cached.name) || (cached.isMembers && !core.WorldDefinition.isMembersWorld())) return null;

  const note = noted || isCertificate;
  const noteId = note ? noteFor(core, base) : null;
  if ((note && noteId === null) || (isCertificate && (noted || noteId !== itemId))) return null;
  return {
    baseId, form: note ? "note" : base.isStackable() ? "stack" : "single",
    exchangeable: cached.isTradable === true,
  };
}

function buildChaosItemPools(core) {
  const { CacheDefinitions } = core;
  const count = CacheDefinitions.getBaseCounts?.().items ?? CacheDefinitions.getCounts().items;
  const custom = new Set([
    ...(CacheDefinitions.getCustomItems?.() ?? []).map(item => item.id),
    ...(CacheDefinitions.getCustomDefinitions?.() ?? []).filter(row => row.kind === "item").map(row => row.id),
  ].filter(id => Number.isSafeInteger(id) && id >= count));
  const pools = Object.fromEntries(FORMS.map(form => [form, { items: [], index: new Map() }]));

  function add(form, baseId, noteId = null) {
    const { items, index } = pools[form];
    index.set(baseId, items.length);
    items.push({ baseId, noteId });
  }

  function scan(id) {
    const cached = CacheDefinitions.getItem(id);
    // A positively exchangeable cache item is a usable donor. Internal item variants and quest
    // items may be named or be transferable between players without appearing on the Exchange.
    if (!cached?.isTradable || cached.noteTemplate >= 0 || cached.placeholderTemplate >= 0) return;
    const item = describeChaosItem(core, id);
    if (!item) return;
    add(item.form, id);
    const noteId = noteFor(core, core.ItemDefinition.forId(id));
    if (noteId !== null) add("note", id, noteId);
  }

  for (let id = 1; id < count; id++) scan(id);
  for (const id of [...custom].sort((left, right) => left - right)) scan(id);
  return pools;
}

function pickChaosItem(pools, source, seed, namespace, key, useCertificate = false) {
  const { items, index } = pools[source.form];
  const exclude = index.get(source.baseId);
  const size = items.length - Number(exclude !== undefined);
  if (size === 0) return null;
  const hash = createHash("sha256").update(JSON.stringify([seed, namespace, key])).digest();
  const roll = hash.readUInt32BE(0) % size;
  const item = items[exclude !== undefined && roll >= exclude ? roll + 1 : roll];
  return source.form === "note" && useCertificate ? item.noteId : item.baseId;
}

function canAwardChaosItem(core, sourceId, targetId, noted = false) {
  const source = describeChaosItem(core, sourceId, noted);
  const target = describeChaosItem(core, targetId, noted);
  return Boolean(target?.exchangeable && source?.form === target.form && source.baseId !== target.baseId);
}

module.exports = { buildChaosItemPools, canAwardChaosItem, describeChaosItem, pickChaosItem };
