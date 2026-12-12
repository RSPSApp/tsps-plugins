const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {before,after,test}=require('node:test');
const {createRequire}=require('node:module');
const serverRoot=path.resolve(process.cwd());
if (!fs.existsSync(path.join(serverRoot,'dist/Server.js')) || !fs.existsSync(path.join(serverRoot,'plugins/skills/Construction.plugin.js'))) {
  throw new Error('Run this test from the server directory of a built, compatible TSPS checkout.');
}
const fromTsps=createRequire(path.join(serverRoot,'package.json'));
fromTsps('./dist/Server').Server.installProductionPathResolver();
const {CachePipeline}=fromTsps('./dist/game/cache/CachePipeline');
const {PluginManager:PM}=fromTsps('./dist/plugins/PluginManager');
const ctx=require('../server/ghosthousing/Context.GhostHousing');
const View=require('../server/ghosthousing/View.GhostHousing');
const Building=require('../server/ghosthousing/Building.GhostHousing');
const Properties=require('../server/ghosthousing/Properties.GhostHousing');
const {openStore}=require('../server/ghosthousing/State.GhostHousing');
const housing=require('../server/GhostHousing.entry');
let temporary,property,layer,dispose;

before(async()=>{
  temporary=fs.mkdtempSync(path.join(os.tmpdir(),'ghosthousing-test-'));
  await CachePipeline.initialize(serverRoot);
  ctx.core=PM.getCoreApi();ctx.core.RegionManager.init();ctx.core.ObjectDefinition.init();
  fromTsps('./plugins/items/ItemDefinitionLoader.plugin').register({log(){},registerContentEndpoint(){},onPlayerLogin(){}});
  ctx.api=PM.createApi('GhostHousing test');
  ctx.api.onCustomEvent('ironman:mode',request=>{request.mode=request.player.getAttribute('ironman:mode')??'none';});
  fromTsps('./plugins/skills/Construction.plugin').register(PM.createApi('Construction'));
  fromTsps('./plugins/objects/Altars.plugin').register(PM.createApi('Altars'));
  const trails=PM.createApi('TreasureTrails');
  fromTsps('./plugins/treasuretrails/trails/Runtime.TreasureTrails')(trails);
  fromTsps('./plugins/treasuretrails/trails/Stash.TreasureTrails')(trails);
  fromTsps('./plugins/skills/Cooking.plugin').register(PM.createApi('Cooking'));
  fromTsps('./plugins/areas/WildernessObelisks.plugin').register(PM.createApi('WildernessObelisks'));
  fromTsps('./plugins/objects/RejuvenationPool.plugin').register(PM.createApi('RejuvenationPool'));
  fromTsps('./plugins/skills/Prayer.plugin').register(PM.createApi('Prayer'));
  fromTsps('./plugins/skills/BoneAltars.plugin').register(PM.createApi('BoneAltars'));
  fromTsps('./plugins/objects/Ladders.plugin').register(PM.createApi('Ladders'));
  fromTsps('./plugins/objects/Doors.plugin').register(PM.createApi('Doors'));
  housing.register(ctx.api);
  const catalogue={};ctx.api.emitCustomEvent('construction:catalogue',catalogue);ctx.catalogue=catalogue.buildables;
  ctx.store=openStore(path.join(temporary,'state.json'));
  require('../server/ghosthousing/Stall.GhostHousing').addRecipe();
  require('../server/ghosthousing/FurnitureItems.GhostHousing').initialize();
  property=Properties.prepare(require('../server/ghosthousing/data/properties.json')[0]);
  ctx.properties.set(property.id,property);
  for(const tile of property.tiles)ctx.tileProperties.set(tile,property);
  ctx.store.commit(state=>state.homes[property.id]={owner:'alice',ownerName:'Alice',furniture:[]});
  dispose=ctx.core.SceneView.registerPolicy(View);
  layer=require('../server/ghosthousing/Layer.GhostHousing').layerFor(property);
});
after(()=>{require('../server/ghosthousing/Stall.GhostHousing').shutdown();dispose?.();layer?.destroy();if(temporary)fs.rmSync(temporary,{recursive:true,force:true});});

function actor(x,y,z=0,area=null) {
  return {getPrivateArea:()=>area,getLocation:()=>new ctx.core.Location(x,y,z),isPlayer:()=>true,isNpc:()=>false};
}

test('an older TSPS host is rejected before housing hooks are registered',()=>{
  const api={core:{},registerCustomInterface(){assert.fail('registered a housing interface');}};
  assert.throws(()=>housing.register(api),/Upgrade the server to a compatible TSPS build/);
});

test('the sample has independent indoor footprints and preserves its public roof',()=>{
  assert.equal(property.tiles.size,101);
  assert.ok(property.contains(new ctx.core.Location(3205,3415,0)));
  assert.ok(property.contains(new ctx.core.Location(3205,3415,1)));
  assert.equal(property.contains(new ctx.core.Location(3201,3416,3)),false);
  assert.equal(property.contains(new ctx.core.Location(3209,3415,0)),false);
});

test('the empty layer removes furniture on both floors and preserves navigation and public collision',()=>{
  assert.ok(layer.original.some(o=>o.getLocation().getZ()===0));
  assert.ok(layer.original.some(o=>o.getLocation().getZ()===1));
  assert.equal(layer.getObjects().length,0);
  for(const object of layer.original) {
    assert.doesNotMatch(object.getDefinition().getName(),/ladder|stairs|door/i);
    assert.ok(ctx.core.MapObjects.get(object.getId(),object.getLocation().clone(),null),'the vanilla object remains');
  }
  const ladder=ctx.core.MapObjects.get(11794,new ctx.core.Location(3202,3416,0),null);
  assert.ok(ladder);assert.equal(layer.removed.has(View.objectIdentity(ladder)),false);
  const table=layer.original.find(o=>o.getDefinition().getName()==='Table');
  assert.ok(table);
  const at=table.getLocation();
  assert.notEqual(ctx.core.RegionManager.getClipping(at.getX(),at.getY(),0,null)&0x100,0);
  assert.equal(ctx.core.RegionManager.getClipping(at.getX(),at.getY(),0,layer)&0x100,0);
});

test('home visitors share their layer and see street traffic while vanilla occupants stay separate',()=>{
  const alice=actor(3205,3415,0,layer),guest=actor(3206,3415,0,layer),vanilla=actor(3205,3415),street=actor(3210,3415);
  ctx.views.set(alice,new Set([property.id]));ctx.views.set(guest,new Set([property.id]));
  assert.equal(ctx.core.SceneView.actorVisible(alice,guest,false),true);
  assert.equal(ctx.core.SceneView.actorVisible(alice,street,false),true);
  assert.equal(ctx.core.SceneView.actorVisible(alice,vanilla,false),false);
  assert.equal(ctx.core.SceneView.actorVisible(street,alice,false),false);
  ctx.views.set(street,new Set([property.id]));
  assert.equal(ctx.core.SceneView.actorVisible(street,alice,false),true);
  assert.equal(ctx.core.SceneView.actorVisible(street,vanilla,true),false);
  assert.equal(ctx.core.SceneView.canInteract(alice,guest),true);
  assert.equal(ctx.core.SceneView.canInteract(alice,street),false);
  assert.equal(ctx.core.SceneView.canInteract(street,alice),false);
});

test('the real network candidate scan includes street players below an upstairs home viewer',()=>{
  const {Player}=fromTsps('./dist/game/entity/impl/player/Player');
  const {PlayerSession}=fromTsps('./dist/net/PlayerSession');
  const channel={kind:'test',remoteAddress:'127.0.0.1',isOpen:()=>true,send:()=>true,close(){},onData(){},onError(){},onClose(){}};
  const make=(name,x,y,z,area=null)=>{
    const p=new Player(new PlayerSession(channel));p.setUsername(name);p.setLocation(new ctx.core.Location(x,y,z));
    if(area)p.setArea(area);ctx.core.World.getPlayers().add(p);return p;
  };
  const upstairs=make('upstairs',3205,3415,1,layer),street=make('street',3210,3415,0),vanilla=make('vanilla',3205,3415,0);
  ctx.views.set(upstairs,new Set([property.id]));
  try {
    ctx.core.World.rebuildUpdateBuckets();
    const visible=ctx.core.World.getBucketNearbyPlayersForUpdate(upstairs);
    assert.ok(visible.includes(street),'coarse spatial filtering must preserve the public street');
    assert.equal(visible.includes(vanilla),false);
    assert.deepEqual(ctx.core.SceneView.visiblePlanes(upstairs),[1,0]);
    assert.equal(ctx.core.SceneView.visiblePlanes(street),undefined);
  }finally{
    for(const player of [upstairs,street,vanilla])ctx.core.World.getPlayers().remove(player);
    ctx.core.World.rebuildUpdateBuckets();
  }
});

test('hidden vanilla furniture cannot be operated by a home visitor',()=>{
  const alice=actor(3205,3415,0,layer);ctx.views.set(alice,new Set([property.id]));
  const object=layer.original.find(o=>o.getLocation().getZ()===0);
  assert.equal(ctx.core.SceneView.objectVisible(alice,object,true),false);
  assert.equal(ctx.core.SceneView.canInteract(alice,object),false);
  const ladder=ctx.core.MapObjects.get(11794,new ctx.core.Location(3202,3416,0),null);
  assert.equal(ctx.core.SceneView.canInteract(alice,ladder),true);
});

test('leaving a selected view preserves scenery hidden by a quest',()=>{
  const shown=[];
  const player={getPacketSender:()=>({sendObject:object=>shown.push(object),sendObjectRemoval(){}})};
  const object=layer.original[0],id=object.getId(),location=object.getLocation();
  assert.equal(ctx.core.ObjectManager.hideMapObjectFor(player,id,location),true);
  ctx.core.ObjectManager.hideMapObjectFor(player,id,location,'housing-test');
  ctx.core.ObjectManager.showMapObjectFor(player,id,location,'housing-test');
  assert.equal(shown.length,0,'the original quest still owns its removal');
  ctx.core.ObjectManager.showMapObjectFor(player,id,location);
  assert.equal(shown.length,1);
});

test('Construction supplies real recipes and multi-part furniture layouts',()=>{
  assert.ok(ctx.catalogue.length>400);
  const catalogue=require('../server/ghosthousing/Catalogue.GhostHousing');
  const {CacheDefinitions}=ctx.core;
  function hasModel(id,shape,seen=new Set()) {
    if(id<0||seen.has(id))return false;
    seen.add(id);
    const object=CacheDefinitions.getObject(id);
    return (object?.models?.length>0 && (object.types?.includes(shape) || (!object.types && shape===10))) ||
      (object?.transforms??[]).some(variant=>hasModel(variant,shape,seen));
  }
  for(const recipe of ctx.catalogue.filter(catalogue.worldCompatible)) {
    assert.ok(recipe.category,recipe.key);
    for(const part of Building.layout(recipe)) {
      const shape=part.type===11?10:part.type>=5&&part.type<=8?4:part.type;
      assert.ok(hasModel(part.id,shape),`${recipe.key}: model ${part.id} does not support shape ${part.type}`);
    }
  }
  assert.ok(ctx.catalogue.some(row=>/chair/i.test(row.name)&&row.locs?.length));
  assert.ok(ctx.catalogue.some(row=>/rug/i.test(row.name)&&row.locs?.length>1));
  const rug=ctx.catalogue.find(row=>/rug/i.test(row.name)&&row.locs?.length>1);
  const base={locs:rug.locs,rotation:0,x:3205,y:3415,plane:0};
  const count=Building.occupiedTiles(base).size;
  for(let rotation=0;rotation<4;rotation++)assert.equal(Building.occupiedTiles({...base,rotation}).size,count);
});

test('rotated furniture claims substantial spillover and skips thin corners',()=>{
  const {coveredTiles,transformParts}=require('../server/ghosthousing/Transform.GhostHousing');
  const footprint=angle=>coveredTiles(transformParts([{dx:0,dy:0,width:2,height:3,face:0}],angle)[0]);
  assert.deepEqual(footprint(5),footprint(0),'thin spillover from a small rotation leaves neighboring tiles open');
  const diagonal=footprint(45);
  assert.ok(diagonal.some(([x,y])=>x===1&&y===-1),'a substantial overlap blocks the adjacent tile');
  assert.equal(diagonal.some(([x,y])=>x===0&&y===-1),false,'corner slivers leave the tile open');
});

test('placements cannot spill into the street or block the entrance and ladder',()=>{
  const chair=ctx.catalogue.find(row=>row.key==='CRUDE_WOODEN_CHAIR');assert.ok(chair);
  const base={id:'chair',key:chair.key,name:chair.name,locs:Building.layout(chair),rotation:0,plane:0};
  assert.throws(()=>Building.validate(layer,{...base,x:3210,y:3415}),/inside/);
  assert.throws(()=>Building.validate(layer,{...base,x:3208,y:3415}),/doors/);
  assert.throws(()=>Building.validate(layer,{...base,x:3202,y:3416}),/ladders/);
  assert.ok(Building.validate(layer,{...base,x:3206,y:3418}));
});

test('one-click discovery follows the cache indoor flags on both floors',()=>{
  const door=ctx.core.MapObjects.get(11775,new ctx.core.Location(3209,3415,0),null);assert.ok(door);
  const found=Properties.prepare(Properties.discover(ctx.core,door,'Test residence',123));
  assert.equal(found.tiles.size,property.tiles.size);
  assert.deepEqual(found.doors,property.doors);
});

test('pub discovery includes the upstairs balcony through its closed door',()=>{
  ctx.core.RegionManager.loadMapFiles(3234,3396);
  const door=ctx.core.MapObjects.getType(new ctx.core.Location(3234,3396,0),0,null);
  assert.ok(door);
  const found=Properties.prepare(Properties.discover(ctx.core,door,'Blue Moon Inn',50000));
  assert.ok(found.tiles.has('3215,3400,1'),'west balcony floor belongs to the upstairs home');
  assert.ok(found.floors.find(f=>f.plane===1).balconies?.length,'balcony is identified in the review');
  assert.ok(found.tiles.has('3214,3400,1'),'include the floor at the west railing');
  assert.equal(found.tiles.has('3213,3400,1'),false,'do not extend past its railing onto blocked roofing');
  assert.ok(found.tiles.has('3227,3402,1'),'the covered north balcony is included too');
  const upper=found.floors.find(f=>f.plane===1),isBalcony=(x,y)=>upper.balconies.some(([row,a,b])=>row===y&&x>=a&&x<=b);
  assert.equal(isBalcony(3227,3395),false,'an internal stairwell railing does not turn the hallway into a balcony');
  assert.equal(isBalcony(3220,3398),false,'the bedroom remains indoors');
  const cellar=found.floors.find(f=>f.level===-1);assert.ok(cellar,'follow the real downward ladder link');
  assert.ok(found.tiles.has('3230,9802,0'),'a surfaced cellar corner remains part of the room even when its terrain blocks walking');
  assert.ok(found.tiles.has('3232,9802,0'));assert.deepEqual(cellar.offset,[0,-6400]);
  assert.ok(found.floors.find(f=>f.plane===1).balconies.some(([y,a,b])=>y===3402&&a<=3227&&b>=3227),'the three-pillar balcony is classified despite its indoor flag');
  const pillar=ctx.core.MapObjects.getType(new ctx.core.Location(3227,3402,1),10,null);assert.ok(pillar);
  assert.equal(require('../server/ghosthousing/Layer.GhostHousing').removable(found,pillar),false,'columns remain in the empty home');
  assert.equal(found.tiles.has('3227,3403,1'),false,'stop at the north balcony railing');
  const shell=require('../server/ghosthousing/Preview.GhostHousing').shell(found);
  assert.ok(shell.some(([id,,,plane,,,,,w,h])=>plane===0&&w*h===6&&/stair/i.test(ctx.core.ObjectDefinition.forId(id).getName())),
    'an ascending staircase highlights all six tiles of its native footprint');
  const corner=Properties.cacheObjectsAt(ctx.core,3229,9803,0).find(o=>o.getType()===1);assert.ok(corner);
  assert.ok(shell.some(([id,x,y,z])=>id===corner.getId()&&x===3229&&y===9803&&z===0),'diagonal wall joints beside cellar corners belong in the preview');
  assert.ok(shell.some(([id,x,y,z])=>id===pillar.getId()&&x===3227&&y===3402&&z===1));
  assert.equal(shell.some(([id])=>/\b(bed|chair|table|stool|barrel|cupboard)\b/i.test(ctx.core.ObjectDefinition.forId(id)?.getName()??'')),false,'the preview shares the empty-home furniture filter');
});

