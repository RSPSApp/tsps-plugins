"use strict";

const { randomUUID } = require("node:crypto");
const R = require("./Registry.DiabloItems");
const P = require("./Progress.DiabloItems");

const SOURCE = "diablo-items-curious-edge";
const REEQUIP_REFUSAL = "I don't want to swing that again, it hurt me!";
const ATTACK_REFUSAL = "I don't fancy putting my arm through that again.";
const BOSS_LOG_PARAM = 1361;
const MAX_DEMONSTRATION_COMBAT = 50;
const LEGACY_EQUIPMENT_IDS = new Map([
  [65018, P.ID.ORIGINAL],
  [65019, P.ID.CRAFTED],
  [65020, P.ID.SHIELD],
]);
const GOBLINS_REQUIRED = 3;
const BURDENSOME = "burdensome";
const BRUTAL = "brutal";
const BARE_HANDS_MODEL = 176;
const firstFights = new WeakMap();

function define({ CacheDefinitions, ItemDefinition, ItemIdentifiers, NpcDefinition, NpcIdentifiers }) {
  const iron = CacheDefinitions.getItem(ItemIdentifiers.IRON_SHORTSWORD);
  const bronze = CacheDefinitions.getItem(ItemIdentifiers.BRONZE_SQ_SHIELD);
  const equipment = (id, base, name, examine) => ({
    kind: "item", id, baseId: base.id,
    fields: { name, examine, isTradable: false, isUntradable: true, note: -1, placeholder: -1 },
  });
  const adventurer = {
    kind: "npc", id: P.ID.ADVENTURER, baseId: NpcIdentifiers.SOLDIER_8,
    fields: {
      name: "Injured adventurer", desc: "He looks as though he's had a particularly unsuccessful adventure.",
      actions: ["Talk-to", null, null, null, null], combatLevel: 0, rotationSpeed: 0,
    },
  };
  const seated = CacheDefinitions.getNpc(adventurer.baseId);
  const standing = CacheDefinitions.getNpc(NpcIdentifiers.SOLDIER_2);
  const [head, , , , jaw] = seated.modelIds;
  const [, jacket, sleeves, trousers, boots] = standing.modelIds;
  // Tostig shares the soldier's head and has the full set of dialogue portrait meshes.
  const { chatheadModelIds } = CacheDefinitions.getNpc(NpcIdentifiers.TOSTIG);
  CacheDefinitions.registerCustomDefinitions([
    equipment(P.ID.ORIGINAL, iron, "Strange iron sword", "It looks like a perfectly ordinary iron sword."),
    equipment(P.ID.CRAFTED, iron, "Strange iron sword", "Something about this sword seems unusually well-balanced."),
    equipment(P.ID.SHIELD, bronze, "Strange bronze sq shield", "Rather cumbersome for such a small shield."),
    adventurer,
    {
      ...adventurer, id: P.ID.ADVENTURER_STANDING, baseId: standing.id,
      fields: {
        ...adventurer.fields,
        rotationSpeed: standing.rotationSpeed,
        modelIds: [head, jacket, sleeves, trousers, boots, jaw, BARE_HANDS_MODEL],
        chatheadModelIds,
      },
    },
    {
      kind: "item", id: P.ID.CERTIFICATE, baseId: ItemIdentifiers.CERTIFICATE,
      fields: {
        name: "Meriel's supply certificate", examine: "Sani is to supply three iron bars and a hammer. Meriel will settle the bill.",
        isTradable: false, isUntradable: true, note: -1, placeholder: -1,
      },
    },
    {
      kind: "npc", id: P.ID.MERIEL, baseId: NpcIdentifiers.WIZARD_PERSTEN,
      fields: {
        name: "Meriel", desc: "A wizard who studies enchanted equipment.",
        actions: ["Talk-to", null, null, null, null], combatLevel: 0,
      },
    },
  ], SOURCE);
  for (const [id, baseId] of [[P.ID.ORIGINAL, iron.id], [P.ID.CRAFTED, iron.id], [P.ID.SHIELD, bronze.id]]) {
    ItemDefinition.registerCustom(id, baseId, { tradeable: false, sellable: false });
  }
  ItemDefinition.registerCustom(P.ID.CERTIFICATE, ItemIdentifiers.CERTIFICATE, { tradeable: false, sellable: false });
  for (const id of [P.ID.ADVENTURER, P.ID.ADVENTURER_STANDING, P.ID.MERIEL]) NpcDefinition.invalidateCache(id);
}

