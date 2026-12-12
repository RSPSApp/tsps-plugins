"use strict";
const ctx=require("./Context.GhostHousing");
const Building=require("./Building.GhostHousing");
const {coveredTiles}=require("./Transform.GhostHousing");

const BURNER_END_GAP = 2;
const BURNER_SIDE_GAP = 1.5;
const plain=location=>({x:location.x??location.getX(),y:location.y??location.getY(),z:location.z??location.getZ()});
const floorAt=(area,p)=>area.property.floors.findIndex(f=>f.plane===p.z&&f.rows.some(([y,a,b])=>y===p.y&&p.x>=a&&p.x<=b));

/**
 * Each end of a free-placed altar takes one lit burner. Use the real tiles and the
 * altar's rotated long axis, and keep walls and closed doors between chapels.
 */
function flankingBurners(area, altar, burners) {
  const entries = area.furnitureEntries();
  const target = entries.find(entry => entry.furniture === altar);
  if (!target) return 0;
  const {location, width, height, offset} = target;
  const angle = offset[2] * Math.PI / 180 + (width < height ? Math.PI / 2 : 0);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const halfLength = Math.max(width, height) / 2;
  const halfDepth = Math.min(width, height) / 2;
  const lit = new Set(burners);
  const ends = new Set();
  for (const entry of entries) {
    if (!lit.has(entry.furniture) || entry.position.x !== target.position.x || entry.position.plane !== location.z) continue;
    const dx = entry.location.x - location.x - (width - 1) / 2;
    const dy = entry.location.y - location.y - (height - 1) / 2;
    const along = dx * cos - dy * sin;
    const across = dx * sin + dy * cos;
    const endDistance = Math.abs(along);
    if (endDistance + 1e-8 < halfLength || endDistance > halfLength + BURNER_END_GAP ||
        Math.abs(across) > halfDepth + BURNER_SIDE_GAP) continue;
    if (!ctx.core.RegionManager.canProjectileAttackBounds(entry.location, location, 1, 1, width, height, area)) continue;
    ends.add(Math.sign(along));
  }
  return ends.size;
}

