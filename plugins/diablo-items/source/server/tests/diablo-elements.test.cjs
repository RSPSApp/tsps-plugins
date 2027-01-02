const assert = require('node:assert/strict');
const path = require('node:path');
const { before, afterEach, test } = require('node:test');
require('./helpers/isolated-plugin-runtime.cjs')('diablo-elements');
require('../dist/Server').Server.installProductionPathResolver();
const { CachePipeline } = require('../dist/game/cache/CachePipeline');
const { PluginManager } = require('../dist/plugins/PluginManager');
const { Player } = require('../dist/game/entity/impl/player/Player');
const { PlayerSession } = require('../dist/net/PlayerSession');
const { NpcDefinitionLoader } = require('../dist/game/definition/loader/impl/NpcDefinitionLoader');
const Registry = require('../plugins/items/diabloitems/Registry.DiabloItems');

const THRALL = 'arceuus:thrall';
const actors = [];
let core;
let nextIndex = 1500;

before(async () => {
  await CachePipeline.initialize(path.resolve(__dirname, '..'));
  core = PluginManager.getCoreApi();
  new NpcDefinitionLoader().load();
  require('../plugins/items/ItemDefinitionLoader.plugin').register(PluginManager.createApi('ItemDefinitionLoader'));
  require('../plugins/quests/QuestRuntime').registerQuestWidgets(PluginManager.createApi('Quests'));
  require('../plugins/items/DiabloItems.entry').register(PluginManager.createApi('DiabloItems'));
  PluginManager.emitServerStartup({});
});

afterEach(() => {
  for (const actor of actors.splice(0)) {
    if (actor.isPlayer()) PluginManager.emitCustomEvent('player:died', { player: actor });
    actor.getCombat().getHitQueue().clear();
    actor.setRegistered(false);
  }
  core.World.getAddNPCQueue().length = 0;
  core.World.getRemoveNPCQueue().length = 0;
});

function player() {
  const channel = {
    kind: 'test', remoteAddress: '127.0.0.1', isOpen: () => true, send: () => true,
    close() {}, onData() {}, onError() {}, onClose() {},
  };
  const result = new Player(new PlayerSession(channel));
  result.setUsername(`elements${nextIndex}`);
  result.setIndex(nextIndex++);
  result.setRegistered(true);
  result.setAttribute('bot-skip-persistence', true);
  result.setLocation(new core.Location(3222, 3218, 0));
  result.needsPlacement = false;
  result.getSkillManager().setMaxLevels(core.Skill.PRAYER, 20, false);
  result.getSkillManager().setCurrentLevels(core.Skill.PRAYER, 20, false);
  result.setSpecialPercentage(100);
  actors.push(result);
  return result;
}

function monster(id = core.NpcIdentifiers.FIRE_GIANT, hitpoints = 80) {
  const result = core.NPC.create(id, new core.Location(3223, 3218, 0));
  result.setIndex(nextIndex++);
  result.setRegistered(true);
  result.needsPlacement = false;
  result.setHitpoints(hitpoints);
  actors.push(result);
  return result;
}

function wear(player, itemId, roll) {
  const item = new core.Item(itemId);
  assert.ok(Registry.generate(item, roll, core), JSON.stringify(roll));
  player.getEquipment().setItem(item.getDefinition().getEquipmentType().getSlot(), item);
}

function swing(player, target, damage, method = core.CombatFactory.MELEE_COMBAT) {
  player.getCombat().setTarget(target);
  const event = { attacker: player, target, method };
  PluginManager.emitCustomEvent('combat:attack-started', event);
  const hit = new core.PendingHit(player, target, method, { damage, rollAccuracy: false, experience: false });
  core.CombatFactory.addPendingHit(hit);
  PluginManager.emitCustomEvent('combat:attack-finished', event);
  return hit;
}

