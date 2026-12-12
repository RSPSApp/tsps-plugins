const { randomUUID } = require('node:crypto');
const { DEMONSTRATION, ID } = require('./Progress.DiabloItems');
const DEMONSTRATION_AFFIX = {
  id: DEMONSTRATION,
  name: 'Recoiling',
  type: 'prefix',
  families: ['melee'],
  effects: [],
  mechanic: {
    kind: DEMONSTRATION,
    damagePercent: 50,
    recoilPercent: 50,
    summary: 'Stronger melee hits that hurt you.',
    lines: ['+50% to your melee damage roll. Round down.'],
    drawbacks: ['Take half the boosted roll as damage. Round up.'],
  },
};
const baseData = require('../data/diablo-items.json');
const DATA = {
  ...baseData,
  affixes: [
    ...baseData.affixes,
    ...require('../data/diablo-magic-affixes.json'),
    ...require('../data/diablo-rare-affixes.json'),
    ...require('../data/diablo-cursed-affixes.json'),
    ...require('../data/diablo-combat-affixes.json'),
    ...require('../data/diablo-utility-affixes.json'),
    ...require('../data/diablo-elemental-affixes.json'),
    ...require('../data/diablo-fieldcraft-affixes.json'),
  ],
  uniques: [
    ...baseData.uniques, ...require('../data/diablo-extra-uniques.json'),
    ...require('../data/diablo-signature-uniques.json'), ...require('../data/diablo-combat-uniques.json'),
    ...require('../data/diablo-elemental-uniques.json'),
  ],
  sets: [...baseData.sets, ...require('../data/diablo-extra-sets.json'), ...require('../data/diablo-signature-sets.json')],
};
const VARIANT_ATTRIBUTE = 'diablo-items:variant';
const ORIGIN_ATTRIBUTE = 'diablo-items:roll-origin';
const COLORS = { normal: 0xffffff, magic: 0x7799ff, rare: 0xffff00, set: 0x44ff44, unique: 0xff9900 };
const CURSE_COLOR = 0xff5555;
const POWER_TIERS = {
  standard: { label: 'Standard', factor: 1 },
  greater: { label: 'Greater', factor: 0.4 },
  exceptional: { label: 'Exceptional', factor: 0.1 },
};
const PROGRESSION = {
  early: { exceptional: 0.002, greater: 0.12, exceptionalWeight: 0.10, greaterWeight: 0.60 },
  mid: { exceptional: 0.006, greater: 0.17, exceptionalWeight: 0.30, greaterWeight: 0.85 },
  late: { exceptional: 0.02, greater: 0.20, exceptionalWeight: 1, greaterWeight: 1 },
};
const SLOT_LABELS = { 0:'Helm', 1:'Cape', 2:'Amulet', 3:'Weapon', 4:'Body', 5:'Offhand', 7:'Legs', 9:'Gloves', 10:'Boots', 12:'Ring' };
const CASTING_INTERFACES = new Set(['STAFF', 'ANCIENT_STAFF', 'POWERED_STAFF', 'BLADED_STAFF']);
const SET_WEAPON_INTERFACES = { bow: ['SHORTBOW', 'LONGBOW'], crossbow: ['CROSSBOW', 'KARILS_CROSSBOW'] };
function colored(color, text) {
  return `<col=${color.toString(16).padStart(6,'0')}>${text}</col>`;
}
const BONUS_CAPS = [24, 24, 24, 24, 24, 36, 36, 36, 36, 36, 6, 6, 4, 6];
const STATS = {
  'stab-accuracy': { indices: [0], label: 'stab accuracy' },
  'slash-accuracy': { indices: [1], label: 'slash accuracy' },
  'crush-accuracy': { indices: [2], label: 'crush accuracy' },
  'magic-accuracy': { indices: [3], label: 'magic accuracy' },
  'ranged-accuracy': { indices: [4], label: 'ranged accuracy' },
  'melee-accuracy': { indices: [0,1,2], label: 'melee accuracy' },
  'all-accuracy': { indices: [0,1,2,3,4], label: 'all accuracy' },
  'melee-defence': { indices: [5,6,7], label: 'melee defence' },
  'magic-defence': { indices: [8], label: 'magic defence' },
  'ranged-defence': { indices: [9], label: 'ranged defence' },
  'all-defence': { indices: [5,6,7,8,9], label: 'all defences' },
  'melee-strength': { indices: [10], label: 'melee strength' },
  'ranged-strength': { indices: [11], label: 'ranged strength' },
  'magic-damage': { indices: [12], label: 'magic damage', percent: true },
  prayer: { indices: [13], label: 'Prayer bonus' },
  'attack-ticks': { label: 'attack interval', ticks: true },
  'damage-percent': { label: 'max hit', percent: true },
  'lifesteal-bp': { label: 'life steal', basisPoints: true },
  'run-restore-percent': { label: 'run energy recovery', percent: true },
  'incoming-damage-percent': { label: 'damage taken', percent: true, inverse: true },
  'melee-damage-taken-percent': { label: 'melee damage taken', percent: true, inverse: true },
  'magic-damage-taken-percent': { label: 'magic damage taken', percent: true, inverse: true },
  'ranged-damage-taken-percent': { label: 'ranged damage taken', percent: true, inverse: true },
  'run-drain-percent': { label: 'run energy cost', percent: true, inverse: true },
  'prayer-drain-percent': { label: 'Prayer drain rate', percent: true, inverse: true },
  'rare-find-percent': { label: 'Rare gear drop chance', percent: true },
};
const AFFIXES = new Map(DATA.affixes.map(d => [d.id,d]));
AFFIXES.set(DEMONSTRATION, DEMONSTRATION_AFFIX);
const UNIQUES = new Map(DATA.uniques.map(d => [d.id,d]));
const SETS = new Map(DATA.sets.map(d => [d.id,d]));

