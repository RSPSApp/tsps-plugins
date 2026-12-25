"use strict";

const {createWidgetGroup,TYPE_TEXT,TYPE_MODEL,FLAG_OP1}=require("../helpers/widgetGroup");
const {COLOUR,HIDDEN,geometry,box,text,sprite,bankButton,bankActiveComponent,shortTab,escapeText}=require("./Style.GhostHousing");
const ctx=require("./Context.GhostHousing");
const Building=require("./Building.GhostHousing");
const Access=require("./Ownership.GhostHousing");
const Catalogue=require("./Catalogue.GhostHousing");

const GROUP=30018, MAIN_MODAL=(161<<16)|16, uid=id=>(GROUP<<16)|id;
const C={FRAME:1,SEARCH_BG:2,SEARCH:3,COUNT:28,GRID:599,SCROLL:600,INSPECTOR:7,PREVIEW_BG:8,PREVIEW_BORDER:9,
  MODEL:10,EMPTY:11,NAME:12,SOURCE:13,REQUIRE:14,DETAILS:15,DETAIL_BAR:16,DETAIL_HEIGHT:17,
  MATERIAL_TEXT:18,PROBLEM:19,PLACE:20,PLACE_TEXT:21,CREATIVE:22,CREATIVE_TEXT:23,CREATIVE_WRAP:24,
  TAB:30,TAB_TEXT:550,SORT:50,MATERIALS_FIRST:56,CARD:100,CARD_PLATE:120,CARD_ICON:160,CARD_NAME:220,CARD_LEVEL:280,LAYOUT:350,DATA:360};
// Allow for a partial first row and alternating section headers in the tall viewport.
const MAX_HEIGHT=620, SLOTS=18, PART_SIZE=42, DATA_PARTS=16;
const DETAILS_TOP=26, MATERIALS_TOP=64, INSPECTOR_FOOTER=56;
const sessions=new WeakMap(), lastTab=new WeakMap();
const ORDER_ATTRIBUTE="ghosthousing:catalogue-order";
const SORTS=[{name:"Level",width:48,x:273},{name:"A-Z",width:48,x:221},{name:"OSRS room",width:74,x:143}];
const DEFAULT_ORDER={sort:0,materialsFirst:false};
const title=value=>value?.toLowerCase().replace(/_/g," ").replace(/\b\w/,letter=>letter.toUpperCase())??"";

