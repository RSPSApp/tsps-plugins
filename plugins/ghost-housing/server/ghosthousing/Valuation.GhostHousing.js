"use strict";
const fs=require("node:fs"),path=require("node:path");
const rules=require("./data/valuation.json");
let amenities;

function loadAmenities() {
  if(amenities)return amenities;
  const shops=JSON.parse(fs.readFileSync(path.resolve("data/definitions/shops.json"),"utf8"));
  const spawns=JSON.parse(fs.readFileSync(path.resolve("data/definitions/npc-spawns.json"),"utf8"));
  const owners=new Map();
  for(const shop of shops)for(const interaction of shop.npcInteractions??[])for(const id of interaction.npcIds??[]) {
    const names=owners.get(id)??new Set();names.add(shop.name);owners.set(id,names);
  }
  amenities=[];const seen=new Set();
  for(const npc of spawns) {
    const names=[...(owners.get(npc.id)??[])];
    if(/\bbanker\b/i.test(npc.name??""))names.push("Bank");
    for(const name of names) {
      const key=`${name}:${npc.x>>3}:${npc.y>>3}`;if(seen.has(key))continue;seen.add(key);
      amenities.push({name,x:npc.x,y:npc.y,bank:name==="Bank"});
    }
  }
  return amenities;
}
function assess(definition,points=loadAmenities()) {
  const floors=definition.floors.map(floor=>({plane:floor.plane,tiles:floor.rows.reduce((sum,[,a,b])=>sum+b-a+1,0),
    balconyTiles:(floor.balconies??[]).reduce((sum,[,a,b])=>sum+b-a+1,0)}));
  const tiles=floors.reduce((sum,floor)=>sum+floor.tiles,0);
  const ground=definition.floors.find(f=>f.level===0)??definition.floors.find(f=>f.plane===Math.min(...floors.map(f=>f.plane)));
  const distance=point=>Math.min(...ground.rows.map(([y,a,b])=>Math.hypot(Math.max(a-point.x,0,point.x-b),y-point.y)));
  const city=rules.cities.map(point=>({...point,distance:Math.round(distance(point))})).sort((a,b)=>a.distance-b.distance)[0];
  const modifiers=[];
  const cityPercent=city.distance<=160?Math.round(35*(1-city.distance/160)):-Math.min(20,Math.round((city.distance-160)/16));
  modifiers.push({name:city.name,percent:cityPercent,distance:city.distance,reason:cityPercent>=0?"City centre access":"Distance from a major centre"});
  const nearby=points.map(point=>({...point,distance:Math.round(distance(point))})).sort((a,b)=>a.distance-b.distance);
  const shops=nearby.filter(point=>!point.bank&&point.distance<=rules.shopRadius).filter((point,index,list)=>list.findIndex(other=>other.name===point.name)===index).slice(0,3);
  for(const shop of shops)modifiers.push({name:shop.name,percent:Math.round(rules.shopPremium*(1-shop.distance/rules.shopRadius)),distance:shop.distance,reason:"Nearby shop"});
  const bank=nearby.find(point=>point.bank&&point.distance<=rules.bankRadius);if(bank)modifiers.push({name:"Bank",percent:Math.round(rules.bankPremium*(1-bank.distance/rules.bankRadius)),distance:bank.distance,reason:"Bank access"});
  modifiers.push(...(definition.priceModifiers??[]).map((row,index)=>({...row, customIndex:index})));
  modifiers.sort((a,b)=>Math.abs(b.percent)-Math.abs(a.percent));
  const base=Math.round(rules.tileRate*Math.pow(tiles,rules.sizeExponent)/1000)*1000;
  const percent=modifiers.reduce((sum,row)=>sum+row.percent,0);
  const uncapped=Math.round(base*(1+percent/100)/1000)*1000;
  return {version:3,tiles,floors,base,modifiers,percent,uncapped,price:Math.max(rules.minimum,Math.min(rules.maximum,uncapped)),minimum:rules.minimum,maximum:rules.maximum};
}
function lines(value) {
  return [`${value.tiles} tiles across ${value.floors.length} floor${value.floors.length===1?"":"s"}: ${value.base.toLocaleString()} coins`,
    ...value.modifiers.map(row=>`${row.percent>=0?"+":""}${row.percent}% ${row.customIndex!==undefined?row.name:`${row.reason.toLowerCase()}: ${row.name} (${row.distance} tiles)`}`),
    ...(value.price!==value.uncapped?[`Property price limited to ${value.price.toLocaleString()} coins`]:[]),
    `Total price: ${value.price.toLocaleString()} coins`];
}
module.exports={assess,lines,loadAmenities};
