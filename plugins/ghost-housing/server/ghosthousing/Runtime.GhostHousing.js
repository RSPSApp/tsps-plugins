"use strict";
const ctx=require("./Context.GhostHousing");
const View=require("./View.GhostHousing");
const Doors=require("./Doors.GhostHousing");
const Building=require("./Building.GhostHousing");
const Interface=require("./Interface.GhostHousing");
const Properties=require("./Properties.GhostHousing");
const {openStore}=require("./State.GhostHousing");
const Panels=require("./Panels.GhostHousing");
const Ownership=require("./Ownership.GhostHousing");
const Valuation=require("./Valuation.GhostHousing");
const Stall=require("./Stall.GhostHousing");
const StallInterface=require("./StallInterface.GhostHousing");

function addProperty(definition) {
  const valuation=definition.valuation?.version===3?definition.valuation:Valuation.assess(definition);
  const property=Properties.prepare({...definition,valuation,price:valuation.price});
  if(ctx.properties.has(property.id))throw new Error("That building is already registered.");
  for(const tile of property.tiles)if(ctx.tileProperties.has(tile))throw new Error("This property overlaps another home.");
  ctx.properties.set(property.id,property);
  Doors.register(property);
  for(const tile of property.tiles)ctx.tileProperties.set(tile,property);
  return property;
}

function initialize(saveFileKey,defaultSaveFile) {
  ctx.store=openStore(ctx.api.getPluginConfig(saveFileKey,defaultSaveFile));
  const upgrades=ctx.store.get().properties.map(definition=>Properties.upgradeBalconies(ctx.core,Properties.upgradeCellars(ctx.core,definition)));
  if(upgrades.some((definition,i)=>definition!==ctx.store.get().properties[i]))ctx.store.commit(state=>state.properties=upgrades);
  for(const definition of [...require("./data/properties.json"),...ctx.store.get().properties])if(!ctx.store.get().removedProperties.includes(definition.id))addProperty(definition);
  const catalogue={};ctx.api.emitCustomEvent("construction:catalogue",catalogue);ctx.catalogue=catalogue.buildables??[];
  if(!ctx.catalogue.length)throw new Error("GhostHousing requires the Construction plugin");
  for(const [id,home] of Object.entries(ctx.store.get().homes))if(home.originalPrice==null) {
    const definition=[...require("./data/properties.json"),...ctx.store.get().properties].find(row=>row.id===id);
    ctx.store.commit(state=>{state.homes[id].originalPrice=definition?.price??ctx.properties.get(id)?.price??50000;state.homes[id].profile??="main";});
  }
  const savedHomes=Object.values(ctx.store.get().homes);
  const legacyKeys=new Set(ctx.catalogue.filter(row=>row.legacyDisplay).map(row=>row.key));
  if(savedHomes.some(home=>home.furniture.some(row=>legacyKeys.has(row.key))))ctx.store.commit(state=>{
    for(const home of Object.values(state.homes))home.furniture=home.furniture.map(Building.recoverFurniture);
  });
  registerSigns();
  Stall.addRecipe();
  require("./FurnitureItems.GhostHousing").initialize();
  ctx.cleanup=ctx.core.SceneView.registerPolicy({visiblePlanes:View.visiblePlanes,actorVisible:View.actorVisible,objectVisible:View.objectVisible,canInteract:View.canInteract});
  for (const property of ctx.properties.values()) {
    updateSign(property);
    if (ctx.store.get().homes[property.id]) require("./Layer.GhostHousing").layerFor(property);
  }
  Ownership.recover();
}

