"use strict";

const { destinations: reviewedBurrows } = require("../data/mount-burrow-destinations.json");
const care = require("./Care.Mounts");
const CALL = 1;
const TELEPORT = 2;
const TAKEOFF = 3;
const LAND = 4;
const COMPANION_RIDE = 1;
const COMPANION_DISMISS = 2;
const COMPANION_TALK = 4;
const COMPANION_TELEPORT = 5;

function companionActions(mount) {
  return ["Ride", "Dismiss", null, "Talk-to", mount.whistle?.destinations.length ? "Teleport" : null];
}

function mountedActions(mount, grounded) {
  const canFly = mount.whistle && mount.movement !== "ground";
  return ["Dismount", null, canFly && grounded ? "Takeoff" : null, canFly && !grounded ? "Land" : null,
    mount.whistle?.destinations.length ? "Teleport" : null];
}

function followerLandingOption(mount) {
  if (mount.movement !== "ground") return "Land";
  return mount.whistle?.travelStyle === "burrow" ? "Emerge" : null;
}

function whistleAction(mount, option) {
  return option === CALL || option === TELEPORT && mount.whistle.destinations.length > 0 ||
    option === TAKEOFF && mount.movement !== "ground" || option === LAND && !!followerLandingOption(mount);
}

function whistleForItem(mounts, itemId) {
  if (!Number.isInteger(itemId)) return undefined;
  return mounts.find(mount => mount.whistle?.itemId === itemId);
}

function isWhistleUse(mounts, packet) {
  const mount = whistleForItem(mounts, packet.itemId);
  if (!mount) return false;
  const name = typeof packet.option === "string" ? packet.option.toLowerCase() : undefined;
  const option = name === undefined ? packet.optionIndex : name === "emerge"
    ? LAND : ["call", "teleport", "takeoff", "land"].indexOf(name) + 1;
  return whistleAction(mount, option);
}

function holdsWhistle(player, mount) {
  return !!mount.whistle && player.getInventory().contains(mount.whistle.itemId);
}

function definition(mount) {
  const { itemId, baseItemId, destinations } = mount.whistle;
  const flight = mount.movement !== "ground";
  return {
    kind: "item",
    id: itemId,
    baseId: baseItemId,
    fields: {
      name: `${mount.name} whistle`,
      examine: `Calls your ${mount.name.toLowerCase()} or beckons it back to you.`,
      isMembers: true,
      stackability: 2,
      isTradable: false,
      isUntradable: true,
      inventoryActions: ["Call", destinations.length ? "Teleport" : null, flight ? "Takeoff" : null, followerLandingOption(mount), "Drop"],
      shiftClickIndex: -2,
      subops: null,
      groundActions: [null, null, "Take", null, null],
      maleModel: -1,
      femaleModel: -1,
      wearPos: -1,
      wearPos2: -1,
      wearPos3: -1,
      price: 1,
      params: null,
      countObj: null,
      countCo: null,
      note: -1,
      noteTemplate: -1,
      placeholder: -1,
      placeholderTemplate: -1,
    },
  };
}

function creditDrop(api, services, { killer, npc, npcId }, roll = Math.random) {
  if (!services.isReady() || !npc || !killer?.isPlayer?.() || npc.getOwner?.() || npc.isPet?.()) return;
  const player = killer.getAsPlayer();
  if (!player?.isRegistered() || player.getPrivateArea() !== npc.getPrivateArea()) return;

  for (const mount of services.mounts) {
    const whistle = mount.whistle;
    if (!whistle?.dropNpcIds.includes(npcId) || roll() >= 1 / whistle.dropOneIn) continue;
    const item = new api.core.Item(whistle.itemId, 1);
    api.core.ItemOnGroundManager.registerLocation(player, item, npc.getLocation().clone(), player.getPrivateArea(), { goesGlobal: false });
  }
}

function canOperate(services, player, mount, { mounted = false, whistle = true, allowFollowing = false } = {}) {
  if (!player.isRegistered() || player.getHitpoints() <= 0 || player.isTeleportingReturn?.()) return false;
  if (!services.isReady() || !services.mounts.includes(mount)) {
    player.sendMessage("That mount is unavailable.");
    return false;
  }
  if (whistle && !holdsWhistle(player, mount)) {
    player.sendMessage("You need the whistle in your inventory.");
    return false;
  }
  const state = services.states.get(player);
  const following = services.followMode?.(player);
  const reason = services.isTraveling(player) ? "Wait until your mount journey is over."
    : state?.fall ? "You are still stunned."
    : state?.boarding ? "Wait until you've climbed aboard."
    : state?.landing ? "Wait until you've finished landing."
    : services.isCompanionStaged(state?.follower) ? "Wait for your mount to finish arriving or leaving."
    : following && !allowFollowing ? `Use your whistle to tell your mount to ${following === "air" ? "land" : "emerge"} first.`
    : state?.riding && (!mounted || state.mount !== mount) ? "Dismount before doing that."
    : null;
  if (reason) {
    player.sendMessage(reason);
    return false;
  }
  return true;
}

