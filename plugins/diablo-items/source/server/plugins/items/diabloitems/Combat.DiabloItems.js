const { canRecognize } = require('./Progress.DiabloItems');
const R = require('./Registry.DiabloItems');
const Cues = require('./Cues.DiabloItems');
function wornOut(item, core) {
  const id = item?.getId();
  return core.Barrows?.isBroken(id) || core.CrystalBow?.isEmptyCrystalBow(id)
    || id === core.ItemIdentifiers.BOW_OF_FAERDHINEN_INACTIVE_;
}
const SPECIAL_CAPS = {
  'damage-percent':6, 'lifesteal-bp':200, 'run-restore-percent':50, 'incoming-damage-percent':3,
  'melee-damage-taken-percent':5, 'magic-damage-taken-percent':5, 'ranged-damage-taken-percent':5,
  'run-drain-percent':16, 'prayer-drain-percent':12, 'rare-find-percent':20,
};
function aggregate(player,core) {
  const positive=new Array(14).fill(0),negative=new Array(14).fill(0),special={},specialPositive={},specialNegative={},sets=new Map(),items=[];
  const add=({stat,value})=>{
    const spec=R.STATS[stat]; if (!spec || !Number.isFinite(value)) return;
    if (spec.indices) for (const i of spec.indices) (value<0?negative:positive)[i]+=value;
    else if (stat!=='attack-ticks') {
      const values=value<0?specialNegative:specialPositive;
      values[stat]=(values[stat]??0)+value;
    }
  };
  for (const [slot,item] of player.getEquipment().getItems().entries()) {
    if (!R.hasVariant(item) || item.getAmount()!==1 || item.getId()<=0 || item.getDefinition().isNoted() || wornOut(item,core)
      || item.getDefinition().getEquipmentType().getSlot()!==slot
      || core.PluginManager.emitCanUseItem(player,item.getId(),'bonus')===false) continue;
    const v=R.read(item,core); if (!v) continue;
    items.push({item,variant:v,slot});
    R.effectsOf(v).forEach(add);
    if (v.setPiece) {
      if (!sets.has(v.setPiece.setId)) sets.set(v.setPiece.setId,new Set());
      sets.get(v.setPiece.setId).add(v.setPiece.pieceId);
    }
  }
  const activeSets=[];
  for (const [id,pieces] of sets) {
    const definition=R.SETS.get(id),bonuses=definition.bonuses.filter(b=>pieces.size>=b.pieces);
    bonuses.flatMap(b=>b.effects).forEach(add);
    activeSets.push({definition,count:pieces.size,pieces,bonuses});
  }
  for (const stat of new Set([...Object.keys(specialPositive),...Object.keys(specialNegative)])) {
    const benefit=specialPositive[stat]??0,penalty=specialNegative[stat]??0;
    const cap=SPECIAL_CAPS[stat]??Infinity;
    special[stat]=R.STATS[stat].inverse?Math.max(-cap,penalty)+benefit:Math.min(cap,benefit)+penalty;
  }
  return {bonuses:positive.map((n,i)=>Math.min(n,R.BONUS_CAPS[i])+negative[i]),special,activeSets,items};
}
function speedPackage(player,core,combatType) {
  const weapon=player?.getEquipment?.().getItems()[core.Equipment.WEAPON_SLOT];
  if (wornOut(weapon,core)) return null;
  const v=R.read(weapon,core); if (!v || core.PluginManager.emitCanUseItem(player,weapon.getId(),'bonus')===false) return null;
  const delta=R.effectsOf(v).find(e=>e.stat==='attack-ticks')?.value ?? 0;
  if (![-1,1].includes(delta)) return null;
  const currentFamily=R.familyOf(weapon,core);
  const family=currentFamily==='magic'?R.familyOf(weapon,core,true):currentFamily;
  if (family==='magic' || combatType != null && combatType!==(family==='ranged'?core.CombatType.RANGED:core.CombatType.MELEE)) return null;
  const native=Math.max(1,player.getBaseAttackSpeed?.() ?? R.nativeInterval(weapon));
  if (delta<0 && native<3) return null;
  const ticks=Math.max(2,native+delta);
  return {native,ticks,delta: ticks-native,maxHit:delta<0?(ticks/native)*0.90:1,accuracy:delta<0?0.92:1};
}
function applyBonuses(api,{player,bonuses}) {
  aggregate(player,api.core).bonuses.forEach((value,i)=>{bonuses[i]+=value;});
}
function maxHit(api,style,entity,value) {
  if (!entity?.isPlayer?.()) return value;
  const p=entity.getAsPlayer(), a=aggregate(p,api.core);
  const speed=p.isSpecialActivated() ? null : speedPackage(p,api.core,style);
  return Math.max(0,Math.floor(value * Math.max(0,1+(a.special['damage-percent']??0)/100)*(speed?.maxHit??1)));
}
function accuracy(api,style,entity,value) {
  if (!entity?.isPlayer?.()) return value;
  const player=entity.getAsPlayer();
  if (player.isSpecialActivated()) return value;
  return Math.max(0,Math.floor(value*(speedPackage(player,api.core,style)?.accuracy??1)));
}
function attackSpeed(api,event) {
  if (!event.attacker?.isPlayer?.() || event.attacker.getAsPlayer().isSpecialActivated?.()) return;
  const pack=speedPackage(event.attacker.getAsPlayer(),api.core,event.combatType);
  // Another mode or an unsupported special owns an interval different from the weapon's native interval.
  if (pack && event.speed===pack.native) event.speed=pack.ticks;
}
function displayedSpeed(api,event) {
  const pack=speedPackage(event.player,api.core); if (pack) event.speed=pack.ticks;
}
function stochastic(value,random=Math.random) {
  const floor=Math.floor(value); return floor+(random()<value-floor?1:0);
}
function incoming(api,entity,damage,{type}={}) {
  if (!entity?.isPlayer?.() || damage.getOrigin?.() || damage.isReflected?.()) return;
  const {special}=aggregate(entity.getAsPlayer(),api.core);
  const style=api.core.CombatType[type]?.toLowerCase();
  const percent=(special['incoming-damage-percent']??0)+Math.min(15,special[style+'-damage-taken-percent']??0);
  if (percent) damage.setDamage(Math.max(0,stochastic(damage.getDamage()*(1+percent/100))));
}
function onHitQueued(api,{player,hit}) {
  const bp=aggregate(player,api.core).special['lifesteal-bp']??0;
  if (bp<=0) return;
  for (const damage of hit?.getHits?.() ?? []) {
    if (damage.getOrigin?.() || damage.isReflected?.()) continue;
    damage.onApplied(taken=>{
      if (taken<=0 || player.getHitpoints()<=0) return;
      const missing=Math.max(0,player.getSkillManager().getMaxLevel(api.core.Skill.HITPOINTS)-player.getHitpoints());
      const heal=Math.min(missing,stochastic(taken*bp/10000));
      if (heal > 0) {
        player.heal(heal);
        Cues.graphic(api.core, player, 'reap');
      }
    });
  }
}
function runRestore(api,entity,value) {
  if (!entity?.isPlayer?.()) return value;
  return Math.max(0,value*(1+(aggregate(entity.getAsPlayer(),api.core).special['run-restore-percent']??0)/100));
}
function runDrain(api,entity,value) {
  if (!entity?.isPlayer?.()) return value;
  const percent=aggregate(entity.getAsPlayer(),api.core).special['run-drain-percent']??0;
  return value*(1+Math.min(25,percent)/100);
}
function prayerDrain(api,entity,value) {
  if (!entity?.isPlayer?.()) return value;
  const percent=aggregate(entity.getAsPlayer(),api.core).special['prayer-drain-percent']??0;
  return value*(1+Math.min(25,percent)/100);
}
function modifierLine(effect) {
  const drawback=R.isDrawback(effect.stat, effect.value);
  return R.colored(drawback?0xff8888:0x99ee99,R.effectText(effect));
}
function mechanicLines(mechanic, active = true) {
  if (!mechanic) return [];
  return [...mechanic.lines.map(line => R.colored(active ? mechanic.curse ? 0xff8888 : 0xe7ce8a : 0xb5aa98, line)),
    ...(mechanic.drawbacks ?? []).map(line => R.colored(active ? 0xff8888 : 0xb5aa98, line))];
}
function displayEffects(effects) {
  const totals = new Map();
  for (const {stat, value} of effects) {
    // Keep opposite-signed modifiers visible since combat applies drawbacks after the caps.
    const key = stat + (value < 0 ? '-' : '+');
    const previous = totals.get(key);
    totals.set(key, {stat, value: (previous?.value ?? 0) + value});
  }
  return [...totals.values()].sort((a,b) => R.isDrawback(a.stat,a.value) - R.isDrawback(b.stat,b.value));
}
function speedPenaltyLine(maxHit, atBaseSpeed = false) {
  const loss = Number(((1 - maxHit) * 100).toFixed(2));
  return R.colored(0xff8888, `${atBaseSpeed ? 'At base speed, ' : ''}-${loss}% max hit, -8% accuracy roll`);
}
function baseSpeedPenalty(item, variant, core) {
  if (!R.effectsOf(variant).some(effect => effect.stat === 'attack-ticks' && effect.value < 0)) return [];
  const ticks = R.nativeInterval(R.wearableForm(item, core));
  if (ticks < 3) return [R.colored(0xb5aa98, 'Only speeds up attacks of 3+ ticks')];
  return [speedPenaltyLine(0.9 * (ticks - 1) / ticks, true)];
}
function displayedItemEffects(variant, speed) {
  const lines = displayEffects(R.effectsOf(variant)).map(effect => {
    if (effect.stat !== 'attack-ticks' || speed === undefined) return modifierLine(effect);
    if (!speed?.delta) return R.colored(0xb5aa98, 'No speed change in this style');
    return R.colored(speed.delta < 0 ? 0x99ee99 : 0xff8888, `Attack every ${speed.ticks} ticks (was ${speed.native})`);
  });
  if (speed?.delta < 0) lines.push(speedPenaltyLine(speed.maxHit));
  return lines;
}

