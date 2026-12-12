const R = require('./Registry.DiabloItems');
const Combat = require('./Combat.DiabloItems');
const Cues = require('./Cues.DiabloItems');

const NPC_BOSS_PARAM = 1361;
const SPECIAL_REAP_AVAILABLE_AT = 'diablo-items:special-reap-available-at';
const TICK_MS = 600;
const attacks = new WeakMap();
const cooldowns = new WeakMap();
const banes = { demon: 'isDemon', undead: 'isUndead' };
const PASSIVE_KINDS = new Set(['thorns','preserve-ammo','preserve-runes','poison-resist','bind-resist','brittle']);
const DAMAGE_KINDS = new Set(['crushing-blow','bane','execution','critical','repentance']);

function keyOf(mechanic) {
  if (mechanic.kind === 'price') return 'price:' + mechanic.cost.resource;
  if (mechanic.kind === 'reap') return 'reap:' + mechanic.resource;
  if (mechanic.kind === 'poison' && mechanic.curse) return 'self-poison';
  if (mechanic.kind === 'bind-resist' && mechanic.curse) return 'bind-vulnerability';
  return mechanic.kind;
}

function activeMechanics(core, worn, combatType) {
  const choices = new Map();
  function add(mechanic) {
    if (!mechanic?.kind) return;
    const key = keyOf(mechanic) + ':' + (mechanic.attribute ?? '')
      + ':' + (mechanic.on ?? '');
    const prior = choices.get(key);
    if (!prior || (mechanic.rank ?? 1) > (prior.rank ?? 1)) choices.set(key, mechanic);
  }
  for (const {item, variant, slot} of worn.items) {
    if (combatType !== undefined && slot === core.Equipment.WEAPON_SLOT
      && core.CombatType[R.familyOf(item, core)?.toUpperCase()] !== combatType) continue;
    R.mechanicsOf(variant).forEach(add);
  }
  for (const {definition, bonuses} of worn.activeSets) {
    if (combatType !== undefined && core.CombatType[definition.style.toUpperCase()] !== combatType) continue;
    for (const bonus of bonuses) add(bonus.mechanic);
  }
  return choices.values();
}

function ready(player, mechanic, tick) {
  return tick >= (cooldowns.get(player)?.get(keyOf(mechanic)) ?? 0);
}

function delay(player, mechanic, tick) {
  if (!mechanic.cooldownTicks) return;
  let state = cooldowns.get(player);
  if (!state) cooldowns.set(player, state = new Map());
  state.set(keyOf(mechanic), tick + mechanic.cooldownTicks);
}

function live(player) {
  return player.isRegistered() && player.getHitpoints() > 0 && !player.isDyingReturn();
}

function resource(core, player, cost) {
  if (cost.resource === 'hitpoints') return Math.max(0, player.getHitpoints() - 1);
  if (cost.resource === 'run') return player.getRunEnergy();
  return player.getSkillManager().getCurrentLevel(core.Skill.PRAYER);
}

function pay(core, player, cost) {
  const amount = Math.min(cost.amount, resource(core, player, cost));
  if (amount <= 0) return false;
  if (cost.resource === 'hitpoints') {
    const damage = player.decrementHealth(Cues.splat(
      new core.HitDamage(amount, core.HitMask.RED).setOrigin('recoil').setSource(player), 'bloodwake'));
    if (damage.getHealthLost() > 0) player.addTickHit(damage);
    return damage.getHealthLost() >= amount;
  } else if (cost.resource === 'run') {
    player.setRunEnergy(player.getRunEnergy() - amount);
    player.getPacketSender().sendRunEnergy();
  } else {
    player.getSkillManager().decreaseCurrentLevel(core.Skill.PRAYER, amount, 0);
  }
  return true;
}

function attackStarted(core, {attacker, target, method}) {
  if (!attacker.isPlayer()) return;
  const player = attacker.getAsPlayer();
  attacks.delete(player);
  if (!target?.isNpc() || player.isSpecialActivated() || player.getDueling().inDuel()) return;
  const combatType = method.type();
  const worn = Combat.aggregate(player, core);
  const mechanics = [...activeMechanics(core, worn, combatType)].filter(mechanic => !PASSIVE_KINDS.has(mechanic.kind));
  const rareFind = worn.special['rare-find-percent'] ?? 0;
  if (mechanics.length || rareFind) {
    attacks.set(player, {player, target, method, combatType, mechanics, rareFind,
      accuracyChecked: false, rolled: false, queued: false, landed: false});
  }
}