function definitionFamily(d, legacy = false) {
  if (!d || d.isNoted() || d.isStackable() || d.getEquipmentType().getSlot() < 0 || d.getEquipmentType().getSlot() === 13) return null;
  if (d.getEquipmentType().getSlot() !== 3) return 'armour';
  const b = d.getBonuses() ?? [], name = d.getName().toLowerCase();
  const weaponType = d.getWeaponInterface?.()?.getName();
  if (!legacy && CASTING_INTERFACES.has(weaponType)) return 'magic';
  if (/staff|wand|sceptre|scepter|tome|trident/.test(name)) return 'magic';
  // An inactive bow still has its ranged weapon interface, even with zero accuracy.
  if (!legacy && SET_WEAPON_INTERFACES.bow.includes(weaponType)) return 'ranged';
  if ((b[4] ?? 0) > Math.max(b[0] ?? 0,b[1] ?? 0,b[2] ?? 0,b[3] ?? 0) || (b[11] ?? 0) > 0) return 'ranged';
  if ((b[3] ?? 0) > Math.max(b[0] ?? 0,b[1] ?? 0,b[2] ?? 0)) return 'magic';
  return 'melee';
}
function familyOf(item, core, legacy = false) {
  const definition = item?.getDefinition?.();
  if (definition?.getEquipmentType().getSlot() === 3) {
    const itemId = item.getId?.();
    if (core?.CrystalBow?.isCrystalBow(itemId)) return 'ranged';
    const pristineId = core?.Barrows?.pristineItemId(itemId);
    if (pristineId != null && pristineId !== itemId) return definitionFamily(core.ItemDefinition.forId(pristineId), legacy);
  }
  return definitionFamily(definition, legacy);
}
function pool(family,type) {return DATA.affixes.filter(d => d.type === type && d.families.includes(family));}
function compatible(d,item,core) {
  const definition = item.getDefinition();
  const family = familyOf(item,core), b = definition.getBonuses() ?? [];
  if (!family || !d.families.includes(family)) return false;
  const weaponType = definition.getWeaponInterface?.();
  const id = item.getId();
  const profile = family === 'ranged' ? core?.WeaponProfiles?.forItem?.(id, weaponType) : undefined;
  const usesMeleeStrength = profile?.rangedDamageSource === 'melee_strength';
  if (d.weaponTypes && !d.weaponTypes.includes(weaponType?.getName())) return false;
  if (d.requiresSingleArrow || d.mechanic?.kind === 'preserve-ammo') {
    // Atlatls use the shortbow interface but fire darts and use melee strength.
    if (usesMeleeStrength || id === core?.ItemIdentifiers?.BOW_OF_FAERDHINEN_INACTIVE_
      || core?.CrystalBow?.isCrystalBow(id) || core?.RangedWeapon?.getSelfAmmo(id)) return false;
    if ((profile?.ammoRequired ?? 1) !== 1) return false;
  }
  if (d.mechanic?.kind === 'preserve-runes' && weaponType?.getName() === 'POWERED_STAFF') return false;
  return d.effects.every(e => {
    if (e.stat === 'ranged-strength' && usesMeleeStrength) return false;
    if (['stab-accuracy','slash-accuracy','crush-accuracy'].includes(e.stat) && (e.value ?? e.max) > 0) return b[STATS[e.stat].indices[0]] > 0;
    if (e.stat === 'attack-ticks') return item.getDefinition().getEquipmentType().getSlot() === 3
      && family !== 'magic' && (e.min >= 0 || nativeInterval(item) >= 3);
    return true;
  });
}
function uniqueChoices(item, core) {
  return DATA.uniques.filter(definition => compatible(definition, item, core));
}
function nativeInterval(item) { return Math.max(1, item.getDefinition().getAttackSpeed() > 0 ? item.getDefinition().getAttackSpeed() : 4); }
function weighted(definitions, random = Math.random, weightOf = definition => definition.weight) {
  let roll = random() * definitions.reduce((sum, definition) => sum + weightOf(definition), 0);
  for (const definition of definitions) {
    roll -= weightOf(definition);
    if (roll < 0) return definition;
  }
  return null;
}
function powerTier(definition) {
  return POWER_TIERS[definition.power ?? (definition.rareFavored ? 'greater' : 'standard')];
}
function baseProgression(item, core) {
  const requirements = wearableForm(item, core).getDefinition().getRequirements() ?? [];
  const level = Math.max(0, ...['ATTACK','STRENGTH','DEFENCE','RANGED','MAGIC']
    .map(skill => requirements[core.Skill[skill].getIndex()] ?? 0));
  return level >= 70 ? 'late' : level >= 40 ? 'mid' : 'early';
}
function rollWeight(definition, rare = false, progression = 'late') {
  const power = definition.power ?? (definition.rareFavored ? 'greater' : 'standard');
  const baseFactor = PROGRESSION[progression][power + 'Weight'] ?? 1;
  return definition.weight * POWER_TIERS[power].factor * baseFactor * (rare && definition.rareFavored ? 1.35 : 1);
}
function rollEquipment(definitions, random, natural, progression = 'late') {
  if (!definitions.length) return null;
  if (!natural) return weighted(definitions, random, rollWeight);
  const roll = random();
  // Select the tier before counting compatible entries. An empty tier can fall
  // to a lower one, so a restrictive base cannot concentrate the rarest rolls.
  const {exceptional,greater,standard}=POWER_TIERS;
  const chances = PROGRESSION[progression];
  const tiers = roll < chances.exceptional ? [exceptional,greater,standard]
    : roll < chances.exceptional + chances.greater ? [greater,standard] : [standard];
  for (const tier of tiers) {
    const candidates = definitions.filter(definition => powerTier(definition) === tier);
    if (candidates.length) return weighted(candidates, random);
  }
  return null;
}
function rollAffix(d,random) { return d ? { id:d.id, rolls:d.effects.map(e => e.value ?? e.min + Math.floor(random()*(e.max-e.min+1))) } : null; }
function storedVariant(item) {
  const variant = item?.getMetaValue?.(VARIANT_ATTRIBUTE);
  if (variant === undefined) return undefined;
  if (variant === null) {
    item.setMetaValue(VARIANT_ATTRIBUTE, undefined);
    return undefined;
  }
  const prefix = AFFIXES.has(variant.prefix?.id) ? variant.prefix : null;
  const suffix = AFFIXES.has(variant.suffix?.id) ? variant.suffix : null;
  const missingPackage = (variant.unique && !UNIQUES.has(variant.unique.id))
    || (variant.setPiece && !SETS.get(variant.setPiece.setId)?.pieces.some(piece => piece.id === variant.setPiece.pieceId));
  if (!missingPackage && (!variant.prefix || prefix) && (!variant.suffix || suffix)) return variant;
  const remaining = !missingPackage && (prefix || suffix) ? { ...variant, category: 'magic', prefix, suffix } : undefined;
  item.setMetaValue(VARIANT_ATTRIBUTE, remaining);
  return remaining;
}

