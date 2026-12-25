"use strict";
const {createWidgetGroup,FLAG_OP1}=require("../helpers/widgetGroup");
const {COLOUR,HIDDEN,geometry,box,text,sprite,etchedBox,bankButton,shortTab,escapeText}=require("./Style.GhostHousing");
const ctx=require("./Context.GhostHousing"),Access=require("./Ownership.GhostHousing");
const SIDE=30019,uid=(group,id)=>(group<<16)|id;
const sideSessions=new WeakMap();
const WORLD=3, TAB_ACTIVE=900;

function sideDefinition() {
  const {widgets,add}=createWidgetGroup(SIDE);
  const root=add(0,-1,geometry(0,0,190,261));
  add(1,root,sprite(0,0,190,261,297,{spriteTiling:true}));
  add(2,root,geometry(0,24,190,237));
  const world=add(WORLD,root,geometry(0,0,190,261,HIDDEN));
  etchedBox(add,world,4,2,23,186,236);
  add(7,world,box(4,25,182,38,{color:COLOUR.header,opacity:160}));
  add(8,world,box(4,63,182,1,{color:COLOUR.outer}));
  add(9,world,box(4,64,182,1,{color:COLOUR.inner}));
  add(20,world,text(7,28,176,16,"",{fontId:495,textColor:COLOUR.orange,xTextAlignment:1,overflowScroll:true}));
  add(21,world,text(7,45,176,16,"",{textColor:COLOUR.muted,xTextAlignment:1,overflowScroll:true}));
  add(24,world,box(7,239,176,15,{color:COLOUR.recessed,opacity:115}));
  add(25,world,text(7,239,176,15,"",{textColor:COLOUR.gold,xTextAlignment:1}));
  for(const [id,label] of [
    [30,"Build furniture"],[32,"Put up for sale"],[34,"Disown home"],[36,"Collect furniture returns"],
    [38,"[ ] Creative mode"],[40,"Inspect property"],[42,"Enable building mode"],[44,"Leave home"],
  ]) bankButton(add,world,id,label,7,67,176,20,HIDDEN);

  for(const [index,label] of ["Vanilla POH","World homes"].entries()) {
    const id=10+2*index;
    const tab=add(id,root,geometry(3+index*82,3,82,21));
    const idle=add(890+index,tab,{widthMode:1,heightMode:1});
    const hover=add(895+index,tab,{widthMode:1,heightMode:1,...HIDDEN});
    const active=add(TAB_ACTIVE+index,tab,{widthMode:1,heightMode:1,...(index?HIDDEN:{})});
    shortTab(add,idle,910+9*index,2279,2280);
    shortTab(add,hover,913+9*index,2281,2282);
    shortTab(add,active,916+9*index,2277,2278);
    const foreground=add(940+index,tab,{widthMode:1,heightMode:1});
    add(id+1,foreground,text(0,0,82,21,label,{fontId:495,textColor:COLOUR.orange,xTextAlignment:1}));
    add(950+index,tab,box(0,0,82,21,{opacity:254,flags:FLAG_OP1,actions:[label],
      onMouseOver:[69,0,hover],onMouseLeave:[69,1,hover]}));
  }
  bankButton(add,root,14,"X",169,3,18,20);
  return {groupId:SIDE,widgets};
}
function sideButton(sender,id,label,visible,layout) {
  sender.sendInterfaceDisplayState(uid(SIDE,id),!visible);
  sender.sendString(label,uid(SIDE,id+1));
  sender.sendInterfaceActions(uid(SIDE,id+1),[label]);
  if(!visible)return;
  sender.sendInterfacePosition(uid(SIDE,id),7,layout.y);
  layout.y+=21;
}
function current(player) {
  const inside=require("./View.GhostHousing").propertyAt(player.getLocation());if(inside)return inside;
  const nearby=[...ctx.properties.values()].filter(property=>property.doors.some(door=>Math.max(Math.abs(door.at[0]-player.getLocation().x),Math.abs(door.at[1]-player.getLocation().y))<=12));
  return nearby[0]??[...ctx.properties.values()].find(property=>Access.owner(player,property));
}
function safe(player,fn){Promise.resolve().then(fn).catch(error=>player.sendMessage(error.message));}
function open({player,tab="vanilla"}) {
  const sender=player.getPacketSender(),C=ctx.core.CacheDefinitions;
  sender.sendSubInterface(C.getComponentId("toplevel_osrs_stretch:side11"),SIDE,1);
  sideSessions.set(player,{tab});showTab(player,tab);
  sender.sendTab(11);
}
function showTab(player,tab) {
  const sender=player.getPacketSender(),C=ctx.core.CacheDefinitions,session=sideSessions.get(player)??{};session.tab=tab;sideSessions.set(player,session);
  const vanilla=tab==="vanilla";
  sender.sendInterfaceDisplayState(uid(SIDE,2),!vanilla);
  sender.sendInterfaceDisplayState(uid(SIDE,WORLD),vanilla);
  sender.sendInterfaceDisplayState(uid(SIDE,TAB_ACTIVE),!vanilla);
  sender.sendInterfaceDisplayState(uid(SIDE,TAB_ACTIVE+1),vanilla);
  sender.sendString(vanilla?"<col=ffa82f>Vanilla POH</col>":"Vanilla POH",uid(SIDE,11));
  sender.sendString(vanilla?"World homes":"<col=ffa82f>World homes</col>",uid(SIDE,13));
  if(tab==="vanilla") {ctx.api.emitCustomEvent("construction:open-vanilla-options",{player,mountUid:uid(SIDE,2)});sender.sendInterfaceDisplayState((C.getInterfaceId("poh_options")<<16)|24,true);return;}
  ctx.api.emitCustomEvent("construction:close-options",{player});
  sender.closeSubInterface(uid(SIDE,2));
  const property=current(player),home=property&&ctx.store.get().homes[property.id],owned=property&&Access.owner(player,property);
  session.property=property?.id;
  sender.sendString(property?escapeText(property.name):"No nearby property",uid(SIDE,20));
  sender.sendString(property?(home?`Owner: ${escapeText(home.ownerName)}`:"Available to purchase"):"Read a housing plaque to browse.",uid(SIDE,21));
  const inHome = !!property && require("./View.GhostHousing").housingArea(player)?.property === property;
  const layout={y:68};
  sideButton(sender,42,ctx.buildMode.has(player)?"Disable building mode":"Enable building mode",!!owned&&inHome,layout);
  sideButton(sender,30,"Build furniture",!!owned&&inHome,layout);
  sideButton(sender,44,"Leave home",inHome,layout);
  sideButton(sender,32,home?.forSale?"Cancel sale":"Put up for sale",!!owned,layout);
  sideButton(sender,34,"Disown home",!!owned,layout);
  sideButton(sender,38,`${ctx.creative.has(player)?"[x]":"[ ]"} Creative mode`,Access.admin(player),layout);
  sideButton(sender,40,"Inspect property",!!property,layout);
  sideButton(sender,36,"Collect furniture returns",true,layout);
  sender.sendString(property ? `${property.price.toLocaleString()} gp` : "", uid(SIDE,25));
}
function leaveHome(player) {
  const View = require("./View.GhostHousing");
  const area = View.housingArea(player);
  if (!area) throw new Error("You are not inside a player home.");
  if (ctx.crossing.has(player)) throw new Error("Finish going through the door first.");
  const property = area.property;
  const current = player.getLocation();
  const [door] = [...property.doors].sort((a, b) =>
    new ctx.core.Location(...a.inside).getDistance(current) - new ctx.core.Location(...b.inside).getDistance(current));
  player.getPacketSender().sendInterfaceRemoval();
  area.leave(player, false);
  player.setAttribute(ctx.INSIDE_ATTRIBUTE, null);
  View.setView(player, property, false, false);
  player.moveTo(new ctx.core.Location(...door.outside));
  View.sendState(player);
  refresh(player);
}

