"use strict";
const {randomUUID}=require("node:crypto");
const {isDeepStrictEqual}=require("node:util");
const ctx=require("./Context.GhostHousing");
const Building=require("./Building.GhostHousing");
const Delivery=require("./Delivery.GhostHousing");
const Ownership=require("./Ownership.GhostHousing");
const View=require("./View.GhostHousing");
const Display=require("./StallDisplay.GhostHousing");

const KEY=Display.KEY;
const MAX_STACK=0x7fffffff;
const SALE=Delivery.STALL_PROCEEDS;
const KINDS=new Set(["stall-list","stall-buy","stall-unlist"]);
const running=new Set();
const retryTimers=new Map();
const MAX_DISTANCE=1;

function addRecipe() {
  const objectId=Display.initialize();
  const oak=ctx.core.CacheDefinitions.getObjId("plank_oak");
  if(oak==null)throw new Error("The market stall's oak planks are missing from the active cache.");
  const buildable={
    key:KEY,name:Display.NAME,level:30,experience:360,menuItemId:oak,
    objectIds:[objectId],buildAnimationId:ctx.core.CacheDefinitions.getSeqId("human_poh_build"),
    materials:[{source:"OAK_PLANK",itemId:oak,amount:6}],
  };
  ctx.api.emitCustomEvent("construction:world-recipe-register",{buildable});
  const recipe={
    key:KEY,name:buildable.name,level:buildable.level,experience:buildable.experience,
    icon:oak,category:"Workshop",objectIds:buildable.objectIds,
    materials:[{id:oak,name:"Oak plank",amount:6}],
    locs:[{id:objectId,dx:0,dy:0,type:10,face:0}],
  };
  ctx.catalogue.push(recipe);
  const oldLocs=ctx.store.get().homes;
  if(Object.values(oldLocs).some(home=>home.furniture.some(row=>row.key===KEY&&row.locs[0]?.id!==objectId))) {
    ctx.store.commit(state=>{
      for(const home of Object.values(state.homes))for(const row of home.furniture) {
        if(row.key===KEY)row.locs=recipe.locs;
      }
    });
  }
}

function inRange(player,record) {
  const {x,y,z}=player.getLocation();
  if(z!==record.plane)return false;
  for(const key of Building.occupiedTiles(record)) {
    const [tx,ty]=key.split(",").map(Number);
    if(Math.max(Math.abs(x-tx),Math.abs(y-ty))<=MAX_DISTANCE)return true;
  }
  return false;
}

function target(player,object,record) {
  const area=View.housingArea(player);
  return {area,object,recordId:record.id,origin:player.getLocation().clone()};
}

function find(player,selected,requireOwner=false) {
  const {area,object,recordId,origin}=selected;
  if(!area||View.housingArea(player)!==area||!area.property.contains(player.getLocation())||
     ctx.layers.get(area.property.id)!==area||!player.getLocation().equals(origin)||
     area.built.get(recordId+":0")!==object||View.canInteract(player,object)===false) {
    throw new Declined("Stand beside the market stall and try again.");
  }
  const property=area.property;
  if(Ownership.busy(property))throw new Declined("A housing action is still in progress. Try again shortly.");
  const home=ctx.store.get().homes[property.id];
  const record=home?.furniture.find(row=>row.id===recordId&&row.key===KEY);
  if(!record||!inRange(player,record))throw new Declined("Stand beside the market stall and try again.");
  const manage=!!Ownership.owner(player,property);
  if(requireOwner&&!manage)throw new Declined("Only the homeowner can manage the market stall.");
  return {property,home,record,manage};
}

function slots(record) {
  return Array.from({length:Display.CAPACITY},(_,i)=>record.listings?.[i]??null);
}

function nameOf(itemId) {
  const definition=ctx.core.ItemDefinition.forId(itemId);
  return definition.getName()+(definition.isNoted()?" (noted)":"");
}

function ownerIdentity(home) {
  return {seller:Delivery.normalize(home.owner),sellerProfile:home.profile??"main"};
}

function ownsSameAccount(player,home) {
  const {Accounts}=ctx.core;
  const buyer=player.getUsername();
  return (Accounts.accountOf(buyer)??Accounts.key(buyer))===(Accounts.accountOf(home.owner)??Accounts.key(home.owner));
}