/** Native Construction furniture state, with real world coordinates instead of a POH grid. */
function reset(area) {
  for (const npc of area.furnitureActors?.keys() ?? []) {
    ctx.api.emitCustomEvent("construction:external-detach-actor", {house:area, npc});
  }
  area.furnitureActors=new Map();
  area.furnitureUsers=new Map();
  area.nativeFurniture=new Map();
  area.litBurners=new Map();
  area.hiddenFurniture=new Set();
  area.extraObjects=[];
  area.sceneryOverrides?.clear();
  area.buildingMode=false;
  area.save={...ctx.store.get().homes[area.property.id]?.construction,rooms:[]};
}
function attach(area) {
  reset(area);
  Object.defineProperty(area,"ownerUsername",{get:()=>ctx.store.get().homes[area.property.id]?.ownerName});
  Object.defineProperty(area,"owner",{get:()=>area.getPlayers().find(player=>require("./Ownership.GhostHousing").owner(player,area.property))
    ?? [...ctx.core.World.getPlayers()].find(player=>player&&require("./Ownership.GhostHousing").owner(player,area.property)) ?? null});
  area.roomCorner=position=>{
    const rows=area.property.floors[position.x]?.rows??[];
    return new ctx.core.Location(Math.min(...rows.map(r=>r[1])),Math.min(...rows.map(r=>r[0])),position.plane);
  };
  area.getRoomPositionAt=location=>{const p=plain(location),floor=floorAt(area,p);return floor>=0?{x:floor,y:0,plane:p.z}:null;};
  area.getRoom=position=>position?.y===0?area.save.rooms[position.plane]?.[position.x]?.[0]??null:null;
  area.getFurnitureAt=(location,id,type)=>{
    const p=plain(location);
    return [...area.nativeFurniture.values()].find(entry=>entry.location.x===p.x&&entry.location.y===p.y&&entry.location.z===p.z&&entry.furniture.type===type
      && (entry.objectId===id||area.furnitureObjectId(entry.room,entry.furniture)===id))?.furniture??null;
  };
  area.getFurnitureTarget=(location,id)=>{
    const entry=[...area.nativeFurniture.values()].find(e=>e.location.equals(new ctx.core.Location(...Object.values(plain(location))))&&(e.objectId===id||area.furnitureObjectId(e.room,e.furniture)===id));
    return entry?{...entry.furniture,position:entry.position}:null;
  };
  area.getFurnitureAtTarget=target=>Object.values(area.getRoom(target.position)?.furnitureByLocation??{}).find(f=>f.localX===target.localX&&f.localY===target.localY&&f.type===target.type)??null;
  area.furnitureEntries=()=>[...area.nativeFurniture.values()];
  area.countLitBurners=(altar,burners)=>flankingBurners(area,altar,burners);
  area.furnitureObjectId=(_room,furniture)=>{
    const entry=[...area.nativeFurniture.values()].find(e=>e.furniture===furniture);
    return furniture.displayObjectId ?? (entry ? entry.objectId + Number(area.litBurners.has(furniture)) : -1);
  };
  area.hotspotTiles=(position,hotspotKey)=>area.furnitureEntries().filter(e=>e.position.plane===position.plane&&e.position.x===position.x&&e.furniture.hotspotKey===hotspotKey).map(e=>e.location);
  area.hotspotPlacements=(roomKey,hotspotKey)=>area.furnitureEntries().filter(e=>e.furniture.hotspotKey===hotspotKey).map(e=>({id:e.furniture.sourceObjectId,localX:e.furniture.localX,localY:e.furniture.localY,type:e.furniture.type,face:e.face}));
  area.isBuildingFor=player=>ctx.buildMode.has(player);
  area.getEntryLocation=()=>new ctx.core.Location(...area.property.doors[0].inside);
  area.getExitLocation=()=>new ctx.core.Location(...area.property.doors[0].outside);
  area.exitHouse=(player,to)=>{area.leave(player,false);player.moveTo(to??area.getExitLocation());};
  area.saveConstruction=()=>{
    if(area.replacingOwner||!ctx.store.get().homes[area.property.id])return;
    ctx.store.commit(state=>{
      const home=state.homes[area.property.id];
      for(const record of home.furniture)record.native=record.locs.map((loc,index)=>structuredClone(area.nativeFurniture.get(`${record.id}:${index}`)?.furniture??{}));
      const {rooms,...settings}=area.save;home.construction=settings;
    });
  };
  area.redrawFurniture=()=>Building.refresh(area.property);
  area.setFurnitureUser=(player, object, yaw=0)=>{
    if (object) area.furnitureUsers.set(player, {object,yaw});
    else if (!area.furnitureUsers.delete(player)) return;
    for (const viewer of ctx.core.World.getPlayers()) {
      if (viewer && require("./View.GhostHousing").selected(viewer, area.property)) {
        require("./View.GhostHousing").sendState(viewer);
      }
    }
  };
  area.hideFurniture=(furniture, actor, yaw=0)=>{
    if (actor) {
      const entry=area.furnitureEntries().find(e=>e.furniture===furniture);
      const object=entry&&[...area.built.values()].find(o=>o.getLocation().equals(entry.location)&&o.getType()===entry.furniture.type);
      if (object) area.furnitureActors.set(actor, {object,yaw});
    }
    area.hiddenFurniture.add(furniture);
    area.redrawFurniture();
  };
  area.showFurniture=(furniture, actor)=>{
    // The NPC can still be present in the client's current frame until NPC sync removes it.
    const entry=area.furnitureActors.get(actor);
    if (entry) entry.detachedCycle=ctx.core.World.getProcessCycle();
    if (area.hiddenFurniture.delete(furniture)) area.redrawFurniture();
  };
  area.addExtraObject=object=>{
    area.extraObjects.push(object);
    ctx.core.ObjectManager.register(object,true);
    area.rebuildClipping();
    require("./View.GhostHousing").updateSceneryViewers();
  };
  area.removeExtraObject=object=>{
    area.extraObjects=area.extraObjects.filter(o=>o!==object);
    ctx.core.ObjectManager.deregister(object,true);
    area.rebuildClipping();
    require("./View.GhostHousing").updateSceneryViewers();
  };
  area.canRemoveFurniture=(location,id,type)=>{
    const furniture=area.getFurnitureAt(location,id,type);
    if(!furniture)return "That furniture has changed.";
    if(Object.values(furniture.storage??{}).some(amount=>amount>0))return "Empty this storage before removing it.";
    return null;
  };
  area.setFurniture=(target,buildable)=>{
    const entry=area.furnitureEntries().find(e=>e.furniture===area.getFurnitureAtTarget(target));
    if(!entry)return;
    const row=ctx.catalogue.find(r=>r.key===(buildable.savesAs??buildable.key));
    if(!row)return;
    ctx.store.commit(state=>{const record=state.homes[area.property.id].furniture.find(r=>r.id===entry.recordId);Object.assign(record,{key:row.key,name:row.name,locs:Building.layout(row),native:[]});});
    area.rebuild();
  };
  ctx.api.emitCustomEvent("construction:external-context",{house:area});
}