function create(core, id) {
  const item = new core.Item(id, 1);
  const prefix = { [P.ID.ORIGINAL]: P.DEMONSTRATION, [P.ID.CRAFTED]: BRUTAL, [P.ID.SHIELD]: BURDENSOME }[id];
  if (!R.generate(item, { prefix, valueRandom: () => 0.999999, source: SOURCE }, core)) {
    throw new Error(`Could not apply ${prefix} to quest item ${id}`);
  }
  return item;
}

function migrateEquipment({ player }) {
  for (const container of P.containers(player)) {
    for (const item of container.getValidItems()) {
      const previousId = item.getId();
      const id = LEGACY_EQUIPMENT_IDS.get(previousId);
      if (id === undefined) continue;
      const variant = item.getMetaValue(R.VARIANT_ATTRIBUTE);
      item.setId(id);
      if (variant?.baseItemId === previousId) item.setMetaValue(R.VARIANT_ATTRIBUTE, { ...variant, baseItemId: id });
    }
  }
}

function identifyShield(core, shield) {
  const variant = R.read(shield, core);
  if (variant?.prefix?.id !== BURDENSOME) throw new Error("Meriel's shield has no Burdensome roll");
  const id = core.ItemIdentifiers.BRONZE_SQ_SHIELD;
  const item = new core.Item(id, 1);
  item.setMetaValue(R.VARIANT_ATTRIBUTE, { ...variant, baseItemId: id });
  item.setMetaValue(R.ORIGIN_ATTRIBUTE, SOURCE);
  return item;
}

function weapon(core, player) {
  return player.getEquipment().get(core.Equipment.WEAPON_SLOT);
}

function eligibleEnemy(core, player, target) {
  if (!target?.isNpc() || target.isPet() || target.getOwner() || target.getPrivateArea() || player.getPrivateArea()
    || core.Wilderness.isIn(player) || core.Wilderness.isIn(target) || core.CombatPosition.acrossDeck(player, target)) return false;
  const definition = target.getCurrentDefinition();
  return definition.isAttackable() && definition.getCombatLevel() <= MAX_DEMONSTRATION_COMBAT
    && !core.CacheDefinitions.getNpc(definition.getId()).params?.has(BOSS_LOG_PARAM);
}

function canAttack(core, event) {
  const { attacker, target, method } = event;
  if (!attacker?.isPlayer() || weapon(core, attacker).getId() !== P.ID.ORIGINAL) return;
  if ((P.stage(attacker) === P.STAGE.TEST_SWORD || continuingFight(attacker, target)) && event.allow !== false
    && (!method || method.type() === core.CombatType.MELEE) && eligibleEnemy(core, attacker, target)) return;
  event.allow = false;
  event.message = P.stage(attacker) === P.STAGE.TEST_SWORD
    ? `I'd better try the sword on an ordinary enemy of combat level ${MAX_DEMONSTRATION_COMBAT} or lower.` : ATTACK_REFUSAL;
}

function continuingFight(player, target) {
  const original = firstFights.get(player);
  if (!original) return false;
  const fighting = original.getHitpoints() > 0 && player.getHitpoints() > 0
    && (player.getCombat().getTarget() === original || original.getCombat().getTarget() === player);
  if (!fighting) firstFights.delete(player);
  return fighting && original === target;
}

function canEquip(request) {
  const { player, item } = request;
  // Keep the ban attached to the original sword's identity, never the affix.
  if (item.getId() !== P.ID.ORIGINAL || P.stage(player) === P.STAGE.TEST_SWORD
    || continuingFight(player, firstFights.get(player))) return;
  request.allow = false;
  player.sendMessage(REEQUIP_REFUSAL);
}

