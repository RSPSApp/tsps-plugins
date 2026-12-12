const assert = require('node:assert/strict');
const path = require('node:path');
const { before, afterEach, test } = require('node:test');
require('./helpers/isolated-plugin-runtime.cjs')('diablo-signature');
require('../dist/Server').Server.installProductionPathResolver();
const { CachePipeline } = require('../dist/game/cache/CachePipeline');
const { PluginManager } = require('../dist/plugins/PluginManager');
const { Player } = require('../dist/game/entity/impl/player/Player');
const { PlayerSession } = require('../dist/net/PlayerSession');
const { NpcDefinitionLoader } = require('../dist/game/definition/loader/impl/NpcDefinitionLoader');
const { CombatSpells } = require('../dist/game/content/combat/magic/CombatSpells');
const NpcDrops = require('../plugins/npcs/NpcDrops.plugin');
const Combat = require('../plugins/items/diabloitems/Combat.DiabloItems');
const Progress = require("../plugins/items/diabloitems/Progress.DiabloItems");
const Registry = require('../plugins/items/diabloitems/Registry.DiabloItems');

let core, I;
let nextIndex = 1000;
const actors = [];

before(async () => {
  await CachePipeline.initialize(path.resolve(__dirname, '..'));
  core = PluginManager.getCoreApi();
  I = core.ItemIdentifiers;
  new NpcDefinitionLoader().load();
  require('../plugins/items/ItemDefinitionLoader.plugin').register(PluginManager.createApi('ItemDefinitionLoader'));
  require('../plugins/quests/QuestRuntime').registerQuestWidgets(PluginManager.createApi('Quests'));
  require('../plugins/items/DiabloItems.entry').register(PluginManager.createApi('DiabloItems'));
  require('../plugins/combat/Burns.plugin').register(PluginManager.createApi('Burns'));
});

afterEach(() => {
  for (const actor of actors.splice(0)) {
    actor.getCombat().getHitQueue().clear();
    actor.setRegistered(false);
    if (actor.isPlayer()) core.TaskManager.cancelTasks(actor);
  }
});

function player() {
  const channel = {
    kind: 'test', remoteAddress: '127.0.0.1', isOpen: () => true, send: () => true,
    close() {}, onData() {}, onError() {}, onClose() {},
  };
  const result = new Player(new PlayerSession(channel));
  result.setUsername(`signature${nextIndex}`);
  result.setIndex(nextIndex++);
  result.setRegistered(true);
  result.setAttribute('bot-skip-persistence', true);
  result.setLocation(new core.Location(3222, 3218, 0));
  result.needsPlacement = false;
  for (const skill of [core.Skill.HITPOINTS, core.Skill.MAGIC, core.Skill.PRAYER]) {
    result.getSkillManager().setMaxLevels(skill, 99, false);
    result.getSkillManager().setCurrentLevels(skill, 90, false);
  }
  result.setSpecialPercentage(100);
  result.setRunEnergy(100);
  actors.push(result);
  return result;
}

function monster(dx = 1, dy = 0, id = core.NpcIdentifiers.FIRE_GIANT) {
  const result = new core.NPC(id, new core.Location(3222 + dx, 3218 + dy, 0));
  result.setIndex(nextIndex++);
  result.setRegistered(true);
  result.needsPlacement = false;
  result.setHitpoints(200);
  assert.ok(result.getCurrentDefinition().isAttackable());
  actors.push(result);
  return result;
}

function wear(player, item) {
  player.getEquipment().setItem(item.getDefinition().getEquipmentType().getSlot(), item);
}

function equipUnique(player, id, uniqueId) {
  const item = new core.Item(id);
  assert.ok(Registry.generate(item, { category: 'unique', uniqueId }, core), `${id} cannot roll ${uniqueId}`);
  wear(player, item);
}

function equipAffixes(player, id, prefix, suffix) {
  const item = new core.Item(id);
  assert.ok(Registry.generate(item, { prefix, suffix }, core));
  wear(player, item);
}

function equipSet(player, setId, items) {
  const set = Registry.SETS.get(setId);
  for (const [index, id] of items.entries()) {
    const item = new core.Item(id);
    const setPieceId = `${setId}:${set.pieces[index].id}`;
    assert.ok(Registry.generate(item, { category: 'set', setPieceId }, core), `${id} cannot roll ${setPieceId}`);
    wear(player, item);
  }
}

function bowAmmo(player, amount) {
  const slot = core.Equipment.AMMUNITION_SLOT;
  player.getEquipment().setItem(slot, new core.Item(I.RUNE_ARROW, amount));
  core.WeaponInterfaceManager.assign(player);
  player.getCombat().setRangedWeapon(core.RangedWeapon.getFor(player));
  player.getCombat().setAmmunition(core.Ammunition.getFor(player));
  return () => player.getEquipment().get(slot).getAmount();
}

function normalHit(player, target, method, damage, spell) {
  const hit = new core.PendingHit(player, target, method, { damage, rollAccuracy: false, experience: false });
  if (spell) hit.setSpell(spell);
  core.CombatFactory.addPendingHit(hit);
  return hit;
}

