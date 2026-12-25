"use strict";
const MAX_PROPERTY_TILES = 2048;
const key = (x, y, z) => `${x},${y},${z}`;
const at = location => [location.getX(), location.getY(), location.getZ()];

function prepare(definition) {
  if (!/^[a-z0-9-]{1,60}$/.test(definition.id) || !definition.name || !Number.isSafeInteger(definition.price) || definition.price < 1)
    throw new Error("Invalid housing property");
  const tiles = new Set();
  for (const floor of definition.floors) for (const [y, minX, maxX] of floor.rows) {
    if (![floor.plane, y, minX, maxX].every(Number.isInteger) || floor.plane < 0 || floor.plane > 3 || maxX < minX || maxX - minX > 128)
      throw new Error("Invalid housing floor");
    for (let x = minX; x <= maxX; x++){const tile=key(x,y,floor.plane);if(tiles.has(tile))throw new Error("Housing floors must not overlap");tiles.add(tile);}
  }
  if (!tiles.size || tiles.size > MAX_PROPERTY_TILES) throw new Error("Housing footprint exceeds its tile budget");
  for (const door of definition.doors) {
    if (!tiles.has(key(...door.inside)) || tiles.has(key(...door.outside)) ||
      door.inside[2] !== door.outside[2] || Math.abs(door.inside[0] - door.outside[0]) + Math.abs(door.inside[1] - door.outside[1]) !== 1)
      throw new Error("A property door must connect an interior tile to the street");
  }
  return { ...definition, tiles, contains: location => tiles.has(key(...at(location))) };
}

/** Use wall edges, not walking collision: furniture must not divide a property's rooms.
 * Closed doors connect rooms and balconies. A shared wall without a door never does.
 */
function edgeSides(x,y,z,face) {
  return [[[x-1,y,z],[x,y,z]],[[x,y,z],[x,y+1,z]],[[x,y,z],[x+1,y,z]],[[x,y-1,z],[x,y,z]]][face&3];
}
function tileRows(tiles,plane) {
  const byY=new Map();
  for(const tile of tiles){const [x,y,z]=tile.split(",").map(Number);if(z!==plane)continue;const xs=byY.get(y)??[];xs.push(x);byY.set(y,xs);}
  return [...byY].sort(([a],[b])=>a-b).flatMap(([y,xs])=>{
    xs.sort((a,b)=>a-b);let first=xs[0],last=first;const rows=[];
    for(const x of xs.slice(1)){if(x>last+1){rows.push([y,first,last]);first=x;}last=x;}
    rows.push([y,first,last]);return rows;
  });
}
/** Stable cache locs: an open live door must not erase a room boundary. */
function cacheObjectsAt(core,x,y,z) {
  const region=core.getTemplateRegion?.(((x>>6)<<8)|(y>>6));if(!region?.chunks||!core.GameObject)return null;
  const chunk=(z<<6)|(((x&63)>>3)<<3)|((y&63)>>3);
  return (region.chunks[chunk]??[]).filter(loc=>loc.localX===(x&63)&&loc.localY===(y&63)).map(loc=>new core.GameObject(loc.id,new core.Location(x,y,z),loc.type,loc.face,null));
}
function floorContains(floor,x,y,z){return floor.plane===z&&floor.rows.some(([row,a,b])=>row===y&&x>=a&&x<=b);}
const ADJACENT = [[-1,0],[1,0],[0,-1],[0,1]];
function terrainFlags(core,x,y,z) {
  const region=core.getTemplateRegion?.(((x>>6)<<8)|(y>>6));
  const index=(z<<12)|((x&63)<<6)|(y&63);
  return region?.floorTiles?.[index]===1 ? region.settings[index] : undefined;
}