function registerSigns() {
  // Allocate a pair of nonblocking sign definitions without colliding with cache/editor objects.
  const C=ctx.core.CacheDefinitions;
  for(let id=Math.max(50000,C.getBaseCounts().objects);id<65535&&ctx.signIds.length<2;id++)
    if(!C.hasCustomDefinition("loc",id))ctx.signIds.push(id);
  if(ctx.signIds.length!==2)throw new Error("No custom sign IDs are available");
  const base=C.getLocId("signpost");
  const models=C.getCustomModels(),used=new Set(models.map(model=>model.id));
  let modelId=1000000;
  const signs=require("./data/sign-models.json").map(data=>{while(used.has(modelId))modelId++;used.add(modelId);return {id:modelId++,data};});
  C.setCustomModels([...models,...signs]);
  C.registerCustomDefinitions(ctx.signIds.map((id,index)=>({kind:"loc",id,baseId:base,
    fields:{name:index?"Player home":"Property for sale",models:[[signs[index].id]],types:[4],sizeX:1,sizeY:1,offsetX:0,offsetY:0,offsetHeight:0,modelSizeX:128,modelSizeY:128,modelSizeHeight:128,clipType:0,blocksProjectile:false,actions:["Read",null,null,null,null]}})),"ghosthousing");
  for(const id of ctx.signIds)ctx.core.ObjectDefinition.invalidateCache(id);
}

function updateSign(property) {
  const old=ctx.signs.get(property.id);if(old){ctx.signProperties.delete(old);ctx.core.ObjectManager.deregister(old,true);}
  const id=ctx.signIds[ctx.store.get().homes[property.id]&&!ctx.store.get().homes[property.id].forSale?1:0];
  const object=new ctx.core.GameObject(id,new ctx.core.Location(...property.sign),5,property.signFace??0,null);
  if (property.signOffset || property.signYaw) object.setRenderOffset(...(property.signOffset??[0,0]),property.signYaw??0);
  ctx.core.ObjectManager.register(object,true);ctx.signs.set(property.id,object);ctx.signProperties.set(object,property);
}

function broadcast() {
  for(const player of ctx.core.World.getPlayers())if(player){View.sendState(player);Panels.refresh(player);}
}

function purchase(player,property){return Ownership.buy(player,property);}
function sign(event) {
  const property=ctx.signProperties.get(event.object);if(!property)return;
  event.handled=true;Panels.inspect(event.player,property);
}

function interact(event) {
  sign(event);if(event.handled)return;
  Doors.interact(event);if(event.handled)return;
  require("./Navigation.GhostHousing").interact(event);if(event.handled)return;
  const area=View.housingArea(event.object);
  if(!area)return;
  event.handled=true;
  if(View.housingArea(event.player)!==area)return;
  if(Ownership.busy(area.property)){event.player.sendMessage("This home is changing ownership. Try again shortly.");return;}
  const action=event.option?.toLowerCase();
  if(action==="remove" || action==="upgrade") {
    if(!ctx.buildMode.has(event.player))return;
    const record=recordAt(event.player,event.object);
    if(record) safe(event.player,()=>action==="remove"
      ? Building.requestRemove(event.player,record.id)
      : Interface.upgrade(event.player,record));
    return;
  }
  if(Stall.interact(event,recordAt(event.player,event.object)))return;
  const native={...event,handled:false};
  ctx.api.emitCustomEvent("construction:external-interaction",native);
  // Plugins that also implement Construction furniture can opt in here. Unrelated
  // world and quest handlers must never see a private copy of these cache objects.
  if(!native.handled) {
    if(area.furnitureSlots.has(event.object))ctx.api.emitCustomEvent("construction:portable-furniture-action",native);
  }
  if(!native.handled)event.player.sendMessage("There is nothing to do with that furniture.");
}

function routeFurniture(event) {
  const area=View.housingArea(event.object);
  if(!area || View.housingArea(event.player)!==area || !area.furnitureSlots.has(event.object))return;
  if([10,11,22].includes(event.object.getType()))event.ignoreDefinitionAccessSides=true;
}

function autoDoor(event) {
  const found=Doors.doorAt(event.object);if(!found)return;
  event.handled=true;
  if(ctx.crossing.has(event.player)){event.crossingAccepted=false;return;}
  const {property,door}=found;
  Doors.cross(event.player,property,door,View.selected(event.player,property));
  event.crossingAccepted=ctx.crossing.has(event.player);
}

