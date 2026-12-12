const $=id=>document.getElementById(id);
const integerInRange=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
const number=input=>input.value.trim()?Number(input.value):NaN;

const destinationKey=({x,y,z})=>`${x},${y},${z}`;
const supportsTeleport=mount=>!!mount&&(mount.movement!=='ground'||mount.whistle?.travelStyle==='burrow');

export function whistleValidation(whistle,movement,burrowDestinations=[]) {
    if (!whistle) return '';
    if (!integerInRange(whistle.itemId,50000,65534)) return 'Enter a whistle item ID from 50000 to 65534.';
    if (!integerInRange(whistle.baseItemId,0,49999)) return 'Enter a base item ID from the cache.';
    if (!integerInRange(whistle.dropOneIn,1,1000000)) return 'Enter a drop chance from 1 in 1 to 1 in 1,000,000.';
    if (whistle.dropNpcIds.length>32 || !whistle.dropNpcIds.every(id=>integerInRange(id,0,65534))) return 'Enter up to 32 drop NPC IDs, separated by commas.';
    if (new Set(whistle.dropNpcIds).size!==whistle.dropNpcIds.length) return 'Enter each drop NPC ID only once.';
    const burrowing=whistle.travelStyle==='burrow',level=whistle.wildernessTeleportLevel===undefined?0:whistle.wildernessTeleportLevel;
    if(burrowing&&movement!=='ground')return 'Choose a ground mount to use burrow travel.';
    if(!integerInRange(level,0,56))return 'Enter a Wilderness teleport level from 0 to 56.';
    if(!supportsTeleport({movement,whistle})&&(whistle.destinations.length||level))return 'Ground mounts need burrow travel to have destinations or a Wilderness teleport level.';
    const names=new Set(),reviewed=new Set(burrowDestinations.map(destinationKey)),selected=new Set();
    for (const stop of whistle.destinations) {
        const name=stop.name.trim().toLowerCase();
        if (!name || /[<>|\u0000-\u001f]/.test(name) || names.has(name)) return 'Give each teleport destination a unique name.';
        names.add(name);
        if(burrowing){
            const key=destinationKey(stop);
            if(!reviewed.has(key)||stop.wilderness)return 'Choose a reviewed public underground destination for each burrow stop.';
            if(selected.has(key))return 'Choose each underground destination once.';
            selected.add(key);
        }else if(!integerInRange(stop.x,0,16383)||!integerInRange(stop.y,0,6399)||stop.z!==0){
            return 'Enter ground-floor world coordinates for each standard teleport.';
        }
    }
    return '';
}