test('a blocked balcony tile is discovered while its event-only ladder is stripped',t=>{
  const core=ctx.core,entry=Properties.cacheObjectsAt(core,3234,3396,0).find(o=>/door/i.test(o.getDefinition().getName()));
  const p=Properties.prepare(Properties.discover(core,entry,'Pub navigation',50000));
  const bottom=Properties.cacheObjectsAt(core,3217,3398,1).find(o=>o.getId()===core.CacheDefinitions.getLocId('25th_ladder_bottom'));
  assert.ok(bottom);
  const request={object:bottom,direction:1};ctx.api.emitCustomEvent('ladders:resolve',request);
  assert.equal(request.destination,undefined,'the inactive seasonal ladder has no supported map route');
  assert.equal(p.contains(bottom.getLocation()),true,'the blocked anchor still has a supported balcony surface');
  const upper=p.floors.find(f=>f.plane===1);
  assert.ok(upper.balconies.some(([y,a,b])=>y===3398&&a<=3217&&b>=3217));
  const withoutTile={...p,discoveryVersion:2,floors:p.floors.map(f=>f===upper?{...f,
    rows:f.rows.flatMap(([y,a,b])=>y===3398&&a<=3217&&b>=3217?[[y,a,3216],[y,3218,b]].filter(row=>row[1]<=row[2]):[[y,a,b]]),
    balconies:f.balconies.flatMap(([y,a,b])=>y===3398&&a<=3217&&b>=3217?[[y,a,3216],[y,3218,b]].filter(row=>row[1]<=row[2]):[[y,a,b]])
  }:f)};
  assert.ok(Properties.prepare(Properties.upgradeBalconies(core,withoutTile)).contains(bottom.getLocation()));
  const Layer=require('../server/ghosthousing/Layer.GhostHousing');
  assert.equal(Layer.removable(p,bottom),true,'unsupported navigation touching an owned floor must be hidden');
  const shell=require('../server/ghosthousing/Preview.GhostHousing').shell(p);
  assert.equal(shell.some(([id])=>id===bottom.getId()),false,'the sale preview must omit it too');
  const old=structuredClone(ctx.store.get());ctx.properties.set(p.id,p);
  ctx.store.commit(state=>state.homes[p.id]={owner:'navowner',ownerName:'navowner',furniture:[]});
  const home=Layer.layerFor(p),viewer=actor(3216,3398,1,home);ctx.views.set(viewer,new Set([p.id]));
  t.after(()=>{home.destroy();ctx.layers.delete(p.id);ctx.properties.delete(p.id);ctx.views.delete(viewer);ctx.store.commit(state=>Object.assign(state,old));});
  assert.ok(home.removed.has(View.objectIdentity(bottom)));
  const terrainBlock=core.RegionManager.BLOCKED_TILE;
  assert.ok(core.RegionManager.getClipping(3217,3398,1,null)&terrainBlock,'vanilla clipping stays in place');
  assert.equal(home.getClip(bottom.getLocation())&terrainBlock,0,'the recovered home balcony surface is walkable');
  assert.equal(View.canInteract(viewer,bottom),false,'a stale click cannot use the hidden ladder');
  assert.ok(core.MapObjects.get(bottom.getId(),bottom.getLocation(),null),'vanilla scenery stays intact');
  const chair=ctx.catalogue.find(row=>row.key==='CRUDE_WOODEN_CHAIR');
  assert.ok(Building.validate(home,{id:'next-to-old-ladder',x:3216,y:3398,plane:1,rotation:0,locs:Building.layout(chair)}),'removed navigation must not reserve placement space');
  const cellar=Properties.cacheObjectsAt(core,3232,3402,0).find(o=>/ladder/i.test(o.getDefinition().getName()));
  assert.equal(Layer.removable(p,cellar),false,'the working internal cellar ladder remains');
});

test('house navigation retains only internal destinations and blocks unavailable directions',t=>{
  const Navigation=require('../server/ghosthousing/Navigation.GhostHousing'),Layer=require('../server/ghosthousing/Layer.GhostHousing');
  const ladder=Properties.cacheObjectsAt(ctx.core,3202,3416,0).find(o=>/ladder/i.test(o.getDefinition().getName()));
  const groundOnly=Properties.prepare({...property,floors:property.floors.filter(f=>f.plane===0)});
  assert.equal(Layer.removable(groundOnly,ladder),true,'a functioning vanilla ladder leading outside the house is still removed');
  assert.equal(Navigation.usable(property,ladder),true,'both sample floors have a supported internal route');
  const player=realPlayer('navigation'),route=Navigation.inspect(property,ladder).routes.find(r=>r.direction===1),tasks=[],messages=[];
  player.setLocation(route.sourceLocation.clone());layer.enter(player);ctx.views.set(player,new Set([property.id]));
  t.mock.method(ctx.core.TaskManager,'submit',task=>{task.setRunning(true);tasks.push(task);});
  t.mock.method(player,'sendMessage',message=>messages.push(message));
  t.after(()=>{for(const task of tasks)task.stop();layer.leave(player,false);ctx.views.delete(player);});
  const event={player,object:ladder,definition:ladder.getDefinition(),option:'Climb-down',handled:false};
  Navigation.interact(event);assert.equal(event.handled,true);assert.equal(tasks.length,0);assert.match(messages.at(-1),/does not lead/);
  Navigation.interact({...event,option:'Climb-up',handled:false});assert.equal(tasks.length,1);
  for(let i=0;i<4;i++)tasks[0].tick();
  assert.ok(player.getLocation().equals(route.destination));assert.equal(player.getPrivateArea(),layer);
  const vanilla=realPlayer('vanilla-navigation'),click={player:vanilla,object:ladder,option:'Climb-up',handled:false};
  Navigation.interact(click);assert.equal(click.handled,false,'vanilla climbing keeps its original handlers and gates');
});

test('Top-floor climbs to the highest internal landing without escaping a partial property',t=>{
  const core=ctx.core,Navigation=require('../server/ghosthousing/Navigation.GhostHousing');
  core.RegionManager.loadMapFiles(3204,3207);
  const stairs=Properties.cacheObjectsAt(core,3204,3207,0).find(o=>/stair/i.test(o.getDefinition().getName()));assert.ok(stairs);
  const floors=[0,1,2].map(plane=>({plane,rows:Array.from({length:16},(_,i)=>[3200+i,3200,3210])}));
  const tower=Properties.prepare({...property,id:'tower-navigation',floors,doors:[]}),sent=[];
  const original=ctx.api.emitCustomEvent;
  t.mock.method(ctx.api,'emitCustomEvent',(name,event)=>{if(name==='ladders:climbUp')sent.push(event);else original(name,event);});
  for(const [p,expected]of [[tower,2],[Properties.prepare({...tower,floors:floors.slice(0,2)}),1]]) {
    const area={ghostHousing:true,property:p},player={getPrivateArea:()=>area,getLocation:()=>new core.Location(3206,3208,0)};
    Navigation.interact({player,object:stairs,option:'Top-floor'});
    assert.equal(sent.at(-1).destination.z,expected);
  }
});

test('discovery keeps adjoining roof-flagged townhouses separate across a shared wall',()=>{
  const wall=(x,y,face,name='Wall')=>({getLocation:()=>new ctx.core.Location(x,y,0),getType:()=>0,getFace:()=>face,getDefinition:()=>({getName:()=>name})});
  const entry=wall(-1,0,2,'Door'),neighbourEntry=wall(5,0,0,'Door');
  const objects=[entry,neighbourEntry,wall(-1,1,2),wall(1,0,2),wall(1,1,2)];
  const core={Location:ctx.core.Location,RegionManager:{loadMapFiles(){},getRegion:()=>({isUnderRoof:(x,y,z)=>z===0&&x>=0&&x<=4&&y>=0&&y<=1})},MapObjects:{getObjectsAt:at=>objects.filter(o=>o.getLocation().equals(at))}};
  const found=Properties.prepare(Properties.discover(core,entry,'Terraced house',50000));
  assert.equal(found.tiles.size,4);
  assert.equal(found.tiles.has('2,0,0'),false,'the neighbouring house has no connecting doorway');
  assert.equal(found.doors.length,1);
});

test('opening an internal or balcony door cannot change the discovered floors or room classifications',t=>{
  const core=ctx.core,entry=Properties.cacheObjectsAt(core,3234,3396,0).find(o=>/door/i.test(o.getDefinition().getName()));
  const before=Properties.discover(core,entry,'Pub',50000),player=realPlayer('mapreview');
  const doors=[[3217,3399,1],[3227,3401,1]].map(at=>Properties.cacheObjectsAt(core,...at).find(o=>/door/i.test(o.getDefinition().getName())));
  t.after(()=>ctx.api.emitCustomEvent('door:close',{objects:doors}));
  for(const object of doors){player.setLocation(object.getLocation().transform(1,0));const event={player,object,handled:false};ctx.api.emitCustomEvent('door:open',event);assert.equal(event.handled,true);}
  const after=Properties.discover(core,entry,'Pub',50000);
  assert.deepEqual(after.floors,before.floors,'use canonical room boundaries even while live leaves are open');
});

test('a remote basement is a separate construction floor and can be furnished without disconnecting the surface',t=>{
  const core=ctx.core,entry=Properties.cacheObjectsAt(core,3234,3396,0).find(o=>/door/i.test(o.getDefinition().getName()));
  const definition=Properties.discover(core,entry,'Pub',50000),p=Properties.prepare(definition),old=structuredClone(ctx.store.get());
  ctx.properties.set(p.id,p);for(const tile of p.tiles)ctx.tileProperties.set(tile,p);
  ctx.store.commit(state=>state.homes[p.id]={owner:'cellarowner',ownerName:'cellarowner',profile:'main',furniture:[]});
  const cellarLayer=require('../server/ghosthousing/Layer.GhostHousing').layerFor(p),owner=realPlayer('cellarowner',2);
  t.after(()=>{if(owner.getPrivateArea()===cellarLayer)cellarLayer.leave(owner,false);ctx.views.delete(owner);ctx.creative.delete(owner);cellarLayer.destroy();ctx.layers.delete(p.id);ctx.properties.delete(p.id);for(const tile of p.tiles)ctx.tileProperties.delete(tile);ctx.store.commit(state=>Object.assign(state,old));});
  owner.setLocation(new core.Location(3232,9800,0));cellarLayer.enter(owner);ctx.views.set(owner,new Set([p.id]));ctx.creative.add(owner);
  const groundPosition=cellarLayer.getRoomPositionAt(new core.Location(3223,3397,0)),cellarPosition=cellarLayer.getRoomPositionAt(owner.getLocation());
  assert.notEqual(groundPosition.x,cellarPosition.x);assert.notEqual(cellarLayer.getRoom(groundPosition),cellarLayer.getRoom(cellarPosition));
  const recipe=ctx.catalogue.find(row=>row.key==='CRUDE_WOODEN_CHAIR'),basement=p.floors.find(f=>f.level===-1);
  let target;
  for(const [y,a,b]of basement.rows)for(let x=a;x<=b&&!target;x++){try{Building.validate(cellarLayer,{id:'preview',x,y,plane:0,rotation:0,locs:Building.layout(recipe)});target=[x,y];}catch{}}
  assert.ok(target,'there is a valid free placement in the cellar');Building.select(owner,recipe.key);Building.place(owner,...target,0);
  const record=ctx.store.get().homes[p.id].furniture[0];assert.ok(record);assert.ok(record.y>9000);
  assert.equal(cellarLayer.furnitureEntries()[0].position.x,cellarPosition.x);
});

test('ownership and furniture survive reload and a rejected transaction leaves the registry unchanged',()=>{
  const file=path.join(temporary,'transactions.json'),store=openStore(file);
  store.commit(state=>state.homes.home={owner:'alice',furniture:[{id:'chair',rotation:3}]});
  assert.throws(()=>store.commit(state=>{state.homes.home.owner='bob';throw new Error('already owned');}),/already owned/);
  assert.equal(store.get().homes.home.owner,'alice');
  assert.deepEqual(openStore(file).get(),store.get());
  assert.equal(fs.existsSync(file+'.tmp'),false);
});

test('changing the view from inside is refused without changing membership',t=>{
  const {Player}=fromTsps('./dist/game/entity/impl/player/Player');
  const {PlayerSession}=fromTsps('./dist/net/PlayerSession');
  const channel={kind:'test',remoteAddress:'127.0.0.1',isOpen:()=>true,send:()=>true,close(){},onData(){},onError(){},onClose(){}};
  const player=new Player(new PlayerSession(channel));player.setUsername('alice');
  player.setLocation(new ctx.core.Location(3208,3415,0));layer.enter(player);
  ctx.views.set(player,new Set([property.id]));
  const messages=[];t.mock.method(player,'sendMessage',message=>messages.push(message));
  t.after(()=>{layer.leave(player,false);ctx.views.delete(player);});
  require('../server/ghosthousing/Runtime.GhostHousing').command({player,parts:['housing','view',property.id,'vanilla']});
  assert.ok(player.getPrivateArea()===layer,"inside view selection must preserve the current private area");
  assert.equal(View.selected(player,property),true);
  assert.ok(messages.some(message=>/outside/i.test(message)));
});

test('a rotated, fine-adjusted chair uses native seating and sends its visual offset',t=>{
  const {Player}=fromTsps('./dist/game/entity/impl/player/Player');
  const {PlayerSession}=fromTsps('./dist/net/PlayerSession');
  const channel={kind:'test',remoteAddress:'127.0.0.1',isOpen:()=>true,send:()=>true,close(){},onData(){},onError(){},onClose(){}};
  const recipe=ctx.catalogue.find(row=>row.key==='CRUDE_WOODEN_CHAIR');
  const record={id:'native-chair',key:recipe.key,name:recipe.name,x:3206,y:3418,plane:0,rotation:1,angle:130,offset:[32,-16],locs:Building.layout(recipe).map(loc=>({...loc,face:0}))};
  ctx.store.commit(state=>state.homes[property.id].furniture.push(record));layer.rebuild();
  const chair=layer.getObjects().find(object=>object.getId()===recipe.objectIds[0]);assert.ok(chair);
  const player=new Player(new PlayerSession(channel));player.setUsername('alice');
  const [dx,dy]=chair.getType()===11?[0,1]:[-1,1];
  player.setLocation(chair.getLocation().transform(dx,dy));layer.enter(player);ctx.views.set(player,new Set([property.id]));
  let cycle=10;t.mock.method(ctx.core.World,'getProcessCycle',()=>cycle);
  const scene=t.mock.method(player.getPacketSender(),'sendContentData');
  const state=()=>{View.sendState(player);return scene.mock.calls.at(-1).arguments[1][0].rows[0];};
  t.after(()=>{layer.leave(player,false);ctx.views.delete(player);ctx.store.commit(state=>{state.homes[property.id].furniture=[];});layer.rebuild();});
  const location=chair.getLocation();
  const handled=PM.emitObjectInteraction({player,object:chair,objectId:chair.getId(),definition:chair.getDefinition(),clickType:1,option:'sit-on',
    location:{x:location.x,y:location.y,z:location.z},handled:false});
  assert.equal(handled,true);
  assert.deepEqual(state().furnitureUsers,[],'the offset starts with the sit pose, not the approach');
  for(let i=0;i<4;i++){cycle++;layer.process(player);}
  const ready=fromTsps('./plugins/skills/construction/Ids.Construction').seq('chair_sit_ready_chair1');
  assert.equal(player.getSkillAnimation(),ready);
  assert.ok(player.getLocation().equals(chair.getLocation()));
  assert.ok(player.getPositionToFace().equals(location.transform(dx,dy)));
  assert.deepEqual(state().furnitureUsers,[{index:player.getIndex(),at:[3206,3418,0],offset:[32,-16,-5]}]);
  assert.throws(()=>Building.manipulate(player,record.id,'remove'),/building mode/);
  Building.setBuildMode(player,true);
  assert.throws(()=>Building.manipulate(player,record.id,'rotate'),/Someone is using/);
  const before=player.getAttribute('construction:house');
  const native=layer.getFurnitureAt(location,chair.getId(),chair.getType());
  native.storage={1234:2};layer.saveConstruction();layer.rebuild();
  assert.equal(layer.getFurnitureAt(location,chair.getId(),chair.getType()),native,'unrelated redraws preserve the active native seat reference');
  assert.equal(player.getAttribute('construction:house'),before,'saving this property never overwrites the ordinary POH');
  player.setLocation(new ctx.core.Location(3207,3417,0));layer.process(player);
  assert.notEqual(player.getSkillAnimation(),ready,'walking stands up from the chair');
  assert.deepEqual(state().furnitureUsers,[]);
  assert.throws(()=>Building.manipulate(player,record.id,'remove'),/Empty this storage/);
});

