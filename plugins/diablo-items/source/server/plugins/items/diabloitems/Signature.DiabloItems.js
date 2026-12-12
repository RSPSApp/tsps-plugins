const Registry = require('./Registry.DiabloItems');
const Combat = require('./Combat.DiabloItems');
const Cues = require('./Cues.DiabloItems');

// The cache's NPC boss log param also identifies bosses in the public world.
const NPC_BOSS_PARAM = 1361;
const attackScopes = new WeakMap();
const playerStates = new WeakMap();

function stateOf(player) {
  let state = playerStates.get(player);
  if (!state) {
    state = { cooldowns: new Map(), last: null, reprisal: null };
    playerStates.set(player, state);
  }
  return state;
}

function wieldedMechanic(core, player) {
  const weapon = player.getEquipment().get(core.Equipment.WEAPON_SLOT);
  const id = weapon?.getId();
  if (!(id > 0) || core.Barrows?.isBroken(id) || core.CrystalBow?.isEmptyCrystalBow(id)) return null;
  const variant = Registry.read(weapon, core);
  if (!variant || core.PluginManager.emitCanUseItem(player, id, 'bonus', undefined, weapon) === false) return null;
  if (variant.unique) {
    const definition = Registry.UNIQUES.get(variant.unique.id);
    return definition?.mechanic?.id ? { mechanic: definition.mechanic, style: definition.families[0], variant } : null;
  }
  if (!variant.setPiece || !Registry.SETS.get(variant.setPiece.setId)?.bonuses.some(bonus => bonus.mechanic?.id)) return null;
  const set = Combat.aggregate(player, core).activeSets.find(entry => entry.definition.id === variant.setPiece.setId);
  const mechanic = set?.bonuses.find(bonus => bonus.mechanic?.id)?.mechanic;
  return mechanic ? { mechanic, style: set.definition.style, variant } : null;
}

function startAttack(core, { attacker, target, method }) {
  if (!attacker.isPlayer()) return;
  const player = attacker.getAsPlayer();
  attackScopes.delete(player);
  const previous = playerStates.get(player)?.last;
  if (previous) playerStates.get(player).last = null;
  if (!target?.isNpc() || player.isSpecialActivated() || player.getDueling().inDuel()) return;
  const selection = wieldedMechanic(core, player);
  const combatType = method.type();
  if (!selection || combatType !== core.CombatType[selection.style.toUpperCase()]) return;
  const { mechanic, variant } = selection;
  const tick = core.World.getProcessCycle();
  attackScopes.set(player, {
    player, target, method, combatType, mechanic, item: variant.instanceId, tick,
    state: stateOf(player),
    previous: previous?.target === target && previous.item === variant.instanceId
      && tick - previous.tick <= mechanic.streakWindow ? previous : null,
    distance: mechanic.id === 'snowpiercer' ? core.CombatPosition.edgeDistance(player, target) : 0,
    location: mechanic.id === 'wayfinders-shot' ? player.getLocation().clone() : null,
    queued: false,
  });
}

function finishAttack({ attacker }) {
  if (attacker.isPlayer()) attackScopes.delete(attacker.getAsPlayer());
}

function scopeFor(attacker, target, type) {
  const scope = attackScopes.get(attacker);
  return scope && scope.target === target && scope.combatType === type && !scope.queued ? scope : null;
}

function cooldownReady(state, mechanic, tick) {
  return tick >= (state.cooldowns.get(mechanic.id) ?? 0);
}

function startCooldown(state, mechanic, tick) {
  state.cooldowns.set(mechanic.id, tick + mechanic.cooldownTicks);
}

function spendRun(player, percent) {
  if (player.getRunEnergy() < percent) return false;
  player.setRunEnergy(player.getRunEnergy() - percent);
  player.getPacketSender().sendRunEnergy();
  return true;
}

function spendSkill(player, skill, amount, minimum = 0) {
  const skills = player.getSkillManager();
  if (skills.getCurrentLevel(skill) < minimum + amount) return false;
  skills.decreaseCurrentLevel(skill, amount, minimum);
  return true;
}

function canSpendPrayer(core, player, amount) {
  return player.getSkillManager().getCurrentLevel(core.Skill.PRAYER) >= amount;
}

function remember(scope, detail) {
  scope.state.last = { target: scope.target, item: scope.item, tick: scope.tick, ...detail };
}

