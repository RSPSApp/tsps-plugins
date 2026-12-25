"use strict";
const ctx = require("./Context.GhostHousing");
const View = require("./View.GhostHousing");
const {key,at} = require("./Properties.GhostHousing");
const Navigation=require("./Navigation.GhostHousing");
const StallDisplay=require("./StallDisplay.GhostHousing");
const NAVIGATION = /\b(ladder|staircase|stairs|stair|stairway|stairwell|steps|trapdoor|manhole|rope|door|gate)\b/i;

function footprint(object) {
  const definition=object.getDefinition(), [x,y,z]=at(object.getLocation());
  let w=definition?.getSizeX?.()??1,h=definition?.getSizeY?.()??1;
  if(object.getFace()&1)[w,h]=[h,w];
  return {x,y,z,w,h};
}

function mapObjects(property) {
  const found=new Set(),loaded=new Set();
  for(const tile of property.tiles) {
    const [x,y,z]=tile.split(",").map(Number);
    const region=`${x>>6},${y>>6}`;if(!loaded.has(region)){ctx.core.RegionManager.loadMapFiles(x,y);loaded.add(region);}
    for(let a=x-1;a<=x+1;a++)for(let b=y-1;b<=y+1;b++) {
      const location=new ctx.core.Location(a,b,z);
      for(const object of ctx.core.MapObjects.getObjectsAt(location,null))found.add(object);
    }
  }
  return [...found];
}

function removable(property,object) {
  const type=object.getType();
  if(ctx.signIds.includes(object.getId()))return false;
  if(Navigation.isClimb(object)) {
    const navigation=Navigation.inspect(property,object);
    return navigation.touches&&navigation.routes.length===0;
  }
  const name=object.getDefinition()?.getName?.()??"";
  if(/\b(pillar|column|railing|balustrade|support beam)\b/i.test(name))return false;
  // Some cache columns are unnamed centrepieces. Keep non-interactive, solid
  // supports on a balcony, where they are part of the building's shell.
  const {x,y,z,w,h}=footprint(object);
  if(type===10&&(!name||name==="null")&&w===1&&h===1&&object.getDefinition()?.isImpenetrable?.()===true&&
    !object.getDefinition()?.getActions?.()?.some(Boolean)&&property.floors.some(f=>f.plane===z&&(f.balconies??[]).some(([row,a,b])=>row===y&&x>=a&&x<=b)))return false;
  if(type<=3||type===9||type>=12&&type<=21||/\b(door|gate)\b/i.test(name))return false;
  if(type>=4&&type<=8&&[[0,0],[-1,0],[1,0],[0,-1],[0,1]].some(([dx,dy])=>property.tiles.has(key(x+dx,y+dy,z))))return true;
  for(let dx=0;dx<w;dx++)for(let dy=0;dy<h;dy++)if(property.tiles.has(key(x+dx,y+dy,z)))return true;
  return false;
}