function canBurrowTo(core, destination) {
  const { x, y, z } = destination;
  if (!reviewedBurrows.some(landing => landing.x === x && landing.y === y && landing.z === z)) return false;
  const target = new core.Location(x, y, z);
  return core.RegionManager.getRegion(x, y)?.isLoaded() === true &&
    !(core.RegionManager.getClipping(x, y, z, null) & core.RegionManager.BLOCKED_MASK) &&
    core.AreaManager?.get(target)?.countsAsMainWorld?.() !== false &&
    core.Wilderness.levelAt(x, y) === 0;
}

function checkWildernessDeparture(core, player, mount) {
  const location = player.getLocation();
  const level = core.Wilderness.levelAt(location.getX(), location.getY());
  const limit = mount.whistle.wildernessTeleportLevel ?? 0;
  if (level <= limit) return true;
  player.sendMessage(limit === 0 ? "This mount cannot teleport from the Wilderness."
    : `This mount can only teleport from level ${limit} Wilderness or below.`);
  return false;
}

function teleport(api, services, player, mount, destination) {
  const { Location, TeleportHandler, TeleportType, Animation } = api.core;
  const target = new Location(destination.x, destination.y, destination.z);
  const wildernessLimit = mount.whistle.wildernessTeleportLevel ?? 0;
  const checkDestination = () => {
    if (!holdsWhistle(player, mount) || !services.mounts.includes(mount)) {
      player.sendMessage("You need the whistle in your inventory.");
      return false;
    }
    if (!checkWildernessDeparture(api.core, player, mount)) return false;
    const canLand = services.canArrive(api.core, mount, destination, player);
    if (!canLand) {
      player.sendMessage("That mount whistle destination is unavailable.");
      return false;
    }
    return TeleportHandler.checkReqs(player, target, wildernessLimit);
  };
  if (!canOperate(services, player, mount, { mounted: true }) || !checkDestination()) return;
  TeleportHandler.confirm(player, target, () => {
    if (!canOperate(services, player, mount, { mounted: true }) || !checkDestination()) return;
    services.travel(api, player, mount, destination, checkDestination, onArrival => {
      const type = onArrival
        ? new TeleportType(1, null, null, Animation.DEFAULT_RESET_ANIMATION, null, null, null, { combatInterruptible: true })
        : TeleportType.NORMAL;
      const task = TeleportHandler.teleport(player, target, type, false, onArrival);
      return () => task?.stop?.();
    });
  }, wildernessLimit, { item: mount.whistle.itemId });
}

function chooseDestination(api, services, player, mount, destination) {
  if (!canOperate(services, player, mount, { mounted: true }) || !checkWildernessDeparture(api.core, player, mount)) return;
  const level = api.core.Wilderness.levelAt(destination.x, destination.y);
  const arrive = () => teleport(api, services, player, mount, destination);
  if (level > 0 || destination.wilderness) {
    const place = level > 0 ? `level ${level} Wilderness` : "the Wilderness";
    api.sendMultiChatboxPrompt(player, `That's in ${place}.`, `Teleport to ${place}.`, arrive, "No.", () => {});
  } else {
    arrive();
  }
}

function openDestinations(api, services, player, mount) {
  if (services.isInCombat(player)) {
    player.sendMessage("You can't travel by mount during combat.");
    return;
  }
  if (!checkWildernessDeparture(api.core, player, mount)) return;
  const options = mount.whistle.destinations.flatMap(destination => [
    destination.name,
    () => chooseDestination(api, services, player, mount, destination),
  ]);
  api.sendMultiChatboxPrompt(player, "Where would you like to teleport to?", ...options, "Nowhere", () => {});
}

function flightAction(api, services, player, mount, clickType) {
  const state = services.states.get(player);
  const landFollowing = clickType === LAND && state?.mount === mount && !state.riding && !!services.followMode?.(player);
  if (!canOperate(services, player, mount, { mounted: true, allowFollowing: landFollowing })) return;
  if (landFollowing) {
    services.landFollower(api, player);
    return;
  }
  if (clickType === TAKEOFF) {
    services.fly(api, player, mount.id);
  } else if (state?.riding && state.grounded) {
    player.sendMessage("Your mount is already on the ground.");
  } else {
    services.touchDown(api, player, mount.id);
  }
}

