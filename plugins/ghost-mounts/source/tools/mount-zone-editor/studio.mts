import {encodeModel} from './shared/model-codec.mjs';
import {boardingPlan,groundedMountSeat} from '../../client/game/plugins/mounts/MountGeometry.mjs';
import {seatHeightOffset,validateGroundSeatAnchor,validateJumpSeat} from '../../client/game/plugins/mounts/MountAppearance.mjs';
import {BURROW_DIRT_GRAPHIC_ID,BURROW_DIRT_WIDTH_SCALE,BURROW_DIRT_HEIGHT_SCALE} from '../../client/game/plugins/mounts/MountBurrow.mjs';
import {MountStudioCache, RigSequenceLoader} from './MountStudioCache.mts';
import {ModelData} from '../../client/rs/model/ModelData.ts';
import {CustomSeqFrameLoader} from '../../client/custom/animations/CustomSeqFrameLoader.ts';
import {RigAnimationRegistry, type RigAnimationRow} from '../../client/custom/animations/RigAnimationRegistry.ts';
import riderPoses from '../../server/plugins/world/data/mount-rider-poses.json';
import presets from '../../server/plugins/world/mounts/Presets.Mounts.js';
export const {DEFAULT_MOUNTS,BURROW_DESTINATIONS,validatePresets}=presets;
const { groundBoundsSequences, groundBoundsSource } = presets;
type NpcEntry = {
    id: number;
    name: string;
    modelIds: number[];
    transforms: number[];
};
type Point = [number, number, number];
type Triangle = [Point, Point, Point];
const roundSample = (value: number) => Math.round(value * 1000) / 1000 + 0;
const centroid = ([a,b,c]: Triangle): Point => [
    (a[0]+b[0]+c[0])/3, (a[1]+b[1]+c[1])/3, (a[2]+b[2]+c[2])/3,
];
const difference = (a: Point,b: Point): Point => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross = (a: Point,b: Point): Point => [
    a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0],
];
function unit(vector: Point): Point | undefined {
    const length=Math.hypot(...vector);
    if(length>1e-6)return [vector[0]/length,vector[1]/length,vector[2]/length];
}
function faceBasis([a,b,c]: Triangle): Triangle | undefined {
    const edge=unit(difference(b,a)),normal=unit(cross(difference(b,a),difference(c,a)));
    if(edge&&normal)return [edge,cross(normal,edge),normal];
}
function relativeFaceAngles(reference: Triangle,current: Triangle,riderYaw: number): [number,number] {
    // Express the idle up vector in the reference face basis and carry it to this frame.
    const up=[0,1,2].map(axis=>-reference.reduce((sum,row,i)=>sum+row[1]*current[i][axis],0));
    const yaw=riderYaw*Math.PI/180, c=Math.cos(yaw), s=Math.sin(yaw);
    const x=up[0]*c-up[2]*s, z=up[0]*s+up[2]*c;
    return [Math.atan2(z,Math.hypot(x,up[1])),Math.atan2(x,-up[1])].map(value=>
        roundSample(value*180/Math.PI)) as [number,number];
}
export class MountStudio {
    readonly cache:MountStudioCache;
    private clips=new Map<string,any>();
    private signatures=new Map<number,string>();
    private clipBytes=0;
    private dirtClip?: ReturnType<MountStudioCache['effect']>;
    private creatureRows:any[]|undefined;
    private npcEntries?: Map<number,NpcEntry>;
    private donors = new Map<number,number>();
    private motions = new Map<number,{walk:number;idle:number}>();
    constructor(root:string){
        this.cache=new MountStudioCache(root);
        const factory=this.factory();
        const sequences=new RigSequenceLoader(factory.getSeqTypeLoader(),this.cache.info);
        const frames=new CustomSeqFrameLoader(factory.getSeqFrameLoader());
        for(const row of riderPoses as (RigAnimationRow & {name:string})[]){
            RigAnimationRegistry.accept(row);
            this.cache.sequenceNames().set(row.id,row.name);
        }
        this.cache.factory=Object.assign(Object.create(factory),{
            getSeqTypeLoader:()=>sequences,getSeqFrameLoader:()=>frames,
        });
    }
    private factory(){return this.cache.factory;}
    private signature(id:number):string{
        if(this.signatures.has(id))return this.signatures.get(id)!;
        const seq=this.factory().getSeqTypeLoader().load(id);
        let signature;
        if(seq.isSkeletalSeq()){
            const base=this.factory().getSkeletalSeqLoader()?.load(seq.skeletalId)?.skeletalBase;
            if(!base)throw new Error('This animation has no available rig.');
            signature=JSON.stringify(['weighted',base.id,base.bones?.map((b:any)=>b.parentId)]);
        }else{
            const base=seq.frameIds?.length?this.factory().getSeqFrameLoader().load(seq.frameIds[0])?.base:undefined;
            if(!base)throw new Error('This animation has no playable frames.');
            signature=JSON.stringify([Array.from(base.types),base.labels.map((labels:any)=>Array.from(labels))]);
        }
        this.signatures.set(id,signature);return signature;
    }
    private npcIndex() {
        if (this.npcEntries) return this.npcEntries;
        const loader = this.factory().getNpcTypeLoader();
        const entries = new Map<number,NpcEntry>();
        for (let id = 0; id < loader.getCount(); id++) {
            try {
                const type = loader.load(id);
                if (!type.modelIds?.length && !type.transforms?.some((target:number) => target >= 0)) continue;
                const displayName = type.name?.replace(/<[^>]+>/g,'').trim();
                entries.set(id, {
                    id, name: displayName && displayName !== 'null' ? displayName : `NPC ${id}`,
                    modelIds: Array.from(type.modelIds ?? []),
                    transforms: Array.from(type.transforms ?? []),
                });
            } catch { /* Ignore unreadable cache entries. */ }
        }
        return this.npcEntries = entries;
    }
    private resolveDonor(id:number): number {
        const cached = this.donors.get(id);
        if (cached !== undefined) return cached;
        const entries = this.npcIndex();
        const seen = new Set<number>();
        function find(current:number): number {
            if (seen.has(current)) return -1;
            seen.add(current);
            const entry = entries.get(current);
            if (!entry) return -1;
            if (entry.modelIds.some(model => model >= 0)) return current;
            // Try the default morph first, then the available alternate forms.
            const targets = [entry.transforms.at(-1), ...entry.transforms.slice(0,-1)];
            for (const target of targets) {
                if (target === undefined || target < 0) continue;
                const donor = find(target);
                if (donor >= 0) return donor;
            }
            return -1;
        }
        const donor = find(id);
        this.donors.set(id, donor);
        return donor;
    }
    npc(id:number){
        const entry = this.npcIndex().get(id);
        const donor = this.resolveDonor(id);
        if (!entry || donor < 0) throw new Error('This NPC has no visible body model or usable form.');
        const type = this.factory().getNpcTypeLoader().load(donor);
        const names = this.cache.sequenceNames();
        const {walk,idle}=this.npcMotion(donor);
        return {id:donor,sourceId:id,name:entry.name,walk,idle,scale:type.widthScale||128,walkName:names.get(walk),idleName:names.get(idle),models:type.modelIds};
    }
    private npcMotion(id:number) {
        const cached=this.motions.get(id);
        if(cached)return cached;
        const factory=this.factory(),type=factory.getNpcTypeLoader().load(id),bas=factory.getBasTypeLoader();
        const available = (seq:number) => {
            try { if (seq >= 0) { this.signature(seq); return seq; } } catch { /* Use a static pose if this animation is unavailable. */ }
            return -1;
        };
        const motion={walk:available(type.getWalkSeqId(bas)),idle:available(type.getIdleSeqId(bas))};
        this.motions.set(id,motion);
        return motion;
    }
    compatible(sequence:number,npcId:number|null){
        if (sequence === -1) return npcId !== null;
        try{
            if (npcId === null) return this.signature(sequence) === this.signature(2266);
            const donor = this.resolveDonor(npcId);
            if(donor<0)return false;
            const npc = this.npcMotion(donor);
            const signature = this.signature(sequence);
            return [npc.walk,npc.idle].some(native => native >= 0 && signature === this.signature(native));
        }catch{return false;}
    }
    private creatureIndex(){
        if(this.creatureRows)return this.creatureRows;
        const loader=this.factory().getNpcTypeLoader(),names=(this.cache as any).sequenceNames() as Map<number,string>;
        const flight=(name:string)=>/fly|flying|flight|hover|soar|airborne/.test(name)&&!/death|attack|landing|land_|takeoff/.test(name);
        const ground=(name:string)=>/walk|crawl|scuttle|hop|waddle|scurry|run/.test(name)&&!flight(name);
        const tokens=(name:string)=>new Set(name.toLowerCase().split('_').filter(word=>word.length>2&&!/[0-9]/.test(word)&&!['npc','walk','walking','crawl','ready','idle','fly','flying','flight','hover','soar','airborne','update','run','giant','small','large','forward','backward'].includes(word)));
        const related=(a:string,b:string)=>{const right=tokens(b);return [...tokens(a)].some(word=>right.has(word));};
        const family=(name:string)=>name.toLowerCase().replace(/\bflying\b/g,'').replace(/[^a-z0-9]/g,'');
        const npcs:any[]=[],byName=new Map<string,any[]>();
        for(let id=0;id<loader.getCount();id++)try{
            const n=loader.load(id);
            if(!n.modelIds?.length||!n.name||n.name==='null'||n.name==='Hidden')continue;
            const row={id,name:n.name,walk:n.walkSeqId,idle:n.idleSeqId,models:n.modelIds,scale:n.widthScale,colour:n.recolorTo};
            npcs.push(row);const key=family(n.name);if(!byName.has(key))byName.set(key,[]);byName.get(key)!.push(row);
        }catch{/* Unavailable cache rows are not usable creatures. */}
        const rows:any[]=[],seen=new Set<string>();
        const add=(base:any,flying:any,known:any=null)=>{
            if(!base||!flying)return;
            const fly=known?.fly??flying.walk,follow=known?.follow??base.walk;
            if(fly<0||follow<0||!this.compatible(fly,flying.id)||!this.compatible(follow,base.id))return;
            const paired=known?known.baseId!==known.flyingBaseId:ground(names.get(follow)??'');
            const identity=JSON.stringify([base.models,base.colour,flying.models,flying.colour,follow,fly]);if(seen.has(identity))return;seen.add(identity);
            const fit=known&&Object.fromEntries(['riderX','riderY','riderZ','riderYaw','groundRiderX','groundRiderY','groundRiderZ',
                'poseSeq','poseFrame','mountSeq','mountDuration','settleDuration','approachSide','approachDistance','climbHeight',
                'climbDistance','seatAnchor','groundSeatAnchor','shadowFaces','walkBounds','jumpBounds','jumpSeq','jumpSeat','flightHandoffFrame','flightHandoffMinHeight']
                .filter(key=>known[key]!==undefined).map(key=>[key,known[key]]));
            rows.push({key:`${base.id}:${flying.id}`,name:known?.name??base.name,baseId:base.id,flyingBaseId:flying.id,
                follow,fly,idle:known?.idle??base.idle,scale:known?.scale??flying.scale,groundScale:known?.groundScale??base.scale,
                riderY:known?.riderY??128,flightHeight:known?.flightHeight??480,fit,
                motion:paired?'paired':'flying',recommended:!!known,
                walking:paired?[{id:follow,name:(names.get(follow)??`Animation ${follow}`).replaceAll('_',' ')}]:[],
                flying:[{id:fly,name:(names.get(fly)??`Animation ${fly}`).replaceAll('_',' ')}]});
        };
        for(const m of DEFAULT_MOUNTS.filter(m=>m.movement!=='ground'))add(npcs.find(n=>n.id===m.baseId),npcs.find(n=>n.id===m.flyingBaseId),m);
        for(const flying of npcs){
            if(!flight(names.get(flying.walk)??''))continue;
            const matching=byName.get(family(flying.name))?.find(n=>ground(names.get(n.walk)??'')&&related(names.get(n.walk)??'',names.get(flying.walk)??''));
            add(matching??flying,flying);
        }
        rows.sort((a,b)=>Number(b.recommended)-Number(a.recommended)||Number(b.motion==='paired')-Number(a.motion==='paired')||a.name.localeCompare(b.name)||a.baseId-b.baseId);
        return this.creatureRows=rows;
    }
    creatures({mode='paired',query='',offset=0}:{mode?:string;query?:string;offset?:number}={}){
        if (mode === 'npc') return this.anyNpcs(query,offset);
        const q=query.toLowerCase().trim(),rows=this.creatureIndex().filter(row=>(mode==='all'||row.motion===mode)&&(!q||`${row.name} ${row.baseId} ${row.flyingBaseId}`.toLowerCase().includes(q)));
        offset=Math.max(0,Math.floor(Number(offset)||0));return {total:rows.length,rows:rows.slice(offset,offset+12),offset};
    }
    private anyNpcs(query:string,offset:number){
        const q = query.trim().toLowerCase(), exact = /^\d+$/.test(q);
        const entries = [...this.npcIndex().values()].filter(entry =>
            (exact ? entry.id === Number(q) : entry.name.toLowerCase().includes(q)) && this.resolveDonor(entry.id) >= 0);
        entries.sort((a,b) => a.name.localeCompare(b.name) || a.id-b.id);
        offset = Math.max(0,Math.floor(Number(offset)||0));
        const rows = entries.slice(offset,offset+12).map(entry => {
            const npc = this.npc(entry.id);
            const follow = npc.walk >= 0 ? npc.walk : npc.idle;
            return {
                key:`npc:${entry.id}`, name:entry.name, sourceId:entry.id, baseId:npc.id, flyingBaseId:npc.id,
                follow, fly:follow, idle:npc.idle, scale:npc.scale, groundScale:npc.scale,
                riderY:128, flightHeight:480, motion:'npc', recommended:false,
            };
        });
        return {total:entries.length,rows,offset};
    }
    animations(q:string,npcId:number|null,role='',offset=0){
        const names=(this.cache as any).sequenceNames() as Map<number,string>,needle=q.trim().toLowerCase(),exact=/^\d+$/.test(needle);
        const npc = npcId === null ? null : this.npc(npcId);
        const rows=[];
        const candidates = new Map(names);
        if (exact) candidates.set(Number(needle), names.get(Number(needle)) ?? `Animation ${needle}`);
        for(const id of [npc?.walk,npc?.idle]) if(id!==undefined&&id>=0&&!candidates.has(id)) candidates.set(id,`Animation ${id}`);
        for(const [id,name] of candidates){
            if(exact?id!==Number(needle):needle&&!name.replaceAll('_',' ').toLowerCase().includes(needle.replaceAll('_',' ')))continue;
            const native = id === npc?.walk || id === npc?.idle;
            if(!needle&&!native&&role==='fly'&&!/fly|flight|hover|soar/.test(name))continue;
            if(!needle&&!native&&role==='jump'&&!/jump|leap|vault|hop/.test(name))continue;
            if(!needle&&!native&&role==='follow'&&(!/walk|crawl|hop|scuttle/.test(name)||/fly|flight|hover/.test(name)))continue;
            if(!this.compatible(id,npcId))continue;
            rows.push({id,name:name.replaceAll('_',' '),compatible:true});
        }
        offset=Math.max(0,Math.floor(Number(offset)||0));
        return {total:rows.length,rows:rows.slice(offset,offset+80),offset};
    }
    clip(npcId:number|null,sequence:number,preview=false){
        const key=`${npcId??'rider'}:${sequence}:${preview}`;
        if(this.clips.has(key))return this.clips.get(key).data;
        if(sequence>=0&&!this.compatible(sequence,npcId))throw new Error('This animation uses a different rig. Choose another animation or the matching NPC form.');
        let mesh:any;
        if(npcId===null)mesh=this.cache.mannequin().mesh;
        else{
            mesh=this.cache.describe('npc',npcId).mesh;
            const native=this.factory().getNpcTypeLoader().load(npcId);
            // Animate in native model units, then scale. This is the game renderer's order.
            mesh.vertices=mesh.vertices.map((v:number[])=>[v[0]*128/(native.widthScale||128),v[1]*128/(native.heightScale||128),v[2]*128/(native.widthScale||128)]);
        }
        let data;
        if(sequence<0)data={mesh,frames:[{vertices:mesh.vertices,duration:1000,nativeFrame:0}],length:1};
        else{
            const samples=Math.max(1,Math.min(preview?8:48,Math.floor(270000/mesh.vertices.length)));
            data=this.cache.animate(mesh,sequence,samples);
            data.frames=data.frames.map((frame:any,i:number)=>({...frame,nativeFrame:Math.floor(i*data.length/data.frames.length)}));
        }
        const bytes=Buffer.byteLength(JSON.stringify(data));
        if(bytes>24*1024*1024)throw new Error('This preview is too large. Choose a smaller NPC.');
        this.clips.set(key,{data,bytes});this.clipBytes+=bytes;
        while(this.clipBytes>32*1024*1024&&this.clips.size>1){const first=this.clips.keys().next().value!;this.clipBytes-=this.clips.get(first).bytes;this.clips.delete(first);}
        return data;
    }
    burrowClip() {
        if (this.dirtClip) return this.dirtClip;
        const effect = this.cache.effect(BURROW_DIRT_GRAPHIC_ID);
        const graphic = this.factory().getSpotAnimTypeLoader().load(BURROW_DIRT_GRAPHIC_ID);
        const width = BURROW_DIRT_WIDTH_SCALE / (graphic.widthScale || 128);
        const height = BURROW_DIRT_HEIGHT_SCALE / (graphic.heightScale || 128);
        const scale = ([x,y,z]: Point): Point => [x*width,y*height,z*width];
        return this.dirtClip = {
            ...effect,
            mesh: {...effect.mesh,vertices:effect.mesh.vertices.map(scale)},
            frames:effect.frames.map((frame: any,index: number)=>({...frame,
                nativeFrame:Math.floor(index*effect.length/effect.frames.length),vertices:frame.vertices.map(scale)})),
        };
    }
    transition(from:number,to:number,toFrame:number){
        const key=`transition:${from}:${to}:${toFrame}`;if(this.clips.has(key))return this.clips.get(key).data;
        if(!this.compatible(from,null)||!this.compatible(to,null))throw new Error('Choose compatible human poses for a transition.');
        const factory=this.factory(),source=factory.getSeqTypeLoader().load(from),target=factory.getSeqTypeLoader().load(to);
        const framesLoader=factory.getSeqFrameLoader(),a=framesLoader.load(source.frameIds[source.frameIds.length-1]),b=framesLoader.load(target.frameIds[Math.max(0,toFrame)]);
        if(!a||!b)throw new Error('A transition frame is missing.');
        const mesh=this.cache.mannequin().mesh,encoded=new Int8Array(encodeModel(mesh));
        const frames=[];
        for(let i=0;i<=20;i++){
            const model=ModelData.decode(encoded).light(factory.getTextureLoader(),64,850,-30,-50,-30);
            if(i===0)model.animate(a,undefined,false);else if(i===20)model.animate(b,undefined,false);else model.animateInterpolated(a,b,i/20,false);
            frames.push({duration:50,nativeFrame:i,alpha:Array.from(model.faceAlphas??[],(n:any)=>n&255),vertices:Array.from({length:model.verticesCount},(_,j)=>[model.verticesX[j],model.verticesY[j],model.verticesZ[j]])});
        }
        const data={mesh:this.cache.animate(mesh,from,1).mesh,frames,length:21},bytes=Buffer.byteLength(JSON.stringify(data));
        this.clips.set(key,{data,bytes});this.clipBytes+=bytes;
        while(this.clipBytes>32*1024*1024&&this.clips.size>1){const first=this.clips.keys().next().value!;this.clipBytes-=this.clips.get(first).bytes;this.clips.delete(first);}
        return data;
    }
    seatAnchor(npcId:number,sequence:number,face:number,referenceFrame:number){
        const clip=this.clip(npcId,sequence),triangle=clip.mesh.faces[face];
        if(!Number.isInteger(face)||!triangle)throw new Error('Choose a visible face on the creature’s back.');
        const samples=sequence===-1?clip:this.cache.sample(clip.mesh,sequence);
        if(!Number.isInteger(referenceFrame)||referenceFrame<0||referenceFrame>=samples.frames.length)throw new Error('Choose an available reference frame.');
        const heights=samples.frames.map((frame:any)=>Math.round(triangle.slice(0,3).reduce((sum:number,index:number)=>sum+frame.vertices[index][1],0)/3*1000)/1000);
        return {npcId,sequence,face,referenceFrame,heights};
    }
    private faceSamples(npcId: number,sequence: number,face: number): Triangle[] {
        const {mesh}=this.clip(npcId,-1,true),triangle=mesh.faces[face];
        if(!Number.isInteger(face)||!triangle)throw new Error('Choose a visible face on the creature’s back.');
        if(!Number.isInteger(sequence)||!this.compatible(sequence,npcId))throw new Error('Choose a ground animation for this creature’s rig.');
        const frames=sequence<0?[{vertices:mesh.vertices}]:this.cache.sample(mesh,sequence).frames;
        const indices=triangle.slice(0,3);
        return frames.map(({vertices}: {vertices: Point[]})=>indices.map((index: number)=>vertices[index]) as Triangle);
    }
    groundSeatAnchor(npcId: number,idle: number,follow: number,face: number,referenceFrame=0,rotationWeight=.6) {
        const idleFrames=this.faceSamples(npcId,idle,face);
        if(!Number.isInteger(referenceFrame)||!idleFrames[referenceFrame])throw new Error('Choose an available ground idle reference frame.');
        const reference=idleFrames[referenceFrame],origin=centroid(reference),startBasis=faceBasis(reference);
        if(!startBasis)throw new Error('Choose a ground back face with three distinct corners.');
        const tracks=[...new Set([idle,follow])].map(sequence=>{
            const frames=sequence===idle?idleFrames:this.faceSamples(npcId,sequence,face);
            const offsets: Point[]=[],angles: [number,number][]=[];
            for(const triangle of frames){
                const [x,y,z]=difference(centroid(triangle),origin);
                offsets.push([roundSample(x),roundSample(-y),roundSample(z)]);
                const posedBasis=faceBasis(triangle);
                angles.push(posedBasis?relativeFaceAngles(startBasis,posedBasis,0):angles.at(-1)??[0,0]);
            }
            return {sequence,offsets,angles};
        });
        return validateGroundSeatAnchor({npcId,face,referenceFrame,rotationWeight,tracks},{baseId:npcId,idle,follow});
    }
    jumpSeat(mount: any, face=mount.groundSeatAnchor?.face, referenceFrame=mount.groundSeatAnchor?.referenceFrame??0) {
        if(!Number.isInteger(mount.jumpSeq)||mount.jumpSeq<0)throw new Error('Choose a jump animation in Creature animations.');
        if(!Number.isInteger(face))throw new Error('Pick a ground back face before attaching the rider through the jump.');
        const reference=this.faceSamples(mount.baseId,mount.idle,face)[referenceFrame];
        if(!Number.isInteger(referenceFrame)||!reference)throw new Error('Choose an available ground idle reference frame.');
        const origin=centroid(reference),startBasis=faceBasis(reference);
        if(!startBasis)throw new Error('Choose a ground back face with three distinct corners.');
        const {jumpSeat}=mount;
        const offsets: Point[]=[],angles: [number,number][]=[];
        for(const triangle of this.faceSamples(mount.baseId,mount.jumpSeq,face)){
            const [x,y,z]=difference(centroid(triangle),origin);
            const scale=mount.groundScale/128;
            offsets.push([roundSample(x*scale),roundSample(-y*scale),roundSample(z*scale)]);
            const posedBasis=faceBasis(triangle);
            angles.push(posedBasis?relativeFaceAngles(startBasis,posedBasis,mount.riderYaw):angles.at(-1)??[0,0]);
        }
        return validateJumpSeat({
            npcId:mount.baseId, sequence:mount.jumpSeq, scale:mount.groundScale, offsets, angles,
            pivot:jumpSeat?.pivot, pitchWeight:jumpSeat?.pitchWeight, rollWeight:jumpSeat?.rollWeight,
        },mount);
    }
    palette(npcId:number,pairs:number[][]){
        if(!Array.isArray(pairs)||pairs.length>256||!pairs.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isInteger(n)&&n>=0&&n<=65535))||new Set(pairs.map(p=>p[0])).size!==pairs.length)throw new Error('Use up to 256 unique native colour swaps.');
        const native=this.factory().getNpcTypeLoader().load(npcId),mesh=this.cache.describe('npc',npcId).mesh;
        const used=new Set<number>([...mesh.faces.map((f:number[])=>f[3]),...pairs.flat()]);
        const recolorFrom=Array.from(native.recolorFrom??[]) as number[],recolorTo=Array.from(native.recolorTo??[]) as number[];
        const temps:number[]=[];let candidate=65535;
        for(const [from]of pairs){while(used.has(candidate)&&candidate>=0)candidate--;if(candidate<0)throw new Error('This palette has no free native colour slots.');temps.push(candidate);used.add(candidate);recolorFrom.push(from);recolorTo.push(candidate--);}
        for(let i=0;i<pairs.length;i++){recolorFrom.push(temps[i]);recolorTo.push(pairs[i][1]);}
        return {npcId,pairs,recolorFrom,recolorTo};
    }
    private groundBounds(mount: any, field: 'walkBounds' | 'jumpBounds') {
        const bounds = { width: 0, height: 0, length: 0 };
        const shadows = new Set<number>(mount.shadowFaces);
        const original = this.clip(mount.baseId, -1, true).mesh;
        for (const sequenceId of groundBoundsSequences(mount, field)) {
            const data = this.clip(mount.baseId, sequenceId);
            const exact = sequenceId < 0 || data.length <= 240 && data.length * original.vertices.length <= 3000000;
            const clip = sequenceId < 0 ? data : exact ? this.cache.sample(original, sequenceId) : data;
            const used = new Set<number>();
            clip.mesh.faces.forEach((face: number[], index: number) => {
                if (!shadows.has(index)) for (const vertex of face.slice(0, 3)) used.add(vertex);
            });
            const scale = mount.groundScale / 128;
            const padding = exact ? 0 : 32 * Math.max(1, scale);
            for (const frame of clip.frames) {
                for (const index of used) {
                    const [x, y, z] = frame.vertices[index];
                    bounds.width = Math.max(bounds.width, Math.ceil(Math.abs(x) * scale + padding));
                    bounds.height = Math.max(bounds.height, Math.ceil(-y * scale + padding));
                    bounds.length = Math.max(bounds.length, Math.ceil(Math.abs(z) * scale + padding));
                }
            }
        }
        return { ...bounds, measuredFor: groundBoundsSource(mount, field) };
    }
    private handoffHeight(mount: any) {
        const {mesh,frames}=this.clip(mount.flyingBaseId,mount.fly);
        const index=mount.flightHandoffFrame;
        const frame=frames.find((frame:any)=>frame.nativeFrame===index)??this.cache.sample(mesh,mount.fly).frames[index];
        if(!frame)throw new Error(`${mount.name}: the low-altitude flight frame does not exist.`);
        const shadows=new Set(mount.shadowFaces);
        let bottom=-Infinity;
        mesh.faces.forEach((face:number[],id:number)=>{
            if(shadows.has(id))return;
            for(const vertex of face.slice(0,3))bottom=Math.max(bottom,frame.vertices[vertex][1]*mount.scale/128);
        });
        const airSeat=mount.riderY+seatHeightOffset(mount,index);
        const height=Math.max(0,Math.ceil(bottom+airSeat-groundedMountSeat(mount).y+4));
        if(height+64>mount.flightHeight)throw new Error(`${mount.name}: raise flight height to at least ${height+64} units or choose a lower flight pose.`);
        return height;
    }
    validate(document:any){
        const checked=validatePresets(document, (id: number) => this.factory().getNpcTypeLoader().load(id).modelIds);
        const checkedItems=new Set<number>();
        for(const m of checked.mounts){
            const baseItemId=m.whistle?.baseItemId;
            if(baseItemId!==undefined&&!checkedItems.has(baseItemId)){
                try{this.cache.describe('item',baseItemId,'inventory');}
                catch{throw new Error(`${m.name}'s whistle appearance item ${baseItemId} has no inventory model in this cache.`);}
                checkedItems.add(baseItemId);
            }
            if(m.seatAnchor)m.seatAnchor=this.seatAnchor(m.flyingBaseId,m.fly,m.seatAnchor.face,m.seatAnchor.referenceFrame);
            if(m.groundSeatAnchor){
                const {face,referenceFrame,rotationWeight}=m.groundSeatAnchor;
                m.groundSeatAnchor=this.groundSeatAnchor(m.baseId,m.idle,m.follow,face,referenceFrame,rotationWeight);
            }
            if(m.palette){
                if(m.palette.flying.npcId!==m.flyingBaseId||m.palette.ground.npcId!==m.baseId)throw new Error(`${m.name}: choose the palette again for these creature forms.`);
                m.palette={flying:this.palette(m.flyingBaseId,m.palette.flying.pairs),ground:this.palette(m.baseId,m.palette.ground.pairs)};
            }
            if(m.shadowFaces?.some((face:number)=>!this.clip(m.flyingBaseId,-1,true).mesh.faces[face]))throw new Error(`${m.name}: choose shadow faces from the current riding model.`);
            const plan=boardingPlan(m);if(!plan.valid)throw new Error(`${m.name}: ${plan.error}`);
            for (const id of new Set<number>([m.baseId,m.flyingBaseId])) {
                if (this.npc(id).id !== id) throw new Error(`${m.name}: choose the visible form of this NPC first.`);
                this.clip(id,-1,true);
            }
            if(!this.compatible(m.follow,m.baseId)||!this.compatible(m.fly,m.flyingBaseId)||!this.compatible(m.idle,m.baseId))throw new Error(`${m.name}: a creature animation uses a different rig.`);
            if(m.flightHandoffFrame!==undefined)m.flightHandoffMinHeight=this.handoffHeight(m);
            if(![m.jumpSeq??-1,m.digNpcSeq??-1,m.emergeNpcSeq??-1].every(seq=>this.compatible(seq,m.baseId)))throw new Error(`${m.name}: choose jump and burrow animations for this creature's rig.`);
            m.walkBounds ??= this.groundBounds(m, 'walkBounds');
            m.jumpBounds ??= this.groundBounds(m, 'jumpBounds');
            if(m.whistle?.travelStyle==='burrow'&&m.digSeq>=0&&!this.compatible(m.digSeq,null))throw new Error(`${m.name}: choose a human animation for the rider's dig.`);
            if(!this.compatible(m.poseSeq,null)||!this.compatible(m.mountSeq,null))throw new Error(`${m.name}: choose human sitting and climbing animations.`);
            const seq=this.factory().getSeqTypeLoader().load(m.poseSeq),length=seq.isSkeletalSeq()?seq.getSkeletalDuration():seq.frameIds.length;
            if(m.poseFrame>=length)throw new Error(`${m.name}: the selected pose frame does not exist.`);
        }
        return checked;
    }
    close(){this.clips.clear();this.cache.close();}
}