function hasVariant(item) { return storedVariant(item) !== undefined; }

function highestPositiveStyles(ratings) {
  const highest = Math.max(...Object.values(ratings));
  return highest > 0 ? Object.keys(ratings).filter(style => ratings[style] === highest) : [];
}

function stylesFor(item, core) {
  if (!familyOf(item,core)) return [];
  const definition = item.getDefinition();
  // A staff's bash or jab can have a higher accuracy bonus than its casting stat.
  if (definition.getEquipmentType().getSlot() === 3
    && CASTING_INTERFACES.has(definition.getWeaponInterface?.()?.getName())) return ['magic'];
  const bonuses = definition.getBonuses() ?? [];
  const byAccuracy = highestPositiveStyles({
    melee: Math.max(bonuses[0] ?? 0, bonuses[1] ?? 0, bonuses[2] ?? 0),
    ranged: bonuses[4] ?? 0,
    magic: bonuses[3] ?? 0,
  });
  if (byAccuracy.length) return byAccuracy;

  const requirements = definition.getRequirements() ?? [];
  const { ATTACK, STRENGTH, RANGED, MAGIC, DEFENCE } = core.Skill;
  const level = skill => requirements[skill.getIndex()] ?? 0;
  const byRequirements = highestPositiveStyles({
    melee: Math.max(level(ATTACK), level(STRENGTH)),
    ranged: level(RANGED),
    magic: level(MAGIC),
  });
  if (byRequirements.length) return byRequirements;
  return level(DEFENCE) > 0 ? ['melee'] : [];
}

