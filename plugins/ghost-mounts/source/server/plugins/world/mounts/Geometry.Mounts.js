"use strict";
// Vertex bounds from the native model formats, following client/rs/model/ModelData.ts.
// Faces, textures and animation weights are not needed for static scenery clearance.
function modelBounds(data){
  const b=Uint8Array.from(data),length=b.length;
  function reader(offset){return{get offset(){return offset;},byte(){if(offset>=length)throw new Error('Truncated model');return b[offset++];},word(){return(this.byte()<<8)|this.byte();},smart(){return b[offset]<128?this.byte()-64:this.word()-49152;}};}
  const tail=b[length-2]===255?b[length-1]:0;
  const version=tail===253?3:tail===254?2:tail===255?1:0;
  const h=reader(length-(version===3?26:version?23:18));
  const vertices=h.word(),faces=h.word(),textures=h.byte(),flags=h.byte(),priority=h.byte(),alpha=h.byte(),skins=h.byte();
  if(vertices===0)return {minX:0,maxX:0,minY:0,maxY:0,minZ:0,maxZ:0};
  let hasTextures=0,vertexSkins,extra=0;
  if(version===1||version===3){hasTextures=h.byte();vertexSkins=h.byte();if(version===3)h.byte();}
  else{vertexSkins=h.byte();if(version===2)h.byte();}
  const xLength=h.word(),yLength=h.word();h.word();const indices=h.word();
  const textureIndices=version===1||version===3?h.word():0;
  if(version===2||version===3)extra=h.word();
  const flagsOffset=version===1||version===3?textures:0;
  let offset=flagsOffset+vertices+faces+(flags&1?faces:0)+(priority===255?faces:0)+(skins?faces:0)
    +(version===2||version===3?extra:vertexSkins?vertices:0)+(alpha?faces:0)+indices+faces*2;
  if(version===1||version===3)offset+=(hasTextures?faces*2:0)+textureIndices;
  else offset+=textures*6;
  const x=reader(offset),y=reader(offset+xLength),z=reader(offset+xLength+yLength),f=reader(flagsOffset);
  let px=0,py=0,pz=0;const bounds={minX:Infinity,maxX:-Infinity,minY:Infinity,maxY:-Infinity,minZ:Infinity,maxZ:-Infinity};
  for(let i=0;i<vertices;i++){
    const bits=f.byte();if(bits&1)px+=x.smart();if(bits&2)py+=y.smart();if(bits&4)pz+=z.smart();
    bounds.minX=Math.min(bounds.minX,px);bounds.maxX=Math.max(bounds.maxX,px);bounds.minY=Math.min(bounds.minY,py);bounds.maxY=Math.max(bounds.maxY,py);bounds.minZ=Math.min(bounds.minZ,pz);bounds.maxZ=Math.max(bounds.maxZ,pz);
  }
  if(!Object.values(bounds).every(Number.isFinite))throw new Error('Invalid model bounds');
  return bounds;
}
function createGeometry(core){
  const boundsById=new Map();let models;
  function bounds(id){
    if(boundsById.has(id))return boundsById.get(id);
    let value;
    try{models??=core.CacheIndexDat2.fromStore(7,core.CachePipeline.getStore());const data=models.getFile(id,0)?.data;value=data?modelBounds(data):null;}catch{value=null;}
    boundsById.set(id,value);if(boundsById.size>8192)boundsById.delete(boundsById.keys().next().value);return value;
  }
  return {bounds,objects(bytes){
    const rows=[];if(!bytes)return rows;let offset=0,id=-1;
    const byte=()=>{if(offset>=bytes.length)throw new Error('Truncated scenery');return bytes[offset++];};
    const smart=()=>bytes[offset]<128?byte():(byte()<<8|byte())-32768;
    for(;;){let delta=0,part;do{part=smart();delta+=part;}while(part===32767);if(!delta)break;id+=delta;let packed=0;
      for(;;){const step=smart();if(!step)break;packed+=step-1;const info=byte(),type=info>>2,rotation=info&3;
        const loc=core.CacheDefinitions?.getObject?.(id);if(!loc)continue;
        const modelIds=loc.models?.flat()??loc.modelIds??[];
        let top=0;for(const model of modelIds){const value=bounds(model);if(value===null){top=Infinity;break;}top=Math.max(top,Math.max(0,-value.minY)*(loc.modelSizeHeight??128)/128-(loc.offsetY??0));}
        // Walk-through ground details neither block the sky nor force altitude changes.
        if(top<=64)continue;
        let width=loc.sizeX??1,depth=loc.sizeY??1;if(rotation&1)[width,depth]=[depth,width];
        rows.push({x:(packed>>6)&63,y:packed&63,plane:packed>>12,top,width,depth,type});
      }
    }return rows;
  }};
}
module.exports={modelBounds,createGeometry};
