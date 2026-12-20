"use strict";

const ANVIL_PRODUCTS = new Set([
  "Dagger", "Sword", "Scimitar", "Longsword", "2h sword", "Mace", "Warhammer", "Battleaxe",
  "Chainbody", "Platelegs", "Plateskirt", "Platebody", "Med helm", "Full helm", "Sq shield", "Kiteshield", "Knives",
]);
const PROTECTED_ANVIL_ITEMS = [
  "BRONZE_DAGGER", "BRONZE_MED_HELM", "IRON_CHAINBODY", "BRONZE_BATTLEAXE", "IRON_LONGSWORD",
  "BRONZE_PLATEBODY", "IRON_PLATEBODY", "STEEL_LONGSWORD", "STEEL_DAGGER", "STEEL_MACE",
  "STEEL_WARHAMMER", "STEEL_FULL_HELM", "STEEL_PLATEBODY", "STEEL_PLATELEGS", "STEEL_BATTLEAXE",
  "STEEL_MED_HELM", "STEEL_CHAINBODY", "ADAMANT_CHAINBODY", "ADAMANT_SCIMITAR",
];
const PROTECTED_FOOD = new Set([
  "meat", "chicken", "rabbit", "bread", "shrimps", "anchovies", "redberry pie", "trout", "salmon",
  "chompy", "jubbly", "karambwan", "lava eel", "fishcake", "shark", "yellowfin",
]);
const FISH = [
  "RAW_SHRIMPS", "RAW_ANCHOVIES", "RAW_SARDINE", "RAW_HERRING", "RAW_TROUT", "RAW_PIKE", "RAW_SALMON",
  "RAW_TUNA", "RAW_LOBSTER", "RAW_SWORDFISH", "RAW_SHARK", "RAW_MACKEREL", "RAW_COD", "RAW_BASS",
  "RAW_CAVE_EEL", "RAW_SLIMY_EEL", "RAW_ANGLERFISH",
];
const ROCKS = new Set([
  "Clay rocks", "Copper rocks", "Tin rocks", "Iron rocks", "Silver rocks", "Coal rocks", "Gold rocks",
  "Mithril rocks", "Adamantite rocks", "Runite rocks", "Soft clay rocks", "Lead rocks", "Nickel rocks", "Amethyst crystals",
]);
const TREES = new Set([
  "normal tree", "oak", "willow", "teak", "maple", "mahogany", "yew", "magic", "redwood", "arctic pine",
  "jatoba", "camphor", "ironwood", "rosewood",
]);
const CROP_TYPES = new Set(["ALLOTMENT", "HERB", "HOPS", "BUSH", "FRUIT_TREE", "CACTUS", "MUSHROOM", "CALQUAT"]);
const TRAP_TYPES = new Set(["bird", "box", "deadfall", "pit", "swamp", "orange", "red", "black"]);
const PROTECTED_SALVAGE = /\b(?:coins?|platinum token|repair kit|schematic|chart|key|clue|bottle|frag|doll|ensouled)\b/i;
const PROTECTED_PICKPOCKET = /\b(?:coins?|tokkul|lockpick|clue|keys?|frag|wire|skull|axe|pickaxe|tinderbox|helmet|lantern|torch|spade|rope|bucket|gloves|h\.?a\.?m|blood pint)\b/i;
const PROTECTED_STALL = /(?:mould|chisel|tinderbox|silk|golovanova_fruit_top|(?:^|_)hammer|^(?:pot|jug|tiara)$)/i;