test('a forced door crossing opens the native leaf, keeps collision closed and closes behind the player',t=>{
  const {Player}=fromTsps('./dist/game/entity/impl/player/Player');
  const {PlayerSession}=fromTsps('./dist/net/PlayerSession');
  const channel={kind:'test',remoteAddress:'127.0.0.1',isOpen:()=>true,send:()=>true,close(){},onData(){},onError(){},onClose(){}};
  const player=new Player(new PlayerSession(channel));player.setUsername('doorcross');
  player.setLocation(new ctx.core.Location(3209,3415,0));
  const object=ctx.core.MapObjects.get(11775,new ctx.core.Location(3209,3415,0),null);
  const tasks=[],packets=[];
  t.mock.method(ctx.core.World,'forEachNetworkPlayer',callback=>callback(player));
  t.mock.method(player.getSession(),'isTileInScene',()=>true);
  t.mock.method(ctx.core.TaskManager,'submit',task=>tasks.push(task));
  t.after(()=>tasks[0]?.stop());
  t.mock.method(player.getPacketSender(),'sendObject',o=>packets.push(['show',o.getId()]));
  t.mock.method(player.getPacketSender(),'sendObjectRemoval',o=>packets.push(['hide',o.getId()]));
  const original=ctx.core.RegionManager.getClipping(3209,3415,0,null);
  let completed=false;
  const event={player,object,to:new ctx.core.Location(3208,3415,0),handled:false,onFinish:ok=>completed=ok};
  ctx.api.emitCustomEvent('door:cross',event);
  assert.equal(event.handled,true);assert.equal(tasks.length,1);
  assert.equal(ctx.core.RegionManager.getClipping(3209,3415,0,null),original);
  assert.equal(ctx.core.MapObjects.get(11775,new ctx.core.Location(3209,3415,0),null),null,'the world scene must hold the open leaf during the step');
  tasks[0].setRunning(true);tasks[0].tick();
  assert.equal(completed,false,'the open leaf survives a network tick before the player steps through');
  assert.equal(ctx.core.MapObjects.get(11775,new ctx.core.Location(3209,3415,0),null),null);
  tasks[0].tick();
  assert.equal(completed,true);assert.equal(player.getLocation().getX(),3208);
  assert.deepEqual(packets[0],['hide',11775]);assert.deepEqual(packets.at(-1),['show',11775]);
  assert.equal(player.getForceMovement(),null);
  assert.equal(ctx.core.MapObjects.get(11775,new ctx.core.Location(3209,3415,0),null),object);
});


test('the wall signs have usable definitions and native models, with no street collision',t=>{
  const Runtime=require('../server/ghosthousing/Runtime.GhostHousing');
  const previous=ctx.core.CacheDefinitions.getCustomModels();
  Runtime.registerSigns();Runtime.updateSign(property);
  const sign=ctx.signs.get(property.id);
  t.after(()=>{ctx.core.ObjectManager.deregister(sign,true);ctx.signs.delete(property.id);ctx.signProperties.delete(sign);});
  assert.equal(sign.getDefinition().getName(),'Player home');
  assert.deepEqual(sign.getDefinition().getInteractions(),['Read',null,null,null,null]);
  assert.equal(sign.getType(),5);assert.equal(sign.getDefinition().isSolid(),false);
  assert.deepEqual([sign.getLocation().x,sign.getLocation().y,sign.getLocation().z],[3209,3413,0]);
  const models=ctx.core.CacheDefinitions.getCustomModels();
  assert.ok(models.length===previous.length+2);
  assert.ok(previous.every(model=>models.includes(model)),'other plugins keep their model assets');
});

test('the furniture catalogue shows individual recipes and starts placement in one window',t=>{
  const ui=require('../server/ghosthousing/Interface.GhostHousing');
  const player=realPlayer('alice');
  player.setLocation(new ctx.core.Location(3207,3417,0));layer.enter(player);
  t.after(()=>{ctx.selection.delete(player);layer.leave(player,false);});
  const sender=player.getPacketSender(), strings=new Map();
  t.mock.method(sender,'sendString',(value,id)=>{strings.set(id&65535,value);return sender;});
  t.mock.method(sender,'sendInterfaceRemoval',()=>{player.setInterfaceId(-1);return sender;});
  const buttons=ui.definition();
  const action=(childId,slot)=>ui.click({player,groupId:ui.GROUP,buttonId:ui.GROUP<<16|childId,childId,slot});
  ui.open(player);
  const readRows=()=>[buttons.search.dataComponent,...buttons.search.extraDataComponents]
    .flatMap(component=>JSON.parse(strings.get(component)));
  const catalogue=readRows();
  const rules=require('../server/ghosthousing/Catalogue.GhostHousing');
  assert.deepEqual(catalogue.map(row=>row.id),ctx.catalogue.flatMap((recipe,index)=>
    rules.canPlaceNew(recipe,false)?[index+1]:[]),'the widget receives every eligible recipe');
  assert.equal(catalogue.some(row=>row.name==='Cockatrice head'),false);
  assert.ok(catalogue.some(row=>row.name==='Teak display'));
  const glory=catalogue.find(row=>row.name==='Amulet of Glory');
  assert.ok(glory?.icon>0);
  assert.match(glory.terms,/mounted amulet of glory/i);
  assert.match(glory.panel.requirements,/47 Construction/);
  assert.match(glory.panel.materials,/Teak plank/);
  const layout=JSON.parse(strings.get(buttons.tabs.layoutComponent));
  assert.ok(layout.visibility.some(entry=>entry.hidden),'ordinary owners do not see Creative mode');
  const {tabs}=layout;
  assert.ok(tabs[buttons.tabs.labels.indexOf('Travel')].includes(glory.id));
  const altar=catalogue.find(row=>row.name==='Gilded altar');
  assert.ok(tabs[buttons.tabs.labels.indexOf('Utility')]?.includes(altar.id));
  assert.equal(tabs[buttons.tabs.labels.indexOf('Decor')].includes(altar.id),false);
  const ornament=catalogue.find(row=>row.name==='Bob icon');
  const pool=catalogue.find(row=>row.name==='Restoration pool');
  assert.ok(tabs[buttons.tabs.labels.indexOf('Decor')].includes(ornament.id));
  assert.ok(tabs[buttons.tabs.labels.indexOf('Utility')].includes(pool.id));

  const control=label=>buttons.widgets.find(widget=>widget.text===label).fileId;
  assert.ok(tabs[0].indexOf(ornament.id)<tabs[0].indexOf(altar.id),'levels ascend by default');
  action(control('A-Z'));
  const ordered=()=>JSON.parse(strings.get(buttons.tabs.layoutComponent)).tabs[0]
    .filter(Number.isInteger).map(id=>catalogue.find(row=>row.id===id));
  const alphabetical=ordered();
  assert.ok(alphabetical.indexOf(alphabetical.find(row=>row.id===ornament.id)) <
    alphabetical.indexOf(alphabetical.find(row=>row.id===altar.id)));
  assert.deepEqual(alphabetical.map(row=>row.name),alphabetical.map(row=>row.name).sort((a,b)=>a.localeCompare(b)));

  action(control('OSRS room'));
  const sectionRows=JSON.parse(strings.get(buttons.tabs.layoutComponent)).tabs[0];
  const altarIndex=sectionRows.indexOf(altar.id);
  assert.equal(sectionRows.slice(0,altarIndex).findLast(row=>row.header)?.header,'Chapel');
  assert.ok(sectionRows.some(row=>row.header==='Superior garden'));

  action(control('Level'));
  const altarRecipe=ctx.catalogue.find(recipe=>recipe.key==='GILDED_ALTAR');
  for(const {id,amount} of altarRecipe.materials)player.getInventory().add(new ctx.core.Item(id,amount),false);
  action(control('[ ] Materials first'));
  const sortedByStock=ordered();
  assert.equal(sortedByStock.indexOf(sortedByStock.find(row=>row.id===altar.id)) <
    sortedByStock.indexOf(sortedByStock.find(row=>row.id===glory.id)),true,
    'owned materials take precedence over the selected order, even below the build level');
  action(control('[ ] Materials first'));

  assert.equal(catalogue.some(row=>/Dungeon entrance|Exit portal|Oak ladder/i.test(row.name)),false);
  action(buttons.list.backgroundStart+buttons.list.slotCount-1,glory.id);
  assert.equal(player.getInterfaceId(),ui.GROUP,'selecting a recipe keeps the same catalogue open');
  assert.ok([...strings.values()].some(value=>/Construction level 47/.test(value)));
  action(buttons.list.select.actionComponents[0].components[0]);
  assert.equal(ctx.selection.has(player),false,'the preview is gated on native build requirements');
  player.setRights(ctx.core.PlayerRights.fromId(2));ctx.creative.add(player);
  t.after(()=>ctx.creative.delete(player));
  ui.open(player);
  const staffLayout=JSON.parse(strings.get(buttons.tabs.layoutComponent));
  assert.ok(staffLayout.visibility.some(entry=>!entry.hidden),'administrators see the Creative control');
  action(buttons.list.backgroundStart,glory.id);
  action(buttons.list.select.actionComponents[0].components[0]);
  assert.equal(ctx.selection.get(player)?.key,'MOUNTED_AMULET_OF_GLORY');
  assert.equal(player.getInterfaceId(),-1,'commit to placement closes the catalogue');
  assert.throws(()=>Building.select(player,'DUNGEON_ENTRANCE'),/player-owned house/);
});

test('catalogue uses the active trophy displays and recognises multi-loc furniture',()=>{
  const catalogue=require('../server/ghosthousing/Catalogue.GhostHousing');
  const recipe=key=>ctx.catalogue.find(row=>row.key===key);
  assert.equal(catalogue.worldCompatible(recipe('COCKATRICE_HEAD')),false,'the old recipe renders a raid journal');
  assert.ok(catalogue.canPlaceNew(recipe('HEAD_DISPLAY_TEAK'),false));
  assert.equal(recipe('OCCULT_ALTAR').category,'achievement gallery');
  const tabs=catalogue.categoryTabs(recipe('OCCULT_ALTAR')).map(index=>catalogue.TABS[index]);
  assert.ok(tabs.includes('Utility'));
  assert.ok(!tabs.includes('Decor'));
  for(const key of ['FIREPIT','SMALL_OVEN','BEER_BARREL','ARMOUR_STAND','CAPE_HANGER']) {
    const tabs=catalogue.categoryTabs(recipe(key)).map(index=>catalogue.TABS[index]);
    assert.ok(tabs.includes('Utility') && !tabs.includes('Decor'),key);
  }
});

test('a range, house obelisk and S.T.A.S.H chart reach their native plugins',t=>{
  const player=realPlayer('utilityguest'),sender=player.getPacketSender();
  player.setLocation(new ctx.core.Location(3205,3419,0));layer.enter(player);
  const place=(id,key,x,y)=>{
    const recipe=ctx.catalogue.find(row=>row.key===key);
    return {id,key,name:recipe.name,x,y,plane:0,rotation:0,locs:Building.layout(recipe)};
  };
  ctx.store.commit(state=>state.homes[property.id].furniture=[
    place('range','FANCY_RANGE',3205,3418),
    place('obelisk','OBELISK',3203,3415),
    place('chart','STASH_CHART',3205,3413),
  ]);layer.rebuild();
  t.after(()=>{
    layer.leave(player,false);
    ctx.store.commit(state=>state.homes[property.id].furniture=[]);
    layer.rebuild();
  });
  const you=t.mock.method(player,'sendMessage');
  const interact=(key,clickType)=>{
    const object=layer.built.get(key+':0');
    PM.emitObjectInteraction({player,object,objectId:object.getId(),clickType,location:object.getLocation(),handled:false});
  };
  const dialog=t.mock.method(player.getDialogueManager(),'startDialogues');
  interact('range',2);
  assert.equal(dialog.mock.callCount(),1,'Cook opens the normal cooking message when carrying no food');
  assert.equal(you.mock.calls.some(call=>/nothing to do/.test(call.arguments[0])),false);
  t.mock.method(ctx.core.TeleportHandler,'checkReqs',()=>true);
  const packets=t.mock.method(sender,'sendSubInterface');
  interact('obelisk',1);
  const warning=ctx.core.CacheDefinitions.getInterfaceId('wilderness_warningscreen');
  assert.ok(packets.mock.calls.some(call=>call.arguments[1]===warning),'Activate opens the Wilderness warning');
  const modal=t.mock.method(sender,'sendInterface');
  interact('chart',1);
  assert.ok(modal.mock.calls.some(call=>call.arguments[0]===ctx.core.CacheDefinitions.getInterfaceId('hidey_holes')),
    'View opens the same interface as Watson’s noticeboard');
});

test('each free-placed throne and garden bench seat routes to a native sitting pose',t=>{
  const player=realPlayer('alice');
  const {Location,World}=ctx.core;
  const facing=fromTsps('./plugins/skills/construction/FurnitureFacing.Construction').furnitureFacing;
  const ids=fromTsps('./plugins/skills/construction/Ids.Construction');
  player.setLocation(new Location(3205,3419,0));layer.enter(player);
  const place=(id,key,x,y)=>{
    const recipe=ctx.catalogue.find(row=>row.key===key);
    return {id,key,name:recipe.name,x,y,plane:0,rotation:0,locs:Building.layout(recipe)};
  };
  ctx.store.commit(state=>state.homes[property.id].furniture=[
    place('throne','OAK_THRONE',3205,3418),
    place('bench','TEAK_GARDEN_BENCH',3203,3416),
  ]);layer.rebuild();
  t.after(()=>{
    layer.leave(player,false);
    ctx.store.commit(state=>state.homes[property.id].furniture=[]);
    layer.rebuild();
  });
  let cycle=10;t.mock.method(World,'getProcessCycle',()=>cycle);
  for(const [key,sequence] of [
    ['throne:0','chair_sit_ready_throne_1'],
    ['bench:0','chair_sit_ready_garden_bench_teak_left'],
    ['bench:1','chair_sit_ready_garden_bench_teak_right'],
  ]) {
    const object=layer.built.get(key),position=object.getLocation(),definition=object.getDefinition();
    const {dx,dy}=facing(object);
    const front=position.transform(dx,dy);
    const event={player,object,objectId:object.getId(),definition,clickType:1,location:position,handled:false};
    const route={...event,destination:null};
    PM.emitObjectRoute(route);
    assert.deepEqual(route.destination,front,key);
    player.setLocation(front);
    PM.emitObjectInteraction(event);
    cycle+=3;layer.process(player);
    assert.equal(player.getSkillAnimation(),ids.seq(sequence),key);
  }
});

test('room-wide duplicate wall props place singly and tool stores keep each distinct rack',()=>{
  const recipe=key=>ctx.catalogue.find(row=>row.key===key);
  for(const key of ['STASH_CHART','MOUNTED_DIGSITE_PENDANT','WOODEN_SHELVES_1','OAK_THRONE']) {
    const parts=Building.layout(recipe(key));
    assert.deepEqual(parts.map(({dx,dy})=>[dx,dy]),[[0,0]],key);
  }
  const racks=Building.layout(recipe('TOOL_STORE_5'));
  assert.equal(new Set(racks.map(part=>part.id)).size,5);
  assert.deepEqual(racks.map(({dx,dy})=>[dx,dy]),[[0,0],[1,0],[2,0],[3,0],[4,0]]);
});

test('old trophy placements and packed items recover the current model and display key',t=>{
  const recipe=ctx.catalogue.find(row=>row.key==='COCKATRICE_HEAD');
  const record=Building.recoverFurniture({id:'old-trophy',key:recipe.key,x:3205,y:3418,plane:0,rotation:2,offset:[16,0],locs:Building.layout(recipe)});
  assert.equal(record.key,'HEAD_DISPLAY_TEAK');
  assert.equal(record.rotation,2);
  assert.deepEqual(record.offset,[16,0]);
  assert.match(ctx.core.ObjectDefinition.forId(record.native[0].displayObjectId).getName(),/cockatrice/i);
  const Items=require('../server/ghosthousing/FurnitureItems.GhostHousing');
  const player=realPlayer('alice');
  player.setLocation(new ctx.core.Location(3205,3419,0));layer.enter(player);
  t.after(()=>{layer.leave(player,false);ctx.selection.delete(player);});
  const row=Items.pack({key:recipe.key}),item=new ctx.core.Item(row.id,row.amount,row.meta);
  Building.selectPacked(player,item,Items.unpack(item));
  assert.equal(ctx.selection.get(player).key,record.key);
  assert.deepEqual(ctx.selection.get(player).payload.native,record.native);
});

