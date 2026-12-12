const assert = require('node:assert/strict');
const path = require('node:path');
const { before, afterEach, test } = require('node:test');
require('./helpers/isolated-plugin-runtime.cjs')('diablo-fieldcraft');
require('../dist/Server').Server.installProductionPathResolver();
const { CachePipeline } = require('../dist/game/cache/CachePipeline');
const { PluginManager } = require('../dist/plugins/PluginManager');
const { Player } = require('../dist/game/entity/impl/player/Player');
const { PlayerSession } = require('../dist/net/PlayerSession');
const { NpcDefinitionLoader } = require('../dist/game/definition/loader/impl/NpcDefinitionLoader');
const Registry = require('../plugins/items/diabloitems/Registry.DiabloItems');

let core;
let nextIndex = 2000;
const actors = [];

before(async () => {
  await CachePipeline.initialize(path.resolve(__dirname, '..'));
  core = PluginManager.getCoreApi();
  new NpcDefinitionLoader().load();
  require('../plugins/items/ItemDefinitionLoader.plugin').register(PluginManager.createApi('ItemDefinitionLoader'));
  require('../plugins/quests/QuestRuntime').registerQuestWidgets(PluginManager.createApi('Quests'));
  require('../plugins/items/DiabloItems.entry').register(PluginManager.createApi('DiabloItems'));
  require('../plugins/items/Food.plugin').register(PluginManager.createApi('Food'));
});

afterEach(() => {
  for (const actor of actors.splice(0)) {
    actor.getCombat().getHitQueue().clear();
    actor.setRegistered(false);
    if (actor.isPlayer()) core.TaskManager.cancelTasks(actor);
  }
});

function player(hitpoints = 20) {
  const channel = {
    kind: 'test', remoteAddress: '127.0.0.1', isOpen: () => true, send: () => true,
    close() {}, onData() {}, onError() {}, onClose() {},
  };
  const result = new Player(new PlayerSession(channel));
  actors.push(result);
  result.setAttribute('bot-skip-persistence', true);
  result.setUsername(`fieldcraft${nextIndex}`);
  result.setIndex(nextIndex++);
  result.setRegistered(true);
  result.setLocation(new core.Location(3222, 3218, 0));
  result.needsPlacement = false;
  result.getSkillManager().setMaxLevels(core.Skill.HITPOINTS, 50, false);
  result.getSkillManager().setCurrentLevels(core.Skill.HITPOINTS, hitpoints, false);
  result.getSkillManager().setMaxLevels(core.Skill.PRAYER, 20, false);
  result.getSkillManager().setCurrentLevels(core.Skill.PRAYER, 20, false);
  return result;
}

function monster(id = core.NpcIdentifiers.FIRE_GIANT) {
  const result = core.NPC.create(id, new core.Location(3223, 3218, 0));
  actors.push(result);
  result.setIndex(nextIndex++);
  result.setRegistered(true);
  result.needsPlacement = false;
  return result;
}

function wear(player, id, mods) {
  const item = new core.Item(id);
  assert.ok(Registry.generate(item, mods, core), JSON.stringify(mods));
  player.getEquipment().setItem(item.getDefinition().getEquipmentType().getSlot(), item);
}

function eat(player, id) {
  const item = new core.Item(id);
  player.getInventory().setItem(0, item);
  const clickType = core.CacheDefinitions.getItem(id).inventoryActions.indexOf('Eat') + 1;
  const handled = PluginManager.emitItemAction({
    player, item, itemId: id, slot: 0, clickType,
    interfaceId: core.CacheDefinitions.getComponentId('inventory:items'), handled: false,
  });
  assert.ok(handled);
}

function hit(player, target) {
  const method = core.CombatFactory.MELEE_COMBAT;
  const envelope = { attacker: player, target, method };
  PluginManager.emitCustomEvent('combat:attack-started', envelope);
  const damage = new core.PendingHit(player, target, method, { damage: 5, rollAccuracy: false, experience: false });
  core.CombatFactory.addPendingHit(damage);
  PluginManager.emitCustomEvent('combat:attack-finished', envelope);
  target.getCombat().getHitQueue().process(++core.World.processCycle);
}