function fitsSetPiece(set, piece, item) {
  const definition = item.getDefinition();
  if (piece.slot !== definition.getEquipmentType().getSlot()) return false;
  // A set with an offhand must be possible to wear in full.
  return piece.slot !== 3 || !definition.isDoubleHanded() || !set.pieces.some(other => other.slot === 5);
}
function rollsSetWeaponType(piece, item, core) {
  if (!piece.weaponType) return true;
  const weapon = item.getDefinition().getWeaponInterface();
  if (!SET_WEAPON_INTERFACES[piece.weaponType]?.includes(weapon?.getName())) return false;
  return piece.weaponType !== 'bow' || core?.WeaponProfiles?.forItem?.(item.getId(), weapon)?.rangedDamageSource !== 'melee_strength';
}
function setPieces(item, core) {
  const wearable = setProfile(item, core);
  const styles = stylesFor(wearable, core);
  if (!styles.length) return [];
  return DATA.sets.filter(set => styles.includes(set.style))
    .flatMap(set => set.pieces.filter(piece => fitsSetPiece(set, piece, wearable) && rollsSetWeaponType(piece, wearable, core))
    .map(piece => ({ id:`${set.id}:${piece.id}`, set, piece, weight:set.weight, power:set.power })));
}
function setProfile(item, core) {
  return item?.getId && core && !item.getDefinition().isNoted() ? wearableForm(item, core) : item;
}
function setStyles(item, core) {
  return stylesFor(setProfile(item, core), core);
}
function rareChanceOf({ magic, uncommon = 13, rare = 2, unique = 0.1, set = 0.4, rareFind = 0 }) {
  // Find shifts only the Rare/Normal outcome of an item already awarded by the drop table.
  return Math.max(0, Math.min(100 - (magic ?? uncommon) - unique - set, rare * (1 + rareFind / 100)));
}

function canPairAffixes(first, second) {
  return AFFIXES.get(first)?.mechanic?.kind !== 'elemental-strike'
    || AFFIXES.get(second)?.mechanic?.kind !== 'elemental-strike';
}

