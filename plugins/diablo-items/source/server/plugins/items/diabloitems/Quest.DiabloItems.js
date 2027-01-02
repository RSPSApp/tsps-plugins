"use strict";

const P = require("./Progress.DiabloItems");
const Equipment = require("./QuestEquipment.DiabloItems");
const Journal = require("./Journal.DiabloItems");
const { transcript: text, dialogue, EXPRESSION } = require("./Dialogue.DiabloItems");

const VARROCK = {
  bounds: [3183, 3196, 3421, 3430, 0], adventurer: [3189, 3425, 0], sani: [3187, 3423, 0],
  player: [3186, 3424, 0], aisle: [3187, 3425, 0], besideAdventurer: [3188, 3425, 0],
  northExit: [3187, 3430, 0], eastRoad: [3196, 3430, 0],
  openingShot: [[3185, 3427, 450], [3188, 3424, 90]],
  pickupShot: [[3187, 3422, 490], [3188, 3425, 55]],
  returnShot: [[3185, 3422, 475], [3187, 3424, 105]],
  farewellShot: [[3189, 3423, 490], [3187, 3425, 80]],
  exitShot: [[3186, 3425, 580], [3187, 3429, 80]],
};
const TOWER = {
  bounds: [3103, 3114, 3154, 3169, 0], meriel: [3106, 3161, 0],
  approach: [3106, 3159, 0], player: [3106, 3160, 0],
  openingShot: [[3109, 3159, 740], [3106, 3161, 90]],
  shieldShot: [[3109, 3160, 690], [3106, 3161, 80]],
  library: { meriel: [3109, 3159, 0], player: [3109, 3160, 0],
    shot: [[3112, 3157, 510], [3109, 3160, 100]] },
  westBookcase: { route: [[3109, 3157, 0]], player: [3109, 3158, 0], shelf: [3109, 3155],
    shot: [[3112, 3159, 460], [3109, 3157, 85]] },
  eastBookcase: { route: [[3112, 3157, 0], [3112, 3158, 0]], player: [3111, 3157, 0], shelf: [3113, 3158],
    shot: [[3108, 3156, 575], [3112, 3158, 90]] },
  sleepShot: [[3108, 3160, 650], [3111, 3157, 75]],
};
const CAMERA_SWEEP = { cycles: 72, easing: "ease_in_out_sine", trackTarget: true };
const CAMERA_FOLLOW = { ...CAMERA_SWEEP, cycles: 120 };
const HANDED_BACK_ATTRIBUTE = "diablo-items:curious-edge-sword-returned";
// Stage wire ID used by development tools and saved-stage observers.
const QUEST_STAGE_VARP = 65018;
const QUEST_MAP_ICON_TEMPLATE = 704; // Below Ice Mountain uses the stock quest marker.
const SANI_HAMMER_MODEL = 491;
const SUPPLIES = 3;
const FADE_CAPTION = (174 << 16) | 4;
const FADE_MOUNT = (161 << 16) | 1;
const FADE_SCRIPT = 948;
const SLEEP_GRAPHIC_SLOT = 1;
// The native Z effect lasts 216 client cycles, just over seven game ticks.
const SLEEP_GRAPHIC_TICKS = 8;
const ENTER_RADIUS = 24;
const INVENTORY_SPACE = "I'll need to make some room in my inventory first.";
const playerLine = line => ["player", line];
const merielLine = line => ["meriel", line];

