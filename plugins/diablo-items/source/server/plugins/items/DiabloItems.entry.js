const DROPS_CONFIG = "DiabloItems:generateDrops";
const UNCOMMON_CONFIG = "DiabloItems:uncommonPercent";
const RARE_CONFIG = "DiabloItems:rarePercent";
const UNIQUE_CONFIG = "DiabloItems:uniquePercent";
const SET_CONFIG = "DiabloItems:setPercent";

module.exports = {
  name: "DiabloItems",
  dependsOn: ["Quests"],
  description: "Persistent equipment affixes, uniques and sets, rolled on dropped and crafted gear.",
  config: {
    [DROPS_CONFIG]: { type: "boolean", label: "Affixed equipment rewards", default: true,
      help: "Roll loot and newly crafted equipment. Shop purchases stay normal. Existing variants still work when disabled." },
    [UNCOMMON_CONFIG]: { type: "number", label: "Magic equipment chance (%)", default: 13, min: 0, max: 100,
      help: "Chance per eligible equipment drop for exactly one prefix or suffix." },
    [RARE_CONFIG]: { type: "number", label: "Rare equipment chance (%)", default: 2, min: 0, max: 100,
      help: "Chance per eligible equipment drop for a prefix and suffix, with better odds for favoured modifiers." },
    [UNIQUE_CONFIG]: { type: "number", label: "Unique equipment chance (%)", default: 0.1, min: 0, max: 100,
      help: "Chance to roll for a compatible unique. Greater and Exceptional tiers are rarer." },
    [SET_CONFIG]: { type: "number", label: "Set equipment chance (%)", default: 0.4, min: 0, max: 100,
      help: "Chance to roll for a compatible set piece. Greater and Exceptional tiers are rarer." },
  },
  register(api) {
    const runtime = {};
    api.emitCustomEvent("quest:runtime", runtime);
    if (!runtime.services) {
      throw new Error("Diablo Items requires the matching TSPS host with Quest Runtime support.");
    }
    require("./diabloitems/Runtime.DiabloItems")(api);
    require("./diabloitems/Combat.DiabloItems")(api);
    require("./diabloitems/Signature.DiabloItems")(api);
    require("./diabloitems/Mechanics.DiabloItems")(api);
    require("./diabloitems/Elements.DiabloItems")(api);
    require("./diabloitems/Fieldcraft.DiabloItems")(api);
    require("./diabloitems/Book.DiabloItems")(api);
    require("./diabloitems/Quest.DiabloItems")(api);
    require("./diabloitems/Hover.DiabloItems")(api);
    require("./diabloitems/SetDetails.DiabloItems")(api);
    require("./diabloitems/Admin.DiabloItems")(api);
  },
};