/** Add supported perimeter nooks without flooding into adjacent blocked roof surfaces. */
function fillBalconyGaps(core, floorTiles, balconyTiles, plane, edgeBlocked) {
  const support = new Map();
  for (const address of balconyTiles) {
    const [x,y]=address.split(",").map(Number), from=[x,y,plane];
    for (const [dx,dy] of ADJACENT) {
      const next=[x+dx,y+dy,plane], address=key(...next);
      if (floorTiles.has(address) || !(terrainFlags(core,...next)&1) || edgeBlocked(from,next)) continue;
      support.set(address,(support.get(address)??0)+1);
    }
  }
  const recovered = new Set();
  for (const [tile,count] of support) if (count>=3) {
    floorTiles.add(tile);
    balconyTiles.add(tile);
    recovered.add(tile);
  }
  return recovered;
}
function canonical(object){const request={object};require("./Context.GhostHousing").api?.emitCustomEvent("door:canonical",request);return request.object;}
function discover(core, door, name, price) {
  door=canonical(door);
  const [x,y,z]=at(door.getLocation()),objects=new Map(),barriers=new Map();
  const indoor=(a,b,plane)=>{
    core.RegionManager.loadMapFiles(a,b);
    return core.RegionManager.getRegion(a,b)?.isUnderRoof(a,b,plane)===true;
  };
  const surfaceAt=(a,b,plane,walkable=false)=>{
    const region=core.getTemplateRegion?.(((a>>6)<<8)|(b>>6));
    const index=(plane<<12)|((a&63)<<6)|(b&63);
    return region?.floorTiles?.[index]===1&&(!walkable||(region.settings[index]&1)===0);
  };
  const floorAt=(a,b,plane)=>surfaceAt(a,b,plane,true);
  const objectsAt=(a,b,plane)=>{
    const k=key(a,b,plane);if(!objects.has(k)){core.RegionManager.loadMapFiles(a,b);objects.set(k,(cacheObjectsAt(core,a,b,plane)??core.MapObjects.getObjectsAt(new core.Location(a,b,plane),null)).map(canonical));}return objects.get(k);
  };
  const edgeKey=(a,b)=>[key(...a),key(...b)].sort().join("|");
  const doorway=(a,b)=>[...objectsAt(...a),...objectsAt(...b)].some(object=>{
    if(object.getType()!==0||!/door|gate/i.test(object.getDefinition()?.getName?.()??""))return false;
    return edgeKey(...edgeSides(...at(object.getLocation()),object.getFace()))===edgeKey(a,b);
  });
  const edgeObjects=(a,b)=>{
    const edge=edgeKey(a,b);if(barriers.has(edge))return barriers.get(edge);
    const walls=[];
    for(const object of [...objectsAt(...a),...objectsAt(...b)]) {
      const type=object.getType();if(type<0||type>3)continue;
      const [u,v,w]=at(object.getLocation()),face=object.getFace()&3;
      // Retain both boundaries at corners and diagonal wall segments.
      const faces=type===0?[face]:[face,(face+1)&3];
      if(!faces.some(f=>edgeKey(...edgeSides(u,v,w,f))===edge))continue;
      walls.push(object);
    }
    barriers.set(edge,walls);return walls;
  };
  const blocked=(a,b)=>edgeObjects(a,b).some(object=>!/door|gate/i.test(object.getDefinition()?.getName?.()??""));
  const sides=edgeSides(x,y,z,door.getFace());
  const inside=sides.find(tile=>indoor(...tile)),outside=sides.find(tile=>!indoor(...tile));
  if(!inside||!outside)throw new Error("Choose an exterior door between an indoor floor and the street");
  const floors=[],allTiles=new Set();let lower=[inside];
  for(let plane=z;plane<=3;plane++) {
    const seed=plane===z?inside:lower.map(([a,b])=>[a,b,plane]).find(tile=>indoor(...tile)&&floorAt(...tile));
    if(!seed)break;
    const seen=new Set(),queued=new Set([key(...seed)]),queue=[seed],balconies=new Set();
    for(let i=0;i<queue.length;i++) {
      const tile=queue[i],[a,b]=tile,k=key(...tile);
      if(Math.abs(a-x)>32||Math.abs(b-y)>32||allTiles.size+seen.size>=MAX_PROPERTY_TILES)throw new Error("Building needs a reviewed footprint");
      seen.add(k);if(!indoor(...tile))balconies.add(k);
      for(const [da,db] of [[-1,0],[1,0],[0,-1],[0,1]]) {
        const next=[a+da,b+db,plane],nk=key(...next);
        const nextIndoor=indoor(...next);
        if(queued.has(nk)||!(nextIndoor||(plane>z&&floorAt(...next)))||blocked(tile,next))continue;
        // Upper roof overlays can touch other buildings. Only an actual doorway may
        // connect an enclosed room to an outdoor balcony, never a roof flag alone.
        if(indoor(...tile)!==nextIndoor&&!doorway(tile,next))continue;
        queued.add(nk);queue.push(next);
      }
    }
    // A covered balcony can carry indoor flags. Split rooms at every wall/door,
    // then identify compartments bounded by exterior non-projectile railings.
    const remaining=new Set(seen);
    while(remaining.size) {
      const component=[],pending=[remaining.values().next().value];let railEdges=0;
      remaining.delete(pending[0]);
      for(let n=0;n<pending.length;n++) {
        const current=pending[n],tile=current.split(",").map(Number),[a,b]=tile;component.push(current);
        for(const [da,db]of [[-1,0],[1,0],[0,-1],[0,1]]) {
          const next=[a+da,b+db,plane],nk=key(...next),walls=edgeObjects(tile,next);
          const outsideGround=plane===z||!allTiles.has(key(a+da,b+db,z));
          if(!seen.has(nk)&&outsideGround&&walls.some(object=>object.getDefinition()?.isImpenetrable?.()===false&&!/door|gate|window/i.test(object.getDefinition()?.getName?.()??"")))railEdges++;
          if(remaining.has(nk)&&!walls.length){remaining.delete(nk);pending.push(nk);}
        }
      }
      if(railEdges>=2)for(const tile of component)balconies.add(tile);
    }
    const recovered=plane>z?fillBalconyGaps(core,seen,balconies,plane,blocked):new Set();
    if(allTiles.size+seen.size>MAX_PROPERTY_TILES)throw new Error("Building needs a reviewed footprint");
    for(const tile of seen)allTiles.add(tile);
    lower=[...seen].map(k=>k.split(",").map(Number));
    floors.push({plane,level:plane-z,label:plane===z?"Ground":`Floor ${plane-z}`,rows:tileRows(seen,plane),balconies:tileRows(balconies,plane),
      ...(recovered.size?{recoveredBalcony:tileRows(recovered,plane)}:{})});
  }
  // Cellars are often on another map square, not on a lower rendering plane.
  // Follow the navigation plugin's real downward links and flood only that enclosed floor.
  for(let index=0;index<floors.length;index++) {
    const floor=floors[index];
    for(const [row,a,b]of floor.rows)for(let u=a;u<=b;u++)for(const object of objectsAt(u,row,floor.plane)) {
      if(!/ladder|stair|trapdoor|manhole|rope/i.test(object.getDefinition()?.getName?.()??"")&&!(object.getDefinition()?.getActions?.()??[]).some(action=>/climb|descend/i.test(action??"")))continue;
      const request={object,direction:-1,target:null,destination:null};
      require("./Context.GhostHousing").api?.emitCustomEvent("ladders:resolve",request);
      if(!request.target||!request.destination)continue;
      const target=at(request.target.getLocation()),seed=at(request.destination),source=at(object.getLocation());
      if(allTiles.has(key(...seed))||allTiles.has(key(...target)))continue;
      if((floor.level??floor.plane)>=0&&Math.abs(target[0]-source[0])<=32&&Math.abs(target[1]-source[1])<=32)continue;
      const seen=new Set(),pending=[seed],queued=new Set([key(...seed)]);
      for(let n=0;n<pending.length;n++) {
        const tile=pending[n],[a,b,plane]=tile;
        if(Math.abs(a-target[0])>32||Math.abs(b-target[1])>32||allTiles.size+seen.size>=MAX_PROPERTY_TILES)throw new Error("The cellar connects to a larger area and needs a reviewed footprint.");
        // Enclosed cellars include real floor surfaces that cannot be walked on.
        // Their terrain mask is collision, not the outline of the room.
        if(!surfaceAt(...tile))continue;seen.add(key(...tile));
        for(const [da,db]of [[-1,0],[1,0],[0,-1],[0,1]]){const next=[a+da,b+db,plane],nk=key(...next);if(!queued.has(nk)&&surfaceAt(...next)&&!blocked(tile,next)){queued.add(nk);pending.push(next);}}
      }
      if(!seen.size)continue;
      for(const tile of seen)allTiles.add(tile);
      const level=(floor.level??floor.plane)-1,offset=floor.offset??[0,0];
      floors.push({plane:seed[2],level,label:level===-1?"Basement":`Basement ${-level}`,offset:[source[0]+offset[0]-target[0],source[1]+offset[1]-target[1]],rows:tileRows(seen,seed[2]),balconies:[]});
      if(floors.length>8)throw new Error("This building has too many linked floors; review its footprint.");
    }
  }
  const doors=[];
  const tileSet=new Set(floors.flatMap(f=>f.rows.flatMap(([row,a,b])=>Array.from({length:b-a+1},(_,i)=>key(a+i,row,f.plane)))));
  for(const tile of tileSet) {
    const [a,b,plane]=tile.split(",").map(Number);
    if(plane!==z)continue;
    for(const [da,db] of [[1,0],[-1,0],[0,1],[0,-1],[0,0]]) {
      const location=new core.Location(a+da,b+db,plane);
      for(const object of [...objectsAt(a+da,b+db,plane),...core.MapObjects.getObjectsAt(location,null)]) {
        if(object.getType()!==0 || !/door|gate/i.test(object.getDefinition()?.getName?.()??""))continue;
        const actions=object.getDefinition()?.getActions?.();if(actions?.some(action=>/^close$/i.test(action??""))&&!actions.some(action=>/^open$/i.test(action??"")))continue;
        const [u,v]=at(object.getLocation());
        const sides=[[[u-1,v,plane],[u,v,plane]],[[u,v,plane],[u,v+1,plane]],[[u,v,plane],[u+1,v,plane]],[[u,v-1,plane],[u,v,plane]]][object.getFace()&3];
        const first=tileSet.has(key(...sides[0])),second=tileSet.has(key(...sides[1]));
        if(first===second||doors.some(d=>key(...d.at)===key(u,v,plane)))continue;
        doors.push({at:[u,v,plane],inside:sides[first?0:1],outside:sides[first?1:0]});
      }
    }
  }
  const entry={at:[x,y,z],inside,outside};
  if(!doors.some(d=>key(...d.at)===key(x,y,z)))doors.unshift(entry);
  // Mount on a plain exterior wall, using the wall's own face and anchor.
  const walls=[];
  for(let a=x-4;a<=x+4;a++)for(let b=y-4;b<=y+4;b++)for(const wall of core.MapObjects.getObjectsAt(new core.Location(a,b,z),null)) {
    if(wall.getType()!==0 || /door|gate/i.test(wall.getDefinition()?.getName?.()??""))continue;
    if(![[1,0],[-1,0],[0,1],[0,-1]].some(([da,db])=>tileSet.has(key(a+da,b+db,z))))continue;
    if(tileSet.has(key(a,b,z))||core.MapObjects.getObjectsAt(new core.Location(a,b,z),null).some(o=>o.getType()>=4&&o.getType()<=8))continue;
    walls.push({wall,distance:Math.abs(a-x)+Math.abs(b-y)});
  }
  walls.sort((a,b)=>a.distance-b.distance);
  const wall=walls[0]?.wall;
  const definition = { id:`property-${x}-${y}-${z}`, name, price, floors,discoveryVersion:3,
    doors,sign:wall?at(wall.getLocation()):outside,signFace:wall?wall.getFace():door.getFace() };
  prepare(definition);
  return definition;
}