function swing(player, target, style, damage, spell) {
  const method = core.CombatFactory[`${style}_COMBAT`];
  const event = { attacker: player, target, method };
  PluginManager.emitCustomEvent('combat:attack-started', event);
  const hit = normalHit(player, target, method, damage, spell);
  PluginManager.emitCustomEvent('combat:attack-finished', event);
  return hit;
}

function advance(ticks = 1) {
  for (let i = 0; i < ticks; i++) {
    const cycle = ++core.World.processCycle;
    for (const actor of actors.filter(actor => actor.isNpc())) actor.getCombat().getHitQueue().process(cycle);
    for (const actor of actors.filter(actor => actor.isPlayer())) actor.getCombat().getHitQueue().process(cycle);
  }
}

test('Bloodwake adds damage once and charges the original wielder after swapping', t => {
  const attacker = player(), first = monster(), second = monster(2);
  t.mock.method(first, 'manipulateHit', hit => {
    hit.setTotalDamage(Math.min(25, hit.getTotalDamage()));
    return hit;
  });
  equipUnique(attacker, I.RUNE_SCIMITAR, 'bloodwake');
  assert.equal(swing(attacker, first, 'MELEE', 30).getTotalDamage(), 42);
  equipUnique(attacker, I.RUNE_SCIMITAR, 'bloodwake');
  advance(2);
  assert.equal(first.getHitpoints(), 175);
  assert.equal(attacker.getHitpoints(), 77, 'recoil uses actual damage after the target cap');
  const recoil = attacker.getTickHits().at(-1);
  assert.equal(recoil.getOrigin(), 'recoil');
  assert.ok(recoil.isReflected());
  assert.equal(swing(attacker, second, 'MELEE', 30).getTotalDamage(), 30, 'changing target and instance cannot reset the cooldown');
  advance(12);
  attacker.setSpecialActivated(true);
  assert.equal(swing(attacker, second, 'MELEE', 30).getTotalDamage(), 30, 'no boost on a special');
  attacker.setSpecialActivated(false);
  assert.equal(swing(attacker, second, 'MELEE', 70).getTotalDamage(), 88, 'bonus damage caps at 18');
});

test('Furnace Gavel spends Prayer on the third landed swing when a follow-up can land', () => {
  const attacker = player(), target = monster();
  equipUnique(attacker, I.RUNE_WARHAMMER, 'furnace-gavel');
  const prayer = () => attacker.getSkillManager().getCurrentLevel(core.Skill.PRAYER);
  for (let i = 0; i < 2; i++) {
    swing(attacker, target, 'MELEE', 20);
    advance(4);
  }
  assert.equal(prayer(), 90);
  swing(attacker, target, 'MELEE', 20);
  assert.equal(prayer(), 90, 'the charge waits for the hit');
  advance(4);
  assert.equal(target.getHitpoints(), 128);
  assert.equal(prayer(), 83);
  assert.equal(attacker.getSpecialPercentage(), 100);
});

test('Pitkeeper covers one hit using native incoming-hit modifiers', () => {
  const defender = player(), npc = monster();
  equipUnique(defender, I.RUNE_SCIMITAR, 'pitkeepers-debt');
  const hit = damage => core.CombatFactory.applyIncomingHitDamage(npc, defender, core.CombatType.MELEE,
    new core.HitDamage(damage, core.HitMask.RED)).getDamage();
  assert.equal(hit(11), 11);
  assert.equal(hit(30), 18);
  assert.equal(defender.getSkillManager().getCurrentLevel(core.Skill.PRAYER), 81);
  assert.equal(defender.getSpecialPercentage(), 100);
  assert.equal(hit(30), 30, 'another hit inside the cooldown is normal');
});

test('Stormpin consumes exactly three extra arrows and damages one nearby multi target', t => {
  const attacker = player(), primary = monster(), secondary = monster(2), farther = monster(4);
  equipUnique(attacker, I.MAGIC_SHORTBOW, 'stormpin');
  const arrows = bowAmmo(attacker, 10);
  attacker.getLocalNpcs().push(primary, farther, secondary);
  t.mock.method(core.CombatRange, 'canReach', () => true);
  t.mock.method(core.Wilderness, 'isMulti', () => false);
  swing(attacker, primary, 'RANGED', 20);
  advance(4);
  assert.equal(arrows(), 10);
  assert.equal(secondary.getHitpoints(), 200);
  t.mock.method(core.Wilderness, 'isMulti', () => true);
  t.mock.method(core.AccuracyFormulasDpsCalc, 'rollAccuracy', () => true);
  t.mock.method(core.CombatFactory, 'rollSpecialDamage', () => 20);
  t.mock.method(core.Misc, 'getRandom', () => 0);
  attacker.getCombat().attack(primary);
  assert.ok(attacker.getCombat().performNewAttack(true), 'normal attack runs the native launch and ammunition path');
  assert.equal(arrows(), 6, 'the three extra arrows plus the native shot were paid');
  advance(6);
  assert.equal(secondary.getHitpoints(), 190);
  assert.equal(farther.getHitpoints(), 200);
  PluginManager.createApi('StormpinAmmoSavingTest').onCustomEvent('combat:ammo-saving', event => {
    if (event.player === attacker) event.saved = true;
  });
  const saved = bowAmmo(attacker, 10);
  assert.ok(attacker.getCombat().performNewAttack(true));
  assert.equal(saved(), 7, 'ammo saving can spare the native arrow, never the surcharge');
  advance(6);
  const remaining = bowAmmo(attacker, 3);
  swing(attacker, primary, 'RANGED', 20);
  assert.equal(remaining(), 3, 'needs one arrow for the base shot in addition to the surcharge');
});