function attackFinished({attacker}) {
  if (attacker.isPlayer()) attacks.delete(attacker.getAsPlayer());
}

function checkMisfire(core, event) {
  const scope = attacks.get(event.attacker);
  if (!scope || scope.target !== event.target || scope.combatType !== event.combatType || scope.accuracyChecked) return;
  scope.accuracyChecked = true;
  const curse = scope.mechanics.find(mechanic => mechanic.kind === 'misfire');
  if (curse && event.accurate && Math.random() * 100 < curse.chance) {
    event.accurate = false;
    Cues.graphic(core, scope.player, 'misfire');
  }
}

function addedDamage(core, mechanic, player, target, damage) {
  if (mechanic.kind === 'crushing-blow') {
    // The rider enters the same damage roll as the hit, before its normal mitigation.
    return Math.min(mechanic.cap, Math.floor(target.getHitpoints() * mechanic.percent / 100));
  }
  if (mechanic.kind === 'bane' && !target.getCurrentDefinition()?.[banes[mechanic.attribute]]?.()) return 0;
  if (mechanic.kind === 'execution' && target.getHitpoints() * 100 > target.getMaxHitpoints() * mechanic.threshold) return 0;
  if (mechanic.kind === 'repentance'
    && player.getHitpoints() * 100 > player.getSkillManager().getMaxLevel(core.Skill.HITPOINTS) * mechanic.threshold) return 0;
  return Math.min(mechanic.cap, Combat.stochastic(damage * mechanic.percent / 100));
}

function hitRolled(core, event) {
  const scope = attacks.get(event.attacker);
  if (!scope || scope.target !== event.target || scope.combatType !== event.combatType || scope.rolled || scope.queued) return;
  scope.rolled = true;
  if (event.diabloDamageRider || event.damage <= 0 || event.maximum <= 0) return;
  const {player, target} = scope;
  const tick = core.World.getProcessCycle();
  let strongest;
  let extra = 0;
  for (const mechanic of scope.mechanics) {
    if (!DAMAGE_KINDS.has(mechanic.kind) || !ready(player, mechanic, tick)
      || mechanic.cost && resource(core, player, mechanic.cost) < mechanic.cost.amount) continue;
    const bonus = addedDamage(core, mechanic, player, target, event.damage);
    if (bonus <= extra || (mechanic.chance != null && Math.random() * 100 >= mechanic.chance)) continue;
    strongest = mechanic;
    extra = bonus;
  }
  if (!strongest) return;
  if (strongest.cost && !pay(core, player, strongest.cost)) return;
  Cues.addBonus(event, extra, strongest.kind);
  delay(player, strongest, tick);
}

function reap(core, player, mechanic) {
  if (mechanic.resource === 'hitpoints') {
    const missing = player.getSkillManager().getMaxLevel(core.Skill.HITPOINTS) - player.getHitpoints();
    if (missing <= 0) return false;
    player.heal(Math.min(missing, mechanic.amount));
  } else if (mechanic.resource === 'special') {
    const now = Date.now();
    if (player.getSpecialPercentage() >= 100 || now < (player.getAttribute(SPECIAL_REAP_AVAILABLE_AT) ?? 0)) return false;
    player.incrementSpecialPercentage(mechanic.amount);
    core.CombatSpecial.updateBar(player);
    player.setAttribute(SPECIAL_REAP_AVAILABLE_AT, now + mechanic.cooldownTicks * TICK_MS);
  } else {
    const skills = player.getSkillManager();
    const maximum = skills.getMaxLevel(core.Skill.PRAYER);
    if (skills.getCurrentLevel(core.Skill.PRAYER) >= maximum) return false;
    skills.increaseCurrentLevel(core.Skill.PRAYER, mechanic.amount, maximum);
  }
  Cues.graphic(core, player, mechanic.resource === 'hitpoints' ? 'reap' : 'prayer');
  return true;
}

function ordinaryMonster(core, npc) {
  return npc.getPrivateArea() == null
    && !Number.isInteger(core.CacheDefinitions.getNpc(npc.getId())?.params?.get(NPC_BOSS_PARAM));
}

function poison(core, target, mechanic) {
  const before = target.getPoisonDamage();
  if (before >= mechanic.severity || target.isVenomed()) return false;
  core.CombatFactory.poisonEntity(target, mechanic.severity);
  return target.getPoisonDamage() > before;
}

