/*!
 * GOP, FOG & SC Minigames for TSPS
 * BSD-2-Clause. See the package LICENSE; docs/ says for each game where its rules and assets come from.
 */
"use strict";

const Game = require("./Game.js");

const ID = "gop-fog-sc-minigames";

module.exports = {
  name: "GopFogScMinigames",
  description: "The Great Orb Project, Fist of Guthix and Stealing Creation.",
  dependsOn: ["PluginCache", "ContentServices"],
  config: {
    "GopFogScMinigames:bots": {
      type: "boolean", label: "2008 minigames: offer bots", default: true,
      help: "Ask a player who waits for The Great Orb Project, Fist of Guthix or Stealing Creation whether bots should play along.",
    },
  },
  register(host) {
    // The server lists the handlers of NPC clicks by name.
    const api = Object.create(host, { onNpcClick: { value: (ids, option, work) => host.onNpcClick(ids, option, Object.defineProperty(work, "name", { value: `npc_${ids.join("_")}_${option}` })) } });
    api.onCustomEvent("cache:collect", ({ bundles }) => bundles.push({ namespace: ID, directory: __dirname }));
    api.onCustomEvent("cache:ready", (cache) => {
      Game.start(api, cache, ID);
      require("./gop/Start.js").start(api);
      require("./fog/Start.js").start(api);
      require("./sc/Start.js").start(api);
    });
    require("./bots/Bots.js").register(api);
  },
};
