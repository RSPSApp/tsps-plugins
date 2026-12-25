"use strict";

const ctx = require("./Context.GhostHousing");
const { at } = require("./Properties.GhostHousing");

const KEY = "MARKET_STALL";
const NAME = "Market stall";
const BASE_LOC = "hos_stall_empty";
const SOURCE = "ghosthousing-market-stall";

// The cache model's open counter is 256 × 128 units and sits 94 units
// above its base. The back rail starts at +42, beyond these two rows.
const COUNTER_HEIGHT = 94;
const SLOTS = [[-76, -20], [0, -20], [76, -20], [-76, 20], [0, 20], [76, 20]];
const CAPACITY = SLOTS.length;
let stallLocId;

function initialize() {
  const cache = ctx.core.CacheDefinitions;
  const baseId = cache.getLocId(BASE_LOC);
  if (!Number.isInteger(baseId) || baseId < 0) throw new Error("The market stall model is missing from the active cache.");
  const minimum = Math.max(50000, cache.getBaseCounts().objects);
  let id = minimum;
  while (id < 65535 && cache.hasCustomDefinition("loc", id)) {
    if (cache.getCustomDefinitionOwner("loc", id) === SOURCE) break;
    id++;
  }
  if (id >= 65535) throw new Error("No custom loc ID is available for the market stall.");
  cache.registerCustomDefinitions([{
    kind: "loc", id, baseId,
    fields: { name: NAME, desc: "A stall for selling items to visitors.", actions: ["Browse", null, null, null, null] },
  }], SOURCE);
  ctx.core.ObjectDefinition.invalidateCache(id);
  stallLocId = id;
  return id;
}

function id() { return stallLocId; }

function rows(layer) {
  const displays = [];
  for (const record of ctx.store.get().homes[layer.property.id]?.furniture ?? []) {
    if (record.key !== KEY || !Array.isArray(record.listings)) continue;
    const stall = layer.built.get(`${record.id}:0`);
    if (!stall || stall.getId() !== stallLocId) continue;
    const face = stall.getFace(), shape = stall.getType();
    const yaw = face * 90 + (stall.getRenderOffset()?.[2] ?? 0);
    const radians = yaw * Math.PI / 180;
    const cos = Math.cos(radians), sin = Math.sin(radians);
    const items = [];
    for (const [slot, [x, y]] of SLOTS.entries()) {
      const listing = record.listings[slot];
      if (!listing || !Number.isInteger(listing.itemId) || listing.itemId < 0 ||
          !Number.isInteger(listing.quantity) || listing.quantity <= 0) continue;
      items.push([listing.itemId, listing.quantity, Math.round(x * cos + y * sin),
        Math.round(-x * sin + y * cos), COUNTER_HEIGHT, yaw]);
    }
    if (items.length) {
      const [x, y, plane] = at(stall.getLocation());
      displays.push({ x, y, plane, id: stallLocId, shape, face, items });
    }
  }
  return displays;
}

module.exports = { KEY, NAME, CAPACITY, initialize, id, rows };