function restricted(player) {
  const request={player,mode:"none"};
  ctx.api.emitCustomEvent("ironman:mode",request);
  return request.mode!=="none";
}

function checkCommerce(player,home) {
  if(player.getProfile()!==(home.profile??"main"))throw new Declined("That market stall belongs to a different world profile.");
  if(restricted(player))throw new Declined("Iron accounts cannot trade through market stalls.");
  if(ownsSameAccount(player,home))return;
  const {seller,sellerProfile}=ownerIdentity(home);
  const online=ctx.core.World.getPlayerByName(seller);
  const save=online?.getProfile()===sellerProfile?null:ctx.core.GameConstants.PLAYER_PERSISTENCE.load(seller,sellerProfile);
  const sellerCharacter=online?.getProfile()===sellerProfile?online:save&&{getAttribute:key=>save.attributes?.[key]};
  if(!sellerCharacter)throw new Declined("This stall is temporarily unavailable.");
  if(restricted(sellerCharacter))throw new Declined("This stall is currently closed to sales.");
}

function canList(item) {
  // The offer shows a cache name and quantity. It cannot describe per-item charges or contents.
  return item?.isPlayerTradeable()&&!item.getMeta()&&
    item.id!==ctx.core.ItemIdentifiers.COINS&&item.id!==ctx.core.CacheDefinitions.getObjId("osrs_bond");
}

function positive(value,max=MAX_STACK) {
  return Number.isSafeInteger(value)&&value>=1&&value<=max;
}

class Declined extends Error {}

function preview(listing) {
  return {...listing,name:nameOf(listing.itemId)};
}

function proceeds(home) {
  const {seller,sellerProfile}=ownerIdentity(home);
  return ctx.store.get().deliveries.filter(row=>row.kind===SALE&&row.owner===seller&&row.profile===sellerProfile)
    .reduce((amount,row)=>amount+row.item.amount,0);
}

function report(player,error) {
  if(error instanceof Declined)player.sendMessage(error.message);
  else {
    console.error("[GhostHousing] market stall",error);
    player.sendMessage("The market stall could not finish that action. Check the stall before trying again.");
  }
}

function tryAction(player,action) {
  try {
    return Promise.resolve(action()).catch(error=>report(player,error));
  } catch(error) {
    report(player,error);
    return Promise.resolve();
  }
}

function open(player,selected) {
  const {home,record,manage}=find(player,selected);
  require("./StallInterface.GhostHousing").open(player,{
    manage,listings:slots(record).map(listing=>listing&&preview(listing)),proceeds:manage?proceeds(home):0,
    buy:listing=>tryAction(player,()=>buy(player,selected,listing.id,listing.slot)),
    remove:listing=>tryAction(player,()=>unlist(player,selected,listing.id,listing.slot)),
    claim:()=>tryAction(player,()=>claim(player,selected)),
  });
}

function interact(event,record) {
  if(record?.key!==KEY||event.option?.toLowerCase()!=="browse")return false;
  const {player,object}=event;
  tryAction(player,()=>open(player,target(player,object,record)));
  return true;
}

function amountPrompt(player,title,callback) {
  player.getPacketSender().abortInputPrompt();
  player.setEnteredAmountAction({execute:amount=>tryAction(player,()=>callback(amount))});
  player.getPacketSender().sendEnterAmountPrompt(title);
}

function useItem(event) {
  if(event.objectId!==Display.id())return;
  event.handled=true;
  const {player,object,item,itemSlot}=event;
  const record=require("./Runtime.GhostHousing").recordAt(player,object);
  if(record?.key!==KEY)return;
  const selected=target(player,object,record);
  tryAction(player,()=>{
    const {home,record}=find(player,selected,true);
    checkCommerce(player,home);
    if(!canList(item))throw new Declined("You cannot sell that item at a market stall.");
    if(player.getInventory().getItems()[itemSlot]!==item)throw new Declined("Use the item on the stall again.");
    if(slots(record).every(Boolean))throw new Declined("All display positions are in use.");
    const setPrice=quantity=>{
      find(player,selected,true);
      if(!positive(quantity,item.amount))throw new Declined("Enter a quantity you have in that stack.");
      amountPrompt(player,"Total price in coins for this listing:",price=>list(player,selected,itemSlot,item,quantity,price));
    };
    if(item.getDefinition().isStackable()&&item.amount>1)amountPrompt(player,"How many would you like to list?",setPrice);
    else setPrice(1);
  });
}

