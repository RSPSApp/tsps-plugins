import {paint,fillTiles,eraseZones} from '/zone-paint.mjs';
const $=id=>document.getElementById(id), canvas=$('map'), ctx=canvas.getContext('2d');
const zoneCanvas=document.createElement('canvas'),zoneCtx=zoneCanvas.getContext('2d');
const colors={'no-fly':'#c64f60','quest-gated':'#a86717','free-flight':'#4b987a'};
const zoneColor=zone=>colors[zone.requiresQuest?'quest-gated':zone.kind];
const questNames=new Map();
let documentState={version:1,zones:[]},revision='',selected='',tool='pan',center={x:3246,y:3225},zoom=4;
let polygon=[],drag=null,space=false,dirty=false,history=[],future=[],pending=0,scheduled=false,hover=null;
let loaded=false,loading=false,saving=false,changeCount=0;
const tiles=new Map();
const status=text=>{$('status').textContent=text;};
const current=()=>documentState.zones.find(z=>z.id===selected);
const clone=value=>structuredClone(value);
function checkpoint(){history.push(clone(documentState));if(history.length>20)history.shift();future=[];}
function updateActions(){
    $('save').disabled=!loaded||loading||saving;
    $('reload').disabled=loading||saving;
    $('undo').disabled=loading||!history.length;
    $('redo').disabled=loading||!future.length;
    $('delete-zone').disabled=loading||!current();
    $('save').textContent=dirty?'Save zones *':'Save zones';
}
function changed(updateList=true){dirty=true;changeCount++;if(updateList)list();else updateActions();draw();}
function setZoneFields(zone){
    $('zone-name').value=zone?.name??'New exclusion';
    $('zone-kind').value=zone?.kind??'no-fly';
    $('zone-quest').value=zone?.requiresQuest??'';
    $('quest-rule').hidden=$('zone-kind').value!=='no-fly';
}
function rulesFromFields(){
    const kind=$('zone-kind').value, input=$('zone-quest');
    input.value=input.value.trim();
    if(kind==='no-fly'&&!input.reportValidity())throw new Error('Enter a valid quest key or leave the field blank.');
    return {name:$('zone-name').value.trim()||'New exclusion',kind,requiresQuest:kind==='no-fly'?input.value:''};
}
function list(){
    $('zones').replaceChildren(...documentState.zones.map(zone=>{
        const button=document.createElement('button'), active=zone.id===selected;
        button.textContent=zone.name;
        button.style.borderLeftColor=zoneColor(zone);
        button.classList.toggle('selected',active);
        button.setAttribute('aria-pressed',String(active));
        if(zone.requiresQuest){
            const quest=document.createElement('small');
            quest.textContent=questNames.get(zone.requiresQuest)??zone.requiresQuest;
            button.append(quest);
        }
        button.onclick=()=>{selected=zone.id;polygon=[];setZoneFields(zone);list();draw();};
        return button;
    }));
    updateActions();
}
function screen(x,y){return {x:canvas.clientWidth/2+(x-center.x)*zoom,y:canvas.clientHeight/2-(y-center.y)*zoom};}
function world(e){const r=canvas.getBoundingClientRect();return{x:center.x+(e.clientX-r.left-r.width/2)/zoom,y:center.y-(e.clientY-r.top-r.height/2)/zoom};}
function nextZone(){
    const zone=current();
    if(zone)return {...zone};
    const {name,kind,requiresQuest}=rulesFromFields();
    return {id:crypto.randomUUID(),name,kind,...(requiresQuest?{requiresQuest}:{}),shape:'tiles',tiles:[]};
}
function applyZone(zone){
    const index=documentState.zones.findIndex(z=>z.id===zone.id);
    if(index<0)documentState.zones.push(zone);
    else documentState.zones[index]=zone;
    selected=zone.id;
}
const inWorld=(x,y)=>x>=0&&x<16384&&y>=0&&y<6400;
function strokeCheckpoint(){if(!drag.checkpoint){checkpoint();drag.checkpoint=true;}}
function paintSegment(a,b=a){
    const count=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)));
    if(count>500)return;
    const radius=Number($('radius').value),footprint=new Map();
    for(let i=0;i<=count;i++){
        const cx=Math.floor(a.x+(b.x-a.x)*i/count),cy=Math.floor(a.y+(b.y-a.y)*i/count);
        for(let x=cx-radius;x<=cx+radius;x++)for(let y=cy-radius;y<=cy+radius;y++){
            if(x>=0&&x<16384&&y>=0&&y<6400&&Math.hypot(x-cx,y-cy)<=radius)footprint.set(`${x},${y}`,[x,y]);
        }
    }
    const tiles=[...footprint.values()];
    if(!tiles.length)return;
    const previousCount=documentState.zones.length,previousSelection=selected;
    if(tool==='erase'){
        const next={...documentState};if(!eraseZones(next,tiles))return;
        strokeCheckpoint();documentState=next;
        if(selected&&!current()){selected='';setZoneFields();}
    }else{const zone=paint(nextZone(),tiles);strokeCheckpoint();applyZone(zone);}
    changed(previousCount!==documentState.zones.length||previousSelection!==selected);status(tool==='erase'?'Erased all zones under the brush. Undo restores this stroke. Save to apply.':'Area painted. Save to apply.');
}
function fill(){
    if(!loaded||loading)return;
    if(polygon.length<3){status('Click at least three corners on the map.');return;}
    const points=polygon.map(p=>[p.x,p.y]);
    const area=points.reduce((sum,[x,y],i)=>{const [nx,ny]=points[(i+1)%points.length];return sum+x*ny-nx*y;},0);
    if(!area){status('Draw a polygon that encloses an area.');return;}
    const tiles=fillTiles(points);
    if(tiles?.length===0){status('The polygon does not cover any tiles.');return;}
    try{
        const zone=nextZone();
        if(tiles)paint(zone,tiles);
        else if(zone.shape==='tiles'&&!zone.tiles.length){zone.shape='polygon';zone.points=points;delete zone.tiles;}
        else throw new Error('Start a new zone for a fill larger than 32768 tiles.');
        checkpoint();applyZone(zone);polygon=[];changed();status('Polygon painted. Use the eraser to remove any part, then save.');
    }catch(error){status(error.message);}
}
async function load(){
    if(loading||saving)return;
    if((dirty||polygon.length)&&!window.confirm('Discard unsaved changes and reload the zone file?'))return;
    loading=true;drag=null;updateActions();
    try{
        const r=await fetch('/api/zones'),data=await r.json();if(!r.ok)throw new Error(data.error);
        questNames.clear();
        for(const {key,name} of data.quests??[])questNames.set(key,name);
        $('quests').replaceChildren(...[...questNames].map(([key,name])=>new Option(name,key)));
        documentState=data.document;revision=data.revision;loaded=true;history=[];future=[];selected='';polygon=[];dirty=false;
        setZoneFields();list();draw();status('Zones loaded. Changes stay local until you save.');
    }catch(e){status(e.message);}finally{loading=false;updateActions();}
}
async function save(){
    if(!loaded||loading||saving)return;
    if(polygon.length){status('Fill or cancel the unfinished polygon before saving.');return;}
    if(current()&&$('zone-kind').value==='no-fly'&&!$('zone-quest').reportValidity())return;
    const submitted=changeCount;
    saving=true;updateActions();
    try{
        const r=await fetch('/api/zones',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({document:documentState,revision})});
        const data=await r.json();if(!r.ok)throw new Error(data.error);
        revision=data.revision;
        if(submitted===changeCount){
            documentState=data.document;dirty=false;list();draw();
            status('Saved. The running mounts plugin reloads this file within one second.');
        }else status('Saved. Newer edits are still unsaved.');
    }catch(e){status(e.message);}finally{saving=false;updateActions();}
}
function undo(redo=false){if(loading)return;const from=redo?future:history,to=redo?history:future;if(!from.length)return;to.push(clone(documentState));documentState=from.pop();selected='';polygon=[];setZoneFields();changed();status(redo?'Redid the last change. Save to apply.':'Undid the last change. Save to apply.');}
const toolHints={pan:'Drag to move the map. Right-drag or hold Space to pan with any tool. Scroll to zoom.',brush:'Drag to paint an area. A new group is created automatically when none is selected.',erase:'Drag to erase every zone under the brush, including polygon fills and overlaps. No selection needed.',polygon:'Click corners, then Fill polygon or press Enter. Erase any part afterward. Escape cancels.'};
for(const button of document.querySelectorAll('[data-tool]'))button.onclick=()=>{tool=button.dataset.tool;polygon=[];for(const b of document.querySelectorAll('[data-tool]'))b.setAttribute('aria-pressed',String(b===button));canvas.style.cursor=tool==='pan'?'grab':'crosshair';$('finish').hidden=tool!=='polygon';$('tool-hint').textContent=toolHints[tool];draw();};
$('radius').oninput=()=>{$('radius-value').textContent=`${$('radius').value} tiles`;draw();};
$('finish').onclick=fill;$('save').onclick=save;$('reload').onclick=load;$('undo').onclick=()=>undo();$('redo').onclick=()=>undo(true);
$('new-zone').onclick=()=>{selected='';polygon=[];setZoneFields();list();status('Draw a new zone with the brush or polygon tool.');};
$('delete-zone').onclick=()=>{if(loading||!current())return;checkpoint();documentState.zones=documentState.zones.filter(z=>z.id!==selected);selected='';polygon=[];setZoneFields();changed();};
for(const id of ['zone-name','zone-kind','zone-quest'])$(id).onchange=()=>{
    const zone=current();
    $('quest-rule').hidden=$('zone-kind').value!=='no-fly';
    if(loading||!zone){draw();return;}
    try{
        const {name,kind,requiresQuest}=rulesFromFields();
        if(name===zone.name&&kind===zone.kind&&requiresQuest===(zone.requiresQuest??''))return;
        checkpoint();
        Object.assign(zone,{name,kind});
        if(requiresQuest)zone.requiresQuest=requiresQuest;
        else delete zone.requiresQuest;
        setZoneFields(zone);
        changed();
    }catch(error){status(error.message);}
};
$('go').onclick=()=>{const x=Number($('goto-x').value),y=Number($('goto-y').value);if(x>=0&&x<16384&&y>=0&&y<6400){center={x,y};draw();}};
$('places').onchange=()=>{const[x,y]=$('places').value.split(',');$('goto-x').value=x;$('goto-y').value=y;$('go').click();};
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerdown=e=>{
    e.preventDefault();canvas.focus();canvas.setPointerCapture(e.pointerId);const p=world(e);
    if(e.button===2||e.button===1||space||tool==='pan'){drag={pan:true,x:e.clientX,y:e.clientY,center:{...center}};return;}
    if(!loaded||loading)return;
    if(tool==='polygon'){
        const x=Math.round(p.x),y=Math.round(p.y);
        if(!inWorld(x,y)){status('Choose a corner within the ground-world map.');return;}
        if(polygon.length>=256){status('A polygon can have up to 256 corners.');return;}
        if(!polygon.some(point=>point.x===x&&point.y===y))polygon.push({x,y});
        draw();return;
    }
    drag={pan:false,last:p,checkpoint:false};try{paintSegment(p);}catch(error){status(error.message);drag=null;}
};
canvas.onpointermove=e=>{
    hover=world(e);$('readout').textContent=`Tile ${Math.floor(hover.x)}, ${Math.floor(hover.y)}  |  Ground world`;
    if(drag?.pan){center={x:drag.center.x-(e.clientX-drag.x)/zoom,y:drag.center.y+(e.clientY-drag.y)/zoom};draw();}
    else if(drag){try{paintSegment(drag.last,hover);drag.last=hover;}catch(error){status(error.message);drag=null;}}
    else draw();
};
canvas.onpointerup=canvas.onpointercancel=()=>{drag=null;};
canvas.addEventListener('wheel',e=>{e.preventDefault();const before=world(e);zoom=Math.max(.5,Math.min(24,zoom*Math.exp(-e.deltaY*.001)));const after=world(e);center.x+=before.x-after.x;center.y+=before.y-after.y;draw();},{passive:false});
window.addEventListener('keydown',e=>{
    if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
    if(e.code==='Space'){space=true;e.preventDefault();}
    if(e.key==='Escape'){polygon=[];draw();}
    if(e.key==='Enter'&&tool==='polygon')fill();
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();save();}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey);}
});
window.addEventListener('keyup',e=>{if(e.code==='Space')space=false;});
window.addEventListener('beforeunload',e=>{if(dirty||polygon.length){e.preventDefault();e.returnValue='';}});
async function fetchTile(x,y,pixels,key){
    pending++;tiles.set(key,{pending:true});
    try{const r=await fetch(`/api/tile/${x}/${y}?pixels=${pixels}`);if(r.status===204){tiles.set(key,{image:null});return;}if(!r.ok)throw new Error((await r.json()).error);
        const bytes=await r.arrayBuffer(),view=new DataView(bytes),w=view.getUint32(0,true),h=view.getUint32(4,true);
        const image=document.createElement('canvas');image.width=w;image.height=h;image.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(bytes,8),w,h),0,0);
        tiles.set(key,{image});
    }catch(e){tiles.set(key,{image:null});status(`Map tile unavailable: ${e.message}`);}finally{pending--;draw();}
}
function draw(){if(scheduled)return;scheduled=true;requestAnimationFrame(render);}
function render(){
    scheduled=false;const dpr=window.devicePixelRatio||1,w=canvas.clientWidth,h=canvas.clientHeight;
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);ctx.fillStyle='#7c9eb3';ctx.fillRect(0,0,w,h);
    const minX=Math.max(0,Math.floor((center.x-w/2/zoom)/64)),maxX=Math.min(255,Math.floor((center.x+w/2/zoom)/64));
    const minY=Math.max(0,Math.floor((center.y-h/2/zoom)/64)),maxY=Math.min(99,Math.floor((center.y+h/2/zoom)/64));
    const pixels=zoom<=1?1:zoom<=2?2:4,visible=new Set(),missing=[];
    const centerX=center.x/64-.5,centerY=center.y/64-.5;
    for(let x=minX;x<=maxX;x++)for(let y=minY;y<=maxY;y++){
        const key=`${pixels}:${x},${y}`,tile=tiles.get(key),p=screen(x*64,(y+1)*64);
        visible.add(key);
        if(tile?.image){ctx.imageSmoothingEnabled=zoom<4;ctx.drawImage(tile.image,p.x,p.y,64*zoom,64*zoom);}
        if(!tile&&pending<4)missing.push({x,y,key,distance:(centerX-x)**2+(centerY-y)**2});
        ctx.strokeStyle='#253b5225';ctx.strokeRect(p.x,p.y,64*zoom,64*zoom);
        if(zoom>=2){ctx.fillStyle='#253b52aa';ctx.font='10px sans-serif';ctx.fillText(`${x*64}, ${y*64}`,p.x+4,p.y+64*zoom-5);}
    }
    missing.sort((a,b)=>a.distance-b.distance);
    for(const {x,y,key} of missing.slice(0,4-pending))void fetchTile(x,y,pixels,key);
    for(const [key,tile] of tiles){
        if(tiles.size<=visible.size+96)break;
        if(!tile.pending&&!visible.has(key))tiles.delete(key);
    }
    // Draw unconditional exclusions above quest-gated groups where the paint overlaps.
    const priority=zone=>zone.kind==='free-flight'?0:zone.requiresQuest?1:2;
    for(const zone of [...documentState.zones].sort((a,b)=>priority(a)-priority(b))){
        ctx.fillStyle=zoneColor(zone)+'55';ctx.strokeStyle=zoneColor(zone);ctx.lineWidth=zone.id===selected?3:1;
        if(zone.shape==='polygon'){
            // Mask holes within this zone only. Stroking every erased tile would
            // draw red grid lines back across the opening, especially when zoomed out.
            const masked=!!zone.eraseTiles?.length,target=masked?zoneCtx:ctx;
            if(masked){
                if(zoneCanvas.width!==canvas.width||zoneCanvas.height!==canvas.height){zoneCanvas.width=canvas.width;zoneCanvas.height=canvas.height;}
                target.setTransform(dpr,0,0,dpr,0,0);target.clearRect(0,0,w,h);
                target.fillStyle=ctx.fillStyle;target.strokeStyle=ctx.strokeStyle;target.lineWidth=ctx.lineWidth;
            }
            target.beginPath();zone.points.forEach(([x,y],i)=>{const p=screen(x,y);i?target.lineTo(p.x,p.y):target.moveTo(p.x,p.y);});target.closePath();target.fill();target.stroke();
            for(const [x,y]of zone.addTiles??[]){const p=screen(x,y+1);target.fillRect(p.x,p.y,zoom,zoom);}
            if(masked){
                target.globalCompositeOperation='destination-out';target.fillStyle='#000';
                for(const [x,y]of zone.eraseTiles){const p=screen(x,y+1);target.fillRect(p.x,p.y,zoom,zoom);}
                target.globalCompositeOperation='source-over';ctx.drawImage(zoneCanvas,0,0,w,h);
            }
        }else for(const[x,y]of zone.tiles){const p=screen(x,y+1);if(p.x< -zoom||p.y< -zoom||p.x>w||p.y>h)continue;ctx.fillRect(p.x,p.y,zoom,zoom);}
    }
    const draftColor=zoneColor({kind:$('zone-kind').value,requiresQuest:$('zone-kind').value==='no-fly'&&$('zone-quest').value});
    if(polygon.length){ctx.strokeStyle=draftColor;ctx.lineWidth=2;ctx.beginPath();polygon.forEach((v,i)=>{const p=screen(v.x,v.y);i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y);});if(hover){const p=screen(hover.x,hover.y);ctx.lineTo(p.x,p.y);}ctx.stroke();for(const v of polygon){const p=screen(v.x,v.y);ctx.fillStyle='#f7fafc';ctx.fillRect(p.x-3,p.y-3,6,6);}}
    if(hover&&(tool==='brush'||tool==='erase')){const p=screen(Math.floor(hover.x)+.5,Math.floor(hover.y)+.5);ctx.strokeStyle=tool==='erase'?'#f7fafc':draftColor;ctx.lineWidth=2;ctx.beginPath();ctx.arc(p.x,p.y,Number($('radius').value)*zoom,0,Math.PI*2);ctx.stroke();}
    $('scale').textContent=`64 tiles = ${Math.round(64*zoom)} px`;
}
new ResizeObserver(draw).observe(canvas);void load();draw();

export const editorDocument=()=>structuredClone(documentState);