function close(player){sideSessions.delete(player);ctx.api.emitCustomEvent("construction:close-options",{player});player.getPacketSender().sendSubInterface(ctx.core.CacheDefinitions.getComponentId("toplevel_osrs_stretch:side11"),ctx.core.CacheDefinitions.getInterfaceId("settings_side"),1);}
function inspect(player,property){require("./Preview.GhostHousing").sale(player,property);}
function propertyActions(player,property) {
  const home=ctx.store.get().homes[property.id],owned=Access.owner(player,property),result=[];
  if(!home||home.forSale&&!owned)result.push({label:"Buy property",run:()=>purchasePrompt(player,property)});
  if(home)result.push({label:"Visit player home",run:()=>{player.getPacketSender().sendInterfaceRemoval();require("./Runtime.GhostHousing").command({player,parts:["housing","enter",property.id,"home"]});}});
  if(owned){result.push({label:home.forSale?"Cancel sale":"Put up for sale",run:()=>listingPrompt(player,property)});result.push({label:"Disown home",run:()=>confirmRelease(player,property,false)});}
  if(home&&Access.admin(player)){if(!owned)result.push({label:"Admin: disown",run:()=>confirmRelease(player,property,true)});result.push({label:"Admin: transfer",run:()=>transferPrompt(player,property)});}
  if(Access.admin(player))result.push({label:"Remove housing",run:()=>ctx.api.sendMultiChatboxPrompt(player,"Remove this housing property? Furniture returns to its owner.","Remove property",()=>safe(player,()=>Access.erase(player,property)),"Keep property",()=>{})});
  return result;
}
function listingPrompt(player,property) {
  Access.assertAvailable(property);
  const home=Access.owner(player,property);
  if(!home)throw new Error("Only the owner can list this home.");
  if(home.forSale){Access.list(player,property,false);return;}
  const listing=home.listingId;
  const amount=Access.resalePrice(property);
  ctx.api.sendMultiChatboxPrompt(player,`List ${property.name} for ${amount.toLocaleString()} coins?`,"Put up for sale",()=>safe(player,()=>{
    const current=Access.owner(player,property);
    if(!current||current.forSale||current.listingId!==listing||ctx.properties.get(property.id)!==property)throw new Error("The listing has changed. Read the plaque again.");
    Access.list(player,property,true);
  }),"Keep home",()=>{});
}

