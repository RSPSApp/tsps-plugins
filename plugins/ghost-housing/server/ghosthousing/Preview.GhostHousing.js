"use strict";
const {createWidgetGroup}=require("../helpers/widgetGroup");
const {COLOUR,HIDDEN,geometry,box,text,bankButton,bankActiveComponent,escapeText}=require("./Style.GhostHousing");
const ctx=require("./Context.GhostHousing"),P=require("./Properties.GhostHousing"),Value=require("./Valuation.GhostHousing");
const GROUP=30026,uid=id=>(GROUP<<16)|id;
const actions=new WeakMap();
function definition() {
  const {widgets,add}=createWidgetGroup(GROUP);
  const root=add(0,-1,{rawWidth:18,rawHeight:18,widthMode:1,heightMode:1,width:494,height:316,maxWidth:1120,maxHeight:740,xPositionMode:1,yPositionMode:1,noClickThrough:true});
  add(1,root,{widthMode:1,heightMode:1});
  const responsive={widthMode:1,heightMode:1};
  const right={xPositionMode:2},bottom={yPositionMode:2};

  // File 2 positions the independent cutaway renderer in the browser.
  add(2,root,geometry(142,66,158,154,responsive));
  const chrome=add(3,root,{...responsive});
  add(200,chrome,box(12,64,120,132,{heightMode:1,opacity:195}));
  add(201,chrome,box(12,64,120,132,{heightMode:1,filled:false,color:COLOUR.outer}));
  add(202,chrome,box(13,65,118,134,{heightMode:1,filled:false,color:COLOUR.inner}));
  add(203,chrome,box(14,66,116,19,{color:COLOUR.header,opacity:160}));
  add(204,chrome,box(14,85,116,1,{color:COLOUR.outer}));
  add(205,chrome,box(14,86,116,1,{color:COLOUR.inner}));
  add(206,chrome,box(113,87,1,157,{heightMode:1,color:COLOUR.outer}));
  add(207,chrome,box(114,87,1,157,{heightMode:1,color:COLOUR.inner}));
  add(210,chrome,box(140,64,152,152,{...responsive,filled:false,color:COLOUR.outer}));
  add(211,chrome,box(141,65,154,154,{...responsive,filled:false,color:COLOUR.inner}));
  add(212,chrome,box(14,13,28,50,{...bottom,widthMode:1,opacity:195}));
  add(213,chrome,box(12,11,24,54,{...bottom,widthMode:1,filled:false,color:COLOUR.outer}));
  add(214,chrome,box(13,12,26,52,{...bottom,widthMode:1,filled:false,color:COLOUR.inner}));

  add(4,root,text(19,66,105,19,"Floors",{fontId:495,textColor:COLOUR.orange}));
  add(5,root,geometry(115,87,16,157,{heightMode:1,noClickThrough:true}));
  const list=add(6,root,geometry(15,87,98,157,{heightMode:1,scrollWidth:98,scrollHeight:192}));
  add(7,root,text(0,0,0,0,"192",HIDDEN));
  for(let i=0;i<8;i++)bankButton(add,list,100+i*2,`Floor ${i}`,2,i*24,94,22,HIDDEN,true);

  bankButton(add,root,20,"+",100,37,25,21,right);
  bankButton(add,root,22,"-",72,37,25,21,right);
  bankButton(add,root,24,"Reset",16,37,53,21,right);
  add(42,root,text(15,34,146,28,"",{widthMode:1,fontId:495,textColor:COLOUR.orange}));
  add(40,root,text(142,68,158,16,"Drag to orbit | Right-drag to pan | Wheel to zoom",
    {...bottom,widthMode:1,textColor:COLOUR.muted}));
  bankButton(add,root,30,"Use footprint",16,16,148,23,{...bottom,...HIDDEN});
  bankButton(add,root,36,"Select a floor tile",171,16,200,23,{...bottom,...HIDDEN});
  for(let i=0;i<6;i++)bankButton(add,root,60+i*2,"Property action",16+(i%3)*154,
    37-Math.floor(i/3)*24,148,23,{...bottom,...HIDDEN});

  return {groupId:GROUP,widgets,scroll:[{viewComponent:6,scrollbarComponent:5,contentHeightComponent:7,
    contentHeight:192,resetOnComponents:[]}]};
}

