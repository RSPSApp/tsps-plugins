"use strict";
const ctx=require("./Context.GhostHousing");
const View=require("./View.GhostHousing");
const {key,at,floorContains}=require("./Properties.GhostHousing");
const {placementAngle,transformParts,coveredTiles,normalizeAngle}=require("./Transform.GhostHousing");
const {randomUUID}=require("node:crypto");

function owned(player) {
  const area=View.housingArea(player), home=area&&ctx.store.get().homes[area.property.id];
  return home&&require("./Ownership.GhostHousing").owner(player,area.property)&&!require("./Ownership.GhostHousing").busy(area.property)?{area,home}:null;
}

function layout(buildable) {
  const row=ctx.catalogue.find(row=>row.key===buildable.key);
  if(row?.locs?.length) {
    const parts=row.locs;
    const first=parts[0];
    // Several POH hotspots stamp copies of a wall prop around the whole room.
    // In a world home the player places one chart, shelf, lamp or throne at a time.
    const repeatedWallProp=parts.every(part=>part.id===first.id && part.type>=4 && part.type<=8);
    if(repeatedWallProp || ["LAMP","SHELVES","THRONE"].includes(row.hotspotKey)) {
      return [{...first,dx:0,dy:0}];
    }
    // Each tool rack supplies different tools. Keep all the shelves, arranged on one wall.
    if(row.hotspotKey==="TOOLS")return parts.map((part,dx)=>({...part,dx,dy:0,face:first.face}));
    return structuredClone(parts);
  }
  const id=buildable.objectIds.find(id=>id>=0),native=ctx.core.CacheDefinitions.getObject(id);
  if(!native)throw new Error("This furniture has no model in the active cache.");
  const types=native.types??[];
  return [{id,dx:0,dy:0,type:types.includes(10)||!types.length?10:types[0],face:0}];
}

/** Old trophy items and placements become the matching display with its trophy installed. */
function recoverFurniture(record) {
  const legacy = ctx.catalogue.find(row=>row.key===record.key)?.legacyDisplay;
  if (!legacy) return record;
  const {key,trophy,displayObjectId}=legacy;
  const recipe=ctx.catalogue.find(row=>row.key===key);
  return {...record,key,name:recipe.name,locs:layout(recipe),native:[{trophy,displayObjectId}]};
}

function locSize(loc) {
  const def=ctx.core.ObjectDefinition.forId(loc.id);
  let w=[9,10,11,22].includes(loc.type)?def.getSizeX():1,h=[9,10,11,22].includes(loc.type)?def.getSizeY():1;
  if(loc.face&1)[w,h]=[h,w];
  return {w,h};
}

function rotatedLocs(record) {
  const parts=transformParts(record.locs.map(loc=>{
    const {w,h}=locSize(loc);
    return {...loc,width:w,height:h};
  }),placementAngle(record.angle,record.rotation));
  return record.locs.map((loc,index)=>({...loc,...parts[index]}));
}

function occupiedTiles(record,solidOnly=false) {
  const tiles=new Set();
  for(const loc of rotatedLocs(record)) {
    if(solidOnly&&!ctx.core.ObjectDefinition.forId(loc.id).isSolid())continue;
    for(const [dx,dy] of coveredTiles(loc)) tiles.add(key(record.x+dx,record.y+dy,record.plane));
  }
  return tiles;
}

function validateAngle(angle) {
  if(!Number.isInteger(angle)||angle<0||angle>=360||angle%5)throw new Error("Choose an orientation in 5° steps.");
  return angle;
}

function protectedTiles(area) {
  const property = area.property;
  const tiles = new Set(property.doors.flatMap(door => [key(...door.inside), key(...door.outside)]));
  const navigation = require("./Navigation.GhostHousing");
  const {footprint} = require("./Layer.GhostHousing");
  for (const object of area.scenery) {
    const isClimb = navigation.usable(property, object);
    if (!isClimb && (![10, 11, 22].includes(object.getType()) || area.removed.has(View.objectIdentity(object)))) continue;
    const {x, y, z, w, h} = footprint(object);
    const margin = isClimb ? 1 : 0;
    for (let dx = -margin; dx < w + margin; dx++) {
      for (let dy = -margin; dy < h + margin; dy++) tiles.add(key(x + dx, y + dy, z));
    }
  }
  return tiles;
}

