"use strict";
const {randomUUID}=require("node:crypto");
const ctx=require("./Context.GhostHousing"),Delivery=require("./Delivery.GhostHousing"),Items=require("./FurnitureItems.GhostHousing");
const running=new Set();
function admin(player){return player.getRights().getId()>=ctx.core.PlayerRights.ADMINISTRATOR.getId();}
function owner(player,property) {
  const home=ctx.store.get().homes[property.id];
  return home&&Delivery.normalize(home.owner)===Delivery.normalize(player.getUsername())&&(home.profile??"main")===player.getProfile()?home:null;
}
function busy(property){return ctx.store.get().operations.some(op=>op.property===property.id&&op.status==="pending");}
function assertAvailable(property){if(busy(property))throw new Error("This property's ownership is being updated. Try again shortly.");}
function resalePrice(property){return Math.floor(property.price/2);}
function quote(property){return ctx.store.get().homes[property.id]?resalePrice(property):property.price;}
function ejectVisitors(property,layer=ctx.layers.get(property.id)) {
  const View=require("./View.GhostHousing");
  for(const player of ctx.core.World.getPlayers())if(player) {
    if(layer&&View.housingArea(player)===layer){player.getPacketSender().sendInterfaceRemoval();layer.leave(player,false);player.moveTo(new ctx.core.Location(...property.doors[0].outside));player.setAttribute(ctx.INSIDE_ATTRIBUTE,null);}
    if(View.selected(player,property))View.setView(player,property,false);
  }
}
function refresh(property) {
  const layer=ctx.layers.get(property.id);
  if(layer)layer.replacingOwner=true;
  try {
  ejectVisitors(property,layer);
  if(layer) {
    for(const object of layer.extraObjects??[])ctx.core.ObjectManager.deregister(object,true);
    require("./Construction.GhostHousing").reset(layer);
    layer.rebuild();
  }
  }finally{if(layer)layer.replacingOwner=false;}
  require("./Runtime.GhostHousing").updateSign(property);
  require("./Runtime.GhostHousing").broadcast();
}
function returnsFor(property) {
  const layer=ctx.layers.get(property.id);layer?.saveConstruction();
  const home=ctx.store.get().homes[property.id];if(!home)return [];
  const Stall=require("./Stall.GhostHousing");
  const items=home.furniture.flatMap(record=>[Items.pack(record),...Stall.returnStock(record)]);
  // Funds held by these furnishings live in the property save, outside the furniture items.
  const saved=home.construction;
  const coins=ctx.core.ItemIdentifiers.COINS;
  const balances=[
    [coins,saved?.tipJar?.coins],
    [ctx.core.CacheDefinitions.getObjId("platinum"),saved?.tipJar?.platinum],
    [coins,saved?.prize],
    [coins,saved?.treasure?.coins],
  ];
  for(const [id,amount] of balances)if(amount>0)items.push({id,amount});
  return items;
}
async function resume(op) {
  if(running.has(op.id))return;running.add(op.id);
  const property=ctx.properties.get(op.property);
  try {
    if(!property)throw new Error("The property no longer exists");
    const charged=await Delivery.apply(op.buyer,op.profile,`purchase:${op.id}`,account=>{
      const coins=ctx.core.ItemIdentifiers.COINS;
      const held=account.inventory.reduce((sum,item)=>sum+(item.id===coins?item.amount:0),0);
      if(held<op.price)throw new Error(`You need ${op.price.toLocaleString()} coins in your inventory.`);
      let remaining=op.price;
      for(let slot=0;slot<account.inventory.length&&remaining>0;slot++) {
        const item=account.inventory[slot];if(item.id!==coins)continue;
        const taken=Math.min(item.amount,remaining);item.amount-=taken;remaining-=taken;
        if(!item.amount)account.inventory[slot]=new ctx.core.Item(-1,0);
      }
      return true;
    });
    if(!charged)return;
    ctx.store.commit(state=>{
      const current=state.operations.find(row=>row.id===op.id);if(current.status!=="pending")return;
      const old=state.homes[property.id];
      if(old)Delivery.queue(state,old.owner,old.profile,[...op.returns,{id:ctx.core.ItemIdentifiers.COINS,amount:op.price}],op.id);
      state.homes[property.id]={owner:op.buyer,ownerName:op.buyerName,profile:op.profile,originalPrice:op.price,furniture:[],forSale:false};
      current.status="complete";
    });
    refresh(property);
    const buyer=ctx.core.World.getPlayerByName(op.buyer);
    buyer?.getPacketSender().sendInterfaceRemoval();
    buyer?.sendMessage(`You now own ${property.name}. Its rooms are empty and ready to furnish.`);
    if(op.seller)await Delivery.deliver(op.seller,op.sellerProfile);
  }catch(error) {
    // A declined charge is safe to cancel. Persistence errors remain pending for replay.
    if(/You need .* coins/.test(error.message))ctx.store.commit(state=>state.operations.find(row=>row.id===op.id).status="cancelled");
    throw error;
  }finally{running.delete(op.id);}
}
async function buy(player,property,expected) {
  if(ctx.properties.get(property.id)!==property)throw new Error("This property is no longer available.");
  assertAvailable(property);
  if(!property.doors.some(door=>door.at[2]===player.getLocation().z&&Math.max(Math.abs(door.at[0]-player.getLocation().x),Math.abs(door.at[1]-player.getLocation().y))<=12))throw new Error("Stand beside the property before buying it.");
  const home=ctx.store.get().homes[property.id];
  if(home&&!home.forSale)throw new Error("This home is not for sale.");
  if(owner(player,property))throw new Error("You already own this home.");
  if(expected!==undefined&&expected!==`${home?.owner??""}:${quote(property)}:${home?.listingId??""}`)throw new Error("The sale has changed. Read the plaque again.");
  const price=quote(property);
  if(player.getInventory().getAmount(ctx.core.ItemIdentifiers.COINS)<price)throw new Error(`You need ${price.toLocaleString()} coins in your inventory.`);
  const op={id:randomUUID(),status:"pending",property:property.id,buyer:Delivery.normalize(player.getUsername()),buyerName:player.getUsername(),profile:player.getProfile(),price,
    seller:home?.owner,sellerProfile:home?.profile??"main",returns:home?returnsFor(property):[]};
  ctx.store.commit(state=>state.operations.push(op));
  // Close native storage prompts and stop occupants' actions before the debit yields
  // to persistence. The pending operation keeps the saved furnishings locked.
  ejectVisitors(property);await resume(op);
}
function list(player,property,listed) {
  assertAvailable(property);if(!owner(player,property))throw new Error("Only the owner can list this home.");
  ctx.store.commit(state=>{const home=state.homes[property.id];home.forSale=listed;home.listingId=randomUUID();});
  require("./Runtime.GhostHousing").updateSign(property);require("./Runtime.GhostHousing").broadcast();
  player.sendMessage(ctx.store.get().homes[property.id].forSale?`Your home is listed for ${quote(property).toLocaleString()} coins. Its furniture returns to your bank when it sells.`:"Your home is no longer for sale.");
}
async function release(player,property,targetName=null,force=false) {
  assertAvailable(property);
  const home=ctx.store.get().homes[property.id];if(!home)throw new Error("This property is unowned.");
  if(force?!admin(player):!owner(player,property))throw new Error("You do not have permission to change this property's owner.");
  if(targetName&&!admin(player))throw new Error("Administrator rank is required to transfer ownership.");
  const target=targetName&&Delivery.normalize(targetName),profile=home.profile??"main";
  if(target===Delivery.normalize(home.owner))throw new Error("That player already owns this home.");
  if(target&&!ctx.core.GameConstants.PLAYER_PERSISTENCE.exists(target,profile))throw new Error("That player has no saved character in this world profile.");
  const items=returnsFor(property),id=randomUUID();
  ctx.store.commit(state=>{
    Delivery.queue(state,home.owner,profile,items,id);
    if(target)state.homes[property.id]={owner:target,ownerName:target,profile,originalPrice:home.originalPrice??property.price,furniture:[],forSale:false};
    else delete state.homes[property.id];
  });
  refresh(property);
  player.getPacketSender().sendInterfaceRemoval();
  player.sendMessage(target?`Ownership transferred to ${target}. All furniture returns to ${home.ownerName}.`:`${property.name} is now unowned. Furniture returns to ${home.ownerName}; the house price is not refunded.`);
  await Delivery.deliver(home.owner,profile);
}
async function resumePacked(op) {
  if(running.has(op.id))return;running.add(op.id);
  try {
    await Delivery.apply(op.owner,op.profile,`placement:${op.id}`,account=>{
      const item=account.inventory.find(item=>item.id===op.item.id&&JSON.stringify(item.getMeta())===JSON.stringify(op.item.meta)&&item.amount>0);
      if(!item)throw new Error("This furniture item is no longer in your inventory.");
      item.amount--;if(!item.amount)account.inventory[account.inventory.indexOf(item)]=new ctx.core.Item(-1,0);return true;
    });
    ctx.store.commit(state=>{
      const current=state.operations.find(row=>row.id===op.id);if(current.status!=="pending")return;
      const home=state.homes[op.property];if(!home||home.owner!==op.owner)throw new Error("Ownership changed while placing furniture");
      if(!home.furniture.some(record=>record.id===op.record.id)) {
        home.furniture.push(require("./Building.GhostHousing").recoverFurniture(op.record));
      }
      current.status="complete";
    });
    require("./Building.GhostHousing").refresh(ctx.properties.get(op.property));
  }catch(error){
    if(/no longer in your inventory/.test(error.message))ctx.store.commit(state=>state.operations.find(row=>row.id===op.id).status="cancelled");
    throw error;
  }finally{running.delete(op.id);}
}
async function placePacked(player,area,record,item) {
  assertAvailable(area.property);
  const op={id:randomUUID(),kind:"packed-placement",status:"pending",owner:Delivery.normalize(player.getUsername()),profile:player.getProfile(),property:area.property.id,record,item:{id:item.id,meta:structuredClone(item.getMeta())}};
  ctx.store.commit(state=>state.operations.push(op));ctx.selection.delete(player);await resumePacked(op);
}