function definition() {
  const {widgets,add}=createWidgetGroup(GROUP);
  const root=add(0,-1,{rawWidth:18,rawHeight:18,widthMode:1,heightMode:1,width:494,height:316,
    maxWidth:738,maxHeight:MAX_HEIGHT,xPositionMode:1,yPositionMode:1,noClickThrough:true});
  add(C.FRAME,root,{widthMode:1,heightMode:1});

  const action=label=>({flags:FLAG_OP1,actions:[label]});
  const right={xPositionMode:2}, bottom={yPositionMode:2};
  const responsive={widthMode:1,heightMode:1};
  const previewComponents=[C.MODEL,C.PREVIEW_BG,C.PREVIEW_BORDER,C.DETAIL_BAR,C.PLACE,C.PROBLEM];

  const search=add(C.SEARCH_BG,root,box(13,36,157,24,{widthMode:1,opacity:155,...action("Search furniture")}));
  add(70,search,box(0,0,0,24,{widthMode:1,filled:false,color:COLOUR.outer}));
  add(71,search,box(1,1,2,22,{widthMode:1,filled:false,color:COLOUR.inner}));
  add(C.SEARCH,root,text(20,36,172,24,"Search furniture",{widthMode:1,...action("Search furniture")}));
  const creativeControl=add(C.CREATIVE_WRAP,root,geometry(13,36,132,24,{...right,...HIDDEN}));
  bankButton(add,creativeControl,C.CREATIVE,"Creative",0,0,132,24);

  // The outer light rim of a tabs_short sprite meets the inset light line of the etched panel.
  const tabBar=add(72,root,geometry(13,64,26,21,{widthMode:1}));
  const tabVisibility=[];
  const tabWidth=Math.floor(16384/Catalogue.TABS.length);
  const tabs=Catalogue.TABS.map((label,index)=>{
    const id=C.TAB+index,caption=C.TAB_TEXT+index;
    const last=index===Catalogue.TABS.length-1;
    const tab=add(id,tabBar,geometry(last?0:index*tabWidth,0,tabWidth,21,
      {widthMode:2,xPositionMode:last?2:3}));
    const idle=add(520+index*3,tab,{widthMode:1,heightMode:1});
    const hover=add(521+index*3,tab,{widthMode:1,heightMode:1,...HIDDEN});
    const active=add(522+index*3,tab,{widthMode:1,heightMode:1,...(index===0?{}:HIDDEN)});
    // Each tab has its own group of sprites, with active above hover and the action above both.
    shortTab(add,idle,440+index*9,2279,2280);
    shortTab(add,hover,443+index*9,2281,2282);
    shortTab(add,active,446+index*9,2277,2278);
    add(caption,tab,text(0,0,0,21,label,{widthMode:1,fontId:495,xTextAlignment:1,textColor:COLOUR.orange,
      ...action(label),onMouseOver:[69,0,hover],onMouseLeave:[69,1,hover]}));
    tabVisibility.push({component:522+index*3,tabs:[index]});
    return {id,caption};
  });

  add(25,root,box(12,84,24,29,{widthMode:1,color:COLOUR.header,opacity:160}));
  add(26,root,box(12,84,24,29,{widthMode:1,filled:false,color:COLOUR.outer}));
  add(27,root,box(13,85,26,27,{widthMode:1,filled:false,color:COLOUR.inner}));
  add(C.COUNT,root,text(19,88,324,21,"",{widthMode:1,textColor:COLOUR.muted}));
  SORTS.forEach(({name,width,x},index)=>bankButton(add,root,C.SORT+2*index,name,x,88,width,21,right,true));
  bankButton(add,root,C.MATERIALS_FIRST,"[ ] Materials first",15,88,123,21,right,true);

  const listPanel=add(93,root,geometry(12,114,212,128,responsive));
  add(94,listPanel,box(2,2,4,4,{...responsive,opacity:195}));
  add(95,listPanel,box(0,0,0,0,{...responsive,filled:false,color:COLOUR.outer}));
  add(96,listPanel,box(1,1,2,2,{...responsive,filled:false,color:COLOUR.inner}));
  const grid=add(C.GRID,listPanel,geometry(2,2,22,4,{...responsive,scrollHeight:38}));
  add(97,listPanel,box(20,2,1,4,{...right,heightMode:1,color:COLOUR.outer}));
  add(98,listPanel,box(19,2,1,4,{...right,heightMode:1,color:COLOUR.inner}));
  add(C.SCROLL,listPanel,geometry(2,2,16,4,{...right,heightMode:1,noClickThrough:true}));
  for(let i=0;i<SLOTS;i++) {
    add(C.CARD+i,grid,box(0,0,0,38,{widthMode:1,opacity:175,...action("Inspect")}));
    add(C.CARD_PLATE+i,grid,sprite(1,1,40,36,1120));
    add(C.CARD_ICON+i,grid,sprite(3,0,36,32,-1,{itemQuantityMode:0,borderType:1,graphicShadow:0x333333,...action("Inspect")}));
    add(C.CARD_NAME+i,grid,text(46,0,52,18,"",{widthMode:1,fontId:495,overflowScroll:true,mouseOverColor:COLOUR.white,...action("Inspect")}));
    add(C.CARD_LEVEL+i,grid,text(46,19,100,16,"",{textColor:COLOUR.muted,...action("Inspect")}));
  }

  const inspector=add(C.INSPECTOR,root,geometry(12,114,186,128,{...right,heightMode:1}));
  const inspectorChrome=add(5,inspector,{widthMode:1,heightMode:1});
  add(700,inspectorChrome,box(2,2,182,4,{heightMode:1,opacity:195}));
  add(701,inspectorChrome,box(0,0,186,0,{heightMode:1,filled:false,color:COLOUR.outer}));
  add(702,inspectorChrome,box(1,1,184,2,{heightMode:1,filled:false,color:COLOUR.inner}));
  add(703,inspectorChrome,box(2,2,182,21,{color:COLOUR.header,opacity:160}));
  add(704,inspectorChrome,box(2,23,182,1,{color:COLOUR.outer}));
  add(705,inspectorChrome,box(2,24,182,1,{color:COLOUR.inner}));
  // Scroll the whole recipe when there is less room than its preview and material list need.
  const details=add(C.DETAILS,inspector,geometry(8,DETAILS_TOP,152,DETAILS_TOP+INSPECTOR_FOOTER,{heightMode:1}));
  add(C.PREVIEW_BG,details,box(0,4,62,54,{color:COLOUR.recessed,opacity:115,...HIDDEN}));
  add(C.PREVIEW_BORDER,details,box(0,4,62,54,{color:COLOUR.inner,filled:false,...HIDDEN}));
  add(C.MODEL,details,{type:TYPE_MODEL,...geometry(1,5,60,52),
    modelId:-1,rotationX:236,rotationY:318,modelZoom:680,fitModel:true,recycleModel:true,...HIDDEN});
  add(C.EMPTY,details,text(0,4,152,36,"Select furniture to view<br>its model and materials.",
    {xTextAlignment:1,yTextAlignment:0,textColor:COLOUR.muted}));
  add(C.NAME,inspector,text(8,2,170,21,"",{fontId:496,textColor:COLOUR.orange,overflowScroll:true}));
  add(C.SOURCE,details,text(67,4,85,26,"",{textColor:COLOUR.muted}));
  add(C.REQUIRE,details,text(67,31,85,27));
  add(C.MATERIAL_TEXT,details,text(0,MATERIALS_TOP,152,200,"",{lineHeight:13,yTextAlignment:0}));
  add(C.DETAIL_BAR,inspector,geometry(162,DETAILS_TOP,16,DETAILS_TOP+INSPECTOR_FOOTER,{heightMode:1,noClickThrough:true,...HIDDEN}));
  add(C.DETAIL_HEIGHT,root,text(0,0,0,0,"0",HIDDEN));
  add(706,inspectorChrome,box(7,51,172,1,{...bottom,color:COLOUR.outer}));
  add(707,inspectorChrome,box(7,50,172,1,{...bottom,color:COLOUR.inner}));
  add(C.PROBLEM,inspector,text(8,24,170,22,"",{...bottom,textColor:COLOUR.gold,...HIDDEN}));
  bankButton(add,inspector,C.PLACE,"Place furniture",8,4,170,20,{...bottom,...HIDDEN});

  add(C.LAYOUT,root,{type:TYPE_TEXT,...HIDDEN});
  for(let i=0;i<DATA_PARTS;i++)add(C.DATA+i,root,{type:TYPE_TEXT,...HIDDEN});
  return {groupId:GROUP,widgets,
    search:{focusOnOpen:false,inputComponent:C.SEARCH,backgroundComponent:C.SEARCH_BG,dataComponent:C.DATA,
      extraDataComponents:Array.from({length:DATA_PARTS-1},(_,i)=>C.DATA+i+1),maxLength:60,placeholder:"Search furniture...",textTemplate:"%s",caret:"|",
      focusColor:COLOUR.even,blurColor:COLOUR.tint,allTabs:true,allTabsOrder:0,matchWords:true},
    tabs:{components:tabs.map(tab=>tab.id),labelComponents:tabs.map(tab=>tab.caption),labels:Catalogue.TABS,
      layoutComponent:C.LAYOUT,visibility:tabVisibility,activeTemplate:"<col=ffa82f>%s</col>",clearQuery:true},
    list:{viewComponent:C.GRID,scrollbarComponent:C.SCROLL,slotCount:SLOTS,columns:1,rowHeight:38,
      iconStart:C.CARD_ICON,iconBaseY:3,labelStart:C.CARD_NAME,backgroundStart:C.CARD,detailStart:C.CARD_LEVEL,
      rowParts:[C.CARD_PLATE],itemLabel:"%name",detailLabel:"%detail",clickable:true,nameTarget:true,
      stripeColors:[COLOUR.even,COLOUR.odd],headerLabel:"%name",
      headerStyle:{height:21,backgroundColor:COLOUR.header,textColor:COLOUR.orange,fontId:494},
      select:{emptyComponent:C.EMPTY,clearOnQuery:true,backgroundColor:COLOUR.crimson,
        iconComponent:C.MODEL,autoHideIcon:true,clearComponents:previewComponents,
        showComponents:[C.PREVIEW_BG,C.PREVIEW_BORDER,C.DETAIL_BAR,C.PROBLEM],
        actionComponents:[{field:"action",components:[C.PLACE,C.PLACE_TEXT]}],
        texts:{name:C.NAME,source:C.SOURCE,requirements:C.REQUIRE,materials:C.MATERIAL_TEXT,height:C.DETAIL_HEIGHT,action:C.PLACE_TEXT}}},
    scroll:[{viewComponent:C.DETAILS,scrollbarComponent:C.DETAIL_BAR,contentHeightComponent:C.DETAIL_HEIGHT,
      contentHeight:0,resetOnComponents:[
        ...tabs.flatMap(({id,caption})=>[id,caption]),
        ...[C.CARD,C.CARD_ICON,C.CARD_NAME].flatMap(start=>Array.from({length:SLOTS},(_,i)=>start+i)),
      ]}],
    status:{component:C.COUNT,matches:"%total found",empty:"No matches."}};
}