/** Reuse the same furniture references while a seat, menu, or native action holds one. */
function sync(area) {
  const next=new Map(),rooms=Array.from({length:4},()=>[[null]]);
  area.property.floors.forEach((floor,index)=>{rooms[floor.plane][index]=[{roomKey:"PARLOUR",rotation:0,furniture:{},furnitureByLocation:{}}];});
  for(const record of ctx.store.get().homes[area.property.id]?.furniture??[]) {
    const parts=Building.rotatedLocs(record),recipe=ctx.catalogue.find(row=>row.key===record.key),position={x:floorAt(area,{x:record.x,y:record.y,z:record.plane}),y:0,plane:record.plane};
    const corner=area.roomCorner(position);
    const room=rooms[record.plane][position.x][0]??={roomKey:recipe?.roomKey,rotation:0,furniture:{},furnitureByLocation:{}};
    parts.forEach((loc,index)=>{
      const key=`${record.id}:${index}`,location=new ctx.core.Location(record.x+loc.dx,record.y+loc.dy,record.plane);
      const signature=JSON.stringify([record.key,record.x,record.y,record.plane,record.rotation,loc]);
      const old=area.nativeFurniture.get(key);
      const furniture=old?.signature===signature?old.furniture:{...(old?.furniture??record.native?.[index]),buildableKey:record.key,hotspotKey:recipe?.hotspotKey,
        sourceObjectId:loc.sourceObjectId??recipe?.sourceObjectIds?.[index]??recipe?.sourceObjectIds?.[0],localX:location.x-corner.x,localY:location.y-corner.y,type:loc.type,face:loc.face};
      room.furnitureByLocation[key]=furniture;room.furniture[furniture.hotspotKey]=record.key;
      const [dx,dy]=record.offset??[0,0];
      const collisionTiles=loc.yaw&&[9,10,11,22].includes(loc.type)
        ?coveredTiles(loc).map(([x,y])=>[record.x+x,record.y+y]):undefined;
      next.set(key,{recordId:record.id,signature,furniture,room,position,location,face:loc.face,objectId:loc.id,
        width:loc.width,height:loc.height,offset:[dx+loc.shiftX,dy+loc.shiftY,loc.yaw],collisionTiles});
    });
  }
  area.nativeFurniture=next;area.save.rooms=rooms;
  for(const furniture of area.litBurners.keys())if(![...next.values()].some(e=>e.furniture===furniture))area.litBurners.delete(furniture);
}
module.exports={attach,sync,reset};
