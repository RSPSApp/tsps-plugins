"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { ensureDirectory, syncDirectory } = require("../helpers/syncDirectory");

/** One registry, independent of online players. Writes replace the previous complete snapshot. */
function openStore(file) {
  const directory = path.dirname(file);
  const exists = fs.existsSync(file);
  if (exists) syncDirectory(directory);
  let state = exists ? JSON.parse(fs.readFileSync(file, "utf8")) : { version: 1, homes: {}, properties: [] };
  let uncertainRename;
  if (state.version !== 1 || !state.homes || !Array.isArray(state.properties)) throw new Error("Unsupported GhostHousing save");
  state.deliveries??=[];state.operations??=[];state.furnitureItemIds??={};state.removedProperties??=[];
  function commit(change) {
    if (uncertainRename) throw new Error("Housing save durability is uncertain. Reopen the save before writing again.", { cause: uncertainRename });
    const next = structuredClone(state);
    const result = change(next);
    ensureDirectory(directory);
    const temporary = `${file}.tmp`;
    try {
      fs.writeFileSync(temporary, JSON.stringify(next), { flush: true });
      fs.renameSync(temporary, file);
      try {
        syncDirectory(directory);
      } catch (error) {
        // The rename may or may not survive a restart. Do not use either version as
        // the base for another write until the authoritative file is reopened.
        uncertainRename = error;
        throw error;
      }
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
    state = next;
    return result;
  }
  return { get: () => state, commit };
}

module.exports = { openStore };
