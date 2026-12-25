"use strict";
const ctx=require("./Context.GhostHousing");
const View=require("./View.GhostHousing");
const P=require("./Properties.GhostHousing"),{key,at}=P;

function doorAt(object) {
  const tile=key(...at(object.getLocation()));
  const found=ctx.doors.get(tile)??ctx.openDoors.get(tile);
  if(found&&/door|gate/i.test(object.getDefinition()?.getName?.()??""))return found;
}

function route(event) {
  const found=doorAt(event.object);if(!found)return;
  const side=found.internal?sideAt(event.player,found.door):found.property.contains(event.player.getLocation())?found.door.inside:found.door.outside;
  event.destination={x:side[0],y:side[1],z:side[2]};
}

function cross(player,property,door,home) {
  if(ctx.crossing.has(player))return;
  const internal=door.internal===true;
  const entering=!property.contains(player.getLocation());
  const from=internal?sideAt(player,door):entering?door.outside:door.inside,to=internal?(key(...from)===key(...door.inside)?door.outside:door.inside):entering?door.inside:door.outside;
  if(key(...at(player.getLocation()))!==key(...from)){player.sendMessage("Stand beside the door to enter.");return;}
  if(home&&require("./Ownership.GhostHousing").busy(property)){player.sendMessage("This home is changing owners. Try again shortly.");return;}
  if(home&&!internal&&!ctx.store.get().homes[property.id]){player.sendMessage("This property is still for sale.");return;}
  ctx.crossing.add(player);
  const object=ctx.core.MapObjects.getType(new ctx.core.Location(...door.at),0,null);
  if(!object){ctx.crossing.delete(player);player.sendMessage("The door is closing. Try again in a moment.");return;}
  const previousView = View.selected(player, property);
  const event = {
    player, object, durationTicks: 1, to: new ctx.core.Location(...to), handled: false,
    sceneryVariant: ctx.doorLayouts.has(key(...door.at)),
    onStart: () => ctx.api.emitCustomEvent("ghosthousing:crossing-started", {player, property, home, entering, internal}),
    onFinish: completed => ctx.api.emitCustomEvent("ghosthousing:crossing-finished", {player, property, home, entering, internal, completed, previousView}),
  };
  ctx.api.emitCustomEvent("door:cross",event);
  if(!event.handled){ctx.crossing.delete(player);player.sendMessage("This door does not support a housing crossing yet.");}
}

function started({player, property, home, entering, internal}) {
  if (!internal && entering) View.setView(player, property, home && !!ctx.store.get().homes[property.id], false);
}

function finished({player, property, home, entering, internal, completed, previousView}) {
  ctx.crossing.delete(player);
  if (!internal && ctx.properties.get(property.id) === property) {
    if (completed && entering) View.setView(player, property, home && !!ctx.store.get().homes[property.id], false);
    else if (!completed) View.setView(player, property, previousView, false);
  }
  locationChanged({player});
  View.sendState(player);
}

function interact(event) {
  const found=doorAt(event.object);if(!found)return;
  event.handled=true;
  const {player}=event,{property,door}=found;
  if(ctx.crossing.has(player))return;
  if(found.internal){cross(player,property,door,View.selected(player,property));return;}
  if(property.contains(player.getLocation())){cross(player,property,door,false);return;}
  const home=ctx.store.get().homes[property.id];
  if(!home){cross(player,property,door,false);return;}
  ctx.api.sendMultiChatboxPrompt(player,"Choose an entrance",
    "Enter building",()=>cross(player,property,door,false),
    `Enter ${home.ownerName}'s house`,()=>cross(player,property,door,true));
}

function locationChanged({player}) {
  const area=View.housingArea(player),property=View.propertyAt(player.getLocation());
  const changed=ctx.lastInside.get(player)!==(property?.id??null);ctx.lastInside.set(player,property?.id??null);
  if(area&&(area.property!==property||!View.selected(player,area.property))){area.leave(player,false);player.setAttribute(ctx.INSIDE_ATTRIBUTE,null);View.setView(player,area.property,false);}
  if(property&&View.selected(player,property)&&!player.getPrivateArea()) {
    require("./Layer.GhostHousing").layerFor(property).enter(player);player.setAttribute(ctx.INSIDE_ATTRIBUTE,property.id);
  }
  if(changed) {
    View.sendState(player);
    require("./Panels.GhostHousing").refresh(player);
  }
}

function stateChanged({object,opened,open,crossing,completed}){
  const found=doorAt(object);if(!found)return;
  const tile=key(...at(opened.getLocation()));
  if(open)ctx.openDoors.set(tile,found);else ctx.openDoors.delete(tile);
  const layout=ctx.doorLayouts.get(key(...found.door.at))?.layout;
  if (layout && crossing) {
    if (open) {
      const row={id:layout.id,index:crossing.player.getIndex(),from:at(crossing.from),to:at(crossing.to)};
      ctx.doorCrossings.set(layout.id,row);
      View.sendDoorCrossing(row);
    } else {
      ctx.doorCrossings.delete(layout.id);
      if (!completed) View.sendDoorCrossing({id:layout.id});
    }
  }
}

function sideAt(player,door){return [door.inside,door.outside].sort((a,b)=>new ctx.core.Location(...a).getDistance(player.getLocation())-new ctx.core.Location(...b).getDistance(player.getLocation()))[0];}
function register(property) {
  const originals=new Map();
  for(const tile of property.tiles){const [x,y,z]=tile.split(",").map(Number);for(const [dx,dy]of [[0,0],[-1,0],[1,0],[0,-1],[0,1]])for(const object of P.cacheObjectsAt(ctx.core,x+dx,y+dy,z)??[])if(object.getType()===0&&/door|gate/i.test(object.getDefinition()?.getName()??""))originals.set(`${object.getId()}:${key(...at(object.getLocation()))}`,object);}
  ctx.api.emitCustomEvent("door:close",{objects:[...originals.values()]});
  for(const original of originals.values()){
    const object=P.canonical(original),sides=P.edgeSides(...at(object.getLocation()),object.getFace()),owned=sides.map(tile=>property.tiles.has(key(...tile)));
    if(!owned.some(Boolean))continue;
    const existing=property.doors.find(d=>key(...d.at)===key(...at(object.getLocation())));
    const internal=owned.every(Boolean),door=existing??{at:at(object.getLocation()),inside:sides[owned[0]?0:1],outside:sides[owned[0]?1:0],internal};
    if(internal)door.internal=true;
    ctx.doors.set(key(...door.at),{property,door,internal});
    const display={object};
    ctx.api.emitCustomEvent("door:describe-crossing", display);
    if (display.opened) {
      const anchor=key(...door.at);
      ctx.doorLayouts.set(anchor, {
        property, layout: {id:`door:${anchor}`,base:[[...door.at,object.getId(),object.getType(),object.getFace()]],
          alternate:[display.opened],clipping:[]},
      });
    }
  }
  for(const door of property.doors)if(!ctx.doors.has(key(...door.at)))ctx.doors.set(key(...door.at),{property,door});
}
module.exports={register,started,finished,stateChanged,doorAt,route,cross,interact,locationChanged};
