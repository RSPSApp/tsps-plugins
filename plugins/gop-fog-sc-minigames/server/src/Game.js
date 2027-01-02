"use strict";

// What this plugin needs of the server it runs in: the numbers of its own things and the operations of the server's content services.
// Numbers are only known at "cache:ready", so everything but the entry file loads after that.

const FOLDERS = { sprites: "sprite", animations: "animation", graphics: "graphic", models: "model" };
let api = null, idOf = null, services = null, name = null;

/** The names of one game's things: in the cache each has the game before it ("gop-portal"). */
function of(game) {
  const named = (alias) => `${name}:${game}-${alias}`;
  /** "portal" or "animations/a10132" as its number. A number stays what it is. */
  const id = (thing) => {
    if (typeof thing === "number") return thing;
    const [folder, alias] = thing.split("/");
    if (alias) return idOf(named(alias), FOLDERS[folder]);
    for (const kind of ["item", "npc", "object"]) {
      try { return idOf(named(thing), kind); } catch { /* not one of these */ }
    }
    return idOf(named(thing));
  };
  /** The number of an item, NPC or object, for a name that more than one of them has. */
  const as = (kind, alias) => idOf(named(alias), kind);
  return { id, as, main, api: () => api, core: () => api.core };
}

function start(pluginApi, ready, pluginId) {
  api = pluginApi;
  idOf = ready.idOf;
  name = pluginId;
  nameStats();
}

/** An item file in cache/ names its equipment slot and weapon type; the server wants the things those names stand for. */
function nameStats() {
  const { ItemDefinition, WeaponInterfaces } = api.core;
  // The list of slots is not among the things a plugin is given; the slot of a whip leads to it.
  const EquipmentType = ItemDefinition.forId(4151).getEquipmentType().constructor;
  for (const item of ItemDefinition.definitions.values()) {
    for (const [key, all] of [["equipmentType", EquipmentType], ["weaponInterface", WeaponInterfaces]]) {
      if (typeof item[key] === "string" && all[item[key]]) item[key] = all[item[key]];
    }
  }
}

/** The parts of the server's own plugins (content:services). */
function main() {
  if (!services) {
    const request = { services: null };
    api.emitCustomEvent("content:services", request);
    services = request.services;
    if (!services) throw new Error("This server is too old for this plugin: it has no content:services");
  }
  return services;
}

module.exports = { of, start, api: () => api };