function categoryRoll(options, random) {
  const { magic, uncommon = 13, unique = 0.1, set = 0.4 } = options;
  const magicChance = magic ?? uncommon;
  const rareChance = rareChanceOf(options);
  let roll = random()*100;
  for (const [category,chance] of [['rare',rareChance],['magic',magicChance],['unique',unique],['set',set]]) {
    if (roll < chance) return category;
    roll -= chance;
  }
  return 'normal';
}
/** Generation is checked once per item. Admin changes are the only intentional reroll path. */
function generate(item,options={},core) {
  const { random=Math.random,valueRandom=random,force=false,source='drop' } = options;
  const family = familyOf(item,core);
  if (!family || item.getAmount() !== 1 || item.isPresetItem?.()
    || !force && (hasVariant(item) || item.getMetaValue(ORIGIN_ATTRIBUTE) !== undefined)) return false;
  const prefixes=pool(family,'prefix').filter(d=>compatible(d,item,core));
  if (item.getId() === ID.ORIGINAL && options.prefix === DEMONSTRATION) prefixes.push(DEMONSTRATION_AFFIX);
  const suffixes=pool(family,'suffix').filter(d=>compatible(d,item,core));
  let category=options.category === 'uncommon' ? 'magic' : options.category ?? categoryRoll(options,random);
  const natural = options.category == null;
  const progression = natural && category !== 'normal' && core ? baseProgression(item, core) : 'late';
  const affixWeight = definition => rollWeight(definition, category === 'rare', progression);
  let prefix=null,suffix=null,unique=null,setPiece=null;
  const retain = source === 'admin' && force && ['prefix','suffix'].includes(options.retainAffix) ? options.retainAffix : null;
  if (options.prefix !== undefined || options.suffix !== undefined) {
    if (options.prefix && !prefixes.some(d=>d.id===options.prefix) || options.suffix && !suffixes.some(d=>d.id===options.suffix)) return false;
    const prior = retain ? read(item,core) : null;
    if (!canPairAffixes(retain === 'prefix' ? prior?.prefix?.id : options.prefix,
      retain === 'suffix' ? prior?.suffix?.id : options.suffix)) return false;
    prefix=retain === 'prefix' ? prior?.prefix ?? null : rollAffix(AFFIXES.get(options.prefix),valueRandom);
    suffix=retain === 'suffix' ? prior?.suffix ?? null : rollAffix(AFFIXES.get(options.suffix),valueRandom);
    category=prefix && suffix ? 'rare' : prefix || suffix ? 'magic' : 'normal';
  } else if (category==='rare') {
    if (prefixes.length && suffixes.length) {
      prefix = rollAffix(weighted(prefixes, random, affixWeight), valueRandom);
      const choices=suffixes.filter(definition=>canPairAffixes(prefix?.id,definition.id));
      suffix = rollAffix(weighted(choices, random, affixWeight), valueRandom);
    } else {
      category='magic';
    }
  } else if (category==='unique') {
    const choices=uniqueChoices(item,core);
    const d=options.uniqueId ? choices.find(d=>d.id===options.uniqueId) : rollEquipment(choices,random,natural,progression);
    if (options.uniqueId && !d) return false;
    unique=rollAffix(d,valueRandom); if (!unique) category='normal';
  } else if (category==='set') {
    const choices=setPieces(item,core);
    const d=options.setPieceId ? choices.find(d=>d.id===options.setPieceId) : rollEquipment(choices,random,natural,progression);
    if (options.setPieceId && !d) return false;
    if (d) setPiece={setId:d.set.id,pieceId:d.piece.id}; else category='normal';
  } else if (category!=='normal' && category!=='magic') return false;
  if (category==='magic' && options.prefix===undefined && options.suffix===undefined) {
    if (prefixes.length && (!suffixes.length || random()<0.5)) prefix=rollAffix(weighted(prefixes,random,affixWeight),valueRandom);
    else suffix=rollAffix(weighted(suffixes,random,affixWeight),valueRandom);
    if (!prefix && !suffix) category='normal';
  }
  const old=item.getMetaValue(VARIANT_ATTRIBUTE);
  item.setMetaValue(ORIGIN_ATTRIBUTE,source);
  if (category==='normal') { if (force) item.setMetaValue(VARIANT_ATTRIBUTE,undefined); return false; }
  item.setMetaValue(VARIANT_ATTRIBUTE,{ version:2,instanceId:old?.instanceId ?? randomUUID(),baseItemId:item.getDefinition().unNote(),category,prefix,suffix,unique,setPiece });
  return true;
}
function wearableForm(item, core) {
  const definition = item.getDefinition();
  const id = definition.unNote();
  if (core.CrystalBow?.isEmptyCrystalBow(id)) return new core.Item(core.ItemIdentifiers.CRYSTAL_BOW);
  if (core.Barrows?.isBroken(id)) return new core.Item(core.Barrows.pristineItemId(id));
  const unnoted = definition.isNoted() ? new core.Item(id) : item;
  if (unnoted.getDefinition().getEquipmentType().getSlot() >= 0) return unnoted;
  // Broken and mangled items cannot be worn, but still carry their roll to the repair.
  const form = { itemId: id, wearableId: null };
  if (id > 0) core.PluginManager?.emitCustomEvent('item:wearable-form', form);
  return form.wearableId == null ? unnoted : new core.Item(form.wearableId);
}