test('a house fireplace takes a log, redraws its lit variant and goes out in build mode',t=>{
  const player=realPlayer('alice');
  const {Location,Item,ItemIdentifiers,Skill}=ctx.core;
  player.setLocation(new Location(3205,3419,0));layer.enter(player);
  const recipe=ctx.catalogue.find(row=>row.key==='CLAY_FIREPLACE');
  ctx.store.commit(state=>state.homes[property.id].furniture=[{id:'hearth',key:recipe.key,name:recipe.name,
    x:3205,y:3418,plane:0,rotation:0,locs:Building.layout(recipe)}]);layer.rebuild();
  t.after(()=>{
    layer.leave(player,false);ctx.buildMode.delete(player);
    ctx.store.commit(state=>state.homes[property.id].furniture=[]);layer.rebuild();
  });
  const light=()=>{
    const object=layer.built.get('hearth:0');
    return PM.emitObjectInteraction({player,object,objectId:object.getId(),clickType:1,location:object.getLocation(),handled:false});
  };
  const unlit=layer.built.get('hearth:0').getId();
  player.getInventory().add(new Item(ItemIdentifiers.TINDERBOX),false);
  light();
  assert.equal(layer.built.get('hearth:0').getId(),unlit);
  player.getInventory().add(new Item(ItemIdentifiers.LOGS),false);
  const gain=t.mock.method(player.getSkillManager(),'addExperiences');
  assert.equal(light(),true);
  assert.equal(player.getInventory().getAmount(ItemIdentifiers.LOGS),0);
  assert.equal(layer.built.get('hearth:0').getId(),unlit+1);
  assert.deepEqual(gain.mock.calls[0].arguments,[Skill.FIREMAKING,80]);
  Building.setBuildMode(player,true);
  assert.equal(layer.built.get('hearth:0').getId(),unlit);
});

test('a guest can pray at a free-placed altar from an open side',t=>{
  const player=realPlayer('chapelguest');
  const {Location,Skill,TaskManager}=ctx.core;
  const skills=player.getSkillManager();
  skills.setMaxLevels(Skill.PRAYER,70,false).setCurrentLevel(Skill.PRAYER,11,false);
  player.setRegistered(true);player.setIndex(9312);
  player.setLocation(new Location(3205,3419,0));layer.enter(player);
  ctx.views.set(player,new Set([property.id]));
  const recipe=ctx.catalogue.find(row=>row.key==='GILDED_ALTAR');
  const record={id:'chapel-altar',key:recipe.key,name:recipe.name,x:3205,y:3418,plane:0,rotation:0,locs:Building.layout(recipe)};
  ctx.store.commit(state=>state.homes[property.id].furniture.push(record));layer.rebuild();
  const tasks=[];t.mock.method(TaskManager,'submit',task=>tasks.push(task));
  t.after(()=>{
    layer.leave(player,false);ctx.views.delete(player);
    for(const task of tasks)task.stop();
    ctx.store.commit(state=>state.homes[property.id].furniture=[]);layer.rebuild();
  });
  const altar=layer.built.get('chapel-altar:0');
  const {ObjectActionPacketListener}=fromTsps('./dist/net/packet/impl/ObjectActionPacketListener');
  new ObjectActionPacketListener().executeAction(player,altar.getId(),3205,3418,1);
  assert.equal(tasks.length,1);
  assert.equal(player.getMovementQueue().isAtDestination(),true,'already beside the altar on a clear edge');
  tasks[0].execute();
  assert.equal(skills.getCurrentLevel(Skill.PRAYER),70,'a guest can restore Prayer through the real object click');
});

test('free-placed burners light independently and boost only the nearby end of each altar',t=>{
  const player=realPlayer('chapelguest');
  const {Location,Item,ItemIdentifiers:ids,Skill,TaskManager,RegionManager}=ctx.core;
  const skills=player.getSkillManager();
  skills.setMaxLevels(Skill.PRAYER,99,false).setCurrentLevel(Skill.PRAYER,99,false);
  skills.setExperiences(Skill.PRAYER,13034431,false);
  skills.setCurrentLevel(Skill.FIREMAKING,50,false);
  for(const [id,amount] of [[ids.TINDERBOX,1],[ids.MARRENTILL,5],[ids.BONES,5]])player.getInventory().add(new Item(id,amount),false);
  player.setRegistered(true);player.setIndex(9313);
  player.setLocation(new Location(3205,3419,0));layer.enter(player);
  ctx.views.set(player,new Set([property.id]));
  const make=(id,key,x,y,plane=0)=>{
    const recipe=ctx.catalogue.find(row=>row.key===key);
    return {id,key,name:recipe.name,x,y,plane,rotation:0,locs:Building.layout(recipe)};
  };
  const furniture=[
    make('altar','GILDED_ALTAR',3205,3418),
    make('west','MARBLE_BURNER',3204,3418),
    make('same-end','INCENSE_BURNER',3203,3418),
    make('east','MAHOGANY_BURNER',3207,3418),
    make('distant','MARBLE_BURNER',3204,3413),
    make('upstairs','MARBLE_BURNER',3207,3418,1),
  ];
  assert.ok(furniture.every(piece=>piece.locs.length===1));
  ctx.store.commit(state=>state.homes[property.id].furniture=furniture);layer.rebuild();
  const tasks=[];t.mock.method(TaskManager,'submit',task=>tasks.push(task));
  let cycle=100;
  t.mock.method(ctx.core.World,'getProcessCycle',()=>cycle);
  t.mock.method(player.getClickDelay(),'elapsedTime',()=>true);
  t.after(()=>{
    layer.leave(player,false);ctx.views.delete(player);
    for(const task of tasks)task.stop();
    ctx.store.commit(state=>state.homes[property.id].furniture=[]);layer.rebuild();
  });
  const {ObjectActionPacketListener}=fromTsps('./dist/net/packet/impl/ObjectActionPacketListener');
  const {UseItemPacketListener}=fromTsps('./dist/net/packet/impl/UseItemPacketListener');
  const altar=layer.built.get('altar:0'),baseXp=4.5;
  const drops=t.mock.method(player.getPacketSender(),'sendExpDrop');
  const offer=(multiplier,message)=>{
    player.setLocation(new Location(3205,3419,0));
    cycle++;
    const count=drops.mock.calls.length;
    UseItemPacketListener.itemOnObject(player,149,altar.getId(),ids.BONES,player.getInventory().getSlotForItemId(ids.BONES),3205,3418);
    assert.equal(player.getMovementQueue().isAtDestination(),true);
    tasks.at(-1).execute();
    assert.equal(drops.mock.calls.length,count+1,message);
    const expected=Math.floor(baseXp*multiplier*ctx.core.GameConstants.EXPERIENCE_MULTIPLIER*10+1e-6)/10;
    assert.deepEqual(drops.mock.calls.at(-1).arguments,[Skill.PRAYER,expected],message);
  };
  const light=id=>{
    const burner=layer.built.get(id+':0'),location=burner.getLocation();
    player.setLocation(location.transform(0,1));
    new ObjectActionPacketListener().executeAction(player,burner.getId(),location.x,location.y,1);
    tasks.at(-1).execute();
    const lit=layer.built.get(id+':0');
    assert.equal(lit.getDefinition().getInteractions()[0],'Re-light',id);
    assert.deepEqual(lit.getLocation(),location);
  };
  light('distant');light('upstairs');
  offer(2.5,'distant and other-floor burners do not count');
  light('west');light('same-end');
  offer(3,'two lit burners on the same end count once');
  light('east');
  offer(3.5,'one lit burner at each end grants the full OSRS bonus');
  assert.equal(player.getInventory().getAmount(ids.MARRENTILL),0);

  const edge=new Location(3205,3418,0),clip=layer.getClip(edge);
  layer.setClip(edge,clip | RegionManager.PROJECTILE_WEST_BLOCKED);
  offer(3,'a wall between the altar and burners blocks that end');
  layer.setClip(edge,clip);
  cycle+=400;layer.process(player);
  offer(2.5,'expired burners stop granting experience');
});

test('a free-placed restoration pool uses its normal Drink action',t=>{
  const player=realPlayer('poolguest');
  const {Skill,Location}=ctx.core,skills=player.getSkillManager();
  skills.setMaxLevels(Skill.PRAYER,60,false).setCurrentLevel(Skill.PRAYER,5,false);
  player.setRunEnergy(10);
  player.setLocation(new Location(3205,3419,0));layer.enter(player);
  const recipe=ctx.catalogue.find(row=>row.key==='REJUVENATION_POOL');
  ctx.store.commit(state=>state.homes[property.id].furniture.push({id:'pool',key:recipe.key,name:recipe.name,x:3205,y:3417,plane:0,rotation:0,locs:Building.layout(recipe)}));layer.rebuild();
  t.after(()=>{
    layer.leave(player,false);
    ctx.store.commit(state=>state.homes[property.id].furniture=[]);layer.rebuild();
  });
  const pool=layer.built.get('pool:0');
  PM.emitObjectInteraction({player,object:pool,objectId:pool.getId(),clickType:1,location:pool.getLocation(),handled:false});
  assert.equal(skills.getCurrentLevel(Skill.PRAYER),60);
  assert.equal(player.getRunEnergy(),100);
});

test('mounted glory uses the native recipe and teleports from world homes',t=>{
  const player=realPlayer('alice');
  player.setLocation(new ctx.core.Location(3207,3417,0));layer.enter(player);
  t.after(()=>{layer.leave(player,false);ctx.selection.delete(player);ctx.store.commit(state=>state.homes[property.id].furniture=[]);layer.rebuild();});
  const {Item,ItemIdentifiers:ids,Skill,TeleportHandler}=ctx.core;
  player.getSkillManager().setCurrentLevel(Skill.CONSTRUCTION,47);
  const recipe=ctx.catalogue.find(row=>row.key==='MOUNTED_AMULET_OF_GLORY');
  for(const [id,amount] of [[ids.HAMMER,1],[ids.SAW,1],...recipe.materials.map(row=>[row.id,row.amount])]){
    player.getInventory().add(new Item(id,amount),false);
  }
  Building.select(player,recipe.key);
  Building.place(player,3206,3418,0);
  const glory=layer.furnitureObjects.find(object=>object.getDefinition().getName()==='Amulet of Glory');
  assert.ok(glory);
  for(const material of recipe.materials)assert.equal(player.getInventory().getAmount(material.id),0);
  Building.setBuildMode(player,false);
  const teleport=t.mock.method(TeleportHandler,'teleport',()=>{});
  t.mock.method(TeleportHandler,'checkReqs',()=>true);
  assert.equal(PM.emitObjectInteraction({player,object:glory,objectId:glory.getId(),definition:glory.getDefinition(),clickType:1,option:'Edgeville',
    location:{x:3206,y:3418,z:0},handled:false}),true);
  assert.equal(teleport.mock.callCount(),1);
  const target=teleport.mock.calls[0].arguments[1];
  assert.ok(target.getDistance(new ctx.core.Location(3090,3490,0))<8,'Edgeville is the cache action destination');
});

test('free placement hammers nails over ticks, cancels after movement, and charges planks and XP once',t=>{
  const {Player}=fromTsps('./dist/game/entity/impl/player/Player');
  const {PlayerSession}=fromTsps('./dist/net/PlayerSession');
  const channel={kind:'test',remoteAddress:'127.0.0.1',isOpen:()=>true,send:()=>true,close(){},onData(){},onError(){},onClose(){}};
  const player=new Player(new PlayerSession(channel));player.setUsername('alice');player.setRegistered(true);player.setIndex(9301);
  player.setLocation(new ctx.core.Location(3207,3417,0));layer.enter(player);ctx.views.set(player,new Set([property.id]));
  const {Skill,ItemIdentifiers:ids}=ctx.core;
  const skills=player.getSkillManager();skills.setMaxLevels(Skill.CONSTRUCTION,99,false).setCurrentLevel(Skill.CONSTRUCTION,99,false).setExperiences(Skill.CONSTRUCTION,13034431,false);
  for(const [id,amount] of [[ids.HAMMER,1],[ids.SAW,1],[ids.PLANK,4],[ids.IRON_NAILS,6]])player.getInventory().add(new ctx.core.Item(id,amount),false);
  const tasks=[];t.mock.method(ctx.core.TaskManager,'submit',task=>tasks.push(task));
  t.after(()=>{layer.leave(player,false);ctx.views.delete(player);ctx.selection.delete(player);player.setRegistered(false);for(const task of tasks)task.stop();ctx.store.commit(state=>state.homes[property.id].furniture=[]);layer.rebuild();});
  Building.select(player,'CRUDE_WOODEN_CHAIR');const xp=skills.getExperience(Skill.CONSTRUCTION);
  Building.place(player,3206,3418,0);assert.equal(ctx.store.get().homes[property.id].furniture.length,0);
  tasks[0].execute();assert.equal(player.getInventory().getAmount(ids.IRON_NAILS),5);
  player.setLocation(new ctx.core.Location(3207,3416,0));tasks[0].execute();
  assert.equal(ctx.store.get().homes[property.id].furniture.length,0);assert.equal(player.getInventory().getAmount(ids.PLANK),4);assert.equal(skills.getExperience(Skill.CONSTRUCTION),xp);
  Building.place(player,3206,3418,0);const task=tasks.at(-1);task.execute();task.execute();
  assert.equal(ctx.store.get().homes[property.id].furniture.length,1);
  assert.equal(player.getInventory().getAmount(ids.PLANK),2);assert.equal(player.getInventory().getAmount(ids.IRON_NAILS),3);
  assert.ok(skills.getExperience(Skill.CONSTRUCTION)>xp);
  // An upgrade saves as its finished furniture, so native configuration/storage handlers find it.
  const source=ctx.catalogue.find(row=>row.key==='HEAD_DISPLAY_TEAK');assert.ok(source);
  ctx.store.commit(state=>state.homes[property.id].furniture.push({id:'upgrade-source',key:source.key,name:source.name,x:3206,y:3413,plane:0,rotation:2,angle:175,offset:[32,-16],locs:Building.layout(source)}));layer.rebuild();
  player.getInventory().add(new ctx.core.Item(ids.MAHOGANY_PLANK,2),false);
  const ui=require('../server/ghosthousing/Interface.GhostHousing');
  const declaration=ui.definition();
  const upgrade=ctx.catalogue.findIndex(row=>row.key==='HEAD_DISPLAY_TEAK_TO_MAHOGANY')+1;
  ui.upgrade(player,ctx.store.get().homes[property.id].furniture.find(row=>row.id==='upgrade-source'));
  assert.equal(player.getInterfaceId(),ui.GROUP);
  const select=childId=>ui.click({player,groupId:ui.GROUP,childId,slot:upgrade,buttonId:(ui.GROUP<<16)|childId});
  select(declaration.list.backgroundStart);
  select(declaration.list.select.actionComponents[0].components[0]);
  const upgraded=ctx.store.get().homes[property.id].furniture.find(row=>row.x===3206&&row.y===3413&&row.key==='HEAD_DISPLAY_MAHOGANY');
  assert.ok(upgraded);
  assert.equal(upgraded.angle,175);
  assert.deepEqual(upgraded.offset,[32,-16]);
  assert.equal(ctx.store.get().homes[property.id].furniture.some(row=>row.key==='HEAD_DISPLAY_TEAK_TO_MAHOGANY'),false);
});


test('reselecting the vanilla view sends no unnecessary scenery rebuild',t=>{
  const player=actor(3209,3415);
  t.mock.method(ctx.core.ObjectManager,'onRegionChange',()=>assert.fail('a no-op view must not rebuild the map around a moving door'));
  View.setView(player,property,false);
});

test('a prepared home switches views with only a mode packet',t=>{
  const player=realPlayer('sceneryviewer');
  player.setLocation(new ctx.core.Location(3209,3415,0));
  const sender=player.getPacketSender();
  const updates=t.mock.method(sender,'sendContentData');
  const add=t.mock.method(sender,'sendObject');
  const remove=t.mock.method(sender,'sendObjectRemoval');
  View.sendState(player);
  const layout=updates.mock.calls.flatMap(call=>call.arguments[1]).find(data=>data.key==='sceneryVariantLayout');
  assert.ok(layout.rows.some(row=>row.id===property.id&&row.base.length>0));
  updates.mock.resetCalls();
  View.setView(player,property,true,false);
  View.setView(player,property,false,false);
  assert.deepEqual(updates.mock.calls.map(call=>call.arguments[1]),[
    [{key:'sceneryVariantModes',rows:[property.id]}],
    [{key:'sceneryVariantModes',rows:[]}],
  ]);
  assert.equal(add.mock.callCount(),0);
  assert.equal(remove.mock.callCount(),0);
});