function recordAt(player,object) {
  const area=View.housingArea(player);
  const part=area?.nativeFurniture.get(area.furnitureSlots.get(object));
  return part && Building.sceneFurniture(player).find(record=>record.id===part.recordId);
}

function safe(player,fn){try{const result=fn();if(result?.catch)result.catch(error=>player.sendMessage(error.message));return result;}catch(error){player.sendMessage(error.message);return false;}}

function command({player,parts}) {
  safe(player,()=>{
    const [_,action,...args]=parts;
    if(!action||action==="furniture")return Interface.open(player);
    if(action==="options")return Panels.open({player,tab:"world"});
    if(action==="build-mode")return Building.setBuildMode(player,!ctx.buildMode.has(player));
    if(action==="leave")return Panels.leaveHome(player);
    if(action==="creative")return Panels.creative(player);
    if(action==="review")return Panels.author(player);
    if(action==="draft-floor")return require("./Authoring.GhostHousing").floor(player,Number(args[0]));
    if(action==="preview-floor")return require("./Preview.GhostHousing").floor(player,Number(args[0]));
    if(action==="draft-select")return require("./Preview.GhostHousing").select(player,...args.map(Number));
    if(action==="draft-world"){
      const draft=ctx.drafts.get(player);if(!Ownership.admin(player)||!draft)throw new Error("Start with homecreate first.");
      draft.viewer=false;player.getPacketSender().sendInterfaceRemoval();View.sendState(player);return;
    }
    if(action==="draft-price-add")return require("./Authoring.GhostHousing").promptPriceModifier(player);
    if(action==="draft-price-remove")return require("./Authoring.GhostHousing").removePriceModifier(player,Number(args[0]));
    if(action==="draft-confirm")return require("./Authoring.GhostHousing").confirm(player);
    if(action==="draft-cancel"){ctx.drafts.delete(player);player.getPacketSender().sendInterfaceRemoval();View.sendState(player);return;}
    if(action==="draft-tile")return require("./Authoring.GhostHousing").edit(player,...args.slice(0,3).map(Number),args[3]==="include");
    if(action==="plaque")return require("./Authoring.GhostHousing").plaque(player,...args.map(Number));
    if(action==="collect")return require("./Delivery.GhostHousing").deliver(player.getUsername(),player.getProfile());
    if(action==="select")return Building.select(player,args[0]);
    if(action==="place")return Building.place(player,...args.map(Number));
    if(action==="turn") {
      const row=ctx.selection.get(player);if(!Building.owned(player)||!row)throw new Error("Choose furniture first.");
      row.angle=((row.angle??row.rotation*90)+45)%360;row.rotation=Math.round(row.angle/90)&3;View.sendState(player);return;
    }
    if(action==="stop"){ctx.selection.delete(player);View.sendState(player);return;}
    if(action==="remove")return Building.requestRemove(player,args[0]);
    if(action==="rotate")return Building.manipulate(player,args[0],action);
    if(action==="place-at") {
      const selected=ctx.selection.get(player);if(!selected||selected.key!==args[0])throw new Error("Choose that furniture again.");
      const rotation=Number(args[4]);if(!Number.isInteger(rotation)||rotation<0||rotation>3)throw new Error("Choose a quarter-turn orientation.");
      selected.angle=args[7]===undefined?undefined:Building.validateAngle(Number(args[7]));
      selected.rotation=rotation;return Building.place(player,...args.slice(1,4).map(Number),...args.slice(5,7).map(Number));
    }
    if(action==="transform")return Building.manipulate(player,args[0],"transform",...args.slice(1).map(Number));
    if(action==="move")return Building.manipulate(player,args[0],action,...args.slice(1).map(Number));
    const property=ctx.properties.get(args[0]);if(!property)throw new Error("Unknown property.");
    if(action==="inspect")return Panels.inspect(player,property);
    if(action==="sell")return Panels.listingPrompt(player,property);
    if(action==="disown")return Panels.confirmRelease(player,property,false);
    if(action==="buy") {
      if(!nearDoor(player,property))throw new Error("Stand beside the property's door or sign.");
      return Panels.inspect(player,property);
    }
    if(action==="view") {
      if(ctx.crossing.has(player))throw new Error("Finish going through the door before changing its view.");
      if(!nearDoor(player,property))throw new Error("Stand beside the property's door to change its view.");
      const enabled=args[1]==="home";
      if(enabled&&!ctx.store.get().homes[property.id])throw new Error("This property is still for sale.");
      if(property.contains(player.getLocation()))throw new Error("Step outside the building before changing its view.");
      View.setView(player,property,enabled);Doors.locationChanged({player});return;
    }
    if(action==="enter") {
      if(!nearDoor(player,property))throw new Error("Stand beside the door first.");
      const door=property.doors.filter(d=>d.at[2]===player.getLocation().z).sort((a,b)=>new ctx.core.Location(...a.at).getDistance(player.getLocation())-new ctx.core.Location(...b.at).getDistance(player.getLocation()))[0];
      if(!door)throw new Error("Use an entrance on your current floor.");
      const home=args[1]==="home";
      const side=property.contains(player.getLocation())?door.inside:door.outside;
      player.getMovementQueue().walkToTile(new ctx.core.Location(...side),()=>Doors.cross(player,property,door,home));return;
    }
    throw new Error("Use the property sign, door, or furniture catalogue.");
  });return true;
}