function validateOffset(x = 0, y = 0) {
  if (![x, y].every(value => Number.isInteger(value) && value >= -64 && value <= 64 && value % 16 === 0)) {
    throw new Error("Adjust placement in eighths of a tile.");
  }
}

function sceneSlots(record) {
  return rotatedLocs(record).map(loc => key(record.x + loc.dx, record.y + loc.dy, record.plane) + "," + loc.type);
}

function validate(area, record, ignoring = null) {
  validateOffset(...(record.offset ?? []));
  validateAngle(placementAngle(record.angle,record.rotation));
  const tiles = occupiedTiles(record), property = area.property;
  const floor = property.floors.find(f => floorContains(f, record.x,record.y,record.plane));
  if (!floor || [...tiles].some(tile => !floorContains(floor, ...tile.split(",").map(Number))) ||
    rotatedLocs(record).some(loc=>!floorContains(floor,record.x+loc.dx,record.y+loc.dy,record.plane))) {
    throw new Error("The entire piece must fit inside one floor.");
  }
  if ([...tiles].some(tile => area.protectedTiles.has(tile))) throw new Error("Keep doors, stairs and ladders clear.");
  const others = ctx.store.get().homes[property.id].furniture.filter(f => f.id !== ignoring);
  const solid = occupiedTiles(record, true);
  if (others.some(f => [...occupiedTiles(f, true)].some(tile => solid.has(tile)))) throw new Error("There is already furniture there.");
  for (const player of area.getPlayers()) {
    if (tiles.has(key(...at(player.getLocation())))) throw new Error("Someone is standing there.");
  }
  if (others.length >= 150 || others.reduce((n, f) => n + f.locs.length, record.locs.length) > 384) {
    throw new Error("This home has reached its furniture limit.");
  }
  const slots = new Set(sceneSlots(record));
  if (others.some(f => sceneSlots(f).some(slot => slots.has(slot)))) throw new Error("There is already furniture in that scene slot.");
  return true;
}

function setBuildMode(player, enabled, notify = true) {
  if (enabled) {
    const ownership=owned(player);
    if(!ownership)throw new Error("Enter your own home to enable building mode.");
    if(!ctx.buildMode.has(player))ctx.api.emitCustomEvent("construction:extinguish-fireplaces",{house:ownership.area});
    ctx.buildMode.add(player);
  } else {
    ctx.buildMode.delete(player);
    ctx.selection.delete(player);
  }
  if (notify) {
    View.sendState(player);
    require("./Panels.GhostHousing").refresh(player);
  }
}

function requireBuildMode(player) {
  const ownership = owned(player);
  if (!ownership || !ctx.buildMode.has(player)) throw new Error("Enable building mode in your own home first.");
  return ownership;
}

function refresh(property) {
  require("./Layer.GhostHousing").layerFor(property).rebuild();
  View.updateSceneryViewers();
  for(const player of ctx.core.World.getPlayers())if(player&&View.selected(player,property))View.sendState(player);
}

function select(player,id,{packed=false,upgrade=null}={}) {
  if(!owned(player))throw new Error("Enter your own home to decorate it.");
  const row=ctx.catalogue.find(row=>row.key===id);
  if(!row)throw new Error("Choose furniture from the Construction catalogue.");
  const rules=require("./Catalogue.GhostHousing");
  const creative=require("./Ownership.GhostHousing").admin(player)&&ctx.creative.has(player);
  if(!packed&&!rules.worldCompatible(row))throw new Error("That furniture requires the layout of a player-owned house.");
  if(!packed&&!upgrade&&!rules.canPlaceNew(row,creative))throw new Error("Use Upgrade on the furniture this piece replaces.");
  setBuildMode(player, true, false);
  const ownership=owned(player),origin=at(player.getLocation());
  const initial=upgrade?[upgrade.x,upgrade.y,upgrade.plane]:initialPlacement(ownership.area,origin,layout(row));
  ctx.selection.set(player,{key:row.key,name:row.name,rotation:upgrade?.rotation??0,angle:upgrade?.angle,
    upgrading:!!upgrade,token:randomUUID(),origin:initial});
  View.sendState(player);
  require("./Panels.GhostHousing").refresh(player);
  player.getPacketSender().sendInterfaceRemoval();
  if(!upgrade)player.sendMessage(`Drag the arrows to move ${row.name}. Rotate it, then choose Build.`);
  if(row.chapelBurner)player.sendMessage("Place one incense burner near each end of an altar for the full Prayer XP bonus.");
}