test('the chosen interior starts updating with the opening door, without replaying the region',t=>{
  const {Player}=fromTsps('./dist/game/entity/impl/player/Player');
  const {PlayerSession}=fromTsps('./dist/net/PlayerSession');
  const channel={kind:'test',remoteAddress:'127.0.0.1',isOpen:()=>true,send:()=>true,close(){},onData(){},onError(){},onClose(){}};
  const player=new Player(new PlayerSession(channel));player.setUsername('alice');player.setLocation(new ctx.core.Location(3209,3415,0));
  const emit=ctx.api.emitCustomEvent.bind(ctx.api);let crossing;
  t.mock.method(ctx.api,'emitCustomEvent',(name,event)=>{if(name==='door:cross') {crossing=event;event.handled=true;}else emit(name,event);});
  t.after(()=>{if(player.getPrivateArea()===layer)layer.leave(player,false);ctx.views.delete(player);ctx.crossing.delete(player);});
  require('../server/ghosthousing/Doors.GhostHousing').cross(player,property,property.doors[0],true);
  assert.ok(crossing);assert.equal(View.selected(player,property),false);
  assert.equal(crossing.durationTicks,1,'housing crosses in one tick without the previous idle tick before stepping');
  const messages=[];t.mock.method(player,'sendMessage',message=>messages.push(message));
  require('../server/ghosthousing/Runtime.GhostHousing').command({player,parts:['housing','view',property.id,'home']});
  assert.equal(View.selected(player,property),false);assert.ok(messages.some(message=>/Finish going through the door/.test(message)));
  t.mock.method(ctx.core.ObjectManager,'onRegionChange',()=>assert.fail('a house crossing must send only its scenery delta, not replay the entire region'));
  crossing.onStart();
  assert.equal(View.selected(player,property),true,'scenery reaches the client while the forced step is in flight');
  assert.equal(player.getPrivateArea(),null,'server membership follows the arrival');
  player.setLocation(new ctx.core.Location(3208,3415,0));crossing.onFinish(true);
  assert.equal(View.selected(player,property),true);assert.ok(player.getPrivateArea()===layer);
  const {sceneryReplayArea}=fromTsps('./dist/net/PlayerSession');
  assert.equal(sceneryReplayArea(player.getPrivateArea()),sceneryReplayArea(null),'the network does not replay the same map when switching into or out of this layer');
});

test('valuations count every floor, remain bounded and value a bank above several shops',()=>{
  const Value=require('../server/ghosthousing/Valuation.GhostHousing');
  const amenities=[{name:'Market shop',x:3210,y:3424},{name:'Clothes shop',x:3205,y:3418},{name:'Bank',x:3185,y:3435,bank:true}];
  const small=Value.assess(property,amenities);
  assert.equal(small.tiles,101);assert.equal(small.floors.length,2);
  assert.ok(small.modifiers.some(row=>row.name==='Varrock square'&&row.percent>0));
  const pub=Properties.discover(ctx.core,Properties.cacheObjectsAt(ctx.core,3234,3396,0).find(o=>/door/i.test(o.getDefinition().getName())),'Pub',50000);
  const price=Value.assess(pub,amenities);
  const worldPrice=Value.assess(pub).price;
  assert.ok(worldPrice>=4800000&&worldPrice<=5200000,`Blue Moon Inn buy value was ${worldPrice}`);
  const comparison=Value.assess(property,[...['One','Two','Three'].map(name=>({name,x:3205,y:3415})),{name:'Bank',x:3205,y:3415,bank:true}]);
  assert.ok(comparison.modifiers.find(row=>row.reason==='Bank access').percent>=3*comparison.modifiers.filter(row=>row.reason==='Nearby shop').reduce((sum,row)=>sum+row.percent,0));
  const remote={floors:[{plane:0,rows:[[9000,9000,9001]]}]};assert.equal(Value.assess(remote,[]).price,50000);
  const mansion={floors:[0,1,2,3].map(plane=>({plane,rows:Array.from({length:20},(_,i)=>[3400+i,3200,3220])}))};assert.equal(Value.assess(mansion,amenities).price,10000000);
  assert.ok(Value.lines(price).every(line=>!line.includes('undefined')));
  const custom=Value.assess({...pub,priceModifiers:[{name:'Fairy ring outside',percent:60},{name:'Drafty upstairs',percent:-90}]},amenities);
  assert.deepEqual(custom.modifiers.slice(0,2).map(row=>row.name),['Drafty upstairs','Fairy ring outside']);
  assert.equal(custom.percent,price.percent-30);
  assert.ok(custom.price<price.price);
  assert.ok(Value.lines(custom).some(line=>line==='+60% Fairy ring outside'));
});

test('admin authoring previews and persists signed price modifiers',t=>{
  const Author=require('../server/ghosthousing/Authoring.GhostHousing');
  const entry=Properties.cacheObjectsAt(ctx.core,3234,3396,0).find(o=>/door/i.test(o.getDefinition().getName()));
  const def=Properties.discover(ctx.core,entry,'Modifier example',50000);
  const admin=realPlayer('priceadmin',2),guest=realPlayer('priceguest');
  t.after(()=>ctx.drafts.delete(admin));
  Author.stage(admin,def);
  const draft=ctx.drafts.get(admin),price=draft.definition.price;
  assert.throws(()=>Author.addPriceModifier(guest,'+50% Fairy ring outside'),/administrator/);
  assert.throws(()=>Author.addPriceModifier(admin,'50% No sign'),/signed percentage/);
  assert.ok(draft.definition.valuation.modifiers.some(row=>row.name==='Bank'));
  Author.addPriceModifier(admin,'+50% Fairy ring outside');
  assert.ok(draft.definition.price>price);
  assert.deepEqual(draft.definition.priceModifiers,[{name:'Fairy ring outside',percent:50}]);
  Author.addPriceModifier(admin,'-50% Drafty upstairs');
  assert.equal(draft.definition.price,price);
  Author.removePriceModifier(admin,0);
  assert.ok(draft.definition.price<price);
  Author.removePriceModifier(admin,0);
  assert.equal(draft.definition.price,price);
});

function realPlayer(name,rank=0) {
  const {Player}=fromTsps('./dist/game/entity/impl/player/Player'),{PlayerSession}=fromTsps('./dist/net/PlayerSession');
  const channel={kind:'test',remoteAddress:'127.0.0.1',isOpen:()=>true,send:()=>true,close(){},onData(){},onError(){},onClose(){}};
  const player=new Player(new PlayerSession(channel));player.setUsername(name);player.setRights(ctx.core.PlayerRights.fromId(rank));return player;
}
function backendFixture(t,players) {
  const {PlayerSave}=fromTsps('./dist/game/entity/impl/player/persistence/PlayerSave');
  const previous=ctx.core.GameConstants.PLAYER_PERSISTENCE,offline=new Map(),saved=new Map();
  const backend={exists:name=>players.has(name)||offline.has(name),load:name=>offline.get(name),
    save:player=>saved.set(player.getUsername(),{
      banks:player.getBanks().map(bank=>bank?.getItems().map(item=>item.clone())),
      inventory:player.getInventory().getCopiedItems(),
      receipts:structuredClone(player.getAttribute('ghosthousing:deliveries')??[]),
    }),flush:async()=>{},
    checkpoint(name,profile,change,publish){
      const player=players.get(name);
      const snapshot=player?PlayerSave.fromPlayer(player):offline.get(name);
      if(!snapshot||!change(snapshot,player))return false;
      if(player){
        saved.set(name,{inventory:snapshot.getInventory().map(item=>item.clone()),
          banks:[...snapshot.getBanks()].map(([index,items])=>[index,items.map(item=>item.clone())]),
          receipts:structuredClone(snapshot.attributes['ghosthousing:deliveries'])});
        publish(snapshot,player);
      }
      return true;
    },
    updateOffline:async(name,update)=>{const save=offline.get(name);if(!save)return false;update(save);return true;}};
  ctx.core.GameConstants.PLAYER_PERSISTENCE=backend;
  t.mock.method(ctx.core.World,'getPlayerByName',name=>players.get(name));
  t.after(()=>ctx.core.GameConstants.PLAYER_PERSISTENCE=previous);
  return {backend,offline,saved};
}

function stallFixture(t,playerNames=['alice','marketbuyer','secondbuyer']) {
  const Stall=require('../server/ghosthousing/Stall.GhostHousing'),recipe=ctx.catalogue.find(row=>row.key===Stall.KEY);
  const players=new Map(playerNames.map(name=>[name,realPlayer(name)]));
  const persistence=backendFixture(t,players);
  const before=structuredClone(ctx.store.get());
  t.after(()=>{Stall.shutdown();ctx.store.commit(state=>Object.assign(state,before));layer.rebuild();});
  const record={id:'market-stall',key:recipe.key,name:recipe.name,x:3205,y:3415,plane:0,rotation:0,locs:Building.layout(recipe)};
  ctx.store.commit(state=>{
    state.operations=[];
    state.deliveries=[];
    state.homes[property.id]={owner:'alice',ownerName:'Alice',profile:'main',forSale:false,furniture:[record]};
  });
  layer.rebuild();
  for(const player of players.values()){
    player.setArea(layer); player.setLocation(new ctx.core.Location(3205,3414,0));
  }
  const object=layer.built.get(record.id+':0');
  const {target,list,buy,unlist}=Stall._test;
  return {...persistence,players,object,record,current:()=>ctx.store.get().homes[property.id].furniture[0],
    target:player=>target(player,object,record),
    list:(player,slot,amount,price,selected=target(player,object,record))=>
      list(player,selected,slot,player.getInventory().getItems()[slot],amount,price),
    buy:(player,listing,selected=target(player,object,record))=>buy(player,selected,listing.id,listing.slot),
    unlist:(player,listing)=>unlist(player,target(player,object,record),listing.id,listing.slot)};
}

test('market stall is a world-only Construction recipe and still checks real requirements',()=>{
  const alice=realPlayer('alice');
  const recipe=ctx.catalogue.find(row=>row.key==='MARKET_STALL');
  assert.equal(recipe.level,30);
  assert.equal(recipe.materials[0].amount,6);
  const check={player:alice,key:recipe.key};
  ctx.api.emitCustomEvent('construction:world-check',check);
  assert.match(check.problem,/Construction level 30/);
  const creative={...check,creative:true};
  ctx.api.emitCustomEvent('construction:world-check',creative);
  assert.equal(creative.problem,null);
  const availability={player:alice,keys:[recipe.key]};
  ctx.api.emitCustomEvent('construction:world-available-materials',availability);
  assert.equal(availability.available.has(recipe.key),false);
  alice.getInventory().adds(recipe.materials[0].id,6);
  ctx.api.emitCustomEvent('construction:world-available-materials',availability);
  assert.equal(availability.available.has(recipe.key),true);
});

test('market stall escrows six lots, transfers the quoted quantity and pays an offline owner',async t=>{
  const stall=stallFixture(t),alice=stall.players.get('alice'),buyer=stall.players.get('marketbuyer');
  const {Item,ItemIdentifiers:{COINS},CacheDefinitions}=ctx.core;
  const logs=CacheDefinitions.getObjId('logs'),arrows=CacheDefinitions.getObjId('bronze_arrow');
  alice.getInventory().setItem(0,new Item(arrows,40));
  for(let slot=1;slot<=6;slot++)alice.getInventory().setItem(slot,new Item(logs,1));
  const use={player:alice,item:alice.getInventory().getItems()[0],itemId:arrows,itemSlot:0,object:stall.object,
    objectId:stall.object.getId(),handled:false};
  assert.equal(PM.emitItemOnObject(use),true);
  await alice.getEnteredAmountAction().execute(12);
  await alice.getEnteredAmountAction().execute(350);
  assert.equal(alice.getInventory().getItems()[0].amount,28);
  assert.equal(stall.current().listings[0].price,350);
  for(let slot=1;slot<6;slot++)await stall.list(alice,slot,1,100+slot);
  assert.equal(layer.sceneryLayout.displayItems[0].items.length,6);
  assert.throws(()=>stall.list(alice,6,1,999),/positions are in use/);
  assert.equal(alice.getInventory().getItems()[6].id,logs);
  const lot=stall.current().listings[0];
  assert.throws(()=>stall.buy(alice,lot),/own market stall/);
  const bank=new Map([[0,[]]]);
  stall.offline.set('alice',{attributes:{},getBanks:()=>bank,getInventory:()=>[]});
  stall.players.delete('alice');
  buyer.getInventory().setItem(0,new Item(COINS,500));
  await stall.buy(buyer,lot);
  assert.equal(buyer.getInventory().getAmount(COINS),150);
  assert.equal(buyer.getInventory().getAmount(arrows),12);
  assert.equal(bank.get(0)[0].amount,350);
  assert.equal(stall.current().listings[0],null);
  assert.equal(layer.sceneryLayout.displayItems[0].items.length,5);
  assert.throws(()=>stall.buy(buyer,lot),/listing has changed/);
});

test('market stall rejects restricted items, out-of-range access and invalid payment without moving anything',async t=>{
  const stall=stallFixture(t),alice=stall.players.get('alice'),buyer=stall.players.get('marketbuyer');
  const {Item,ItemIdentifiers:{COINS},CacheDefinitions,Location}=ctx.core;
  const logs=CacheDefinitions.getObjId('logs'),arrows=CacheDefinitions.getObjId('bronze_arrow');
  alice.getInventory().setItem(0,new Item(logs,1,{preset:true}));
  alice.getInventory().setItem(1,new Item(CacheDefinitions.getObjId('osrs_bond'),1));
  alice.getInventory().setItem(2,new Item(logs,1));
  alice.getInventory().setItem(3,new Item(arrows,10));
  alice.getInventory().setItem(4,new Item(logs,1,{test:'state'}));
  assert.throws(()=>stall.list(alice,0,1,1),/no longer available/);
  assert.throws(()=>stall.list(alice,1,1,1),/no longer available/);
  assert.throws(()=>stall.list(alice,4,1,1),/no longer available/);
  for(const price of [0,-1,1.5,0x80000000,Infinity,NaN])assert.throws(()=>stall.list(alice,2,1,price),/valid quantity/);
  assert.throws(()=>stall.list(buyer,2,1,5),/homeowner/);
  await stall.list(alice,2,1,100);
  await stall.list(alice,3,10,200);
  const [lot,stack]=stall.current().listings,selected=stall.target(buyer);
  assert.throws(()=>stall.unlist(buyer,lot),/homeowner/);
  buyer.setLocation(new Location(3205,3414,1));
  assert.throws(()=>stall.buy(buyer,lot,selected),/Stand beside/);
  buyer.setLocation(new Location(3205,3414,0));buyer.setArea(null);
  assert.throws(()=>stall.buy(buyer,lot,selected),/Stand beside/);
  buyer.setArea(layer);
  buyer.setProfile('league');
  assert.throws(()=>stall.buy(buyer,lot),/different world profile/);
  buyer.setProfile('main');
  buyer.setAttribute('ironman:mode','standard');
  assert.throws(()=>stall.buy(buyer,lot),/Iron accounts/);
  buyer.setAttribute('ironman:mode','none');
  alice.setAttribute('ironman:mode','standard');
  assert.throws(()=>stall.buy(buyer,lot),/closed to sales/);
  alice.setAttribute('ironman:mode','none');
  buyer.getTrading().getContainer().setItem(0,new Item(COINS,10));
  await assert.rejects(stall.buy(buyer,lot),/Finish your current trade/);
  buyer.getTrading().getContainer().setItem(0,new Item(-1,0));
  await assert.rejects(stall.buy(buyer,lot),/100 coins/);
  buyer.getInventory().setItem(0,new Item(COINS,250,{preset:true}));
  await assert.rejects(stall.buy(buyer,lot),/100 coins/);
  buyer.getInventory().setItem(0,new Item(COINS,250));
  for(let slot=1;slot<28;slot++)buyer.getInventory().setItem(slot,new Item(logs,1));
  await assert.rejects(stall.buy(buyer,lot),/free inventory slot/);
  buyer.getInventory().setItem(1,new Item(arrows,0x7ffffffd));
  await assert.rejects(stall.buy(buyer,stack),/stack limit/);
  assert.equal(buyer.getInventory().getAmount(COINS),250);
  assert.equal(buyer.getInventory().getAmount(arrows),0x7ffffffd);
  assert.equal(ctx.store.get().operations.length,0);
  assert.equal(stall.current().listings[0].id,lot.id);
  await stall.unlist(alice,lot);
  assert.equal(alice.getInventory().getItems()[2].id,logs);
  assert.throws(()=>stall.buy(buyer,lot),/listing has changed/);
});

