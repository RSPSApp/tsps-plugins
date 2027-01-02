"use strict";

// The Summoning plugin, for who has it. Nothing here needs it: without it nobody answers, and every question gets its plain answer.

const Game = require("./Game.js");

/** What that plugin offers other plugins, or null. It may load after this one, so it is asked each time. */
function services() {
  const request = { services: null };
  Game.api().emitCustomEvent("summoning:services", request);
  return request.services;
}
/** Whether there is a Summoning skill. */
const isSkill = () => Boolean(services() && Game.api().core.Skill.SUMMONING);
const familiarOf = (player) => services()?.Familiars.of(player) ?? null;

/**
 * The orb at the minimap, and "::familiar orb <action>". `orders` are by action ("call" for a plain click); `mine(player)` says
 * whether the click is ours. What we have no order for does nothing: the orb's own familiar is not here.
 */
function onOrb(mine, orders) {
  Game.api().onCustomEvent("summoning:orb", (event) => {
    if (event.handled || !mine(event.player)) return;
    event.handled = true;
    orders[event.action ?? "call"]?.(event.player);
  });
}

module.exports = { services, isSkill, familiarOf, onOrb };
