/*!
 * Randomizer Ironman for TSPS
 * BSD-2-Clause. See the package LICENSE for the full notice.
 */
"use strict";

const Run = require("./Run.Randomizer");
const Recipes = require("./Recipes.Randomizer");
const Loot = require("./Loot.Randomizer");
const Tables = require("./Tables.Randomizer");
const Rewards = require("./Rewards.Randomizer");
const Setup = require("./Setup.Randomizer");

const config = {
  "Randomizer:allowChaos": {
    type: "boolean", label: "Allow Chaos rules", default: false,
    help: "Lets new runs use the Chaos rules. A Chaos run can turn cheap recipes into any tradeable item, and dropped items can reach other accounts. Runs that already started keep their rules.",
  },
};

/** The NPC Drops plugin answers this only with the hooks from RSPSApp/tsps#7779. */
function hasRewardHooks(api) {
  const catalog = { sources: [] };
  api.emitCustomEvent("npc-drops:catalog", catalog);
  return typeof catalog.isContextualRow === "function";
}

module.exports = {
  name: "Randomizer",
  description: "Account-bound Ironman runs with customizable recipe, loot, and Chaos rules.",
  dependsOn: ["Ironman", "NpcDrops", "StaffCrowns"],
  config,
  register(api) {
    if (!api.core.NATIVE_CLIENT_ATTRIBUTE || !hasRewardHooks(api)) {
      throw new Error("Randomizer is off: this TSPS build lacks the account mode and reward hooks from https://github.com/RSPSApp/tsps/pull/7779.");
    }
    Run.attach(api);
    Recipes.attach(api);
    Loot.attach(api);
    Tables.attach(api);
    Rewards.attach(api);
    Setup.attach(api);
  },
};