test('market stall serializes buyers and resumes a purchase from its durable receipt exactly once',async t=>{
  const stall=stallFixture(t),alice=stall.players.get('alice'),bob=stall.players.get('marketbuyer'),eve=stall.players.get('secondbuyer');
  const {Item,ItemIdentifiers:{COINS},CacheDefinitions}=ctx.core;
  const logs=CacheDefinitions.getObjId('logs');
  alice.getInventory().setItem(0,new Item(logs,1));
  bob.getInventory().setItem(0,new Item(COINS,400));
  eve.getInventory().setItem(0,new Item(COINS,400));
  await stall.list(alice,0,1,300);
  const listing=stall.current().listings[0];
  let commits=0;
  const storeCommit=ctx.store.commit;
  t.mock.method(ctx.store,'commit',change=>{
    if(++commits===2)throw new Error('simulated stall registry failure');
    return storeCommit(change);
  });
  const purchase=stall.buy(bob,listing);
  assert.throws(()=>stall.buy(eve,listing),/still in progress/);
  await assert.rejects(purchase,/simulated stall registry failure/);
  const op=ctx.store.get().operations[0];
  assert.equal(op.status,'pending');
  assert.equal(stall.current().listings[0].id,listing.id);
  const Stall=require('../server/ghosthousing/Stall.GhostHousing');
  const durable=stall.saved.get('marketbuyer');
  const reconnected=realPlayer('marketbuyer');
  reconnected.getInventory().setItems(durable.inventory);
  reconnected.setAttribute('ghosthousing:deliveries',durable.receipts);
  stall.players.set('marketbuyer',reconnected);
  ctx.store=openStore(path.join(temporary,'state.json'));
  await Stall.resume(op);
  await Stall.resume(op);
  assert.equal(reconnected.getInventory().getAmount(COINS),100);
  assert.equal(reconnected.getInventory().getAmount(logs),1);
  assert.equal(eve.getInventory().getAmount(COINS),400);
  assert.equal(eve.getInventory().getAmount(logs),0);
  assert.equal(alice.getBank(0).getAmount(COINS),300);
  assert.equal(ctx.store.get().operations.length,0);
});

test('market stall never exposes goods when the buyer checkpoint fails',async t=>{
  const stall=stallFixture(t),alice=stall.players.get('alice'),bob=stall.players.get('marketbuyer');
  const {Item,ItemIdentifiers:{COINS,LOGS}}=ctx.core;
  alice.getInventory().setItem(0,new Item(LOGS,1));
  bob.getInventory().setItem(0,new Item(COINS,400));
  await stall.list(alice,0,1,300);
  const lot=stall.current().listings[0];
  const checkpoint=stall.backend.checkpoint;
  stall.backend.checkpoint=()=>{throw new Error('cannot commit checkpoint');};
  await assert.rejects(stall.buy(bob,lot),/cannot commit checkpoint/);
  assert.equal(bob.getInventory().getAmount(COINS),400);
  assert.equal(bob.getInventory().getAmount(LOGS),0);
  assert.equal(stall.current().listings[0].id,lot.id);
  assert.equal(ctx.store.get().deliveries.length,0);
  stall.backend.checkpoint=checkpoint;
  await require('../server/ghosthousing/Stall.GhostHousing').resume(ctx.store.get().operations[0]);
  assert.equal(bob.getInventory().getAmount(COINS),100);
  assert.equal(bob.getInventory().getAmount(LOGS),1);
  assert.equal(alice.getBank(0).getAmount(COINS),300);
});

test('market stall protects stock during packing and returns it separately on disown',async t=>{
  const stall=stallFixture(t),alice=stall.players.get('alice'),bob=stall.players.get('marketbuyer');
  const {Item,ItemIdentifiers:{COINS,LOGS,LOGS_2}}=ctx.core;
  alice.getInventory().setItem(0,new Item(LOGS,1));
  alice.getInventory().setItem(1,new Item(LOGS_2,7));
  alice.getBank(0).adds(COINS,0x7fffffff);
  bob.getInventory().setItem(0,new Item(COINS,50));
  await stall.list(alice,0,1,50);
  await stall.list(alice,1,7,500);
  Building.setBuildMode(alice,true,false);
  assert.throws(()=>Building.manipulate(alice,stall.record.id,'remove'),/Withdraw the stall/);
  await stall.buy(bob,stall.current().listings[0]);
  assert.equal(bob.getInventory().getAmount(COINS),0);
  assert.equal(bob.getInventory().getAmount(LOGS),1);
  assert.equal(alice.getBank(0).getAmount(COINS),0x7fffffff);
  assert.equal(ctx.store.get().deliveries.filter(row=>row.kind==='stall-proceeds').length,1);
  await require('../server/ghosthousing/Ownership.GhostHousing').release(alice,property);
  assert.equal(alice.getBank(0).getAmount(LOGS),7);
  assert.equal(alice.getBank(0).getAmount(LOGS_2),0);
  const furniture=ctx.store.get().furnitureItemIds[stall.record.key];
  assert.equal(alice.getBank(0).getAmount(furniture),1);
  assert.equal(ctx.store.get().homes[property.id],undefined);
  assert.equal(ctx.store.get().deliveries.length,1);
  alice.getBank(0).getItems().find(item=>item.id===COINS).amount-=100;
  await require('../server/ghosthousing/Delivery.GhostHousing').deliver('alice','main');
  assert.equal(alice.getBank(0).getAmount(COINS),0x7fffffff-50);
  assert.equal(ctx.store.get().deliveries.length,0);
});

test('market stall conserves stock and coins when sixteen buyers confirm every quote',async t=>{
  const names=Array.from({length:16},(_,i)=>"racebuyer"+i);
  const stall=stallFixture(t,["alice",...names]),alice=stall.players.get("alice");
  const buyers=names.map(name=>stall.players.get(name));
  const {Item,ItemIdentifiers:{COINS,BRONZE_ARROW}}=ctx.core;
  const rounds=24,quantity=3,price=83,budget=1_000;
  alice.getInventory().setItem(0,new Item(BRONZE_ARROW,rounds*quantity));
  for(const buyer of buyers)buyer.getInventory().setItem(0,new Item(COINS,budget));

  for(let round=0;round<rounds;round++){
    await stall.list(alice,0,quantity,price);
    const listing=stall.current().listings[0];
    const order=buyers.map((_,i)=>buyers[(round+i)%buyers.length]);
    const replies=await Promise.allSettled(order.map(async buyer=>stall.buy(buyer,listing)));
    assert.equal(replies.filter(reply=>reply.status==="fulfilled").length,1);
    for(const reply of replies)if(reply.status==="rejected")assert.match(reply.reason.message,/still in progress|listing has changed/);
    assert.equal(stall.current().listings[0],null);
    assert.equal(ctx.store.get().operations.length,0);
    assert.equal(ctx.store.get().deliveries.length,0);
  }
  assert.equal(alice.getInventory().getAmount(BRONZE_ARROW),0);
  assert.equal(buyers.reduce((sum,buyer)=>sum+buyer.getInventory().getAmount(BRONZE_ARROW),0),rounds*quantity);
  const sellerCoins=alice.getBank(0).getAmount(COINS);
  assert.equal(sellerCoins,rounds*price);
  assert.equal(sellerCoins+buyers.reduce((sum,buyer)=>sum+buyer.getInventory().getAmount(COINS),0),buyers.length*budget);
  for(const buyer of buyers)assert.equal(buyer.getInventory().getAmount(COINS),
    budget-buyer.getInventory().getAmount(BRONZE_ARROW)/quantity*price);
});

test('market stall stock moves exactly once when withdrawal or disown overlaps a purchase',async t=>{
  const stall=stallFixture(t),alice=stall.players.get("alice"),bob=stall.players.get("marketbuyer");
  const Ownership=require('../server/ghosthousing/Ownership.GhostHousing');
  const {Item,ItemIdentifiers:{COINS,BRONZE_ARROW}}=ctx.core;
  alice.getInventory().setItem(0,new Item(BRONZE_ARROW,12));
  bob.getInventory().setItem(0,new Item(COINS,300));

  await stall.list(alice,0,4,60);
  const withdrawn=stall.current().listings[0];
  const withdrawal=stall.unlist(alice,withdrawn);
  assert.throws(()=>stall.buy(bob,withdrawn),/still in progress/);
  await withdrawal;
  assert.equal(alice.getInventory().getAmount(BRONZE_ARROW),12);
  assert.equal(bob.getInventory().getAmount(COINS),300);

  await stall.list(alice,0,5,70);
  const bought=stall.current().listings[0];
  const purchase=stall.buy(bob,bought);
  assert.throws(()=>stall.unlist(alice,bought),/still in progress/);
  await assert.rejects(Ownership.release(alice,property),/ownership is being updated/);
  await purchase;
  assert.throws(()=>stall.unlist(alice,bought),/listing has changed/);

  await stall.list(alice,0,7,100);
  const returned=stall.current().listings[0],visitor=stall.target(bob);
  await Ownership.release(alice,property);
  assert.throws(()=>stall.buy(bob,returned,visitor),/Stand beside|listing has changed/);
  assert.equal(alice.getInventory().getAmount(BRONZE_ARROW),0);
  assert.equal(alice.getBank(0).getAmount(BRONZE_ARROW),7);
  assert.equal(bob.getInventory().getAmount(BRONZE_ARROW),5);
  assert.equal(alice.getBank(0).getAmount(COINS),70);
  assert.equal(bob.getInventory().getAmount(COINS),230);
});

test('market stall seller payout is recovered once if delivery acknowledgement fails',async t=>{
  const stall=stallFixture(t),alice=stall.players.get("alice"),bob=stall.players.get("marketbuyer");
  const Delivery=require('../server/ghosthousing/Delivery.GhostHousing');
  const {Item,ItemIdentifiers:{COINS,BRONZE_ARROW}}=ctx.core;
  alice.getInventory().setItem(0,new Item(BRONZE_ARROW,1));
  bob.getInventory().setItem(0,new Item(COINS,300));
  await stall.list(alice,0,1,190);
  const commit=ctx.store.commit;
  let interrupted=false;
  t.mock.method(ctx.store,"commit",change=>{
    if(!interrupted&&ctx.store.get().deliveries.length===1&&alice.getBank(0).getAmount(COINS)===190){
      interrupted=true;
      throw new Error("simulated payout acknowledgement failure");
    }
    return commit(change);
  });
  await stall.buy(bob,stall.current().listings[0]);
  assert.equal(interrupted,true);
  assert.equal(ctx.store.get().deliveries.length,1);
  const saved=stall.saved.get("alice"),restored=realPlayer("alice");
  restored.getInventory().setItems(saved.inventory);
  for(const [index,items] of saved.banks)restored.getBank(index).setItems(items);
  restored.setAttribute(Delivery.RECEIPTS,saved.receipts);
  stall.players.set("alice",restored);
  ctx.store=openStore(path.join(temporary,"state.json"));
  await Promise.all([Delivery.deliver("alice"),Delivery.deliver("alice")]);
  await Delivery.deliver("alice");
  assert.equal(restored.getBank(0).getAmount(COINS),190);
  assert.equal(bob.getInventory().getAmount(COINS),110);
  assert.equal(bob.getInventory().getAmount(BRONZE_ARROW),1);
  assert.equal(ctx.store.get().deliveries.length,0);
});

test('market stall refuses a second character on the seller account',async t=>{
  const stall=stallFixture(t),alice=stall.players.get("alice"),alt=stall.players.get("marketbuyer");
  const {Item,Accounts,ItemIdentifiers:{COINS,BRONZE_ARROW}}=ctx.core;
  alice.getInventory().setItem(0,new Item(BRONZE_ARROW,1));
  alt.getInventory().setItem(0,new Item(COINS,300));
  await stall.list(alice,0,1,190);
  const bank=new Map([[0,[]]]);
  stall.offline.set("alice",{attributes:{},getBanks:()=>bank,getInventory:()=>[]});
  stall.players.delete("alice");
  t.mock.method(Accounts,"accountOf",name=>["marketbuyer","alice"].includes(name)?"alice":undefined);
  await assert.rejects(async()=>stall.buy(alt,stall.current().listings[0]),/own market stall/);
  assert.equal(alt.getInventory().getAmount(COINS),300);
  assert.equal(alt.getInventory().getAmount(BRONZE_ARROW),0);
  assert.equal(stall.current().listings[0].quantity,1);
  assert.deepEqual(bank.get(0),[]);
});

test('market stall journal stops writes if publishing the renamed file cannot be made durable',{skip:process.platform==="win32"},t=>{
  const file=path.join(temporary,"journal-sync.json");
  const store=openStore(file);
  store.commit(state=>state.properties.push({id:"initial"}));
  const fsync=fs.fsyncSync;
  const failure=t.mock.method(fs,"fsyncSync",fd=>{
    if(fs.fstatSync(fd).isDirectory())throw new Error("directory sync failed");
    return fsync(fd);
  });
  assert.throws(()=>store.commit(state=>state.properties.push({id:"uncertain"})),/directory sync failed/);
  assert.deepEqual(store.get().properties,[{id:"initial"}]);
  failure.mock.restore();
  assert.throws(()=>store.commit(()=>assert.fail("writes must remain blocked")),/durability is uncertain/);
  const reopened=openStore(file);
  reopened.commit(state=>state.properties.push({id:"next"}));
  assert.deepEqual(reopened.get().properties.map(property=>property.id),["initial","uncertain","next"]);
});

test('every furniture recipe has a bankable placeable item and preserves its native contents',()=>{
  const Items=require('../server/ghosthousing/FurnitureItems.GhostHousing');
  for(const recipe of ctx.catalogue){
    const packed=Items.pack({id:'packed',key:recipe.key,native:[{storage:{1234:2}}]});
    const item=new ctx.core.Item(packed.id,1,packed.meta);
    assert.ok(item.getDefinition().getName().endsWith('(furniture)'),recipe.key);
    assert.equal(Items.unpack(item).key,recipe.key);assert.deepEqual(Items.unpack(item).native,[{storage:{1234:2}}]);
    assert.equal(item.getDefinition().isTradeable(),false);
  }
  for(const dataset of ctx.core.CacheDefinitions.getCustomDefinitionDatasets())assert.ok(ctx.core.encodeContentData('server',[dataset]).length<65536);
});

test('an ordinary player cannot enable creative mode or forcibly take another home',async t=>{
  const Access=require('../server/ghosthousing/Ownership.GhostHousing'),Panels=require('../server/ghosthousing/Panels.GhostHousing');
  const player=realPlayer('stranger');assert.throws(()=>Panels.creative(player),/Administrator/);
  await assert.rejects(()=>Access.release(player,property,null,true),/permission/);
  const admin=realPlayer('housingadmin',2);Panels.creative(admin);assert.equal(ctx.creative.has(admin),true);Panels.creative(admin);assert.equal(ctx.creative.has(admin),false);
});

test('resale charges half the buy value and returns all furniture and storage',async t=>{
  const Access=require('../server/ghosthousing/Ownership.GhostHousing');
  const alice=realPlayer('alice'),bob=realPlayer('bob');bob.setLocation(new ctx.core.Location(...property.doors[0].outside));
  const {backend}=backendFixture(t,new Map([['alice',alice],['bob',bob]]));
  const old=structuredClone(ctx.store.get());t.after(()=>{ctx.store.commit(state=>Object.assign(state,old));layer.rebuild();});
  const recipe=ctx.catalogue.find(row=>row.key==='CRUDE_WOODEN_CHAIR');
  ctx.store.commit(state=>{state.operations=[];state.deliveries=[];state.homes[property.id]={owner:'alice',ownerName:'Alice',profile:'main',originalPrice:75000,forSale:true,furniture:[{id:'sale-chair',key:recipe.key,name:recipe.name,x:3206,y:3418,plane:0,rotation:0,locs:Building.layout(recipe),native:[{storage:{1234:3}}]}]};});layer.rebuild();
  layer.save.tipJar={coins:150,platinum:0};t.after(()=>delete layer.save.tipJar);
  alice.setLocation(new ctx.core.Location(3207,3417,0));ctx.core.World.getPlayers().add(alice);layer.enter(alice);ctx.views.set(alice,new Set([property.id]));
  t.after(()=>{if(alice.getPrivateArea()===layer)layer.leave(alice,false);ctx.core.World.getPlayers().remove(alice);ctx.views.delete(alice);});
  backend.flush=async()=>assert.notEqual(alice.getPrivateArea(),layer,'native storage prompts must be closed before the purchase waits for a save');
  bob.getInventory().add(new ctx.core.Item(ctx.core.ItemIdentifiers.COINS,80000),false);
  assert.equal(Access.quote(property),50000,'the actual buy value is 100,000 even though Alice previously paid 75,000');
  await Access.buy(bob,property);
  const home=ctx.store.get().homes[property.id];assert.equal(home.owner,'bob');assert.equal(home.originalPrice,50000);assert.equal(home.furniture.length,0);
  assert.equal(bob.getInventory().getAmount(ctx.core.ItemIdentifiers.COINS),30000);
  assert.equal(alice.getBank(0).getAmount(ctx.core.ItemIdentifiers.COINS),50150);
  assert.equal(layer.save.tipJar,undefined,'a new owner must not inherit the paid-out tip jar');
  const packed=alice.getBank(0).getItems().find(item=>item.getMetaValue('ghosthousing:furniture'));assert.ok(packed);assert.deepEqual(packed.getMetaValue('ghosthousing:furniture').native[0].storage,{1234:3});
  const operation=ctx.store.get().operations.at(-1);await Access.resume(operation);
  assert.equal(bob.getInventory().getAmount(ctx.core.ItemIdentifiers.COINS),30000,'recovery never charges twice');
  assert.equal(alice.getBank(0).getAmount(ctx.core.ItemIdentifiers.COINS),50150,'recovery never pays twice');
});