function read(item,core) {
  const v=storedVariant(item);
  if (!v || ![1,2].includes(v.version) || typeof v.instanceId!=='string' || !v.instanceId || !Number.isSafeInteger(v.baseItemId)) return null;
  const base=item.getDefinition().unNote();
  const wearable = wearableForm(item, core);
  if (base!==v.baseItemId) {
    const original=wearableForm(new core.Item(v.baseItemId),core).getDefinition(), current=wearable.getDefinition();
    const canonical=d=>d.getName().toLowerCase().replace(/\s*\([^)]*\)/g,'').replace(/\s+(uncharged|inactive|broken)$/,'').replace(/\s+(100|75|50|25|0)$/,'');
    const sameCrystalBow = core.CrystalBow?.isCrystalBow(base) && core.CrystalBow.isCrystalBow(v.baseItemId);
    if (original.getEquipmentType().getSlot()!==current.getEquipmentType().getSlot()
      || !sameCrystalBow && canonical(original)!==canonical(current)) return null;
  }
  const family=familyOf(wearable,core);
  if (!family) return null;
  const count=Number(!!v.prefix)+Number(!!v.suffix);
  if (v.category==='set') {
    const set=SETS.get(v.setPiece?.setId), piece=set?.pieces.find(p=>p.id===v.setPiece.pieceId);
    // Classifying new rolls must not revoke a previously rolled set piece.
    return count===0 && !v.unique && piece && fitsSetPiece(set,piece,wearable) ? v : null;
  }
  // Keep older rolls on hybrid casters and the depleted forms from which those copies rolled.
  const rollFamilies = [family, familyOf(wearable,core,true)];
  // Before depleted ranged weapons used their intact profile, they could receive melee affixes.
  const brokenId = core.CrystalBow?.isCrystalBow(base) ? core.ItemIdentifiers.CRYSTAL_BOW_INACTIVE_
    : core.CrystalBow?.BOW_OF_FAERDHINEN_IDS?.includes(base) ? core.ItemIdentifiers.BOW_OF_FAERDHINEN_INACTIVE_
    : family === 'ranged' ? core.Barrows?.stageItemIdFor(base, 4) : null;
  if (brokenId != null) rollFamilies.push(definitionFamily(core.ItemDefinition.forId(brokenId),true));
  if (v.category==='unique') {
    const d=UNIQUES.get(v.unique?.id);
    return count===0 && !v.setPiece && validRoll(d,v.unique,rollFamilies) ? v : null;
  }
  const category=v.category === 'uncommon' ? 'magic' : v.category;
  if (v.unique || v.setPiece || (category==='rare' ? count!==2 : category!=='magic'||count!==1)) return null;
  for (const type of ['prefix','suffix']) {
    const rolled=v[type]; if (rolled===null) continue;
    const d=AFFIXES.get(rolled?.id);
    if (d?.type!==type || (d.id===DEMONSTRATION && base!==ID.ORIGINAL) || !validRoll(d,rolled,rollFamilies)) return null;
  }
  return category===v.category ? v : {...v,category};
}
function validRoll(d,r,families) {
  return d && families.some(family => d.families.includes(family)) && Array.isArray(r?.rolls)
    && (r.rolls.length===d.effects.length || r.rolls.length===d.legacyRollCount)
    && r.rolls.every((value,i)=>Number.isInteger(value)&&Math.abs(value)<=1000
      && (d.effects[i].min<0 || d.effects[i].value<0 || value>=0));
}
function rollsOf(v) {
  return [v.prefix && {d:AFFIXES.get(v.prefix.id),roll:v.prefix},v.suffix && {d:AFFIXES.get(v.suffix.id),roll:v.suffix},v.unique && {d:UNIQUES.get(v.unique.id),roll:v.unique}].filter(Boolean);
}
function effectsOf(v) {
  if (v.setPiece) {
    const {setId,pieceId}=v.setPiece;
    return SETS.get(setId).pieces.find(piece=>piece.id===pieceId).effects ?? [];
  }
  return rollsOf(v).flatMap(({d,roll})=>roll.rolls.map((value,i)=>({stat:d.effects[i].stat,value})));
}
function mechanicsOf(v) {
  const mechanics=rollsOf(v).flatMap(({d})=>d.mechanic ? [d.mechanic] : []);
  // Older copies can carry two marks. The prefix determines the single converted element.
  const first=mechanics.findIndex(mechanic=>mechanic.kind==='elemental-strike');
  return mechanics.filter((mechanic,index)=>mechanic.kind!=='elemental-strike'||index===first);
}
function effectText({stat, value, min, max}) {
  const spec = STATS[stat];
  const low = value ?? min, high = value ?? max;
  const range = format => low === high ? format(low) : `${format(low)} to ${format(high)}`;
  if (spec.ticks && low === high && low !== 0) {
    const ticks = Math.abs(low);
    return `Ordinary attacks ${ticks} tick${ticks === 1 ? '' : 's'} ${low < 0 ? 'faster' : 'slower'}`;
  }
  if (spec.basisPoints && low >= 0) {
    return `Heal for ${range(amount => `${amount / 100}%`)} of hit damage`;
  }
  const amount = range(number => {
    const n = spec.basisPoints ? number / 100 : number;
    const unit = spec.percent || spec.basisPoints ? '%' : spec.ticks ? ' ticks' : '';
    return `${n >= 0 ? '+' : ''}${n}${unit}`;
  });
  return `${amount} ${spec.label}`;
}
function isDrawback(stat, value) {
  const spec = STATS[stat];
  return spec.inverse || spec.ticks ? value > 0 : value < 0;
}