function accuracyRolled(core, event) {
  const scope = scopeFor(event.attacker, event.target, event.combatType);
  if (scope?.mechanic.id !== 'eagles-debt' || scope.checkedAccuracy) return;
  scope.checkedAccuracy = true;
  if (event.accurate || event.attack <= 0) return;
  if (scope.previous?.missed && spendRun(scope.player, scope.mechanic.runCost)) {
    event.accurate = core.Misc.randomInclusive(0, event.attack) > core.Misc.randomInclusive(0, event.defence);
    Cues.graphic(core, scope.player, 'save-ammo');
  } else {
    remember(scope, { missed: true });
  }
}

function hitRolled(core, event) {
  const scope = scopeFor(event.attacker, event.target, event.combatType);
  if (!scope || scope.rolled) return;
  scope.rolled = true;
  const { mechanic, player, state, tick } = scope;
  if (mechanic.id === 'ibans-testament') {
    const boosted = Math.min(Math.floor(event.maximum * mechanic.minimumPercent / 100), event.damage + mechanic.damageCap);
    if (boosted > event.damage && spendSkill(player, core.Skill.MAGIC, mechanic.magicCost, 1)) {
      Cues.addBonus(event, boosted - event.damage, 'repentance');
    }
  }
  if (mechanic.id === 'bloodglass' && event.damage >= 2
    && player.getHitpoints() < player.getSkillManager().getMaxLevel(core.Skill.HITPOINTS)
    && spendSkill(player, core.Skill.PRAYER, mechanic.prayerCost)) {
    event.damage = Math.floor(event.damage / 2);
    event.diabloDamageRider = true;
    scope.bloodglass = true;
  }
  if (mechanic.id === 'bloodwake' && cooldownReady(state, mechanic, tick)) {
    const boost = Math.min(mechanic.damageCap, Math.floor(event.damage * mechanic.boostPercent / 100));
    if (boost <= 0) return;
    Cues.addBonus(event, boost, 'bloodwake');
    scope.bloodwake = true;
    startCooldown(state, mechanic, tick);
  }
  if (mechanic.id === 'crucible-reprisal' && event.maximum > 0 && cooldownReady(state, mechanic, tick)) {
    const stored = state.reprisal;
    if (stored?.target !== scope.target || stored.item !== scope.item || stored.expires < tick) return;
    Cues.addBonus(event, stored.damage, 'execution');
    state.reprisal = null;
    startCooldown(state, mechanic, tick);
  }
}

function supplementalTarget(core, target) {
  if (!target?.isNpc() || target.getPrivateArea() != null || !target.getCurrentDefinition()?.isAttackable()) return false;
  const id = target.getId();
  return !Number.isInteger(core.CacheDefinitions.getNpc(id)?.params?.get(NPC_BOSS_PARAM));
}

function livePlayer(player) {
  return player.isRegistered() && player.getHitpoints() > 0 && !player.isDyingReturn();
}

function queueExtra(core, scope, target, taken) {
  const { player, method, mechanic } = scope;
  const damage = Math.min(mechanic.damageCap, Math.floor(taken * mechanic.echoPercent / 100));
  if (damage <= 0 || target.getHitpoints() <= 0 || target.isUntargetable() || target.isNeedsPlacement()
    || !core.CombatFactory.validTarget(player, target) || !supplementalTarget(core, target)
    || core.CombatFactory.canAttackByPolicy(player, target, method) !== core.CanAttackResponse.CAN_ATTACK) return false;
  const extra = new core.PendingHit(player, target, method, { derivedDamage: true, damage, delay: 1 });
  for (const splat of extra.getHits()) Cues.markWhenLanded(splat, 'follow-up');
  core.CombatFactory.addPendingHit(extra);
  return true;
}

function comboEcho(core, scope, damage) {
  const { mechanic, previous } = scope;
  damage.onApplied(taken => {
    if (taken <= 0) return;
    const streak = (previous?.streak ?? 0) + 1;
    if (streak < mechanic.streakSize) remember(scope, { streak });
    else payForEcho(core, scope, taken);
  });
}

function payForEcho(core, scope, taken) {
  const {player, target, mechanic, state} = scope;
  const tick = core.World.getProcessCycle();
  if (!livePlayer(player) || !cooldownReady(state, mechanic, tick) || !canSpendPrayer(core, player, mechanic.prayerCost)
    || !queueExtra(core, scope, target, taken)) return;
  spendSkill(player, core.Skill.PRAYER, mechanic.prayerCost);
  if (mechanic.cooldownTicks) startCooldown(state, mechanic, tick);
  Cues.graphic(core, player, 'prayer');
}