export function createWhistleEditor({getMount,nextItemId,getBurrowDestinations,changed,onStyleChange}) {
    function drawDestinations() {
        const mount=getMount(),list=$('whistle-destinations'),whistle=mount.whistle;
        const burrowing=whistle?.travelStyle==='burrow',reviewed=getBurrowDestinations(),canTeleport=supportsTeleport(mount);
        list.replaceChildren();
        $('whistle-add-stop').disabled=!whistle||!canTeleport||whistle.destinations.length>=4||burrowing&&!reviewed.length;
        $('whistle-destination-help').textContent=!canTeleport?'Ground mounts need burrow travel to use teleport destinations.':burrowing?
            'Burrow destinations come from reviewed public underground entrances.':
            'Choose open ground. Mark Wilderness destinations to show a confirmation before travel.';
        if (!whistle) return;
        for (const [index,stop] of whistle.destinations.entries()) {
            const row=document.createElement('fieldset'),legend=document.createElement('legend'),coordinates=document.createElement('div');
            row.className='whistle-destination';
            legend.textContent=`Destination ${index+1}`;
            coordinates.className='pair';
            const input=(label,key,properties={})=>{
                const field=document.createElement('input'),wrapper=document.createElement('label');
                Object.assign(field,{value:stop[key],...properties});
                field.oninput=()=>{
                    stop[key]=field.type==='checkbox'?field.checked:field.type==='number'?number(field):field.value;
                    changed();
                };
                wrapper.append(label,field);
                return wrapper;
            };
            coordinates.append(input('Map X','x',{type:'number',min:0,max:16383}),input('Map Y','y',{type:'number',min:0,max:6399}));
            const danger=input('Confirm Wilderness travel','wilderness',{type:'checkbox',checked:!!stop.wilderness});
            danger.className='check';
            danger.prepend(danger.lastElementChild);
            const remove=document.createElement('button');
            remove.type='button';
            remove.textContent='Remove destination';
            remove.onclick=()=>{whistle.destinations.splice(index,1);drawDestinations();changed();};
            row.append(legend);
            if(burrowing){
                const select=document.createElement('select'),label=document.createElement('label');
                select.add(new Option('Choose an underground entrance',''));
                for(const destination of reviewed)select.add(new Option(destination.name,destinationKey(destination)));
                const key=destinationKey(stop);
                select.value=reviewed.some(destination=>destinationKey(destination)===key)?key:'';
                select.onchange=()=>{
                    const destination=reviewed.find(destination=>destinationKey(destination)===select.value);
                    Object.assign(stop,destination??{name:'',x:null,y:null,z:null},{wilderness:false});
                    changed();
                };
                label.append('Underground entrance',select);
                row.append(label,remove);
            }else row.append(input('Destination name','name',{maxLength:40}),coordinates,danger,remove);
            list.append(row);
        }
    }
    function render(){
        const mount=getMount(),whistle=mount?.whistle;
        const style=$('whistle-travel-style'),burrowing=whistle?.travelStyle==='burrow';
        style.options[0].textContent=mount?.movement==='ground'?'Call only':'Standard teleport';
        style.options[1].disabled=mount?.movement!=='ground';
        style.value=burrowing?'burrow':'flight';
        $('burrow-animations').hidden=!burrowing;
        $('whistle-enabled').checked=!!whistle;
        $('whistle-fields').hidden=!whistle;
        if(whistle){
            $('whistle-item-id').value=String(whistle.itemId);
            $('whistle-base-id').value=String(whistle.baseItemId);
            $('whistle-drop-npcs').value=whistle.dropNpcIds.join(', ');
            $('whistle-drop-rate').value=String(whistle.dropOneIn);
            const level=$('whistle-wilderness-level');
            const value=whistle.wildernessTeleportLevel===undefined?0:whistle.wildernessTeleportLevel;
            level.value=String(value);
            level.disabled=!supportsTeleport(mount)&&value===0;
        }
        drawDestinations();
    }
    $('whistle-enabled').onchange=()=>{
        getMount().whistle=$('whistle-enabled').checked?
            {itemId:nextItemId(),baseItemId:10896,dropNpcIds:[],dropOneIn:512,wildernessTeleportLevel:0,destinations:[]}:null;
        render();
        changed();
        onStyleChange();
    };
    $('whistle-travel-style').onchange=()=>{
        getMount().whistle.travelStyle=$('whistle-travel-style').value;
        render();
        changed();
        onStyleChange();
    };
    for(const [id,key] of [['whistle-item-id','itemId'],['whistle-base-id','baseItemId'],['whistle-drop-rate','dropOneIn']]){
        $(id).oninput=()=>{getMount().whistle[key]=number($(id));changed();};
    }
    $('whistle-wilderness-level').oninput=()=>{
        const input=$('whistle-wilderness-level'),value=number(input),mount=getMount();
        mount.whistle.wildernessTeleportLevel=value;
        if(!supportsTeleport(mount)&&value===0)input.disabled=true;
        changed();
    };
    $('whistle-drop-npcs').oninput=()=>{
        const value=$('whistle-drop-npcs').value.trim();
        getMount().whistle.dropNpcIds=value?value.split(',').map(id=>/^\d+$/.test(id.trim())?Number(id):NaN):[];
        changed();
    };
    $('whistle-add-stop').onclick=()=>{
        const mount=getMount(),{destinations:stops,travelStyle}=mount.whistle;
        if (!supportsTeleport(mount)||stops.length>=4) return;
        const burrowing=travelStyle==='burrow';
        stops.push({name:'',x:burrowing?null:3222,y:burrowing?null:3218,z:burrowing?null:0,wilderness:false});
        drawDestinations();
        $('whistle-destinations').lastElementChild.querySelector('input,select').focus();
        changed();
    };
    return {render};
}
