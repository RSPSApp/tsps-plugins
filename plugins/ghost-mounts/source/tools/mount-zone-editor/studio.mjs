import {createMountLibrary} from '/mount-library.mjs';
import {createCreatureBrowser} from '/creature-browser.mjs';
import {Viewport} from '/viewport.mjs';
import {boardingPlan} from '/mount-geometry.mjs';
import {flatShadowFaces,connectedShadowFaces,sameMountModels} from '/MountAppearance.mjs';
import {mountPreviewDuration,mountPreviewScene,JUMP_PREVIEW_HEIGHT} from '/mount-preview.mjs';
import {createMountPaint} from '/mount-paint.mjs';
import {createWhistleEditor} from '/whistle-editor.mjs';
const $=id=>document.getElementById(id);
const view=new Viewport($('view'),{select:selectSurface,faceOverlay:surfaceOverlay});
function surfaceOverlay({partId,faceId}){
    if(partId!=='mount')return null;
    const anchor=mode==='fly'?draft?.seatAnchor:
        ['grounded','ride','jump'].includes(mode)?draft?.groundSeatAnchor:undefined;
    if(faceId===anchor?.face)return {fill:'#6dcac855',stroke:'#6dcac8',lineWidth:2};
    if((isGround()||mode==='fly')&&draft?.shadowFaces?.includes(faceId)){
        return {fill:'#7eb9ef77',stroke:'#7eb9ef',lineWidth:1};
    }
    return null;
}
view.gizmo=false;view.outline=false;view.background='#303740';view.gridColour='#49535c';
let draft,flow,mode='fly',playing=true,origin=performance.now(),pausedAt=0,dirty=false,generation=0;
let flyClip,groundClip,jumpClip,digNpcClip,dirtClip,emergeClip,groundIdleClip,poseClip,climbClip,walkClip,settleClip,idleClip,needsFit=true,lastDraw=0;
let picking=null,seatRequest=0,formRequest=0,showRequest=0,transitionRequest=0,jumpRequest=0;
let displayedFrame=0,displayedMode,jumpSampling=false;
let separateScales=false;
const clips=new Map(),names=new Map(),choiceRequests=new Map();
const status=text=>{$('status').textContent=text;};
const preset=()=>draft;
const isGround=()=>preset()?.movement==='ground';
const ridingMode=()=>isGround()?'ride':'fly';
const groundSeatFields={groundRiderX:'riderX',groundRiderY:'riderY',groundRiderZ:'riderZ'};
function clearGroundSeat(m){for(const key of Object.keys(groundSeatFields))delete m[key];}
const hasBurrow=()=>isGround()&&preset().whistle?.travelStyle==='burrow';
function syncBurrowModes(){
    for(const button of document.querySelectorAll('[data-burrow-only]'))button.hidden=!hasBurrow();
    if(!hasBurrow()&&(mode==='burrow'||mode==='emerge'))setPreview('fly');
}
const setPreview=mode=>document.querySelector(`[data-mode="${mode==='fly'?ridingMode():mode}"]`).click();
const whistleEditor=createWhistleEditor({
    getMount:preset,nextItemId:()=>flow.nextWhistleId(),getBurrowDestinations:()=>flow.burrowDestinations(),
    changed,onStyleChange:()=>{
        delete preset().jumpBounds;
        syncBurrowModes();
        if(hasBurrow())loadBurrowChoices();
        if(flow.hasCreature())void refresh();
    },
});
async function api(url,options){const response=await fetch(url,options),data=await response.json();if(!response.ok)throw new Error(data.error||'Request failed');return data;}
const label=(id)=>id<0?'Static pose':names.get(id)||`Animation ${id}`;
function changed(){
    dirty=true;
    updateLimits();
    updateAnchor();
    flow?.changed();
}
function updateAnchor(){
    const m=preset(),flight=m?.seatAnchor,ground=m?.groundSeatAnchor,count=m?.shadowFaces?.length??0;
    const pickingHelp='Click a face on the back. Drag to orbit, or press Escape to cancel.';
    $('seat-anchor-status').textContent=picking==='seat'?pickingHelp:flight?
        `Following face ${flight.face}. Reference frame ${flight.referenceFrame+1}.`:'Fixed flight seat height.';
    $('ground-seat-anchor-status').textContent=picking==='ground-seat'?pickingHelp:ground?
        `Following face ${ground.face}. Idle reference frame ${ground.referenceFrame+1}.`:'Fixed ground seat offsets.';
    $('pick-seat').setAttribute('aria-pressed',String(picking==='seat'));
    $('pick-seat').disabled=!flyClip;
    $('clear-seat').disabled=!flight;
    $('pick-ground-seat').setAttribute('aria-pressed',String(picking==='ground-seat'));
    $('pick-ground-seat').disabled=!groundIdleClip;
    $('clear-ground-seat').disabled=!ground;
    const rotation=Math.round((ground?.rotationWeight??.6)*100);
    $('ground-seat-rotation').disabled=!ground?.tracks.some(track=>track.angles?.length);
    $('ground-seat-rotation').value=rotation;
    $('ground-seat-rotation-value').textContent=`${rotation}%`;
    $('shadow-status').textContent=picking==='shadow'?'Click the built-in shadow. Connected flat faces will be selected.':
        count?`${count} faces project onto scenery below the mount.`:'No built-in shadow marked.';
    $('clear-shadow').disabled=!count;
    updateJumpControls(m);
}
function updateJumpControls(m){
    const hasJump=m?.jumpSeq>=0,track=m?.jumpSeat;
    $('sample-jump-seat').disabled=!hasJump||!m?.groundSeatAnchor||jumpSampling;
    $('sample-jump-seat').textContent=track?'Resample ground face':'Sample ground face';
    $('preview-jump').disabled=!groundClip;
    $('jump-rotation-controls').disabled=jumpSampling||!track?.angles?.length;
    $('jump-rider-status').textContent=jumpSampling?'Sampling the ground face through the jump…':
        !hasJump?'Choose a jump animation under Creature animations.':
        track&&m.groundSeatAnchor?'Resample after a ground face change to update jump motion and keep the pitch, roll and pivot.':
        track?.angles?.length?'Set the turn around the rider’s hips. Scrub the preview to check the fit.':
        m.groundSeatAnchor?'Sample the ground face to fit this jump.':'Pick a ground back face to fit this jump.';
    for(const [axis,key]of [['pitch','pitchWeight'],['roll','rollWeight']]){
        const percent=Math.round((track?.[key]??.6)*100);
        $(`jump-${axis}`).value=percent;
        $(`jump-${axis}-value`).textContent=`${percent}%`;
    }
    const [pivotY,pivotZ]=track?.pivot??[74,0];
    $('jump-pivot-y').value=pivotY;
    $('jump-pivot-z').value=pivotZ;
}
function clearGroundBounds(){delete preset().walkBounds;delete preset().jumpBounds;}
function clearHandoff(m){delete m.flightHandoffFrame;delete m.flightHandoffMinHeight;}
function cancelPick(){
    picking=null;
    seatRequest++;
}
function cancelJumpSampling(){
    jumpRequest++;
    jumpSampling=false;
}
function clearAppearance(){
    const m=preset();
    delete m.seatAnchor;
    delete m.groundSeatAnchor;
    clearHandoff(m);
    clearGroundSeat(m);
    delete m.jumpSeat;
    delete m.palette;
    delete m.shadowFaces;
    clearGroundBounds();
    cancelPick();
    cancelJumpSampling();
    paint.reset();
}
const ridingClip=()=>isGround()?groundClip:flyClip;
function pauseAt(time){
    playing=false;
    pausedAt=time;
    $('play').textContent='Play';
}
function beginPick(kind){
    const ground=kind==='ground-seat';
    if(!(ground?groundIdleClip:ridingClip())||kind==='seat'&&isGround())return;
    setPreview(ground?'grounded':'fly');
    pauseAt(0);
    picking=kind;
    seatRequest++;
    updateAnchor();
    if(kind==='colour')status('Click a creature colour to replace it.');
    else if(kind==='shadow')status('Click the built-in shadow.');
    else status('Click a face on the mount’s back.');
}
$('pick-shadow').onclick=()=>beginPick('shadow');$('clear-shadow').onclick=()=>{delete preset().shadowFaces;clearGroundBounds();changed();};$('find-shadow').onclick=()=>{if(!ridingClip())return;preset().shadowFaces=flatShadowFaces(ridingClip().mesh);clearGroundBounds();beginPick('shadow');changed();status('Inspect the highlighted shadow faces before saving.');};
$('pick-seat').onclick=()=>beginPick('seat');
$('clear-seat').onclick=()=>{delete preset().seatAnchor;cancelPick();changed();};
$('pick-ground-seat').onclick=()=>beginPick('ground-seat');
$('clear-ground-seat').onclick=()=>{delete preset().groundSeatAnchor;cancelPick();cancelJumpSampling();changed();};
$('ground-seat-rotation').oninput=()=>{
    preset().groundSeatAnchor.rotationWeight=Number($('ground-seat-rotation').value)/100;
    if(!['grounded','ride'].includes(mode))setPreview('ride');
    changed();
};
window.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&picking){
        cancelPick();
        updateAnchor();
        status('Surface selection cancelled.');
    }
});
async function selectSurface(hit){
    if(!picking||displayedMode!==mode||hit?.partId!=='mount')return;
    const m=preset(),kind=picking,request=++seatRequest;
    if(!(kind==='ground-seat'?groundIdleClip:ridingClip()))return;
    const current=()=>m===preset()&&request===seatRequest;
    try{
        if(kind==='colour'){
            const mesh=view.items.find(item=>item.id==='mount').mesh;
            paint.pick(mesh.faces[hit.faceId][3]);
        }else if(kind==='shadow'){
            m.shadowFaces=connectedShadowFaces(ridingClip().mesh,hit.faceId);
            clearGroundBounds();
            changed();
            status('Shadow marked. Play the riding preview to inspect its projection.');
        }else{
            const native=displayedFrame,ground=kind==='ground-seat';
            const query=ground?`npc=${m.baseId}&idle=${m.idle}&follow=${m.follow}`:
                `npc=${m.flyingBaseId}&sequence=${m.fly}`;
            const route=ground?'ground-seat-anchor':'seat-anchor';
            status('Sampling the selected back face…');
            const anchor=await api(`/api/studio/${route}?${query}&face=${hit.faceId}&frame=${native}`);
            if(!current())return;
            if(ground){
                cancelJumpSampling();
                const rotationWeight=m.groundSeatAnchor?.rotationWeight;
                m.groundSeatAnchor=rotationWeight===undefined?anchor:{...anchor,rotationWeight};
            }else m.seatAnchor=anchor;
            changed();
            status(!ground?'Seat attached. Play or scrub the wingbeat to inspect the fit.':
                m.jumpSeat?'Ground seat attached. Resample the new face in Jump rider rotation to update the jump.':
                'Seat attached. Use Ground riding to check the walking fit.');
        }
        picking=null;
        updateAnchor();
    }catch(error){
        if(current())status(error.message);
    }
}
$('sample-jump-seat').onclick=async()=>{
    const m=preset(),request=++jumpRequest;
    jumpSampling=true;
    updateJumpControls(m);
    const current=()=>m===preset()&&request===jumpRequest;
    try{
        const jumpSeat=await api('/api/studio/jump-seat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mount:m})});
        if(!current())return;
        m.jumpSeat=jumpSeat;
        changed();
        showJumpPose();
        status('Jump seat sampled. Adjust the rotation or play the jump.');
    }catch(error){
        if(current())status(error.message);
    }finally{
        if(current()){
            jumpSampling=false;
            updateJumpControls(m);
        }
    }
};
function showJumpPose(){
    if(mode==='jump')return;
    setPreview('jump');
    pauseAt(previewDuration()/2);
    $('preview-scrub').value='500';
}
for(const [axis,key]of [['pitch','pitchWeight'],['roll','rollWeight']]){
    $(`jump-${axis}`).oninput=()=>{
        preset().jumpSeat[key]=Number($(`jump-${axis}`).value)/100;
        showJumpPose();
        changed();
    };
}
for(const [index,id]of ['jump-pivot-y','jump-pivot-z'].entries()){
    $(id).onchange=()=>{
        const track=preset().jumpSeat,pivot=[...(track.pivot??[74,0])],value=$(id).valueAsNumber;
        if(Number.isFinite(value))pivot[index]=Math.max(-256,Math.min(256,Math.round(value)));
        track.pivot=pivot;
        showJumpPose();
        changed();
    };
}
$('preview-jump').onclick=()=>{
    setPreview('jump');
    playing=true;
    $('play').textContent='Pause';
};
const paint=createMountPaint({getMount:preset,getMeshes:()=>({flying:flyClip?.mesh,ground:groundClip?.mesh}),onError:status,onPick:()=>beginPick('colour'),apply:async(pairs,isCurrent)=>{
    const m=preset(),ground=isGround(),flyingBaseId=ground?m.baseId:m.flyingBaseId,baseId=m.baseId;
    try{
        const palette=await api('/api/studio/palette',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({flyingBaseId,baseId,flying:ground?pairs.ground:pairs.flying,ground:pairs.ground})});
        if(!isCurrent()||m!==preset()||m.baseId!==baseId||ground!==isGround()||!ground&&m.flyingBaseId!==flyingBaseId)return false;
        m.palette=palette;changed();return true;
    }catch(error){if(isCurrent()&&m===preset())throw error;return false;}
}});
function updateLimits(){const m=preset();if(!m)return;const plan=boardingPlan(m);$('climb-readout').textContent=plan.valid?`Climb rises ${plan.top.y} units, then blends to a seat ${plan.seat.y} units high. Reach ${(plan.reach/128).toFixed(2)} tiles; the rider walks the remaining distance first.`:plan.error;$('climb-readout').classList.toggle('invalid',!plan.valid);}
function option(select,id,name,compatible=true){const existing=[...select.options].find(o=>Number(o.value)===id);if(existing){existing.textContent=name;existing.disabled=!compatible;return;}const row=new Option(name,id);row.disabled=!compatible;select.add(row);}
const animationFields={follow:'follow',fly:'fly',jump:'jumpSeq',pose:'poseSeq',climb:'mountSeq',dig:'digSeq','dig-npc':'digNpcSeq',emerge:'emergeNpcSeq'};
const rigFields=[['follow','npc','baseId'],['fly','npc','flyingBaseId'],['jump','npc','baseId'],['pose','rider',null],
    ['climb','rider',null],['dig','rider',null],['dig-npc','npc','baseId'],['emerge','npc','baseId']];