function createRecipePolicy(core, chaos) {
  const items = core.ItemIdentifiers ?? {};
  const ids = (names) => new Set(names.map(name => items[name]).filter(Number.isSafeInteger));
  const protectedAnvil = ids(chaos ? PROTECTED_ANVIL_ITEMS : [...PROTECTED_ANVIL_ITEMS, "BRONZE_SCIMITAR"]);
  const protectedLeather = ids(["LEATHER_GLOVES", "LEATHER_BOOTS", "COIF"]);
  const protectedBows = ids(["WILLOW_LONGBOW", "YEW_LONGBOW"]);
  const protectedRunes = ids(["ASTRAL_RUNE", "DEATH_RUNE", "WRATH_RUNE"]);
  const protectedTraps = ids(["BONES", "BIG_BONES", "BLACK_CHINCHOMPA", "JERBOA_TAIL",
    "BARB_TAIL_HARPOON", "SUNFIRE_SPLINTERS"]);
  const fish = ids(FISH);
  const ammunition = ids(["BROAD_ARROWS_2", "BROAD_BOLTS"]);
  const hasAction = (itemId, action) => core.CacheDefinitions.getItem(itemId)?.inventoryActions?.includes(action);

  function eligible(row) {
    const { skill, itemId, label, tradeable, usedAsIngredient } = row;
    const source = typeof row.source === "string" ? row.source : "";
    switch (`${skill}:${source}`) {
      case "smithing:anvil":
        return ANVIL_PRODUCTS.has(label) && !protectedAnvil.has(itemId);
      case "cooking:cooker":
        return row.amount === 1 && tradeable && !usedAsIngredient && !PROTECTED_FOOD.has(label) && hasAction(itemId, "Eat");
      case "fishing:catch":
        return fish.has(itemId);
      case "mining:rock":
        return ROCKS.has(label);
      case "woodcutting:tree":
        return TREES.has(label);
      case "farming:harvest":
        return CROP_TYPES.has(label) && row.crop !== "GOUTWEED" && tradeable && row.form === "single";
      case "hunter:trap":
        return TRAP_TYPES.has(label) && tradeable && !protectedTraps.has(itemId);
      case "hunter:net":
        return tradeable;
      case "crafting:gold-jewellery":
        return row.gemId === null && row.mouldId !== items.AMULET_MOULD;
      case "crafting:leather":
        return row.materialId !== items.HUEYCOATL_HIDE && !usedAsIngredient && !protectedLeather.has(itemId);
      case "fletching:fletch":
        return tradeable && !usedAsIngredient && !protectedBows.has(itemId);
      case "herblore:mix":
        return tradeable && !usedAsIngredient && hasAction(itemId, "Drink");
      case "runecrafting:altar":
      case "runecrafting:tiara":
        return !protectedRunes.has(row.runeId);
      case "slayer:points":
        return ammunition.has(itemId);
      case "agility:dispenser:extra":
        return row.weight > 1;
    }
    if (skill === "sailing" && source.startsWith("salvage:")) return !PROTECTED_SALVAGE.test(label);
    if (skill === "thieving" && source.startsWith("pickpocket:")) return row.chance >= 0.01 && !PROTECTED_PICKPOCKET.test(label);
    if (skill === "thieving" && source.startsWith("stall:")) return !PROTECTED_STALL.test(label);
    return true;
  }
  return eligible;
}

function poolFor(row) {
  if (row.pool !== undefined) return row.pool;
  if (row.category !== "rewards" || typeof row.source !== "string") return undefined;
  const { source, chance } = row;
  if (row.skill === "agility" && source.startsWith("dispenser:")) return source;
  if (row.skill === "firemaking" && source === "firelighter") return "coloured logs";
  if (row.skill === "firemaking" && source.startsWith("wintertodt:") && Number.isInteger(row.sourceLevel)) {
    return `${source}:${Math.floor((row.sourceLevel - 1) / 20)}`;
  }
  if (Number.isFinite(chance) && (source.startsWith("salvage:") || source.startsWith("pickpocket:") || source.startsWith("stall:"))) {
    if (chance >= 0.08) return "common reward";
    if (chance >= 0.01) return "uncommon reward";
    return "rare reward";
  }
  return undefined;
}

module.exports = { createRecipePolicy, poolFor };
