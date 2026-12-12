"use strict";
const {isDeepStrictEqual}=require("node:util");
const ctx=require("./Context.GhostHousing");
const RECEIPTS="ghosthousing:deliveries";
const STALL_PROCEEDS="stall-proceeds";
const STALL_STOCK="stall-stock";
const locks=new Set();
const normalize=name=>String(name).trim().toLowerCase().replace(/_/g," ");
function persistence(){return ctx.core.GameConstants.PLAYER_PERSISTENCE;}
function toItem(row){return new ctx.core.Item(row.id,row.amount,row.meta??null);}
function matching(a,b){return a.getId()===b.getId()&&JSON.stringify(a.getMeta())===JSON.stringify(b.getMeta());}
function append(banks,row,free=Infinity,singleStack=false) {
  const item=toItem(row),values=[...banks.values()];
  let hasStack=false;
  for(const items of values)for(const old of items)if(old&&matching(old,item)) {
    if(old.amount+item.amount<=0x7fffffff){old.amount+=item.amount;return true;}
    hasStack=true;
  }
  if(free<=0||(singleStack&&hasStack))return false;
  const main=banks.get(0)??[];banks.set(0,main);
  const index=main.findIndex(old=>!old||old.id<0);
  if(index>=0)main[index]=item;
  else if(values.reduce((n,items)=>n+items.filter(old=>old?.id>=0).length,0)<ctx.core.Bank.MAX_SLOTS)main.push(item);
  else return false;
  return true;
}
/** The receipt and item are persisted together. Replaying after a crash never delivers twice. */
async function apply(username,profile,id,update) {
  const backend=persistence(),player=ctx.core.World.getPlayerByName(username);
  if(player&&player.getProfile()!==profile)throw new Error("That account's other character is online. Try again after they log out.");
  if(player) {
    const receipts=player.getAttribute(RECEIPTS)??[];if(receipts.includes(id)){backend.save(player,"ghosthousing-replay");await backend.flush();return true;}
    player.getBank(0);
    const banks=new Map(player.getBanks().slice(0,ctx.core.Bank.BANK_SEARCH_TAB_INDEX).flatMap((bank,index)=>bank?[[index,bank.getItems().map(item=>item.clone())]]:[]));
    const inventory=player.getInventory().getItems().map(item=>item.clone());
    const attributes={receipts:[...receipts],banks,inventory,free:player.getBank(0).getFreeSlots()};
    if(update(attributes)===false)return false;
    for(const [index,items] of banks)player.getBank(index).setItems(items);
    player.getInventory().setItems(inventory);
    player.setAttribute(RECEIPTS,[...receipts,id]);
    backend.save(player,"ghosthousing");await backend.flush();
    player.getInventory().refreshItems();return true;
  }
  let applied=false;
  const exists=await backend.updateOffline(username,save=>{
    const receipts=save.attributes?.[RECEIPTS]??[];if(receipts.includes(id)){applied=true;return;}
    const attributes={receipts,banks:save.getBanks(),inventory:save.getInventory()??[],free:Infinity};
    if(update(attributes)===false)return;
    save.attributes={...save.attributes,[RECEIPTS]:[...receipts,id]};applied=true;
  },"ghosthousing",profile);
  if(!exists)throw new Error("That player does not have a saved character.");
  return applied;
}