function creative(player){return Access.admin(player)&&ctx.creative.has(player);}

function recipesFor(player,record) {
  const free=creative(player);
  return ctx.catalogue.filter(recipe=>record
    ? Catalogue.worldCompatible(recipe)&&recipe.upgradeFrom===record.key
    : Catalogue.canPlaceNew(recipe,free));
}

function rowsFor(player,record,selected,order) {
  const rows=[...selected].map(([id,recipe])=>({id,recipe}));
  const stock={player,keys:rows.map(({recipe})=>recipe.key),previous:record?.key};
  if(order.materialsFirst)ctx.api.emitCustomEvent("construction:world-available-materials",stock);
  const inStock=recipe=>Number(stock.available?.has(recipe.key)??false);
  const byName=(a,b)=>a.name.localeCompare(b.name)||a.key.localeCompare(b.key);
  const byLevel=(a,b)=>a.level-b.level||byName(a,b);
  const byRoom=(a,b)=>Number(!a.category)-Number(!b.category)||(a.category??"").localeCompare(b.category??"")||byLevel(a,b);
  const compare=[byLevel,byName,byRoom][order.sort];
  rows.sort(({recipe:a},{recipe:b})=>inStock(b)-inStock(a)||compare(a,b));
  return {rows,inStock};
}

