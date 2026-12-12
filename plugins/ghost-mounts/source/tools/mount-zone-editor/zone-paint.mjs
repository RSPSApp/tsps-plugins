const key=([x,y])=>`${x},${y}`;
const points=set=>[...set].map(value=>value.split(',').map(Number));
export function contains(points,x,y){let inside=false;for(let i=0,j=points.length-1;i<points.length;j=i++){
  const [ax,ay]=points[j],[bx,by]=points[i];
  if((x-ax)*(by-ay)===(y-ay)*(bx-ax)&&x>=Math.min(ax,bx)&&x<=Math.max(ax,bx)&&y>=Math.min(ay,by)&&y<=Math.max(ay,by))return true;
  if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
}return inside;}
/** Polygon edits remain sparse, so even a large coastline polygon can be erased by brush. */
export function paint(zone,tiles,erase=false){
  const added=new Set((zone.shape==='tiles'?zone.tiles:zone.addTiles??[]).map(key)),removed=new Set((zone.eraseTiles??[]).map(key));
  for(const tile of tiles){const k=key(tile);if(erase){added.delete(k);if(zone.shape==='polygon'&&contains(zone.points,tile[0]+.5,tile[1]+.5))removed.add(k);}else{added.add(k);removed.delete(k);}}
  if(added.size>32768||removed.size>32768)throw new Error('This zone reached its 32768-tile brush limit. Start another zone.');
  if(zone.shape==='tiles')zone.tiles=points(added);else{zone.addTiles=points(added);zone.eraseTiles=points(removed);}
  return zone;
}
/** Erase the map coverage, including every overlapping record, without a selection. */
export function eraseZones(document,tiles){
  if(!tiles.length)return 0;
  let changed=0;
  const zones=document.zones.flatMap(zone=>{
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(const [x,y]of [...(zone.shape==='tiles'?zone.tiles:zone.points),...(zone.addTiles??[])]){
      minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
    }
    const footprint=tiles.filter(([x,y])=>x>=minX&&x<=maxX&&y>=minY&&y<=maxY);
    if(!footprint.length)return[zone];
    const next=paint({...zone},footprint,true);
    const touched=zone.shape==='tiles'?next.tiles.length!==zone.tiles.length
      :next.addTiles.length!==(zone.addTiles??[]).length||next.eraseTiles.length!==(zone.eraseTiles??[]).length;
    if(!touched)return[zone];
    changed++;
    return next.shape==='tiles'&&!next.tiles.length?[]:[next];
  });
  // Keep the entire operation atomic if one of the polygon edit limits rejects it.
  if(changed)document.zones=zones;
  return changed;
}
/** Small fills use exactly the same editable tiles as a brush stroke. */
export function fillTiles(polygon){
  const xs=polygon.map(p=>p[0]),ys=polygon.map(p=>p[1]),tiles=[];
  if((Math.max(...xs)-Math.min(...xs))*(Math.max(...ys)-Math.min(...ys))>4000000)return null;
  for(let x=Math.min(...xs);x<Math.max(...xs);x++)for(let y=Math.min(...ys);y<Math.max(...ys);y++){
    if(contains(polygon,x+.5,y+.5)){tiles.push([x,y]);if(tiles.length>32768)return null;}
  }
  return tiles;
}