function restrictConsumption(event) {
  if (!P.temporary(event.item)) return;
  event.allow = false;
  event.message = "I still need that for Meriel's investigation.";
}

function swing(core, quest, event) {
  const { attacker: player, target, combatType, damage } = event;
  if (combatType !== core.CombatType.MELEE || !player.isPlayer()
    || !(P.stage(player) === P.STAGE.TEST_SWORD || continuingFight(player, target))
    || !event.accurate || damage.getDamage() <= 0 || !eligibleEnemy(core, player, target)) return;
  const sword = weapon(core, player);
  if (sword.getId() !== P.ID.ORIGINAL) return;
  const variant = R.read(sword, core);
  if (!variant) return;
  const effect = R.mechanicsOf(variant).find(mechanic => mechanic.kind === P.DEMONSTRATION);
  if (!effect) return;

  const boosted = Math.floor(damage.getDamage() * (100 + effect.damagePercent) / 100);
  damage.setDamage(boosted);
  damage.onApplied(taken => {
    if (!taken || ![P.STAGE.TEST_SWORD, P.STAGE.REPORT].includes(P.stage(player))) return;
    if (P.stage(player) === P.STAGE.TEST_SWORD) {
      firstFights.set(player, target);
      quest.setStage(player, P.STAGE.REPORT);
    }
    player.forceChat("Ow!");
    player.sendMessage("A sharp pain shoots up your arm as the sword strikes.");
    const selfDamage = Math.ceil(boosted * effect.recoilPercent / 100);
    player.getCombat().getHitQueue().addPendingDamage([
      new core.HitDamage(selfDamage, core.HitMask.RED).markReflected().setOrigin("recoil").setSource(player),
    ]);
  });
}

function clearFight({ player }) {
  firstFights.delete(player);
}

function checkFight({ player }) {
  const target = firstFights.get(player);
  if (target) continuingFight(player, target);
}

function resetFight({ player, key, stage }) {
  if (key === P.KEY && stage <= P.STAGE.TEST_SWORD) clearFight({ player });
}

function investigate(player) {
  const value = P.stage(player);
  return value === P.STAGE.INVESTIGATE || value === P.STAGE.DELIVER;
}

function checkProgress(quest, player) {
  if (P.stage(player) === P.STAGE.INVESTIGATE && P.samples(player).length === 3 && P.hasItem(player, P.ID.SHIELD)) {
    quest.setStage(player, P.STAGE.DELIVER);
  }
}

function smith(core, quest, event) {
  const { player, itemId, smithingItem, kind } = event;
  if (kind !== "smith" || itemId !== core.ItemIdentifiers.IRON_SHORTSWORD || !investigate(player)
    || !smithingItem || smithingItem.getId() !== itemId) return;
  const existing = P.samples(player);
  if (existing.length >= 3) return;
  let sample = smithingItem;
  if (existing.length === 2 && existing.every(item => item.getId() !== P.ID.CRAFTED) && !P.hasItem(player, P.ID.CRAFTED)) {
    if (floorItem(core, player, P.ID.CRAFTED)) {
      player.sendMessage("I've already made a strange sword. I should collect it.");
      return;
    }
    const inventory = player.getInventory();
    const slot = inventory.getItems().indexOf(smithingItem);
    if (slot < 0) return;
    sample = create(core, P.ID.CRAFTED);
    inventory.setItem(slot, sample);
    player.sendMessage("Something about the sword you've just made feels a little different from the others.");
  }
  sample.setMetaValue(P.SAMPLE_ATTRIBUTE, { owner: player.getUsername(), serial: randomUUID() });
  // A bank must preserve separate entries for personally made samples.
  sample.setMetaValue(R.ORIGIN_ATTRIBUTE, SOURCE);
  player.getInventory().refreshItems();
  checkProgress(quest, player);
}

function sampleIdentity(request) {
  const { item } = request;
  const sample = item.getMetaValue(P.SAMPLE_ATTRIBUTE);
  if (sample && !R.hasVariant(item)) request.key = SOURCE + ":sample:" + sample.serial;
}

