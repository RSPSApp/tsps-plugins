"use strict";
const ctx=require("./Context.GhostHousing"),P=require("./Properties.GhostHousing"),Value=require("./Valuation.GhostHousing"),Access=require("./Ownership.GhostHousing");
function rows(tiles,plane) {
  const grouped=new Map();
  for(const tile of tiles){const [x,y,z]=tile.split(",").map(Number);if(z!==plane)continue;const xs=grouped.get(y)??[];xs.push(x);grouped.set(y,xs);}
  return [...grouped].sort(([a],[b])=>a-b).flatMap(([y,xs])=>{xs.sort((a,b)=>a-b);let first=xs[0],last=first;const out=[];for(const x of xs.slice(1)){if(x>last+1){out.push([y,first,last]);first=x;}last=x;}out.push([y,first,last]);return out;});
}
function propertyName(value) {
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 32 || !/^[A-Za-z0-9][A-Za-z0-9 '&.,-]*$/.test(name)) {
    throw new Error("Use 2–32 letters, numbers, spaces or punctuation from ' & . , - for the property name.");
  }
  return name;
}

function nameAndStage(player, definition, name) {
  if (name) return stage(player, {...definition, name: propertyName(name)});
  const prompt = () => {
    player.setEnteredSyntaxAction({execute(value) {
      try { stage(player, {...definition, name: propertyName(value)}); }
      catch (error) { player.sendMessage(error.message); prompt(); }
    }});
    player.getPacketSender().sendEnterInputPrompt("Name this property");
  };
  prompt();
}

function preview(player, name) {
  if(!Access.admin(player))throw new Error("Administrator rank is required.");
  if(player.getPrivateArea())throw new Error("Use homecreate inside the vanilla building.");
  const location=player.getLocation();
  if(require("./View.GhostHousing").propertyAt(location))throw new Error("This building already has a housing property.");
  const candidates=[];
  for(let x=location.x-32;x<=location.x+32;x+=32)for(let y=location.y-32;y<=location.y+32;y+=32)ctx.core.RegionManager.loadMapFiles(x,y);
  for(let x=location.x-32;x<=location.x+32;x++)for(let y=location.y-32;y<=location.y+32;y++)for(const object of P.cacheObjectsAt(ctx.core,x,y,0)??ctx.core.MapObjects.getObjectsAt(new ctx.core.Location(x,y,0),null)) {
    if(object.getType()===0&&/door|gate/i.test(object.getDefinition()?.getName()??""))candidates.push(object);
  }
  candidates.sort((a,b)=>a.getLocation().getDistance(location)-b.getLocation().getDistance(location));
  let definition;
  for(const door of candidates) {
    try{const candidate=P.discover(ctx.core,door,`Residence at ${door.getLocation().x}, ${door.getLocation().y}`,50000);if(P.prepare(candidate).contains(location)){definition=candidate;break;}}catch{}
  }
  if(!definition)throw new Error("No enclosed building with a supported exterior door was found here. Stand inside the ground or first floor.");
  nameAndStage(player, definition, name);
}
function stage(player,definition,floorIndex) {
  if(!Access.admin(player))throw new Error("Administrator rank is required.");
  const property=P.prepare(definition);
  if([...property.tiles].some(tile=>ctx.tileProperties.has(tile)))throw new Error("The footprint overlaps an existing property.");
  definition.valuation=Value.assess(definition);definition.price=definition.valuation.price;
  ctx.previews.delete(player);
  floorIndex??=Math.max(0,definition.floors.findIndex(f=>P.floorContains(f,...P.at(player.getLocation()))));
  ctx.drafts.set(player,{definition,shell:require("./Preview.GhostHousing").shell(definition),stage:"review",viewer:true,floorIndex,plane:definition.floors[floorIndex].plane});
  require("./Preview.GhostHousing").open(player);
  player.sendMessage("Inspect every floor in the 3D preview. Select floor tiles to correct the footprint, then choose Use footprint to place the plaque.");
}
function floor(player,index) {
  const draft=ctx.drafts.get(player);
  if(!Access.admin(player)||!draft||!draft.definition.floors[index])throw new Error("Choose a floor in the building preview.");
  require("./Preview.GhostHousing").floor(player,index);
}
function edit(player,x,y,z,include) {
  const draft=ctx.drafts.get(player);if(!Access.admin(player)||!draft||draft.stage!=="review")throw new Error("Start with homecreate first.");
  if(![x,y,z].every(Number.isInteger)||z<0||z>3)throw new Error("Choose a valid floor tile.");
  const index=draft.floorIndex??draft.definition.floors.findIndex(f=>f.plane===z),active=draft.definition.floors[index];
  if(!active||active.plane!==z)throw new Error("Choose the previewed floor.");
  const xs=active.rows.flatMap(([,a,b])=>[a,b]),ys=active.rows.map(([y])=>y);
  if(x<Math.min(...xs)-3||x>Math.max(...xs)+3||y<Math.min(...ys)-3||y>Math.max(...ys)+3)throw new Error("Keep the footprint close to the previewed floor.");
  const tiles=new Set(active.rows.flatMap(([y,a,b])=>Array.from({length:b-a+1},(_,i)=>P.key(a+i,y,z))));
  if(include)tiles.add(P.key(x,y,z));else tiles.delete(P.key(x,y,z));
  if(!tiles.size)throw new Error("Keep at least one tile on this floor.");
  const previous=new Set((active.balconies??[]).flatMap(([y,a,b])=>Array.from({length:b-a+1},(_,i)=>P.key(a+i,y,z))));
  const balcony=new Set([...tiles].filter(tile=>previous.has(tile)));
  const recovered=new Set([...balcony].filter(tile=>P.floorContains({...active,rows:active.recoveredBalcony??[]},...tile.split(",").map(Number))));
  const definition={...draft.definition,floors:draft.definition.floors.map((f,i)=>i===index
    ? {...f,rows:rows(tiles,z),balconies:rows(balcony,z),recoveredBalcony:rows(recovered,z)} : f)};
  stage(player,definition,index);
}
function reviewDraft(player) {
  const draft=ctx.drafts.get(player);
  if(!Access.admin(player)||!draft||draft.stage!=="review")throw new Error("Open an administrator property preview first.");
  return draft;
}