function purchasePrompt(player,property) {
  const home=ctx.store.get().homes[property.id],price=Access.quote(property),expected=`${home?.owner??""}:${price}:${home?.listingId??""}`;
  ctx.api.sendMultiChatboxPrompt(player,`Buy ${property.name} for ${price.toLocaleString()} coins?`,"Buy property",()=>safe(player,()=>Access.buy(player,property,expected)),"Keep browsing",()=>{});
}
function confirmRelease(player,property,force) {
  const home=ctx.store.get().homes[property.id];if(!home)return;
  const name=home.owner;
  ctx.api.sendMultiChatboxPrompt(player,"Disown this home? Furniture goes to the owner's bank. No house refund.","Disown home",()=>safe(player,()=>{
    if(ctx.store.get().homes[property.id]?.owner!==name)throw new Error("Ownership has changed. Read the plaque again.");
    return Access.release(player,property,null,force);
  }),"Keep home",()=>{});
}
function transferPrompt(player,property) {
  if(!Access.admin(player))throw new Error("Administrator rank is required.");
  const previous=ctx.store.get().homes[property.id]?.owner;
  player.setEnteredSyntaxAction({execute:name=>safe(player,()=>{
    if(!Access.admin(player))throw new Error("Administrator rank is required.");
    ctx.api.sendMultiChatboxPrompt(player,`Transfer to ${name}? Furniture returns to the original owner.`,"Transfer ownership",()=>safe(player,()=>{
      if(ctx.store.get().homes[property.id]?.owner!==previous)throw new Error("Ownership changed. Read the plaque again.");
      return Access.release(player,property,name,true);
    }),"Keep current owner",()=>{});
  })});player.getPacketSender().sendEnterInputPrompt("New owner's character name");
}
function creative(player) {
  if(!Access.admin(player))throw new Error("Administrator rank is required.");
  if(ctx.creative.has(player))ctx.creative.delete(player);else ctx.creative.add(player);
  require("./View.GhostHousing").sendState(player);
  if(sideSessions.has(player))showTab(player,"world");
  player.sendMessage(ctx.creative.has(player)?"Housing creative mode enabled. No materials, levels or experience are used.":"Housing creative mode disabled.");
}
function author(player) {
  const draft=ctx.drafts.get(player);if(!draft)return;
  if(!Access.admin(player))throw new Error("Administrator rank is required.");
  draft.viewer=true;require("./Preview.GhostHousing").open(player);
}
function refresh(player){if(sideSessions.get(player)?.tab==="world")showTab(player,"world");}
function click(event) {
  if(event.groupId===SIDE||event.buttonId>>>16===SIDE) {
    event.handled=true;const id=event.childId??(event.buttonId&65535),button=id===950?10:id===951?12:id&~1,session=sideSessions.get(event.player);if(!session)return;
    safe(event.player,()=>{
      if(button===10)return showTab(event.player,"vanilla");if(button===12)return showTab(event.player,"world");if(button===14)return close(event.player);
      if(session.tab!=="world")return;
      const property=ctx.properties.get(session.property);
      if(button===30)return require("./Interface.GhostHousing").open(event.player);
      if(button===32&&property)return listingPrompt(event.player,property);
      if(button===34&&property)return confirmRelease(event.player,property,false);
      if(button===36)return require("./Delivery.GhostHousing").deliver(event.player.getUsername(),event.player.getProfile());
      if(button===38)return creative(event.player);
      if(button===40&&property)return inspect(event.player,property);
      if(button===42)return require("./Building.GhostHousing").setBuildMode(event.player,!ctx.buildMode.has(event.player));
      if(button===44)return leaveHome(event.player);
    });return;
  }

}
module.exports={leaveHome,propertyActions,SIDE,sideDefinition,open,showTab,inspect,author,creative,click,close,current,confirmRelease,refresh,purchasePrompt,listingPrompt};
