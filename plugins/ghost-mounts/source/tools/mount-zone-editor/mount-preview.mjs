import {boardingPlan,boardingPosition,flightHandoff,mountFlightBridge,riderPosition,sampleMountFrames} from '../../client/game/plugins/mounts/MountGeometry.mjs';
import {groundSeatOffset,groundSeatTilt,jumpSeatOffset,jumpSeatTilt,paletteMesh} from '../../client/game/plugins/mounts/MountAppearance.mjs';
import {actorPoseTilt} from '../../client/rs/model/ActorPoseTilt.mjs';
import {burrowBodyPose,burrowTraversalPosition,BURROW_EMERGE_START} from '../../client/game/plugins/mounts/MountBurrow.mjs';
import {FLIGHT_TAKEOFF_DELAY,FLIGHT_TAKEOFF_RISE_SPEED,flightLandingDuration,flightLandingProgress} from '../../client/game/plugins/mounts/MountFlight.mjs';

const clipLengths=new WeakMap();
function frameSample(clip,time,fixed=-1,loop=true){
    if(fixed>=0){
        const pose=clip.frames.reduce((best,frame)=>Math.abs(frame.nativeFrame-fixed)<Math.abs(best.nativeFrame-fixed)?frame:best,clip.frames[0]);
        return {pose,nativeFrame:pose.nativeFrame};
    }
    let lengths=clipLengths.get(clip);
    if(!lengths){
        lengths=clip.frames.map(frame=>frame.duration);
        clipLengths.set(clip,lengths);
    }
    const {frame,next,alpha}=sampleMountFrames(lengths,time,loop,1);
    const pose=clip.frames[frame],target=clip.frames[next];
    return {pose,target,alpha,nativeFrame:pose.nativeFrame,next:target.nativeFrame};
}
export function mountPreviewFrame(clip,time,fixed=-1){return frameSample(clip,time,fixed).pose;}
function mesh(clip,time,scale,offset=[0,0,0],yaw=0,fixed=-1,tilt,sample=frameSample(clip,time,fixed)){
    const {pose,target,alpha}=sample,a=yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    const tiltPoint=tilt&&actorPoseTilt(tilt);
    const vertices=pose.vertices.map((source,index)=>{
        const point=alpha?source.map((value,axis)=>value+(target.vertices[index][axis]-value)*alpha):source;
        const [x,y,z]=tiltPoint?tiltPoint(...point):point;
        return [(x*c+z*s)*scale+offset[0],y*scale-offset[1],(-x*s+z*c)*scale+offset[2]];
    });
    return {...clip.mesh,alpha:pose.alpha??clip.mesh.alpha,vertices};
}
function duration(clip){return clip?.frames.reduce((n,f)=>n+f.duration,0)||1;}
const JUMP_PREVIEW_MS=650;
export const JUMP_PREVIEW_HEIGHT=144;
const JUMP_PREVIEW_REACH=256;
const BURROW_TRAVERSE_TIME=1250;
const BURROW_SETTLE_TIME=250;
const BURROW_EMERGE_PAUSE=500;
const BURROW_EMERGE_TIME=900;
const LANDING_FORM_BLEND_HEIGHT=128;
const LANDING_PREVIEW_WAIT=700;
const TOUCHDOWN_HOLD=1000;
export function mountPreviewDismountTime(mount){
    return mount.movement==='ground'?0:LANDING_PREVIEW_WAIT+flightLandingDuration(mount.flightHeight)+TOUCHDOWN_HOLD;
}
export function mountPreviewDuration(m,clips,mode){
    const {flyClip,groundIdleClip,groundClip}=clips;
    const plan=boardingPlan(m);
    if(mode==='mount')return 1000+plan.walkDuration+m.mountDuration+m.settleDuration+1400;
    if(mode==='takeoff')return FLIGHT_TAKEOFF_DELAY+m.flightHeight/FLIGHT_TAKEOFF_RISE_SPEED+900;
    if(mode==='land')return LANDING_PREVIEW_WAIT+flightLandingDuration(m.flightHeight)+1200;
    if(mode==='dismount')return 1000+plan.walkDuration+m.mountDuration+m.settleDuration+mountPreviewDismountTime(m);
    if(mode==='jump')return JUMP_PREVIEW_MS+1100;
    if(mode==='burrow')return BURROW_TRAVERSE_TIME+BURROW_SETTLE_TIME*2;
    if(mode==='emerge')return 1800;
    return duration(mode==='fly'?flyClip:mode==='grounded'||mode==='idle'?groundIdleClip:groundClip);
}