test('reach modifies ordinary NPC attacks within the native hook and bounds', () => {
  const attacker = player();
  const target = monster();
  const opponent = player();
  const boss = monster(core.NpcIdentifiers.KING_BLACK_DRAGON);
  const reach = (distance, defender = target, combatType = core.CombatType.RANGED) =>
    PluginManager.emitCombatAttackDistance({ attacker, target: defender, combatType, distance, manualCast: false });
  wear(attacker, core.ItemIdentifiers.MAGIC_SHORTBOW, { suffix: 'of-the-far-watch' });
  assert.equal(reach(7), 8);
  assert.equal(reach(9), 9);
  assert.equal(reach(10), 10, 'the extension never shortens native reach');
  assert.equal(reach(7, opponent), 7);
  assert.equal(reach(7, boss), 7);
  assert.equal(reach(1, target, core.CombatType.MELEE), 1);
  wear(attacker, core.ItemIdentifiers.MAGIC_SHORTBOW, { prefix: 'short-sighted' });
  assert.equal(reach(7), 6);
  assert.equal(reach(1), 1);
  wear(attacker, core.ItemIdentifiers.MAGIC_SHORTBOW, { prefix: 'short-sighted', suffix: 'of-the-far-watch' });
  assert.equal(reach(7), 7);
});

test('food affixes apply once to actual immediate healing and respect the base maximum', () => {
  const { RUNE_PLATEBODY, RUNE_PLATELEGS, LOBSTER, SHRIMPS, SHARK } = core.ItemIdentifiers;
  const healthy = player(48);
  wear(healthy, RUNE_PLATEBODY, { suffix: 'of-the-hosidius-hearth' });
  eat(healthy, SHARK);
  assert.equal(healthy.getHitpoints(), 50);

  const hungry = player();
  wear(hungry, RUNE_PLATEBODY, { suffix: 'of-the-hosidius-hearth' });
  wear(hungry, RUNE_PLATELEGS, { suffix: 'of-the-hosidius-hearth' });
  eat(hungry, SHARK);
  assert.equal(hungry.getHitpoints(), 42, 'two copies add only two to the twenty-point heal');

  const cursed = player();
  wear(cursed, RUNE_PLATEBODY, { suffix: 'of-hollow-teeth' });
  eat(cursed, LOBSTER);
  assert.equal(cursed.getHitpoints(), 30, 'the twelve-point heal loses two points');
  const low = player();
  wear(low, RUNE_PLATEBODY, { suffix: 'of-hollow-teeth' });
  eat(low, SHRIMPS);
  assert.equal(low.getHitpoints(), 23, 'three-point foods round down to no loss');
});

test('the fumble curse lengthens one scheduled ordinary PvM swing', t => {
  let chance = 0;
  t.mock.method(Math, 'random', () => chance);
  const attacker = player();
  const target = monster();
  wear(attacker, core.ItemIdentifiers.RUNE_SCIMITAR, { prefix: 'fumbling' });
  assert.equal(PluginManager.emitAttackSpeed(attacker, target, core.CombatType.MELEE, 4), 5);
  assert.ok([...attacker.getSlotGraphics().values()].some(graphic => graphic.getId() === 85));
  chance = 0.99;
  assert.equal(PluginManager.emitAttackSpeed(attacker, target, core.CombatType.MELEE, 4), 4);
  chance = 0;
  attacker.setSpecialActivated(true);
  assert.equal(PluginManager.emitAttackSpeed(attacker, target, core.CombatType.MELEE, 4), 4);
});

test('Bell-ringing charges Prayer only for a real delay and cannot be chained by swapping targets or players', t => {
  t.mock.method(Math, 'random', () => 0);
  const first = player(), second = player();
  const engaged = monster(), other = monster();
  for (const attacker of [first, second]) wear(attacker, core.ItemIdentifiers.RUNE_SCIMITAR, { prefix: 'bell-ringing' });
  const prayer = attacker => attacker.getSkillManager().getCurrentLevel(core.Skill.PRAYER);

  engaged.getCombat().setTarget(second);
  engaged.getCombat().setAttackDelay(5);
  hit(first, engaged);
  assert.equal(prayer(first), 20, 'no charge when the monster is fighting someone else');
  engaged.getCombat().setTarget(first);
  const previous = engaged.getCombat().getAttackDelay();
  hit(first, engaged);
  assert.equal(engaged.getCombat().getAttackDelay(), previous, 'one tick of elapsed time and one added delay');
  assert.equal(prayer(first), 19);
  assert.ok([...engaged.getSlotGraphics().values()].some(graphic => graphic.getId() === 348));

  other.getCombat().setTarget(first);
  other.getCombat().setAttackDelay(5);
  hit(first, other);
  assert.equal(other.getCombat().getAttackDelay(), 4, 'the same player is on cooldown at a new target');
  engaged.getCombat().setTarget(second);
  engaged.getCombat().setAttackDelay(5);
  hit(second, engaged);
  assert.equal(engaged.getCombat().getAttackDelay(), 4, 'the same target is on cooldown with a new player');
  assert.equal(prayer(second), 20);
});