test("Eagle's Debt rerolls only the second miss and charges the run cost once", t => {
  const attacker = player(), target = monster();
  equipUnique(attacker, I.MAGIC_SHORTBOW, 'eagles-debt');
  t.mock.method(core.Misc, 'randomInclusive', (_min, max) => max === 20 ? 20 : 0);
  const method = core.CombatFactory.RANGED_COMBAT;
  const attack = { attacker, target, method };
  const miss = () => {
    const rolled = { attacker, target, combatType: core.CombatType.RANGED, attack: 20, defence: 10, accurate: false };
    PluginManager.emitCustomEvent('combat:accuracy-rolled', rolled);
    return rolled.accurate;
  };
  PluginManager.emitCustomEvent('combat:attack-started', attack);
  assert.equal(miss(), false);
  assert.equal(miss(), false, 'a second roll within the same attack does not advance the pair');
  PluginManager.emitCustomEvent('combat:attack-finished', attack);
  assert.equal(attacker.getRunEnergy(), 100);
  advance(4);
  PluginManager.emitCustomEvent('combat:attack-started', attack);
  assert.equal(miss(), true);
  PluginManager.emitCustomEvent('combat:attack-finished', attack);
  assert.equal(attacker.getRunEnergy(), 85);
});

test('Snowpiercer pays only for a landed bind against an eligible distant target', t => {
  const attacker = player(), near = monster(3), far = monster(8);
  equipUnique(attacker, I.MAGIC_SHORTBOW, 'snowpiercer');
  bowAmmo(attacker, 50);
  swing(attacker, near, 'RANGED', 20);
  advance(3);
  assert.equal(attacker.getSpecialPercentage(), 100);
  const method = core.CombatFactory.RANGED_COMBAT;
  const event = { attacker, target: far, method };
  PluginManager.emitCustomEvent('combat:attack-started', event);
  const failedAccuracy = t.mock.method(core.AccuracyFormulasDpsCalc, 'rollAccuracy', () => false);
  const miss = new core.PendingHit(attacker, far, method, { experience: false });
  failedAccuracy.mock.restore();
  assert.equal(miss.isAccurate(), false);
  // Ordinary Dark Bow shots arrive as two PendingHits.
  core.CombatFactory.addPendingHit(miss);
  normalHit(attacker, far, method, 20);
  PluginManager.emitCustomEvent('combat:attack-finished', event);
  advance(3);
  assert.ok(far.getTimers().has(core.TimerKey.FREEZE));
  assert.equal(attacker.getSkillManager().getCurrentLevel(core.Skill.PRAYER), 87);
  assert.equal(attacker.getSpecialPercentage(), 100);
});

test("Iban's Testament raises a weak cast before the victim's native defense hooks", t => {
  const attacker = player(), target = monster();
  equipUnique(attacker, I.STAFF_OF_FIRE, 'ibans-testament');
  t.mock.method(core.DamageFormulas, 'sourceHitBounds', () => ({ minimum: 0, maximum: 30 }));
  t.mock.method(core.CombatFactory, 'rollSpecialDamage', () => 1);
  t.mock.method(target, 'manipulateHit', hit => {
    hit.setTotalDamage(Math.min(7, hit.getTotalDamage()));
    return hit;
  });
  const method = core.CombatFactory.MAGIC_COMBAT;
  const attack = { attacker, target, method };
  PluginManager.emitCustomEvent('combat:attack-started', attack);
  const hit = new core.PendingHit(attacker, target, method, { rollAccuracy: false, experience: false });
  assert.equal(hit.getTotalDamage(), 13);
  assert.equal(attacker.getSkillManager().getCurrentLevel(core.Skill.MAGIC), 88);
  core.CombatFactory.addPendingHit(hit);
  PluginManager.emitCustomEvent('combat:attack-finished', attack);
  advance(3);
  assert.equal(target.getHitpoints(), 193);
});

test('Bloodglass sacrifices damage and Prayer before healing from actual lost health', () => {
  const attacker = player(), target = monster();
  attacker.setHitpoints(70);
  equipUnique(attacker, I.STAFF_OF_FIRE, 'bloodglass');
  assert.equal(swing(attacker, target, 'MAGIC', 30).getTotalDamage(), 15);
  assert.equal(attacker.getSkillManager().getCurrentLevel(core.Skill.PRAYER), 86);
  advance(3);
  assert.equal(target.getHitpoints(), 185);
  assert.equal(attacker.getHitpoints(), 78);
});

