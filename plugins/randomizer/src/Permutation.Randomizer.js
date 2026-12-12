"use strict";

const { createHash } = require("node:crypto");

function shuffle(values, seed, namespace, pool) {
  for (let index = values.length - 1; index > 0; index--) {
    const hash = createHash("sha256").update(JSON.stringify([seed, namespace, pool, index])).digest();
    const other = hash.readUInt32BE(0) % (index + 1);
    [values[index], values[other]] = [values[other], values[index]];
  }
  return values;
}

function assign(mapping, source, target) {
  if (source.itemId === target.itemId) return;
  for (const key of source.keys) mapping[key] = target.itemId;
}

function rotate(entries, assignTarget) {
  for (let index = 0; index < entries.length; index++) {
    assignTarget(entries[index], entries[(index + 1) % entries.length]);
  }
}

/** Exchange targets to fix same-item assignments while keeping both swaps across variants. */
function repairSameItemSwaps(targets) {
  for (const [source, target] of targets) {
    if (source.itemId !== target.itemId) continue;
    for (const [other, otherTarget] of targets) {
      if (source.variant === otherTarget.variant || other.variant === target.variant ||
          source.itemId === otherTarget.itemId || other.itemId === target.itemId) continue;
      targets.set(source, otherTarget);
      targets.set(other, target);
      break;
    }
  }
}

function swapAcrossVariants(mapping, entries, fillWithinVariant) {
  const groups = new Map();
  for (const entry of entries) {
    if (!groups.has(entry.variant)) groups.set(entry.variant, []);
    groups.get(entry.variant).push(entry);
  }
  const queues = [...groups.values()];
  const sortQueues = () => queues.sort((left, right) => right.length - left.length);
  const targets = new Map();
  const assignAcross = (source, target) => targets.set(source, target);

  // An odd pool can use a three-way swap when all remaining items can form pairs.
  sortQueues();
  const [first, second, third] = queues;
  if (third && entries.length % 2 === 1 && first.length <= Math.floor(entries.length / 2)) {
    rotate([first.pop(), second.pop(), third.pop()], assignAcross);
  }

  // Pair the two largest remaining groups so the dominant variant cannot strand a smaller one.
  while (queues.length > 1) {
    sortQueues();
    const [left, right] = queues;
    if (right.length === 0) break;
    rotate([left.pop(), right.pop()], assignAcross);
  }
  repairSameItemSwaps(targets);
  for (const [source, target] of targets) assign(mapping, source, target);
  if (fillWithinVariant) {
    for (const queue of queues) {
      if (queue.length > 1) rotate(queue, (source, target) => assign(mapping, source, target));
    }
  }
}

/**
 * Shuffle distinct outputs within each compatible pool. Every occurrence of an output in
 * that pool takes the same replacement. With variantFor, pair different variants first.
 * Excess entries can stay unchanged or swap within the same variant.
 */
function buildPermutation(rows, seed, namespace, groupFor, variantFor, fillWithinVariant = false) {
  const pools = new Map();
  for (const row of rows) {
    const group = groupFor(row);
    if (group == null) continue;
    const pool = JSON.stringify(group);
    if (!pools.has(pool)) pools.set(pool, new Map());
    const entries = pools.get(pool);
    const variant = variantFor?.(row);
    const entryKey = JSON.stringify([variant, row.itemId]);
    if (!entries.has(entryKey)) entries.set(entryKey, { variant, itemId: row.itemId, keys: [] });
    entries.get(entryKey).keys.push(row.key);
  }

  const mapping = Object.create(null);
  for (const [pool, entries] of pools) {
    if (entries.size < 2) continue;
    const sorted = [...entries.keys()].sort().map(key => entries.get(key));
    const shuffled = shuffle(sorted, seed, namespace, pool);
    if (variantFor) swapAcrossVariants(mapping, shuffled, fillWithinVariant);
    else rotate(shuffled, (source, target) => assign(mapping, source, target));
  }
  return mapping;
}

module.exports = { buildPermutation };
