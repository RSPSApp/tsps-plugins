export default function(require, pluginBase) { const module = {exports:{}};
"use strict";var _=Object.defineProperty;var se=Object.getOwnPropertyDescriptor;var ae=Object.getOwnPropertyNames;var ce=Object.prototype.hasOwnProperty;var X=(o,l,e)=>()=>{if(e)throw e[0];try{return o&&(l=o(o=0)),l}catch(t){throw e=[t],t}};var H=(o,l)=>{for(var e in l)_(o,e,{get:l[e],enumerable:!0})},ue=(o,l,e,t)=>{if(l&&typeof l=="object"||typeof l=="function")for(let i of ae(l))!ce.call(o,i)&&i!==e&&_(o,i,{get:()=>l[i],enumerable:!(t=se(l,i))||t.enumerable});return o};var le=o=>ue(_({},"__esModule",{value:!0}),o);var B=X(()=>{"use strict";if(typeof document<"u"){let o=document.createElement("style");o.textContent=`/* On-screen joystick. The wrapper is inert; only the stick base takes touches. */
.touch-controls {
    --stick-size: calc(72px * var(--touch-ui-scale, 1));
    --knob-size: calc(31.2px * var(--touch-ui-scale, 1));
    --stick-offset: calc(16px * var(--touch-ui-scale, 1));
    position: absolute;
    inset: 0;
    z-index: 12;
    pointer-events: none;
}

/* Portrait Mode: a smaller stick on the left, just above the minimap and orbs (--hud-inset is
   the bottom HUD's height), and the action button above the side panel. */
.touch-controls.portrait {
    --stick-size: calc(50.4px * var(--touch-ui-scale, 1));
    --knob-size: calc(21.6px * var(--touch-ui-scale, 1));
    --stick-offset: calc(8px * var(--touch-ui-scale, 1));
}

.touch-joystick {
    position: absolute;
    left: calc(var(--stick-offset) + env(safe-area-inset-left, 0px));
    bottom: calc(var(--hud-inset, 0px) + var(--stick-offset) + env(safe-area-inset-bottom, 0px));
    width: var(--stick-size);
    height: var(--stick-size);
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    border: calc(1.2px * var(--touch-ui-scale, 1)) solid rgba(255, 255, 255, 0.25);
    background: rgba(0, 0, 0, 0.25);
    opacity: 0.7;
    pointer-events: auto;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    transition: opacity 0.15s;
}

.touch-joystick.is-active {
    opacity: 1;
}

.touch-joystick-knob {
    width: var(--knob-size);
    height: var(--knob-size);
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.45);
    box-shadow: 0 calc(2px * var(--touch-ui-scale, 1)) calc(6px * var(--touch-ui-scale, 1)) rgba(0, 0, 0, 0.4);
    pointer-events: none;
    transition: transform 0.12s ease-out;
}

/* Follow the finger directly; only the spring back to centre animates. */
.touch-joystick.is-active .touch-joystick-knob {
    transition: none;
}

/* Action button: bottom right, just left of the mobile tab stones. Its column reaches the top
   so a long list of options scrolls instead of running off screen. */
.touch-action {
    position: absolute;
    top: calc(var(--stick-offset) + env(safe-area-inset-top, 0px));
    right: calc(var(--stones-inset, 0px) + var(--stick-offset) + env(safe-area-inset-right, 0px));
    bottom: calc(var(--hud-inset, 0px) + var(--stick-offset) + env(safe-area-inset-bottom, 0px));
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    align-items: flex-end;
    gap: calc(8px * var(--touch-ui-scale, 1));
    pointer-events: none;
}

.touch-action-button,
.touch-action-option {
    pointer-events: auto;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    color: #fff;
    /* The game's own fonts (index.css), with its hard one-pixel shadow. */
    font-family: "OSRS Bold", sans-serif;
    text-shadow: 1px 1px 0 #000;
}

.touch-action-button {
    flex-shrink: 0;
    width: calc(84px * var(--touch-ui-scale, 1));
    height: calc(84px * var(--touch-ui-scale, 1));
    padding: calc(6px * var(--touch-ui-scale, 1));
    border-radius: 50%;
    border: calc(2px * var(--touch-ui-scale, 1)) solid rgba(255, 255, 255, 0.35);
    background: rgba(0, 0, 0, 0.45);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: calc(2px * var(--touch-ui-scale, 1));
    overflow: hidden;
}

.touch-action-button:active {
    background: rgba(255, 255, 255, 0.25);
}

.touch-action-option-label {
    font-size: calc(16px * var(--touch-ui-scale, 1));
    line-height: 1.1;
}

/* Names in the game's own menu colours: cyan objects, yellow NPCs, orange items. */
.touch-action-target {
    color: #0ff;
    font-family: "OSRS Small", sans-serif;
    font-size: calc(14px * var(--touch-ui-scale, 1));
    line-height: 1.1;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.touch-action-target.is-npc {
    color: #ff0;
}

.touch-action-target.is-obj {
    color: #ff9040;
}

.touch-action-list {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: calc(4px * var(--touch-ui-scale, 1));
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    pointer-events: auto;
    touch-action: pan-y;
}

.touch-action-option {
    flex-shrink: 0;
    touch-action: pan-y;
    padding: calc(10px * var(--touch-ui-scale, 1)) calc(14px * var(--touch-ui-scale, 1));
    border-radius: calc(8px * var(--touch-ui-scale, 1));
    border: 1px solid rgba(255, 255, 255, 0.3);
    background: rgba(0, 0, 0, 0.7);
    font-size: calc(16px * var(--touch-ui-scale, 1));
    text-align: left;
    white-space: nowrap;
}

.touch-action-option .touch-action-target {
    font-family: inherit;
    font-size: calc(16px * var(--touch-ui-scale, 1));
}

/* Keep each portrait control above its matching side when the HUD is swapped. */
.portrait-left-handed .touch-controls.portrait .touch-joystick {
    left: auto;
    right: calc(var(--stick-offset) + env(safe-area-inset-right, 0px));
}

.portrait-left-handed .touch-controls.portrait .touch-action {
    right: auto;
    left: calc(var(--stick-offset) + env(safe-area-inset-left, 0px));
    align-items: flex-start;
}
`,document.head.append(o)}});var J={};H(J,{TouchJoystick:()=>ge});function ge({plugin:o}){let l=(0,g.useCallback)(c=>o.subscribe(c),[o]),e=(0,g.useCallback)(()=>o.getUiState(),[o]),t=(0,g.useSyncExternalStore)(l,e,e),[i,n]=(0,g.useState)(null),r=(c,d,f)=>{let p=f.getBoundingClientRect(),h=pe*(p.width>0?Math.min(p.width,p.height)/he:1),x=c-(p.left+p.width/2),E=d-(p.top+p.height/2),z=(0,V.isIosLandscapeRotated)(),w=z?E:x,C=z?-x:E,P=Math.hypot(w,C);P>h&&(w*=h/P,C*=h/P),n({x:w,y:C}),Math.hypot(w,C)<h*fe?o.steer(0,0):o.steer(-C/h,w/h)},u=c=>{c.preventDefault(),c.stopPropagation();try{c.currentTarget.setPointerCapture(c.pointerId)}catch{}r(c.clientX,c.clientY,c.currentTarget)},a=c=>{c.currentTarget.hasPointerCapture(c.pointerId)&&(c.preventDefault(),c.stopPropagation(),r(c.clientX,c.clientY,c.currentTarget))},s=c=>{c.preventDefault(),c.stopPropagation(),n(null),o.release()};return t.visible?(0,m.jsxs)("div",{className:`touch-controls${t.portrait?" portrait":""}`,style:{"--hud-inset":`${t.hudInset}px`,"--touch-ui-scale":t.scale},children:[(0,m.jsx)("div",{className:`touch-joystick${i?" is-active":""}`,role:"group","aria-label":"Movement joystick",onPointerDown:u,onPointerMove:a,onPointerUp:s,onPointerCancel:s,onLostPointerCapture:s,onContextMenu:c=>c.preventDefault(),children:(0,m.jsx)("span",{className:"touch-joystick-knob",style:i?{transform:`translate(${i.x}px, ${i.y}px)`}:void 0})}),t.action&&(0,m.jsx)(be,{plugin:o,action:t.action,stonesInset:t.stonesInset})]}):null}function be({plugin:o,action:l,stonesInset:e}){let[t,i]=(0,g.useState)(!1),n=(0,g.useRef)(void 0),r=l.options.map(d=>`${d.option} ${d.target}`).join("|");(0,g.useEffect)(()=>i(!1),[r]),(0,g.useEffect)(()=>()=>{window.clearTimeout(n.current),o.pin(!1)},[o]);let u=()=>{i(!1),o.pin(!1)},a=d=>{M(d),o.pin(!0),window.clearTimeout(n.current),n.current=window.setTimeout(()=>{n.current=void 0,i(!0)},me)},s=d=>{M(d),n.current!==void 0&&(window.clearTimeout(n.current),n.current=void 0,t||o.interact(l.options[0].id),u())},c=()=>{window.clearTimeout(n.current),n.current=void 0,t||o.pin(!1)};return(0,m.jsxs)("div",{className:"touch-action",style:{"--stones-inset":`${e}px`},children:[t&&(0,m.jsx)("div",{className:"touch-action-list",role:"menu",children:l.options.map(({option:d,target:f,id:p})=>(0,m.jsxs)("button",{type:"button",role:"menuitem",className:"touch-action-option",onPointerDown:h=>h.stopPropagation(),onClick:h=>{M(h),o.interact(p),u()},onContextMenu:M,children:[d," ",(0,m.jsx)("span",{className:`touch-action-target is-${l.kind}`,children:f})]},p))}),(0,m.jsxs)("button",{type:"button",className:"touch-action-button",onPointerDown:a,onPointerUp:s,onPointerCancel:c,onContextMenu:M,children:[(0,m.jsx)("span",{className:"touch-action-option-label",children:l.options[0].option}),(0,m.jsx)("span",{className:`touch-action-target is-${l.kind}`,children:l.options[0].target})]})]})}var g,V,m,pe,he,fe,me,M,Z=X(()=>{"use strict";g=require("react"),V=require("game/InputManager");B();m=require("react/jsx-runtime"),pe=44,he=120,fe=.2,me=250,M=o=>{o.preventDefault(),o.stopPropagation()}});var Se={};H(Se,{TouchControlsPlugin:()=>I,WALK_HERE_ID:()=>T});module.exports=le(Se);var q=require("game/data/ground/GroundItemStore"),Q=require("runelite/client/plugins/Plugin"),ee=require("runelite/client/config/ConfigManager"),O=require("runelite/client/plugins/PluginInjector"),v=require("game/ClientState"),te=require("game/login/GameState"),ne=require("custom/npcs/NpcModelOverrideRegistry"),ie=require("game/menu/WorldMenuBuilder"),W=require("game/NpcOpsVisibility"),G=require("game/GroundObjOpsVisibility");function D(o){return String(o??"").replace(/<[^>]*>/g,"")}var j=require("rs/MathConstants"),F=require("rs/cs2/ClientType"),oe=require("game/widgets/MobileHudLayout"),k=require("game/plugins/portraitmode/PortraitLayout"),U=require("ui/menu/MenuAction"),b=require("ui/menu/MenuState"),re=require("ui/menu/menuTransforms"),S=require("rs/MenuEntry"),R=require("react");var A=require("runelite/client/config/ConfigItem"),y={DEFAULT:"DEFAULT",ON:"ON",OFF:"OFF"},L=(0,A.ConfigGroup)("touchcontrols",{padMode:(0,A.ConfigItem)({name:"Show the joystick",description:"Default shows the joystick on touch-first devices; On forces it on any device; Off hides it.",position:0,enum:{Default:y.DEFAULT,On:y.ON,Off:y.OFF},default:y.DEFAULT})});function Y(o,l){let{sizeX:e,sizeY:t}=l.size(o.id),[i,n]=o.rotation&1?[t,e]:[e,t];return{x0:o.tileX,y0:o.tileY,x1:o.tileX+Math.max(1,i)-1,y1:o.tileY+Math.max(1,n)-1}}function N(o,l){let e=l.current(o.id);if(!e||!e.name||e.name==="null")return;let t=l.opFlags(o.tileX,o.tileY,o.id),i=[];return e.actions.forEach((n,r)=>{n&&r<5&&(t===void 0||t&1<<r)&&i.push({option:n,actionIndex:r})}),i.length?{kind:"loc",loc:o,name:e.name,options:i}:void 0}function de(o){return o.shape===0?[o.rotation&3]:o.shape===2?[o.rotation&3,o.rotation+1&3]:[]}function K(o,l){let{fromX:e,fromY:t,toX:i,toY:n,level:r}=o;for(let[u,a,s,c]of[[e,t,i,n],[i,n,e,t]]){let d=[s<u?0:s>u?2:-1,c>a?1:c<a?3:-1];for(let f of l.locsAtTile(u,a,r)){let h=f.shape===9||de(f).some(x=>d.includes(x))?N(f,l):void 0;if(h)return h}}for(let u=i;u>i-5;u--)for(let a=n;a>n-5;a--)for(let s of l.locsAtTile(u,a,r)){if(s.shape!==10&&s.shape!==11&&s.shape!==22)continue;let c=Y(s,l);if(i<c.x0||i>c.x1||n<c.y0||n>c.y1)continue;let d=N(s,l);if(d)return d}}function $(o,l,e,t,i){if(i!==o.plane||!l.locsAtTile(o.tileX,o.tileY,o.plane).some(s=>s.id===o.id&&s.shape===o.shape&&s.rotation===o.rotation))return!1;let r=Y(o,l),u=Math.max(r.x0-e,0,e-r.x1),a=Math.max(r.y0-t,0,t-r.y1);return Math.max(u,a)<=1}var ye=(0,R.lazy)(()=>Promise.resolve().then(()=>(Z(),J)).then(o=>({default:o.TouchJoystick}))),ve=[b.MenuOpcode.GameObjectFirstOption,b.MenuOpcode.GameObjectSecondOption,b.MenuOpcode.GameObjectThirdOption,b.MenuOpcode.GameObjectFourthOption,b.MenuOpcode.GameObjectFifthOption],Te=[b.MenuOpcode.NpcFirstOption,b.MenuOpcode.NpcSecondOption,b.MenuOpcode.NpcThirdOption,b.MenuOpcode.NpcFourthOption,b.MenuOpcode.NpcFifthOption],xe=F.MOBILE_ROOT_INTERFACE<<16|50,T=-1,ke=300,we=.8,Ce=1500;function Me(){if(typeof window>"u"||typeof navigator>"u")return!1;let o=new URLSearchParams(window.location.search);return o.get("touch")==="0"?!1:o.get("touch")==="1"?!0:typeof window.matchMedia=="function"&&window.matchMedia("(pointer: coarse)").matches&&window.matchMedia("(hover: none)").matches}var I=class extends Q.Plugin{constructor(e){super();this.touchDevice=Me();this.listeners=new Set;this.suspended=!1;this.pinned=!1;this.npcScanKey="";this.itemsKey="";this.gameTicks=0;this.padMode=y.DEFAULT;this.uiState={scale:1,visible:!1,stonesInset:0,portrait:!1,hudInset:0};this.uiKey="";this.client=e??(0,O.inject)(O.CLIENT_TOKEN);try{this.configManager=(0,O.inject)(ee.ConfigManager)}catch{}this.readConfig()}onConfigChanged(e){e.getGroup()===L.group&&(this.readConfig(),this.publish())}readConfig(){this.padMode=this.configManager?.getConfig(L).padMode()??y.DEFAULT}renderHud(e){return(0,R.createElement)(ye,{plugin:this})}subscribe(e){return this.listeners.add(e),()=>{this.listeners.delete(e)}}getUiState(){return this.uiState}steer(e,t){this.suspended||!this.canMove()||(this.stick={forward:e,right:t},this.drive())}release(){this.suspended=!1,this.stick&&(this.stick=void 0,this.heading=void 0,this.stopWalking())}pin(e){this.pinned=e}interact(e){let t=this.focus,i=t?.options[e];if(!t||!(i||e===T)||!this.canMove())return;if(this.stick&&(this.suspended=!0,this.heading=void 0,this.stopWalking()),!i){let u=this.targetTile(t);if(!u)return;let a=[u.x-v.ClientState.baseX,u.y-v.ClientState.baseY,b.MenuOpcode.WalkHere,0,"Walk here",""];this.client.menuAction?this.client.menuAction(...a):((0,U.menuAction)(a[0],a[1],a[2],a[3],-1,a[4],a[5],0,0),v.ClientState.mouseCrossState=100);return}if(t.kind==="obj"){let{stack:u,option:a,actionIndex:s}=t.options[e];a.toLowerCase()==="take"?this.client.takeGroundItem?.(u):this.client.groundItemOption?.(u,a,s+1);return}let{actionIndex:n}=i,r=t.kind==="loc"?[t.loc.tileX-v.ClientState.baseX,t.loc.tileY-v.ClientState.baseY,ve[n],t.loc.id,i.option,t.name]:[(this.playerTile()?.x??0)-v.ClientState.baseX,(this.playerTile()?.y??0)-v.ClientState.baseY,Te[n],t.serverId,i.option,t.name];this.client.menuAction?this.client.menuAction(...r):((0,U.menuAction)(r[0],r[1],r[2],r[3],-1,r[4],r[5],0,0),v.ClientState.mouseCrossState=100)}onClientTick(){this.stick&&!this.suspended&&(this.canMove()?this.drive():this.release()),this.updateFocus(),this.publish()}onGameTick(){this.gameTicks++}locOutlines(){let e=this.highlighted();return e?.focus.kind==="loc"?[{loc:e.focus.loc,...e.style}]:[]}npcOutlines(){let e=this.highlighted();return e?.focus.kind==="npc"?[{ecsId:e.focus.ecsId,serverId:e.focus.serverId,...e.style}]:[]}highlighted(){let e=this.client.clientPlugins?.interactHighlightConfig();if(!(!this.focus||!this.uiState.action||!e?.enabled||!e.showHover))return{focus:this.focus,style:{color:e.hoverColor,alpha:.45,width:2}}}async shutDown(){this.release(),this.focus=void 0,this.publish()}stopWalking(){this.client.stopKeyboardMovement?.()}drive(){let{forward:e,right:t}=this.stick;if(!e&&!t){this.heading=void 0,this.stopWalking();return}let i=this.client.camera,n=i.yaw*j.RS_TO_RADIANS,r=Math.sin(n)*e+Math.cos(n)*t,u=Math.cos(n)*e-Math.sin(n)*t;this.heading={dx:r,dy:u};let a=Math.round(Math.atan2(t,e)/j.RS_TO_RADIANS);this.client.setKeyboardMovement?.(r,u,!!this.client.runMode,i.getYaw()+1024+a&2047)}updateFocus(){let e=this.world(),t=this.playerTile();if(!e||!t||this.client.gameState!==te.GameState.LOGGED_IN){this.focus=void 0,this.npcUnder=void 0,this.itemsUnder=void 0,this.itemsKey="";return}if(W.npcOpsVisibility.hidden&&this.focus?.kind==="npc"&&(this.focus=this.npcUnder=void 0),G.groundObjOpsVisibility.hidden&&this.focus?.kind==="obj"&&(this.focus=this.itemsUnder=void 0,this.itemsKey=""),this.pinned&&this.focus)return;let i=`${t.x},${t.y},${t.plane},${this.gameTicks},${this.client.groundItems?.getVersion()}`;if(i!==this.npcScanKey){this.npcScanKey=i;let r=this.npcAt(t.x,t.y,t.plane);r&&r.serverId!==this.npcUnder?.serverId&&(this.focus=r,this.npcLeftAt=void 0),this.npcUnder=r;let u=this.itemsAt(t.x,t.y,t.plane),a=u?.options.map(s=>s.stack.id).join()??"";u&&a!==this.itemsKey&&(this.focus=u),this.itemsUnder=u,this.itemsKey=a}let n=this.client.getKeyboardMovementRefusal?.();if(n&&n!==this.seenRefusal&&this.heading&&performance.now()-n.at<ke){this.seenRefusal=n;let r=n.toX-n.fromX,u=n.toY-n.fromY,s=(r*this.heading.dx+u*this.heading.dy)/(Math.hypot(r,u)*Math.hypot(this.heading.dx,this.heading.dy)||1)>=we?K(n,e):void 0;s&&(this.focus=s)}if(this.focus?.kind==="npc")this.npcUnder?.serverId===this.focus.serverId?(this.focus=this.npcUnder,this.npcLeftAt=void 0):(this.npcLeftAt??(this.npcLeftAt=performance.now()),performance.now()-this.npcLeftAt>Ce&&(this.focus=void 0));else if(this.focus?.kind==="obj")this.focus=this.itemsUnder;else if(this.focus){let{loc:r}=this.focus;this.focus=$(r,e,t.x,t.y,t.plane)?N(r,e):void 0}}npcAt(e,t,i){let n=this.client.npcEcs,r=this.client.npcTypeLoader;if(!n||!r||W.npcOpsVisibility.hidden)return;let u;return n.forEachActive(a=>{let s=n.getServerId(a);if(u||s<=0||n.getLevel(a)!==i||n.getWorldX(a)<=0||n.getWorldY(a)<=0)return;let c=Math.max(1,n.getSize(a)),d=Math.floor((n.getWorldX(a)-c*64)/128),f=Math.floor((n.getWorldY(a)-c*64)/128);if(e<d||t<f||e>=d+c||t>=f+c)return;let p=this.npcType((0,ne.baseNpcTypeId)(n.getNpcTypeId(a)),r);if(!p?.name||p.name==="null")return;let h=(0,ie.getNpcMenuOptions)(p).map(({option:x,actionIndex:E})=>({option:x,actionIndex:E}));h.length&&(u={kind:"npc",ecsId:a,serverId:s,typeId:p.id,name:D(p.name),options:h})}),u}itemsAt(e,t,i){let{groundItems:n,objTypeLoader:r,clientPlugins:u}=this.client;if(!n||!r||G.groundObjOpsVisibility.hidden)return;let a=[];for(let s of n.getStacksAt(e,t,i).reverse()){let c;try{c=r.load(s.itemId)}catch{continue}if(!c?.name||c.name==="null")continue;let d=D(u?.groundItemMenuName?.(s,c.name)??c.name),f=u?.deprioritizeGroundItem?.(s)??!1;for(let p=0;p<5;p++){if(!(0,q.isGroundItemOperationEnabled)(s,p))continue;let h=c.groundActions?.[p]??(p===2?"Take":void 0);h&&a.push({option:h,actionIndex:p,stack:s,name:d,deprioritized:f&&p===2})}}return a.length?{kind:"obj",name:a[0].name,options:a}:void 0}npcType(e,t){try{let i=t.load(e);return i?.transforms?i.transform(this.client.varManager,t)??void 0:i}catch{return}}world(){let{sceneGeometry:e,locTypeLoader:t}=this.client;if(!e||!t)return;let i=n=>{try{return t.load(n)}catch{return}};return{locsAtTile:(n,r,u)=>e.locsAtTile(n,r,u),size:n=>{let r=i(n);return{sizeX:r?.sizeX??1,sizeY:r?.sizeY??1}},current:n=>{let r=i(n);return r?.transforms?r.transform(this.client.varManager,t)??void 0:r},opFlags:(n,r,u)=>this.client.locOpFlagsAt?.(n,r,u)}}targetTile(e){if(e.kind==="loc")return{x:e.loc.tileX,y:e.loc.tileY};let t=this.client.npcEcs;if(e.kind!=="npc"||!t)return;let i=Math.max(1,t.getSize(e.ecsId));return{x:Math.floor((t.getWorldX(e.ecsId)-i*64)/128),y:Math.floor((t.getWorldY(e.ecsId)-i*64)/128)}}playerTile(){let e=this.client.playerEcs,t=e?.getIndexForServerId(this.client.controlledPlayerServerId??-1);if(!(!e||t===void 0||e.getX(t)<=0||e.getY(t)<=0))return{x:e.getX(t)>>7,y:e.getY(t)>>7,plane:e.getLevel(t)|0}}mobileWidgetCssPos(e){let t=this.client.widgetManager,i=this.client.renderer?.canvas;if(t?.rootInterface!==F.MOBILE_ROOT_INTERFACE||!i?.width||!i.height||!i.clientWidth||!i.clientHeight||t.isEffectivelyHidden?.(e))return;let n=t.getWidgetByUid?.(e);if(!n)return;let r=0,u=0,a=n;for(let f=0;n&&f<50;f++)r+=n.x??0,u+=n.y??0,a=n,n=n.parentUid===void 0||n.parentUid===-1?void 0:t.getWidgetByUid?.(n.parentUid);let s=a,c=r*(s.__widgetRenderScaleX??1)+(s.__widgetRenderOffsetX??0),d=u*(s.__widgetRenderScaleY??1)+(s.__widgetRenderOffsetY??0);return{x:c*i.clientWidth/i.width,y:d*i.clientHeight/i.height}}stonesInset(){if((0,k.isMobilePortraitLayoutActive)())return 0;let e=this.mobileWidgetCssPos(xe),t=this.client.renderer?.canvas?.clientWidth??0;return e?Math.max(0,Math.round(t-e.x)):0}hudInset(){if(!(0,k.isMobilePortraitLayoutActive)())return 0;let e=this.mobileWidgetCssPos(k.PORTRAIT_COMPONENTS.mapContainer),t=this.client.renderer?.canvas?.clientHeight??0;return e?Math.max(0,Math.round(t-e.y)):0}canMove(){if(!this.client.isLoggedIn()||(typeof document>"u"?void 0:document.activeElement)?.matches?.("input, textarea, select, [contenteditable='true']")||this.client.isWidgetTextInputActive?.()||(this.client.cs2Vm?.inputDialogType??0)>1)return!1;let t=this.client.widgetManager?.interfaceParents;if(t){for(let[i,n]of t)if((n.type===0||n.type===3)&&!this.client.widgetManager?.isEffectivelyHidden?.(i))return!1}return!0}menuOrder(e){let t=e.options.map((s,c)=>{let d={option:s.option,target:e.name,actionIndex:s.actionIndex,identifier:c,onClick:()=>{}};if(e.kind==="loc")return{...d,targetType:S.MenuTargetType.LOC,targetId:e.loc.id};if(e.kind==="npc")return{...d,targetType:S.MenuTargetType.NPC,targetId:e.typeId,npcServerId:e.serverId};let{stack:f,name:p,deprioritized:h}=e.options[c];return{...d,target:p,targetType:S.MenuTargetType.OBJ,targetId:f.itemId,deprioritized:h}}),i={option:"Walk here",target:"",targetType:S.MenuTargetType.NONE,identifier:T,onClick:()=>{}},n=e.kind==="obj"?t:[...t,i],r=(0,re.applyMenuTransform)(n,{surface:"world",menu:!0}).filter(s=>s.identifier===T||typeof s.identifier=="number"&&s.identifier in e.options),u=[...new Set([...r.filter(s=>!s.deprioritized),...r.filter(s=>s.deprioritized)].map(s=>s.identifier))],a=u[0]===T;return u.filter(s=>s!==T||a).map(s=>s===T?{option:"Walk here",target:e.name,id:s}:{option:e.options[s].option,target:t[s].target,id:s})}publish(){let e=this.padMode===y.ON?!0:this.padMode===y.OFF?!1:this.touchDevice,t=(0,k.isMobilePortraitLayoutActive)(),i=this.isEnabled()&&e&&this.canMove(),n=i&&this.focus?{kind:this.focus.kind,options:this.menuOrder(this.focus)}:void 0,r=i?this.stonesInset():0,u=i?this.hudInset():0,a=(0,oe.mobileHudScale)(this.client.widgetManager?.rootInterface,this.client.renderer?.canvas?.clientWidth??0,this.client.widgetManager?.canvasWidth),s=JSON.stringify([i,n,r,t,u,a]);if(s!==this.uiKey){this.uiKey=s,this.uiState={visible:i,action:n,stonesInset:r,portrait:t,hudInset:u,scale:a};for(let c of[...this.listeners])try{c()}catch(d){console.warn("[touch-controls] listener failed",d)}}}};I.descriptor={name:"Touch Controls",description:"On-screen joystick and action button for touch screens.",tags:["input","mobile"],enabledByDefault:!1,configKey:"touchcontrolsplugin"},I.config=L;

return module.exports; }