test('TzHaar Echo uses one payment for the primary hit of a cast', () => {
  const attacker = player(), target = monster(), other = monster(3);
  equipUnique(attacker, I.STAFF_OF_FIRE, 'tzhaar-echo');
  const method = core.CombatFactory.MAGIC_COMBAT;
  const event = { attacker, target, method };
  PluginManager.emitCustomEvent('combat:attack-started', event);
  normalHit(attacker, target, method, 30);
  normalHit(attacker, other, method, 30);
  PluginManager.emitCustomEvent('combat:attack-finished', event);
  advance(4);
  assert.equal(attacker.getSkillManager().getCurrentLevel(core.Skill.PRAYER), 82);
  assert.equal(attacker.getSpecialPercentage(), 100);
  assert.equal(target.getHitpoints(), 157);
  assert.equal(other.getHitpoints(), 170);
  swing(attacker, target, 'MAGIC', 30);
  advance(4);
  assert.equal(target.getHitpoints(), 127, 'the echo shares a cooldown across casts');
  assert.equal(attacker.getSkillManager().getCurrentLevel(core.Skill.PRAYER), 82);
});

test('TzHaar Crucible stores a monster wound and requires all seven pieces for reprisal', () => {
  const attacker = player(), target = monster(), other = monster(2);
  const bases = [I.RUNE_FULL_HELM, I.MYTHICAL_CAPE_2, I.AMULET_OF_TORTURE, I.RUNE_SCIMITAR,
    I.RUNE_PLATEBODY, I.RUNE_PLATELEGS, I.PRIMORDIAL_BOOTS];
  equipSet(attacker, 'tzhaar-crucible', bases.slice(0, -1));
  const wound = () => attacker.decrementHealth(new core.HitDamage(30, core.HitMask.RED).setSource(target));
  wound();
  assert.equal(swing(attacker, target, 'MELEE', 20).getTotalDamage(), 20);
  equipSet(attacker, 'tzhaar-crucible', bases);
  wound();
  assert.equal(swing(attacker, other, 'MELEE', 20).getTotalDamage(), 20);
  assert.equal(swing(attacker, target, 'MELEE', 20).getTotalDamage(), 35);
  assert.equal(swing(attacker, target, 'MELEE', 20).getTotalDamage(), 20);
});

test('Fremennik Wayfinders exchanges run energy for a follow-up after repositioning', () => {
  const attacker = player(), target = monster();
  equipSet(attacker, 'fremennik-wayfinders', [I.SARADOMIN_COIF, I.AVAS_ASSEMBLER, I.NECKLACE_OF_ANGUISH,
    I.MAGIC_SHORTBOW, I.BLACK_DHIDE_BODY, I.BLACK_DHIDE_CHAPS, I.RANGER_BOOTS]);
  bowAmmo(attacker, 10);
  swing(attacker, target, 'RANGED', 20);
  advance(4);
  assert.equal(attacker.getRunEnergy(), 100);
  attacker.setLocation(new core.Location(3222, 3220, 0));
  swing(attacker, target, 'RANGED', 20);
  assert.equal(attacker.getRunEnergy(), 100);
  advance(4);
  assert.equal(attacker.getRunEnergy(), 85);
  assert.equal(target.getHitpoints(), 150);

  advance(12);
  const wounded = monster();
  wounded.setHitpoints(30);
  swing(attacker, wounded, 'RANGED', 20);
  advance(4);
  attacker.setLocation(new core.Location(3222, 3218, 0));
  swing(attacker, wounded, 'RANGED', 20);
  advance(4);
  assert.equal(wounded.getHitpoints(), 0);
  assert.equal(attacker.getRunEnergy(), 85, 'a killing hit leaves no target for the follow-up');
});

test('Ourania Circuit requires different spells before recovering Prayer', () => {
  const attacker = player(), target = monster();
  const skills = attacker.getSkillManager();
  equipSet(attacker, 'ourania-circuit', [I.INFINITY_HAT, I.SARADOMIN_CAPE, I.OCCULT_NECKLACE, I.STAFF_OF_FIRE,
    I.INFINITY_TOP, I.INFINITY_BOTTOMS, I.ETERNAL_BOOTS]);
  swing(attacker, target, 'MAGIC', 20, CombatSpells.FIRE_STRIKE);
  advance(4);
  swing(attacker, target, 'MAGIC', 20, CombatSpells.FIRE_STRIKE);
  advance(4);
  assert.equal(attacker.getRunEnergy(), 100);
  swing(attacker, target, 'MAGIC', 20, CombatSpells.WATER_STRIKE);
  assert.equal(attacker.getRunEnergy(), 100);
  advance(4);
  assert.equal(attacker.getRunEnergy(), 90);
  assert.equal(skills.getCurrentLevel(core.Skill.MAGIC), 88);
  assert.equal(skills.getCurrentLevel(core.Skill.PRAYER), 94);

  target.setHitpoints(1);
  swing(attacker, target, 'MAGIC', 20, CombatSpells.FIRE_STRIKE);
  advance(4);
  assert.equal(target.getHitpoints(), 0);
  assert.equal(attacker.getRunEnergy(), 90, 'the applied damage falls short of recovering Prayer');
  assert.equal(skills.getCurrentLevel(core.Skill.MAGIC), 88);
  assert.equal(skills.getCurrentLevel(core.Skill.PRAYER), 94);
});