function drainStat(core, player, target, mechanic, skill) {
  if (!ordinaryMonster(core, target) || mechanic.cost && resource(core, player, mechanic.cost) < mechanic.cost.amount) return false;
  const base = target.getMaxLevel(skill);
  const previous = target.getCurrentLevel(skill);
  const floor = base - Math.min(mechanic.cap, Math.floor(base * mechanic.percent / 100));
  if (previous <= floor) return false;
  target.setCurrentLevels(skill, floor);
  if (target.getCurrentLevel(skill) >= previous) return false;
  if (mechanic.cost) pay(core, player, mechanic.cost);
  Cues.graphic(core, target, mechanic.kind);
  return true;
}

function bind(core, player, target, mechanic) {
  if (!ordinaryMonster(core, target) || target.getTimers().has(core.TimerKey.FREEZE)) return false;
  core.CombatFactory.freezeTicks(target, mechanic.ticks, null, player, 'diablo-items:binding-hit');
  if (!target.getTimers().has(core.TimerKey.FREEZE)) return false;
  Cues.graphic(core, target, 'bind');
  return true;
}

function landed(api, scope, taken) {
  const {player, target, mechanics} = scope;
  if (taken <= 0 || !live(player)) return;
  const core = api.core;
  const tick = core.World.getProcessCycle();
  const killed = target.getHitpoints() <= 0;
  const first = !scope.landed;
  if (!first && !killed) return;
  scope.landed = true;
  if (killed && scope.rareFind) {
    const hit = target.getCombat().getHitQueue().getLastAppliedHit();
    if (hit) api.emitCustomEvent('diablo-items:killing-hit', {hit, player, rareFind: scope.rareFind});
  }
  for (const mechanic of mechanics) {
    const killOnly = mechanic.kind === 'reap' || (mechanic.kind === 'price' && mechanic.on === 'kill');
    if (!(killOnly ? killed : first)) continue;
    if (!ready(player, mechanic, tick)) continue;
    let applied = false;
    if (mechanic.kind === 'price') {
      if (Math.random() * 100 >= mechanic.chance) continue;
      applied = pay(core, player, mechanic.cost);
      if (applied && mechanic.cost.resource !== 'hitpoints') Cues.graphic(core, player, 'prayer');
    } else if (mechanic.kind === 'reap' && target.getMaxHitpoints() >= mechanic.minimumTargetHp
      && (mechanic.resource !== 'special' || ordinaryMonster(core, target))) {
      applied = reap(core, player, mechanic);
    } else if (mechanic.kind === 'burn' && !killed && Math.random() * 100 < mechanic.chance) {
      const burn = {attacker: player, target, damage: mechanic.damage, severity: 'normal', applied: false};
      api.emitCustomEvent('combat:burn', burn);
      applied = burn.applied;
    } else if (mechanic.kind === 'poison' && (mechanic.curse || !killed) && Math.random() * 100 < mechanic.chance) {
      applied = poison(core, mechanic.curse ? player : target, mechanic);
    } else if ((mechanic.kind === 'sunder' || mechanic.kind === 'weaken') && !killed
      && Math.random() * 100 < mechanic.chance) {
      const skill = mechanic.kind === 'sunder' ? core.Skill.DEFENCE : core.Skill.ATTACK;
      applied = drainStat(core, player, target, mechanic, skill);
    } else if (mechanic.kind === 'bind' && !killed && Math.random() * 100 < mechanic.chance) {
      applied = bind(core, player, target, mechanic);
    }
    if (applied) delay(player, mechanic, tick);
  }
}

function hitQueued(api, {player, target, hit}) {
  const scope = attacks.get(player);
  if (!scope || scope.target !== target || scope.method !== hit.getCombatMethod()) return;
  scope.queued = true;
  if (!hit.isAccurate()) return;
  for (const damage of hit.getHits()) {
    if (damage.getDamage() <= 0 || damage.getOrigin() || damage.isReflected()) continue;
    damage.onApplied(landed.bind(null, api, scope));
  }
}

function damageApplied(core, {target, hit}) {
  const source = hit.getSource();
  if (!target?.isPlayer() || !source?.isNpc() || hit.getOrigin() || hit.isReflected()) return;
  const player = target.getAsPlayer();
  if (!live(player) || !ordinaryMonster(core,source)) return;
  const mechanic = wornMechanic(core,player,'thorns');
  if (!mechanic) return;
  const tick = core.World.getProcessCycle();
  if (!ready(player, mechanic, tick) || !core.CombatFactory.validTarget(player, source)) return;
  const recoil = Math.min(mechanic.cap, Combat.stochastic(hit.getHealthLost() * mechanic.percent / 100), source.getHitpoints());
  if (recoil <= 0) return;
  source.getCombat().getHitQueue().addPendingDamage([
    Cues.splat(new core.HitDamage(recoil, core.HitMask.RED).markReflected().setOrigin('recoil').setSource(player), 'thorns'),
  ]);
  delay(player, mechanic, tick);
}

