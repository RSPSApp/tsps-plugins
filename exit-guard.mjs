export default function(require, pluginBase) { const module = {exports:{}};
"use strict";var f=Object.defineProperty;var E=Object.getOwnPropertyDescriptor;var w=Object.getOwnPropertyNames;var L=Object.prototype.hasOwnProperty;var D=(n,e)=>{for(var t in e)f(n,t,{get:e[t],enumerable:!0})},k=(n,e,t,i)=>{if(e&&typeof e=="object"||typeof e=="function")for(let o of w(e))!L.call(n,o)&&o!==t&&f(n,o,{get:()=>e[o],enumerable:!(i=E(e,o))||i.enumerable});return n};var S=n=>k(f({},"__esModule",{value:!0}),n);var T={};D(T,{ExitGuardPlugin:()=>u});module.exports=S(T);var y=require("runelite/client/plugins/Plugin"),h=require("runelite/client/plugins/PluginInjector");var g="tspsExitGuard";var d=class{constructor(e,t){this.host=e;this.options=t;this.armed=!1;this.leaving=!1;this.dialogOpen=!1;this.onPopState=()=>{!this.armed||this.leaving||this.setDialog(!0,!1)};this.onBeforeUnload=e=>{!this.armed||this.leaving||!this.options.shouldPromptOnUnload()||(e.preventDefault?.(),e.returnValue="")}}isArmed(){return this.armed}isDialogOpen(){return this.dialogOpen}arm(){this.armed||(this.armed=!0,this.leaving=!1,this.host.addEventListener("popstate",this.onPopState),this.host.addEventListener("beforeunload",this.onBeforeUnload),this.hasSentinel()||this.pushSentinel())}disarm(){this.armed&&(this.armed=!1,this.host.removeEventListener("popstate",this.onPopState),this.host.removeEventListener("beforeunload",this.onBeforeUnload),this.setDialog(!1),this.hasSentinel()&&this.host.history.go(-1))}stay(){this.setDialog(!1)}leave(){this.setDialog(!1),this.armed&&(this.leaving=!0,this.host.history.go(this.hasSentinel()?-2:-1),this.host.after(400,()=>this.checkLeft()))}checkLeft(){this.leaving&&(this.leaving=!1,this.host.isVisible()&&(this.host.close(),this.host.isVisible()&&this.setDialog(!0,!0)))}setDialog(e,t=!1){e&&!this.hasSentinel()&&this.pushSentinel(),this.dialogOpen=e,this.options.onDialog(e,t)}hasSentinel(){return v(this.host.history.state)[g]===!0}pushSentinel(){this.host.history.pushState({...v(this.host.history.state),[g]:!0},"")}};function v(n){return typeof n=="object"&&n!==null?n:{}}if(typeof document<"u"){let n=document.createElement("style");n.textContent=`/* Exit Guard's confirmation: above every game panel, and on the body so hiding the game's UI
   or iOS turning the canvas cannot hide the way out. */
.exit-guard {
    position: fixed;
    inset: 0;
    z-index: 10050;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: calc(16px + env(safe-area-inset-top, 0px)) calc(16px + env(safe-area-inset-right, 0px))
        calc(16px + env(safe-area-inset-bottom, 0px)) calc(16px + env(safe-area-inset-left, 0px));
    background: rgba(0, 0, 0, 0.62);
    -webkit-user-select: none;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    cursor: default;
}

.exit-guard[hidden] {
    display: none;
}

/* The game's own panel look: dark fill, light rule, hard text shadow. */
.exit-guard-panel {
    box-sizing: border-box;
    width: min(360px, 100%);
    padding: 16px;
    border: 1px solid rgba(255, 255, 255, 0.24);
    border-radius: 6px;
    background: rgba(18, 20, 24, 0.97);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42);
    text-align: center;
}

.exit-guard-title {
    font-family: "OSRS Bold", sans-serif;
    font-size: 18px;
    line-height: 1.2;
    color: #ffea00;
    text-shadow: 1px 1px 0 #000;
}

.exit-guard-message {
    margin-top: 10px;
    font-family: "OSRS Small", sans-serif;
    font-size: 15px;
    line-height: 1.35;
    color: #eef4ff;
    text-shadow: 1px 1px 0 #000;
}

.exit-guard-actions {
    margin-top: 16px;
    display: flex;
    gap: 8px;
    justify-content: center;
}

.exit-guard-button {
    flex: 1 1 0;
    min-width: 96px;
    padding: 8px 12px;
    border: 1px solid rgba(255, 255, 255, 0.3);
    border-radius: 4px;
    background: rgba(0, 0, 0, 0.5);
    color: #fff;
    font-family: "OSRS Bold", sans-serif;
    font-size: 15px;
    text-shadow: 1px 1px 0 #000;
    cursor: pointer;
}

.exit-guard-button:hover {
    background: rgba(255, 255, 255, 0.18);
}

.exit-guard-button:focus-visible {
    outline: 2px solid #ffea00;
    outline-offset: 1px;
}

/* Leaving is the destructive answer, so it does not look like the one under the cursor. */
.exit-guard-leave {
    color: #ff8888;
}
`,document.head.append(n)}var m="Leave the game?",x="Going back closes the game and disconnects you.",O="Your browser kept this page open. Close its tab to leave.",A="Stay",B="Leave",l=class{constructor(e={onStay:()=>{},onLeave:()=>{}},t){this.actions=e;this.doc=t??(typeof document<"u"?document:void 0)}isOpen(){return!!this.root&&!this.root.hasAttribute("hidden")}holds(e){return!!this.root&&!!e&&this.root.contains(e)}show(e){let t=this.mount();t&&(t.removeAttribute("hidden"),this.message&&(this.message.textContent=e?O:x),this.stayButton?.focus())}hide(){this.root?.setAttribute("hidden","")}destroy(){this.root?.remove(),this.root=void 0,this.message=void 0,this.stayButton=void 0}mount(){let e=this.doc;if(!e)return;if(this.root)return this.root;let t=e.createElement("div");t.className="exit-guard",t.setAttribute("role","dialog"),t.setAttribute("aria-modal","true"),t.setAttribute("aria-label",m),t.setAttribute("hidden",""),t.addEventListener("click",c=>{c.target===t&&this.actions.onStay()});let i=e.createElement("div");i.className="exit-guard-panel";for(let c of["mousedown","click","keydown","keyup"])i.addEventListener(c,b=>b.stopPropagation());let o=e.createElement("div");o.className="exit-guard-title",o.textContent=m;let s=e.createElement("div");s.className="exit-guard-message",s.textContent=x;let a=e.createElement("div");a.className="exit-guard-actions";let r=this.button(e,A,"exit-guard-stay",()=>this.actions.onStay()),p=this.button(e,B,"exit-guard-leave",()=>this.actions.onLeave());return a.append(r,p),i.append(o,s,a),t.append(i),e.body.append(t),this.root=t,this.message=s,this.stayButton=r,t}button(e,t,i,o){let s=e.createElement("button");return s.type="button",s.className=`exit-guard-button ${i}`,s.textContent=t,s.addEventListener("click",a=>{a.preventDefault(),a.stopPropagation(),o()}),s}};function C(){if(!(typeof window>"u"||typeof document>"u"))return{history:window.history,addEventListener:(n,e,t)=>window.addEventListener(n,e,t),removeEventListener:(n,e,t)=>window.removeEventListener(n,e,t),close:()=>window.close(),isVisible:()=>document.visibilityState!=="hidden",after:(n,e)=>{setTimeout(e,n)}}}function G(){try{return(0,h.inject)(h.CLIENT_TOKEN)}catch{return}}var u=class extends y.Plugin{constructor(t,i,o,s){super();this.onKeyDown=t=>{let i=t.key,o=this.guard;!o?.isDialogOpen()||!i||i!=="Tab"&&(this.dialog.holds(t.target)&&(i==="Enter"||i===" ")||(t.preventDefault(),t.stopImmediatePropagation(),(i==="Escape"||i==="Enter")&&o.stay()))};this.host=t??C(),this.dialog=i??new l({onStay:()=>this.guard?.stay(),onLeave:()=>this.guard?.leave()});let a=G();this.input=o??a?.inputManager??{addInputFilter:()=>()=>{}},this.inSession=s??(()=>a?.isLoggedIn()??!1),this.guard=this.host?new d(this.host,{onDialog:(r,p)=>{r?this.dialog.show(p):this.dialog.hide()},shouldPromptOnUnload:()=>this.inSession()}):void 0}getGuard(){return this.guard}async startUp(){this.guard?.arm(),this.host&&(this.host.addEventListener("keydown",this.onKeyDown,!0),this.removeFilter=this.input.addInputFilter(()=>this.guard?.isDialogOpen()===!0))}async shutDown(){this.removeFilter?.(),this.removeFilter=void 0,this.host?.removeEventListener("keydown",this.onKeyDown,!0),this.guard?.disarm(),this.dialog.destroy()}};u.descriptor={name:"Exit Guard",description:"Ask before the browser's back button leaves the game",tags:["back","exit","leave","disconnect","navigation","confirm","accident"],enabledByDefault:!1,configKey:"exitguardplugin"};

return module.exports; }