function isCurse(definition, rolls) {
  const values = rolls ?? definition.effects.map(effect =>
    effect.value ?? (isDrawback(effect.stat, 1) ? effect.min : effect.max));
  const mechanic = definition.mechanic;
  return (values.length > 0 || mechanic?.curse === true)
    && (!mechanic || mechanic.curse === true)
    && values.every((value, i) => isDrawback(definition.effects[i].stat, value));
}

function affixTitle(rolled, category) {
  if (!rolled) return null;
  const definition = AFFIXES.get(rolled.id);
  return colored(isCurse(definition, rolled.rolls) ? CURSE_COLOR : COLORS[category], definition.name);
}

function describe(item,core) {
  const v=read(item,core); if (!v) return null;
  const base=item.getDefinition().getName();
  const set=SETS.get(v.setPiece?.setId), piece=set?.pieces.find(p=>p.id===v.setPiece.pieceId);
  const unique=UNIQUES.get(v.unique?.id);
  const modifier=text=>text?colored(COLORS[v.category],text):null;
  const baseName=`<col=ffffff>${base}</col>`;
  const name=v.category==='set' ? [modifier(set.name),baseName,modifier(piece.name)].join(' ')
    : unique ? [modifier(unique.name),baseName].join(' ')
    : [affixTitle(v.prefix, v.category),baseName,affixTitle(v.suffix, v.category)].filter(Boolean).join(' ');
  const lines=effectsOf(v).map(effect=>effectText(effect));
  lines.push(...mechanicsOf(v).map(mechanic=>mechanic.summary));
  for (const bonus of set?.bonuses ?? []) {
    if (bonus.mechanic) lines.push(`${bonus.pieces} pieces: ${bonus.mechanic.summary}`);
  }
  return { name,lines,variant:v,color:COLORS[v.category] };
}
module.exports={DATA,AFFIXES,UNIQUES,SETS,STATS,COLORS,CURSE_COLOR,SLOT_LABELS,colored,BONUS_CAPS,VARIANT_ATTRIBUTE,ORIGIN_ATTRIBUTE,familyOf,pool,compatible,canPairAffixes,uniqueChoices,nativeInterval,weighted,baseProgression,powerTier,rollWeight,rollEquipment,rareChanceOf,generate,read,hasVariant,effectsOf,mechanicsOf,effectText,isDrawback,isCurse,affixTitle,describe,setStyles,setPieces,wearableForm};
