"use strict";
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {spawn}=require('node:child_process');
let child,retry,running=false;
let chosenPort;
// The release build embeds Studio. Its runtime files live under the imported plugin directory.
const port=()=>chosenPort??Number(process.env.MOUNT_EDITOR_PORT??3892);
const available=()=>process.env.CACHE_EDITOR_ENABLED==='1'&&process.env.BROWSER_HOST!=='1';
const mcpAvailable=()=>process.env.AGENT_MCP==='1'&&process.env.BROWSER_HOST!=='1';
function contribute(event){if(available())event.tools.push({id:'mount-editor',label:'Mount Studio',url:`http://localhost:${port()}/studio?embedded=1`});}
function shortcut(event){if(available())event.tools.push({id:'mount-editor',label:'Mount Studio',params:{cache:'1',tool:'mount-editor'}});}
function root(){let at=process.env.TSPS_ROOT||__dirname;while(!fs.existsSync(path.join(at,'client/package.json'))||!fs.existsSync(path.join(at,'server/package.json'))){const parent=path.dirname(at);if(parent===at)throw new Error('Mount Studio requires a compatible TSPS checkout.');at=parent;}return at;}
function dataDirectory(){return process.env.GHOST_MOUNTS_DATA_DIR?path.resolve(process.env.GHOST_MOUNTS_DATA_DIR):path.join(__dirname,'data');}
function start(api){
    if(running||(!available()&&!mcpAvailable()))return;running=true;chosenPort=undefined;probe(api,0);
}
function probe(api,attempt){
    if(!running)return;
    let settled=false;
    const nextPort=()=>{
        if(attempt<10&&port()<65535){chosenPort=port()+1;probe(api,attempt+1);}
        else{running=false;api.log?.('Mount Studio could not find an available authoring port',{port:port()});}
    };
    // A manually started Studio or user service can already own this port.
    const request=http.get(`http://127.0.0.1:${port()}/api/studio/info`,{headers:{Host:`localhost:${port()}`},timeout:1500},response=>{
        let body='';response.on('data',part=>{if(body.length<4096)body+=part;});response.on('end',()=>{
            if(!running||settled)return;
            settled=true;
            try{const info=JSON.parse(body);if(info.application==='ghostscape-mount-studio'&&(!mcpAvailable()||info.mountMcp===true)&&info.catalogue===path.join(dataDirectory(),'mount-presets.json'))return;}catch{}
            nextPort();
        });
        response.on('error',()=>request.destroy());
    });
    request.once('timeout',()=>request.destroy(Object.assign(new Error('Mount Studio probe timed out'),{code:'ETIMEDOUT'})));
    request.once('error',error=>{
        if(!running||settled)return;
        settled=true;
        if(error.code==='ECONNREFUSED')launch(api);else nextPort();
    });
}
function launch(api){
    if(!running||child)return;
    try{
        const cwd=root(),registerTsx=require.resolve('tsx/cjs',{paths:[path.join(cwd,'client')]}),server=installRuntime();
        const catalog = { quests: [] };
        api.emitCustomEvent?.('quest:catalog', catalog);
        const instance=child=spawn(process.execPath,['--require',registerTsx,server],{cwd,env:{...process.env,TSPS_ROOT:cwd,GHOST_MOUNTS_DATA_DIR:dataDirectory(),
            MOUNT_EDITOR_PORT:String(port()),GHOST_MOUNTS_QUEST_CATALOGUE:JSON.stringify(catalog.quests)},stdio:['ignore','inherit','inherit']});
        const exited=()=>{if(child!==instance)return;child=undefined;if(running){retry=setTimeout(()=>probe(api,0),5000);retry.unref?.();}};
        instance.on('exit',exited);instance.on('error',error=>{console.error('[Mounts] Studio:',error.message);exited();});
    }catch(error){console.error('[Mounts] Studio:',error.message);running=false;}
}
function installRuntime(){
    const files=JSON.parse(require('node:zlib').gunzipSync(Buffer.from(MOUNT_STUDIO_PAYLOAD,'base64'),{maxOutputLength:8*1024*1024}).toString('utf8')),directory=path.join(__dirname,'data/mount-studio-runtime');
    for(const [name,source]of Object.entries(files)){
        if(!/^(?:public\/|shared\/)?[A-Za-z][A-Za-z0-9.-]*\.(?:cjs|mjs|html|css)$/.test(name))throw new Error('Invalid Mount Studio runtime path.');
        const file=path.join(directory,name);fs.mkdirSync(path.dirname(file),{recursive:true});if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==source)fs.writeFileSync(file,source);
    }
    return path.join(directory,'server.cjs');
}
function registerMountMcp({server}){
    if(process.env.BROWSER_HOST==='1')return;
    const { registerMountTools } = require('../../../../tools/mount-zone-editor/mount-mcp.cjs');
    registerMountTools(server, async (tool,args)=>{
        const origin=`http://127.0.0.1:${port()}`;
        let response;
        try {
            response=await fetch(`${origin}/api/studio/mount-agent`,{
                method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tool,arguments:args}),
                signal:AbortSignal.timeout(30000),
            });
        } catch (error) {
            throw Object.assign(new Error(error.name==='TimeoutError'
                ? 'Mount Studio timed out. Inspect the saved revision before retrying a write.'
                : `Mount Studio is unavailable at ${origin}. Start the local Studio service and retry.`),
            { code:error.name==='TimeoutError'?'MOUNT_TIMEOUT':'MOUNT_UNAVAILABLE' });
        }
        if(!response.ok)throw Object.assign(new Error(`Mount Studio returned HTTP ${response.status} at ${origin}.`),{code:'MOUNT_UNAVAILABLE'});
        return response.json();
    });
}
function stop(){running=false;clearTimeout(retry);retry=undefined;const instance=child;child=undefined;instance?.kill('SIGTERM');}
module.exports={contribute,shortcut,start,stop,registerMountMcp};