test('Crushing Blow caps its rider, pays HP up front and shares its cooldown across gear', t => {
  t.mock.method(Math, 'random', () => 0);
  const attacker = player(), target = monster();
  target.setHitpoints(500);
  equipUnique(attacker, I.RUNE_WARHAMMER, 'granite-heart');
  const crushing = swing(attacker, target, 'MELEE', 30);
  assert.equal(crushing.getTotalDamage(), 48);
  assert.equal(attacker.getHitpoints(), 84);
  assert.equal(crushing.getHits()[0].getBonusHitsplat(true), undefined, 'the bonus splat waits for damage to land');

  equipAffixes(attacker, I.RUNE_SCIMITAR, null, 'of-rupture');
  assert.equal(swing(attacker, target, 'MELEE', 30).getTotalDamage(), 30);
  assert.equal(attacker.getHitpoints(), 84);
  advance(14);
  const landed = target.getTickHits().find(hit => hit.getHealthLost() === 48);
  assert.equal(landed?.getSplatType(true), null, 'the 30 base damage uses the ordinary splat');
  assert.deepEqual(landed?.getBonusHitsplat(true), { type: 73, damage: 18 });
  attacker.setHitpoints(4);
  assert.equal(swing(attacker, target, 'MELEE', 30).getTotalDamage(), 30, 'the HP cost must be affordable');
  attacker.setHitpoints(10);
  attacker.setSpecialActivated(true);
  assert.equal(swing(attacker, target, 'MELEE', 30).getTotalDamage(), 30);
  attacker.setSpecialActivated(false);
  assert.equal(swing(attacker, target, 'MELEE', 30).getTotalDamage(), 42);
  assert.equal(attacker.getHitpoints(), 6);
});

test('a Rare weapon can keep both of its target-specific banes', t => {
  t.mock.method(Math, 'random', () => 0);
  const attacker = player();
  equipAffixes(attacker, I.RUNE_SCIMITAR, 'sanctified', 'of-demon-hunting');
  const ordinary = monster();
  const demon = monster(1, 0, core.NpcIdentifiers.BLACK_DEMON);
  const undead = monster(1, 1, core.NpcIdentifiers.SKELETON);
  assert.equal(demon.getCurrentDefinition().isDemon(), true);
  assert.equal(undead.getCurrentDefinition().isUndead(), true);
  assert.equal(swing(attacker, ordinary, 'MELEE', 20).getTotalDamage(), 20);
  assert.equal(swing(attacker, demon, 'MELEE', 20).getTotalDamage(), 22);
  assert.equal(swing(attacker, undead, 'MELEE', 20).getTotalDamage(), 22);
});

test('ranged finishers and deadly strikes have separate conditions and damage caps', t => {
  t.mock.method(Math, 'random', () => 0);
  const attacker = player(), target = monster(3);
  t.mock.method(target, 'getMaxHitpoints', () => 200);
  equipUnique(attacker, I.MAGIC_SHORTBOW, 'marshlight');
  bowAmmo(attacker, 20);
  assert.equal(swing(attacker, target, 'RANGED', 28).getTotalDamage(), 28);
  target.setHitpoints(50);
  assert.equal(swing(attacker, target, 'RANGED', 28).getTotalDamage(), 35);
  equipAffixes(attacker, I.MAGIC_SHORTBOW, null, 'of-the-bullseye');
  assert.equal(swing(attacker, target, 'RANGED', 28).getTotalDamage(), 33);
  assert.equal(swing(attacker, target, 'RANGED', 28).getTotalDamage(), 28);
});

test('native burn and triggered curses use landed hits, even after a gear swap', t => {
  t.mock.method(Math, 'random', () => 0);
  const attacker = player(), immune = monster(), target = monster(2);
  equipAffixes(attacker, I.RUNE_SCIMITAR, 'cinder-laced', null);
  equipAffixes(attacker, I.RUNE_PLATEBODY, 'lead-footed', 'of-the-empty-font');
  t.mock.method(immune, 'manipulateHit', hit => {
    hit.setTotalDamage(0);
    return hit;
  });
  const burn = (target, event = 'combat:burn-remaining') => {
    const query = {target};
    PluginManager.emitCustomEvent(event, query);
    return query.remaining;
  };
  swing(attacker, immune, 'MELEE', 20);
  advance(2);
  assert.equal(burn(immune), 0);
  assert.equal(attacker.getRunEnergy(), 100);
  swing(attacker, target, 'MELEE', 20);
  wear(attacker, new core.Item(I.RUNE_PLATEBODY));
  advance(2);
  assert.equal(burn(target), 4);
  assert.equal(attacker.getRunEnergy(), 88);
  assert.equal(attacker.getSkillManager().getCurrentLevel(core.Skill.PRAYER), 88);
  burn(target, 'combat:consume-burn');
});

test('Kinshra Bulwark reflects damage only with all six pieces and shares its cooldown', t => {
  t.mock.method(Math, 'random', () => 0);
  const defender = player(), attacker = monster();
  const pieces = [I.RUNE_FULL_HELM, I.RUNE_PLATEBODY, I.RUNE_PLATELEGS,
    I.FEROCIOUS_GLOVES, I.RUNE_BOOTS, I.RUNE_KITESHIELD];
  equipSet(defender, 'sigons-guard', pieces.slice(0, -1));
  const wound = () => defender.decrementHealth(new core.HitDamage(20, core.HitMask.RED).setSource(attacker));
  wound();
  advance(1);
  assert.equal(attacker.getHitpoints(), 200);
  equipSet(defender, 'sigons-guard', pieces);
  wound();
  advance(1);
  assert.equal(attacker.getHitpoints(), 196);
  wound();
  advance(1);
  assert.equal(attacker.getHitpoints(), 196);
});