function tabRows(rows, order, inStock) {
  if(order.sort!==2)return rows.map(row=>row.id);
  let previous;
  return rows.flatMap(({id,recipe})=>{
    const room=title(recipe.category)||"Other furniture";
    const section=order.materialsFirst&&inStock(recipe)?`${room} (materials ready)`:room;
    if(previous===section)return [id];
    previous=section;
    return [{header:section},id];
  });
}

function card(recipe, id, upgrading) {
  const levels=[`${recipe.level} Construction`,...(recipe.secondaryLevels??[]).map(skill=>`${skill.level} ${skill.name}`)];
  const ingredients=(recipe.materials??[]).map(material=>`${material.amount.toLocaleString()} x ${material.name}`);
  ingredients.push(recipe.tool==="watering-can"?"Filled watering can":"Hammer and saw");
  const source=title(recipe.category);
  const loc=recipe.locs?.[0]?.id??recipe.objectIds.find(id=>id>=0);
  return {id,name:recipe.name,icon:recipe.icon>=0?recipe.icon:undefined,loc,
    terms:`${recipe.key.toLowerCase().replace(/_/g," ")} ${source} ${title(recipe.hotspotKey)}`,
    detail:`Level ${recipe.level}`,
    panel:{name:escapeText(recipe.name),source:escapeText(source),requirements:levels.join("<br>"),
      materials:`<col=ff981f>To build</col><br>${ingredients.map(escapeText).join("<br>")}`,
      height:String(MATERIALS_TOP+(ingredients.length+1)*13+3),action:upgrading?"Upgrade furniture":"Place furniture"}};
}