function loadBurrowChoices(){
    void choices('dig','dig','rider',0);
    void choices('dig-npc','dig','npc',preset().baseId);
    void choices('emerge','dig','npc',preset().baseId);
}
async function choices(field,q,actor,npc,delay=0){
    const m=preset();if(!m)return;
    const request=(choiceRequests.get(field)??0)+1,showing=showRequest;
    choiceRequests.set(field,request);
    const current=()=>m===preset()&&showing===showRequest&&request===choiceRequests.get(field);
    if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
    if(!current())return;
    try{
        const rows=await api(`/api/studio/animations?q=${encodeURIComponent(q)}&actor=${actor}&npc=${npc}&role=${field}`);
        if(!current())return;
        const element=$(field),id=m[animationFields[field]]??-1;
        element.replaceChildren();
        if(actor==='npc'||field==='dig')option(element,-1,field==='jump'?'Use walking animation':['dig','dig-npc','emerge'].includes(field)?'None':label(-1));
        if(id!==-1||!element.options.length)option(element,id,label(id));
        for(const row of rows.rows){names.set(row.id,row.name);option(element,row.id,`${row.name}${row.compatible?'':' (different rig)'}`,row.compatible);}
        element.value=String(id);
    }catch(error){if(current())status(error.message);}
}
async function clip(actor,npc,sequence){
    const key=`${actor}:${npc}:${sequence}`;
    if(!clips.has(key)){
        const promise=api(`/api/studio/clip?actor=${actor}&npc=${npc}&sequence=${sequence}`).catch(error=>{clips.delete(key);throw error;});
        clips.set(key,promise);while(clips.size>12)clips.delete(clips.keys().next().value);
    }
    return clips.get(key);
}
function clearPreview(){
    generation++;transitionRequest++;
    flyClip=groundClip=jumpClip=digNpcClip=dirtClip=emergeClip=groundIdleClip=poseClip=climbClip=walkClip=settleClip=idleClip=undefined;
    displayedMode=undefined;
    view.setItems([]);paint.refresh();updateAnchor();
}
async function refreshTransition(delay=0){
    const m=preset(),request=++transitionRequest,from=m.mountSeq,to=m.poseSeq,frame=Math.max(0,m.poseFrame);
    const current=()=>m===preset()&&request===transitionRequest;
    if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
    if(!current())return;
    try{
        const data=await api(`/api/studio/transition?from=${from}&to=${to}&frame=${frame}`);
        if(current())settleClip=data;
        return true;
    }catch(error){if(!current())return true;status(error.message);return false;}
}
async function refresh(){
    const m=preset();if(!m)return;
    clearPreview();const request=generation;
    status('Loading native models and animations…');
    try{
        const npcBurrowClip=sequence=>hasBurrow()&&sequence>=0?clip('npc',m.baseId,sequence):null;
        const [result,transitionReady]=await Promise.all([
            Promise.all([isGround()?null:clip('npc',m.flyingBaseId,m.fly),clip('npc',m.baseId,m.follow),
                clip('rider',0,m.poseSeq),clip('rider',0,m.mountSeq),clip('rider',0,819),
                clip('npc',m.baseId,m.idle),clip('rider',0,808),
                m.jumpSeq>=0?clip('npc',m.baseId,m.jumpSeq):null,
                npcBurrowClip(m.digNpcSeq),hasBurrow()?api('/api/studio/burrow-clip'):null,npcBurrowClip(m.emergeNpcSeq)]),
            refreshTransition(),
        ]);
        if(request!==generation)return;
        [flyClip,groundClip,poseClip,climbClip,walkClip,groundIdleClip,idleClip,jumpClip,digNpcClip,dirtClip,emergeClip]=result;
        $('pose-frame').max=String(Math.max(0,poseClip.length-1));$('pose-frame').value=String(Math.max(0,m.poseFrame));$('pose-frame-value').textContent=m.poseFrame<0?'Loop':m.poseFrame;
        $('flight-handoff-frame').max=String(Math.max(0,(flyClip?.length??1)-1));
        needsFit=true;if(transitionReady)status('Drag to inspect the seat from any angle. Save to apply these presets in the game.');
        paint.refresh();updateAnchor();
    }catch(error){if(request===generation)status(error.message);}
}
function updateScaleControls(){
    const m=preset();
    $('scale-label').textContent=separateScales?'Flying creature size':'Creature size';
    $('scale').value=isGround()?m.groundScale:m.scale;
    $('scale-value').textContent=`${Math.round(Number($('scale').value)/128*100)}%`;
    $('follower-scale').hidden=!separateScales;
    $('ground-scale').value=m.groundScale;
    $('ground-scale-value').textContent=`${Math.round(m.groundScale/128*100)}%`;
}
function updateAlignment(){
    const m=preset();
    for(const[key]of alignment){
        const value=m[key]??m[groundSeatFields[key]];
        for(const input of document.querySelectorAll(`[data-key="${key}"]`))input.value=value;
    }
    $('match-seat-height').disabled=!Object.keys(groundSeatFields).some(key=>m[key]!==undefined);
}
function show(withPreview=true){
    const m=preset();if(!m)return;
    const request=++showRequest;
    for(const[id,key]of Object.entries({name:'name',movement:'movement',speed:'speed','ground-id':'baseId','flight-id':'flyingBaseId','pose-frame':'poseFrame',approach:'approachSide','approach-distance':'approachDistance','flight-height':'flightHeight','climb-height':'climbHeight'}))$(id).value=m[key];
    $('climb-distance').value=m.climbDistance/128;updateLimits();
    $('flight-handoff-frame').value=m.flightHandoffFrame??'';
    $('settle-duration').value=m.settleDuration/1000;
    $('duration').value=m.mountDuration/1000;
    separateScales=!isGround()&&m.baseId!==m.flyingBaseId?null:false;
    $('scale').disabled=!withPreview||!isGround()&&m.baseId!==m.flyingBaseId;
    updateScaleControls();
    $('speed').min=isGround()?1:3;
    $('follow-label').textContent='Walking and following';
    $('npc-ids-summary').textContent=isGround()?'Ground NPC ID':'Separate ground and flight forms';
    for(const node of document.querySelectorAll('[data-flight-only]:not([data-panel])'))node.hidden=isGround();
    for(const node of document.querySelectorAll('[data-ground-only]'))node.hidden=!isGround();
    if(isGround()&&['fly','takeoff'].includes(mode))setPreview('ride');
    $('pose-loop').checked=m.poseFrame<0;
    whistleEditor.render();syncBurrowModes();
    updateAlignment();updateAnchor();
    for(const[field,key]of Object.entries(animationFields)){$(field).replaceChildren(new Option(label(m[key]??-1),m[key]??-1));$(field+'-search').value='';}
    if(!withPreview){$('npc-name').textContent='No creature selected. Open the creature library to choose one.';return;}
    $('npc-name').textContent='Loading NPC forms…';
    const fresh=()=>m===preset()&&showRequest===request;
    void Promise.all([api(`/api/studio/npc?id=${m.baseId}`),isGround()?null:api(`/api/studio/npc?id=${m.flyingBaseId}`)]).then(([npc,flight])=>{
        if(!fresh())return;
        const sameMesh=npc.id===flight?.id||sameMountModels(npc.models,flight?.models);
        separateScales=!!flight&&!sameMesh;
        if(flight&&!separateScales)m.groundScale=m.scale;
        $('scale').disabled=false;
        updateScaleControls();
        for(const n of [npc,flight].filter(Boolean)){if(n.walkName)names.set(n.walk,n.walkName.replaceAll('_',' '));if(n.idleName)names.set(n.idle,n.idleName.replaceAll('_',' '));}
        $('npc-name').textContent=(!flight||npc.id===flight.id)?`${npc.name} (NPC ${npc.id})`:`${npc.name} (ground ${npc.id}) / ${flight.name} (flight ${flight.id})`;
    }).catch(error=>{if(fresh())$('npc-name').textContent=error.message;});
    void choices('climb','climb','rider',0);
    void choices('follow','','npc',m.baseId);
    void choices('jump','','npc',m.baseId);
    if(!isGround())void choices('fly','','npc',m.flyingBaseId);
    if(hasBurrow())loadBurrowChoices();
    void choices('pose',String(m.poseSeq),'rider',0);
    void refresh();
}
async function usableMotion(npc,sequence){
    try{await clip('npc',npc,sequence);return sequence;}
    catch(error){if(sequence<0)throw error;await clip('npc',npc,-1);return -1;}
}
$('load-forms').onclick=async()=>{
    const m=preset(),request=++formRequest;
    try{
        const groundMode=isGround();
        const [ground,flight]=await Promise.all([
            api(`/api/studio/npc?id=${$('ground-id').value}`),
            groundMode?null:api(`/api/studio/npc?id=${$('flight-id').value}`),
        ]);
        const [follow,fly,idle]=await Promise.all([
            usableMotion(ground.id,ground.walk>=0?ground.walk:ground.idle),
            flight?usableMotion(flight.id,flight.walk>=0?flight.walk:flight.idle):-1,
            usableMotion(ground.id,ground.idle),
        ]);
        if(m!==preset()||request!==formRequest)return;
        clearAppearance();
        Object.assign(m,{baseId:ground.id,flyingBaseId:flight?.id??ground.id,idle,follow,fly,jumpSeq:-1,digNpcSeq:-1,emergeNpcSeq:-1});
        show();changed();flow.creatureChosen();
    }catch(error){if(m===preset()&&request===formRequest)status(error.message);}
};
for(const[field,actor,npcField]of rigFields){
    $(field+'-search').oninput=()=>void choices(field,$(field+'-search').value,actor,npcField?preset()[npcField]:0,220);
    $(field).onchange=()=>{
        const m=preset();m[animationFields[field]]=Number($(field).value);
        if(field==='pose'){m.poseFrame=-1;$('pose-loop').checked=true;}
        if(field==='fly'){delete m.seatAnchor;clearHandoff(m);$('flight-handoff-frame').value='';picking=null;seatRequest++;}
        if(field==='follow'){
            clearGroundBounds();
            delete m.groundSeatAnchor;
            cancelPick();
            cancelJumpSampling();
        }
        if(field==='jump'){delete m.jumpSeat;delete m.jumpBounds;cancelJumpSampling();}
        if(field==='dig-npc'||field==='emerge')delete m.jumpBounds;
        changed();void refresh();
    };
}
for(const button of document.querySelectorAll('[data-pose]'))button.onclick=()=>{const m=preset();m.poseSeq=Number(button.dataset.pose);m.poseFrame=Number(button.dataset.frame);$('pose').replaceChildren(new Option(button.textContent,m.poseSeq));$('pose-loop').checked=m.poseFrame<0;changed();void refresh();};
for(const button of document.querySelectorAll('[data-climb]'))button.onclick=()=>{const m=preset();m.mountSeq=Number(button.dataset.climb);m.mountDuration=Number(button.dataset.duration);$('climb').replaceChildren(new Option(button.textContent,m.mountSeq));$('duration').value=m.mountDuration/1000;changed();origin=performance.now();void refresh();};
$('name').oninput=()=>{preset().name=$('name').value;changed();};$('speed').onchange=()=>{preset().speed=Number($('speed').value);changed();};
$('movement').onchange=()=>{
    const m=preset();
    m.movement=$('movement').value;
    clearGroundBounds();
    if(isGround()){clearGroundSeat(m);clearHandoff(m);}
    else m.speed=Math.max(3,m.speed);
    if(m.baseId!==m.flyingBaseId)delete m.shadowFaces;
    cancelPick();cancelJumpSampling();formRequest++;paint.reset();
    show(flow.hasCreature());changed();
};
$('scale').oninput=()=>{
    const m=preset(),scale=Number($('scale').value);
    if(!separateScales&&m.groundScale!==scale)clearGroundBounds();
    m.scale=scale;
    if(!separateScales)m.groundScale=scale;
    updateScaleControls();changed();
    if(separateScales&&['grounded','ride','follow','jump'].includes(mode))setPreview('fly');
};
$('ground-scale').oninput=()=>{
    if(!separateScales)return;
    preset().groundScale=Number($('ground-scale').value);
    clearGroundBounds();
    updateScaleControls();changed();
    if(mode==='fly')setPreview('grounded');
};
$('pose-loop').onchange=()=>{preset().poseFrame=$('pose-loop').checked?-1:Number($('pose-frame').value);$('pose-frame-value').textContent=preset().poseFrame<0?'Loop':preset().poseFrame;changed();void refreshTransition(150);};
$('pose-frame').oninput=()=>{preset().poseFrame=Number($('pose-frame').value);$('pose-loop').checked=false;$('pose-frame-value').textContent=$('pose-frame').value;changed();void refreshTransition(150);};
const alignment=[
    ['riderX','Left / right',-512,512],
    ['riderY','Riding seat height',0,1024],
    ['riderZ','Front / back',-512,512],
    ['riderYaw','Rotation',-180,180],
    ['groundRiderX','Grounded left / right',-512,512],
    ['groundRiderY','Grounded seat height',0,1024],
    ['groundRiderZ','Grounded front / back',-512,512],
];
for(const [key,name,min,max] of alignment){
    const row=document.createElement('label');
    row.append(document.createTextNode(name));
    const ground=key in groundSeatFields;
    if(ground)row.setAttribute('data-flight-only','');
    for(const type of ['range','number']){
        const input=document.createElement('input');
        Object.assign(input,{type,min,max,step:1});
        input.dataset.key=key;
        input.setAttribute('aria-label',name);
        input.oninput=()=>{
            if(input.value==='')return;
            preset()[key]=Math.min(max,Math.max(min,Math.round(Number(input.value))));
            updateAlignment();changed();
            if(ground&&(mode==='fly'||mode==='follow'))setPreview('grounded');
        };
        row.append(input);
    }
    $('alignment').append(row);
}
$('match-seat-height').onclick=()=>{
    clearGroundSeat(preset());
    updateAlignment();changed();
    if(mode==='fly'||mode==='follow')setPreview('grounded');
};
$('flight-handoff-frame').onchange=()=>{
    const value=$('flight-handoff-frame').value;
    if(value==='')clearHandoff(preset());
    else preset().flightHandoffFrame=$('flight-handoff-frame').valueAsNumber;
    changed();setPreview('takeoff');
};
for(const[id,key]of Object.entries({approach:'approachSide','approach-distance':'approachDistance',duration:'mountDuration','settle-duration':'settleDuration','climb-height':'climbHeight','climb-distance':'climbDistance','flight-height':'flightHeight'}))$(id).onchange=()=>{preset()[key]=id==='approach'?$(id).value:Math.round(Number($(id).value)*(id==='duration'||id==='settle-duration'?1000:id==='climb-distance'?128:1));changed();};
for(const button of document.querySelectorAll('[data-mode]'))button.onclick=()=>{
    if(picking){cancelPick();updateAnchor();}
    mode=button.dataset.mode;
    needsFit=true;
    origin=performance.now();
    pausedAt=0;
    $('preview-scrub').value='0';
    for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b===button));
};
$('replay').onclick=()=>{document.querySelector('[data-mode="mount"]').click();playing=true;$('play').textContent='Pause';};
$('replay-down').onclick=()=>{document.querySelector('[data-mode="dismount"]').click();playing=true;$('play').textContent='Pause';};
$('preview-scrub').oninput=()=>pauseAt(Number($('preview-scrub').value)/1000*Math.max(0,previewDuration()-1));
$('play').onclick=()=>{if(playing){pausedAt=performance.now()-origin;}else origin=performance.now()-pausedAt;playing=!playing;$('play').textContent=playing?'Pause':'Play';};
$('fit').onclick=()=>{needsFit=true;};
for(const button of document.querySelectorAll('[data-scroll-to]'))button.onclick=()=>$(button.dataset.scrollTo).scrollIntoView({block:'start',behavior:'smooth'});
const saveMount=async()=>{try{await flow.save();}catch(error){$('editor-validation').hidden=false;$('editor-validation').textContent=error.message;status(error.message);}};
$('save').onclick=saveMount;$('wizard-finish').onclick=saveMount;
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
function previewDuration(){
    const m=preset();
    return m?mountPreviewDuration(m,{flyClip,groundIdleClip,groundClip},mode):1;
}
function render(time){
    requestAnimationFrame(render);
    if(time-lastDraw<1000/30||!groundClip||!poseClip||!climbClip||!walkClip||!idleClip||
        !settleClip&&(mode==='mount'||mode==='dismount'))return;
    lastDraw=time;
    const elapsed=playing?time-origin:pausedAt;
    const {items,phase,bodyOffset,cycle,position,nativeFrame}=mountPreviewScene(preset(),{
        flyClip,groundClip,jumpClip,digNpcClip,dirtClip,emergeClip,groundIdleClip,
        poseClip,climbClip,walkClip,settleClip,idleClip,
    },{mode,elapsed,separateScales,picking,pairs:paint.pairs});
    displayedFrame=nativeFrame;
    displayedMode=mode;
    view.setItems(items);
    if(needsFit){
        view.fit();
        if(mode==='jump'){
            view.target[1]+=bodyOffset[1]-JUMP_PREVIEW_HEIGHT/2;
            view.target[2]-=bodyOffset[2];
            view.distance*=1.35;
        }
        needsFit=false;
    }
    $('phase').textContent=phase;
    if(playing)$('preview-scrub').value=String(Math.round(position/cycle*1000));
}
createCreatureBrowser({api,onError:status,apply:async row=>{
    const m=preset(),request=++formRequest,groundMount=isGround();
    let {riderY,follow,fly,idle}=row;
    if(!row.recommended){
        status(`Fitting the rider to ${row.name}…`);
        if(row.motion==='npc'){
            [fly,idle]=await Promise.all([usableMotion(row.flyingBaseId,fly),usableMotion(row.baseId,idle)]);
            follow=fly;
        }
        const native=await clip('npc',groundMount?row.baseId:row.flyingBaseId,groundMount?follow:fly);
        const scale=Math.max(16,Math.min(512,groundMount?row.groundScale:row.scale))/128;
        const vertices=native.frames[0].vertices,central=vertices.filter(v=>Math.abs(v[0]*scale)<48&&Math.abs(v[2]*scale)<96).map(v=>v[1]*scale).sort((a,b)=>a-b);
        if(central.length>8)riderY=Math.max(0,Math.min(1024,Math.round(-central[Math.floor(central.length*.1)]-90)));
    }
    if(m!==preset()||request!==formRequest)return;
    clearAppearance();Object.assign(m,{name:row.name.slice(0,60),baseId:row.baseId,flyingBaseId:groundMount?row.baseId:row.flyingBaseId,follow,fly:groundMount?-1:fly,idle,jumpSeq:-1,digNpcSeq:-1,emergeNpcSeq:-1,
        scale:Math.max(16,Math.min(512,row.scale)),groundScale:Math.max(16,Math.min(512,row.groundScale)),riderX:0,riderY,riderZ:0,riderYaw:0,
        flightHeight:groundMount?0:row.flightHeight,climbHeight:Math.ceil(riderY/32)*32,climbDistance:160});
    if(!groundMount&&row.fit)Object.assign(m,row.fit);
    origin=performance.now();show();changed();flow.creatureChosen();
}});
flow=createMountLibrary({api,
    openEditor:(mount,unselected)=>{draft=mount;cancelPick();cancelJumpSampling();clearPreview();paint.reset();updateAnchor();dirty=false;playing=true;pausedAt=0;origin=performance.now();$('play').textContent='Pause';show(!unselected);},
    readDraft:()=>structuredClone(draft),
    saved:mount=>{if(!mount){status('Saved. Newer edits are still unsaved.');return;}clearGroundSeat(draft);
        Object.assign(draft,mount);updateScaleControls();updateAlignment();updateAnchor();whistleEditor.render();syncBurrowModes();dirty=false;status('Saved. The game will reload this mount.');},
    setPreview,
    onReturn:()=>{draft=undefined;dirty=false;cancelPick();cancelJumpSampling();clearPreview();},
});
export {view as studioView};
if(new URLSearchParams(location.search).has('embedded'))document.body.classList.add('embedded');
window.addEventListener('message',event=>{if(event.source!==window.parent||event.data?.type!=='cache-editor-tool:ping')return;try{const origin=new URL(event.origin);if(origin.protocol==='http:'&&['localhost','127.0.0.1'].includes(origin.hostname))window.parent.postMessage({type:'cache-editor-tool:ready'},event.origin);}catch{}});
if(window.parent!==window)window.parent.postMessage({type:'cache-editor-tool:ready'},'*');
void flow.load().catch(error=>{$('notice').hidden=false;$('notice').textContent=error.message;});requestAnimationFrame(render);