function closestBounce(core, scope) {
  const { player, target, method, mechanic } = scope;
  if (!core.CombatFactory.areaAttackSpreads(player, target)) return null;
  let chosen = null;
  let nearest = Infinity;
  for (const other of player.getLocalNpcs().values()) {
    if (!supplementalTarget(core, other) || !core.CombatFactory.canAttackSecondaryTarget(player, target, other, mechanic.radius)
      || !core.CombatRange.canReach(player, method, other)) continue;
    const distance = core.CombatPosition.edgeDistance(target, other);
    if (distance >= nearest) continue;
    chosen = other;
    nearest = distance;
  }
  return chosen;
}

function ricochet(core, scope, hit, damage) {
  const { player, target, mechanic } = scope;
  if ((core.WeaponProfiles.ranged(player)?.ammoRequired ?? 1) !== 1 || !core.Ammunition.firesFromAmmoSlot(player)) return;
  const equipment = player.getEquipment();
  const slot = core.Equipment.AMMUNITION_SLOT;
  const ammo = equipment.get(slot);
  const fired = hit.getFiredRangedShot()?.projectile;
  if (!fired || ammo?.getId() !== fired.getId() || ammo.getAmount() <= mechanic.extraArrows) return;
  const bounce = closestBounce(core, scope);
  if (!bounce) return;
  const projectile = core.Ammunition.getForItem(fired.getId())?.getProjectileId();
  // The ordinary arrow still goes through native recovery; the three extra arrows are destroyed here.
  equipment.deleteAtSlot(slot, mechanic.extraArrows);
  damage.onApplied(taken => {
    if (taken > 0 && core.CombatFactory.areaAttackSpreads(player, target)
      && core.CombatFactory.canAttackSecondaryTarget(player, target, bounce, mechanic.radius)
      && queueExtra(core, scope, bounce, taken) && projectile >= 0) {
      core.Projectile.createProjectile(target, bounce, projectile, 0, 30, 40, 36).sendProjectile();
    }
  });
}

function bindDistant(core, scope, damage) {
  const { mechanic, target, player, state, distance } = scope;
  if (distance < mechanic.range || !cooldownReady(state, mechanic, scope.tick)) return;
  damage.onApplied(taken => {
    const tick = core.World.getProcessCycle();
    if (taken <= 0 || !livePlayer(player) || target.getHitpoints() <= 0
      || !cooldownReady(state, mechanic, tick) || !canSpendPrayer(core, player, mechanic.prayerCost)) return;
    const timers = target.getTimers();
    if (timers.has(core.TimerKey.FREEZE)) return;
    core.CombatFactory.freezeTicks(target, mechanic.bindTicks, null, player, 'signature-snowpiercer');
    if (!timers.has(core.TimerKey.FREEZE)) return;
    spendSkill(player, core.Skill.PRAYER, mechanic.prayerCost);
    Cues.graphic(core, target, 'bind');
    startCooldown(state, mechanic, tick);
  });
}

function circleShot(core, scope, damage) {
  const { player, target, location, previous, mechanic, state, tick } = scope;
  remember(scope, { location });
  if (!previous?.location || location.getZ() !== previous.location.getZ()
    || location.getDistance(previous.location) < mechanic.distance
    || !supplementalTarget(core, target) || !cooldownReady(state, mechanic, tick)) return;
  damage.onApplied(taken => {
    const appliedTick = core.World.getProcessCycle();
    if (!livePlayer(player) || player.getRunEnergy() < mechanic.runCost || !cooldownReady(state, mechanic, appliedTick)
      || !queueExtra(core, scope, target, taken)) return;
    spendRun(player, mechanic.runCost);
    Cues.graphic(core, player, 'save-ammo');
    startCooldown(state, mechanic, appliedTick);
  });
}

function convertSpell(core, scope, hit, damage) {
  const { player, mechanic, previous } = scope;
  const spell = hit.getSpell();
  const id = spell?.spellId();
  const book = spell?.getSpellbook();
  if (!(id >= 0) || !book) return;
  remember(scope, { id, book });
  const skills = player.getSkillManager();
  if (!previous || (id === previous.id && book === previous.book) || damage.getDamage() < mechanic.damagePerPrayer) return;
  damage.onApplied(taken => {
    const maximum = skills.getMaxLevel(core.Skill.PRAYER);
    const missing = maximum - skills.getCurrentLevel(core.Skill.PRAYER);
    const prayer = Math.min(missing, mechanic.prayerCap, Math.floor(taken / mechanic.damagePerPrayer));
    if (prayer <= 0 || !livePlayer(player) || player.getRunEnergy() < mechanic.runCost
      || !spendSkill(player, core.Skill.MAGIC, mechanic.magicCost, 1)) return;
    spendRun(player, mechanic.runCost);
    skills.increaseCurrentLevel(core.Skill.PRAYER, prayer, maximum);
    Cues.graphic(core, player, 'prayer');
  });
}