test('reaping grants recovery only for a qualifying killing hit', () => {
  const attacker = player(), target = monster(), second = monster(2);
  equipAffixes(attacker, I.RUNE_PLATEBODY, null, 'of-the-harvest');
  swing(attacker, target, 'MELEE', 20);
  advance(2);
  assert.equal(attacker.getHitpoints(), 90);
  target.setHitpoints(10);
  swing(attacker, target, 'MELEE', 20);
  advance(2);
  assert.equal(attacker.getHitpoints(), 91);
  second.setHitpoints(10);
  swing(attacker, second, 'MELEE', 20);
  advance(2);
  assert.equal(attacker.getHitpoints(), 91);
});

test('an ordinary twin strike reaps the second splat and charges each curse once', t => {
  const attacker = player(), target = monster();
  target.setHitpoints(20);
  equipAffixes(attacker, I.SULPHUR_BLADES, null, 'of-hollow-hunger');
  equipAffixes(attacker, I.RUNE_PLATEBODY, 'lead-footed', 'of-the-harvest');
  t.mock.method(Math, 'random', () => 0);
  t.mock.method(core.CombatFactory, 'rollSpecialDamage', () => 10);
  const method = core.CombatFactory.MELEE_COMBAT;
  const event = { attacker, target, method };
  PluginManager.emitCustomEvent('combat:attack-started', event);
  const hit = new core.PendingHit(attacker, target, method, {
    hitAmount: 2, hitMaximumSplitCount: 2, ordinary: true, rollAccuracy: false, experience: false,
  });
  core.CombatFactory.addPendingHit(hit);
  PluginManager.emitCustomEvent('combat:attack-finished', event);
  assert.deepEqual(hit.getHits().map(damage => damage.getDamage()), [10, 10]);
  advance(2);
  assert.equal(attacker.getHitpoints(), 91);
  assert.equal(attacker.getSkillManager().getCurrentLevel(core.Skill.PRAYER), 87);
  assert.equal(attacker.getRunEnergy(), 88);
});

test('speed modifiers match the ordinary attack style and leave specials at their native rolls', () => {
  const attacker = player();
  const { MELEE, RANGED } = core.CombatType;
  equipAffixes(attacker, I.MAGIC_SHORTBOW, 'relentless', null);
  const maxHit = type => Combat._test.maxHit({ core }, type, attacker, 40);
  const accuracy = type => Combat._test.accuracy({ core }, type, attacker, 1000);
  assert.equal(maxHit(MELEE), 40);
  assert.equal(accuracy(MELEE), 1000);
  assert.ok(maxHit(RANGED) < 40);
  assert.equal(accuracy(RANGED), 920);
  attacker.setSpecialActivated(true);
  assert.equal(maxHit(RANGED), 40);
  assert.equal(accuracy(RANGED), 1000);
});

test('conservation spares native ammunition and spell costs at the rolled chance', t => {
  const wearer = player();
  let roll = 0.079;
  t.mock.method(Math, 'random', () => roll);
  t.mock.method(core.Misc, 'getRandom', () => 0);
  equipAffixes(wearer, I.MAGIC_SHORTBOW, null, 'of-fletchcraft');
  const arrows = bowAmmo(wearer, 10);
  const shoot = () => core.CombatFactory.decrementAmmo(wearer, wearer.getLocation(), 1);
  shoot();
  assert.equal(arrows(), 10);
  roll = 0.08;
  shoot();
  assert.equal(arrows(), 9);

  equipAffixes(wearer, I.STAFF_OF_FIRE, 'glyphbound', null);
  const spell = CombatSpells.FIRE_STRIKE;
  wearer.getInventory().adds(I.AIR_RUNE, 10);
  wearer.getInventory().adds(I.FIRE_RUNE, 10);
  const minds = () => wearer.getInventory().getAmount(I.MIND_RUNE);
  roll = 0.079;
  assert.equal(spell.canCast(wearer, true), false, 'preserving runes still requires the spell cost');
  wearer.getInventory().adds(I.MIND_RUNE, 10);
  assert.equal(spell.canCast(wearer, true), true);
  assert.equal(minds(), 10);
  advance(5);
  roll = 0.08;
  assert.equal(spell.canCast(wearer, true), true);
  assert.equal(minds(), 9);
});

