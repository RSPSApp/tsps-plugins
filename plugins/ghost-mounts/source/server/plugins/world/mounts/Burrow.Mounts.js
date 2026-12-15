"use strict";

const {
  BURROW_DIRT_ACTOR_ID, BURROW_DIRT_MODEL_ID, BURROW_DIRT_SEQUENCE_ID,
  BURROW_DIRT_GRAPHIC_ID, BURROW_DIRT_WIDTH_SCALE, BURROW_DIRT_HEIGHT_SCALE,
} = require("../../../../client/game/plugins/mounts/MountBurrow.mjs");
const { destinations } = require("../data/mount-burrow-destinations.json");

const MUD_HOLE_UP = 573;
const GIANT_MOLE = 5779;
const TURN_STEPS = [0, 1, -1, 2, -2, 3, -3, 4];

const dirtDefinition = {
  kind: "npc", id: BURROW_DIRT_ACTOR_ID, baseId: GIANT_MOLE,
  fields: {
    name: "Burrow dirt", modelIds: [BURROW_DIRT_MODEL_ID], size: 1, combatLevel: 0,
    actions: [null, null, null, null, null], transforms: null, drawMapDot: false,
    isInteractable: false, isClickable: false, isClipped: false, allowTileOverlap: true,
    widthScale: BURROW_DIRT_WIDTH_SCALE, heightScale: BURROW_DIRT_HEIGHT_SCALE, ambient: 10, contrast: 0,
    basTypeId: -1, idleSeqId: BURROW_DIRT_SEQUENCE_ID, walkSeqId: BURROW_DIRT_SEQUENCE_ID,
  },
};

function tileEffect(api, player, tile, id) {
  const { Graphic, Location } = api.core;
  player.getPacketSender().sendGlobalGraphic?.(new Graphic(id), new Location(tile.x, tile.y, tile.z));
}

function startDig(api, player, tile) { tileEffect(api, player, tile, BURROW_DIRT_GRAPHIC_ID); }
function up(api, player, tile) { tileEffect(api, player, tile, MUD_HOLE_UP); }

function isReviewedDestination({ x, y, z }) {
  return destinations.some(destination => destination.x === x && destination.y === y && destination.z === z);
}

function emergenceHeading(core, destination, preferred, canStand) {
  const { x, y, z } = destination;
  if (!isReviewedDestination(destination) || core.AreaManager?.get(new core.Location(x, y, z))?.countsAsMainWorld?.() === false ||
      core.Wilderness.levelAt(x, y) !== 0 || core.RegionManager.getRegion(x, y)?.isLoaded() !== true) return null;
  if (canStand(destination, preferred)) return preferred;
  const facing = Math.round(preferred / 256);
  for (const step of TURN_STEPS) {
    const heading = ((facing + step) * 256) & 2047;
    if (heading !== preferred && canStand(destination, heading)) return heading;
  }
  return null;
}

module.exports = { dirtDefinition, startDig, up, isReviewedDestination, emergenceHeading };