/** Repair only surfaced collision tiles omitted by the old cellar flood. Preserve reviewed exclusions and additions elsewhere. */
function upgradeCellars(core,definition) {
  if(definition.discoveryVersion>=2||!definition.floors.some(f=>(f.level??f.plane)<0))return definition;
  try {
    let door;
    for(const entry of definition.doors){door=core.MapObjects.getType(new core.Location(...entry.at),0,null);if(door&&/door|gate/i.test(door.getDefinition().getName()))break;door=undefined;}
    if(!door)return definition;
    const found=discover(core,door,definition.name,definition.price),onlyCellars=d=>({...d,doors:[],floors:d.floors.filter(f=>(f.level??f.plane)<0)}),old=prepare(onlyCellars(definition)),next=prepare(onlyCellars(found));
    if([...old.tiles].some(tile=>!next.tiles.has(tile)))return definition;
    const added=[...next.tiles].filter(tile=>!old.tiles.has(tile));
    if(added.some(tile=>{const [x,y,z]=tile.split(",").map(Number),region=core.getTemplateRegion(((x>>6)<<8)|(y>>6)),i=(z<<12)|((x&63)<<6)|(y&63);return !found.floors.some(f=>(f.level??f.plane)<0&&floorContains(f,x,y,z))||region?.floorTiles?.[i]!==1||!(region.settings[i]&1);}))return definition;
    const floors=definition.floors.map(f=>{const matching=found.floors.find(n=>n.level===f.level&&n.offset?.join(",")===f.offset?.join(","));return (f.level??f.plane)<0&&matching?{...f,rows:matching.rows}:f;});
    return {...definition,floors,valuation:undefined,discoveryVersion:2};
  }catch{return definition;}
}