test('Keldagrim saves ammunition only while the full set is equipped', t => {
  const wearer = player();
  t.mock.method(Math, 'random', () => 0.12);
  t.mock.method(core.Misc, 'getRandom', () => 0);
  const pieces = [I.SARADOMIN_COIF, I.BLACK_DHIDE_BODY, I.BLACK_DHIDE_CHAPS, I.RUNE_CROSSBOW,
    I.ODIUM_WARD, I.AVAS_ASSEMBLER, I.NECKLACE_OF_ANGUISH, I.ZARYTE_VAMBRACES, I.RANGER_BOOTS, I.ARCHERS_RING];
  equipSet(wearer, 'keldagrim-crossbowmen', pieces.slice(0, -1));
  core.WeaponInterfaceManager.assign(wearer);
  wearer.getCombat().setRangedWeapon(core.RangedWeapon.getFor(wearer));
  const slot = core.Equipment.AMMUNITION_SLOT;
  wearer.getEquipment().setItem(slot, new core.Item(I.RUNITE_BOLTS, 25));
  const shoot = () => {
    core.CombatFactory.decrementAmmo(wearer, wearer.getLocation(), 1);
    return wearer.getEquipment().get(slot).getAmount();
  };
  assert.equal(shoot(), 24);
  equipSet(wearer, 'keldagrim-crossbowmen', pieces);
  assert.equal(shoot(), 24);
  wearer.getEquipment().setItem(core.Equipment.RING_SLOT, new core.Item(-1, 0));
  assert.equal(shoot(), 23);
});

test('poison and self-poison trigger independently on the landed hit', t => {
  const wearer = player(), target = monster(), second = monster(2);
  t.mock.method(Math, 'random', () => 0);
  equipAffixes(wearer, I.RUNE_SCIMITAR, 'adder-tipped', 'of-foul-blood');
  swing(wearer, target, 'MELEE', 20);
  assert.equal(target.getPoisonDamage(), 0);
  advance(2);
  assert.equal(target.getPoisonDamage(), 10);
  assert.equal(wearer.getPoisonDamage(), 10);
  swing(wearer, second, 'MELEE', 20);
  advance(2);
  assert.equal(second.getPoisonDamage(), 0, 'a new target does not reset the poison cooldown');

  const protectedWearer = player();
  equipAffixes(protectedWearer, I.RUNE_SCIMITAR, 'adder-tipped', 'of-foul-blood');
  equipAffixes(protectedWearer, I.RUNE_PLATEBODY, null, 'of-the-poultice');
  swing(protectedWearer, second, 'MELEE', 20);
  advance(2);
  assert.equal(second.getPoisonDamage(), 10);
  assert.equal(protectedWearer.getPoisonDamage(), 0);
});

test('misfire affects the opening accuracy roll and Rime uses native bind immunity', t => {
  const wearer = player(), immune = monster(), target = monster(2);
  t.mock.method(Math, 'random', () => 0);
  const spell = CombatSpells.FIRE_STRIKE;
  equipAffixes(wearer, I.STAFF_OF_FIRE, 'misfiring', 'of-rime');
  const method = core.CombatFactory.MAGIC_COMBAT;
  const attack = { attacker: wearer, target, method };
  const accurate = () => {
    const rolled = { ...attack, combatType: core.CombatType.MAGIC, accurate: true };
    PluginManager.emitCustomEvent('combat:accuracy-rolled', rolled);
    return rolled.accurate;
  };
  PluginManager.emitCustomEvent('combat:attack-started', attack);
  assert.equal(accurate(), false);
  assert.equal(accurate(), true);
  PluginManager.emitCustomEvent('combat:attack-finished', attack);
  assert.equal(accurate(), true);

  immune.getTimers().registers(core.TimerKey.FREEZE_IMMUNITY, 20);
  swing(wearer, immune, 'MAGIC', 20, spell);
  advance(4);
  assert.equal(immune.getTimers().has(core.TimerKey.FREEZE), false);
  swing(wearer, target, 'MAGIC', 20, spell);
  advance(4);
  assert.equal(target.getTimers().has(core.TimerKey.FREEZE), true, 'an immune target does not consume the cooldown');
});

test('Sundering pays only for a landed drain and cannot push a target under its base-level floor', t => {
  const wearer = player(), immune = monster(), target = monster(2);
  t.mock.method(Math, 'random', () => 0);
  equipUnique(wearer, I.RUNE_WARHAMMER, 'quarrybreaker');
  immune.setStatDrainImmune(true);
  swing(wearer, immune, 'MELEE', 20);
  advance(2);
  assert.equal(wearer.getSpecialPercentage(), 100);
  const prayer = () => wearer.getSkillManager().getCurrentLevel(core.Skill.PRAYER);
  assert.equal(prayer(), 90);
  const base = target.getMaxLevel(core.Skill.DEFENCE);
  const floor = base - Math.min(8, Math.floor(base * 0.1));
  assert.ok(floor < base);
  swing(wearer, target, 'MELEE', 20);
  advance(2);
  assert.equal(target.getDefenceLevel(), floor);
  assert.equal(prayer(), 87);
  assert.equal(wearer.getSpecialPercentage(), 100);
  advance(24);
  swing(wearer, target, 'MELEE', 20);
  advance(2);
  assert.equal(target.getDefenceLevel(), floor);
  assert.equal(prayer(), 87);
});

test('Borrowed Fury restores special energy once per cooldown on a qualifying kill', () => {
  const wearer = player(), target = monster(), second = monster(2), weak = monster(3);
  wearer.setSpecialPercentage(50);
  equipAffixes(wearer, I.RUNE_SCIMITAR, null, 'of-borrowed-fury');
  weak.setMaxHitpoints(10);
  weak.setHitpoints(10);
  swing(wearer, weak, 'MELEE', 20);
  advance(2);
  assert.equal(wearer.getSpecialPercentage(), 50);
  for (const victim of [target, second]) {
    victim.setMaxHitpoints(100);
    victim.setHitpoints(10);
    swing(wearer, victim, 'MELEE', 20);
    advance(2);
    assert.equal(wearer.getSpecialPercentage(), 55);
  }
});