function layerFor(property) {
  if(ctx.layers.has(property.id))return ctx.layers.get(property.id);
  const {PrivateArea,Boundary,RegionManager,GameObject,Location,ObjectManager}=ctx.core;
  class HomeLayer extends PrivateArea {
    ghostHousing=true;
    property=property;
    original=[];
    removed=new Set();
    built=new Map();
    furnitureSlots=new Map();
    sceneryOverrides=new Map();
    constructor() {
      super(property.floors.flatMap(f=>f.rows.map(([y,x1,x2])=>new Boundary(x1,x2,y,y,f.plane))));
      const scenery=mapObjects(property);
      this.original=scenery.filter(object=>removable(property,object));
      this.removed=new Set(this.original.map(View.objectIdentity));
      this.scenery=scenery;
      this.protectedTiles=require("./Building.GhostHousing").protectedTiles(this);
      this.clippingTiles=this.collectClippingTiles();
      require("./Construction.GhostHousing").attach(this);
    }
    process(player) { ctx.api.emitCustomEvent("construction:external-process",{player,house:this}); }
    postLeave(player,logout) {
      this.remove(player);
      if (!player.isPlayer()) return;
      ctx.api.emitCustomEvent("construction:external-leave",{player,house:this});
      this.setFurnitureUser(player, null);
      require("./Building.GhostHousing").setBuildMode(player, false, false);
      // The furnished layer remains available for visits while its owner is offline.
    }
    canAttack(_attacker, target){return target.getPrivateArea()===this && this.furnitureActors.has(target);}
    canCastOnNpc(){return false;}
    usesWorldSceneDeltas(){return true;}
    usesSceneryVariants(){return true;}
    collectClippingTiles() {
      const touched = new Set(property.tiles);
      for (const object of this.scenery) {
        const {x,y,z,w,h} = footprint(object);
        for (let a=x-1;a<=x+w;a++) for (let b=y-1;b<=y+h;b++) touched.add(key(a,b,z));
      }
      return [...touched].map(tile => new Location(...tile.split(",").map(Number)));
    }

    rebuild() {
      require("./Construction.GhostHousing").sync(this);
      const next = new Map();
      const oldSlots = new Map([...this.built.values()].map(object => [this.sceneSlot(object), object]));
      for (const [id, entry] of this.nativeFurniture) {
        if (this.hiddenFurniture.has(entry.furniture)) continue;
        const model = this.furnitureObjectId(entry.room, entry.furniture);
        const slot = key(...at(entry.location)) + "," + entry.furniture.type;
        const old = oldSlots.get(slot);
        const [offsetX, offsetY, yaw] = entry.offset;
        const [oldX=0, oldY=0, oldYaw=0] = old?.getRenderOffset() ?? [];
        if (old && old.getId() === model && old.getFace() === entry.face && oldX === offsetX && oldY === offsetY && oldYaw === yaw) {
          next.set(id, old);
        } else {
          const object = new GameObject(model, entry.location, entry.furniture.type, entry.face, this);
          object.setRenderOffset(offsetX, offsetY, yaw);
          object.setClippingFootprint(entry.collisionTiles);
          next.set(id, object);
        }
      }

      const nextSlots = new Map([...next.values()].map(object => [this.sceneSlot(object), object]));
      for (const [slot, old] of oldSlots) {
        if (!nextSlots.has(slot)) ObjectManager.deregister(old, true);
      }
      for (const [slot, object] of nextSlots) {
        const old = oldSlots.get(slot);
        if (old === object) continue;
        if (old) ObjectManager.replaceInPlace(old, object);
        else ObjectManager.register(object, true);
      }
      this.built = next;
      this.furnitureSlots = new Map([...next].map(([id, object]) => [object, id]));
      this.furnitureObjects = [...next.values()];
      this.rebuildClipping();
    }

    sceneSlot(object) {
      return key(...at(object.getLocation())) + "," + object.getType();
    }

    rebuildClipping() {
      const clipping = [];
      for (const location of this.clippingTiles) {
        this.setClip(location, RegionManager.getClipping(location.x, location.y, location.z, null));
      }
      // A recovered balcony nook has a real floor and three supported open edges.
      // Clear only its terrain bit in this layer, retaining structural edges.
      for (const floor of property.floors) {
        for (const [y,from,to] of floor.recoveredBalcony??[]) for(let x=from;x<=to;x++) {
          if(property.tiles.has(key(x,y,floor.plane)))RegionManager.removeClipping(x,y,floor.plane,RegionManager.BLOCKED_TILE,this);
        }
      }
      for (const object of this.scenery) {
        const copy = new GameObject(object.getId(), object.getLocation().clone(), object.getType(), object.getFace(), this);
        if (this.removed.has(View.objectIdentity(object))) RegionManager.removeObjectClipping(copy);
        this.detach(copy);
      }
      // Structural objects can share a clipping bit with furniture we removed.
      for (const object of this.scenery) {
        if (this.removed.has(View.objectIdentity(object))) continue;
        const copy = new GameObject(object.getId(), object.getLocation().clone(), object.getType(), object.getFace(), this);
        RegionManager.addObjectClipping(copy);
        this.detach(copy);
      }
      for (const object of [...this.built.values(), ...this.extraObjects]) RegionManager.addObjectClipping(object);
      for (const location of this.clippingTiles) {
        const publicClip = RegionManager.getClipping(location.x, location.y, location.z, null);
        const homeClip = this.getClip(location) ?? publicClip;
        if (publicClip !== homeClip) clipping.push([...at(location), publicClip & ~homeClip, homeClip & ~publicClip]);
      }
      const describe = object => [...at(object.getLocation()), object.getId(), object.getType(), object.getFace(),
        ...(object.getRenderOffset() ?? [])];
      this.sceneryLayout = {
        id: property.id, base: this.original.map(describe), clipping,
        alternate: this.getObjects().map(object => describe(this.sceneryOverrides.get(this.sceneSlot(object)) ?? object)),
      };
      this.refreshDisplay();
    }

    refreshDisplay() {
      const displayItems = StallDisplay.rows(this);
      if (displayItems.length || this.sceneryLayout.displayItems?.length) {
        this.sceneryLayout = { ...this.sceneryLayout, displayItems };
      }
    }

    overrideSceneryObject(original, alternate) {
      const slot = this.sceneSlot(original);
      if (alternate) this.sceneryOverrides.set(slot, alternate);
      else this.sceneryOverrides.delete(slot);
      this.rebuildClipping();
      View.updateSceneryViewers();
    }
  }
  const layer=new HomeLayer();ctx.layers.set(property.id,layer);layer.rebuild();return layer;
}

module.exports={layerFor,footprint,mapObjects,removable,NAVIGATION};