function equipmentEffectLines(player,core,worn=aggregate(player,core),speed) {
  if (!canRecognize(player) || !worn.items.length) return [];
  const sections = [];
  if (speed === undefined) speed = speedPackage(player,core);
  for (const {item,variant} of worn.items) {
    if (variant.setPiece) continue; // Set names and thresholds have their own section.
    const itemSpeed = item.getDefinition().getEquipmentType().getSlot() === core.Equipment.WEAPON_SLOT ? speed : undefined;
    const lines = [R.colored(0xffffff, item.getDefinition().getName()), ...displayedItemEffects(variant, itemSpeed)];
    lines.push(...R.mechanicsOf(variant).flatMap(mechanic => mechanicLines(mechanic)));
    sections.push(lines);
  }
  for (const {definition,count} of worn.activeSets) {
    const lines = [R.colored(R.COLORS.set, definition.name), R.colored(0xd2c4aa, `${count}/${definition.pieces.length} worn`)];
    const pieceEffects = worn.items.filter(({variant}) => variant.setPiece?.setId === definition.id)
      .flatMap(({variant}) => R.effectsOf(variant));
    if (pieceEffects.length) lines.push(R.colored(0xe7ce8a, 'Worn pieces'), ...displayEffects(pieceEffects).map(modifierLine));
    for (const bonus of definition.bonuses) {
      const active = count >= bonus.pieces;
      lines.push(R.colored(active ? R.COLORS.set : 0xb5aa98, `${bonus.pieces} pieces${active ? ' (active)' : ''}`),
        ...bonus.effects.map(effect => active ? modifierLine(effect) : R.colored(0xb5aa98, R.effectText(effect))),
        ...mechanicLines(bonus.mechanic, active));
    }
    sections.push(lines);
  }
  return sections.flatMap((lines, index) => index ? ['', ...lines] : lines);
}
function effectLines(api,event) {
  event.affixLines=equipmentEffectLines(event.player,api.core);
  event.lines.push(...event.affixLines);
}
module.exports=function attach(api) {
  api.registerBonusProvider({apply:applyBonuses.bind(null,api)});
  api.registerMeleeHitModifier(maxHit.bind(null,api,api.core.CombatType.MELEE));
  api.registerRangedHitModifier(maxHit.bind(null,api,api.core.CombatType.RANGED));
  api.registerMagicHitModifier(maxHit.bind(null,api,api.core.CombatType.MAGIC));
  api.registerMeleeAttackAccuracyModifier(accuracy.bind(null,api,api.core.CombatType.MELEE));
  api.registerRangedAttackAccuracyModifier(accuracy.bind(null,api,api.core.CombatType.RANGED));
  api.onAttackSpeed(attackSpeed.bind(null,api));
  api.onCustomEvent('equipment:attack-speed',displayedSpeed.bind(null,api));
  api.onCustomEvent('equipment:effects',effectLines.bind(null,api));
  api.onCustomEvent('combat:hit-queued',onHitQueued.bind(null,api));
  api.registerIncomingDamageModifier(incoming.bind(null,api));
  api.registerRunEnergyRestoreModifier(runRestore.bind(null,api));
  api.registerRunEnergyDrainModifier(runDrain.bind(null,api));
  api.registerPrayerDrainRateModifier(prayerDrain.bind(null,api));
};
module.exports.aggregate=aggregate;
module.exports.speedPackage=speedPackage;
module.exports.equipmentEffectLines=equipmentEffectLines;
module.exports.modifierLine=modifierLine;
module.exports.mechanicLines=mechanicLines;
module.exports.baseSpeedPenalty=baseSpeedPenalty;
module.exports.displayEffects=displayEffects;
module.exports.displayedItemEffects=displayedItemEffects;
module.exports.stochastic=stochastic;
module.exports._test={applyBonuses,maxHit,accuracy,attackSpeed,stochastic,incoming,onHitQueued};