function nearDoor(player,property) {
  const [x,y,z]=Properties.at(player.getLocation());
  return property.doors.some(d=>d.at[2]===z&&Math.max(Math.abs(d.at[0]-x),Math.abs(d.at[1]-y))<=12);
}

function author({player,parts}) {
  safe(player,()=>{
    const [_,id,x,y,z]=parts.map((v,i)=>i?Number(v):v);
    if(![id,x,y,z].every(Number.isInteger))throw new Error("Right-click an exterior door to register its building.");
    if(Math.max(Math.abs(x-player.getLocation().getX()),Math.abs(y-player.getLocation().getY()))>15)throw new Error("Stand beside the building first.");
    const door=ctx.core.MapObjects.get(id,new ctx.core.Location(x,y,z),null);
    if(!door||!/door|gate/i.test(door.getDefinition()?.getName?.()??""))throw new Error("Choose an exterior door.");
    const property=Properties.discover(ctx.core,door,`Residence at ${x}, ${y}`,50000);
    require("./Authoring.GhostHousing").nameAndStage(player,property);
  });return true;
}

function login({player}){
  if(!ctx.store)return;
  const previous=ctx.properties.get(player.getAttribute(ctx.INSIDE_ATTRIBUTE));
  if(previous)player.moveTo(new ctx.core.Location(...previous.doors[0].outside));
  player.setAttribute(ctx.INSIDE_ATTRIBUTE,null);
  require("./Delivery.GhostHousing").login({player});
  View.sendState(player);
}
function enteredPrivateArea({player,area}){if(!area?.ghostHousing)View.clear({player});}
function options(event){
  event.handled=true;
  Panels.open({...event,tab:View.housingArea(event.player)?"world":"vanilla"});
}
function createHouse({player,parts}){safe(player,()=>require("./Authoring.GhostHousing").preview(player,parts?.slice(1).join(" ")));return true;}
function loginView({player}){if(ctx.store)View.sendState(player);}
function shutdown(){Stall.shutdown();ctx.cleanup?.();for(const layer of ctx.layers.values())layer.destroy();}