test('monster binds and brittle armour use the native freeze and incoming-hit paths', t => {
  const wearer = player(), target = monster();
  t.mock.method(Math, 'random', () => 0);
  equipAffixes(wearer, I.RUNE_PLATEBODY, 'frostbitten', 'of-the-thaw');
  const freeze = { target: wearer, source: target, ticks: 20 };
  PluginManager.emitCustomEvent('combat:freeze-duration', freeze);
  assert.equal(freeze.ticks, 21, 'the strongest duration benefit and curse both apply');
  const pvp = { ...freeze, source: player(), ticks: 20 };
  PluginManager.emitCustomEvent('combat:freeze-duration', pvp);
  assert.equal(pvp.ticks, 20);
  equipAffixes(wearer, I.RUNE_PLATEBODY, 'brittle-struck', null);
  const hit = () => core.CombatFactory.applyIncomingHitDamage(target, wearer, core.CombatType.MELEE,
    new core.HitDamage(40, core.HitMask.RED)).getDamage();
  assert.equal(hit(), 44);
  assert.equal(hit(), 40);
});

test('Repentance asks for Prayer only at low HP and Enfeebling respects Attack drain limits', t => {
  t.mock.method(Math, 'random', () => 0);
  const attacker = player(), target = monster(), second = monster(2);
  const prayer = () => attacker.getSkillManager().getCurrentLevel(core.Skill.PRAYER);
  equipAffixes(attacker, I.RUNE_SCIMITAR, null, 'of-repentance');
  assert.equal(swing(attacker, target, 'MELEE', 20).getTotalDamage(), 20);
  assert.equal(prayer(), 90);
  attacker.setHitpoints(24);
  assert.equal(swing(attacker, target, 'MELEE', 20).getTotalDamage(), 26);
  assert.equal(prayer(), 88);

  equipAffixes(attacker, I.STAFF_OF_FIRE, 'enfeebling', null);
  const base = second.getMaxLevel(core.Skill.ATTACK);
  const drained = base - Math.min(4, Math.floor(base * 0.06));
  assert.ok(drained < base);
  swing(attacker, second, 'MAGIC', 20, CombatSpells.FIRE_STRIKE);
  advance(4);
  assert.equal(second.getCurrentLevel(core.Skill.ATTACK), drained);
});

test('Rare Find uses the killing attack gear and applies only to the matching loot owner', t => {
  const wearer = player(), other = player();
  for (const owner of [wearer, other]) owner.setAttribute(`quest.${Progress.KEY}.stage`, Progress.STAGE.COMPLETE);
  NpcDrops.register(PluginManager.createApi('NpcDrops'));
  const loot = [];
  t.mock.method(core.ItemOnGroundManager, 'registerLocation', (_owner, item) => loot.push(item));
  const dropCategory = (target, owner) => {
    const drops = [{ itemId: I.RUNE_SCIMITAR, amount: 1 }];
    PluginManager.emitCustomEvent('npc-drops:generated', { player: owner, npc: target, drops });
    NpcDrops.__internals.placeDrops(owner, drops, target.getLocation());
    return Registry.read(loot.pop(), core)?.category;
  };
  const first = monster(), second = monster(2), third = monster(3), unlucky = monster(4);
  const finish = (target, before, after) => {
    before();
    target.setHitpoints(10);
    const method = core.CombatFactory.MELEE_COMBAT;
    const event = { attacker: wearer, target, method };
    PluginManager.emitCustomEvent('combat:attack-started', event);
    normalHit(wearer, target, method, 5);
    normalHit(wearer, target, method, 5);
    PluginManager.emitCustomEvent('combat:attack-finished', event);
    after();
    advance(2);
    assert.equal(target.getHitpoints(), 0);
  };
  const lodestar = () => equipUnique(wearer, I.RUNE_PLATEBODY, 'lodestar');
  const plain = () => wear(wearer, new core.Item(I.RUNE_PLATEBODY));
  finish(first, lodestar, plain);
  t.mock.method(Math, 'random', () => 0.022);
  assert.equal(dropCategory(first, wearer), 'rare', '2% becomes 2.4% with Lodestar at launch');
  assert.equal(dropCategory(first, wearer), 'magic', 'loot from a later event cannot reuse the killing hit');
  finish(second, plain, lodestar);
  assert.equal(dropCategory(second, wearer), 'magic', 'putting Lodestar on for impact cannot add Rare Find');
  finish(third, lodestar, plain);
  assert.equal(dropCategory(third, other), 'magic', 'a different loot owner receives the ordinary odds');
  finish(unlucky, () => equipAffixes(wearer, I.RUNE_PLATEBODY, null, 'of-misfortune'), plain);
  t.mock.method(Math, 'random', () => 0.017);
  assert.equal(dropCategory(unlucky, wearer), 'magic', '2% becomes 1.5% with Misfortune');
});