function goblinDrop(core, { killer: player, npc }) {
  const area = npc.getPrivateArea();
  if (!player?.isPlayer() || !investigate(player) || area
    || npc.getCurrentDefinition().getName() !== "Goblin" || npc.getCurrentDefinition().getCombatLevel() > 5) return;
  const at = npc.getSpawnPosition();
  if (at.getZ() !== 0 || at.getX() < 3240 || at.getX() > 3265 || at.getY() < 3220 || at.getY() > 3260) return;
  const kills = Math.min(GOBLINS_REQUIRED, (Number(player.getAttribute(P.GOBLINS_ATTRIBUTE)) || 0) + 1);
  player.setAttribute(P.GOBLINS_ATTRIBUTE, kills);
  if (kills < GOBLINS_REQUIRED || P.hasItem(player, P.ID.SHIELD)) return;
  if (floorItem(core, player, P.ID.SHIELD)) return;
  core.ItemOnGroundManager.registerLocation(player, create(core, P.ID.SHIELD), npc.getLocation().clone(), area,
    { goesGlobal: false });
  player.sendMessage("The goblin drops a rather ordinary-looking bronze shield.");
}

function floorItem(core, player, id) {
  return core.World.getItems().find(ground => !ground.isPendingRemoval() && ground.getItem().getId() === id
    && ground.getOwner() === player.getUsername());
}

function drop(core, event) {
  const { player, item, slot } = event;
  if (!P.temporary(item) && item.getId() !== P.ID.FIELDBOOK) return;
  core.ItemOnGroundManager.registerLocation(player, item.clone(), player.getLocation().clone(), undefined, { goesGlobal: false });
  player.getInventory().deleteAtSlot(slot);
  event.handled = true;
}

function allowGroundTake(event) {
  if (event.allow === false) return;
  const { player, groundItem } = event;
  const item = groundItem.getItem();
  const id = item.getId();
  if (!P.temporary(item) && id !== P.ID.FIELDBOOK) return;

  const stage = P.stage(player);
  const needed = id === P.ID.FIELDBOOK || (id === P.ID.ORIGINAL
    ? (stage >= P.STAGE.TEST_SWORD && stage <= P.STAGE.VISIT_MERIEL) || stage === P.STAGE.RESOLVE
    : investigate(player) && (id !== P.ID.CERTIFICATE || !player.getAttribute(P.SUPPLIES_ATTRIBUTE)));
  const owned = P.hasItem(player, id);
  if (needed && !owned) return;
  event.allow = false;
  player.sendMessage(owned ? "I don't need another one of those." : "I don't need that right now.");
}

function acquired(quest, { player, itemId, items = [] }) {
  if (!investigate(player)) return;
  if (itemId === P.ID.SHIELD) player.sendMessage("The shield feels surprisingly cumbersome.");
  else if (!items.some(item => P.isSample(item, player))) return;
  checkProgress(quest, player);
}

function attach(api, quest) {
  api.onServerStartup(define.bind(null, api.core));
  api.onPlayerLogin(migrateEquipment);
  api.onPlayerLogout(clearFight);
  api.onPlayerProcess(checkFight);
  api.onCustomEvent("player:died", clearFight);
  api.onCustomEvent("quest:stage-changed", resetFight);
  api.persistAttribute(P.GOBLINS_ATTRIBUTE, 0);
  api.onCanAttack(canAttack.bind(null, api.core));
  api.onCanEquip(canEquip);
  api.onItemDropPolicy(drop.bind(null, api.core));
  api.onCustomEvent("ground-items:take", allowGroundTake);
  api.onCustomEvent("magic:can-telekinetic-grab", allowGroundTake);
  api.onCombatHitDamage(swing.bind(null, api.core, quest));
  api.onCustomEvent("item:can-consume", restrictConsumption);
  api.onCustomEvent("item:transfer-identity", sampleIdentity);
  api.onCustomEvent("diablo-items:smithing-output", smith.bind(null, api.core, quest));
  api.onNpcDeath(goblinDrop.bind(null, api.core));
  api.onCustomEvent("inventory:acquired", acquired.bind(null, quest));
}

module.exports = { attach, create, identifyShield, floorItem };