function advance(ticks = 1) {
  for (let i = 0; i < ticks; i++) {
    const cycle = ++core.World.processCycle;
    core.TaskManager.process();
    for (const actor of actors) actor.getCombat().getHitQueue().process(cycle);
  }
}

function prayer(player) {
  return player.getSkillManager().getCurrentLevel(core.Skill.PRAYER);
}


test('an elemental weapon converts every hit and only matching weaknesses add damage', t => {
  t.mock.method(Math, 'random', () => 0.99);
  const attacker = player(), weak = monster(), imp = monster(core.NpcIdentifiers.IMP, 10);
  const { RUNE_SCIMITAR } = core.ItemIdentifiers;
  const weakness = weak.getCurrentDefinition().getElementalWeakness();
  assert.equal(weakness.type, 2);
  assert.ok(weakness.percent >= 40);
  assert.deepEqual(imp.getCurrentDefinition().getElementalWeakness(), { type: 2, percent: 10 });
  wear(attacker, RUNE_SCIMITAR, { prefix: 'rillbound' });
  attacker.getSkillManager().setCurrentLevels(core.Skill.PRAYER, 0, false);
  assert.equal(swing(attacker, weak, 8).getTotalDamage(), 9);
  assert.equal(swing(attacker, imp, 8).getTotalDamage(), 8, 'the imp’s +4% bonus rounds down');
  assert.equal(swing(attacker, weak, 24).getTotalDamage(), 27);
  advance(2);
  const hit = weak.getTickHits().find(hit => hit.getDamage() === 27);
  assert.equal(hit?.getSplatType(true), null);
  assert.deepEqual(hit?.getBonusHitsplat(true), { type: 75, damage: 3 });
  const clipped = monster();
  swing(attacker, clipped, 24);
  clipped.setHitpoints(25);
  advance(2);
  const killing = clipped.getTickHits().at(-1);
  assert.equal(killing.getHealthLost(), 25);
  assert.deepEqual(killing.getBonusHitsplat(true), { type: 75, damage: 1 });
  assert.ok([...weak.getSlotGraphics().values()].some(graphic => graphic.getId() === core.CombatSpells.WATER_STRIKE.endGraphic().getId()));
  assert.equal(prayer(attacker), 0);
  wear(attacker, RUNE_SCIMITAR, { prefix: 'ember-etched' });
  assert.equal(swing(attacker, weak, 25).getTotalDamage(), 25);
  advance(2);
  assert.equal(weak.getTickHits().at(-1).getSplatType(true), null, 'neutral damage uses the ordinary splat');
  assert.equal(weak.getTickHits().at(-1).getBonusHitsplat(true), undefined);
});

test('elemental conversion preserves native matching casts and replaces a mismatched spell weakness', () => {
  const attacker = player(), target = monster();
  const { CombatFactory, CombatSpells, ItemIdentifiers } = core;
  const method = CombatFactory.MAGIC_COMBAT;
  wear(attacker, ItemIdentifiers.STAFF_OF_FIRE, { prefix: 'ember-etched' });
  const event = { attacker, target, method };
  PluginManager.emitCustomEvent('combat:attack-started', event);
  const nativeWeakness = { attacker, target, spell: CombatSpells.WATER_STRIKE, element: 2,
    weakness: { type: 2, percent: 50 }, added: 0 };
  PluginManager.emitCustomEvent('elemental-spells:weakness', nativeWeakness);
  assert.equal(nativeWeakness.weakness.percent, 0, 'a Fire weapon no longer gets Water weakness for the cast');
  const aligned = { ...nativeWeakness, spell: CombatSpells.FIRE_STRIKE, element: 4, weakness: { type: 4, percent: 50 } };
  PluginManager.emitCustomEvent('elemental-spells:weakness', aligned);
  assert.equal(aligned.weakness.percent, 50, 'a matching cast keeps the original native weakness');
  PluginManager.emitCustomEvent('combat:attack-finished', event);
});

