import {PAINT_PRESETS,colourHex,parsePaintColour,collectPaintPalette,createPalettePlan,createColourReplacePlan} from '/shared/paint.mjs';
import {paletteMesh} from '/MountAppearance.mjs';
const $=id=>document.getElementById(id);
export function createMountPaint({getMount,getMeshes,apply,onError,onPick}){
    let pending=null,request=0;
    const current=form=>pending?.[form]??getMount()?.palette?.[form]?.pairs??[];
    const parts=()=>Object.entries(getMeshes()).filter(([,mesh])=>mesh).map(([id,mesh])=>({id,mesh:paletteMesh(mesh,current(id))}));
    const run=fn=>async()=>{try{await fn();}catch(error){onError(error.message);}};
    function refresh(){
        const meshes=getMeshes(),ready=!!meshes.ground;
        const rows=ready?collectPaintPalette(parts()):[],selected=$('palette-source').value;
        $('palette-source').replaceChildren(...rows.map(row=>new Option(`${row.hex} (${row.count} faces)`,row.colour)));
        if(rows.some(r=>String(r.colour)===selected))$('palette-source').value=selected;
        $('palette-swatches').replaceChildren(...rows.slice(0,48).map(row=>{
            const b=document.createElement('button');b.className='palette-swatch';b.style.background=row.hex;b.title=`Replace ${row.hex}`;b.setAttribute('aria-label',b.title);b.onclick=()=>{$('palette-source').value=String(row.colour);};return b;
        }));
        for(const button of $('palette-presets').children)button.disabled=!ready;
        $('palette-source').disabled=$('palette-replace').disabled=!rows.length;
        $('palette-pick').disabled=$('palette-reset').disabled=!ready;
        $('palette-apply').disabled=!ready||!pending;$('palette-cancel').disabled=!pending;
    }
    function preview(plan){
        const meshes=getMeshes(),next={};
        for(const form of Object.keys(meshes)){
            if(!meshes[form])continue;
            const blocked=new Set(meshes[form].faces.filter((_,i)=>(meshes[form].textures?.[i]??-1)>=0).map(f=>f[3]));
            const swaps=new Map(plan.changes.filter(c=>c.partId===form).map(c=>[c.from,c.to]));
            const previous=new Map(current(form)),colours=new Set(meshes[form].faces.map(f=>f[3]));
            next[form]=[...colours].map(from=>{const before=previous.get(from)??from;return[from,blocked.has(from)?from:swaps.get(before)??before];}).filter(([a,b])=>a!==b);
        }
        pending=next;refresh();$('palette-status').textContent='Colour preview. Apply colours to keep it in this draft, or discard it.';
    }
    for(const palette of PAINT_PRESETS){
        const b=document.createElement('button');b.className='palette-preset';b.dataset.palette=palette.name;b.textContent=palette.name;
        const chips=document.createElement('span');chips.className='palette-chips';
        for(const c of palette.colours){const chip=document.createElement('i');chip.style.background=colourHex(c);chips.append(chip);}b.prepend(chips);
        b.onclick=run(()=>preview(createPalettePlan(parts(),palette.colours,{keepShading:$('palette-shading').checked,channel:$('palette-channel').value})));$('palette-presets').append(b);
    }
    $('palette-replace').onclick=run(()=>preview(createColourReplacePlan(parts(),Number($('palette-source').value),parsePaintColour($('palette-target').value))));
    $('palette-apply').onclick=run(async()=>{
        if(!pending)return;
        const preview=pending,id=++request;
        if(!await apply(preview,()=>id===request))return;
        if(pending===preview){
            pending=null;
            $('palette-status').textContent='Colours applied to this draft. Save the mount to use them in game.';
        }
        refresh();
    });
    $('palette-cancel').onclick=()=>{request++;pending=null;refresh();$('palette-status').textContent='Colour preview discarded.';};
    $('palette-reset').onclick=run(async()=>{
        pending=null;refresh();
        const id=++request;
        if(!await apply({flying:[],ground:[]},()=>id===request))return;
        refresh();
        if(!pending)$('palette-status').textContent='Original colours restored in this draft.';
    });
    $('palette-pick').onclick=()=>onPick();
    return {pairs:current,refresh,reset(){request++;pending=null;refresh();$('palette-status').textContent='Native textures are protected.';},pick(colour){$('palette-source').value=String(colour);$('palette-status').textContent=`Selected ${colourHex(colour)}. Choose its replacement below.`;}};
}