function upgradeBalconies(core, definition) {
  if(definition.discoveryVersion>=3||!definition.floors.some(f=>f.balconies?.length))return definition;
  // Use the same cache wall test as discovery, with the reviewed balcony as the only seed.
  const blocked=(a,b)=>{
    const edge=[key(...a),key(...b)].sort().join("|");
    return [...(cacheObjectsAt(core,...a)??[]),...(cacheObjectsAt(core,...b)??[])].some(object=>{
      const type=object.getType(),face=object.getFace()&3;
      if(type>3||/door|gate/i.test(object.getDefinition()?.getName()??""))return false;
      return (type===0?[face]:[face,(face+1)&3]).some(f=>edgeSides(...at(object.getLocation()),f).map(tile=>key(...tile)).sort().join("|")===edge);
    });
  };
  const tiles=(rows,plane)=>new Set(rows.flatMap(([y,a,b])=>Array.from({length:b-a+1},(_,i)=>key(a+i,y,plane))));
  let changed=false;
  const floors=definition.floors.map(floor=>{
    if ((floor.level??floor.plane)<=0||!floor.balconies?.length)return floor;
    const owned=tiles(floor.rows,floor.plane), balconies=tiles(floor.balconies,floor.plane), previous=owned.size;
    const recovered=fillBalconyGaps(core,owned,balconies,floor.plane,blocked);
    if(owned.size===previous)return floor;
    changed=true;
    return {...floor,rows:tileRows(owned,floor.plane),balconies:tileRows(balconies,floor.plane),recoveredBalcony:tileRows(recovered,floor.plane)};
  });
  if (!changed) return {...definition,discoveryVersion:3};
  return {...definition,floors,valuation:undefined,discoveryVersion:3};
}
module.exports = { prepare, discover, key, at, MAX_PROPERTY_TILES, edgeSides, tileRows, cacheObjectsAt, floorContains,canonical,upgradeCellars,upgradeBalconies };
