const Registry = require('./Registry.DiabloItems');
const Combat = require('./Combat.DiabloItems');

const BOSS_LOG_PARAM = 1361;
const GRAPHIC_SLOT = 59;
const STAGGER_STARS = 348;
const FUMBLE_SPLASH = 85;
const HEARTH_FLARE = 321;
const WASTING_SWIRL = 175;
const MAX_EXTENDED_REACH = 9;
const nextBellByPlayer = new WeakMap();
const nextBellByMonster = new WeakMap();

function publicPlayer(core, player) {
  const combat = player.getCombat();
  return player.isRegistered() && player.getHitpoints() > 0 && !player.isDyingReturn()
    && !player.getDueling().inDuel() && player.getPrivateArea() == null && !core.Wilderness.isIn(player)
    && !combat.getTarget()?.isPlayer() && !combat.getAttacker()?.isPlayer();
}

function publicMonster(core, player, target) {
  if (!target?.isNpc() || !publicPlayer(core, player) || target.getPrivateArea() != null
    || core.Wilderness.isIn(target) || core.CombatPosition.acrossDeck(player, target)
    || target.getOwner() != null || target.isPet()) return false;
  const definition = target.getCurrentDefinition();
  if (!definition?.isAttackable()) return false;
  const baseId = target.getId();
  const currentId = definition.getId();
  const isBoss = id => Number.isInteger(core.CacheDefinitions.getNpc(id)?.params?.get(BOSS_LOG_PARAM));
  return !isBoss(baseId) && (currentId === baseId || !isBoss(currentId));
}

function hasWornVariant(player) {
  return player.getEquipment().getItems().some(Registry.hasVariant);
}

function weaponMechanics(core, player, combatType) {
  const slot = core.Equipment.WEAPON_SLOT;
  const candidate = player.getEquipment().get(slot);
  if (!Registry.hasVariant(candidate)
    || core.CombatType[Registry.familyOf(candidate, core)?.toUpperCase()] !== combatType) return [];
  const weapon = Combat.aggregate(player, core).items.find(entry => entry.slot === slot);
  return weapon ? Registry.mechanicsOf(weapon.variant) : [];
}

function cue(core, entity, id, height = core.GraphicHeight.LOW) {
  entity.performGraphicInSlot(GRAPHIC_SLOT, core.Graphic.atHeight(id, height));
}

function reach(core, event) {
  const { attacker, target, combatType, distance } = event;
  if (!attacker?.isPlayer() || !target?.isNpc()
    || (combatType !== core.CombatType.RANGED && combatType !== core.CombatType.MAGIC)) return;
  const player = attacker.getAsPlayer();
  if (player.isSpecialActivated()) return;
  const modifiers = weaponMechanics(core, player, combatType).filter(mechanic => mechanic.kind === 'field-reach');
  if (!modifiers.length || !publicMonster(core, player, target)) return;
  const delta = modifiers.reduce((sum, mechanic) => sum + Math.sign(mechanic.tiles), 0);
  if (delta > 0 && distance < MAX_EXTENDED_REACH) event.distance = distance + 1;
  if (delta < 0) event.distance = Math.max(1, distance - 1);
}

function fumble(core, event) {
  const { attacker, target, combatType } = event;
  if (!attacker?.isPlayer() || !target?.isNpc()) return;
  const player = attacker.getAsPlayer();
  if (player.isSpecialActivated()) return;
  const mechanic = weaponMechanics(core, player, combatType).find(entry => entry.kind === 'field-fumble');
  if (!mechanic || !publicMonster(core, player, target) || Math.random() * 100 >= mechanic.chance) return;
  event.speed++;
  cue(core, player, FUMBLE_SPLASH, core.GraphicHeight.HIGH);
}

function delayMonster(core, player, target, mechanic, taken) {
  if (taken <= 0 || target.getHitpoints() <= 0 || !publicMonster(core, player, target)) return;
  const combat = target.getCombat();
  const delay = combat.getAttackDelay();
  if (combat.getTarget() !== player || delay <= 0) return;
  const tick = core.World.getProcessCycle();
  if (tick < (nextBellByPlayer.get(player) ?? 0) || tick < (nextBellByMonster.get(target) ?? 0)) return;
  const skills = player.getSkillManager();
  if (skills.getCurrentLevel(core.Skill.PRAYER) < mechanic.prayerCost || Math.random() * 100 >= mechanic.chance) return;
  combat.extendAttackDelay(delay + 1);
  skills.decreaseCurrentLevel(core.Skill.PRAYER, mechanic.prayerCost, 0);
  nextBellByPlayer.set(player, tick + mechanic.cooldownTicks);
  nextBellByMonster.set(target, tick + mechanic.cooldownTicks);
  cue(core, target, STAGGER_STARS, core.GraphicHeight.HIGH);
}

function watchLandedHit(core, { player, target, hit }) {
  if (!target?.isNpc() || !hit.isAccurate() || player.isSpecialActivated()) return;
  const mechanic = weaponMechanics(core, player, hit.getCombatType()).find(entry => entry.kind === 'field-stagger');
  if (!mechanic || !publicMonster(core, player, target)) return;
  const damage = hit.getHits().find(entry => entry.getDamage() > 0 && !entry.getOrigin() && !entry.isReflected());
  damage?.onApplied(delayMonster.bind(null, core, player, target, mechanic));
}

function foodHealing(core, event) {
  const { player, heal, hitpointsBefore } = event;
  if (!(heal > 0) || !publicPlayer(core, player) || !hasWornVariant(player)) return;
  const { items } = Combat.aggregate(player, core);
  let increase = 0;
  let decrease = 0;
  for (const { variant } of items) {
    for (const mechanic of Registry.mechanicsOf(variant)) {
      if (mechanic.kind !== 'field-food') continue;
      const amount = Math.min(mechanic.cap, Math.floor(heal * mechanic.percent / 100));
      if (mechanic.curse) decrease = Math.max(decrease, amount);
      else increase = Math.max(increase, amount);
    }
  }

  const current = player.getHitpoints();
  if (current !== hitpointsBefore + heal) return;
  const skills = player.getSkillManager();
  const maximum = skills.getMaxLevel(core.Skill.HITPOINTS);
  const bonus = Math.min(increase, Math.max(0, maximum - current));
  const loss = Math.min(decrease, heal - 1);
  const delta = bonus - loss;
  if (delta === 0) return;
  // Adjust the consumed food's existing heal once. A second heal event could apply
  // generic healing modifiers twice and exceed this affix's two-point cap.
  if (delta > 0) skills.setCurrentLevels(core.Skill.HITPOINTS, current + delta);
  else player.setHitpoints(current + delta);
  const updated = player.getHitpoints();
  if (updated === current) return;
  event.heal = updated - hitpointsBefore;
  cue(core, player, updated > current ? HEARTH_FLARE : WASTING_SWIRL);
}

module.exports = function attach(api) {
  api.onCombatAttackDistance(reach.bind(null, api.core));
  api.onAttackSpeed(fumble.bind(null, api.core));
  api.onCustomEvent('combat:hit-queued', watchLandedHit.bind(null, api.core));
  api.onCustomEvent('food:eaten', foodHealing.bind(null, api.core));
};