test('new weapons roll one element and saved dual marks keep their identity', () => {
  const item = new core.Item(core.ItemIdentifiers.RUNE_SCIMITAR);
  assert.equal(Registry.generate(item, { prefix: 'rillbound', suffix: 'of-flint' }, core), false);
  assert.ok(Registry.generate(item, { prefix: 'rillbound' }, core));
  const saved = Registry.read(item, core);
  item.setMetaValue(Registry.VARIANT_ATTRIBUTE, {
    ...saved, category: 'rare', suffix: { id: 'of-flint', rolls: [] },
  });
  const restored = Registry.read(item, core);
  assert.equal(restored.instanceId, saved.instanceId);
  assert.equal(restored.suffix.id, 'of-flint');
  assert.deepEqual(Registry.mechanicsOf(restored).map(mechanic => mechanic.element), ['water']);
});

test('native mitigation and encounter exclusions still apply to elemental damage', t => {
  const attacker = player(), target = monster(), opponent = player(), boss = monster(core.NpcIdentifiers.KING_BLACK_DRAGON);
  opponent.getSkillManager().setMaxLevels(core.Skill.HITPOINTS, 50, false);
  opponent.getSkillManager().setCurrentLevels(core.Skill.HITPOINTS, 50, false);
  wear(attacker, core.ItemIdentifiers.RUNE_SCIMITAR, { prefix: 'rillbound' });
  assert.equal(swing(attacker, opponent, 25).getTotalDamage(), 25);
  assert.equal(swing(attacker, boss, 25).getTotalDamage(), 25);
  t.mock.method(target, 'manipulateHit', hit => {
    hit.setTotalDamage(0);
    return hit;
  });
  assert.equal(swing(attacker, target, 25).getTotalDamage(), 28);
  advance(2);
  assert.equal(target.getHitpoints(), 80);
  assert.ok(![...target.getSlotGraphics().values()].some(graphic => graphic.getId() === core.CombatSpells.WATER_STRIKE.endGraphic().getId()));
});

function pendingSkeletons(player) {
  return core.World.getAddNPCQueue().filter(npc => npc.getOwner() === player && npc.getId() === 65017);
}

test('multiple small AoE kills raise independent melee skeletons beside the corpses', t => {
  let random = 0.01;
  t.mock.method(Math, 'random', () => random);
  const attacker = player(), primary = monster(core.NpcIdentifiers.CHICKEN, 2),
    secondary = monster(core.NpcIdentifiers.CHICKEN, 2), next = monster();
  const methods = [];
  t.mock.method(core.CombatRange, 'canReach', (source, method) => {
    if (source.getId?.() === 65017) methods.push(method);
    return true;
  });
  const blood = t.mock.method(attacker.getPacketSender(), 'sendGlobalGraphic', () => {});
  wear(attacker, core.ItemIdentifiers.RUNE_PLATEBODY, { category: 'unique', uniqueId: 'ossuary-keeper' });
  const original = { nativeThrall: true };
  attacker.setAttribute(THRALL, original);

  const method = core.CombatFactory.MAGIC_COMBAT;
  attacker.getCombat().setTarget(primary);
  const event = { attacker, target: primary, method };
  PluginManager.emitCustomEvent('combat:attack-started', event);
  for (const [target, damage] of [[primary, 1], [primary, 1], [secondary, 5]]) {
    core.CombatFactory.addPendingHit(new core.PendingHit(attacker, target, method, {
      damage, rollAccuracy: false, experience: false,
    }));
  }
  PluginManager.emitCustomEvent('combat:attack-finished', event);
  advance(3);
  const companions = pendingSkeletons(attacker);
  assert.equal(companions.length, 2);
  assert.equal(prayer(attacker), 16);
  assert.equal(attacker.getAttribute(THRALL), original);
  assert.equal(attacker.getSpecialPercentage(), 100);
  assert.deepEqual(blood.mock.calls.map(call => call.arguments[0].getId()), [1579, 1579]);
  const appearance = core.CacheDefinitions.getNpc(65017);
  assert.equal(appearance.name, 'Risen skeleton');
  assert.ok(appearance.recolorTo.includes(935));
  for (const companion of companions) {
    assert.equal(companion.getLocation().getX(), primary.getLocation().getX());
    companion.setRegistered(true);
  }
  random = 0.99;
  attacker.getCombat().setTarget(next);
  swing(attacker, next, 1);
  advance(8);
  assert.equal(next.getHitpoints(), 71, 'one player hit and up to four two-damage melee hits');
  assert.equal(next.getCombat().getHitQueue().getLastAppliedHit().getOrigin(), 'thrall');
  assert.ok(methods.every(method => method === core.CombatFactory.MELEE_COMBAT));
  assert.ok(companions.every(companion => core.World.getRemoveNPCQueue().includes(companion)));
  assert.equal(attacker.getAttribute(THRALL), original);
});

