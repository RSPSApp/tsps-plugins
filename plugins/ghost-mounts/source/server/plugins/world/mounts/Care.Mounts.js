"use strict";

const rawMeat = ["RAW_BEEF", "RAW_CHICKEN", "RAW_RAT_MEAT", "RAW_BEAR_MEAT"];
const rawFish = ["RAW_SHRIMPS", "RAW_ANCHOVIES", "RAW_SARDINE", "RAW_HERRING", "RAW_TROUT", "RAW_SALMON"];
const grazing = ["COOKING_APPLE", "CABBAGE", "SWEETCORN"];

const care = new Map(Object.entries({
  scarab: {
    line: "The scarab clicks its mandibles and inspects your pockets for cabbage.",
    foods: ["CABBAGE", "POTATO"], reaction: "polishes off the offering, stem and all",
  },
  kalphite: {
    line: "The kalphite queen drums a claw on the ground. She seems to expect a tribute of raw meat.",
    foods: rawMeat, reaction: "takes the offering in one claw and devours it",
  },
  chaos: {
    line: "A faint voice says, 'Enur soahc.' It takes you a moment to realise it's asking for a chaos rune.",
    foods: ["CHAOS_RUNE"], reaction: "wraps a tendril around the rune, which vanishes with a pop",
  },
  phoenix: {
    line: "The phoenix peers at a cold fireplace. Perhaps there are still ashes in it.",
    foods: ["ASHES"], reaction: "scatters the ashes with a glowing wing",
  },
  eagle: {
    line: "The eagle watches the water for a fish to break the surface.",
    foods: rawFish, reaction: "snatches the fish from your hand",
  },
  "lava-dragon": {
    line: "The dragon snorts a string of sparks. The tips of its teeth are still warm from its last meal.",
    foods: rawMeat, reaction: "chars the meat with a puff of flame before swallowing it",
  },
  "green-dragon": {
    line: "The dragon noses your pack. Its claws go still when it catches the scent of raw meat.",
    foods: rawMeat, reaction: "gulps down the meat",
  },
  unicorn: {
    line: "The unicorn presses a warm nose into your hand. It smells faintly of apples.",
    foods: grazing, reaction: "takes the treat gently from your palm",
  },
  "giant-mole": {
    line: "The mole sniffs your boots and nudges a freshly dug potato towards you.",
    foods: ["POTATO", "CABBAGE"], reaction: "holds the offering in both paws as it eats",
  },
  "white-wolf": {
    line: "The wolf gives a low whuff. Its tail starts to move when you reach into your pack.",
    foods: rawMeat, reaction: "wolfs down the meat",
  },
  terrorbird: {
    line: "The terrorbird eyes a patch of grain. You give its beak a little more room.",
    foods: ["GRAIN", "SWEETCORN", "CABBAGE"], reaction: "pecks the treat out of your hand",
  },
  "grizzly-bear": {
    line: "The bear sniffs the wind and looks towards the river. Its stomach rumbles.",
    foods: rawFish, reaction: "takes the fish and settles down to eat it",
  },
}));

function talk(core, player, mount) {
  const line = care.get(mount.id)?.line ?? "Your mount turns to look at you and waits for your next move.";
  player.getDialogueManager().startDialogues(new core.DialogueChainBuilder()
    .add(new core.PlayerDialogue(0, "How are you getting on?"))
    .add(new core.StatementDialogue(1, line)));
}

function offer(core, player, mount, { item, itemId, slot }) {
  const inventory = player.getInventory();
  if (inventory.getItems()[slot] !== item || item?.getId() !== itemId || item.getAmount() <= 0) return;
  const profile = care.get(mount.id);
  if (!profile?.foods.some(name => core.ItemIdentifiers[name] === itemId)) {
    player.sendMessage("Your mount shows no interest in that.");
    return;
  }
  inventory.deleteAtSlot(slot, 1);
  player.sendMessage(`Your ${mount.name.toLowerCase()} ${profile.reaction}.`);
}

module.exports = { talk, offer };
