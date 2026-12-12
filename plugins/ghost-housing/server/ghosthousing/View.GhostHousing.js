"use strict";
const ctx = require("./Context.GhostHousing");
const { key, at } = require("./Properties.GhostHousing");

function propertyAt(location) { return ctx.tileProperties.get(key(...at(location))); }
function selected(player, property) { return ctx.views.get(player)?.has(property.id) === true; }
function housingArea(entity) { const area = entity.getPrivateArea?.(); return area?.ghostHousing === true ? area : null; }

function visiblePlanes(viewer){return housingArea(viewer)?Array.from({length:viewer.getLocation().getZ()+1},(_,i)=>viewer.getLocation().getZ()-i):undefined;}

function actorVisible(viewer, target) {
  const own = housingArea(viewer), other = housingArea(target);
  if (!own && !other && !ctx.views.has(viewer)) return undefined;
  // Other quest/minigame instances retain their ordinary isolation.
  if (viewer.getPrivateArea?.() && !own || target.getPrivateArea?.() && !other) return undefined;
  if(target.getLocation().getZ()>viewer.getLocation().getZ())return false;
  if (other) return selected(viewer, other.property);
  const property = propertyAt(target.getLocation());
  return !property || !selected(viewer, property);
}

function objectVisible(viewer, object) {
  const own = housingArea(viewer), other = housingArea(object);
  if (!own && !other && !ctx.views.has(viewer)) return undefined;
  if (viewer.getPrivateArea?.() && !own || object.getPrivateArea?.() && !other) return undefined;
  if (other) return selected(viewer, other.property);
  // Map furniture is suppressed by its full footprint, including anchors on a wall.
  for (const id of ctx.views.get(viewer) ?? []) {
    if (ctx.layers.get(id)?.removed.has(objectIdentity(object))) return false;
  }
  return true;
}

function canInteract(viewer, target) {
  const own = housingArea(viewer), other = housingArea(target);
  if (!own && !other && !ctx.views.has(viewer)) return undefined;
  if (other) return own === other;
  if (target.isPlayer?.() || target.isNpc?.()) {
    if (own) return false;
    const property = propertyAt(target.getLocation());
    return !property || !selected(viewer, property);
  }
  if (objectVisible(viewer, target) === false) return false;
  // Structural ladders/doors remain shared map objects and are usable in the home.
  if (own) return own.property.contains(target.getLocation()) || own.property.doors.some(d => key(...d.at) === key(...at(target.getLocation()))) ||
    require("./Navigation.GhostHousing").usable(own.property,target);
  return true;
}

function objectIdentity(object) {
  return `${object.getId()}:${object.getType()}:${key(...at(object.getLocation()))}`;
}

function sync(player) {
  const atPlayer = player.getLocation();
  const baseX = Math.max(0, ((atPlayer.getX() >> 3) - 6) << 3), baseY = Math.max(0, ((atPlayer.getY() >> 3) - 6) << 3);
  ctx.core.ObjectManager.onRegionChange(player, baseX, baseY);
}

function setView(player, property, enabled,notify=true) {
  if(selected(player,property)===enabled)return;
  const views = ctx.views.get(player) ?? new Set();
  if (enabled) views.add(property.id); else views.delete(property.id);
  if (views.size) ctx.views.set(player, views); else ctx.views.delete(player);
  const sent = ctx.sentScenery.get(player);
  if (sent?.layouts.has(property.id)) sendSceneryModes(player, sent);
  else sendScenery(player);
  if(notify)sendState(player);
}

function sendScenery(player) {
  const sender = player.getPacketSender();
  const here = player.getLocation();
  const views = ctx.views.get(player) ?? new Set();
  const sent = ctx.sentScenery.get(player) ?? { layouts: new Map(), modes: "" };
  const near = new Map(), updates = [];
  const changed = layout => {
    near.set(layout.id, layout);
    if (sent.layouts.get(layout.id) !== layout) updates.push(layout);
  };
  for (const {layout} of ctx.doorLayouts.values()) {
    if (layout.base.some(([x, y]) => Math.max(Math.abs(x - here.x), Math.abs(y - here.y)) <= 128)) changed(layout);
  }
  for (const property of ctx.properties.values()) {
    if (!ctx.store.get().homes[property.id] || (!views.has(property.id) &&
      !property.floors.some(floor => floor.rows.some(([y, from, to]) =>
        Math.abs(y - here.y) <= 96 && here.x + 96 >= from && here.x - 96 <= to)))) continue;
    const layer = require("./Layer.GhostHousing").layerFor(property);
    const layout = layer.sceneryLayout;
    changed(layout);
  }
  for (let start = 0; start < updates.length; start += 4) {
    sender.sendContentData("server", [{key:"sceneryVariantLayout", rows:updates.slice(start,start+4)}]);
  }
  const crossings=updates.map(layout=>ctx.doorCrossings.get(layout.id)).filter(Boolean);
  if(crossings.length)sender.sendContentData("server",[{key:"sceneryDoorCrossing",rows:crossings}]);
  const removed = [...sent.layouts.keys()].filter(id => !near.has(id));
  if (removed.length) sender.sendContentData("server", [{key:"sceneryVariantRemove", rows:removed}]);
  sent.layouts = near;
  sendSceneryModes(player, sent);
  ctx.sentScenery.set(player, sent);
}

