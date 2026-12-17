const Registry = require('./Registry.DiabloItems');
const Combat = require('./Combat.DiabloItems');
const Cues = require('./Cues.DiabloItems');
const Skeletons = require('./Skeletons.DiabloItems');

const ELEMENTS = {
  air: { type: 1, spell: 'WIND_STRIKE' },
  water: { type: 2, spell: 'WATER_STRIKE' },
  earth: { type: 3, spell: 'EARTH_STRIKE' },
  fire: { type: 4, spell: 'FIRE_STRIKE' },
};
const ELEMENTAL = 'elemental-strike';
const REANIMATION = 'raise-skeleton';
const IMPACT_SLOT = 10;
const attacks = new WeakMap();

function attackStarted(core, { attacker, target, method }) {
  if (!attacker.isPlayer()) return;
  const player = attacker.getAsPlayer();
  attacks.delete(player);
  if (!Skeletons.active(player) && !player.getEquipment().getItems().some(Registry.hasVariant)) return;
  if (!target) return;
  const publicMonster = !player.isSpecialActivated() && !player.getDueling().inDuel() && Skeletons.eligible(core, player, target);

  const combatType = method.type();
  const { items, activeSets } = Combat.aggregate(player, core);
  const mechanics = [];
  for (const { item, variant, slot } of items) {
    if (slot === core.Equipment.WEAPON_SLOT
      && core.CombatType[Registry.familyOf(item, core)?.toUpperCase()] !== combatType) continue;
    mechanics.push(...Registry.mechanicsOf(variant));
  }
  for (const { definition, bonuses } of activeSets) {
    if (core.CombatType[definition.style.toUpperCase()] === combatType) {
      for (const bonus of bonuses) if (bonus.mechanic) mechanics.push(bonus.mechanic);
    }
  }
  const element = mechanics.find(mechanic => mechanic.kind === ELEMENTAL);
  let reanimation;
  if (publicMonster) {
    for (const mechanic of mechanics) {
      if (mechanic.kind === REANIMATION && (!reanimation || mechanic.chance > reanimation.chance)) reanimation = mechanic;
    }
  }
  if (element || reanimation || Skeletons.active(player)) {
    attacks.set(player, {
      player, method, combatType, element, reanimation, publicMonster, primary: target,
      nativeAlignment: new WeakSet(), rolled: new WeakSet(), shown: new WeakSet(),
    });
  }
}

function finishAttack({ attacker }) {
  if (attacker.isPlayer()) attacks.delete(attacker.getAsPlayer());
}

function nativeSpellWeakness(core, event) {
  const scope = attacks.get(event.attacker);
  if (!scope?.element || !scope.publicMonster || !event.weakness || !Skeletons.eligible(core, scope.player, event.target)) return;
  const converted = ELEMENTS[scope.element.element];
  if (event.element === converted.type) {
    // A cast that already has the weapon's element keeps its ordinary spell bonuses once.
    scope.nativeAlignment.add(event.target);
  } else {
    // The weapon's element replaces the cast's original weakness matchup.
    event.weakness = { ...event.weakness, percent: 0 };
  }
}

function hitRolled(core, event) {
  const scope = attacks.get(event.attacker);
  const { target } = event;
  if (!scope?.element || !scope.publicMonster || scope.combatType !== event.combatType || scope.rolled.has(target)
    || !Skeletons.eligible(core, scope.player, target)) return;
  scope.rolled.add(target);
  if (event.diabloDamageRider) return;
  if (scope.nativeAlignment.has(target) || event.damage <= 0) return;

  const conversion = scope.element;
  const weakness = target.getCurrentDefinition().getElementalWeakness();
  if (weakness?.type !== ELEMENTS[conversion.element].type) return;
  const percent = Math.min(weakness.percent, conversion.weaknessCap) * conversion.weaknessEffect / 100;
  const extra = Math.min(conversion.cap, Math.floor(event.damage * percent / 100), target.getHitpoints() - event.damage);
  if (extra > 0) Cues.addBonus(event, extra, 'elemental-' + conversion.element);
}

function landed(api, scope, target, taken) {
  if (taken <= 0) return;
  const { core } = api;
  const { player, method, element, reanimation } = scope;
  if (element && !scope.shown.has(target)) {
    scope.shown.add(target);
    const spell = core.CombatSpells[ELEMENTS[element.element].spell];
    target.performGraphicInSlot(IMPACT_SLOT, spell.endGraphic());
  }
  if (!scope.publicMonster || !Skeletons.eligible(core, player, target)) return;
  if (target.getHitpoints() > 0) {
    if (target === scope.primary && player.getCombat().getTarget() === target) {
      scope.engagement = { target, method };
      Skeletons.engage(player, scope.engagement);
    }
  } else if (reanimation) {
    Skeletons.raise(api, player, target, reanimation, scope.engagement);
  }
}

function hitQueued(api, { player, target, hit }) {
  const scope = attacks.get(player);
  if (!scope || scope.method !== hit.getCombatMethod()
    || !hit.isAccurate() || !scope.element && !scope.publicMonster) return;
  for (const damage of hit.getHits()) {
    if (damage.getDamage() <= 0 || damage.getOrigin() || damage.isReflected()) continue;
    damage.onApplied(landed.bind(null, api, scope, target));
  }
}

module.exports = function attach(api) {
  Skeletons.attach(api);
  api.onCustomEvent('combat:attack-started', attackStarted.bind(null, api.core));
  api.onCustomEvent('combat:attack-finished', finishAttack);
  api.onCustomEvent('elemental-spells:weakness', nativeSpellWeakness.bind(null, api.core));
  api.onCustomEvent('combat:hit-rolled', hitRolled.bind(null, api.core));
  api.onCustomEvent('combat:hit-queued', hitQueued.bind(null, api));
};