test('an idle skeleton expires and delayed additions are removed on logout', t => {
  t.mock.method(Math, 'random', () => 0);
  const attacker = player();
  wear(attacker, core.ItemIdentifiers.RUNE_PLATEBODY, { category: 'unique', uniqueId: 'ossuary-keeper' });
  swing(attacker, monster(core.NpcIdentifiers.FIRE_GIANT, 3), 5);
  advance();
  assert.equal(pendingSkeletons(attacker).length, 1);
  advance(9);
  assert.equal(pendingSkeletons(attacker).length, 0);

  swing(attacker, monster(core.NpcIdentifiers.FIRE_GIANT, 3), 5);
  advance();
  assert.equal(pendingSkeletons(attacker).length, 1);
  PluginManager.emitCustomEvent('player:died', { player: attacker });
  assert.equal(pendingSkeletons(attacker).length, 0);
});

test('Menaphite Sun Court converts magic only at full set and costs no Prayer', t => {
  const attacker = player(), target = monster();
  t.mock.method(target.getCurrentDefinition(), 'getElementalWeakness', () => ({ type: 4, percent: 50 }));
  const ids = core.ItemIdentifiers;
  const setPiece = (id, piece) => wear(attacker, id, { category: 'set', setPieceId: 'menaphite-sun-court:' + piece });
  setPiece(ids.INFINITY_HAT, 'head');
  setPiece(ids.INFINITY_TOP, 'body');
  setPiece(ids.INFINITY_BOTTOMS, 'legs');
  setPiece(ids.STAFF_OF_FIRE, 'weapon');
  const magic = core.CombatFactory.MAGIC_COMBAT;
  assert.equal(swing(attacker, target, 24, magic).getTotalDamage(), 24);
  setPiece(ids.OCCULT_NECKLACE, 'amulet');
  assert.equal(swing(attacker, target, 24).getTotalDamage(), 24);
  assert.equal(swing(attacker, target, 24, magic).getTotalDamage(), 27);
  assert.equal(prayer(attacker), 20);
});

test('Arceuus Ossuary raises skeletons only after the fourth piece is worn', t => {
  t.mock.method(Math, 'random', () => 0);
  const attacker = player();
  const ids = core.ItemIdentifiers;
  const piece = (id, slot) => wear(attacker, id, { category: 'set', setPieceId: 'arceuus-ossuary:' + slot });
  piece(ids.INFINITY_HAT, 'head');
  piece(ids.INFINITY_TOP, 'body');
  piece(ids.INFINITY_BOTTOMS, 'legs');
  const kill = () => {
    swing(attacker, monster(core.NpcIdentifiers.CHICKEN, 2), 5, core.CombatFactory.MAGIC_COMBAT);
    advance(3);
  };
  kill();
  assert.equal(pendingSkeletons(attacker).length, 0);
  piece(ids.MAGES_BOOK, 'shield');
  kill();
  assert.equal(pendingSkeletons(attacker).length, 1);
  assert.equal(prayer(attacker), 18);
});