function checkpoint(username,profile,id,update,{bank=false}={}) {
  let replayed=false;
  let liveBanks;
  const done=persistence().checkpoint(username,profile,(save,online)=>{
    const receipts=save.attributes?.[RECEIPTS]??[];
    if(receipts.includes(id)){replayed=true;return false;}
    // A normal logout snapshot may include trade escrow or a character held by
    // another activity. Never publish that snapshot over a different live inventory.
    if(!bank&&online&&!isDeepStrictEqual(save.getInventory(),online.getInventory().getItems())) {
      throw new Error("The saved inventory differs from the character's current inventory.");
    }
    const account={inventory:save.getInventory()};
    if(bank) {
      const {Bank}=ctx.core;
      if(online) {
        account.free=online.getBank(0).getFreeSlots();
        liveBanks=new Map(online.getBanks().slice(0,Bank.BANK_SEARCH_TAB_INDEX).flatMap((tab,index)=>
          tab?[[index,tab.getItems().map(item=>item.clone())]]:[]));
      } else {
        const occupied=[...save.getBanks().values()].reduce((sum,items)=>sum+items.filter(item=>item?.id>=0).length,0);
        account.free=Bank.getCapacity({getAttribute:key=>save.attributes?.[key]})-occupied;
      }
      account.banks=liveBanks??save.getBanks();
    }
    if(update(account)===false)return false;
    if(liveBanks)for(const [index,items] of liveBanks)save.getBanks().set(index,items.filter(item=>item?.id>=0));
    save.attributes={...save.attributes,[RECEIPTS]:[...receipts,id]};
    return true;
  },(save,online)=>{
    if(liveBanks) {
      for(const [index,items] of liveBanks)online.getBank(index).setItems(items);
    } else online.getInventory().setItems(save.getInventory());
    online.setAttribute(RECEIPTS,save.attributes[RECEIPTS]);
    if(!bank)online.getInventory().refreshItems();
    else if(ctx.core.Bank.isOpen(online))online.getBank(online.getCurrentBankTab()).refreshItems();
  },"ghosthousing-market");
  return done||replayed;
}

async function deliver(username,profile="main") {
  const key=`${normalize(username)}:${profile}`;if(locks.has(key))return;locks.add(key);
  try {
    const attempted=new Set();
    let pending=false;
    while(true) {
      const delivery=ctx.store.get().deliveries.find(row=>!attempted.has(row.id)&&normalize(row.owner)===normalize(username)&&row.profile===profile);
      if(!delivery)break;
      attempted.add(delivery.id);
      const stallDelivery=delivery.kind===STALL_PROCEEDS||delivery.kind===STALL_STOCK;
      let destination;
      const update=account=>{
        if(delivery.inventoryFirst) {
          const slot=account.inventory.findIndex(item=>!item||item.id<0);
          if(slot>=0) {
            account.inventory[slot]=toItem(delivery.item);
            destination="inventory";
            return true;
          }
        }
        if(!append(account.banks,delivery.item,account.free,stallDelivery))return false;
        destination="bank";
        return true;
      };
      let done;
      try {
        done=stallDelivery
          ?checkpoint(username,profile,delivery.id,update,{bank:true})
          :await apply(username,profile,delivery.id,update);
      } catch(error) {
        if(!stallDelivery)throw error;
        console.error("[GhostHousing] pending market delivery",delivery.id,error.message);
        pending=true;
        continue;
      }
      const player=ctx.core.World.getPlayerByName(username);
      if(!done){pending=true;continue;}
      ctx.store.commit(state=>state.deliveries=state.deliveries.filter(row=>row.id!==delivery.id));
      if(delivery.inventoryFirst&&destination)player?.sendMessage(`You pack the furniture into your ${destination}.`);
    }
    if(pending)ctx.core.World.getPlayerByName(username)?.sendMessage("Your housing returns are waiting. Make room and collect them from House Options.");
  }finally{locks.delete(key);}
}
function queue(state,owner,profile,items,operationId,inventoryFirst=false,kind) {
  items.forEach(({kind:itemKind,...item},index)=>state.deliveries.push({id:`${operationId}:${index}`,owner:normalize(owner),profile:profile??"main",item,inventoryFirst,kind:kind??itemKind}));
}
function login({player}) {deliver(player.getUsername(),player.getProfile()).catch(error=>console.error("[GhostHousing] delivery",error));}
module.exports={RECEIPTS,STALL_PROCEEDS,STALL_STOCK,apply,checkpoint,deliver,queue,login,append,normalize};
