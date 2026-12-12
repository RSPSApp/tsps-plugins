"use strict";
const { createHash } = require("node:crypto");
const {validateSeatAnchor,validateGroundSeatAnchor,validateJumpSeat,validateMountPalette,sameMountModels}=require('../../../../client/game/plugins/mounts/MountAppearance.mjs');
const { destinations: BURROW_DESTINATIONS } = require("../data/mount-burrow-destinations.json");
const BURROW_TILES = new Set(BURROW_DESTINATIONS.map(({ x, y, z }) => `${x},${y},${z}`));
const DEFAULT_SEATS=require('../data/mount-seat-anchors.json');
const DEFAULT_GROUND_SEATS = require('../data/mount-ground-seat-anchors.json');
const STARTER_WHISTLES = require('../data/mount-whistles.json').whistles;
const STARTER_WHISTLE_BY_MOUNT = new Map(STARTER_WHISTLES.map(({mountId, mount, ...whistle}) => [mountId, whistle]));
const ORIGINAL_MOUNTS = [
  {id:"scarab",flightHandoffFrame:34,flightHandoffMinHeight:220,name:"Arcane scarab",baseId:11697,flyingBaseId:11726,speed:3,fly:9592,follow:9584,idle:9586,scale:144,groundScale:144,riderY:322,groundRiderY:114,groundRiderZ:25,riderZ:18,poseSeq:4851,poseFrame:4,mountSeq:797,approachDistance:2,climbHeight:105,climbDistance:182,mountDuration:1400,settleDuration:550},
  {id:"kalphite",flightHandoffFrame:8,name:"Kalphite queen",baseId:963,flyingBaseId:965,speed:4,fly:6236,follow:6238,idle:6239,scale:112,groundScale:112,riderY:315,groundRiderY:246,groundRiderZ:145,riderZ:11,poseSeq:4851,poseFrame:4,mountSeq:828,approachDistance:2,climbHeight:241,climbDistance:256,mountDuration:1800,settleDuration:600},
  {id:"chaos",shadowFaces:Array.from({length:36},(_,i)=>490+i),name:"Chaos elemental",baseId:2054,flyingBaseId:2054,speed:5,fly:3145,follow:3145,idle:3144,scale:138,groundScale:138,riderY:235,groundRiderY:225,groundRiderZ:30,riderZ:20,poseSeq:6296,poseFrame:5,mountSeq:737,approachDistance:2,climbHeight:223,climbDistance:230,mountDuration:1650,settleDuration:600},
  {id:"phoenix",name:"Phoenix",baseId:7370,flyingBaseId:7370,speed:6,fly:6808,follow:6808,idle:6809,scale:352,groundScale:352,riderY:268,riderZ:-18,poseSeq:4851,poseFrame:4,mountSeq:828,approachSide:"right",approachDistance:2,climbHeight:266,climbDistance:230,mountDuration:1750,settleDuration:560},
  {id:"eagle",name:"Desert eagle",baseId:1487,flyingBaseId:5317,speed:7,fly:1773,follow:5279,idle:5280,scale:96,groundScale:96,walkBounds:{width:84,height:212,length:159,measuredFor:"496a98791891cc0b760f5b7d4b01eeae73859fe226836bbf81ef4b563cceabcd"},riderY:435,flightHandoffFrame:7,groundRiderY:58,groundRiderZ:5,riderZ:3,poseSeq:64980,poseFrame:0,mountSeq:2146,mountDuration:1150,settleDuration:520,approachDistance:1,climbHeight:58,climbDistance:105},
].map((m,i)=>({npcId:64000+i,groundId:64100+i,seat:240,riderX:0,riderZ:0,riderYaw:0,poseSeq:2266,poseFrame:5,
  mountSeq:828,mountDuration:1200,settleDuration:500,approachSide:"left",approachDistance:1,flightHeight:480,climbHeight:Math.ceil(m.riderY/32)*32,climbDistance:160,seatAnchor:DEFAULT_SEATS[m.id],...m}));
