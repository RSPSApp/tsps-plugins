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

module.exports = {
  name: "Randomizer",
  description: "Account-bound Ironman runs with customizable recipe, loot, and Chaos rules.",
  dependsOn: ["Ironman", "NpcDrops", "StaffCrowns"],
  register(api) {
    if (!api.core.NATIVE_CLIENT_ATTRIBUTE) {
      throw new Error("Randomizer requires the TSPS account mode and reward hooks listed in its README.");
    }
    Run.attach(api);
    Recipes.attach(api);
    Loot.attach(api);
    Tables.attach(api);
    Rewards.attach(api);
    Setup.attach(api);
  },
};
