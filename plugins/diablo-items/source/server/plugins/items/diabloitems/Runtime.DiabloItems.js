const R=require('./Registry.DiabloItems');
const Progress=require('./Progress.DiabloItems');
const Combat=require('./Combat.DiabloItems');
const Cues=require('./Cues.DiabloItems');
const { preservesState } = require('./State.DiabloItems');
const DROPS_CONFIG='DiabloItems:generateDrops';
const MAGIC_CONFIG='DiabloItems:uncommonPercent'; // Keep existing world settings.
const RARE_CONFIG='DiabloItems:rarePercent';
const UNIQUE_CONFIG='DiabloItems:uniquePercent';
const SET_CONFIG='DiabloItems:setPercent';
const GROUND_TRANSFER_ATTRIBUTE='diablo-items:ground-transfer';
const CONVERSION_MESSAGE='Affixed equipment cannot be converted or sold here. Bank it first to use ordinary copies.';
const GROUND_TAKE_MESSAGE='Complete A Curious Edge to pick up affixed gear that belongs to someone else.';
const killingHits=new WeakMap();
const findByDrop=new WeakMap();
const deathDropOwners=new WeakMap();
function chances(api) {
  const rates={magic:Number(api.getPluginConfig(MAGIC_CONFIG,13)),rare:Number(api.getPluginConfig(RARE_CONFIG,2)),
    unique:Number(api.getPluginConfig(UNIQUE_CONFIG,0.1)),set:Number(api.getPluginConfig(SET_CONFIG,0.4))};
  if (Object.values(rates).some(n=>!Number.isFinite(n)||n<0)||Object.values(rates).reduce((a,b)=>a+b,0)>100) throw Error('DiabloItems chances must be nonnegative and total at most 100%.');
  return rates;
}
function validateConfig(api) { chances(api); }
function naturalRoll(api, player, item, options) {
  if (Progress.canRoll(player)) R.generate(item, options, api.core);
  else R.generate(item, { category: 'normal', source: options.source }, api.core);
}
function reward(api,{item,groundItem}) {
  if (item.getMetaValue(GROUND_TRANSFER_ATTRIBUTE) === true) {
    item.setMetaValue(GROUND_TRANSFER_ATTRIBUTE, undefined);
    return;
  }
  if (api.getPluginConfig(DROPS_CONFIG,true)!==true) return;
  const owner = groundItem?.getOwner();
  const player = owner ? api.core.World.getPlayerByName(owner) : undefined;
  naturalRoll(api, player, item, {...chances(api),source:'drop'});
}
function markPreviouslyOwned(api,{item}) {
  if (R.familyOf(item, api.core) && !R.hasVariant(item) && item.getMetaValue(R.ORIGIN_ATTRIBUTE) === undefined) {
    // Player drops clone the item before registering it. Carry the marker into that clone, then remove it.
    item.setMetaValue(GROUND_TRANSFER_ATTRIBUTE, true);
  }
}
function killingHit({hit,player,rareFind}) { killingHits.set(hit,{player,rareFind}); }
function tagMonsterDrops({player,npc,drops}) {
  const hit=npc?.getCombat().getHitQueue().getLastAppliedHit();
  const killing=killingHits.get(hit);
  killingHits.delete(hit);
  if (killing?.player!==player) return;
  for (const drop of drops) findByDrop.set(drop,killing);
}
function monsterReward(api,{player,item,drop}) {
  if (api.getPluginConfig(DROPS_CONFIG,true)!==true) return;
  if (!Progress.canRoll(player)) {
    naturalRoll(api, player, item, { source: 'drop' });
    return;
  }
  const killing=findByDrop.get(drop);
  const rareFind=killing?.player===player?killing.rareFind:0;
  const rates=chances(api);
  if (!rareFind) {
    R.generate(item,{...rates,source:'drop'},api.core);
    return;
  }
  let draw;
  const random=()=>{
    const value=Math.random();
    draw??=value*100;
    return value;
  };
  const options={...rates,rareFind,source:'drop',random};
  R.generate(item,options,api.core);
  if ((draw < R.rareChanceOf(rates)) !== (draw < R.rareChanceOf(options))) {
    Cues.graphic(api.core,player,rareFind>0?'find':'weaken');
  }
}
function markShop(api,{item}) {
  const definition = item.getDefinition();
  const base = definition.isNoted() ? new api.core.Item(definition.unNote()) : item;
  if (R.familyOf(base, api.core) && !R.hasVariant(item)) item.setMetaValue(R.ORIGIN_ATTRIBUTE,'shop');
}
function crafted(api,event) {
  const id=event.itemId ?? event.outputItemId ?? event.product ?? event.tiaraId;
  if (!Number.isInteger(id)) return;
  const candidates = event.item ? [event.item] : event.items ?? [];
  if (!candidates.length) return;
  const held = new Set(event.player.getInventory().getItems());
  const products = candidates.filter(item => held.has(item) && item.getId() === id && item.getAmount() > 0);
  if (!products.length) return;
  if (event.kind === 'smith') {
    for (const item of products) {
      api.emitCustomEvent('diablo-items:smithing-output', {...event, smithingItem:item});
    }
  }
  if (api.getPluginConfig(DROPS_CONFIG,true)!==true) return;
  const options = {...chances(api), source: 'crafted'};
  for (const item of products) naturalRoll(api, event.player, item, options);
}
function transferIdentity(event) {
  if (!R.hasVariant(event.item)) return;
  const variant = event.item.getMetaValue(R.VARIANT_ATTRIBUTE);
  event.key = 'diablo-items:' + (variant?.instanceId ?? JSON.stringify(variant));
}
function identityChanged(api,{item,previousId}) {
  if (!R.hasVariant(item)) return;
  const ids = api.core.ItemIdentifiers;
  if (item.getId() === ids.KRAKEN_TENTACLE && [ids.ABYSSAL_TENTACLE, ids.ABYSSAL_TENTACLE_OR_].includes(previousId)) {
    item.setMetaValue(R.VARIANT_ATTRIBUTE, undefined);
    item.setMetaValue(R.ORIGIN_ATTRIBUTE, undefined);
    return;
  }
  const previous=new api.core.Item(previousId,item.getAmount(),item.getMeta());
  const variant=R.read(previous,api.core);
  const base=item.getDefinition().unNote();
  const previousSlot = R.wearableForm(previous, api.core).getDefinition().getEquipmentType().getSlot();
  const nextSlot = R.wearableForm(item, api.core).getDefinition().getEquipmentType().getSlot();
  // Native state changes retain the held object. Conversions that consume equipment are guarded separately.
  if (variant && previousSlot >= 0 && previousSlot === nextSlot)
    item.setMetaValue(R.VARIANT_ATTRIBUTE,{...variant,baseItemId:base});
}
function usePolicy(api,event) {
  if (event.allow===false||!R.hasVariant(event.item)) return;
  if (event.action==='bonus'||event.action==='action'&&!/^(dismantle|revert|destroy|release|break|combine|transform)$/i.test(event.option??'')) return;
  if (preservesState(api, event)) return;
  event.player.sendMessage(CONVERSION_MESSAGE);event.allow=false;
}
function rememberDeathDrop({player,item,groundItem}) {
  if (R.hasVariant(item) && groundItem.getOwner() !== player.getUsername()) {
    deathDropOwners.set(groundItem.getItem(), player.getUsername());
  }
}
function groundTakePolicy({core},event) {
  const {player,groundItem}=event;
  if (event.allow===false || Progress.canRoll(player)) return;
  const item=groundItem.getItem();
  if (!R.hasVariant(item) || Progress.temporary(item)) return;
  // A PvP drop is reserved for the killer, but it came from the victim's gear.
  const owner=deathDropOwners.get(item) ?? groundItem.getOwner();
  const {formatNameForProtocol}=core.Misc;
  if (owner && formatNameForProtocol(owner)===formatNameForProtocol(player.getUsername())) return;
  event.allow=false;
  player.sendMessage(GROUND_TAKE_MESSAGE);
}
function fungiblePolicy(event) { if(R.hasVariant(event.item)){event.allow=false;event.message=CONVERSION_MESSAGE;} }
function shopPolicy(event) { if(R.hasVariant(event.item)) event.sellable=false; }
module.exports=function attach(api) {
  api.onServerStartup(validateConfig.bind(null,api));
  api.onCustomEvent('diablo-items:killing-hit',killingHit);
  api.onCustomEvent('npc-drops:generated',tagMonsterDrops);
  api.onCustomEvent('npc-drops:item',monsterReward.bind(null,api));
  api.onCustomEvent('item:dropping',markPreviouslyOwned.bind(null,api));
  api.onCustomEvent('player-death:drop-options',markPreviouslyOwned.bind(null,api));
  api.onCustomEvent('trade:overflow-drop',markPreviouslyOwned.bind(null,api));
  api.onCustomEvent('ground-item:created',reward.bind(null,api));
  api.onCustomEvent('ground-items:take',groundTakePolicy.bind(null,api));
  api.onCustomEvent('magic:can-telekinetic-grab',groundTakePolicy.bind(null,api));
  api.onCustomEvent('player-death:dropped',rememberDeathDrop);
  api.onCustomEvent('shop:prepare-delivery',markShop.bind(null,api));
  api.onCustomEvent('skills:produced',crafted.bind(null,api));
  api.onCustomEvent('crafting:made',crafted.bind(null,api));
  api.onCustomEvent('smithing:success',crafted.bind(null,api));
  api.onCustomEvent('runecrafting:tiara',crafted.bind(null,api));
  api.onCustomEvent('crafting:gem-sickle-made',crafted.bind(null,api));
  api.onCustomEvent('crystal-singing:sung',crafted.bind(null,api));
  api.onCustomEvent('runecrafting:bark-infused',crafted.bind(null,api));
  api.onCustomEvent('item:transfer-identity',transferIdentity);
  api.onCustomEvent('item:id-changed',identityChanged.bind(null,api));
  api.onCustomEvent('ge:can-sell-item',fungiblePolicy);
  api.onCustomEvent('item:can-consume',fungiblePolicy);
  api.onCustomEvent('shop:can-sell',shopPolicy);
  api.onCanUseItem(usePolicy.bind(null,api));
};
module.exports._test={chances,reward,crafted,markShop,usePolicy,fungiblePolicy,shopPolicy,applyBonuses:Combat._test.applyBonuses};
module.exports.chances=chances;