function sendSceneryModes(player, sent) {
  const views = ctx.views.get(player) ?? [];
  const modes = [...views].filter(id => sent.layouts.has(id)).sort();
  const signature = modes.join(",");
  if (sent.modes === signature) return;
  sent.modes = signature;
  player.getPacketSender().sendContentData("server", [{key:"sceneryVariantModes", rows:modes}]);
}

function updateSceneryViewers() {
  for (const player of ctx.core.World.getPlayers()) if (player) sendScenery(player);
}

function sendDoorCrossing(row) {
  for (const player of ctx.core.World.getPlayers()) {
    if (player && ctx.sentScenery.get(player)?.layouts.has(row.id)) {
      player.getPacketSender().sendContentData("server",[{key:"sceneryDoorCrossing",rows:[row]}]);
    }
  }
}

function actorOffset(object,yaw=0) {
  const [x=0,y=0]=object.getRenderOffset()??[];
  return yaw?[x,y,yaw]:x||y?[x,y]:undefined;
}

function sendState(player) {
  if (!player.getPacketSender()?.sendContentData) return;
  sendScenery(player);
  const selection = ctx.selection.get(player);
  const chosen = selection?.upgrading ? undefined : selection;
  const Building = require("./Building.GhostHousing");
  const area = housingArea(player);
  const building = ctx.buildMode.has(player) && !!Building.owned(player);
  const records = area ? Building.sceneFurniture(player) : [];
  const actors = [], furnitureUsers = [];
  for (const id of ctx.views.get(player) ?? []) {
    const layer = ctx.layers.get(id);
    for (const [npc, {object, yaw, detachedCycle}] of layer?.furnitureActors ?? []) {
      if (npc.getPrivateArea() !== layer && !npc.isRegistered() && detachedCycle !== ctx.core.World.getProcessCycle()) {
        layer.furnitureActors.delete(npc);
        continue;
      }
      actors.push({index: npc.getIndex(), typeId: npc.getId(), locId: object.getId(), shape: object.getType(),
        at: at(object.getLocation()), offset: actorOffset(object,yaw)});
    }
    for (const [user, {object,yaw}] of layer?.furnitureUsers ?? []) {
      const offset = actorOffset(object,yaw);
      if (offset) furnitureUsers.push({index: user.getIndex(), at: at(object.getLocation()), offset});
    }
  }
  const data=[{key:"ghostHousing", rows:[{
    properties:[...ctx.properties.values()].filter(p=>p.doors.some(d=>Math.max(Math.abs(d.at[0]-player.getLocation().getX()),Math.abs(d.at[1]-player.getLocation().getY()))<=96)).map(p => ({id:p.id,name:p.name,price:p.price,doors:p.doors,sign:p.sign,
      forSale:!ctx.store.get().homes[p.id]||ctx.store.get().homes[p.id].forSale===true, owner:ctx.store.get().homes[p.id]?.ownerName??null, view:selected(player,p),viewerInside:p.contains(player.getLocation())})),
    inside:housingArea(player)?.property.id??null,
    canDecorate:!!require("./Building.GhostHousing").owned(player),
    building,
    actors,
    furnitureUsers,
    placement: building ? {floors: area.property.floors, protected: [...area.protectedTiles]} : null,
    furniture: records.map(f => ({
      id: f.id, name: f.name, x: f.x, y: f.y, plane: f.plane, rotation: f.rotation, angle: f.angle,
      offset: f.offset, baseLocs: f.locs,
      locs: Building.rotatedLocs(f).map((loc, index) => ({...loc, shownId: area.built.get(f.id + ":" + index)?.getId() ?? null})),
      solid: building ? [...Building.occupiedTiles(f, true)] : undefined,
    })),
    signId:ctx.signIds[0],
    canAuthor:require("./Ownership.GhostHousing").admin(player),
    creative:require("./Ownership.GhostHousing").admin(player)&&ctx.creative.has(player),
    draft:ctx.drafts.get(player)??null,
    preview:ctx.previews.get(player)??null,
    decorating:!!chosen, selected:chosen?{key:chosen.key,name:chosen.name,token:chosen.token,origin:chosen.origin,rotation:chosen.rotation,angle:chosen.angle,locs:require("./Building.GhostHousing").layout(ctx.catalogue.find(row=>row.key===chosen.key))}:null,
  }]}];
  const signature=JSON.stringify(data);if(ctx.lastState.get(player)===signature)return;
  ctx.lastState.set(player,signature);player.getPacketSender().sendContentData("server",data);
}

function clear({player}) {
  for(const id of [...(ctx.views.get(player)??[])]) { const p=ctx.properties.get(id); if(p)setView(player,p,false); }
  require("./Building.GhostHousing").setBuildMode(player, false, false);
  ctx.views.delete(player);
  ctx.sentScenery.delete(player);
}

module.exports = { visiblePlanes, propertyAt, selected, housingArea, actorVisible, objectVisible, canInteract,
  objectIdentity, sync, setView, sendState, updateSceneryViewers,sendDoorCrossing, clear };