function sameItem(item,listing) {
  return item?.id===listing.itemId&&isDeepStrictEqual(item.getMeta()??null,listing.meta??null);
}

function listingAt(record,id,slot) {
  const listing=Number.isInteger(slot)&&slot>=0&&slot<Display.CAPACITY&&record.listings?.[slot];
  if(!listing||listing.id!==id)throw new Declined("That listing has changed. Browse the market stall again.");
  return listing;
}

function list(player,selected,itemSlot,item,quantity,price) {
  const view=find(player,selected,true);
  checkCommerce(player,view.home);
  if(player.getInventory().getItems()[itemSlot]!==item||!canList(item)) {
    throw new Declined("That item is no longer available in the same inventory slot.");
  }
  if(!positive(quantity,item.amount)||!positive(quantity,item.getDefinition().isStackable()?MAX_STACK:1)||!positive(price)) {
    throw new Declined("Enter a valid quantity and a total price between 1 and 2,147,483,647 coins.");
  }
  const slot=slots(view.record).findIndex(row=>!row);
  if(slot<0)throw new Declined("All display positions are in use.");
  const listing={id:randomUUID(),slot,itemId:item.id,quantity,price,meta:structuredClone(item.getMeta()??null)};
  return start(player,view,"stall-list",listing,itemSlot);
}

function buy(player,selected,id,slot) {
  const view=find(player,selected);
  if(ownsSameAccount(player,view.home))throw new Declined("You cannot buy from your own market stall.");
  checkCommerce(player,view.home);
  const listing=listingAt(view.record,id,slot);
  if(!canList(new ctx.core.Item(listing.itemId,listing.quantity,listing.meta))) {
    throw new Declined("That item is no longer eligible for sale.");
  }
  return start(player,view,"stall-buy",listing);
}

function unlist(player,selected,id,slot) {
  const view=find(player,selected,true);
  return start(player,view,"stall-unlist",listingAt(view.record,id,slot));
}

async function claim(player,selected) {
  const {home}=find(player,selected,true);
  if(!proceeds(home))throw new Declined("You have no market stall proceeds waiting.");
  const {seller,sellerProfile}=ownerIdentity(home);
  await Delivery.deliver(seller,sellerProfile);
  player.sendMessage(proceeds(home)?"Some proceeds are still waiting. Make room for the coins in your bank.":"Your market stall proceeds were sent to your bank.");
}

function debit(inventory,qty) {
  const coins=ctx.core.ItemIdentifiers.COINS;
  const eligible=item=>item?.id===coins&&!item.getMeta();
  if(inventory.reduce((sum,item)=>sum+(eligible(item)?item.amount:0),0)<qty) {
    throw new Declined("You need "+qty.toLocaleString()+" coins in your inventory.");
  }
  for(let i=0;i<inventory.length&&qty>0;i++) {
    const item=inventory[i];
    if(!eligible(item))continue;
    const take=Math.min(qty,item.amount);
    item.amount-=take;
    qty-=take;
    if(item.amount===0)inventory[i]=new ctx.core.Item(-1,0);
  }
}

function deposit(inventory,listing) {
  const item=new ctx.core.Item(listing.itemId,listing.quantity,listing.meta);
  if(item.getDefinition().isStackable()) {
    const stack=inventory.find(held=>sameItem(held,listing));
    if(stack) {
      if(stack.amount+item.amount>MAX_STACK)throw new Declined("That listing would exceed your inventory stack limit.");
      stack.amount+=item.amount;
      return;
    }
  }
  const empty=inventory.findIndex(held=>!held||held.id<0);
  if(empty<0)throw new Declined("You need a free inventory slot for that listing.");
  inventory[empty]=item;
}

function plan(inventory,{kind,listing,itemSlot}) {
  if(kind==="stall-list") {
    const item=inventory[itemSlot];
    if(!sameItem(item,listing)||!canList(item)||item.amount<listing.quantity) {
      throw new Declined("That item is no longer available in the same inventory slot.");
    }
    item.amount-=listing.quantity;
    if(!item.amount)inventory[itemSlot]=new ctx.core.Item(-1,0);
  } else {
    if(kind==="stall-buy")debit(inventory,listing.price);
    deposit(inventory,listing);
  }
}

