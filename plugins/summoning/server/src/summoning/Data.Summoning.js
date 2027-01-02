"use strict";

const { id, familiarsOfOthers } = require("../Game.js");

/** Every familiar: its NPC, pouch, scroll, what they need and give, and how it fights. The numbers are those of 2009. */
const OWN = require("./familiars.json");
/** Other plugins add rows of the same form (README, "Familiars of another plugin"). */
const FAMILIARS = [...OWN, ...familiarsOfOthers()];
/** "<package>:<thing>" as its number; a number stays what it is. */
const number = (name) => typeof name === "string" && name.includes(":") ? id(name) : name;
const placed = ({ id: name, ...row }) => ({ id: number(name), ...row });
const { npcs } = require("./spawns.json");

module.exports = {
  FAMILIARS,
  /** Those of this plugin. */
  OWN,
  /** Also by the better pouches of the same one that a row of another plugin can have (`pouches`). */
  byPouch: new Map(FAMILIARS.flatMap((familiar) => [familiar.pouch, ...familiar.pouches ?? []].map((pouch) => [number(pouch), familiar]))),
  /**
   * By the NPC, by the form it has where it can be attacked, and by the other forms that its plugin gives it. A row with `company` is not in
   * here: that is a group, whose own plugin does everything but the pouch and the scroll (README).
   */
  byNpc: new Map(FAMILIARS.filter((familiar) => !familiar.company).flatMap((familiar) => [familiar.npc, ...familiar.combat ? [familiar.combat.npc] : [], ...familiar.forms ?? []].map((npc) => [number(npc), familiar]))),
  scrolls: new Set(FAMILIARS.map((familiar) => number(familiar.scroll))),
  /** Gold, green, crimson and blue. */
  CHARMS: ["gold", "green", "crimson", "blue"].map((colour) => id(`summoning:${colour}-charm`)),
  /** The chance in 100 of each charm by the monster's name, and how many when it is more than one. */
  charmsOf: require("./charms.json"),
  OBELISK: id("summoning:obelisk"),
  SAVED_ATTRIBUTE: "summoning:familiar",
  spawns: { objects: [], npcs: npcs.map(placed) },
  animation: (name) => id(`summoning:animations/a${name}`),
  graphic: (name) => id(`summoning:graphics/g${name}`),
  number,
  /** The skill that the entry file registers. */
  summoning: ({ Skill }) => Skill.values().find((skill) => skill.getClientId() === id("summoning:skill")),
};