const DEFAULT_MOUNTS = [...ORIGINAL_MOUNTS, ...STARTER_WHISTLES.flatMap(row => row.mount ? [row.mount] : [])]
  .map(mount => ({ ...mount, groundSeatAnchor: DEFAULT_GROUND_SEATS[mount.id],
    whistle: STARTER_WHISTLE_BY_MOUNT.get(mount.id) ?? null }));

function integerIn(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function groundBoundsSequences(mount, field) {
  const walk = [mount.idle, mount.follow];
  const animations = field === "walkBounds" ? walk :
    mount.whistle?.travelStyle === "burrow" ? [mount.digNpcSeq, mount.emergeNpcSeq] :
      mount.jumpSeq >= 0 ? [mount.jumpSeq] : walk;
  return [...new Set([-1, ...animations])];
}

function groundBoundsSource(mount, field) {
  const body = [mount.baseId, mount.groundScale, groundBoundsSequences(mount, field), mount.shadowFaces ?? []];
  return createHash("sha256").update(JSON.stringify(body)).digest("hex");
}

function validateGroundBounds(bounds, mount, field) {
  if (bounds === undefined) return undefined;
  const { width, height, length, measuredFor } = bounds ?? {};
  if (![width, height, length].every(value => integerIn(value, 0, 32768)) ||
      measuredFor !== undefined && (typeof measuredFor !== "string" || !/^[0-9a-f]{64}$/.test(measuredFor))) {
    throw new Error("Ground clearance bounds must be nonnegative model dimensions.");
  }
  const source = groundBoundsSource(mount, field);
  return measuredFor === source ? { width, height, length, measuredFor } : undefined;
}

function validateWhistle(whistle, usedItemIds, movement, defaultWildernessLevel) {
  if (whistle === null) return null;
  const { itemId, baseItemId, dropNpcIds, dropOneIn, travelStyle = "flight" } = whistle ?? {};
  let { destinations, wildernessTeleportLevel } = whistle ?? {};
  if (!integerIn(itemId, 50000, 65534) || usedItemIds.has(itemId) || !integerIn(baseItemId, 0, 49999)) {
    throw new Error('Each whistle needs a unique custom item ID and a valid cache item for its appearance.');
  }
  if (!Array.isArray(dropNpcIds) || dropNpcIds.length > 32 || new Set(dropNpcIds).size !== dropNpcIds.length
      || dropNpcIds.some(id => !integerIn(id, 0, 65534)) || !integerIn(dropOneIn, 1, 1000000)) {
    throw new Error('Use up to 32 distinct drop NPC IDs and a positive one-in drop rate.');
  }
  if (!Array.isArray(destinations) || destinations.length > 4) throw new Error('A whistle can have up to four destinations.');
  if (!["flight", "burrow"].includes(travelStyle) || travelStyle === "burrow" && movement !== "ground") {
    throw new Error("Choose standard travel, or use burrow travel with a ground mount.");
  }
  const burrow = travelStyle === "burrow";
  const canTeleport = movement === "flying" || burrow;
  // Older catalogues had ordinary ground teleports and no per-whistle limit.
  if (wildernessTeleportLevel === undefined) {
    wildernessTeleportLevel = canTeleport ? defaultWildernessLevel : 0;
    if (!canTeleport) destinations = [];
  }
  if (!integerIn(wildernessTeleportLevel, 0, 56)) throw new Error("Choose a Wilderness teleport level from 0 to 56.");
  if (!canTeleport && (destinations.length || wildernessTeleportLevel)) {
    throw new Error("Ground mounts need burrow travel to have teleport destinations or a Wilderness teleport level.");
  }
  const names = new Set();
  const burrowTiles = new Set();
  const checkedDestinations = destinations.map(destination => {
    const { name, x, y, z, wilderness } = destination ?? {};
    const label = typeof name === 'string' ? name.trim() : '';
    if (!label || label.length > 40 || /[<>|\u0000-\u001f]/.test(label) || names.has(label.toLowerCase())
        || !integerIn(x, 0, 16383) || !integerIn(y, 0, burrow ? 16383 : 6399) || !integerIn(z, 0, burrow ? 3 : 0)
        || burrow && wilderness
        || wilderness !== undefined && typeof wilderness !== 'boolean') {
      throw new Error(burrow ? "Give each burrow destination a unique name and a valid world tile." :
        "Give each destination a unique plain name and a valid ground-floor world tile.");
    }
    if (burrow) {
      const key = `${x},${y},${z}`;
      if (!BURROW_TILES.has(key) || burrowTiles.has(key)) throw new Error("Choose distinct reviewed public underground destinations.");
      burrowTiles.add(key);
    }
    names.add(label.toLowerCase());
    return { name: label, x, y, z, ...(wilderness ? { wilderness: true } : {}) };
  });
  usedItemIds.add(itemId);
  return { itemId, baseItemId, dropNpcIds: [...dropNpcIds], dropOneIn, wildernessTeleportLevel, destinations: checkedDestinations,
    ...(whistle.travelStyle !== undefined ? { travelStyle } : {}) };
}

function validatePresets(document, modelIdsFor){
  if(!document||![1,2].includes(document.version)||!Array.isArray(document.mounts)||document.mounts.length>100)throw new Error("Use a version-2 catalogue with up to 100 mounts.");
  const ids=new Set(),npcSlots=new Set(),whistleIds=new Set();
  const reservedSlots = new Set();
  const requestedSlots = document.mounts.map(mount => {
    const id = mount?.npcId;
    if (!integerIn(id, 64000, 64099) || mount.groundId !== id + 100 || reservedSlots.has(id)) return undefined;
    reservedSlots.add(id);
    return id;
  });
  const ranges={baseId:[0,65534],flyingBaseId:[0,65534],fly:[-1,65534],follow:[-1,65534],idle:[-1,65534],scale:[16,512],groundScale:[16,512],
    riderX:[-512,512],riderY:[-512,1024],riderZ:[-512,512],riderYaw:[-180,180],poseSeq:[0,65534],poseFrame:[-1,4095],seat:[240,240],
    mountSeq:[0,65534],mountDuration:[400,4000],settleDuration:[100,2000],approachDistance:[1,3],flightHeight:[0,768],climbHeight:[0,1024],climbDistance:[0,1024],
    jumpSeq:[-1,65534],digSeq:[-1,65534],digNpcSeq:[-1,65534],emergeNpcSeq:[-1,65534]};
  const mounts=document.mounts.map((input,index)=>{
    const m={...input};m.settleDuration??=500;
    const movement = m.movement ?? "flying";
    if (movement !== "flying" && movement !== "ground") throw new Error("Choose flying or ground movement.");
    if (movement === "ground") {
      m.flyingBaseId = m.baseId;
      m.fly = -1;
      m.scale = m.groundScale;
      m.flightHeight = 0;
    }
    for (const key of ["jumpSeq", "digSeq", "digNpcSeq", "emergeNpcSeq"]) m[key] ??= -1;
    if(document.version===1){
      m.flightHeight??=Math.max(0,Math.min(768,(m.seat??240)-m.riderY));
      m.climbHeight??=Math.max(0,m.riderY);
      m.climbDistance??=Math.ceil(Math.hypot(m.riderX+(m.approachSide==='left'?m.approachDistance*128:m.approachSide==='right'?-m.approachDistance*128:0),m.riderZ-(m.approachSide==='rear'?m.approachDistance*128:0)));
    }
    if(typeof m.id!=="string"||!/^[-a-z0-9]{1,64}$/.test(m.id)||!/[a-z]/.test(m.id[0])||ids.has(m.id)||typeof m.name!=="string"||!m.name.trim()||m.name.length>60||/[<>\u0000-\u001f]/.test(m.name))throw new Error("Choose a unique mount ID and a plain name up to 60 characters.");
    ids.add(m.id);
    let npcId=requestedSlots[index];
    if(npcId===undefined){npcId=64000;while(npcSlots.has(npcId)||reservedSlots.has(npcId))npcId++;}
    npcSlots.add(npcId);const result={id:m.id,name:m.name.trim(),npcId,groundId:npcId+100,movement};
    if (movement === "flying") result.groundRideId = npcId + 300;
    if(!["left","right","rear"].includes(m.approachSide))throw new Error("Choose left, right or rear for the mounting approach.");
    result.approachSide=m.approachSide;
    const minSpeed = movement === "ground" ? 1 : 3;
    if (!integerIn(m.speed, minSpeed, 10)) throw new Error(`speed must be an integer from ${minSpeed} to 10.`);
    result.speed = m.speed;
    for(const[key,[min,max]]of Object.entries(ranges)){
      if(!Number.isInteger(m[key])||m[key]<min||m[key]>max)throw new Error(`${key} must be an integer from ${min} to ${max}.`);
      result[key]=m[key];
    }
    if (movement === "flying") {
      if (m.flightHandoffFrame !== undefined) {
        if (m.fly < 0 || !integerIn(m.flightHandoffFrame, 0, 4095)) throw new Error("Choose a valid frame for low-altitude flight.");
        result.flightHandoffFrame = m.flightHandoffFrame;
        if (m.flightHandoffMinHeight !== undefined && integerIn(m.flightHandoffMinHeight, 0, Math.max(0, m.flightHeight - 64))) {
          result.flightHandoffMinHeight = m.flightHandoffMinHeight;
        }
      }
      if (m.baseId === m.flyingBaseId || modelIdsFor && sameMountModels(modelIdsFor(m.baseId), modelIdsFor(m.flyingBaseId))) {
        result.groundScale = m.scale;
      }
      for (const [key, min, max] of [["groundRiderX", -512, 512], ["groundRiderY", 0, 1024], ["groundRiderZ", -512, 512]]) {
        if (m[key] === undefined) continue;
        if (!integerIn(m[key], min, max)) throw new Error(`${key} must be an integer from ${min} to ${max}.`);
        result[key] = m[key];
      }
    }
    if(m.shadowFaces!==undefined){
      if(!Array.isArray(m.shadowFaces)||m.shadowFaces.length>8192||m.shadowFaces.some(n=>!Number.isInteger(n)||n<0||n>65534)||new Set(m.shadowFaces).size!==m.shadowFaces.length)throw new Error('Choose up to 8192 distinct built-in shadow faces.');
      if(m.shadowFaces.length){result.shadowFaces=[...m.shadowFaces];result.shadowId=npcId+200;}
    }
    const anchor=movement === "flying" && validateSeatAnchor(m.seatAnchor,m);if(anchor)result.seatAnchor=anchor;
    const groundAnchor = validateGroundSeatAnchor(m.groundSeatAnchor, result);
    if (groundAnchor) result.groundSeatAnchor = groundAnchor;
    const jumpSeat=validateJumpSeat(m.jumpSeat,result);if(jumpSeat)result.jumpSeat=jumpSeat;
    const requestedPalette = movement === "ground" && m.palette?.ground ?
      { flying: m.palette.ground, ground: m.palette.ground } : m.palette;
    const palette=validateMountPalette(requestedPalette);if(palette)result.palette=palette;
    const starterWhistle = STARTER_WHISTLE_BY_MOUNT.get(m.id);
    const fallbackWhistle = starterWhistle && movement === "ground" && starterWhistle.travelStyle !== "burrow"
      ? { ...starterWhistle, wildernessTeleportLevel: 0, destinations: [] }
      : starterWhistle ?? null;
    result.whistle = validateWhistle(m.whistle === undefined ? fallbackWhistle : m.whistle, whistleIds, movement,
      starterWhistle?.wildernessTeleportLevel ?? 0);
    for (const field of ["walkBounds", "jumpBounds"]) {
      const bounds = validateGroundBounds(m[field], result, field);
      if (bounds) result[field] = bounds;
    }
    return result;
  });
  return {version:2,mounts};
}
module.exports={DEFAULT_MOUNTS,STARTER_WHISTLES,BURROW_DESTINATIONS,validatePresets,groundBoundsSequences,groundBoundsSource};