module.exports = function attach(api) {
  const runtime = {};
  api.emitCustomEvent("quest:runtime", runtime);
  if (!runtime.services) throw new Error("DiabloItems requires the Quests runtime");
  const { registerQuest, createQuestScenes, questStartMessage } = runtime.services;
  const { Animation, CacheDefinitions, EquipPacketListener, Equipment: Slots, GroundItemState, Item, ItemOnGround, ItemIdentifiers: Items,
    Location, NpcIdentifiers: Npcs, Skill } = api.core;
  const chat = dialogue(api);
  const actors = new WeakMap();
  const saniFallback = new WeakSet();
  const quest = registerQuest(api, {
    key: P.KEY, name: P.NAME, varpId: QUEST_STAGE_VARP, completionValue: P.STAGE.COMPLETE,
    questPoints: 1, scrollItemId: P.ID.FIELDBOOK,
    mapIconTemplate: QUEST_MAP_ICON_TEMPLATE,
    list: {
      members: [0], difficulty: [0], length: [1], location: [45],
      startcoord: [(VARROCK.adventurer[0] << 14) | VARROCK.adventurer[1]],
      startnpc: [P.ID.ADVENTURER],
      requirement_stats: [Skill.SMITHING.getIndex(), P.REQUIRED_SMITHING],
    },
    xpRewards: [{ amount: 500, label: "Smithing" }, { amount: 250, label: "Magic" }],
    otherRewards: ["Recognize affixed gear", "Find and craft affixed gear", "Burdensome sq shield", "Meriel's Fieldbook"],
    buildJournal: Journal.buildJournal.bind(null, api.core.ChatTextLayout.wrap),
    onReward: rewardExperience,
  });
  const scenes = createQuestScenes(api, { onEnd: sceneEnded });

  function rewardExperience(player, quest, options) {
    if (options.experience === false) return;
    player.getSkillManager().addExperiences(Skill.SMITHING, 500);
    player.getSkillManager().addExperiences(Skill.MAGIC, 250);
  }

  function spawnMeriel() {
    api.spawnNpc({ id: P.ID.MERIEL, x: TOWER.meriel[0], y: TOWER.meriel[1], z: TOWER.meriel[2], wanderRadius: 0 });
  }

  function despawn(player) {
    const npc = actors.get(player);
    if (npc) api.removeNpc(npc);
    actors.delete(player);
  }

  function adventurerId(player) {
    return P.canRecognize(player) ? P.ID.ADVENTURER_STANDING : P.ID.ADVENTURER;
  }

  function updateAdventurer({ player }) {
    const tile = new Location(...VARROCK.adventurer);
    if (quest.isComplete(player) || scenes.get(player) || player.getPrivateArea()
      || !player.getLocation().isWithinDistance(tile, ENTER_RADIUS)) return despawn(player);
    const id = adventurerId(player);
    const existing = actors.get(player);
    if (existing?.isRegistered() && existing.getId() === id) return;
    despawn(player);
    const npc = api.spawnNpc({ id, x: tile.getX(), y: tile.getY(), z: tile.getZ(), wanderRadius: 0, owner: player, ownerOnly: true });
    if (npc) {
      npc.setPositionToFace(new Location(...VARROCK.sani));
      actors.set(player, npc);
    }
  }

  function sceneEnded(player, scene, logout) {
    player.performAnimation(Animation.DEFAULT_RESET_ANIMATION);
    wakePlayer(scene);
    if (scene.wasRunning !== undefined) player.setRunning(scene.wasRunning);
    if (scene.displayedEquipment !== undefined) player.setDisplayedEquipment(scene.displayedEquipment);
    if (!logout) {
      removeFloorSword(scene);
      if (scene.floorBook && !scene.floorBook.isPendingRemoval()) player.getPacketSender().createGroundItem(scene.floorBook);
      scenes.closeFade(player);
      if (scene.hidTabs) scenes.restoreTabs(player);
    }
  }

  function endInterrupted({ player }) {
    closeScene(player);
  }

  function onLogout(event) {
    scenes.end(event.player, true);
    despawn(event.player);
  }

  function atScene(player, name, region, startTile) {
    chat.close(player);
    player.getCombat().reset(false);
    despawn(player);
    const process = mobile => {
      if (mobile === player && player.getPacketSender().getChatboxGroupId() < 0) {
        scenes.end(player, false);
        updateAdventurer({ player });
      }
    };
    const scene = scenes.open(player, name, [region.bounds], { process, beforeEnd: keepFloorBook }, { at: startTile });
    scene.wasRunning = player.isRunningReturn();
    player.setRunning(false);
    scenes.controls(player, true, true);
    scenes.hideTabs(player);
    scene.hidTabs = true;
    scenes.camera(player, ...region.openingShot);
    return scene;
  }

  function closeScene(player) {
    scenes.end(player, false);
    updateAdventurer({ player });
  }

  function sceneAnim(mobile, name) {
    const id = CacheDefinitions.getSeqId(name);
    if (id >= 0) mobile.performAnimation(new Animation(id));
  }

  function showHeldItem(npc, itemId, replacedModel) {
    const definition = CacheDefinitions.getNpc(npc.getId());
    const item = CacheDefinitions.getItem(itemId);
    const recolours = new Map((definition.recolorFrom ?? []).map((from, index) => [from, definition.recolorTo[index]]));
    item.recolorFrom?.forEach((from, index) => recolours.set(from, item.recolorTo[index]));
    npc.setTypeCustomisation({
      models: [...definition.modelIds.filter(model => model !== replacedModel), item.maleModel],
      recolours: [...recolours].map(([from, to]) => ({ from, to })),
    });
  }

  function displayEquipment(scene, overrides) {
    const { owner: player } = scene;
    if (scene.displayedEquipment === undefined) {
      const displayed = player.getDisplayedEquipment();
      scene.displayedEquipment = displayed ? Object.fromEntries(displayed) : null;
    }
    player.setDisplayedEquipment({ ...scene.displayedEquipment, ...overrides });
  }

  function removeFloorSword(scene) {
    if (!scene.floorSword) return;
    scene.owner.getPacketSender().deleteGroundItem(scene.floorSword);
    scene.floorSword = null;
  }

  function approachAdventurer(sani) {
    sani.setScriptedMovement(true);
    scenes.walk(sani, VARROCK.aisle);
    scenes.walk(sani, VARROCK.besideAdventurer);
  }

  function emptySaniHands(sani) {
    const { modelIds } = CacheDefinitions.getNpc(Npcs.SANI);
    sani.setTypeCustomisation({ models: modelIds.filter(model => model !== SANI_HAMMER_MODEL) });
  }

  function varrockScene(player, name) {
    const id = adventurerId(player);
    const existing = actors.get(player);
    const adventurer = existing?.isRegistered() && existing.getId() === id ? existing : null;
    if (adventurer) actors.delete(player);
    const scene = atScene(player, name, VARROCK, VARROCK.player);
    scene.sani = scenes.actor(scene, Npcs.SANI, VARROCK.sani, VARROCK.adventurer);
    if (adventurer) {
      adventurer.setMobileInteraction(null);
      scene.area.add(adventurer);
      scene.actors.push(adventurer);
      scenes.face(adventurer, scene.sani?.getLocation() ?? new Location(...VARROCK.sani));
      scene.adventurer = adventurer;
    } else {
      scene.adventurer = scenes.actor(scene, id, VARROCK.adventurer, VARROCK.sani);
    }
    if (!scene.sani || !scene.adventurer) {
      closeScene(player);
      return null;
    }
    scenes.face(player, scene.adventurer.getLocation());
    return scene;
  }

  function intro(player) {
    if (player.getAttribute(P.INTRO_ATTRIBUTE)) return openingMenu(player);
    const scene = varrockScene(player, "A Curious Edge: the argument");
    if (!scene) return;
    // This prop only exists on the cutscene owner's client and has no pickup operations.
    scene.floorSword = new ItemOnGround(GroundItemState.SEEN_BY_PLAYER, player.getUsername(),
      new Location(...VARROCK.besideAdventurer), new Item(Items.IRON_SHORTSWORD), false, -1, scene.area).setEnabledOps(0);
    player.getPacketSender().createGroundItem(scene.floorSword);
    chat.play(player, text.argument, {
      showSword: advance => {
        scenes.camera(player, ...VARROCK.pickupShot, CAMERA_SWEEP);
        advance();
      },
      inspectSword: advance => {
        scenes.hold(player);
        approachAdventurer(scene.sani);
        scenes.later(scene, 4, () => {
          scenes.face(scene.sani, scene.adventurer.getLocation());
          emptySaniHands(scene.sani);
          // Prayer uses the same reach for burying bones.
          sceneAnim(scene.sani, "human_pickupfloor");
        });
        scenes.later(scene, 5, () => {
          removeFloorSword(scene);
          showHeldItem(scene.sani, Items.IRON_SHORTSWORD, SANI_HAMMER_MODEL);
        });
        scenes.later(scene, 7, advance);
      },
      notice: advance => {
        scenes.camera(player, ...VARROCK.openingShot, CAMERA_SWEEP);
        advance();
      },
    }, () => {
      player.setAttribute(P.INTRO_ATTRIBUTE, true);
      closeScene(player);
      openingMenu(player);
    });
  }

  function resetQuest({ player, key, stage }) {
    if (key !== P.KEY || stage !== P.STAGE.UNSTARTED) return;
    player.setAttribute(P.INTRO_ATTRIBUTE, false);
    player.setAttribute(P.SUPPLIES_ATTRIBUTE, false);
    player.setAttribute(P.GOBLINS_ATTRIBUTE, 0);
    player.setAttribute(HANDED_BACK_ATTRIBUTE, false);
    if (scenes.get(player)) {
      scenes.end(player, false);
      chat.close(player);
    }
    cleanQuestEquipment(player);
    updateAdventurer({ player });
  }

  function openingMenu(player) {
    chat.menu(player, "Select an Option",
      "What's the problem?", () => chat.play(player, text.offer, {}, () => acceptMenu(player)),
      "Having trouble with goblins, are we?", () => chat.play(player, text.tease, {}, () => openingMenu(player)),
      "Sorry, I'm rather busy.", () => chat.play(player, text.busy));
  }

  function acceptMenu(player) {
    if (player.getSkillManager().getMaxLevel(Skill.SMITHING) < P.REQUIRED_SMITHING) {
      return chat.play(player, [["sani", "Come back when you have 19 Smithing. Then you can help settle this."]]);
    }
    chat.menu(player, `Start ${P.NAME}?`,
      "Yes.", () => chat.play(player, text.accept, {}, start),
      "No.", () => chat.play(player, text.decline));
  }

  function give(player, item) {
    const inventory = player.getInventory();
    if (inventory.getAddableAmount(item) < item.getAmount()) {
      player.sendMessage(INVENTORY_SPACE);
      return false;
    }
    inventory.addItem(item);
    return true;
  }

  function start(player) {
    chat.close(player);
    if (quest.isStarted(player)) return;
    if (!P.hasItem(player, P.ID.ORIGINAL) && !give(player, Equipment.create(api.core, P.ID.ORIGINAL))) return;
    quest.setStage(player, P.STAGE.TEST_SWORD);
    player.sendMessage(questStartMessage(player, P.NAME));
  }

  function ensureOriginal(player, speaker) {
    const inventory = player.getInventory();
    if (inventory.contains(P.ID.ORIGINAL) || player.getEquipment().contains(P.ID.ORIGINAL)) return true;
    if (P.hasItem(player, P.ID.ORIGINAL)) {
      chat.play(player, [[speaker, "Your sword is safely in the bank. Bring it along when you're ready."]]);
      return false;
    }
    if (!give(player, Equipment.create(api.core, P.ID.ORIGINAL))) {
      chat.close(player);
      return false;
    }
    const onGround = Equipment.floorItem(api.core, player, P.ID.ORIGINAL);
    if (onGround) api.core.ItemOnGroundManager.deregister(onGround);
    player.sendMessage("You are given the strange iron sword again.");
    return true;
  }

  function report(player, speaker) {
    if (!ensureOriginal(player, speaker)) return;
    if (player.getEquipment().contains(P.ID.ORIGINAL) && !EquipPacketListener.unequip(player, Slots.WEAPON_SLOT)) return;
    chat.play(player, text.report, {}, () => {
      if (quest.getStage(player) === P.STAGE.REPORT) quest.setStage(player, P.STAGE.VISIT_MERIEL);
      chat.close(player);
    });
  }

  function beforeMeriel(player, speaker, stage) {
    const lines = {
      [P.STAGE.TEST_SWORD]: speaker === "sani"
        ? ["Well? Have you tried it yet?", "Then I suggest you do that before making any more accusations about my workmanship."]
        : ["Have you tried the sword yet?", "Don't blame you for being cautious. Try it on something small."],
      [P.STAGE.VISIT_MERIEL]: speaker === "sani"
        ? ["Have you spoken to that wizard yet?", "Well, get a move on. I can't have him standing here complaining all day."]
        : ["Any news about my sword?", "Well, I'm not going anywhere until this is sorted out."],
    };
    if (!ensureOriginal(player, speaker)) return;
    chat.play(player, [[speaker, lines[stage][0]],
      playerLine(stage === P.STAGE.VISIT_MERIEL && speaker === "adventurer" ? "I'm afraid not. I still need to speak to Meriel." : "Not yet."),
      [speaker, lines[stage][1]]]);
  }

  function interim(player, speaker) {
    const ready = P.samples(player).length === 3 && P.hasItem(player, P.ID.SHIELD);
    if (speaker === "sani") return chat.play(player, ready
      ? [["sani", "Surely you've spoken to that wizard by now?"], playerLine("Yes. I just need to take a few things back to her."),
        ["sani", "Well, don't let me keep you."]]
      : [["sani", "Making a few swords of your own, are you?"], playerLine("Meriel asked me to."),
        ["sani", "Just don't start asking me for refunds on those as well."]]);
    return chat.play(player, ready
      ? [["adventurer", "Is that my sword you've got there?"], playerLine("No. Meriel still has yours."),
        ["adventurer", "I hope she's having better luck with it than I did."]]
      : [["adventurer", "Have you found out what's wrong with it yet?"], playerLine("I'm working on it!"),
        ["adventurer", "Right. I'll just stand here then, shall I?"], ["sani", "You seem to be doing a fine job of that already."]]);
  }

  function varrockTalk(event) {
    const { player, npc, npcId } = event;
    const speaker = npcId === Npcs.SANI ? "sani" : "adventurer";
    if (speaker === "sani" && (saniFallback.has(player)
      || !npc.getSpawnPosition().isWithinDistance(new Location(...VARROCK.sani), 1))) return false;
    if (speaker === "adventurer" && npc !== actors.get(player)) return false;
    const stage = quest.getStage(player);
    if (stage === P.STAGE.UNSTARTED) {
      if (speaker === "sani") return false;
      intro(player);
    } else if (stage === P.STAGE.REPORT) report(player, speaker);
    else if (stage === P.STAGE.TEST_SWORD || stage === P.STAGE.VISIT_MERIEL) beforeMeriel(player, speaker, stage);
    else if (stage === P.STAGE.RESOLVE) resolve(player);
    else if (stage === P.STAGE.COMPLETE) {
      if (speaker !== "sani" || player.getPrivateArea()) return false;
      chat.menu(player, "Select an Option",
        "Made any more enchanted swords lately?", () => chat.play(player, text.saniDone),
        "Let's talk about smithing.", () => {
          saniFallback.add(player);
          try {
            if (!api.emitNpcInteraction({ ...event, handled: false })) chat.close(player);
          } finally {
            saniFallback.delete(player);
          }
        },
        "Goodbye.", () => chat.close(player));
    } else if (stage === P.STAGE.RECOGNITION) chat.play(player, [[speaker, "Do you still need to collect something from Meriel?"]]);
    else if (speaker === "sani" && !player.getAttribute(P.SUPPLIES_ATTRIBUTE)) supplyCertificate(player);
    else interim(player, speaker);
    return true;
  }

  function startInvestigation(player) {
    const inventory = player.getInventory();
    if (quest.getStage(player) !== P.STAGE.VISIT_MERIEL || !inventory.contains(P.ID.ORIGINAL)) return chat.close(player);
    inventory.deleteNumber(P.ID.ORIGINAL, 1);
    inventory.addItem(new Item(P.ID.CERTIFICATE));
    quest.setStage(player, P.STAGE.INVESTIGATE);
    chat.close(player);
  }

  function expert(player) {
    const inventory = player.getInventory();
    if (!inventory.contains(P.ID.ORIGINAL)) {
      if (!P.hasItem(player, P.ID.ORIGINAL)) {
        return chat.play(player, [merielLine("Sani or the adventurer may have the sword. Ask them for it before you return.")]);
      }
      return chat.play(player, [merielLine("Bring me Sani's sword so I can take a look at it.")]);
    }
    chat.play(player, [...text.expert, ...text.assignment], {}, startInvestigation);
  }

  function supplyCertificate(player) {
    const inventory = player.getInventory();
    if (!inventory.contains(P.ID.CERTIFICATE)) {
      return chat.play(player, [["sani", "Bring Meriel's certificate if you want me to supply the iron."]]);
    }
    chat.play(player, text.supplies, {}, () => {
      if (player.getAttribute(P.SUPPLIES_ATTRIBUTE) || !inventory.contains(P.ID.CERTIFICATE)) return chat.close(player);
      const hammer = !P.hasItem(player, Items.HAMMER);
      if (inventory.getFreeSlots() + 1 < SUPPLIES + Number(hammer)) {
        player.sendMessage(INVENTORY_SPACE);
        return chat.close(player);
      }
      inventory.deleteNumber(P.ID.CERTIFICATE, 1);
      inventory.adds(Items.IRON_BAR, SUPPLIES);
      if (hammer) inventory.adds(Items.HAMMER, 1);
      player.setAttribute(P.SUPPLIES_ATTRIBUTE, true);
      chat.close(player);
    });
  }

  function replaceCertificate(player) {
    if (player.getAttribute(P.SUPPLIES_ATTRIBUTE) || P.samples(player).length === 3) return false;
    if (!P.hasItem(player, P.ID.CERTIFICATE)) {
      if (!give(player, new Item(P.ID.CERTIFICATE))) return true;
      const floor = Equipment.floorItem(api.core, player, P.ID.CERTIFICATE);
      if (floor) api.core.ItemOnGroundManager.deregister(floor);
    }
    chat.play(player, [merielLine("Take my certificate to Sani. He'll supply the three iron bars and a hammer.")]);
    return true;
  }

  function deliveryItems(player) {
    const inventory = player.getInventory();
    const swords = P.samples(player, true);
    const shield = [inventory, player.getEquipment()].flatMap(container => container.getItems())
      .find(item => item.getId() === P.ID.SHIELD && item.getAmount() > 0);
    return { swords, shield };
  }

  function incomplete(player) {
    const swords = P.samples(player).length;
    const shield = P.hasItem(player, P.ID.SHIELD);
    if (swords === 3 && shield) return chat.play(player, [
      merielLine("Bring all three swords unnoted, along with the shield, so I can examine them together."),
    ]);
    if (swords === 3) return chat.play(player, [merielLine("Have you managed to make the swords?"),
      playerLine("Yes, but I still need to find the shield."), merielLine("Excellent. Bring everything together when you've finished.")]);
    if (shield) return chat.play(player, [merielLine("Any luck with the goblins?"), playerLine("I've got their shield. I still need to make the swords."),
      merielLine("Very good. I'll examine everything together when you're ready.")]);
    return chat.play(player, [merielLine("How is our little investigation coming along?"), playerLine("I'm still gathering the equipment."),
      merielLine("Three iron swords of your own making, and that peculiar shield from the goblins. That should suffice."),
      merielLine("If you've lost a sword or used the bars, you can make another from your own iron.")]);
  }

  function findings(player) {
    const { swords, shield } = deliveryItems(player);
    if (swords.length !== 3 || !shield) return incomplete(player);
    if (quest.getStage(player) === P.STAGE.INVESTIGATE) quest.setStage(player, P.STAGE.DELIVER);
    const scene = atScene(player, "A Curious Edge: Meriel's lesson", TOWER, TOWER.approach);
    const meriel = scenes.actor(scene, P.ID.MERIEL, TOWER.meriel, TOWER.player);
    if (!meriel) return closeScene(player);
    scene.meriel = meriel;
    meriel.setScriptedMovement(true);
    displayEquipment(scene, { [Slots.WEAPON_SLOT]: -1, [Slots.SHIELD_SLOT]: Items.BRONZE_SQ_SHIELD });
    scenes.hold(player);
    scenes.later(scene, 2, () => {
      player.getMovementQueue().setBlockMovement(false);
      scenes.walk(player, TOWER.player);
    });
    scenes.later(scene, 5, () => {
      scenes.controls(player, true, true);
      scenes.face(player, meriel.getLocation());
      const lines = text.findings.map(line => line[0] === "player" && /\.\.\./.test(line[1]) ? [...line, EXPRESSION.tired] : line);
      chat.play(player, [...lines, ...text.lesson], {
        handShield: advance => {
          scenes.hold(player);
          scenes.camera(player, ...TOWER.shieldShot, CAMERA_SWEEP);
          scenes.later(scene, 2, () => sceneAnim(player, "slug2_human_handing_over"));
          scenes.later(scene, 3, () => {
            displayEquipment(scene, { [Slots.WEAPON_SLOT]: -1, [Slots.SHIELD_SLOT]: -1 });
            showHeldItem(meriel, Items.BRONZE_SQ_SHIELD);
          });
          scenes.later(scene, 5, advance);
        },
        inspectSamples: advance => {
          scenes.camera(player, ...TOWER.openingShot, CAMERA_SWEEP);
          showHeldItem(meriel, Items.IRON_SHORTSWORD);
          advance();
        },
        enterLibrary: advance => enterLibrary(scene, advance),
        westBookcase: advance => visitBookcase(scene, TOWER.westBookcase, advance),
        eastBookcase: advance => visitBookcase(scene, TOWER.eastBookcase, advance),
        drowsy: advance => {
          dimLesson(scene, 55);
          advance();
        },
        drifting: advance => {
          dimLesson(scene, 115);
          advance();
        },
        sleep: advance => {
          scenes.camera(player, ...TOWER.sleepShot, CAMERA_SWEEP);
          const sleeping = CacheDefinitions.getSeqId("dream_player_dream_spell_ready");
          scene.previousRenderAnimations = player.getRenderAnimations()?.slice() ?? null;
          scene.sleeping = true;
          player.setRenderAnimations(Array(7).fill(sleeping));
          player.getUpdateFlag().flag(api.core.Flag.APPEARANCE);
          player.performAnimation(new Animation(sleeping));
          sleepGraphic(scene);
          dimLesson(scene, 180);
          advance();
        },
        asleep: advance => {
          dimLesson(scene, 230);
          advance();
        },
        timePasses: advance => passTime(player, scene, advance),
      }, () => comprehension(player));
    });
  }

  function enterLibrary(scene, advance) {
    const { owner: player, meriel } = scene;
    scenes.hold(player);
    scenes.fade(player, true, 24);
    scenes.later(scene, 2, () => {
      const { library } = TOWER;
      scenes.place(player, library.player);
      scenes.place(meriel, library.meriel);
      meriel.setTypeCustomisation(null);
      scenes.face(player, meriel.getLocation());
      scenes.face(meriel, player.getLocation());
      scenes.camera(player, ...library.shot);
      scenes.fade(player, false, 24);
      scenes.later(scene, 2, advance);
    });
  }

  function visitBookcase(scene, stop, advance) {
    const { owner: player, meriel } = scene;
    scenes.hold(player);
    scenes.camera(player, ...stop.shot, CAMERA_FOLLOW);
    for (const tile of stop.route) scenes.walk(meriel, tile);
    scenes.later(scene, 2, () => {
      player.getMovementQueue().setBlockMovement(false);
      player.getMovementQueue().requestWalk(scenes.tileFor(player, stop.player), false);
    });
    scenes.later(scene, 6, () => {
      player.getMovementQueue().reset().setBlockMovement(true);
      scenes.face(player, meriel.getLocation());
      scenes.face(meriel, stop.shelf);
      sceneAnim(meriel, "human_pickuptable_walkmerge");
    });
    scenes.later(scene, 8, () => {
      scenes.face(meriel, player.getLocation());
      advance();
    });
  }

  function dimLesson(scene, alpha) {
    const player = scene.owner;
    // Native screen-fade arguments are start/end transparency, where zero is opaque.
    const args = [0, 255 - (scene.lessonDarkness ?? 0), 0, 255 - alpha, 45];
    if (scene.lessonDarkness === undefined) {
      player.getPacketSender().mountSubInterface(FADE_MOUNT, 174, 1, {
        postScripts: [{ scriptId: FADE_SCRIPT, args }],
      });
    } else player.getPacketSender().sendInterfaceScript(FADE_SCRIPT, args);
    scene.lessonDarkness = alpha;
  }

  function wakePlayer(scene) {
    if (!scene.sleeping) return;
    scene.owner.setRenderAnimations(scene.previousRenderAnimations);
    scene.owner.getUpdateFlag().flag(api.core.Flag.APPEARANCE);
    scene.owner.performGraphicInSlot(SLEEP_GRAPHIC_SLOT, null);
    scene.sleeping = false;
  }

  function sleepGraphic(scene) {
    if (!scene.sleeping || scenes.get(scene.owner) !== scene) return;
    scene.owner.performGraphicInSlot(SLEEP_GRAPHIC_SLOT,
      new api.core.Graphic(CacheDefinitions.getSpotanimId("dream_zeds_spotanim")));
    scenes.later(scene, SLEEP_GRAPHIC_TICKS, () => sleepGraphic(scene));
  }

  function passTime(player, scene, advance) {
    scenes.hold(player);
    dimLesson(scene, 255);
    scenes.later(scene, 2, () => player.getPacketSender().sendString("Some considerable time later...", FADE_CAPTION));
    scenes.later(scene, 7, () => {
      wakePlayer(scene);
      player.performAnimation(Animation.DEFAULT_RESET_ANIMATION);
      scenes.camera(player, ...TOWER.eastBookcase.shot);
      player.getPacketSender().sendString("", FADE_CAPTION);
      scenes.fade(player, false);
      scenes.later(scene, 2, advance);
    });
  }

  function comprehension(player) {
    const answer = lines => () => chat.play(player, [...lines, ...text.fieldbook], {
      receiveFieldbook: advance => {
        giveBook(player);
        advance();
      },
    }, identify);
    chat.menu(player, "Can two identical-looking items have different properties?",
      "Yes.", answer(text.lessonYes), "No.", answer(text.lessonNo),
      "What was that about the wizard from Yanille?", answer(text.lessonAside));
  }

  function identify(player) {
    const inventory = player.getInventory();
    const { swords, shield } = deliveryItems(player);
    if (quest.getStage(player) !== P.STAGE.DELIVER || swords.length !== 3 || !shield) {
      closeScene(player);
      return incomplete(player);
    }
    const nativeShield = Equipment.identifyShield(api.core, shield);
    const samples = swords.map(sword => [inventory.getItems().indexOf(sword), sword]);
    for (const [slot] of samples) inventory.setItem(slot, new Item(-1, 0));
    if (player.getEquipment().contains(P.ID.SHIELD) && !EquipPacketListener.unequip(player, Slots.SHIELD_SLOT)) {
      for (const [slot, sword] of samples) inventory.setItem(slot, sword);
      inventory.refreshItems();
      closeScene(player);
      return chat.close(player);
    }
    inventory.deleteNumber(P.ID.SHIELD, 1);
    inventory.addItem(nativeShield);
    quest.setStage(player, P.STAGE.RECOGNITION);
    chat.play(player, [...text.shield, ...text.keepSamples, ...text.returnSword, ...text.finalTask], {}, returnSword);
  }

  function returnSword(player) {
    if (quest.getStage(player) === P.STAGE.RECOGNITION && give(player, Equipment.create(api.core, P.ID.ORIGINAL))) {
      quest.setStage(player, P.STAGE.RESOLVE);
    }
    closeScene(player);
    chat.close(player);
  }

  function giveBook(player) {
    if (P.hasItem(player, P.ID.FIELDBOOK)) {
      player.sendMessage("You already have a copy of Meriel's Fieldbook in your pack or bank.");
      return;
    }
    const manager = api.core.ItemOnGroundManager;
    const onGround = Equipment.floorItem(api.core, player, P.ID.FIELDBOOK);
    const book = new Item(P.ID.FIELDBOOK, 1);
    const inventory = player.getInventory();
    if (inventory.getAddableAmount(book) > 0) {
      inventory.addItem(book);
      if (onGround) manager.deregister(onGround);
      player.sendMessage("Meriel gives you a copy of her Fieldbook.");
      return;
    }
    const at = player.getLocation().clone();
    const area = player.getPrivateArea();
    if (onGround && onGround.getPrivateArea() === area && onGround.getPosition().equals(at)) return;
    const dropped = onGround
      ? manager.relocate(onGround, at, area)
      : manager.registerLocation(player, book, at, area, { goesGlobal: false });
    const scene = scenes.get(player);
    if (scene) scene.floorBook = dropped;
    player.sendMessage("Meriel places the Fieldbook at your feet. Your inventory is full.");
  }

  function keepFloorBook(_player, scene) {
    const book = scene.floorBook;
    // The library is a private copy of the interaction state on the same world tiles.
    // Keep the copy she dropped at that tile when the private scene is destroyed.
    if (book && !book.isPendingRemoval()) {
      scene.floorBook = api.core.ItemOnGroundManager.relocate(book, book.getPosition().clone());
    }
  }

  function replaceBook(player) {
    if (P.hasItem(player, P.ID.FIELDBOOK)) {
      return chat.play(player, [merielLine("You still have a copy. Check your bank and your pack.")]);
    }
    chat.play(player, text.replacement, {}, () => {
      giveBook(player);
      chat.close(player);
    });
  }

  function bookMenu(player, stage) {
    const intro = stage === P.STAGE.COMPLETE ? text.merielDone : [merielLine("Have you had a chance to speak to Sani?")];
    chat.play(player, intro, {}, () => chat.menu(player, "Select an Option",
      "Can you remind me about enchanted equipment?", () => chat.play(player, text.reminder),
      "Can I have another copy of your Fieldbook?", () => replaceBook(player),
      ...(stage === P.STAGE.RESOLVE && !player.getAttribute(HANDED_BACK_ATTRIBUTE)
        ? ["I lost the sword.", () => { if (ensureOriginal(player, "meriel")) chat.close(player); }] : []),
      "Nothing particularly interesting.", () => chat.play(player, text.nothing)));
  }

  function merielTalk({ player, npcId }) {
    if (npcId !== P.ID.MERIEL) return false;
    const stage = quest.getStage(player);
    if (stage === P.STAGE.VISIT_MERIEL) expert(player);
    else if (stage === P.STAGE.INVESTIGATE || stage === P.STAGE.DELIVER) {
      if (!replaceCertificate(player)) findings(player);
    }
    else if (stage === P.STAGE.RECOGNITION) {
      if (!P.hasItem(player, P.ID.FIELDBOOK) && !Equipment.floorItem(api.core, player, P.ID.FIELDBOOK)) giveBook(player);
      chat.play(player, [...text.returnSword, ...text.finalTask], {}, returnSword);
    }
    else if (stage >= P.STAGE.RESOLVE) bookMenu(player, stage);
    else chat.play(player, [merielLine("I study enchanted arms and armour. If you come across anything unusual, do bring it to me.")]);
    return true;
  }

  function resolve(player) {
    if (!player.getAttribute(HANDED_BACK_ATTRIBUTE) && !player.getInventory().contains(P.ID.ORIGINAL)) {
      return chat.play(player, [["sani", P.hasItem(player, P.ID.ORIGINAL)
        ? "Bring the sword from your bank and we can settle this."
        : "Ask Meriel for the sword, then we'll put this right."]]);
    }
    const scene = varrockScene(player, "A Curious Edge: the resolution");
    if (!scene) return;
    const { sani, adventurer } = scene;
    chat.play(player, text.resolution, {
      faceSani: advance => {
        scenes.face(scene.adventurer, scene.sani.getLocation());
        advance();
      },
      handSword: advance => {
        if (player.getAttribute(HANDED_BACK_ATTRIBUTE)) return advance();
        scenes.hold(player);
        scenes.face(player, sani.getLocation());
        scenes.face(sani, player.getLocation());
        scenes.camera(player, ...VARROCK.returnShot, CAMERA_SWEEP);
        displayEquipment(scene, { [Slots.WEAPON_SLOT]: Items.IRON_SHORTSWORD, [Slots.SHIELD_SLOT]: -1 });
        scenes.later(scene, 2, () => sceneAnim(player, "slug2_human_handing_over"));
        scenes.later(scene, 3, () => {
          const inventory = player.getInventory();
          if (!inventory.contains(P.ID.ORIGINAL)) {
            closeScene(player);
            return chat.close(player);
          }
          inventory.deleteNumber(P.ID.ORIGINAL, 1);
          player.setAttribute(HANDED_BACK_ATTRIBUTE, true);
          player.setDisplayedEquipment(scene.displayedEquipment);
          showHeldItem(sani, Items.IRON_SHORTSWORD, SANI_HAMMER_MODEL);
        });
        scenes.later(scene, 5, advance);
      },
      handReplacement: advance => {
        scenes.hold(player);
        emptySaniHands(sani);
        scenes.camera(player, ...VARROCK.pickupShot, CAMERA_SWEEP);
        approachAdventurer(sani);
        scenes.later(scene, 4, () => {
          scenes.face(sani, adventurer.getLocation());
          scenes.face(adventurer, sani.getLocation());
          showHeldItem(sani, Items.IRON_SHORTSWORD, SANI_HAMMER_MODEL);
          sceneAnim(sani, "slug2_human_handing_over");
        });
        scenes.later(scene, 5, () => {
          showHeldItem(adventurer, Items.IRON_SHORTSWORD);
          emptySaniHands(sani);
        });
        scenes.later(scene, 7, () => {
          scenes.walk(sani, VARROCK.aisle);
          scenes.walk(sani, VARROCK.sani);
        });
        scenes.later(scene, 11, () => {
          sani.setTypeCustomisation(null);
          advance();
        });
      },
      walkAway: advance => {
        scenes.hold(player);
        scenes.camera(player, ...VARROCK.farewellShot, CAMERA_SWEEP);
        adventurer.setScriptedMovement(true);
        scenes.walk(adventurer, VARROCK.besideAdventurer);
        scenes.later(scene, 3, () => {
          scenes.face(scene.adventurer, scene.sani.getLocation());
          advance();
        });
      },
      leave: advance => {
        scenes.hold(player);
        scenes.camera(player, ...VARROCK.exitShot, CAMERA_FOLLOW);
        scenes.walk(adventurer, VARROCK.aisle);
        scenes.walk(adventurer, VARROCK.northExit);
        scenes.walk(adventurer, VARROCK.eastRoad);
        const endOfWalk = new Location(...VARROCK.eastRoad);
        // Fifteen walking steps take him through the doorway and beyond the camera.
        scenes.later(scene, 16, () => {
          if (adventurer.getLocation().equals(endOfWalk)) scenes.removeActor(scene, adventurer);
          scenes.face(sani, player.getLocation());
          scenes.face(player, sani.getLocation());
          scenes.camera(player, ...VARROCK.returnShot, CAMERA_SWEEP);
          advance();
        });
      },
    }, complete);
  }

  function cleanQuestEquipment(player) {
    for (const container of P.containers(player)) {
      const items = container.getItems();
      let changed = false;
      for (let slot = 0; slot < items.length; slot++) {
        const item = items[slot];
        if (P.temporary(item)) container.deleteAtSlot(slot, item.getAmount(), false);
        else if (P.isSample(item, player)) item.setMetaValue(P.SAMPLE_ATTRIBUTE, undefined);
        else continue;
        changed = true;
      }
      if (changed) container.refreshItems();
    }
    for (const ground of api.core.World.getItems()) {
      if (ground.isPendingRemoval() || ground.getOwner() !== player.getUsername()) continue;
      const item = ground.getItem();
      if (P.temporary(item)) api.core.ItemOnGroundManager.deregister(ground);
      else if (P.isSample(item, player)) item.setMetaValue(P.SAMPLE_ATTRIBUTE, undefined);
    }
  }

  function complete(player) {
    if (quest.getStage(player) !== P.STAGE.RESOLVE || !player.getAttribute(HANDED_BACK_ATTRIBUTE)) return;
    scenes.end(player, false);
    chat.close(player);
    cleanQuestEquipment(player);
    despawn(player);
    if (quest.complete(player)) player.sendMessage("You've unlocked the ability to find and craft affixed gear.");
  }

  Equipment.attach(api, quest);
  api.persistAttribute(P.INTRO_ATTRIBUTE, false);
  api.persistAttribute(HANDED_BACK_ATTRIBUTE, false);
  api.persistAttribute(P.SUPPLIES_ATTRIBUTE, false);
  api.onServerStartup(spawnMeriel);
  api.onPlayerLogin(updateAdventurer);
  api.onPlayerLocationChange(updateAdventurer);
  api.onPlayerLogout(onLogout);
  api.onCustomEvent("quest:stage-changed", resetQuest);
  api.onCustomEvent("player:died", endInterrupted);
  api.onNpcInteraction("Injured adventurer", { "Talk-to": varrockTalk });
  api.onNpcInteraction("Sani", { "Talk-to": varrockTalk });
  api.onNpcInteraction("Meriel", { "Talk-to": merielTalk });
};