function initialPlacement(area,origin,locs) {
  const floor=area.property.floors.find(f=>floorContains(f,...origin));
  if (!floor) throw new Error("Stand on a floor in your home first.");
  const candidates=floor.rows.flatMap(([y,a,b])=>Array.from({length:b-a+1},(_,i)=>[a+i,y,origin[2]]));
  candidates.sort((a,b)=>Math.hypot(a[0]-origin[0],a[1]-origin[1])-Math.hypot(b[0]-origin[0],b[1]-origin[1]));
  for(const [x,y,plane] of candidates){
    try { validate(area,{id:"preview",x,y,plane,rotation:0,locs});return [x,y,plane]; }
    catch {}
  }
  return origin;
}

function selectPacked(player,item,payload) {
  payload=recoverFurniture(payload);
  select(player,payload.key,{packed:true});
  ctx.selection.get(player).packed=item;
  ctx.selection.get(player).payload=payload;
}

function canReachFloor(player, property, x, y, plane) {
  if (![x,y,plane].every(Number.isInteger)) return false;
  return property.floors.some(floor => floorContains(floor, ...at(player.getLocation())) && floorContains(floor, x, y, plane));
}

function place(player,x,y,plane,offsetX=0,offsetY=0) {
  const ownership=owned(player),selected=ctx.selection.get(player);
  if(!ownership||!selected||!ctx.buildMode.has(player))throw new Error("Select furniture inside your own home first.");
  if (!canReachFloor(player, ownership.area.property, x, y, plane)) throw new Error("Choose a tile on your current floor.");
  const {area}=ownership;
  const origin=player.getLocation().clone();
  const rotation=selected.rotation, angle=selected.angle, offset=[offsetX,offsetY];
  const row=ctx.catalogue.find(row=>row.key===selected.key);
  const previous=ownership.home.furniture.find(f=>f.x===x&&f.y===y&&f.plane===plane&&f.key===row?.upgradeFrom);
  const valid=()=>owned(player)?.area===area&&ctx.selection.get(player)===selected&&selected.rotation===rotation&&selected.angle===angle&&player.getLocation().equals(origin)&&(!previous||ctx.store.get().homes[area.property.id].furniture.some(f=>f.id===previous.id&&f.key===previous.key&&f.x===x&&f.y===y&&f.rotation===previous.rotation&&f.angle===previous.angle));
  // Reject impossible layouts before a timed nail sequence consumes anything.
  validate(area,{id:"preview",key:row.key,x,y,plane,rotation,angle,offset,locs:layout(row)},previous?.id);
  if(selected.packed) {
    const slot=player.getInventory().getItems().indexOf(selected.packed);
    if(slot<0||selected.packed.amount<1)throw new Error("Withdraw that furniture item into your inventory first.");
    const record={id:randomUUID(),key:row.key,name:row.name,x,y,plane,rotation,angle,offset,locs:layout(row),native:structuredClone(selected.payload.native),creative:selected.payload.creative};
    validate(area,record);
    return require("./Ownership.GhostHousing").placePacked(player,area,record,selected.packed);
  }
  const creative=require("./Ownership.GhostHousing").admin(player)&&ctx.creative.has(player);
  const event={player,key:selected.key,previous:previous?.key,creative,handled:false,valid,onBuilt:()=>{ctx.selection.delete(player);refresh(area.property);player.sendMessage(`You build ${selected.name}.`);},install:buildable=>{
    try {
    const made=ctx.catalogue.find(row=>row.key===(buildable.savesAs??buildable.key))??buildable;
    const record={id:randomUUID(),key:made.key,name:made.name,x,y,plane,rotation,angle,offset,locs:layout(made),native:structuredClone(previous?.native??[]),creative:creative||previous?.creative===true};
    validate(area,record,previous?.id);
    ctx.store.commit(state=>{const home=state.homes[area.property.id];home.furniture=home.furniture.filter(f=>f.id!==previous?.id);home.furniture.push(record);});
    return true;
    } catch(error) {player.sendMessage(error.message);return false;}
  }};
  ctx.api.emitCustomEvent("construction:world-build",event);
}

