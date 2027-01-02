import {thumbnail} from '/viewport.mjs';
import {boardingPlan} from '/mount-geometry.mjs';
import {whistleValidation} from '/whistle-editor.mjs';
const $=id=>document.getElementById(id),copy=value=>structuredClone(value),sections=['creature','fit','motion','review'];
export function createMountLibrary({api,openEditor,readDraft,saved,setPreview,onReturn}){
    let saving=false,catalogue,revision,template,burrowDestinations=[],context=null,section='creature',step=0,chosen=false,dirty=false,generation=0,changeCount=0,deleting=null;
    const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
    const notice=text=>{$('notice').textContent=text;$('notice').hidden=!text;};
    async function write(next){const result=await api('/api/studio/presets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({document:next,revision})});catalogue=result.document;revision=result.revision;return catalogue;}
    function validation(){
        const m=readDraft();if(!m?.name?.trim())return 'Give this mount a name.';
        const minSpeed=m.movement==='ground'?1:3;
        if(!Number.isInteger(m.speed)||m.speed<minSpeed||m.speed>10)return `Choose a speed from ${minSpeed} to 10 tiles per tick.`;
        const plan=boardingPlan(m);return plan.valid?whistleValidation(m.whistle,m.movement,burrowDestinations):plan.error;
    }
    function renderFlow(){
        const wizard=context.workflow==='wizard',m=readDraft(),error=validation(),needsCreature=context.kind!=='edit'&&!chosen;
        $('flow-title').textContent=context.kind==='create'?'Create mount':context.kind==='replace'?`Replace ${context.originalName}`:`Edit ${m.name}`;
        $('editor-description').textContent=wizard?['Choose how your mount moves, then pick a creature.','Fit the rider and paint the creature.','Set up boarding, an inventory whistle and its destinations.','Review the mount before saving it to the game.'][step]:'Full editor. All settings are available below. Save applies this draft to the game.';
        for(const button of document.querySelectorAll('[data-workflow]'))button.setAttribute('aria-pressed',String(button.dataset.workflow===context.workflow));
        $('wizard-steps').hidden=!wizard;$('edit-tabs').hidden=wizard;$('wizard-controls').hidden=!wizard;
        $('mount-basics').hidden=wizard&&step!==3;
        for(const panel of document.querySelectorAll('[data-panel]')){
            panel.hidden=m.movement==='ground'&&panel.hasAttribute('data-flight-only')||
                (wizard?panel.dataset.panel!==sections[step]:panel.dataset.panel==='review');
        }
        for(const button of document.querySelectorAll('[data-editor-section]'))button.setAttribute('aria-pressed',String(button.dataset.editorSection===section));
        for(const[i,item]of [...$('wizard-steps').children].entries()){item.setAttribute('aria-current',i===step?'step':'false');item.classList.toggle('complete',i<step);}
        $('wizard-back').disabled=step===0;$('wizard-next').hidden=step===3;$('wizard-next').disabled=step===0&&!chosen||!!error;
        $('wizard-next').textContent=['Next: Fit rider','Next: Mounting','Next: Review',''][step];
        $('save').hidden=wizard;$('wizard-finish').hidden=!wizard||step!==3;$('wizard-finish').disabled=!!error||needsCreature||saving;$('wizard-finish').textContent=context.kind==='replace'?'Replace mount':context.kind==='edit'?'Save changes':'Create mount';$('save').disabled=!!error||needsCreature||saving;
        $('save').textContent=context.kind==='create'?'Create mount':context.kind==='replace'?'Replace mount':`Save changes${dirty?' *':''}`;
        $('library-back').disabled=saving;
        $('library-back').textContent=dirty?'Discard edits and return':'Back to library';
        $('editor-validation').textContent=error;$('editor-validation').hidden=!error;
        $('wizard-review').replaceChildren();
        if(wizard&&step===3){
            const list=node('dl');
            for(const[label,value]of [['Creature',$('npc-name').textContent],['Movement',m.movement==='ground'?'Ground':'Ground and flight'],['Travel speed',`${m.speed} tiles per tick`],['Seat height',`${m.riderY} model units`],['Climb limit',`${m.climbHeight} units / ${(m.climbDistance/128).toFixed(2)} tiles reach`],['Seat transition',`${m.settleDuration/1000} seconds, reversed on dismount`],['Whistle',m.whistle?`${m.name} whistle`:'None'],['Destinations',m.whistle?.destinations.map(stop=>stop.name).join(', ')||'None'],...(m.whistle?.destinations.length?[['Wilderness teleport limit',m.whistle.wildernessTeleportLevel?`Level ${m.whistle.wildernessTeleportLevel}`:'Disabled']]:[]),['Save result',context.kind==='replace'?`Replaces ${context.originalName}.`:'Adds a new mount to the game. Existing mounts are kept.']])list.append(node('dt',label),node('dd',value));
            $('wizard-review').append(node('h2','Review your mount'),list);
        }
    }
    function begin(kind,id,workflow=kind==='edit'?'full':$('new-workflow').value){
        if(saving||!catalogue||context)return;
        generation++;const existing=catalogue.mounts.find(m=>m.id===id);
        context={kind,id,workflow,originalName:existing?.name};dirty=false;chosen=kind==='edit';step=0;section='creature';notice('');
        const m=copy(existing??catalogue.mounts[0]??template);
        if(kind==='create'){m.id=`mount-${crypto.randomUUID()}`;m.name='New mount';m.whistle=null;}
        $('mount-library').hidden=true;$('editor-shell').hidden=false;$('library-back').hidden=false;$('create-mount').hidden=true;
        openEditor(m,kind!=='edit');renderFlow();setPreview('fly');
    }
    function cards(){
        const request=++generation,q=$('library-filter').value.trim().toLowerCase(),rows=catalogue.mounts.filter(m=>m.name.toLowerCase().includes(q));$('mount-cards').replaceChildren();
        $('library-count').textContent=`${catalogue.mounts.length} ${catalogue.mounts.length===1?'mount':'mounts'} available in game. Edit, replace or add any mount here.`;
        $('library-empty').hidden=rows.length>0;$('library-empty').textContent=q?'No mounts match this filter.':'No mounts yet. Create your first mount to get started.';
        const jobs=[];
        for(const m of rows){
            const card=node('article');card.className='mount-card';card.dataset.mountId=m.id;
            const ground=m.movement==='ground';
            const pictures=node('div');pictures.className=ground?'mount-card-pictures single':'mount-card-pictures';card.append(pictures);
            const forms=[[m.baseId,m.follow,'Ground']];
            if(!ground)forms.push([m.flyingBaseId,m.fly,'Flying']);
            for(const[npc,sequence,label]of forms){
                const figure=node('figure'),canvas=node('canvas'),caption=node('figcaption',`${label} (loading…)`);canvas.width=180;canvas.height=130;canvas.dataset.ready='false';canvas.setAttribute('aria-label',`${m.name} ${label.toLowerCase()}`);figure.setAttribute('aria-busy','true');figure.append(canvas,caption);pictures.append(figure);
                jobs.push(async()=>{
                    try{
                        const clip=await api(`/api/studio/clip?actor=npc&npc=${npc}&sequence=${sequence}&preview=1`);
                        if(request!==generation||!card.isConnected)return;
                        const view=thumbnail(canvas,{...clip.mesh,vertices:clip.frames[0].vertices,alpha:clip.frames[0].alpha});view.background='#d5dee5';view.draw(0);canvas.dataset.ready='true';caption.textContent=label;
                    }catch{
                        if(request===generation&&card.isConnected){canvas.dataset.ready='error';caption.textContent=`${label}: Preview unavailable`;}
                    }finally{figure.setAttribute('aria-busy','false');}
                });
            }
            card.append(node('h3',m.name),node('p',`${ground?'Ground':'Flying'} · ${m.speed} tiles per tick`));
            const actions=node('div');actions.className='buttons';
            for(const[action,label]of [['edit','Edit'],['replace','Replace'],['delete','Delete']]){const button=node('button',label);button.dataset.action=action;button.onclick=()=>action==='delete'?confirmDelete(m):begin(action,m.id);actions.append(button);}
            card.append(actions);$('mount-cards').append(card);
        }
        let cursor=0;void Promise.all([0,1].map(async()=>{while(cursor<jobs.length&&request===generation)await jobs[cursor++]();}));
    }
    function showLibrary(message=''){
        context=null;dirty=false;onReturn();$('editor-shell').hidden=true;$('mount-library').hidden=false;$('save').hidden=true;$('library-back').hidden=true;$('create-mount').hidden=false;$('flow-title').textContent='';$('library-filter').value='';notice(message);cards();
    }
    async function load(){const result=await api('/api/studio/presets');catalogue=result.document;revision=result.revision;template=result.template;burrowDestinations=result.burrowDestinations??[];showLibrary();}
    function confirmDelete(m){if(saving)return;deleting=m;$('delete-summary').textContent=`Delete ${m.name}? Riders will land safely and its companion will be removed.`;$('delete-error').textContent='';$('delete-mount').showModal();}
    const deleteDialog=$('delete-mount');
    $('confirm-delete').onclick=async()=>{
        if(saving||!deleting||!deleteDialog.open)return;
        const mount=deleting;
        saving=true;$('confirm-delete').disabled=$('cancel-delete').disabled=true;
        try{
            await write({...catalogue,mounts:catalogue.mounts.filter(m=>m.id!==mount.id)});
            deleteDialog.close();showLibrary(`Deleted ${mount.name}.`);
        }catch(error){$('delete-error').textContent=error.message;}
        finally{saving=false;$('confirm-delete').disabled=$('cancel-delete').disabled=false;}
    };
    deleteDialog.oncancel=event=>{if(saving)event.preventDefault();};
    $('cancel-delete').onclick=()=>{if(!saving)deleteDialog.close();};
    $('create-mount').onclick=()=>begin('create');$('library-back').onclick=()=>{if(!saving)showLibrary();};
    let timer;$('library-filter').oninput=()=>{clearTimeout(timer);timer=setTimeout(cards,180);};
    for(const button of document.querySelectorAll('[data-editor-section]'))button.onclick=()=>{section=button.dataset.editorSection;(button.dataset.editorTarget?$(button.dataset.editorTarget):document.querySelector(`fieldset[data-panel="${section}"]`)).scrollIntoView({block:'start',behavior:'smooth'});setPreview(section==='motion'?'mount':'fly');};
    for(const button of document.querySelectorAll('[data-workflow]'))button.onclick=()=>{context.workflow=button.dataset.workflow;renderFlow();};
    $('wizard-next').onclick=()=>{step=Math.min(3,step+1);renderFlow();setPreview(step===2?'mount':'fly');};$('wizard-back').onclick=()=>{step=Math.max(0,step-1);renderFlow();setPreview(step===2?'mount':'fly');};
    return {
        burrowDestinations:()=>burrowDestinations,
        hasCreature:()=>chosen,
        nextWhistleId(){
            const used=new Set(catalogue.mounts.map(m=>m.whistle?.itemId));
            let id=64710;
            while(used.has(id))id++;
            return id;
        },
        load,
        changed(){if(!context)return;dirty=true;changeCount++;renderFlow();},
        creatureChosen(){if(!context)return;chosen=true;dirty=true;changeCount++;renderFlow();},
        async save(){
            if(!context||validation()||saving||context.kind!=='edit'&&!chosen)return;
            const m=readDraft(),next=copy(catalogue),kind=context.kind,submitted=changeCount;
            if(kind==='create')next.mounts.push(m);
            else next.mounts[next.mounts.findIndex(a=>a.id===context.id)]=m;
            saving=true;renderFlow();
            try{
                await write(next);
                if(submitted!==changeCount){
                    context={...context,kind:'edit',id:m.id};
                    saved(null);
                }else{
                    dirty=false;
                    if(kind==='create'||kind==='replace')showLibrary(`${kind==='create'?'Created':'Replaced'} ${m.name}. It is now available in game.`);
                    else saved(copy(catalogue.mounts.find(a=>a.id===m.id)));
                }
            }finally{saving=false;if(context)renderFlow();}
        },
    };
}
