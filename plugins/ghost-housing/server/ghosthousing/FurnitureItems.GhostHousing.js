"use strict";
const ctx=require("./Context.GhostHousing");
const PAYLOAD="ghosthousing:furniture";
const itemKeys=new Map();
function initialize() {
  const C=ctx.core.CacheDefinitions,ids={...ctx.store.get().furnitureItemIds},rows=[];
  const customItems=new Set(C.getCustomItems().map(row=>row.id));
  let next=Math.max(50000,C.getCounts().items);
  for(const recipe of [...ctx.catalogue].sort((a,b)=>a.key.localeCompare(b.key))) {
    let id=ids[recipe.key];
    if(id==null){while(C.hasCustomDefinition("item",next)||customItems.has(next)||Object.values(ids).includes(next))next++;id=ids[recipe.key]=next++;}
    if(id>65534)throw new Error("No item IDs remain for housing furniture");
    const base=recipe.icon>=0?recipe.icon:C.getObjId("plank");
    rows.push({kind:"item",id,baseId:base,fields:{name:`${recipe.name} (furniture)`,inventoryActions:["Place",null,null,null,null],groundActions:[null,null,"Take",null,null],stackability:0,price:0,isTradeable:false,note:-1,noteTemplate:-1,placeholder:-1,placeholderTemplate:-1}});
    itemKeys.set(id,recipe.key);recipe.furnitureItemId=id;
  }
  for(let start=0;start<rows.length;start+=60)C.registerCustomDefinitions(rows.slice(start,start+60),`ghosthousing-furniture-${start/60}`);
  for(const row of rows)ctx.core.ItemDefinition.registerCustom(row.id,row.baseId,{stackable:false,tradeable:false,dropable:false,sellable:false,highAlch:0,lowAlch:0,value:0,grandExchangeValue:0});
  if(JSON.stringify(ids)!==JSON.stringify(ctx.store.get().furnitureItemIds))ctx.store.commit(state=>state.furnitureItemIds=ids);
}
function pack(record) {
  const id=ctx.store.get().furnitureItemIds[record.key];
  if(!Number.isInteger(id))throw new Error(`No furniture item registered for ${record.key}`);
  return {id,amount:1,meta:{[PAYLOAD]:{key:record.key,native:structuredClone(record.native??[]),creative:record.creative===true}}};
}
function unpack(item) {
  const key=itemKeys.get(item.getId());if(!key)return null;
  const payload=item.getMetaValue(PAYLOAD);
  return {key,native:payload?.key===key?structuredClone(payload.native??[]):[],creative:payload?.creative===true};
}
function action(event) {
  const payload=unpack(event.item);if(!payload)return;
  event.handled=true;
  try{require("./Building.GhostHousing").selectPacked(event.player,event.item,payload);}
  catch(error){event.player.sendMessage(error.message);}
}
module.exports={initialize,pack,unpack,action,PAYLOAD};