function attach(api,saveFileKey,defaultSaveFile) {
  const core=api.core;
  if(typeof core?.SceneView?.registerPolicy!=="function") {
    throw new Error("Ghost Housing requires TSPS scene-view support. Upgrade the server to a compatible TSPS build before enabling this plugin.");
  }
  ctx.api=api;ctx.core=core;
  api.registerCustomInterface(Interface.definition());
  api.registerCustomInterface(Panels.sideDefinition());
  api.registerCustomInterface(require("./Preview.GhostHousing").definition());
  api.registerCustomInterface(StallInterface.definition());
  api.persistAttribute(require("./Delivery.GhostHousing").RECEIPTS,[]);
  api.persistAttribute(ctx.INSIDE_ATTRIBUTE,null);
  api.persistAttribute(Interface.ORDER_ATTRIBUTE,null);
  api.onServerStartup(initialize.bind(undefined,saveFileKey,defaultSaveFile));
  api.onServerShutdown(shutdown);
  api.onPlayerLogin(login);
  api.onPlayerMapSquareChange(loginView);
  api.onPlayerLogout(View.clear);
  api.onCustomEvent("private-area:entered",enteredPrivateArea);
  api.onPlayerLocationChange(Doors.locationChanged);
  api.onObjectRoute(Doors.route);
  api.onObjectRoute(routeFurniture);
  api.onCustomEvent("door:before-open",autoDoor);
  api.onCustomEvent("construction:options-open",options);
  api.onCustomEvent("door:cross-state",Doors.stateChanged);
  api.onCustomEvent("ghosthousing:crossing-started",Doors.started);
  api.onCustomEvent("ghosthousing:crossing-finished",Doors.finished);
  api.onBeforeObjectInteraction(interact);
  api.onInterfaceActionClick(Interface.click);
  api.onInterfaceActionClick(Panels.click);
  api.onInterfaceActionClick(require("./Preview.GhostHousing").click);
  api.onInterfaceActionClick(StallInterface.click);
  api.onCustomEvent("interface:closed",require("./Preview.GhostHousing").closed);
  api.onCustomEvent("interface:closed",Interface.closed);
  api.onCustomEvent("interface:closed",StallInterface.closed);
  api.onItemAction(require("./FurnitureItems.GhostHousing").action);
  api.onItemOnObject(Stall.useItem,{before:true});
  api.registerCommand("housing",command,api.core.PlayerRights.NONE,"Buy, visit and decorate in-world homes");
  api.registerCommand("homecreate",createHouse,api.core.PlayerRights.ADMINISTRATOR,"Name, preview and register an in-world housing property");
  api.registerCommand("homeclear",clearHouse,api.core.PlayerRights.ADMINISTRATOR,"Remove this housing property and return its owner's furniture");
  api.registerCommand("housing-register",author,api.core.PlayerRights.ADMINISTRATOR,"Preview the building behind an exterior door");
}

function clearHouse({player}){safe(player,()=>{const property=View.propertyAt(player.getLocation());if(!property)throw new Error("Stand inside the housing property to remove it.");return Ownership.erase(player,property);});return true;}
function unregisterProperty(property) {
  const sign=ctx.signs.get(property.id);if(sign){ctx.core.ObjectManager.deregister(sign,true);ctx.signProperties.delete(sign);ctx.signs.delete(property.id);}
  const layer=ctx.layers.get(property.id);layer?.destroy();ctx.layers.delete(property.id);
  for(const [tile,row]of ctx.doors)if(row.property===property)ctx.doors.delete(tile);
  for(const [tile,row]of ctx.doorLayouts)if(row.property===property) {
    ctx.doorCrossings.delete(row.layout.id);
    ctx.doorLayouts.delete(tile);
  }
  for(const [tile,row]of ctx.openDoors)if(row.property===property)ctx.openDoors.delete(tile);
  for(const tile of property.tiles)ctx.tileProperties.delete(tile);
  ctx.properties.delete(property.id);broadcast();
}
module.exports={broadcast,attach,initialize,registerSigns,purchase,addProperty,command,author,updateSign,recordAt,clearHouse,unregisterProperty};
