"use strict";

// The bot plans: bots that come when a player waits for a game, and the account each bot starts with. Names and rules are those of the
// server's bot plans (docs/agents/bot-deployment.md there); an administrator changes them in ::bots.

const { GUILD, TILES } = require("../gop/Data.js");
const { ARENA, WAITING, LOBBY } = require("../fog/Data.js");
const { PENS, CAMP } = require("../sc/Data.js");
const { FISTS, ORBS, CLAYS } = require("./Characters.js");

const box = ({ minX, minY, maxX, maxY }) => [minX, minY, maxX, maxY];
const variable = (label, value, max) => ({ type: "number", label, default: value, min: 0, max });
const trigger = (question, areas) => ({ id: "fill-areas", ask: true, question, args: { scope: "plan", areas } });
const plan = (id, name, description, more) => ({ id, name, description, category: "minigames", ...more });
const account = (script, name, description, setup) => plan(`default-${script}`, `${name} (default setup)`, description, { rows: [{ script, count: 1, params: {}, setup }] });
/** As `MET` in fog/Lobby.js, which loads only once the game's numbers are known. */
const MET = "fog_met";
/** A character's levels and what it wears in place of the script's default. */
const dress = (skills, equipment) => ({ skills, replace: ["equipment"], equipment, postQuestEquipment: true });
const DONE = { all: "complete" };
/** The levels of a kind as this one of its bots has them: up to four higher, never lower, so that what a game asks for is still met. */
const trained = (own, name) => Object.fromEntries(Object.entries(own).map(([skill, level], index) =>
  [skill, Math.min(99, level + ([...name].reduce((sum, letter) => sum + letter.charCodeAt(0), index * 3) % 5))]));
const skills = (value, ...names) => Object.fromEntries(names.map((name) => [name, value]));

const GAMES = [
  plan("great-orb-project", "The Great Orb Project", "Bots fill both teams while a player is in the Runecrafters' Guild.", {
    trigger: trigger("Play The Great Orb Project with bots?", [{ box: [GUILD.x, GUILD.y, GUILD.x + 63, GUILD.y + 63], plane: GUILD.plane, at: TILES.back, perTick: 2 }]),
    variables: { regulars: variable("Of each of the first three kinds, per team", 1, 2), guests: variable("Of each of the other two kinds, per team", 0, 1) },
    rows: ["yellow", "green"].flatMap((team, side) => ORBS.map(({ names, guards, skills: own, [team]: equipment }, index) => (
      { script: "great_orb_project", count: index < 3 ? "$regulars" : "$guests", params: { team, guards }, prefix: names[side], setup: dress(trained(own, names[side]), equipment) }))),
  }),
  plan("fist-of-guthix", "Fist of Guthix", "Bots fill the waiting room while a player waits there, until pairing can begin.", {
    trigger: trigger("Play Fist of Guthix with bots?", [{ box: box(WAITING), plane: 0, at: LOBBY.return, perTick: 2, playing: [{ box: [ARENA.x, ARENA.y, ARENA.x + ARENA.width, ARENA.y + ARENA.height], plane: 0 }] }]),
    variables: { each: variable("Of each kind, you too", 1, 4) },
    rows: FISTS.map(({ name, temper, spell = "", skills: own, equipment }) => ({ script: "fist_of_guthix", count: "$each", params: { temper, spell }, prefix: name, setup: dress(own, equipment) })),
  }),
  plan("stealing-creation", "Stealing Creation", "Bots fill both teams while a player waits behind a stile of the mystics' camp.", {
    trigger: trigger("Play Stealing Creation with bots?", ["blue", "red"].map((team, side) => ({ match: { team }, box: box(PENS[side]), plane: 0, at: CAMP.arrive, perTick: 1 }))),
    variables: { each: variable("Of each kind, per team", 1, 5) },
    rows: ["blue", "red"].flatMap((team, side) => CLAYS.map(({ names, role, likes = "any", kit = "melee", skills: own }) => (
      { script: "stealing_creation", count: "$each", params: { team, role, likes, kit }, prefix: names[side], setup: { skills: trained(own, names[side]) } }))),
  }),
];
const ACCOUNTS = [
  account("great_orb_project", "Great Orb Project", "A runecrafter who may enter the guild, with a free head and hands for the wizards' hat and wands.", {
    skills: { ...skills(70, "runecrafting"), ...skills(50, "agility", "hitpoints", "magic") }, quests: DONE, replace: "all", inventory: [], equipment: ["Blue wizard robe", "Blue skirt", "Leather boots"],
  }),
  account("fist_of_guthix", "Fist of Guthix", "A fighter with a sword, armour and nothing that the cave refuses, who has spoken to Fiara before.", {
    attributes: { [MET]: true },
    skills: skills(75, "attack", "strength", "defence", "hitpoints", "ranged", "magic"), quests: DONE, replace: "all", inventory: [], postQuestEquipment: true,
    equipment: ["Dragon scimitar", "Rune kiteshield", "Rune full helm", "Rune platebody", "Rune platelegs", "Climbing boots", "Amulet of power"],
  }),
  account("stealing_creation", "Stealing Creation", "Skilled in everything, with empty hands: the mystics take nobody who carries something.", {
    skills: skills(70, "attack", "strength", "defence", "hitpoints", "ranged", "magic", "woodcutting", "mining", "fishing", "hunter", "cooking", "herblore", "crafting", "smithing", "fletching", "runecrafting", "construction", "agility", "thieving"),
    quests: DONE, replace: "all",
  }),
];

module.exports = { GAMES, ALL: [...ACCOUNTS, ...GAMES] };
