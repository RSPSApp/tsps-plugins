// Native recipes where the equipment survives and stays in the same inventory slot.
const REAGENTS = [
  [/^(Crystal (?:helm|body|legs|halberd|shield)|Blade of saeldor|Bow of faerdhinen)\b/i, /^Crystal shard$/i],
  [/^(Serpentine|Tanzanite|Magma) helm\b/i, /^Zulrah's scales$/i],
  [/^(Craw's bow|Webweaver bow|Viggora's chainmace|Ursine chainmace|Thammaron's sceptre|Accursed sceptre)\b/i, /^Revenant ether$/i],
  [/^(Echo )?Venator bow\b/i, /^Ancient essence$/i],
  [/^(Tonalztics of Ralos|(Blessed )?Dizana's quiver)\b/i, /^Sunfire splinters$/i],
  [/^(Holy |Sanguine )?Scythe of Vitur\b/i, /^Vial of blood$/i],
  [/^Arclight\b/i, /^Ancient shard$/i],
  [/^Amulet of (blood )?fury$/i, /^Blood shard$/i],
  [/^Ring of endurance\b/i, /^Stamina potion\([1-4]\)$/i],
  [/^Ring of suffering\b/i, /^Ring of recoil$/i],
  [/^Ring of wealth\b/i, /^Ring of wealth scroll$/i],
  [/^Pendant of Ates\b/i, /^Frozen tear$/i],
  [/^Magic shortbow$/i, /^Magic shortbow scroll$/i],
];

function preservesState(api, event) {
  const { item, action, items, option, target } = event;
  const reagent = action === 'use' && items?.find(other => other !== item);
  const name = item.getDefinition().getName();
  if (action === 'action' && /^revert$/i.test(option) && /^Amulet of blood fury$/i.test(name)) return true;
  if (action === 'use' && target?.kind === 'object') {
    if (target.name === 'Armour repair stand' && api.core.Barrows.isBarrowsItem(item.getId())) return true;
    if (target.name === 'Vyre well' && /^(Holy |Sanguine )?Scythe of Vitur\b/i.test(name)) return true;
    if (target.name === 'Shrine of Ralos' && /^Dizana's quiver\b/i.test(name)) return true;
  }
  if (reagent) {
    const ids = api.core.ItemIdentifiers;
    const itemId = item.getId();
    if (itemId === ids.ABYSSAL_WHIP && reagent.getId() === ids.KRAKEN_TENTACLE) return true;
    const reagentName = reagent.getDefinition().getName();
    if (REAGENTS.some(([equipment, material]) => equipment.test(name) && material.test(reagentName))) return true;
    const actions = api.core.CacheDefinitions.getItem(itemId).inventoryActions ?? [];
    const emptyBlowpipe = [ids.TOXIC_BLOWPIPE_EMPTY_, ids.BLAZING_BLOWPIPE_EMPTY_, ids.DRYGORE_BLOWPIPE_EMPTY_].includes(itemId);
    if ((emptyBlowpipe || actions.some(candidate => /^(check|charge|uncharge)$/i.test(candidate ?? '')))
      && reagent.getDefinition().isStackable()
      && /(?:rune|scale|dart|arrow|bolt|ether|splinter)s?$|^coins$/i.test(reagentName)) return true;
  }

  // Routes that already maintain a native recipe table can identify the clicked instance there.
  const query = { item, action, option, target, reagent, player: event.player, preserves: false };
  api.emitCustomEvent('item:preserves-instance', query);
  return query.preserves;
}

module.exports = { preservesState };
