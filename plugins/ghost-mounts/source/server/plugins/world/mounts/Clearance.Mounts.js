"use strict";
const {createGeometry}=require("./Geometry.Mounts");
// Surfaces on upper planes can be walkable, so collision flags alone cannot prove open sky.
function upperSurfaces(bytes, modern) {
  const floors=new Uint8Array(4096);let offset=0;
  const byte=()=>{if(offset>=bytes.length)throw new Error("Truncated mount terrain data");return bytes[offset++];};
  const word=()=>modern?(byte()<<8)|byte():byte();
  for(let z=0;z<4;z++)for(let x=0;x<64;x++)for(let y=0;y<64;y++){
    let surface=false;
    for(;;){
      const op=word();
      if(op===0)break;
      if(op===1){byte();break;}
      if(op<=49){if(word()>0)surface=true;}
      else if(op>81)surface=true;
    }
    if(z>0&&surface)floors[x*64+y]|=1<<z;
  }
  return floors;
}
function createClearance(core){
  const cache=new Map(),geometry=createGeometry(core);
  function surfaces(p){
    const id=((p.x>>6)<<8)|(p.y>>6);
    let entry=cache.get(id);
    if(entry)return entry;
    const replacement=core.MapRegionReplacementManager.getReplacementMapData(id);
    const data=replacement?.terrainData??core.CacheMaps.getRegion(id)?.terrainData;
    if(!data)return null;
    try{
      entry={floors:upperSurfaces(data,core.CachePipeline.getActive().revision>=209),
        objects:replacement?.objectData??core.CacheMaps.getRegion(id)?.objectData};
    }catch{return null;}
    cache.set(id,entry);while(cache.size>64)cache.delete(cache.keys().next().value);
    return entry;
  }
  return {
    invalidate:({regionId})=>cache.delete(regionId),
    headroom(p){
      const entry=surfaces(p);if(!entry)return 0;
      const bits=entry.floors[(p.x&63)*64+(p.y&63)];
      for(let z=1;z<4;z++)if(bits&(1<<z))return z*240;
      return core.RegionManager.getRegion(p.x,p.y)?.isUnderRoof?.(p.x,p.y,0)?240:Infinity;
    },
    highest(p){
      const floors=surfaces(p);if(!floors)return null;
      const bits=floors.floors[(p.x&63)*64+(p.y&63)];
      for(let z=3;z>0;z--)if(bits&(1<<z))return z;
      return 0;
    },
    top(p){
      const entry=surfaces(p);if(!entry)return null;
      if (!entry.tops) {
        try {
          const tops = new Float32Array(4096);
          for (const object of geometry.objects(entry.objects)) {
            for (let dx=0;dx<object.width;dx++)for(let dy=0;dy<object.depth;dy++){
              const x=object.x+dx,y=object.y+dy;
              if(x<64&&y<64)tops[x*64+y]=Math.max(tops[x*64+y],object.plane*240+object.top);
            }
          }
          entry.tops = tops;
          entry.objects = undefined;
        } catch { return null; }
      }
      return Math.max(this.highest(p)*240,entry.tops[(p.x&63)*64+(p.y&63)]);
    },
    openSky(p){
      if(this.highest(p)!==0||(this.top(p)??Infinity)>128)return false;
      const region=core.RegionManager.getRegion(p.x,p.y);
      for(let z=0;z<4;z++)if(region?.isUnderRoof(p.x,p.y,z))return false;
      return true;
    },
  };
}
module.exports={upperSurfaces,createClearance};
