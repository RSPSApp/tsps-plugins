"use strict";
const MAX_BYTES = 1024 * 1024;
const EMPTY = { version: 1, zones: [] };
const QUEST_KEY = /^[a-z][a-z0-9_-]{0,99}$/;
const coordinate = n => Number.isInteger(n) && n >= 0 && n < 16384;
function validate(document) {
  if (!document || document.version !== 1 || !Array.isArray(document.zones) || document.zones.length > 256) throw new Error("Expected version 1 and at most 256 zones.");
  const ids = new Set(); let total = 0;
  for (const zone of document.zones) {
    if (!zone || typeof zone.id !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(zone.id) || ids.has(zone.id)
      || typeof zone.name !== "string" || !zone.name.trim() || zone.name.length > 100
      || !["no-fly", "free-flight"].includes(zone.kind) || !["polygon", "tiles"].includes(zone.shape)) throw new Error("Invalid zone identity, name or type.");
    if (zone.requiresQuest !== undefined && (zone.kind !== "no-fly" ||
      typeof zone.requiresQuest !== "string" || !QUEST_KEY.test(zone.requiresQuest))) {
      throw new Error("Choose a valid quest key for the no-fly exclusion.");
    }
    ids.add(zone.id);
    const points = zone.shape === "polygon" ? zone.points : zone.tiles;
    if (!Array.isArray(points) || points.length < (zone.shape === "polygon" ? 3 : 1)
      || points.length > (zone.shape === "polygon" ? 256 : 32768)) throw new Error("A polygon needs 3–256 points; a brush zone needs 1–32768 tiles.");
    for (const p of points) if (!Array.isArray(p) || p.length !== 2 || !p.every(coordinate) || p[1] >= 6400) throw new Error("Use ground-world tile coordinates below y=6400.");
    for(const field of ['addTiles','eraseTiles'])if(zone[field]!==undefined){
      if(zone.shape!=='polygon'||!Array.isArray(zone[field])||zone[field].length>32768||zone[field].some(p=>!Array.isArray(p)||p.length!==2||!p.every(coordinate)||p[1]>=6400))throw new Error('Invalid polygon brush edits.');
      total+=zone[field].length;
    }
    total += points.length;
    if (total > 65536) throw new Error("At most 65536 painted tiles and polygon points per file.");
    if (zone.shape === "polygon") {
      const area = points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0);
      if (area === 0) throw new Error("A polygon must enclose an area.");
    }
  }
  if (Buffer.byteLength(JSON.stringify(document)) > MAX_BYTES) throw new Error("Zone file exceeds 1 MiB.");
  return document;
}
function contains(points, x, y) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[j], [bx, by] = points[i];
    if ((x-ax)*(by-ay)===(y-ay)*(bx-ax) && x>=Math.min(ax,bx) && x<=Math.max(ax,bx) && y>=Math.min(ay,by) && y<=Math.max(ay,by)) return true;
    if ((ay > y) !== (by > y) && x < (bx-ax)*(y-ay)/(by-ay)+ax) inside = !inside;
  }
  return inside;
}
function compile(document = EMPTY, hasCompletedQuest = () => false) {
  validate(document);
  const zones = document.zones.map(zone => {
    const points = [...(zone.shape === "polygon" ? zone.points : zone.tiles),...(zone.addTiles??[])];
    return { ...zone, added:new Set((zone.addTiles??[]).map(([x,y])=>x*16384+y)),erased:new Set((zone.eraseTiles??[]).map(([x,y])=>x*16384+y)),keys: zone.shape === "tiles" ? new Set(points.map(([x,y])=>x*16384+y)) : null,
      minX:Math.min(...points.map(p=>p[0])),maxX:Math.max(...points.map(p=>p[0])),minY:Math.min(...points.map(p=>p[1])),maxY:Math.max(...points.map(p=>p[1])) };
  });
  return { mode(x,y,ignoredZones,player) {
    let result="free";
    for(const zone of zones){
      if(Array.isArray(ignoredZones)?ignoredZones.includes(zone.id):zone.id===ignoredZones)continue;
      if(x<zone.minX||x>zone.maxX||y<zone.minY||y>zone.maxY)continue;
      if(zone.keys ? zone.keys.has(x*16384+y) : !zone.erased.has(x*16384+y)&&(zone.added.has(x*16384+y)||contains(zone.points,x+.5,y+.5))){
        if (zone.kind === "no-fly" &&
          !(zone.requiresQuest && player && hasCompletedQuest(player, zone.requiresQuest) === true)) return "deny";
        result="free";
      }
    }
    return result;
  }};
}
module.exports = { validate, compile, contains, EMPTY, MAX_BYTES };
