export default function(require, pluginBase) { const module = {exports:{}};
"use strict";var C=Object.defineProperty;var Me=Object.getOwnPropertyDescriptor;var Le=Object.getOwnPropertyNames;var Ve=Object.prototype.hasOwnProperty;var x=(e,t,n)=>()=>{if(n)throw n[0];try{return e&&(t=e(e=0)),t}catch(r){throw n=[r],r}};var D=(e,t)=>{for(var n in t)C(e,n,{get:t[n],enumerable:!0})},De=(e,t,n,r)=>{if(t&&typeof t=="object"||typeof t=="function")for(let a of Le(t))!Ve.call(e,a)&&a!==n&&C(e,a,{get:()=>t[a],enumerable:!(r=Me(t,a))||r.enumerable});return e};var Fe=e=>De(C({},"__esModule",{value:!0}),e);var R,M=x(()=>{"use strict";R=class{constructor(){this.cooldownActive=!1;this.cooldownEndsAt=null}syncCooldownVarbit(t,n=Date.now()){let r=t!==0;r!==this.cooldownActive&&(this.cooldownActive=r,this.cooldownEndsAt=r?n+3e4:null)}getRemainingSeconds(t=Date.now()){return this.cooldownEndsAt===null?0:Math.max(0,Math.ceil((this.cooldownEndsAt-t)/1e3))}}});var X=x(()=>{"use strict";if(typeof document<"u"){let e=document.createElement("style");e.textContent=`.vengeance-timer-infobox {
    position: absolute;
    right: 248px;
    bottom: 48px;
    z-index: 10;
    width: 42px;
    height: 42px;
    pointer-events: none;
    background: rgba(20, 20, 20, 0.88);
    border: 1px solid rgba(90, 90, 90, 0.9);
    border-radius: 3px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.8);
}

.vengeance-timer-icon {
    position: absolute;
    inset: 4px;
    width: 34px;
    height: 34px;
    object-fit: contain;
    image-rendering: pixelated;
}

.vengeance-timer-fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    color: #9bbcff;
    font: bold 26px serif;
}

.vengeance-timer-seconds {
    position: absolute;
    right: 2px;
    bottom: 0;
    left: 2px;
    color: #fff;
    font: bold 12px Arial, sans-serif;
    line-height: 13px;
    text-align: center;
    text-shadow: 1px 1px 1px #000, -1px -1px 1px #000, 1px -1px 1px #000,
        -1px 1px 1px #000;
}
`,document.head.append(e)}});function Z({osrsClient:e,plugin:t,now:n}){let[r,a]=(0,A.useState)();(0,A.useEffect)(()=>{if(!(!e.loadedCache||!e.cacheSystem))try{let m=e.cacheSystem.getIndex(Y.IndexType.DAT2.sprites),i=H.SpriteLoader.loadIntoIndexedSprite(m,Ge);i&&a((0,J.spriteToCanvas)(i).toDataURL())}catch{}},[e,e.loadedCache]);let o=t.getRemainingSeconds(n);if(!K.showAllTimers&&o<=0||e.isOnLoginScreen())return null;let s=(0,j.mobileCombatTimerStyle)(e,5);return(0,h.jsxs)("div",{className:`vengeance-timer-infobox${s?" mobile-combat-timer":""}`,style:s,title:"Vengeance cooldown",children:[r?(0,h.jsx)("img",{src:r,alt:"",className:"vengeance-timer-icon"}):(0,h.jsx)("span",{className:"vengeance-timer-fallback",children:"V"}),(0,h.jsx)("span",{className:"vengeance-timer-seconds",children:o})]})}var A,Y,H,J,K,j,at,h,Ge,$=x(()=>{"use strict";A=require("react"),Y=require("rs/cache/IndexType"),H=require("rs/sprite/SpriteLoader"),J=require("ui/item/ItemIcon"),K=require("common/utils/DeviceUtil");X();j=require("game/widgets/MobileHudLayout"),at=require("game/widgets/MobileHudLayout.css"),h=require("react/jsx-runtime"),Ge=564});var q=x(()=>{"use strict";if(typeof document<"u"){let e=document.createElement("style");e.textContent=`.status-timer-infobox {
    position: absolute;
    bottom: 48px;
    z-index: 10;
    width: 42px;
    height: 42px;
    pointer-events: none;
    background: rgba(20, 20, 20, 0.88);
    border: 1px solid rgba(90, 90, 90, 0.9);
    border-radius: 3px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.8);
}

.poison-timer-infobox { right: 296px; }
.freeze-timer-infobox { right: 344px; }
/* One slot each, continuing the row left of vengeance (248px), poison and freeze, so any mix fits. */
.antifire-timer-infobox { right: 392px; }
.teleblock-timer-infobox { right: 440px; }
.stamina-timer-infobox { right: 488px; }
.attack-timer-infobox { right: 536px; }

.status-timer-icon { position: absolute; inset: 4px; width: 34px; height: 34px; object-fit: contain; image-rendering: pixelated; }
.status-timer-fallback { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; color: #c8ec7f; font: bold 22px serif; }
.status-timer-seconds { position: absolute; right: 2px; bottom: 0; left: 2px; color: #fff; font: bold 12px Arial, sans-serif; line-height: 13px; text-align: center; text-shadow: 1px 1px 1px #000, -1px -1px 1px #000, 1px -1px 1px #000, -1px 1px 1px #000; }

.attack-timer-infobox > .status-timer-icon { inset: auto; top: 50%; left: 50%; width: auto; height: auto; image-rendering: auto; transform: translate(-50%, -50%); }
`,document.head.append(e)}});function Ke(e,t){let{objTypeLoader:n,modelLoader:r,textureLoader:a}=e;if(!n||!r||!a)return;let o=Q.get(n);return o||(o=new re.ItemIconRenderer(n,r,a,e.cacheSystem),Q.set(n,o)),o.renderToCanvas(t,1,{outline:1,quantityMode:0})?.toDataURL()}function y({className:e,fallback:t,osrsClient:n,plugin:r,now:a,title:o,sprites:s,items:m}){let i=r.getState(),[E,g]=(0,_.useState)(),d=i.type||(L.showAllTimers?Number(Object.keys(s)[0]??Object.keys(m??{})[0]??Je):0);(0,_.useEffect)(()=>{let b=s[d],I=m?.[d];if(!(!n.loadedCache||!n.cacheSystem||b===void 0&&I===void 0))try{if(b===void 0){g(Ke(n,I));return}let k=n.cacheSystem.getIndex(ee.IndexType.DAT2.sprites),S=te.SpriteLoader.loadIntoIndexedSprite(k,b);g(S?(0,ne.spriteToCanvas)(S).toDataURL():void 0)}catch{g(void 0)}},[n,n.loadedCache,s,m,d]);let f=r.getRemainingSeconds(a);if(n.isOnLoginScreen()||!L.showAllTimers&&(!i.active||i.endsAt!==null&&f<=0))return null;let O=(0,ie.mobileCombatTimerStyle)(n,He[e]);return(0,l.jsxs)("div",{className:`status-timer-infobox ${e}${O?" mobile-combat-timer":""}`,style:O,title:o,children:[E?(0,l.jsx)("img",{src:E,alt:"",className:"status-timer-icon"}):(0,l.jsx)("span",{className:"status-timer-fallback",children:t}),(0,l.jsx)("span",{className:"status-timer-seconds",children:i.active?i.endsAt===null?"\u221E":f:0})]})}function ue({osrsClient:e,plugin:t,now:n}){return(0,l.jsx)(y,{className:"poison-timer-infobox",fallback:"\u2620",osrsClient:e,plugin:t,now:n,title:"Poison",sprites:Ue})}function be({osrsClient:e,plugin:t,now:n}){return(0,l.jsx)(y,{className:"freeze-timer-infobox",fallback:"\u2744",osrsClient:e,plugin:t,now:n,title:"Frozen",sprites:Be})}function ge({osrsClient:e,plugin:t,now:n}){return(0,l.jsx)(y,{className:"antifire-timer-infobox",fallback:"\u{1F525}",osrsClient:e,plugin:t,now:n,title:"Antifire",sprites:fe,items:We})}function xe({osrsClient:e,plugin:t,now:n}){return(0,l.jsx)(y,{className:"teleblock-timer-infobox",fallback:"\u2298",osrsClient:e,plugin:t,now:n,title:"Teleblock",sprites:Xe})}function Te({osrsClient:e,plugin:t,now:n}){return(0,l.jsx)(y,{className:"stamina-timer-infobox",fallback:"\u26A1",osrsClient:e,plugin:t,now:n,title:"Stamina",sprites:fe,items:Ye})}var _,ee,te,ne,re,L,ie,ct,l,Ue,Be,oe,ae,se,me,ce,le,pe,de,We,Xe,Ye,fe,He,Je,Q,he=x(()=>{"use strict";_=require("react"),ee=require("rs/cache/IndexType"),te=require("rs/sprite/SpriteLoader"),ne=require("ui/item/ItemIcon"),re=require("ui/item/ItemIconRenderer"),L=require("common/utils/DeviceUtil");q();ie=require("game/widgets/MobileHudLayout"),ct=require("game/widgets/MobileHudLayout.css"),l=require("react/jsx-runtime"),Ue={1:1061,2:1102},Be={1572:319,1582:320,1592:321,12861:325,12881:326,12871:327,12891:328},oe=7996,ae=7997,se=7998,me=7999,ce=7990,le=7991,pe=7992,de=7993,We={1:2452,2:21978},Xe={1:352},Ye={1:12625},fe={},He={"poison-timer-infobox":0,"freeze-timer-infobox":1,"antifire-timer-infobox":2,"teleblock-timer-infobox":3,"stamina-timer-infobox":4},Je=1,Q=new WeakMap});var Ae={};D(Ae,{TimersOverlay:()=>Ze});function Ze({osrsClient:e,plugin:t}){let n=(0,p.useCallback)(d=>t.subscribe(d),[t]),r=(0,p.useCallback)(()=>t.isEnabled(),[t]),a=(0,p.useSyncExternalStore)(n,r,r),[,o]=(0,p.useState)(0),[s,m]=(0,p.useState)();if((0,p.useEffect)(()=>{if(!(!e.loadedCache||!e.cacheSystem))try{let d=e.cacheSystem.getIndex(Se.IndexType.DAT2.sprites),f=Oe.SpriteLoader.loadIntoIndexedSprite(d,(0,ye.skillIconSprite)(ve.SkillId.Attack));m(f?(0,Ie.spriteToCanvas)(f).toDataURL():void 0)}catch{m(void 0)}},[e,e.loadedCache]),(0,p.useEffect)(()=>{let d=[[t.poison,oe,ae],[t.freeze,se,me],[t.antifire,ce,le],[t.teleblock,pe],[t.stamina,de]],f=()=>{let b=Date.now();for(let[I,k,S]of d)I.sync(e.varManager?.getVarp(k)??0,S===void 0?1:e.varManager?.getVarp(S)??0,b);t.vengeance.syncCooldownVarbit(e.varManager?.getVarbit(2451)??0,b),t.isEnabled()&&o(b)};f();let O=window.setInterval(f,200);return()=>window.clearInterval(O)},[e,t]),!a||e.isOnLoginScreen())return null;let i=Date.now(),E=t.attackTimerTicks(),g=(0,Re.mobileCombatTimerStyle)(e,6);return(0,c.jsxs)(c.Fragment,{children:[(0,c.jsx)(ue,{osrsClient:e,plugin:t.poison,now:i}),(0,c.jsx)(be,{osrsClient:e,plugin:t.freeze,now:i}),(0,c.jsx)(ge,{osrsClient:e,plugin:t.antifire,now:i}),(0,c.jsx)(xe,{osrsClient:e,plugin:t.teleblock,now:i}),(0,c.jsx)(Te,{osrsClient:e,plugin:t.stamina,now:i}),(0,c.jsx)(Z,{osrsClient:e,plugin:t.vengeance,now:i}),!t.config.showAttackTimer()&&(E>0||Ee.showAllTimers)&&(0,c.jsxs)("div",{className:`status-timer-infobox attack-timer-infobox${g?" mobile-combat-timer":""}`,style:g,title:"Next attack (ticks)",children:[s&&(0,c.jsx)("img",{src:s,alt:"",className:"status-timer-icon"}),(0,c.jsx)("span",{className:"status-timer-seconds",children:E})]})]})}var Ee,p,Se,ye,ve,Oe,Ie,Re,c,_e=x(()=>{"use strict";Ee=require("common/utils/DeviceUtil"),p=require("react"),Se=require("rs/cache/IndexType"),ye=require("rs/skill/skillIcons"),ve=require("rs/skill/skills"),Oe=require("rs/sprite/SpriteLoader"),Ie=require("widgets/gl/texture-cache");M();$();Re=require("game/widgets/MobileHudLayout");he();c=require("react/jsx-runtime")});var qe={};D(qe,{TimersPlugin:()=>v,migrateTimersConfig:()=>W});module.exports=Fe(qe);var w=require("react"),we=require("runelite/client/plugins/Plugin"),ke=require("runelite/client/plugins/PluginInjector");var T=require("runelite/client/config/ConfigItem"),N=(o=>(o.COMBAT_ROW="Combat row",o.TOP_LEFT="Upper left",o.TOP_RIGHT="Upper right",o.BOTTOM_LEFT="Lower left",o.BOTTOM_RIGHT="Lower right",o))(N||{}),P=(0,T.ConfigGroup)("timers",{showAttackTimer:(0,T.ConfigItem)({name:"Attack timer overhead",description:"Show the attack countdown above your player instead of in a timer box.",position:0,default:!1}),position:(0,T.ConfigItem)({name:"Position",description:"Place the timer boxes within the game view on desktop and mobile.",position:1,enum:N,enumLabels:N,default:"Combat row"}),scale:(0,T.ConfigItem)({name:"Scale",description:"Timer box and text size on desktop and mobile. Boxes wrap or shrink to fit small game views.",position:2,range:{min:75,max:200},units:"%",default:100})});var z=require("render/render/constants"),G=require("network/serverConnection/timing"),U=require("game/plugins/attacktimer/attackTimerState"),F=0;function B(e,t,n,r,a,o=!1){if(t===void 0||n.length>=r)return;let s=(0,U.getAttackTimerTicks)((0,G.getCurrentTick)());if(s<=0&&!o)return;let m=e.osrsClient.playerEcs;if((m.getWorldViewId(t)|0)>=0)return;let i=e.acquireOverheadTextEntry();i.worldX=(m.getX(t)|0)/128,i.worldZ=(m.getY(t)|0)/128,i.plane=m.getLevel(t)|0,i.footprintRadius=z.RENDER_CONSTANTS.PLAYER_FOOTPRINT_RADIUS,i.groupKey=e.makeActorGroupKey(!1,m.getServerIdForIndex?.(t)??0),i.text=String(s),i.color=e.mapOverheadColor(F),i.colorId=F,i.effect=0,i.modIcon=void 0,i.pattern=void 0,i.duration=1,i.remaining=1,i.life=1,i.heightOffsetTiles=e.resolvePlayerLogicalHeightTiles(t,a),n.push(i)}var Ce=require("runelite/client/config/ConfigManager"),V=require("common/utils/DeviceUtil");M();var u=class{constructor(){this.state={active:!1,endsAt:null,type:0}}getState(){return this.state}sync(t,n,r=Date.now()){if(t===0){this.state.active&&(this.state={active:!1,endsAt:null,type:0});return}if(t<0){(!this.state.active||this.state.endsAt!==null||this.state.type!==n)&&(this.state={active:!0,endsAt:null,type:n});return}let a=r+t*1e3,o=!this.state.active||this.state.type!==n||this.getRemainingSeconds(r)<t-1,s=o?a:Math.min(this.state.endsAt??a,a);(o||this.state.endsAt!==s)&&(this.state={active:!0,endsAt:s,type:n})}getRemainingSeconds(t=Date.now()){return this.state.endsAt===null?0:Math.max(0,Math.ceil((this.state.endsAt-t)/1e3))}};var Ne=require("game/plugins/attacktimer/attackTimerState"),Pe=require("network/serverConnection/timing");var ze=["poisontimerplugin","freezetimerplugin","antifiretimerplugin","teleblocktimerplugin","staminatimerplugin","vengeancetimerplugin"];function W(e){e.getConfiguration("runelite","timersplugin")===void 0&&ze.every(t=>e.getConfiguration("runelite",t)==="false")&&e.getConfiguration("runelite","attacktimerplugin")!=="true"&&e.setConfiguration("runelite","timersplugin","false")}var $e=(0,w.lazy)(()=>Promise.resolve().then(()=>(_e(),Ae)).then(e=>({default:e.TimersOverlay}))),v=class extends we.Plugin{constructor(){super(...arguments);this.config=(0,ke.inject)(Ce.ConfigManager).getConfig(P);this.poison=new u;this.freeze=new u;this.antifire=new u;this.teleblock=new u;this.stamina=new u;this.vengeance=new R;this.effects=[this.poison,this.freeze,this.antifire,this.teleblock,this.stamina];this.listeners=new Set}visibleInfoboxCount(n=7,r=Date.now()){if(!this.isEnabled())return 0;if(V.showAllTimers)return Math.min(n,this.config.showAttackTimer()?6:7);let a=0;for(let o=0;o<Math.min(n,this.effects.length);o++){let s=this.effects[o],m=s.getState();m.active&&(m.endsAt===null||s.getRemainingSeconds(r)>0)&&a++}return n>5&&this.vengeance.getRemainingSeconds(r)>0&&a++,n>6&&!this.config.showAttackTimer()&&this.attackTimerTicks()>0&&a++,a}subscribe(n){return this.listeners.add(n),()=>{this.listeners.delete(n)}}setEnabledState(n){if(this.isEnabled()!==n){super.setEnabledState(n);for(let r of this.listeners)r()}}renderHud(n){return(0,w.createElement)($e,{osrsClient:n,plugin:this})}appendLocalPlayerOverheads(n,r,a,o,s){this.isEnabled()&&this.config.showAttackTimer()&&B(n,r,a,o,s,V.showAllTimers)}attackTimerTicks(){return this.isEnabled()?(0,Ne.getAttackTimerTicks)((0,Pe.getCurrentTick)()):0}};v.descriptor={name:"Timers",description:"Attack, poison, freeze, antifire, teleblock, stamina and vengeance timers.",tags:["combat","timer","attack","poison","freeze","antifire","teleblock","stamina","vengeance"],configKey:"timersplugin"},v.config=P;

return module.exports; }