function shell(definition) {
  const property=P.prepare(definition),Layer=require("./Layer.GhostHousing");
  const Navigation=require("./Navigation.GhostHousing");
  const objects=new Map();
  for(const tile of property.tiles){const [x,y,z]=tile.split(",").map(Number);for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const object of P.cacheObjectsAt(ctx.core,x+dx,y+dy,z)??ctx.core.MapObjects.getObjectsAt(new ctx.core.Location(x+dx,y+dy,z),null))objects.set(require("./View.GhostHousing").objectIdentity(object),object);}
  return [...objects.values()].filter(object=>{
    const type=object.getType();if(type>=12&&type<=21||Layer.removable(property,object))return false;
    return type<10||Layer.NAVIGATION.test(object.getDefinition()?.getName?.()??"")||Navigation.usable(property,object)||property.contains(object.getLocation());
  }).map(object=>{
    let model=object;
    let doorKind=0;
    if (object.getType()===0 && /\b(door|gate)\b/i.test(object.getDefinition()?.getName()??"")) {
      const closed=P.canonical(object);
      const anchor=P.at(closed.getLocation());
      if (property.doors.some(door=>P.key(...door.at)===P.key(...anchor))) doorKind=1;
      else if (P.edgeSides(...anchor,closed.getFace()).every(tile=>property.tiles.has(P.key(...tile)))) doorKind=2;
      if (doorKind) model=closed;
    }
    const [x,y,z]=P.at(model.getLocation());
    const nearest=property.floors.map((f,index)=>({index,distance:f.plane===z?Math.min(...f.rows.map(([row,a,b])=>Math.abs(row-y)+Math.max(a-x,0,x-b))):Infinity})).sort((a,b)=>a.distance-b.distance)[0].index;
    const link=Navigation.usable(property,model);
    const {w,h}=link?Layer.footprint(model):{w:0,h:0};
    return [model.getId(),x,y,z,model.getType(),model.getFace(),nearest,doorKind,...(link?[w,h]:[])];
  });
}
function session(player){return ctx.previews.get(player)??ctx.drafts.get(player);}
function pair(sender,id,label,visible=true){
  sender.sendInterfaceDisplayState(uid(id),!visible);
  sender.sendString(escapeText(label),uid(id+1));
  sender.sendInterfaceActions(uid(id+1),visible?[label]:[]);
}
function open(player) {
  const view=session(player);if(!view)return;view.viewer=true;
  const sender=player.getPacketSender();
  if(player.getInterfaceId()!==GROUP){player.setInterfaceId(GROUP);sender.sendInterfaceScript(917,[-1,-3]);sender.sendSubInterface((161<<16)|16,GROUP,0,{postScripts:[{scriptId:917,args:[-1,-3]},{scriptId:227,args:[uid(1),view.readOnly?"Property viewing":"Create a home"]}]});}
  sync(player);require("./View.GhostHousing").sendState(player);
}
function sync(player) {
  const view=session(player);if(!view)return;
  const sender=player.getPacketSender(),d=view.definition,floor=d.floors[view.floorIndex??0];
  const order=d.floors.map((f,index)=>({index,level:f.level??f.plane})).sort((a,b)=>a.level-b.level);
  for(let i=0;i<8;i++){
    const f=d.floors[i],id=100+i*2;
    pair(sender,id,f?.label??`Floor ${i}`,!!f);
    sender.sendInterfaceDisplayState(uid(bankActiveComponent(id)),i!==view.floorIndex);
  }
  order.forEach(({index},row)=>sender.sendInterfacePosition(uid(100+index*2),2,row*24));
  sender.sendString(String(d.floors.length*24),uid(7));
  const property=ctx.properties.get(view.propertyId),home=property&&ctx.store.get().homes[property.id];
  view.ownerName=home?.ownerName;view.forSale=!home||home.forSale===true;
  if (property) d.price = property.price;
  sender.sendString(`${escapeText(d.name)}<br><col=b8afa0>${view.readOnly?(home?`Owned by ${escapeText(home.ownerName)}${home.forSale?" - for sale":""}`:"Available to purchase"):"Review each floor"}</col>`,uid(42));
  const list=view.readOnly&&property?require("./Panels.GhostHousing").propertyActions(player,property):[];actions.set(player,list);
  for(let i=0;i<6;i++)pair(sender,60+i*2,list[i]?.label??"",!!list[i]);
  pair(sender,30,"Use footprint",!view.readOnly);
  const selected=view.selected,included=selected&&P.floorContains(floor,...selected);
  pair(sender,36,selected?`${included?"Exclude":"Include"} tile ${selected[0]}, ${selected[1]}`:"Select a floor tile",!view.readOnly&&!!selected);
  sender.sendString(view.readOnly?"Drag to orbit | Right-drag to pan | Wheel to zoom":"Click a tile to edit | Drag to orbit | Wheel to zoom",uid(40));
}
function sale(player,property) {
  const d={id:property.id,name:property.name,price:property.price,valuation:property.valuation??Value.assess(property),floors:property.floors,doors:property.doors,sign:property.sign,signFace:property.signFace};
  ctx.previews.set(player,{definition:d,shell:shell(d),readOnly:true,propertyId:property.id,stage:"review",viewer:true,floorIndex:0,plane:d.floors[0].plane});open(player);
}
function floor(player,index) {
  const view=session(player);if(!view||!Number.isInteger(index)||!view.definition.floors[index])throw new Error("Choose a floor in the preview.");
  view.floorIndex=index;view.plane=view.definition.floors[index].plane;delete view.selected;sync(player);require("./View.GhostHousing").sendState(player);
}
function select(player,x,y,z) {
  const view=ctx.drafts.get(player);if(!require("./Ownership.GhostHousing").admin(player)||!view||view.stage!=="review"||view.plane!==z)throw new Error("Choose a floor in the authoring preview first.");
  const current=view.definition.floors[view.floorIndex??0];if(![x,y,z].every(Number.isInteger)||!current.rows.some(([row,a,b])=>Math.abs(row-y)<=3&&x>=a-3&&x<=b+3))throw new Error("Keep the footprint close to the previewed floor.");
  view.selected=[x,y,z];sync(player);
}
function closed({player,interfaceId}) {
  if(interfaceId!==GROUP)return;ctx.previews.delete(player);actions.delete(player);
  const draft=ctx.drafts.get(player);if(draft){if(draft.stage==="review"&&draft.viewer!==false)ctx.drafts.delete(player);else draft.viewer=false;}
  require("./View.GhostHousing").sendState(player);
}
function click(event) {
  if(event.groupId!==GROUP&&event.buttonId>>>16!==GROUP)return;
  event.handled=true;const player=event.player,view=session(player);if(!view)return;
  const id=(event.childId??(event.buttonId&65535))&~1;
  try {
    if(id>=100&&id<116)return floor(player,(id-100)/2);
    if([20,22,24].includes(id))return;
    if(view.readOnly){if(id>=60&&id<72)return actions.get(player)?.[(id-60)/2]?.run();return;}
    if(!require("./Ownership.GhostHousing").admin(player))throw new Error("Administrator rank is required.");
    if(id===30)return require("./Authoring.GhostHousing").confirm(player);
    if(id===36&&view.selected){const [x,y,z]=view.selected,included=P.floorContains(view.definition.floors[view.floorIndex??0],x,y,z);return require("./Authoring.GhostHousing").edit(player,x,y,z,!included);}
  }catch(error){player.sendMessage(error.message);}
}
module.exports={GROUP,uid,definition,shell,open,sync,sale,floor,select,closed,click};
