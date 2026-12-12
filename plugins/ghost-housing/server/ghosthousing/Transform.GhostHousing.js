"use strict";

// Shared with the browser placement preview. Coordinates are in tiles and angles are clockwise.
const MIN_TILE_COVERAGE = 0.25;
const UNITS_PER_TILE = 128;

/** @param {number} angle */
function normalizeAngle(angle) {
  return ((angle % 360) + 360) % 360;
}

/** @param {number | undefined} angle @param {number} quarter */
function placementAngle(angle, quarter) {
  return angle ?? quarter * 90;
}

/**
 * @param {{dx:number,dy:number,face:number,width:number,height:number}[]} parts
 * @param {number} angle
 */
function transformParts(parts, angle) {
  const width = Math.max(...parts.map(p => p.dx + p.width));
  const height = Math.max(...parts.map(p => p.dy + p.height));
  const turns = Math.round(angle / 90);
  const quarter = turns & 3;
  const yaw = angle - turns * 90;
  const spanX = quarter & 1 ? height : width;
  const spanY = quarter & 1 ? width : height;
  const cosine = Math.cos(yaw * Math.PI / 180);
  const sine = Math.sin(yaw * Math.PI / 180);
  return parts.map(part => {
    let {dx,dy,width:w,height:h} = part;
    if (quarter === 1) [dx,dy] = [dy,width-dx-w];
    if (quarter === 2) [dx,dy] = [width-dx-w,height-dy-h];
    if (quarter === 3) [dx,dy] = [height-dy-h,dx];
    if (quarter & 1) [w,h] = [h,w];
    const cx = dx + w / 2, cy = dy + h / 2;
    const x = cx - spanX / 2, y = cy - spanY / 2;
    const shiftX = Math.round((x*cosine + y*sine + spanX / 2 - cx) * UNITS_PER_TILE);
    const shiftY = Math.round((-x*sine + y*cosine + spanY / 2 - cy) * UNITS_PER_TILE);
    return {dx,dy,width:w,height:h,face:(part.face+quarter)&3,yaw,shiftX,shiftY};
  });
}

/** @param {number[][]} polygon @param {number} axis @param {number} limit @param {number} direction */
function clip(polygon, axis, limit, direction) {
  const result = [];
  for (let i=0;i<polygon.length;i++) {
    const from=polygon[i], to=polygon[(i+1)%polygon.length];
    const a=(from[axis]-limit)*direction, b=(to[axis]-limit)*direction;
    if (a>=0) result.push(from);
    if ((a>=0)!==(b>=0)) {
      const t=a/(a-b);
      result.push([from[0]+t*(to[0]-from[0]),from[1]+t*(to[1]-from[1])]);
    }
  }
  return result;
}

/** @param {number[][]} polygon @param {number} x @param {number} y */
function tileCoverage(polygon,x,y) {
  let clipped=clip(polygon,0,x,1);
  clipped=clip(clipped,0,x+1,-1);
  clipped=clip(clipped,1,y,1);
  clipped=clip(clipped,1,y+1,-1);
  let area=0;
  for(let i=0;i<clipped.length;i++) {
    const a=clipped[i],b=clipped[(i+1)%clipped.length];
    area+=(a[0]-x)*(b[1]-y)-(a[1]-y)*(b[0]-x);
  }
  return Math.abs(area)/2;
}

/** @param {ReturnType<typeof transformParts>[number]} part */
function coveredTiles(part) {
  const tiles=[];
  const {dx,dy,width,height,yaw,shiftX,shiftY}=part;
  if(!yaw) {
    for(let x=dx;x<dx+width;x++)for(let y=dy;y<dy+height;y++)tiles.push([x,y]);
    return tiles;
  }
  const cx=dx+width/2+shiftX/UNITS_PER_TILE,cy=dy+height/2+shiftY/UNITS_PER_TILE;
  const cosine=Math.cos(yaw*Math.PI/180), sine=Math.sin(yaw*Math.PI/180);
  const polygon=[[-width/2,-height/2],[width/2,-height/2],[width/2,height/2],[-width/2,height/2]]
    .map(([x,y])=>[cx+x*cosine+y*sine,cy-x*sine+y*cosine]);
  const xs=polygon.map(p=>p[0]),ys=polygon.map(p=>p[1]);
  for(let x=Math.floor(Math.min(...xs));x<Math.ceil(Math.max(...xs));x++) {
    for(let y=Math.floor(Math.min(...ys));y<Math.ceil(Math.max(...ys));y++) {
      if(tileCoverage(polygon,x,y)+1e-8>=MIN_TILE_COVERAGE)tiles.push([x,y]);
    }
  }
  return tiles;
}

module.exports={normalizeAngle,placementAngle,transformParts,coveredTiles};