function itemAction(api, services, event) {
  const { player, item, itemId, slot, clickType } = event;
  const mount = whistleForItem(services.mounts, itemId);
  if (event.handled || !mount || !whistleAction(mount, clickType)) return;
  if (item?.getId() !== itemId || player.getInventory().getItems()[slot] !== item) return;

  event.handled = true;
  if (clickType === TAKEOFF || clickType === LAND) {
    flightAction(api, services, player, mount, clickType);
    return;
  }
  if (!canOperate(services, player, mount, { mounted: clickType === TELEPORT })) return;
  if (clickType === CALL) {
    services.summon(api, player, mount.id);
    return;
  }
  openDestinations(api, services, player, mount);
}

function mountedNpcAction(api, services, player, state, clickType) {
  if (clickType === COMPANION_RIDE) services.land(api, player);
  if (clickType === COMPANION_TELEPORT && state.mount.whistle?.destinations.length &&
      canOperate(services, player, state.mount, { mounted: true })) openDestinations(api, services, player, state.mount);
  if (!state.mount.whistle || state.mount.movement === "ground") return;
  if (clickType === TAKEOFF && state.grounded || clickType === LAND && !state.grounded) {
    flightAction(api, services, player, state.mount, clickType);
  }
}

function npcAction(api, services, event) {
  if (event.handled) return;
  const { player, npc, clickType } = event;
  const state = services.states.get(player);
  if (!npc?.isRegistered() || state?.follower !== npc) return;
  event.handled = true;
  if (state.riding) {
    mountedNpcAction(api, services, player, state, clickType);
    return;
  }
  const { mount } = state;
  if (!canOperate(services, player, mount, { whistle: clickType !== COMPANION_DISMISS && !!mount.whistle })) return;
  if (clickType === COMPANION_RIDE) services.mount(api, player, mount.id);
  if (clickType === COMPANION_DISMISS) {
    services.dismiss(api, { player });
    player.sendMessage(`You dismiss your ${mount.name.toLowerCase()}.`);
  }
  if (clickType === COMPANION_TALK) care.talk(api.core, player, mount);
  if (clickType === COMPANION_TELEPORT && mount.whistle?.destinations.length) openDestinations(api, services, player, mount);
}

function itemOnNpc(api, services, event) {
  const { player, target } = event;
  const state = services.states.get(player);
  if (event.handled || !target?.isRegistered() || state?.follower !== target || target.getOwner() !== player) return;
  event.handled = true;
  const { mount } = state;
  if (canOperate(services, player, mount, { whistle: !!mount.whistle })) care.offer(api.core, player, mount, event);
}

function itemTargetsCompanion(packet, npc) {
  if (!npc?.isRegistered()) return false;
  if (packet.type === "item_on_npc") return packet.targetIndex === npc.getIndex();
  return packet.type === "inventory_use_on" && packet.target?.kind === "npc" && packet.target.id === npc.getIndex();
}

function examine(api, services, event) {
  if (event.handled) return;
  const { npcId, player } = event;
  if (!Number.isInteger(npcId)) return;
  const mount = services.mounts.find(profile => [profile.groundId, profile.groundRideId, profile.npcId].includes(npcId));
  if (!mount) return;
  const line = mount.whistle?.travelStyle === "burrow" ? "A riding mount that can burrow."
    : mount.movement === "ground" ? "A riding mount built for the ground."
    : "A riding mount that can take off in open sky.";
  const travel = mount.whistle?.destinations.length ? " Its whistle offers a choice of destinations." : "";
  player.getPacketSender().sendTypedMessage(api.core.ChatType.NPC_EXAMINE, line + travel);
  event.handled = true;
}

function npcRoute(services, event) {
  if (services.states.get(event.player)?.follower === event.npc) event.range = 2;
}

function callFollower(api, services, event) {
  const { player } = event;
  const state = services.states.get(player);
  if (event.handled || !state?.follower?.isRegistered()) return;
  event.handled = true;
  if (canOperate(services, player, state.mount, { whistle: !!state.mount.whistle })) {
    services.summon(api, player, state.mount.id);
  }
}

function attach(api, services) {
  api.onItemAction(itemAction.bind(null, api, services));
  api.onItemOnNpc(itemOnNpc.bind(null, api, services), { noted: false });
  api.onCustomEvent("world:npc-examine", examine.bind(null, api, services));
  api.onCustomEvent("pets:call-follower", callFollower.bind(null, api, services));
  api.onNpcDeath(creditDrop.bind(null, api, services));
  api.onBeforeNpcInteraction(npcAction.bind(null, api, services));
  api.onNpcRoute(npcRoute.bind(null, services));
}

module.exports = { attach, creditDrop, definition, holdsWhistle, isWhistleUse, canBurrowTo, companionActions, mountedActions, mountedNpcAction, itemTargetsCompanion };