function show(player,record,active=record?0:lastTab.get(player)??0) {
  const ownership=Building.owned(player);
  if(!ownership)throw new Error("Enter your own home to decorate it.");
  const recipes=recipesFor(player,record);
  if(record&&!recipes.length){player.sendMessage("This furniture has no further upgrades.");return;}
  // Opening the catalogue cancels a pending placement, including multi-tick build attempts.
  if(ctx.selection.delete(player))require("./View.GhostHousing").sendState(player);
  const ids=new Map(ctx.catalogue.map((recipe,index)=>[recipe.key,index+1]));
  const selected=new Map(recipes.map(recipe=>[ids.get(recipe.key),recipe]));
  const rows=[...selected].map(([id,recipe])=>card(recipe,id,!!record));
  const session={area:ownership.area,recordId:record?.id,selected,recipe:null,tab:active};
  sessions.set(player,session);
  const sender=player.getPacketSender();
  if(player.getInterfaceId()!==GROUP){
    player.setInterfaceId(GROUP);
    sender.sendInterfaceScript(917,[-1,-3]);
    sender.sendSubInterface(MAIN_MODAL,GROUP,0,{postScripts:[{scriptId:917,args:[-1,-3]},
      {scriptId:227,args:[uid(C.FRAME),record?`Upgrade ${escapeText(record.name)}`:"World home furniture"]}]});
  }
  for(let i=0;i<DATA_PARTS;i++)sender.sendString(JSON.stringify(rows.slice(i*PART_SIZE,(i+1)*PART_SIZE)),uid(C.DATA+i));
  sender.sendInterfaceActions(uid(C.PLACE_TEXT),[record?"Upgrade furniture":"Place furniture"]);
  sendOrder(player,record,session);
  if(Access.admin(player))sender.sendString(`${creative(player)?"[x]":"[ ]"} Creative`,uid(C.CREATIVE_TEXT));
}

function sendOrder(player,record,session) {
  const order=player.getAttribute(ORDER_ATTRIBUTE)??DEFAULT_ORDER;
  const {rows,inStock}=rowsFor(player,record,session.selected,order);
  const tabs=Catalogue.TABS.map(()=>[]);
  for(const row of rows) {
    tabs[0].push(row);
    for(const tab of Catalogue.categoryTabs(row.recipe))tabs[tab].push(row);
  }
  const sender=player.getPacketSender();
  sender.sendString(JSON.stringify({active:session.tab,tabs:tabs.map(tab=>tabRows(tab,order,inStock)),
    visibility:[{component:C.CREATIVE_WRAP,hidden:!Access.admin(player)}]}),uid(C.LAYOUT));
  sender.sendString("",uid(C.PROBLEM));
  SORTS.forEach(({name},index)=>{
    const button=C.SORT+2*index;
    sender.sendInterfaceDisplayState(uid(bankActiveComponent(button)),order.sort!==index);
    sender.sendString(name,uid(button+1));
  });
  sender.sendInterfaceDisplayState(uid(bankActiveComponent(C.MATERIALS_FIRST)),!order.materialsFirst);
  sender.sendString(`${order.materialsFirst?"[x]":"[ ]"} Materials first`,uid(C.MATERIALS_FIRST+1));
  session.recipe=null;
}

