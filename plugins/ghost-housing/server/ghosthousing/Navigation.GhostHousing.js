"use strict";
const ctx=require("./Context.GhostHousing");
const {at,key}=require("./Properties.GhostHousing");
const CLIMB_NAME=/\b(ladder|staircase|stairs|stair|stairway|stairwell|steps|trapdoor|manhole|rope)\b/i;
const inspections=new WeakMap();

function isClimb(object) {
  const definition=object.getDefinition();
  return CLIMB_NAME.test(definition?.getName?.()??"")||
    (definition?.getActions?.()??[]).some(action=>/^(climb|walk[- ]?(up|down)|ascend|descend|top-floor|bottom-floor)/i.test(action??""));
}

/** Inspect supported routes, never invoke quest/event handlers that move a player. */
function inspect(property,object) {
  let cache=inspections.get(property);if(!cache){cache=new Map();inspections.set(property,cache);}
  const identity=`${object.getId()}:${object.getType()}:${object.getFace()}:${key(...at(object.getLocation()))}`;
  if(cache.has(identity))return cache.get(identity);
  const [x,y,z]=at(object.getLocation());
  // A ladder's anchor may be a blocked tile just beyond the owned floor. Ask for
  // its actual approach tile, using the nearest owned tile as the hint.
  let hint=null,distance=Infinity;
  for(const floor of property.floors)if(floor.plane===z)for(const [row,a,b]of floor.rows){
    const u=Math.max(a,Math.min(b,x)),d=Math.abs(u-x)+Math.abs(row-y);
    if(d<distance){distance=d;hint=new ctx.core.Location(u,row,z);}
  }
  const result={touches:property.contains(object.getLocation()),routes:[]};
  const definition=object.getDefinition(),turned=object.getFace()&1;
  const width=(turned?definition?.getSizeY?.():definition?.getSizeX?.())??1;
  const height=(turned?definition?.getSizeX?.():definition?.getSizeY?.())??1;
  for(let dx=0;dx<width;dx++)for(let dy=0;dy<height;dy++)if(property.tiles.has(key(x+dx,y+dy,z)))result.touches=true;
  for(const direction of [1,-1]) {
    const request={object,direction,sourceHint:hint};ctx.api.emitCustomEvent("ladders:resolve",request);
    if(request.sourceLocation&&property.contains(request.sourceLocation))result.touches=true;
    if(request.available===false||!request.sourceLocation||!property.contains(request.sourceLocation)||
      !request.target||!request.destination||!property.contains(request.destination))continue;
    result.routes.push(request);
  }
  cache.set(identity,result);return result;
}

function usable(property,object){return isClimb(object)&&inspect(property,object).routes.length>0;}

/** Home navigation may only use inspected internal links, including ambiguous Climb ops. */
function interact(event) {
  const area=event.player.getPrivateArea?.();
  if(!area?.ghostHousing||event.object.getPrivateArea?.()||!isClimb(event.object))return;
  const option=(event.option??"").toLowerCase();
  if(!/climb|walk[- ]?(up|down)|ascend|descend|top-floor|bottom-floor/.test(option))return;
  event.handled=true;
  const inspection=inspect(area.property,event.object);
  const direction=/up|ascend|top-floor/.test(option)?1:/down|descend|bottom-floor/.test(option)?-1:0;
  const routes=inspection.routes.filter(route=>!direction||route.direction===direction);
  const start=event.player.getLocation().clone();
  function climb(route) {
    if(event.player.getPrivateArea()!==area||!event.player.getLocation().equals(start))return;
    let last=route;
    if(/top-floor|bottom-floor/.test(option))for(let n=0;n<area.property.floors.length;n++) {
      const next=inspect(area.property,last.target).routes.find(candidate=>candidate.direction===route.direction);
      if(!next)break;last=next;
    }
    ctx.api.emitCustomEvent(route.direction>0?"ladders:climbUp":"ladders:climbDown",{
      ...event,destination:last.destination,handled:false,
    });
  }
  if(!routes.length){event.player.sendMessage("That route does not lead to a floor in this home.");return;}
  if(routes.length===1){climb(routes[0]);return;}
  ctx.api.sendMultiChatboxPrompt(event.player,"Which floor would you like to visit?",
    "Climb up",()=>climb(routes.find(route=>route.direction===1)),
    "Climb down",()=>climb(routes.find(route=>route.direction===-1)));
}
module.exports={isClimb,inspect,usable,interact};
