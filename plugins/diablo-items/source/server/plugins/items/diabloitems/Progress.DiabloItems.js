"use strict";

const KEY = "a_curious_edge";
const NAME = "A Curious Edge";
const STAGE_ATTRIBUTE = `quest.${KEY}.stage`;
const STAGE = Object.freeze({
  UNSTARTED: 0,
  TEST_SWORD: 1,
  REPORT: 2,
  VISIT_MERIEL: 3,
  INVESTIGATE: 4,
  DELIVER: 5,
  RECOGNITION: 6,
  RESOLVE: 7,
  COMPLETE: 8,
});

const ID = Object.freeze({
  FIELDBOOK: 65016,
  // Worn item IDs are sent as id + 2048 in an unsigned short.
  ORIGINAL: 63018,
  CRAFTED: 63019,
  SHIELD: 63020,
  ADVENTURER: 65021,
  MERIEL: 65022,
  ADVENTURER_STANDING: 65023,
  CERTIFICATE: 65024,
});

const REQUIRED_SMITHING = 19;
const INTRO_ATTRIBUTE = "diablo-items:curious-edge-intro-watched";
const GOBLINS_ATTRIBUTE = "diablo-items:curious-edge-goblins";
const SAMPLE_ATTRIBUTE = "diablo-items:curious-edge-sample";
const SUPPLIES_ATTRIBUTE = "diablo-items:curious-edge-supplies-collected";
const DEMONSTRATION = "recoiling-edge";

function stage(player) {
  return Number(player?.getAttribute(STAGE_ATTRIBUTE)) || 0;
}

function canRecognize(player) {
  return stage(player) >= STAGE.RECOGNITION;
}

function canRoll(player) {
  return stage(player) >= STAGE.COMPLETE;
}

function temporary(item) {
  return [ID.ORIGINAL, ID.CRAFTED, ID.SHIELD, ID.CERTIFICATE].includes(item?.getId());
}

function containers(player) {
  return [player.getInventory(), player.getEquipment(), ...player.getBanks().filter(Boolean)];
}

function hasItem(player, id) {
  return containers(player).some(container => container.getAmount(id) > 0);
}

function isSample(item, player) {
  return item?.getAmount() > 0 && item.getMetaValue(SAMPLE_ATTRIBUTE)?.owner === player.getUsername();
}

function samples(player, carried = false) {
  const sources = carried ? [player.getInventory()] : containers(player);
  const ordinary = [];
  let enchanted;
  for (const container of sources) {
    for (const item of container.getItems()) {
      if (!isSample(item, player) || (carried && item.getDefinition().isNoted())) continue;
      if (item.getId() === ID.CRAFTED) enchanted ??= item;
      else if (ordinary.length < 2) ordinary.push(item);
    }
  }
  return enchanted ? [...ordinary, enchanted] : ordinary;
}

module.exports = {
  KEY, NAME, STAGE, ID, REQUIRED_SMITHING, INTRO_ATTRIBUTE, GOBLINS_ATTRIBUTE, SAMPLE_ATTRIBUTE, SUPPLIES_ATTRIBUTE, DEMONSTRATION,
  stage, canRecognize, canRoll, temporary, containers, hasItem, isSample, samples,
};
