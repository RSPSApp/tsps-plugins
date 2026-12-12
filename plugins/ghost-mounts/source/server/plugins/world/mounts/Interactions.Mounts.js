"use strict";
function entity(core,kind,index){
  const entities=kind==='npc'?core.World.getNpcs?.():core.World.getPlayers?.();
  const found=entities?.get?.(index)??entities?.[index];
  return found?.isRegistered?.()===false?null:found;
}
/** Keep the original decoded click. Normal handlers revalidate it after landing. */
function target(core,packet){
  let actor;
  if(packet.type==='npc_option')actor=entity(core,'npc',packet.index);
  else if(packet.type==='player_option')actor=entity(core,'player',packet.index);
  else if(/^(?:item|spell)_on_(?:npc|player)$/.test(packet.type))actor=entity(core,packet.type.endsWith('npc')?'npc':'player',packet.targetIndex);
  else if(packet.type==='inventory_use_on'){
    const t=packet.target;
    if(!t)return null;
    if(t.kind==='npc'||t.kind==='player')actor=entity(core,t.kind,t.id);
    else if(t.kind!=='inventory'&&Number.isInteger(t.x)&&Number.isInteger(t.y))return{x:t.x,y:t.y,z:t.level??0};
  }else if(Number.isInteger(packet.x)&&Number.isInteger(packet.y))return{x:packet.x,y:packet.y,z:0};
  const location=actor?.getLocation();
  return location?{x:location.getX(),y:location.getY(),z:location.getZ(),entity:actor}:null;
}
module.exports={target};