function wornMechanic(core,player,kind,combatType) {
  return [...activeMechanics(core,Combat.aggregate(player,core),combatType)].find(entry=>entry.kind===kind);
}

function preserveAmmo(core,event) {
  if (event.saved || !core.Ammunition.firesFromAmmoSlot(event.player)) return;
  const mechanic=wornMechanic(core,event.player,'preserve-ammo',core.CombatType.RANGED);
  if (mechanic && Math.random()*100<mechanic.chance) {
    event.saved = true;
    Cues.graphic(core, event.player, 'save-ammo');
  }
}

function preserveRunes(core,event) {
  if (event.saved || !event.offensive) return;
  const mechanic=wornMechanic(core,event.player,'preserve-runes',core.CombatType.MAGIC);
  if (mechanic && Math.random()*100<mechanic.chance) {
    event.saved = true;
    Cues.graphic(core, event.player, 'save-runes');
  }
}

function resistPoison(core,event) {
  if (event.allow===false || event.kind!=='poison' || !event.target?.isPlayer()) return;
  const mechanic=wornMechanic(core,event.target.getAsPlayer(),'poison-resist');
  if (mechanic && Math.random()*100<mechanic.chance) {
    event.allow = false;
    Cues.graphic(core, event.target, 'wards');
  }
}

function duration(core, event) {
  if (!event.target?.isPlayer() || !event.source?.isNpc() || event.ticks <= 0) return;
  const player = event.target.getAsPlayer();
  const mechanics = activeMechanics(core, Combat.aggregate(player, core));
  const percent = [...mechanics].filter(mechanic => mechanic.kind === 'bind-resist')
    .reduce((total, mechanic) => total + mechanic.percent, 0);
  if (!percent) return;
  const ticks = Math.max(1, Math.round(event.ticks * (1 - percent / 100)));
  if (ticks === Math.floor(event.ticks)) return;
  event.ticks = ticks;
  Cues.graphic(core, player, percent > 0 ? 'wards' : 'bind');
}

function brittle(core, target, hit, {attacker} = {}) {
  if (!target?.isPlayer() || !attacker?.isNpc() || hit.getOrigin() || hit.isReflected()) return;
  const player = target.getAsPlayer();
  const mechanic = wornMechanic(core, player, 'brittle');
  const tick = core.World.getProcessCycle();
  if (!mechanic || !ready(player, mechanic, tick)) return;
  const bonus = Math.min(mechanic.cap, Math.floor(hit.getDamage() * mechanic.percent / 100));
  if (bonus <= 0 || Math.random() * 100 >= mechanic.chance) return;
  hit.incrementDamage(bonus);
  hit.setBonusHitsplat(Cues.bonusHitsplat('brittle', bonus));
  delay(player, mechanic, tick);
}

function logout({player}) {
  attacks.delete(player);
  cooldowns.delete(player);
}

module.exports = function attach(api) {
  api.persistAttribute(SPECIAL_REAP_AVAILABLE_AT, 0);
  api.onCustomEvent('combat:attack-started', attackStarted.bind(null, api.core));
  api.onCustomEvent('combat:attack-finished', attackFinished);
  api.onCustomEvent('combat:accuracy-rolled', checkMisfire.bind(null, api.core));
  api.onCustomEvent('combat:hit-rolled', hitRolled.bind(null, api.core));
  api.onCustomEvent('combat:hit-queued', hitQueued.bind(null, api));
  api.onCustomEvent('combat:damage-applied', damageApplied.bind(null, api.core));
  api.onCustomEvent('combat:ammo-saving', preserveAmmo.bind(null,api.core));
  api.onCustomEvent('magic:rune-saving', preserveRunes.bind(null,api.core));
  api.onCustomEvent('combat:status-apply', resistPoison.bind(null,api.core));
  api.onCustomEvent('combat:freeze-duration', duration.bind(null, api.core));
  api.registerIncomingDamageModifier(brittle.bind(null, api.core));
  api.onPlayerLogout(logout);
};