function setPriceModifiers(player,draft,priceModifiers) {
  const definition={...draft.definition,priceModifiers};
  definition.valuation=Value.assess(definition);
  definition.price=definition.valuation.price;
  draft.definition=definition;
  require("./Preview.GhostHousing").sync(player);
  require("./View.GhostHousing").sendState(player);
}

function addPriceModifier(player,input,draft=reviewDraft(player)) {
  if(reviewDraft(player)!==draft)return;
  const match=/^([+-]\d{1,6})%? +([A-Za-z0-9][A-Za-z0-9 '&.,!?()/-]{1,55})$/.exec(input.trim().replace(/ +/g," "));
  const percent=Number(match?.[1]);
  if(!match||!percent)throw new Error("Enter a signed percentage and reason, such as +50% Fairy ring outside.");
  const modifiers=draft.definition.priceModifiers??[];
  if(modifiers.length>=12)throw new Error("Remove a price modifier before adding another.");
  setPriceModifiers(player,draft,[...modifiers,{percent,name:match[2]}]);
}

function promptPriceModifier(player) {
  const draft=reviewDraft(player);
  player.setEnteredSyntaxAction({execute(value) {
    try { addPriceModifier(player,value,draft); }
    catch(error) { player.sendMessage(error.message); }
  }});
  player.getPacketSender().sendEnterInputPrompt("Price modifier (e.g. +50% Fairy ring outside)");
}

function removePriceModifier(player,index) {
  const draft=reviewDraft(player), modifiers=draft.definition.priceModifiers??[];
  if(!Number.isInteger(index)||index<0||index>=modifiers.length)throw new Error("Choose a custom modifier to remove.");
  setPriceModifiers(player,draft,modifiers.filter((_,i)=>i!==index));
}

function confirm(player) {
  const draft=ctx.drafts.get(player);if(!Access.admin(player)||!draft||draft.stage!=="review")throw new Error("Review a building first.");
  const property=P.prepare(draft.definition),floor=property.floors.find(f=>(f.level??f.plane)===0)??property.floors[0];
  const tiles=floor.rows.flatMap(([y,a,b])=>Array.from({length:b-a+1},(_,i)=>[a+i,y,floor.plane]));
  const centre=tiles.reduce((sum,t)=>[sum[0]+t[0]/tiles.length,sum[1]+t[1]/tiles.length],[0,0]);
  tiles.sort((a,b)=>Math.hypot(a[0]-centre[0],a[1]-centre[1])-Math.hypot(b[0]-centre[0],b[1]-centre[1]));
  draft.stage="plaque";draft.plane=floor.plane;draft.floorIndex=property.floors.indexOf(floor);draft.definition.sign=tiles[0];draft.definition.signFace=0;draft.placed=true;
  player.getPacketSender().sendInterfaceRemoval();require("./View.GhostHousing").sendState(player);
  player.sendMessage("Drag the plaque to its position, inside or outside the building. Rotate it, then choose Create home.");
}
function plaque(player,x,y,z,face=0,offsetX=0,offsetY=0,angle) {
  const draft=ctx.drafts.get(player);if(!Access.admin(player)||!draft||draft.stage!=="plaque")throw new Error("Confirm a building preview first.");
  if(![x,y,z,face].every(Number.isInteger)||face<0||face>3||z!==draft.plane)throw new Error("Choose a valid plaque position and quarter-turn rotation.");
  const Building=require("./Building.GhostHousing");
  Building.validateOffset(offsetX, offsetY);
  if(angle!==undefined) {
    Building.validateAngle(angle);
    const turns=Math.round(angle/90);
    face=turns&3;
    draft.definition.signYaw=angle-turns*90;
  }
  if(!draft.definition.doors.some(d=>d.at[2]===z&&Math.max(Math.abs(d.at[0]-x),Math.abs(d.at[1]-y))<=64))throw new Error("Keep the plaque within 64 tiles of this building.");
  draft.definition.sign=[x,y,z];draft.definition.signFace=face;
  draft.definition.signOffset=[offsetX,offsetY];
  const candidate=P.prepare(draft.definition);if([...candidate.tiles].some(tile=>ctx.tileProperties.has(tile)))throw new Error("This building has already been registered.");
  ctx.store.commit(state=>{state.properties.push(draft.definition);state.removedProperties=state.removedProperties.filter(id=>id!==candidate.id);});
  const Runtime=require("./Runtime.GhostHousing");Runtime.addProperty(draft.definition);Runtime.updateSign(ctx.properties.get(candidate.id));ctx.drafts.delete(player);Runtime.broadcast();
  player.sendMessage(`Created ${candidate.name} with ${candidate.doors.length} entrance(s), for ${candidate.price.toLocaleString()} coins.`);
}
module.exports={addPriceModifier,promptPriceModifier,removePriceModifier,preview,nameAndStage,stage,edit,confirm,plaque,rows,floor};