async function start(player,{property,home,record},kind,listing,itemSlot) {
  if(player.getTrading().getContainer().getValidItems().length)throw new Declined("Finish your current trade before using the market stall.");
  const op={id:randomUUID(),status:"pending",kind,property:property.id,recordId:record.id,
    actor:Delivery.normalize(player.getUsername()),profile:player.getProfile(),listing,itemSlot,...ownerIdentity(home)};
  plan(player.getInventory().getItems().map(item=>item.clone()),op);
  ctx.store.commit(state=>state.operations.push(op));
  await resume(op);
  const verb=kind==="stall-list"?"list":kind==="stall-unlist"?"withdraw":"buy";
  player.sendMessage("You "+verb+" "+listing.quantity.toLocaleString()+" × "+nameOf(listing.itemId)+".");
}

function applyListing(state,op) {
  const row=state.operations.find(value=>value.id===op.id);
  if(row?.status!=="pending")return;
  const home=state.homes[op.property];
  const record=home?.furniture.find(value=>value.id===op.recordId&&value.key===KEY);
  if(!record||Delivery.normalize(home.owner)!==op.seller||(home.profile??"main")!==op.sellerProfile) {
    throw new Error("Stall ownership changed during a pending operation.");
  }
  record.listings=slots(record);
  if(op.kind==="stall-list") {
    if(record.listings[op.listing.slot])throw new Error("The reserved stall position is occupied.");
    record.listings[op.listing.slot]=op.listing;
  } else {
    if(record.listings[op.listing.slot]?.id!==op.listing.id)throw new Error("The reserved stall listing changed.");
    record.listings[op.listing.slot]=null;
    if(op.kind==="stall-buy")Delivery.queue(state,op.seller,op.sellerProfile,
      [{id:ctx.core.ItemIdentifiers.COINS,amount:op.listing.price}],op.id,false,SALE);
  }
  state.operations=state.operations.filter(value=>value.id!==op.id);
}

function scheduleRetry(op) {
  if(retryTimers.has(op.id))return;
  const store=ctx.store;
  const timer=setTimeout(()=>{
    retryTimers.delete(op.id);
    if(ctx.store!==store||!store.get().operations.some(row=>row.id===op.id&&row.status==="pending"))return;
    resume(op).catch(error=>console.error("[GhostHousing] pending market stall operation",op.id,error.message));
  },10_000);
  retryTimers.set(op.id,timer);
  timer.unref();
}

async function resume(op) {
  if(running.has(op.id)||!ctx.store.get().operations.some(row=>row.id===op.id&&row.status==="pending"))return;
  running.add(op.id);
  try {
    await Delivery.checkpoint(op.actor,op.profile,"stall:"+op.id,({inventory})=>plan(inventory,op));
    ctx.store.commit(state=>applyListing(state,op));
  } catch(error) {
    if(error instanceof Declined)ctx.store.commit(state=>state.operations=state.operations.filter(row=>row.id!==op.id));
    else scheduleRetry(op);
    throw error;
  } finally {
    running.delete(op.id);
  }
  const area=ctx.layers.get(op.property);
  try {
    if(area){area.refreshDisplay();View.updateSceneryViewers();}
  } finally {
    if(op.kind==="stall-buy")await Delivery.deliver(op.seller,op.sellerProfile)
      .catch(error=>console.error("[GhostHousing] pending stall proceeds",op.id,error.message));
  }
}

function returnStock(record) {
  if(record.key!==KEY)return [];
  return slots(record).filter(Boolean).map(row=>{
    // The bank stores the underlying item, even when a stall sold notes.
    const definition=ctx.core.ItemDefinition.forId(row.itemId);
    return {id:definition.isNoted()?definition.unNote():row.itemId,amount:row.quantity,meta:row.meta,kind:Delivery.STALL_STOCK};
  });
}

function shutdown() {
  for(const timer of retryTimers.values())clearTimeout(timer);
  retryTimers.clear();
}

module.exports={KEY,KINDS,addRecipe,interact,useItem,resume,returnStock,shutdown,
  _test:{find,target,list,buy,unlist,claim,plan,inRange,slots}};