test('disown sends furniture to an offline owner, and delivery receipts prevent duplicate bank items',async t=>{
  const Access=require('../server/ghosthousing/Ownership.GhostHousing'),Delivery=require('../server/ghosthousing/Delivery.GhostHousing');
  const admin=realPlayer('admin',2),{offline}=backendFixture(t,new Map([['admin',admin]]));
  const banks=new Map([[0,[]]]),save={attributes:{},getBanks:()=>banks,getInventory:()=>[]};offline.set('alice',save);offline.set('newowner',{attributes:{},getBanks:()=>new Map([[0,[]]]),getInventory:()=>[]});
  const old=structuredClone(ctx.store.get());t.after(()=>{ctx.store.commit(state=>Object.assign(state,old));layer.rebuild();});
  const recipe=ctx.catalogue.find(row=>row.key==='CRUDE_WOODEN_CHAIR');
  ctx.store.commit(state=>{state.operations=[];state.deliveries=[];state.homes[property.id]={owner:'alice',ownerName:'Alice',profile:'main',originalPrice:100000,furniture:[{id:'transfer-chair',key:recipe.key,name:recipe.name,x:3206,y:3418,plane:0,rotation:0,locs:Building.layout(recipe)}]};});layer.rebuild();
  await Access.release(admin,property,'newowner',true);assert.equal(ctx.store.get().homes[property.id].owner,'newowner');assert.equal(banks.get(0).filter(item=>item.id>=0).length,1);
  const receipt=save.attributes[Delivery.RECEIPTS][0];ctx.store.commit(state=>state.deliveries.push({id:receipt,owner:'alice',profile:'main',item:{id:recipe.furnitureItemId,amount:1}}));
  await Delivery.deliver('alice','main');assert.equal(banks.get(0).filter(item=>item.id>=0).length,1);
  await Access.release(admin,property,null,true);assert.equal(ctx.store.get().homes[property.id],undefined);
});

test('all exterior doors are discovered and commands route to the nearest entrance',t=>{
  const core=ctx.core,door=core.MapObjects.get(11775,new core.Location(3209,3415,0),null);
  const extra=new core.GameObject(11775,new core.Location(3207,3411,0),0,3,null);core.ObjectManager.register(extra,true);
  t.after(()=>core.ObjectManager.deregister(extra,true));
  const found=Properties.discover(core,door,'Multi-door example',50000);
  assert.ok(found.doors.some(row=>row.at[0]===3207&&row.at[1]===3411));
});

test('disowning while inside returns furniture and the property’s jar, prize and treasure coins',async t=>{
  const Access=require('../server/ghosthousing/Ownership.GhostHousing');
  const alice=realPlayer('alice');backendFixture(t,new Map([['alice',alice]]));
  const old=structuredClone(ctx.store.get());
  t.after(()=>{if(alice.getPrivateArea()===layer)layer.leave(alice,false);ctx.core.World.getPlayers().remove(alice);ctx.views.delete(alice);ctx.store.commit(state=>Object.assign(state,old));require('../server/ghosthousing/Construction.GhostHousing').reset(layer);layer.rebuild();});
  const recipe=ctx.catalogue.find(row=>row.key==='CRUDE_WOODEN_CHAIR');
  ctx.store.commit(state=>state.homes[property.id]={owner:'alice',ownerName:'Alice',profile:'main',originalPrice:100000,furniture:[{id:'inside-disown',key:recipe.key,name:recipe.name,x:3206,y:3418,plane:0,rotation:0,locs:Building.layout(recipe)}]});layer.rebuild();
  alice.setLocation(new ctx.core.Location(3207,3417,0));ctx.core.World.getPlayers().add(alice);layer.enter(alice);ctx.views.set(alice,new Set([property.id]));layer.save.tipJar={coins:5,platinum:0};layer.save.prize=50;layer.save.treasure={coins:500};
  await Access.release(alice,property);
  assert.equal(ctx.store.get().homes[property.id],undefined);assert.notEqual(alice.getPrivateArea(),layer);
  assert.ok(alice.getLocation().equals(new ctx.core.Location(...property.doors[0].outside)));
  assert.equal(alice.getBank(0).getAmount(recipe.furnitureItemId),1);assert.equal(alice.getBank(0).getAmount(ctx.core.ItemIdentifiers.COINS),555);
  assert.doesNotThrow(()=>layer.saveConstruction(),'a late native save cannot write into a revoked home');
});

test('a full bank keeps a durable furniture return pending until space is available',async t=>{
  const Delivery=require('../server/ghosthousing/Delivery.GhostHousing');
  const {offline}=backendFixture(t,new Map());
  const banks=new Map([[0,Array.from({length:ctx.core.Bank.MAX_SLOTS},()=>new ctx.core.Item(1,1))]]),save={attributes:{},getBanks:()=>banks,getInventory:()=>[]};offline.set('fullbank',save);
  const old=structuredClone(ctx.store.get());t.after(()=>ctx.store.commit(state=>Object.assign(state,old)));
  const itemId=ctx.catalogue[0].furnitureItemId;
  ctx.store.commit(state=>state.deliveries=[{id:'full-bank-return',owner:'fullbank',profile:'main',item:{id:itemId,amount:1}}]);
  await Delivery.deliver('fullbank','main');assert.equal(ctx.store.get().deliveries.length,1);assert.equal(save.attributes[Delivery.RECEIPTS],undefined);
  banks.get(0)[0]=new ctx.core.Item(-1,0);await Delivery.deliver('fullbank','main');
  assert.equal(ctx.store.get().deliveries.length,0);assert.equal(banks.get(0)[0].id,itemId);
});

test('a failed player save keeps the purchase pending and recovery charges only once',async t=>{
  const Access=require('../server/ghosthousing/Ownership.GhostHousing');
  const buyer=realPlayer('retrybuyer');buyer.setLocation(new ctx.core.Location(...property.doors[0].outside));
  const {backend}=backendFixture(t,new Map([['retrybuyer',buyer]]));
  const old=structuredClone(ctx.store.get());t.after(()=>{ctx.store.commit(state=>Object.assign(state,old));layer.rebuild();});
  ctx.store.commit(state=>{delete state.homes[property.id];state.operations=[];});layer.rebuild();
  buyer.getInventory().add(new ctx.core.Item(ctx.core.ItemIdentifiers.COINS,property.price+100),false);
  let failed=false;backend.flush=async()=>{if(!failed){failed=true;throw new Error('simulated disk failure');}};
  await assert.rejects(()=>Access.buy(buyer,property),/simulated disk failure/);
  const operation=ctx.store.get().operations.at(-1);
  assert.equal(operation.status,'pending');assert.equal(ctx.store.get().homes[property.id],undefined);
  assert.throws(()=>Access.assertAvailable(property),/being updated/);
  await Access.resume(operation);
  assert.equal(buyer.getInventory().getAmount(ctx.core.ItemIdentifiers.COINS),100);
  assert.equal(ctx.store.get().homes[property.id].owner,'retrybuyer');
  assert.equal(ctx.store.get().operations.at(-1).status,'complete');
});

test('a packed furniture item is consumed once and its saved configuration survives placement and recovery',async t=>{
  const Access=require('../server/ghosthousing/Ownership.GhostHousing'),Items=require('../server/ghosthousing/FurnitureItems.GhostHousing');
  const alice=realPlayer('alice');backendFixture(t,new Map([['alice',alice]]));
  const old=structuredClone(ctx.store.get());t.after(()=>{layer.leave(alice,false);ctx.views.delete(alice);ctx.store.commit(state=>Object.assign(state,old));layer.rebuild();});
  ctx.store.commit(state=>{state.operations=[];state.homes[property.id]={owner:'alice',ownerName:'Alice',profile:'main',furniture:[]};});layer.rebuild();
  alice.setLocation(new ctx.core.Location(3207,3417,0));layer.enter(alice);ctx.views.set(alice,new Set([property.id]));
  const recipe=ctx.catalogue.find(row=>row.key==='CRUDE_WOODEN_CHAIR'),row=Items.pack({key:recipe.key,native:[{storage:{1234:2}}]});
  const item=new ctx.core.Item(row.id,1,row.meta);alice.getInventory().add(item,false);
  const carried=alice.getInventory().getItems().find(held=>held.id===row.id);Building.selectPacked(alice,carried,Items.unpack(carried));
  await Building.place(alice,3206,3418,0);assert.equal(alice.getInventory().getAmount(row.id),0);
  const placed=ctx.store.get().homes[property.id].furniture;assert.equal(placed.length,1);assert.deepEqual(placed[0].native[0].storage,{1234:2});
  await Access.resumePacked(ctx.store.get().operations.at(-1));assert.equal(ctx.store.get().homes[property.id].furniture.length,1);
});

test('removing furniture returns one reusable item with its native state, including with a full inventory',async t=>{
  const Items=require('../server/ghosthousing/FurnitureItems.GhostHousing');
  const player=realPlayer('alice');
  backendFixture(t,new Map([['alice',player]]));
  const old=structuredClone(ctx.store.get());
  t.after(()=>{
    layer.leave(player,false);ctx.views.delete(player);ctx.buildMode.delete(player);
    ctx.store.commit(state=>Object.assign(state,old));layer.rebuild();
  });
  const recipe=ctx.catalogue.find(row=>row.key==='CRUDE_WOODEN_CHAIR');
  const make=(id,x)=>({id,key:recipe.key,name:recipe.name,x,y:3418,plane:0,rotation:0,locs:Building.layout(recipe)});
  ctx.store.commit(state=>{
    state.homes[property.id]={owner:'alice',ownerName:'Alice',profile:'main',furniture:[make('one',3206),make('two',3207)]};
    state.deliveries=[];
  });
  layer.rebuild();
  player.setLocation(new ctx.core.Location(3207,3417,0));layer.enter(player);
  Building.setBuildMode(player,true);
  const first=layer.built.get('one:0');
  const saved=layer.nativeFurniture.get('one:0').furniture;
  saved.displayObjectId=first.getId();
  const prompt=t.mock.method(ctx.api,'sendMultiChatboxPrompt',()=>{});
  PM.emitObjectInteraction({player,object:first,objectId:first.getId(),clickType:5,location:first.getLocation(),handled:false});
  assert.match(prompt.mock.calls[0].arguments[1],/pack/i,'the cache Remove option uses the same recovery path');
  await Building.manipulate(player,'one','remove');
  const packed=player.getInventory().getItems().find(item=>item.id===recipe.furnitureItemId);
  assert.equal(Items.unpack(packed).native[0].displayObjectId,first.getId());
  assert.throws(()=>Building.manipulate(player,'one','remove'),/changed/);

  const inventory=player.getInventory();
  for(let slot=0;slot<inventory.capacity();slot++)if(inventory.getItems()[slot].id<0)inventory.setItem(slot,new ctx.core.Item(ctx.core.ItemIdentifiers.HAMMER,1));
  await Building.manipulate(player,'two','remove');
  assert.equal(player.getBank(0).getAmount(recipe.furnitureItemId),1);
  assert.equal(ctx.store.get().deliveries.length,0);
  assert.deepEqual(ctx.store.get().homes[property.id].furniture,[]);
});

test('creative building bypasses requirements and never awards experience, while ordinary building still refuses',t=>{
  const player=realPlayer('alice',2),old=structuredClone(ctx.store.get());
  t.after(()=>{layer.leave(player,false);ctx.views.delete(player);ctx.creative.delete(player);ctx.store.commit(state=>Object.assign(state,old));layer.rebuild();});
  ctx.store.commit(state=>state.homes[property.id]={owner:'alice',ownerName:'Alice',profile:'main',furniture:[]});layer.rebuild();
  player.setLocation(new ctx.core.Location(3207,3417,0));layer.enter(player);ctx.views.set(player,new Set([property.id]));
  Building.select(player,'CRUDE_WOODEN_CHAIR');Building.place(player,3206,3418,0);assert.equal(ctx.store.get().homes[property.id].furniture.length,0);
  const xp=player.getSkillManager().getExperience(ctx.core.Skill.CONSTRUCTION);ctx.creative.add(player);
  Building.place(player,3206,3418,0);assert.equal(ctx.store.get().homes[property.id].furniture.length,1);assert.equal(player.getSkillManager().getExperience(ctx.core.Skill.CONSTRUCTION),xp);
});

test('the house options button opens a two-tab shell and author previews require administrator rank',t=>{
  const Panels=require('../server/ghosthousing/Panels.GhostHousing'),Author=require('../server/ghosthousing/Authoring.GhostHousing');
  const player=realPlayer('tabs'),sent=[];t.mock.method(player.getPacketSender(),'sendSubInterface',(target,group)=>{sent.push([target,group]);return player.getPacketSender();});
  const tabs=[];t.mock.method(player.getPacketSender(),'sendTab',tab=>{tabs.push(tab);return player.getPacketSender();});
  ctx.api.emitCustomEvent('construction:options-open',{player,handled:false});
  assert.ok(sent.some(row=>row[1]===Panels.SIDE));assert.ok(sent.some(row=>row[1]===ctx.core.CacheDefinitions.getInterfaceId('poh_options')));
  assert.deepEqual(tabs,[11],'opening housing options activates the Settings sidebar');
  assert.throws(()=>Author.preview(player),/Administrator/);
  const admin=realPlayer('author',2),definition=structuredClone(require('../server/ghosthousing/data/properties.json')[0]);
  definition.id='preview-only';definition.floors=definition.floors.map(f=>({...f,rows:f.rows.map(([y,a,b])=>[y+200,a,b])}));definition.doors=definition.doors.map(d=>Object.fromEntries(Object.entries(d).map(([key,tile])=>[key,[tile[0],tile[1]+200,tile[2]]])));
  Author.stage(admin,definition);const draft=ctx.drafts.get(admin);assert.equal(draft.stage,'review');assert.equal(draft.definition.valuation.tiles,101);assert.equal(ctx.properties.has('preview-only'),false);ctx.drafts.delete(admin);
});

test('vanilla POH options inside a world home use the saved POH and cannot operate its housing layer',t=>{
  const House=fromTsps('./plugins/skills/construction/House.Construction'),Panels=require('../server/ghosthousing/Panels.GhostHousing');
  const player=realPlayer('alice'),strings=[];layer.enter(player);
  t.after(()=>{Panels.close(player);layer.leave(player,false);});
  t.mock.method(player.getPacketSender(),'sendString',(text,id)=>{strings.push([id,text]);return player.getPacketSender();});
  Panels.open({player,tab:'vanilla'});
  assert.doesNotThrow(()=>House.syncHouseOptions(player));
  const group=ctx.core.CacheDefinitions.getInterfaceId('poh_options');
  assert.ok(strings.some(([id,text])=>id===(group<<16|23)&&/^Number of rooms:/.test(text)));
  for(const childId of [5,6,20,21,22])PM.emitInterfaceActionClick({player,groupId:group,childId,buttonId:group<<16|childId,action:1});
  assert.equal(player.getPrivateArea(),layer,'vanilla controls do not leave or rebuild a world home');
  assert.equal(layer.buildingMode,false);
});

test('sale previews use a responsive native frame and never grant authoring permissions',()=>{
  const Preview=require('../server/ghosthousing/Preview.GhostHousing');
  const definition=Preview.definition(),root=definition.widgets.find(w=>w.fileId===0);
  assert.equal(root.widthMode,1);assert.equal(root.heightMode,1);assert.ok(root.maxWidth>=494);
  const floor=definition.widgets.find(w=>w.fileId===101);
  assert.deepEqual(floor.actions,['Floor 0']);assert.equal(floor.fontId,495);assert.equal(floor.textShadowed,true);
  const visitor=realPlayer('viewer');Preview.sale(visitor,property);
  const view=ctx.previews.get(visitor);assert.equal(view.readOnly,true);assert.ok(view.shell.length);
  const climbs=view.shell.filter(([id,,,,,,,,w])=>w>0&&/ladder/i.test(ctx.core.ObjectDefinition.forId(id).getName()));
  assert.deepEqual([...new Set(climbs.map(row=>row[3]))].sort(),[0,1],'both ends of the ladder are highlighted');
  assert.equal(view.definition.price,property.price,'the owned-property viewer shows the buy value');
  Preview.floor(visitor,1);assert.equal(view.plane,1);
  assert.throws(()=>Preview.select(visitor,3205,3415,1),/authoring/);
  const before=structuredClone(ctx.store.get());
  Preview.click({player:visitor,groupId:Preview.GROUP,childId:36});assert.deepEqual(ctx.store.get(),before);
  Preview.closed({player:visitor,interfaceId:Preview.GROUP});assert.equal(ctx.previews.has(visitor),false);
});