export function mountPreviewScene(m,clips,{mode,elapsed,separateScales,picking,pairs}){
    const {flyClip,groundClip,jumpClip,digNpcClip,dirtClip,emergeClip,groundIdleClip,
        poseClip,climbClip,walkClip,settleClip,idleClip}=clips;
    const plan=boardingPlan(m),cycle=mountPreviewDuration(m,clips,mode),position=elapsed%cycle;
    const smooth=p=>{p=Math.min(1,Math.max(0,p));return p*p*(3-2*p);},sideYaw=m.approachSide==='left'?-90:m.approachSide==='right'?90:0;
    const groundMount=m.movement==='ground',flying=!groundMount&&flyClip;
    const flightHeight=flying?m.flightHeight:0;
    const inAir=flying&&mode==='fly';
    let creature=inAir?flyClip:groundClip,rider=poseClip,riderFrame=m.poseFrame,creatureScale=(inAir?m.scale:m.groundScale)/128;
    const sample=(clip,time,fixed,loop=true)=>{
        const current=frameSample(clip,time,fixed,loop);
        if(picking)return {...current,alpha:0};
        return current;
    };
    const airSample=inAir?sample(flyClip,elapsed):undefined;
    const seat=airSample?riderPosition(m,flightHeight,0,airSample.nativeFrame,1,airSample):plan.seat;
    let bodyOffset=[0,inAir?flightHeight:0,0],riderOffset=[seat.x,seat.y,seat.z],yaw=m.riderYaw;
    let creatureFrame,bodySample=airSample,form=inAir?'flying':'ground';
    let riderLoops=true;
    let phase=groundMount?'Riding':'Flying',riderTime=elapsed,creatureTime=elapsed,riderTilt,bodyBlend,handoff;
    const blendForms=flying&&separateScales===false&&flyClip.mesh.vertices.length===groundIdleClip.mesh.vertices.length;
    const bridge=blendForms?undefined:mountFlightBridge(m);
    const groundReference=m.groundSeatAnchor?.referenceFrame??0;
    const ground=frame=>{
        creature=groundIdleClip;creatureScale=m.groundScale/128;bodyOffset=[0,0,0];creatureFrame=frame;form='ground';
        bodySample=sample(groundIdleClip,elapsed,frame);
    };
    const groundedSeat=fixed=>{
        ground(fixed);
        const frame=bodySample.nativeFrame;
        const offset=groundSeatOffset(m,m.idle,frame,bodySample);
        riderOffset=[plan.seat.x,plan.seat.y,plan.seat.z].map((value,i)=>value+offset[i]);
        riderTilt=groundSeatTilt(m,m.idle,frame,bodySample);
        phase='Seated on the ground';
    };
    const airborneSeat=(elevation,formProgress=1,time=elapsed)=>{
        if(elevation<(bridge?.minHeight??0)){
            groundedSeat(groundReference);bodyOffset[1]=elevation;riderOffset[1]+=elevation;
            return;
        }
        creature=flyClip;creatureTime=time;creatureScale=m.scale/128;form='flying';creatureFrame=undefined;
        riderTilt=undefined;
        const weight=blendForms?smooth(formProgress):1;
        bodySample=sample(flyClip,time);
        const native=bodySample.nativeFrame;
        handoff=blendForms?undefined:flightHandoff(m,elevation,native,flyClip.skeletal,bodySample);
        const seat=riderPosition(m,elevation,0,native,weight,bodySample);
        bodyOffset=[handoff?.x??0,elevation+(handoff?.lift??0),handoff?.z??0];
        bodyBlend=weight<1?weight:undefined;
        const [groundX,groundY,groundZ]=groundSeatOffset(m,m.idle,mountPreviewFrame(groundIdleClip,0,groundReference).nativeFrame);
        riderOffset=[
            seat.x+(plan.seat.x+groundX-m.riderX)*(1-weight),
            seat.y+(plan.seat.y+groundY-m.riderY)*(1-weight),
            seat.z+(plan.seat.z+groundZ-m.riderZ)*(1-weight),
        ];
        if(handoff){
            const height=flyClip.skeletal?riderPosition(m,0,0,mountPreviewFrame(flyClip,0,handoff.frame).nativeFrame).y:handoff.seatHeight;
            riderOffset=[riderOffset[0]+handoff.x,bodyOffset[1]+height,riderOffset[2]+handoff.z];
        }
    };
    const blend=(progress,reverse=false)=>{
        const p=reverse?1-progress:progress,weight=smooth(p);
        const root=boardingPosition(m,'settle',p),frame=bodySample.nativeFrame;
        const offset=groundSeatOffset(m,m.idle,frame,bodySample),tilt=groundSeatTilt(m,m.idle,frame,bodySample);
        rider=settleClip;riderFrame=-1;riderTime=weight*(duration(settleClip)-1);
        riderLoops=false;
        riderOffset=[root.x,root.y,root.z].map((value,i)=>value+offset[i]*weight);
        riderTilt=tilt&&{...tilt,pitch:tilt.pitch*weight,roll:tilt.roll*weight};
        yaw=sideYaw+(m.riderYaw-sideYaw)*weight;
    };
    if(mode==='grounded'||mode==='idle')groundedSeat();
    if(mode==='ride'){
        bodySample=sample(groundClip,elapsed);
        const frame=bodySample.nativeFrame;
        const offset=groundSeatOffset(m,m.follow,frame,bodySample);
        riderOffset=riderOffset.map((value,i)=>value+offset[i]);
        riderTilt=groundSeatTilt(m,m.follow,frame,bodySample);
        phase='Riding on the ground';
    }
    if(mode==='follow'){creature=groundClip;creatureScale=m.groundScale/128;bodyOffset=[0,0,0];riderOffset=[m.approachDistance*128+150,0,0];rider=idleClip;riderFrame=-1;phase='Following';}
    if(mode==='burrow'||mode==='emerge'){
        const arrival=mode==='emerge';
        const clamp=value=>Math.max(0,Math.min(1,value));
        const progress=arrival
            ? position<BURROW_EMERGE_PAUSE ? .5+.19*position/BURROW_EMERGE_PAUSE
                : BURROW_EMERGE_START+(1-BURROW_EMERGE_START)*clamp((position-BURROW_EMERGE_PAUSE)/BURROW_EMERGE_TIME)
            : clamp((position-BURROW_SETTLE_TIME)/BURROW_TRAVERSE_TIME);
        const depth=Math.max(256,plan.seat.y+200,(m.jumpBounds?.height??m.walkBounds?.height??0)+32);
        const root=burrowTraversalPosition(progress,depth);
        const z=arrival?0:(.5-root.travel)*JUMP_PREVIEW_REACH;
        if(progress===0||progress===1){
            groundedSeat();bodyOffset[2]=z;riderOffset[2]+=z;
        }else{
            const burrow=burrowBodyPose(progress,m.digNpcSeq,m.emergeNpcSeq);
            if(burrow.hiddenRider){
                bodyOffset=[0,burrow.elevation,z];
                return {items:[{id:'dirt',mesh:mesh(dirtClip,0,1,bodyOffset,0,burrow.frame)}],
                    phase:'Underground',bodyOffset,cycle,position,nativeFrame:burrow.frame};
            }
            const digging=progress<BURROW_EMERGE_START;
            creature=(digging?digNpcClip:emergeClip)||groundIdleClip;
            creatureTime=burrow.clipProgress*(duration(creature)-1);
            bodySample=sample(creature,creatureTime,undefined,false);
            bodyOffset=[0,root.elevation,z];
            riderOffset=[plan.seat.x,plan.seat.y+root.elevation,plan.seat.z+z];
            phase=digging?'Digging':'Emerging';
        }
    }
    if(mode==='jump'){
        const p=Math.min(1,Math.max(0,(position-550)/JUMP_PREVIEW_MS));
        const jumpY=4*JUMP_PREVIEW_HEIGHT*p*(1-p),travelZ=(.5-p)*JUMP_PREVIEW_REACH;
        const active=p>0&&p<1,usesJumpSequence=active&&!!jumpClip;
        creature=active?(jumpClip||groundClip):groundIdleClip;
        creatureTime=usesJumpSequence?p*(duration(jumpClip)-1):elapsed;
        bodySample=sample(creature,creatureTime,undefined,!usesJumpSequence);
        const bodyFrame=bodySample.nativeFrame,sequence=active?m.follow:m.idle;
        const [seatX,seatY,seatZ]=usesJumpSequence
            ? jumpSeatOffset(m,bodyFrame,p,bodySample)
            : groundSeatOffset(m,sequence,bodyFrame,bodySample);
        riderTilt=usesJumpSequence?jumpSeatTilt(m,bodyFrame,p,bodySample):groundSeatTilt(m,sequence,bodyFrame,bodySample);
        bodyOffset=[0,jumpY,travelZ];
        riderOffset=[seat.x+seatX,seat.y+jumpY+seatY,seat.z+travelZ+seatZ];
        phase=p===0?'Ready to jump':p===1?'Landed':'Jumping';
    }
    if(mode==='mount'){
        const start=1000+plan.walkDuration,climbed=start+m.mountDuration,seated=climbed+m.settleDuration;
        const t=plan.valid?position:Math.min(position,climbed-.001);
        if(t<climbed){
            ground();yaw=sideYaw;riderFrame=-1;
            if(t<1000){const direction=m.approachSide==='right'?[1,0]:m.approachSide==='rear'?[0,1]:[-1,0];rider=walkClip;riderOffset=[plan.side.x+direction[0]*200*(1-t/1000),0,plan.side.z+direction[1]*200*(1-t/1000)];phase='Walking to the side';}
            else {const walking=t<start,p=walking?(t-1000)/Math.max(1,plan.walkDuration):(t-start)/m.mountDuration,root=boardingPosition(m,walking?'walk':'climb',p);riderOffset=[root.x,root.y,root.z];rider=walking?walkClip:climbClip;riderTime=walking?elapsed:p*(duration(climbClip)-1);riderLoops=walking;phase=walking?'Walking within climbing reach':plan.valid?'Climbing aboard':'Climb limit reached';}
        }else if(t<seated){ground();blend((t-climbed)/m.settleDuration);phase='Settling into the seat';}
        else groundedSeat();
    }
    if(mode==='takeoff'&&flying){
        if(position<FLIGHT_TAKEOFF_DELAY){
            groundedSeat(groundReference);
            if(blendForms)airborneSeat(0,position/FLIGHT_TAKEOFF_DELAY,0);
        }else{
            const flightTime=position-FLIGHT_TAKEOFF_DELAY;
            const elevation=Math.min(flightHeight,flightTime*FLIGHT_TAKEOFF_RISE_SPEED);
            airborneSeat(elevation,1,flightTime);
            phase=elevation<flightHeight?'Taking off':'Seated and flying';
        }
    }
    const landingDuration=flightLandingDuration(flightHeight);
    const touchdown=LANDING_PREVIEW_WAIT+landingDuration;
    const descending=()=>{
        const progress=flightLandingProgress(position-LANDING_PREVIEW_WAIT,landingDuration);
        const elevation=flightHeight*(1-smooth(progress));
        airborneSeat(elevation,elevation/LANDING_FORM_BLEND_HEIGHT);
        phase=progress>0?'Lowering to the ground':'Seated and flying';
    };
    if(mode==='land'){
        if(position<touchdown)descending();
        else groundedSeat();
    }
    if(mode==='dismount'){
        const grounded=mountPreviewDismountTime(m),unseated=grounded+m.settleDuration,down=unseated+m.mountDuration,away=down+plan.walkDuration,t=position;
        riderFrame=Math.max(0,m.poseFrame);
        if(!groundMount&&t<touchdown)descending();
        else if(t<grounded){groundedSeat();phase='Waiting after touchdown';}
        else {ground();if(t<unseated){blend((t-grounded)/m.settleDuration,true);phase='Leaving the seat';}
            else if(t<down){const p=(t-unseated)/m.mountDuration,root=boardingPosition(m,'climb',1-p);rider=climbClip;riderFrame=-1;riderTime=(1-p)*(duration(climbClip)-1);riderLoops=false;riderOffset=[root.x,root.y,root.z];yaw=sideYaw;phase='Climbing down';}
            else if(t<away){const p=(t-down)/Math.max(1,plan.walkDuration),root=boardingPosition(m,'walk',1-p);rider=walkClip;riderFrame=-1;riderTime=(1-p)*duration(walkClip)*.999;riderOffset=[root.x,0,root.z];yaw=sideYaw;phase='Stepping away';}
            else {rider=idleClip;riderFrame=-1;riderOffset=[plan.side.x,0,plan.side.z];yaw=sideYaw;phase='Standing beside the mount';}}
    }
    const body=paletteMesh(mesh(creature,creatureTime,creatureScale,bodyOffset,0,creatureFrame,undefined,bodySample),pairs(form));
    if(bodyBlend!==undefined){
        const grounded=mesh(groundIdleClip,0,creatureScale,bodyOffset,0,groundReference);
        body.vertices=body.vertices.map((point,i)=>point.map((value,axis)=>grounded.vertices[i][axis]*(1-bodyBlend)+value*bodyBlend));
    }
    if(handoff){
        const bridge=mesh(flyClip,0,creatureScale,bodyOffset,0,handoff.frame);
        body.vertices=body.vertices.map((point,i)=>point.map((value,axis)=>bridge.vertices[i][axis]*(1-handoff.blend)+value*handoff.blend));
    }
    const shadows=[];
    if((form==='flying'||groundMount&&mode!=='follow')&&m.shadowFaces?.length&&!picking){
        const faces=new Set(m.shadowFaces),shadow={...body,renderTypes:body.faces.map((_,i)=>faces.has(i)?0:2),vertices:body.vertices.map(v=>[v[0],0,v[2]])};
        body.renderTypes=body.faces.map((_,i)=>faces.has(i)?2:body.renderTypes?.[i]??0);shadows.push({id:'shadow',mesh:shadow});
    }
    const items=[{id:'mount',mesh:body},...shadows];
    if(!picking)items.push({id:'rider',mesh:mesh(rider,riderTime,1,riderOffset,yaw,riderFrame,riderTilt,
        sample(rider,riderTime,riderFrame,riderLoops))});
    return {items,phase,bodyOffset,cycle,position,nativeFrame:handoff?.blend===0?handoff.frame:
        (bodySample??sample(creature,creatureTime,creatureFrame)).nativeFrame};
}
