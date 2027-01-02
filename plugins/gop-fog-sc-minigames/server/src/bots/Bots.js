"use strict";

// Teammates and opponents that play by themselves, for a server with the Player SDK and Bots plugins (they come with the server).
// Without those nobody answers the two events below, and there are no bots.

const CONFIG = "GopFogScMinigames:bots", ALLOWED = "Bots:allowedActivities";

function register(api) {
  // The scripts read the names of this plugin's things, which are known by the time a server collects scripts.
  api.onCustomEvent("sdk:collect-scripts", (event) => { for (const script of [require("./OrbProject.js"), require("./FistOfGuthix.js"), require("./StealingCreation.js")]) event.register(script); });
  api.onServerStartup(() => offer(api));
}

/** Saves the plans that the server doesn't have (what an administrator changed stays), and lets the three games wait for a player. */
function offer(api) {
  const control = (action, args = {}) => {
    const event = { action, ...args, result: undefined, error: undefined };
    api.emitCustomEvent("bots:control", event);
    if (event.error) console.warn(`[GopFogScMinigames] bots: ${event.error}`);
    return event.result;
  };
  const known = control("plans");
  if (!known) return;
  const { GAMES, ALL } = require("./Plans.js"), ids = new Set((Array.isArray(known) ? known : known.plans ?? []).map(({ id }) => id)), added = new Set();
  for (const plan of ALL) if (!ids.has(plan.id) && control("plan-save", { plan })) added.add(plan.id);
  if (process.env.DISABLE_PLAYER_BOTS === "1" || api.getPluginConfig?.(CONFIG, true) === false) return;
  // Which bots may log in is for the world to say, game by game: nobody is asked about bots that it would refuse. Plan and activity have one name.
  const allowed = api.getPluginConfig?.(ALLOWED);
  const refused = Array.isArray(allowed) ? GAMES.map(({ id }) => id).filter((id) => !allowed.includes(id)) : [];
  if (refused.length) console.info(`[GopFogScMinigames] no bots offered for ${refused.join(", ")}: not in this world's "${ALLOWED}"`);
  // BOT_PLANS_RUN says which plans run when a server starts; one that was saved only now was not there yet when it was read.
  const chosen = process.env.BOT_PLANS_RUN?.split(",").map((one) => one.trim().split(":")[0]);
  for (const { id } of GAMES) if (!refused.includes(id) && (chosen ? chosen.includes(id) && added.has(id) : true)) control("plan-deploy", { id, source: "startup" });
}

module.exports = { register };
