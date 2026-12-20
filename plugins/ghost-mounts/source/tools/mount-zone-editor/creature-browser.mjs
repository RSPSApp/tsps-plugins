import {Viewport} from '/viewport.mjs';
const $=id=>document.getElementById(id);
export function createCreatureBrowser({api,apply,onError}) {
    const dialog=$('creature-browser');let generation=0,offset=0,total=0,active=null,lastFrame=0,visible=[];
    const element=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
    function pose(clip,time){let t=time%clip.frames.reduce((n,f)=>n+f.duration,0);for(const frame of clip.frames){t-=frame.duration;if(t<0)return frame;}return clip.frames[0];}
    function draw(preview,time){
        const frame=pose(preview.clip,time);preview.view.setItems([{id:'creature',mesh:{...preview.clip.mesh,vertices:frame.vertices,alpha:frame.alpha??preview.clip.mesh.alpha}}]);preview.view.draw(time);
    }
    async function picture(card,row,npc,sequence,label,request){
        const figure=element('figure'),canvas=element('canvas');canvas.width=180;canvas.height=140;canvas.setAttribute('aria-label',`${row.name}, ${label.toLowerCase()} preview`);
        const caption=element('figcaption',label);
        figure.append(canvas,caption);card.querySelector('.creature-pictures').append(figure);
        const loadClip=sequence=>api(`/api/studio/clip?actor=npc&npc=${npc}&sequence=${sequence}&preview=1`);
        let clip;
        try { clip=await loadClip(sequence); }
        catch (error) {
            if(row.motion!=='npc'||sequence<0||request!==generation)throw error;
            clip=await loadClip(-1);
            caption.textContent='Static pose';
            canvas.setAttribute('aria-label',`${row.name}, static pose preview`);
        }
        if(request!==generation||!dialog.open)return;
        const view=new Viewport(canvas,{passive:true});view.background='#d5dee5';view.gizmo=false;view.outline=false;view.yaw=.6;view.pitch=.13;
        view.setItems([{mesh:{...clip.mesh,vertices:clip.frames.flatMap(frame=>frame.vertices)}}]);view.fit();
        const preview={view,clip,card};visible.push(preview);draw(preview,0);canvas.dataset.ready='true';
    }
    async function load(){
        const request=++generation,anyNpc=$('creature-mode').value==='npc';
        visible=[];active=null;$('creature-grid').replaceChildren();$('creature-count').textContent=anyNpc?'Finding NPCs in the cache…':'Finding native walking and flying forms…';
        try{
            const data=await api(`/api/studio/creatures?mode=${$('creature-mode').value}&q=${encodeURIComponent($('creature-filter').value)}&offset=${offset}`);
            if(request!==generation)return;total=data.total;
            $('creature-count').textContent=total?`${total} ${anyNpc?'NPCs':'creatures'}`:
                anyNpc?'No NPCs found. Try another name or NPC ID.':'No matching creatures. Choose Any NPC to search the full cache.';
            $('creature-page').textContent=total?`${offset+1}–${Math.min(offset+data.rows.length,total)} of ${total}`:'0 creatures';
            $('creature-prev').disabled=offset===0;$('creature-next').disabled=offset+12>=total;
            const jobs=[];
            for(const row of data.rows){
                const card=element('button');card.className='creature-card';card.dataset.creatureKey=row.key;
                const title = row.motion==='npc'?`NPC ${row.sourceId}${row.sourceId===row.baseId?'':` · form ${row.baseId}`}`
                    :row.motion==='paired'?`Ground NPC ${row.baseId} / flight NPC ${row.flyingBaseId}`:`NPC ${row.flyingBaseId}`;
                card.setAttribute('aria-label',`Use ${row.name}, ${title}`);
                const pictures=element('div');pictures.className=row.motion==='npc'?'creature-pictures single':'creature-pictures';
                card.append(pictures,element('strong',row.name),element('small',title));
                card.onmouseenter=card.onfocus=()=>{active=card;};card.onclick=async()=>{dialog.close();try{await apply(row);}catch(error){onError?.(error.message);}};
                $('creature-grid').append(card);active??=card;
                if(row.motion==='npc'){
                    jobs.push(()=>picture(card,row,row.baseId,row.follow,row.follow<0?'Static pose':'Native motion',request));
                }else{
                    jobs.push(()=>picture(card,row,row.baseId,row.follow,row.motion==='paired'?'Walking':'Hovering',request));
                    jobs.push(()=>picture(card,row,row.flyingBaseId,row.fly,'Flying',request));
                }
            }
            // Two requests at a time bound model decoding and response memory.
            let cursor=0;await Promise.all([0,1].map(async()=>{while(cursor<jobs.length&&request===generation&&dialog.open){const job=jobs[cursor++];try{await job();}catch(error){if(request===generation)$('creature-count').textContent=`Preview unavailable: ${error.message}`;}}}));
        }catch(error){if(request===generation)$('creature-count').textContent=error.message;}
    }
    function tick(time){requestAnimationFrame(tick);if(!dialog.open||time-lastFrame<125)return;lastFrame=time;for(const p of visible)if(p.card===active)draw(p,time);}
    requestAnimationFrame(tick);
    function open(mode){$('creature-mode').value=mode;$('creature-filter').value='';dialog.showModal();offset=0;void load();}
    $('browse-creatures').onclick=()=>open('paired');
    $('browse-all-npcs').onclick=()=>open('npc');
    $('close-creatures').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{generation++;visible=[];});
    $('creature-mode').onchange=()=>{offset=0;void load();};let timer;
    $('creature-filter').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{offset=0;void load();},250);};
    $('creature-prev').onclick=()=>{offset=Math.max(0,offset-12);void load();};$('creature-next').onclick=()=>{offset+=12;void load();};
}
