const { canRecognize }=require('./Progress.DiabloItems');
const R=require('./Registry.DiabloItems');
const Combat=require('./Combat.DiabloItems');
const CHANNEL='diablo-items';
const sent=new WeakMap();
function tooltip(item,core,info=R.describe(item,core),speed) {
  if(!info) return null;
  const lines=[info.name,...Combat.displayedItemEffects(info.variant,speed)];
  lines.push(...R.mechanicsOf(info.variant).flatMap(mechanic=>Combat.mechanicLines(mechanic)));
  if(speed===undefined) lines.push(...Combat.baseSpeedPenalty(item,info.variant,core));
  return lines.join('<br>');
}
function entryFor(item,slot,core,recognized=true,speed) {
  if(!item||item.getAmount()<=0)return [];
  const info=R.describe(item,core);
  if(!info)return [];
  if(!recognized) {
    const base=item.getDefinition().getName().replace(/_/g,' ');
    const name=/^Strange /i.test(base)?base:`Strange ${base}`;
    return [{slot,itemId:item.getId(),text:`<col=ffffff>${name}</col>`}];
  }
  const {category,setPiece}=info.variant;
  return [{slot,itemId:item.getId(),text:tooltip(item,core,info,speed),color:info.color,category,...(setPiece&&{setPiece})}];
}
function playerState(player) {
  let state=sent.get(player);
  if(!state)sent.set(player,state={scopes:new Map(),sets:new Set()});
  return state;
}
function sendSetDefinitions(api,player,entries) {
  const {sets}=playerState(player);
  for (const entry of entries) {
    const id=entry.setPiece?.setId;
    if(!id||sets.has(id))continue;
    const {name,pieces,bonuses}=R.SETS.get(id);
    player.getSession().sendClientPacket(api.core.encodePluginMessage(CHANNEL,{set:{
      id,name,pieces:pieces.map(piece=>({id:piece.id,name:piece.name,slot:R.SLOT_LABELS[piece.slot],
        lines:(piece.effects ?? []).map(Combat.modifierLine)})),
      bonuses:bonuses.map(bonus=>({pieces:bonus.pieces,lines:[
        ...Combat.displayEffects(bonus.effects).map(Combat.modifierLine),...Combat.mechanicLines(bonus.mechanic),
      ]})),
    }}));
    sets.add(id);
  }
}
function setProgress(worn) {
  return worn.activeSets.map(({definition,pieces,bonuses})=>({
    id:definition.id,worn:[...pieces],
    lines:[
      ...Combat.displayEffects(bonuses.flatMap(bonus=>bonus.effects)).map(Combat.modifierLine),
      ...bonuses.flatMap(bonus=>Combat.mechanicLines(bonus.mechanic)),
    ],
  }));
}
function sendScope(api,player,scope,items,worn) {
  const recognized=canRecognize(player);
  const showEquipment=scope==='equipment'&&recognized;
  const speed=showEquipment?Combat.speedPackage(player,api.core):undefined;
  const entries=items.flatMap((item,slot)=>entryFor(item,slot,api.core,recognized,slot===api.core.Equipment.WEAPON_SLOT?speed:undefined));
  const equipment=showEquipment?{
    equipmentEffects:Combat.equipmentEffectLines(player,api.core,worn,speed),setProgress:setProgress(worn),
  }:undefined;
  const signature=JSON.stringify([entries,equipment]);
  const previous=playerState(player).scopes;
  if(previous.get(scope)===signature)return;
  sendSetDefinitions(api,player,entries);
  // Keep item-instance snapshots atomic across bounded packet batches.
  for(let offset=0;offset<Math.max(1,entries.length);offset+=4)
    player.getSession().sendClientPacket(api.core.encodePluginMessage(CHANNEL,{scope,reset:offset===0,
      more:offset+4<entries.length,entries:entries.slice(offset,offset+4),...(offset===0&&equipment)}));
  previous.set(scope,signature);
}
function inventoryMove(api,{player,from,to}) {
  const items=player.getInventory().getItems();
  if(from===to||![from,to].every(slot=>Number.isInteger(slot)&&slot>=0&&slot<items.length))return;
  const entries=[from,to].flatMap(slot=>entryFor(items[slot],slot,api.core,canRecognize(player)));
  sendSetDefinitions(api,player,entries);
  // The ordinary inventory reply only contains IDs and quantities. Two copies of
  // the same ID may have changed places even when that reply looks identical.
  player.getSession().sendClientPacket(api.core.encodePluginMessage(CHANNEL,{scope:'inventory',move:[from,to],entries}));
}
function bankMove(api,{player,from,to}) {
  if(from===to||![from,to].every(slot=>Number.isInteger(slot)&&slot>=0&&slot<api.core.Bank.MAX_SLOTS))return;
  // The bank snapshot and its affix entries have already been sent by the refresh hook.
  player.getSession().sendClientPacket(api.core.encodePluginMessage(CHANNEL,{scope:'bank',move:[from,to],entries:[]}));
}
function carried(api,{player}) {
  const worn=Combat.aggregate(player,api.core);
  sendScope(api,player,'equipment',player.getEquipment().getItems(),worn);
  sendScope(api,player,'inventory',player.getInventory().getItems());
  const trading=player.getTrading(),partner=trading?.getInteract?.();
  sendScope(api,player,'trade-own',partner?trading.getContainer().getItems():[]);
  sendScope(api,player,'trade-other',partner?partner.getTrading().getContainer().getItems():[]);
}
function bank(api,{player}){sendScope(api,player,'bank',api.core.Bank.layout(player).map(({item})=>item));carried(api,{player});}
function login(api,{player}){sent.delete(player);carried(api,{player});}
function logout({player}){sent.delete(player);}
module.exports=function attach(api){
  api.onPlayerLogin(login.bind(null,api));api.onPlayerLogout(logout);
  api.onPlayerProcess(carried.bind(null,api));
  api.onCustomEvent('equipment:changed',carried.bind(null,api));
  api.onCustomEvent('inventory:move-processed',inventoryMove.bind(null,api));
  api.onCustomEvent('bank:move-processed',bankMove.bind(null,api));
  api.onCustomEvent('bank:refreshed',bank.bind(null,api));
};
module.exports._test={tooltip,sendScope};
