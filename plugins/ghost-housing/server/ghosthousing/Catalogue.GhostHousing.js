"use strict";

const ctx = require("./Context.GhostHousing");

// These hotspots install a link, hazard or enclosure that needs the POH's room grid.
const POH_LINKS = new Set([
  "EXIT_PORTAL", "DUNGEON_ENTRANCE", "TRAP_TRAPDOOR", "STEEL_CAGE_TRAP", "LESSER_MAGIC_CAGE", "GREATER_MAGIC_CAGE",
]);
const POH_HOTSPOTS = /^(?:(?:SKILL|QUEST)_HALL_STAIRS_(?:UP|DOWN)|DUNGEON_(?:STAIRS(?:_GUARD_[12])?|GUARD|TRAP_[12]|DOOR_[12])|OUBLIETTE_(?:FLOOR_SPACE|GUARD)|LADDER|TRAPDOOR|PRISON|PET_HOUSE|PET_LIST|PET_FEEDER|ARENA|COMBAT_RING|BALANCE_BEAM|TREASURE_BOSS|TREASURE|LEVER)$/;
const RAID_STORAGE = /^(?:SMALL|MEDIUM|LARGE)_STORAGE_UNIT$/;
const LIVING = /bedroom|dining room|parlour|throne room/;
const WORK = /kitchen|study|workshop|costume room/;
const PLAY = /games room|combat room/;
const TRAVEL = /^(?:GUILD_TROPHY|TELEPORT_SPACE|PORTAL_(?:[123]|NEXUS))$/;
// Some useful furniture is operated with an inventory item instead of a loc menu action.
const ITEM_USE_HOTSPOTS = new Set(["STOVE", "BARREL", "SINK", "CRYSTAL_BALL"]);
const ITEM_USE_RECIPES = new Set(["ARMOUR_STAND", "CAPE_HANGER"]);
const DISPLAY_ACTIONS = /^(?:build|upgrade|remove|examine|admire|look-at|view-display)$/i;

const TABS = ["All", "Living", "Decor", "Garden", "Travel", "Workshop", "Games", "Utility"];

function worldCompatible(recipe) {
  return !recipe.legacyDisplay && !POH_LINKS.has(recipe.key) && !POH_HOTSPOTS.test(recipe.hotspotKey ?? "") &&
    !RAID_STORAGE.test(recipe.key);
}

function canPlaceNew(recipe, creative) {
  return worldCompatible(recipe) && (creative || !recipe.upgradeFrom);
}

/** Base definitions for morphing furniture can have no names or actions. */
function furnitureActions(objectIds) {
  const seen = new Set(), actions = new Set();
  function visit(id) {
    if (id < 0 || seen.has(id)) return;
    seen.add(id);
    const definition = ctx.core.CacheDefinitions.getObject(id);
    for (const action of definition?.actions ?? []) if (action && !DISPLAY_ACTIONS.test(action)) actions.add(action);
    for (const variant of definition?.transforms ?? []) visit(variant);
  }
  objectIds.forEach(visit);
  return actions;
}

function categoryTabs(recipe) {
  const room = recipe.category ?? "";
  const primary = LIVING.test(room) ? 1 : /garden|menagerie/.test(room) ? 3 : WORK.test(room) ? 5 : PLAY.test(room) ? 6 : 2;
  if (room.includes("portal") || recipe.hotspotKey === "JEWELLERY_BOX") return [4];
  const actions = furnitureActions(recipe.objectIds);
  if (TRAVEL.test(recipe.hotspotKey ?? "") && actions.size) return primary === 2 ? [4] : [primary, 4];
  if (actions.size || ITEM_USE_HOTSPOTS.has(recipe.hotspotKey) || ITEM_USE_RECIPES.has(recipe.key)) return primary === 2 ? [7] : [primary, 7];
  return primary === 2 ? [2] : [primary, 2];
}

module.exports = { TABS, worldCompatible, canPlaceNew, categoryTabs };