test('saved cellar outlines gain only the real blocked-surface corner during upgrade',()=>{
  const entry=Properties.cacheObjectsAt(ctx.core,3234,3396,0).find(o=>/door/i.test(o.getDefinition().getName()));
  const current=Properties.discover(ctx.core,entry,'Cellar upgrade',50000),old=structuredClone(current);delete old.discoveryVersion;
  old.floors.find(f=>f.level===-1).rows=old.floors.find(f=>f.level===-1).rows.map(([y,a,b])=>[y,y===9802?a+1:a,b]);
  const upgraded=Properties.prepare(Properties.upgradeCellars(ctx.core,old));
  assert.ok(upgraded.tiles.has('3230,9802,0'));assert.equal(upgraded.tiles.has('3229,9802,0'),false);assert.deepEqual(upgraded.floors,current.floors);
});

test('homeclear removes the property and plaque durably and returns offline furniture',async t=>{
  const Runtime=require('../server/ghosthousing/Runtime.GhostHousing'),Access=require('../server/ghosthousing/Ownership.GhostHousing');
  const admin=realPlayer('clearadmin',2),{offline}=backendFixture(t,new Map([['clearadmin',admin]])),banks=new Map([[0,[]]]);
  offline.set('oldowner',{attributes:{},getBanks:()=>banks,getInventory:()=>[]});
  const old=structuredClone(ctx.store.get()),entry=Properties.cacheObjectsAt(ctx.core,3234,3396,0).find(o=>/door/i.test(o.getDefinition().getName()));
  const definition={...Properties.discover(ctx.core,entry,'Clear example',50000),id:'clear-example'};
  const p=Runtime.addProperty(definition),recipe=ctx.catalogue.find(r=>r.key==='CRUDE_WOODEN_CHAIR');
  t.after(()=>{if(ctx.properties.has(p.id))Runtime.unregisterProperty(p);ctx.store.commit(state=>Object.assign(state,old));});
  ctx.store.commit(state=>{state.properties.push(definition);state.homes[p.id]={owner:'oldowner',ownerName:'Oldowner',originalPrice:90000,furniture:[{id:'clear-chair',key:recipe.key,name:recipe.name,x:3230,y:3397,plane:0,rotation:0,locs:Building.layout(recipe)}]};});
  Runtime.updateSign(p);const sign=ctx.signs.get(p.id);require('../server/ghosthousing/Layer.GhostHousing').layerFor(p);
  await assert.rejects(()=>Access.erase(realPlayer('stranger'),p),/Administrator/);await Access.erase(admin,p);
  assert.equal(ctx.properties.has(p.id),false);assert.equal(ctx.layers.has(p.id),false);assert.equal(ctx.signs.has(p.id),false);assert.equal(ctx.signProperties.has(sign),false);
  assert.equal([...ctx.tileProperties.values()].includes(p),false);assert.equal([...ctx.doors.values()].some(row=>row.property===p),false);
  assert.equal(ctx.store.get().homes[p.id],undefined);assert.equal(ctx.store.get().properties.some(row=>row.id===p.id),false);assert.ok(ctx.store.get().removedProperties.includes(p.id));
  assert.ok(banks.get(0).some(item=>item.id===recipe.furnitureItemId));
});

test('a plaque starts inside the footprint and the gizmo can confirm it outside without a wall click',t=>{
  const Runtime=require('../server/ghosthousing/Runtime.GhostHousing'),Author=require('../server/ghosthousing/Authoring.GhostHousing');
  const old=structuredClone(ctx.store.get()),admin=realPlayer('plaqueadmin',2),entry=Properties.cacheObjectsAt(ctx.core,3234,3396,0).find(o=>/door/i.test(o.getDefinition().getName()));
  const definition={...Properties.discover(ctx.core,entry,'Plaque example',50000),id:'plaque-example'};
  t.after(()=>{const p=ctx.properties.get(definition.id);if(p)Runtime.unregisterProperty(p);ctx.drafts.delete(admin);ctx.store.commit(state=>Object.assign(state,old));});
  admin.setLocation(new ctx.core.Location(3233,3396,0));Author.stage(admin,definition);Author.addPriceModifier(admin,"+50% Fairy ring outside");Author.confirm(admin);
  const draft=ctx.drafts.get(admin);assert.equal(draft.stage,'plaque');assert.ok(Properties.prepare(definition).contains(new ctx.core.Location(...draft.definition.sign)));
  Author.plaque(admin,3235,3393,0,2);assert.equal(ctx.drafts.has(admin),false);assert.deepEqual(ctx.properties.get(definition.id).sign,[3235,3393,0]);assert.equal(ctx.properties.get(definition.id).signFace,2);
  assert.ok(ctx.store.get().properties.find(row=>row.id===definition.id).priceModifiers.some(row=>row.percent===50));
});

test('registering a home closes its existing internal doors and routes them through forced crossings',t=>{
  const Doors=require('../server/ghosthousing/Doors.GhostHousing'),entry=Properties.cacheObjectsAt(ctx.core,3234,3396,0).find(o=>/door/i.test(o.getDefinition().getName()));
  const p=Properties.prepare(Properties.discover(ctx.core,entry,'Door example',50000)),player=realPlayer('internaldoor');
  const door=Properties.cacheObjectsAt(ctx.core,3217,3399,1).find(o=>/door/i.test(o.getDefinition().getName()));
  const existing=new Map(ctx.doors);t.after(()=>{ctx.api.emitCustomEvent('door:close',{objects:[door]});ctx.doors.clear();for(const [k,v]of existing)ctx.doors.set(k,v);});
  player.setLocation(door.getLocation().transform(1,0));ctx.api.emitCustomEvent('door:open',{player,object:door});Doors.register(p);
  assert.ok(ctx.core.MapObjects.get(door.getId(),door.getLocation(),null));
  const found=ctx.doors.get(Properties.key(...Properties.at(door.getLocation())));assert.ok(found?.internal);assert.ok(found.door.internal);
});

test('a door that starts open in the cache can be closed without a runtime opening snapshot',t=>{
  const entry=Properties.cacheObjectsAt(ctx.core,3234,3396,0).find(o=>/door/i.test(o.getDefinition().getName())),p=Properties.prepare(Properties.discover(ctx.core,entry,'Cache door',50000));
  let opened;
  for(const tile of p.tiles){const [x,y,z]=tile.split(',').map(Number);for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const o of Properties.cacheObjectsAt(ctx.core,x+dx,y+dy,z)??[])if(o.getType()===0&&(o.getDefinition().getActions()??[]).some(a=>a==='Close'))opened=o;}
  assert.ok(opened,'the pub has an initially-open cache leaf');
  const expected=Properties.canonical(opened),existing=ctx.core.MapObjects.getType(expected.getLocation(),0,null);
  if(existing)ctx.core.ObjectManager.deregister(existing,true);
  ctx.core.ObjectManager.register(opened,true);
  t.after(()=>{const current=ctx.core.MapObjects.getType(expected.getLocation(),0,null);if(current)ctx.core.ObjectManager.deregister(current,true);if(existing)ctx.core.ObjectManager.register(existing,true);});
  const request={objects:[opened]};ctx.api.emitCustomEvent('door:close',request);
  const actual=ctx.core.MapObjects.getType(expected.getLocation(),0,null);assert.ok(request.changed);assert.equal(actual?.getId(),expected.getId());assert.equal(actual?.getFace(),expected.getFace());
});

test('owners get sale and disown actions while removal and ownership transfer require Admin',async()=>{
  const Panels=require('../server/ghosthousing/Panels.GhostHousing'),Access=require('../server/ghosthousing/Ownership.GhostHousing');
  const owner=realPlayer('alice'),guest=realPlayer('visitor'),admin=realPlayer('staff',2);
  const names=p=>Panels.propertyActions(p,property).map(action=>action.label);
  assert.ok(names(owner).includes('Put up for sale'));assert.ok(names(owner).includes('Disown home'));
  assert.equal(names(owner).some(label=>/Remove housing|transfer/i.test(label)),false);
  assert.equal(names(guest).some(label=>/sale|Disown|Remove|transfer/i.test(label)),false);
  assert.ok(names(admin).includes('Remove housing'));assert.ok(names(admin).includes('Admin: transfer'));
  await assert.rejects(()=>Access.release(owner,property,'otherowner',false),/Administrator/);
});

test('the floor list uses storey order and has no All floors action',t=>{
  const Preview=require('../server/ghosthousing/Preview.GhostHousing'),player=realPlayer('floororder'),positions=new Map();
  const entry=Properties.cacheObjectsAt(ctx.core,3234,3396,0).find(o=>/door/i.test(o.getDefinition().getName()));
  const p=Properties.prepare(Properties.discover(ctx.core,entry,'Logical floors',50000));
  t.mock.method(player.getPacketSender(),'sendInterfacePosition',(id,x,y)=>positions.set(id&65535,y));
  Preview.sale(player,p);t.after(()=>ctx.previews.delete(player));
  const basement=p.floors.findIndex(f=>f.level===-1),ground=p.floors.findIndex(f=>f.level===0),upper=p.floors.findIndex(f=>f.level===1);
  assert.ok(positions.get(100+basement*2)<positions.get(100+ground*2));assert.ok(positions.get(100+ground*2)<positions.get(100+upper*2));
  assert.equal(Preview.definition().widgets.some(w=>w.actions?.includes('All floors')),false);
});

test('an administrator names a new home before opening its preview',t=>{
  const Author=require('../server/ghosthousing/Authoring.GhostHousing');
  const player=realPlayer('namer',2);
  const definition=structuredClone(require('../server/ghosthousing/data/properties.json')[0]);
  definition.id='naming-test';
  definition.floors=definition.floors.map(f=>({...f,rows:f.rows.map(([y,a,b])=>[y+200,a,b])}));
  definition.doors=definition.doors.map(d=>Object.fromEntries(Object.entries(d).map(([key,tile])=>[key,[tile[0],tile[1]+200,tile[2]]])));
  t.after(()=>ctx.drafts.delete(player));
  const labels=[];
  t.mock.method(player.getPacketSender(),'sendEnterInputPrompt',label=>labels.push(label));
  Author.nameAndStage(player,definition);
  assert.deepEqual(labels,['Name this property']);
  player.getEnteredSyntaxAction().execute('<col=ff0000>Bad name');
  assert.equal(ctx.drafts.has(player),false);
  player.getEnteredSyntaxAction().execute("  The   Blue Moon  ");
  assert.equal(ctx.drafts.get(player).definition.name,'The Blue Moon');
});

test('a narrow room may be partitioned and its owner and guest can leave from any floor',t=>{
  const recipe=ctx.catalogue.find(row=>row.key==='CRUDE_WOODEN_CHAIR');
  const record={id:'partition',key:recipe.key,x:3206,y:3418,plane:0,rotation:0,locs:Building.layout(recipe),offset:[48,-16]};
  const floor={plane:0,rows:[[3418,3205,3207]]};
  const narrow={property:{id:property.id,floors:[floor]},protectedTiles:new Set(),getPlayers:()=>[]};
  assert.equal(Building.validate(narrow,record),true);
  assert.throws(()=>Building.validate(narrow,{...record,offset:[1,8]}),/eighths/);
  const Panels=require('../server/ghosthousing/Panels.GhostHousing');
  for(const name of ['alice','visitor']) {
    const player=realPlayer(name);
    player.setLocation(new ctx.core.Location(3205,3415,1));
    layer.enter(player);ctx.views.set(player,new Set([property.id]));
    if(name==='alice')Building.setBuildMode(player,true);
    else assert.throws(()=>Building.setBuildMode(player,true),/own home/);
    Panels.leaveHome(player);
    assert.equal(player.getPrivateArea(),null);
    assert.equal(View.selected(player,property),false);
    assert.equal(ctx.buildMode.has(player),false);
    assert.ok(property.doors.some(door=>player.getLocation().equals(new ctx.core.Location(...door.outside))));
  }
});

test('native state redraws preserve other furniture and keep a replacement in the same slot and facing',t=>{
  const old=structuredClone(ctx.store.get());t.after(()=>{ctx.store.commit(s=>Object.assign(s,old));layer.rebuild();});
  const bed=ctx.catalogue.find(row=>row.key==='WOODEN_BED'),chair=ctx.catalogue.find(row=>row.key==='CRUDE_WOODEN_CHAIR');
  ctx.store.commit(state=>state.homes[property.id].furniture=[
    {id:'swapped',key:bed.key,x:3206,y:3418,plane:0,rotation:1,offset:[16,32],locs:Building.layout(bed)},
    {id:'stable',key:chair.key,x:3204,y:3418,plane:0,rotation:0,locs:Building.layout(chair)},
  ]);layer.rebuild();
  const first=layer.built.get('swapped:0'),other=layer.built.get('stable:0');
  const native=layer.nativeFurniture.get('swapped:0').furniture;
  native.displayObjectId=first.getId()+1;
  const replace=t.mock.method(ctx.core.ObjectManager,'replaceInPlace');
  const remove=t.mock.method(ctx.core.ObjectManager,'deregister');
  layer.redrawFurniture();
  const swapped=layer.built.get('swapped:0');
  assert.equal(replace.mock.callCount(),1);
  assert.equal(remove.mock.calls.filter(call=>call.arguments[1]===true).length,0);
  assert.equal(swapped.getFace(),first.getFace());
  assert.deepEqual(swapped.getRenderOffset(),[16,32]);
  assert.equal(layer.built.get('stable:0'),other);
});

test('a world-home dummy keeps its placed facing and visual offset through attach and detach',t=>{
  const old=structuredClone(ctx.store.get());
  const player=realPlayer('alice');
  const dummyRecipe=ctx.catalogue.find(row=>row.key==='COMBAT_DUMMY');
  const chairRecipe=ctx.catalogue.find(row=>row.key==='CRUDE_WOODEN_CHAIR');
  ctx.store.commit(s=>s.homes[property.id].furniture=[
    {id:'dummy',key:dummyRecipe.key,x:3206,y:3418,plane:0,rotation:1,angle:130,offset:[32,-16],locs:Building.layout(dummyRecipe).map(loc=>({...loc,face:0}))},
    {id:'chair',key:chairRecipe.key,x:3204,y:3418,plane:0,rotation:0,locs:Building.layout(chairRecipe)},
  ]);
  layer.rebuild();
  const dummy=layer.built.get('dummy:0'),chair=layer.built.get('chair:0');
  const location=dummy.getLocation();
  player.setLocation(location.transform(1,0));layer.enter(player);
  ctx.views.set(player,new Set([property.id]));
  t.after(()=>{
    for(const npc of layer.furnitureActors.keys())ctx.api.emitCustomEvent('construction:external-detach-actor',{house:layer,npc});
    layer.furnitureActors.clear();
    layer.leave(player,false);ctx.views.delete(player);
    ctx.store.commit(s=>Object.assign(s,old));layer.rebuild();
  });
  const click={player,object:dummy,objectId:dummy.getId(),definition:dummy.getDefinition(),clickType:1,option:'Attach',
    location:{x:location.x,y:location.y,z:location.z},handled:false};
  assert.equal(PM.emitObjectInteraction(click),true);
  assert.equal(layer.built.has('dummy:0'),false);
  assert.equal(layer.built.get('chair:0'),chair);
  const [[npc,{object:source}]]=layer.furnitureActors;
  assert.equal(source,dummy);
  const direction=dummy.getType()===11?ctx.core.Direction.NORTH:ctx.core.Direction.NORTH_WEST;
  assert.equal(npc.getFace().getDirection(),direction);
  assert.ok(npc.getLocation().equals(location));
  const scene=t.mock.method(player.getPacketSender(),'sendContentData');
  const state=()=>{View.sendState(player);return scene.mock.calls.at(-1).arguments[1][0].rows[0];};
  assert.deepEqual(state().actors,[{index:npc.getIndex(),typeId:npc.getId(),locId:dummy.getId(),shape:dummy.getType(),at:[3206,3418,0],offset:[32,-16,-5]}]);
  assert.equal(layer.canAttack(player,npc),true);
  Building.setBuildMode(player,true);
  assert.throws(()=>Building.manipulate(player,'dummy','rotate'),/original state/);
  const detach={player,npc,clickType:3,option:'Detach',handled:false};
  assert.equal(PM.emitNpcInteraction(detach),true);
  const restored=layer.built.get('dummy:0');
  assert.equal(restored.getFace(),dummy.getFace());
  assert.deepEqual(restored.getRenderOffset(),[32,-16,40]);
  assert.equal(state().actors[0]?.index,npc.getIndex(),'keep the handoff while the client processes NPC removal');
});