function open(player){show(player);}
function upgrade(player,record) {
  if(!record)throw new Error("That furniture has changed.");
  show(player,record);
}

function check(player,recipe,record) {
  const event={player,key:recipe.key,previous:record?.key,creative:creative(player)};
  ctx.api.emitCustomEvent("construction:world-check",event);
  return event.problem===undefined?"This recipe is unavailable.":event.problem;
}

function hint(player,recipe,record) {
  const problem=check(player,recipe,record);
  const text=typeof problem==="string"?problem:problem?"Bring the listed materials.":creative(player)?"Creative mode is active.":"Ready to place.";
  player.getPacketSender().sendString(escapeText(text),uid(C.PROBLEM));
  return problem;
}

function click(event) {
  if(event.groupId!==GROUP&&event.buttonId>>>16!==GROUP)return;
  event.handled=true;
  const {player}=event,child=event.childId??(event.buttonId&65535),session=sessions.get(player);
  if(!session||player.getInterfaceId()!==GROUP)return;
  const ownership=Building.owned(player);
  if(!ownership||ownership.area!==session.area)return;
  const record=session.recordId?ownership.home.furniture.find(row=>row.id===session.recordId):null;
  if(session.recordId&&!record){player.sendMessage("That furniture has changed.");return;}
  try {
    if(child===C.CREATIVE||child===C.CREATIVE_TEXT){
      require("./Panels.GhostHousing").creative(player);
      player.getFrameUpdater().clear(uid(C.SEARCH));
      player.getPacketSender().sendString("Search furniture...",uid(C.SEARCH));
      show(player,record,session.tab);return;
    }
    if(child>=C.SORT&&child<=C.MATERIALS_FIRST+1) {
      const order=player.getAttribute(ORDER_ATTRIBUTE)??DEFAULT_ORDER;
      const selection=child>=C.MATERIALS_FIRST?{materialsFirst:!order.materialsFirst}:{sort:(child-C.SORT)>>1};
      player.setAttribute(ORDER_ATTRIBUTE,{...order,...selection});
      sendOrder(player,record,session);
      return;
    }
    const tab=child>=C.TAB_TEXT?child-C.TAB_TEXT:child-C.TAB;
    if(tab>=0&&tab<Catalogue.TABS.length) {
      session.tab=tab;
      if(!record)lastTab.set(player,tab);
      session.recipe=null;return;
    }
    if(child===C.PLACE||child===C.PLACE_TEXT){
      const recipe=session.recipe;
      if(!recipe||hint(player,recipe,record))return;
      Building.select(player,recipe.key,{upgrade:record});
      if(record)Building.place(player,record.x,record.y,record.plane,...(record.offset??[]));
      return;
    }
    if(![C.CARD,C.CARD_ICON,C.CARD_NAME,C.CARD_LEVEL].some(first=>child>=first&&child<first+SLOTS))return;
    const recipe=session.selected.get(event.slot);
    if(!recipe)return;
    session.recipe=recipe;
    const sender=player.getPacketSender();
    if(recipe.icon>=0) {
      sender.sendInterfaceModel(uid(C.MODEL),recipe.icon,1);
      sender.sendInterfaceRotateSpeed(uid(C.MODEL),0,3);
    }
    hint(player,recipe,record);
  }catch(error){player.sendMessage(error.message);}
}

function closed({player,interfaceId}){if(interfaceId===GROUP)sessions.delete(player);}

module.exports={upgrade,definition,open,click,closed,GROUP,ORDER_ATTRIBUTE};