function hitQueued(core, { player, target, hit }) {
  const scope = scopeFor(player, target, hit.getCombatType());
  if (!scope || scope.method !== hit.getCombatMethod() || !hit.isAccurate()) return;
  const damage = hit.getHits().find(part => part.getDamage() > 0 && !part.getOrigin() && !part.isReflected());
  if (!damage) return;
  scope.queued = true;
  const { mechanic } = scope;
  switch (mechanic.id) {
    case 'bloodwake':
      if (scope.bloodwake) damage.onApplied(taken => {
        if (taken > 0 && livePlayer(player)) {
          const recoil = new core.HitDamage(Math.ceil(taken / 2), core.HitMask.RED)
            .markReflected().setOrigin('recoil').setSource(player);
          Cues.splat(recoil, 'bloodwake');
          player.getCombat().getHitQueue().addPendingDamage([recoil]);
        }
      });
      break;
    case 'furnace-gavel': comboEcho(core, scope, damage); break;
    case 'stormpin': ricochet(core, scope, hit, damage); break;
    case 'snowpiercer': bindDistant(core, scope, damage); break;
    case 'bloodglass':
      if (scope.bloodglass) damage.onApplied(taken => {
        if (taken > 0 && livePlayer(player)) {
          player.heal(Math.min(taken, mechanic.healCap));
          Cues.graphic(core, player, 'reap');
        }
      });
      break;
    case 'tzhaar-echo': damage.onApplied(payForEcho.bind(null, core, scope)); break;
    case 'wayfinders-shot': circleShot(core, scope, damage); break;
    case 'ourania-conversion': convertSpell(core, scope, hit, damage); break;
  }
}

function pitkeeper(core, entity, damage, { attacker } = {}) {
  if (!entity?.isPlayer() || !attacker?.isNpc() || damage.getOrigin() || damage.isReflected() || damage.getDamage() <= 0) return;
  const player = entity.getAsPlayer();
  const mechanic = wieldedMechanic(core, player)?.mechanic;
  if (mechanic?.id !== 'pitkeepers-debt' || damage.getDamage() < mechanic.absorb) return;
  const state = stateOf(player);
  const tick = core.World.getProcessCycle();
  if (!cooldownReady(state, mechanic, tick) || !spendSkill(player, core.Skill.PRAYER, mechanic.prayerCost)) return;
  damage.setDamage(damage.getDamage() - mechanic.absorb);
  Cues.graphic(core, player, 'wards');
  startCooldown(state, mechanic, tick);
}

function takeDamage(core, { target, hit }) {
  const source = hit.getSource();
  if (!target?.isPlayer() || !source?.isNpc() || hit.getOrigin() || hit.isReflected()) return;
  const player = target.getAsPlayer();
  if (!livePlayer(player)) return;
  const selection = wieldedMechanic(core, player);
  if (selection?.mechanic.id !== 'crucible-reprisal') return;
  const { mechanic, variant } = selection;
  const damage = Math.min(mechanic.damageCap, Math.floor(hit.getHealthLost() * mechanic.echoPercent / 100));
  if (damage <= 0) return;
  stateOf(player).reprisal = { target: source, item: variant.instanceId, damage, expires: core.World.getProcessCycle() + mechanic.storedTicks };
  Cues.graphic(core, player, 'wards');
}

function logout({ player }) {
  attackScopes.delete(player);
  playerStates.delete(player);
}

module.exports = function register(api) {
  api.onCustomEvent('combat:attack-started', startAttack.bind(null, api.core));
  api.onCustomEvent('combat:attack-finished', finishAttack);
  api.onCustomEvent('combat:accuracy-rolled', accuracyRolled.bind(null, api.core));
  api.onCustomEvent('combat:hit-rolled', hitRolled.bind(null, api.core));
  api.onCustomEvent('combat:hit-queued', hitQueued.bind(null, api.core));
  api.onCustomEvent('combat:damage-applied', takeDamage.bind(null, api.core));
  api.registerIncomingDamageModifier(pitkeeper.bind(null, api.core));
  api.onPlayerLogout(logout);
};