function recover() {
  const Stall=require("./Stall.GhostHousing");
  for(const op of ctx.store.get().operations.filter(row=>row.status==="pending")) {
    const resumeOperation=op.kind==="packed-placement"?resumePacked:Stall.KINDS.has(op.kind)?Stall.resume:resume;
    resumeOperation(op).catch(error=>console.error("[GhostHousing] pending operation",op.id,error.message));
  }
  for(const delivery of ctx.store.get().deliveries)Delivery.deliver(delivery.owner,delivery.profile).catch(error=>console.error("[GhostHousing] pending return",error.message));
}
async function erase(player,property) {
  if(!admin(player))throw new Error("Administrator rank is required.");
  assertAvailable(property);
  const home=ctx.store.get().homes[property.id],items=home?returnsFor(property):[],id=randomUUID();
  ctx.store.commit(state=>{
    if(home)Delivery.queue(state,home.owner,home.profile,items,id);
    delete state.homes[property.id];state.properties=state.properties.filter(p=>p.id!==property.id);
    if(!state.removedProperties.includes(property.id))state.removedProperties.push(property.id);
  });
  ejectVisitors(property);
  for(const viewer of ctx.core.World.getPlayers())if(viewer){const view=ctx.previews.get(viewer);if(view?.propertyId===property.id){ctx.previews.delete(viewer);viewer.getPacketSender().sendInterfaceRemoval();}}
  require("./Runtime.GhostHousing").unregisterProperty(property);
  player.sendMessage("Housing property removed. Its vanilla building is restored; all furniture returns to the owner's bank.");
  if(home)await Delivery.deliver(home.owner,home.profile??"main");
}
module.exports={placePacked,resumePacked,resume,admin,owner,busy,assertAvailable,resalePrice,quote,buy,list,release,recover,refresh,erase};