function manipulate(player,id,action,x,y,plane,rotation,offsetX,offsetY,angle) {
  const ownership=requireBuildMode(player);
  const record=ownership.home.furniture.find(f=>f.id===id);if(!record)throw new Error("That furniture has changed.");
  const usedObjects = new Set([...ownership.area.furnitureUsers.values()].map(({object})=>object));
  if (record.locs.some((_loc, index) => usedObjects.has(ownership.area.built.get(`${id}:${index}`)))) {
    throw new Error("Someone is using that furniture.");
  }
  for (const entry of ownership.area.furnitureEntries()) {
    if (entry.recordId === id && ownership.area.hiddenFurniture.has(entry.furniture)) {
      throw new Error("Return this furniture to its original state before moving or removing it.");
    }
  }
  if(action==="remove") {
    if(require("./Stall.GhostHousing").returnStock(record).length)throw new Error("Withdraw the stall's listings before packing it.");
    for(const entry of ownership.area.furnitureEntries().filter(e=>e.recordId===id)) {
      const problem=ownership.area.canRemoveFurniture(entry.location,entry.objectId,entry.furniture.type);
      if(problem)throw new Error(problem);
    }
    const Items=require("./FurnitureItems.GhostHousing"), Delivery=require("./Delivery.GhostHousing");
    const {area,home}=ownership;
    const native=record.locs.map((_,index)=>area.nativeFurniture.get(`${id}:${index}`)?.furniture ?? record.native?.[index] ?? {});
    const item=Items.pack({...record,native});
    ctx.store.commit(state=>{
      state.homes[area.property.id].furniture=state.homes[area.property.id].furniture.filter(f=>f.id!==id);
      Delivery.queue(state,home.owner,home.profile,[item],randomUUID(),true);
    });
    refresh(area.property);
    return Delivery.deliver(home.owner,home.profile);
  } else {
    const nextAngle=action==="transform"?angle:action==="rotate"?normalizeAngle(placementAngle(record.angle,record.rotation)+45):record.angle;
    if(nextAngle!==undefined)validateAngle(nextAngle);
    const next={...record,angle:nextAngle,offset:offsetX===undefined&&offsetY===undefined?record.offset:[offsetX,offsetY],rotation:nextAngle!==undefined?(Math.round(nextAngle/90)&3):action==="transform"?rotation:record.rotation,
      x:["move","transform"].includes(action)?x:record.x,y:["move","transform"].includes(action)?y:record.y,plane:["move","transform"].includes(action)?plane:record.plane};
    if(![next.x,next.y,next.plane,next.rotation].every(Number.isInteger)||next.rotation<0||next.rotation>3||!canReachFloor(player,ownership.area.property,next.x,next.y,next.plane))throw new Error("Choose an interior floor tile.");
    validate(ownership.area,next,id);
    ctx.store.commit(state=>{const list=state.homes[ownership.area.property.id].furniture;list[list.findIndex(f=>f.id===id)]=next;});
  }
  refresh(ownership.area.property);
}

function requestRemove(player,id) {
  requireBuildMode(player);
  ctx.api.sendMultiChatboxPrompt(player,"Pack this furniture away?","Yes",()=>{
    try{manipulate(player,id,"remove").catch(error=>player.sendMessage(error.message));}catch(error){player.sendMessage(error.message);}
  },"No",()=>{});
}

function sceneFurniture(player) {
  const area=View.housingArea(player);
  return area?ctx.store.get().homes[area.property.id]?.furniture??[]:[];
}

module.exports={protectedTiles,sceneSlots,setBuildMode,requireBuildMode,validateAngle,validateOffset,selectPacked,requestRemove,owned,select,place,manipulate,sceneFurniture,refresh,layout,recoverFurniture,occupiedTiles,validate,rotatedLocs};
