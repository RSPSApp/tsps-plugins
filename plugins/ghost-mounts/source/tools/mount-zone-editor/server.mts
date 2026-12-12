import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readZones, saveZones, MAX_BYTES } from './store.mjs';
import { ZoneMapCache } from './cache.mts';
import { MountStudio, BURROW_DESTINATIONS } from './studio.mts';
import { createMountAgent } from './mount-agent.mts';
import { handleMountMcp } from './mount-transport.mts';
import DEFAULT_ZONES from '../../server/plugins/world/data/mount-zones.json';
const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.TSPS_ROOT || path.resolve(here, '../..');
const dataDir=process.env.GHOST_MOUNTS_DATA_DIR || path.join(root,'server/plugins/world/data');
const file = path.join(dataDir, 'mount-zones.json');
const presetsFile=path.join(dataDir,'mount-presets.json');
const port = Number(process.env.MOUNT_EDITOR_PORT ?? 3892);
const quests = readQuestCatalogue();
function readQuestCatalogue(): { key: string; name: string }[] {
    const builtIn = [...new Set(DEFAULT_ZONES.zones.flatMap(zone => 'requiresQuest' in zone ? [zone.requiresQuest] : []))]
        .map(key => ({key, name: key.replace(/(^|[_-])([a-z])/g, (_match, separator, first) => (separator ? ' ' : '') + first.toUpperCase())}));
    let rows: unknown;
    try { rows = JSON.parse(process.env.GHOST_MOUNTS_QUEST_CATALOGUE ?? '[]'); } catch { return builtIn; }
    if (!Array.isArray(rows)) return builtIn;
    const catalog = new Map(builtIn.map(row => [row.key, row]));
    for (const row of rows) if (typeof row?.key === 'string' && typeof row.name === 'string') catalog.set(row.key, {key: row.key, name: row.name});
    return [...catalog.values()].sort((a,b) => a.name.localeCompare(b.name));
}
let cache: ZoneMapCache | undefined;
let studio:MountStudio|undefined;
const getStudio=()=>studio??=new MountStudio(root);
const mountAgent = createMountAgent(presetsFile, getStudio);
const json = (res: http.ServerResponse, status: number, data: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
const assets: Record<string, string> = { '/': 'index.html', '/app.mjs': 'app.mjs', '/style.css': 'style.css',
    '/zone-paint.mjs':'zone-paint.mjs',
    '/studio':'studio.html','/studio.mjs':'studio.mjs','/studio.css':'studio.css','/creature-browser.mjs':'creature-browser.mjs','/mount-library.mjs':'mount-library.mjs','/mount-paint.mjs':'mount-paint.mjs','/whistle-editor.mjs':'whistle-editor.mjs','/mount-preview.mjs':'mount-preview.mjs' };
const server = http.createServer(async (req, res) => {
    const requestPort = req.socket.localPort;
    const expected = [`localhost:${requestPort}`, `127.0.0.1:${requestPort}`];
    if (!expected.includes(req.headers.host ?? '')) { res.writeHead(421); res.end(); return; }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const env=fs.existsSync(path.join(root,'.env'))?fs.readFileSync(path.join(root,'.env'),'utf8'):'';
    const clientPort=Number(process.env.PORT??env.match(/^PORT=(\d+)$/m)?.[1]??3000);
    res.setHeader('Cross-Origin-Embedder-Policy','require-corp');res.setHeader('Cross-Origin-Resource-Policy','cross-origin');
    res.setHeader('Content-Security-Policy', `default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'self' http://localhost:${clientPort} http://127.0.0.1:${clientPort}; object-src 'none'; base-uri 'none'`);
    try {
        const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
        if (url.pathname === '/mcp' || url.pathname === '/mount-mcp') return await handleMountMcp(req, res, mountAgent.call);
        if(req.method==='GET'&&url.pathname==='/api/studio/info')return json(res,200,{application:'ghostscape-mount-studio',clientPort,catalogue:presetsFile,mountMcp:true});
        const id=(name:string,min=0,max=65534)=>{const value=url.searchParams.get(name),n=Number(value);if(!value?.trim()||!Number.isInteger(n)||n<min||n>max)throw new Error(`Choose a valid ${name}.`);return n;};
        if(req.method==='GET'&&url.pathname==='/api/studio/presets')return json(res,200,{...mountAgent.read(),template:mountAgent.template,burrowDestinations:BURROW_DESTINATIONS});
        if(req.method==='GET'&&url.pathname==='/api/studio/creatures')return json(res,200,getStudio().creatures({mode:url.searchParams.get('mode')??'paired',query:(url.searchParams.get('q')??'').slice(0,100),offset:Number(url.searchParams.get('offset'))}));
        if(req.method==='GET'&&url.pathname==='/api/studio/model')return json(res,200,getStudio().cache.describe('npc',id('id')));
        if(req.method==='GET'&&url.pathname==='/api/studio/npcs')return json(res,200,getStudio().creatures({mode:'npc',query:(url.searchParams.get('q')??'').slice(0,100)}));
        if(req.method==='GET'&&url.pathname==='/api/studio/npc')return json(res,200,getStudio().npc(id('id')));
        if(req.method==='GET'&&url.pathname==='/api/studio/animations')return json(res,200,getStudio().animations((url.searchParams.get('q')??'').slice(0,100),url.searchParams.get('actor')==='rider'?null:id('npc'),url.searchParams.get('role')??''));
        if(req.method==='GET'&&url.pathname==='/api/studio/transition')return json(res,200,getStudio().transition(id('from'),id('to'),id('frame')));
        if(req.method==='GET'&&url.pathname==='/api/studio/burrow-clip')return json(res,200,getStudio().burrowClip());
        if(req.method==='GET'&&url.pathname==='/api/studio/seat-anchor')return json(res,200,getStudio().seatAnchor(id('npc'),id('sequence',-1),id('face',0,200000),id('frame')));
        if(req.method==='GET'&&url.pathname==='/api/studio/ground-seat-anchor')return json(res,200,getStudio().groundSeatAnchor(id('npc'),id('idle',-1),id('follow',-1),id('face',0,200000),id('frame')));
        if(req.method==='GET'&&url.pathname==='/api/studio/clip'){
            const rider=url.searchParams.get('actor')==='rider';
            return json(res,200,getStudio().clip(rider?null:id('npc'),id('sequence',rider?0:-1),url.searchParams.get('preview')==='1'));
        }
        if(req.method==='GET'&&url.pathname==='/api/texture')return json(res,200,getStudio().cache.texture(id('id')));
        if (req.method === 'GET' && url.pathname === '/api/zones') return json(res, 200, { ...readZones(file,undefined,DEFAULT_ZONES), quests });
        if (req.method === 'POST' && ['/api/zones','/api/studio/presets','/api/studio/palette','/api/studio/jump-seat','/api/studio/mount-agent'].includes(url.pathname)) {
            const proxy = url.pathname === '/api/studio/mount-agent' && req.headers.origin === undefined;
            if ((!proxy && !expected.some(host => req.headers.origin === `http://${host}`)) || !req.headers['content-type']?.startsWith('application/json')) return json(res, 403, { error: 'Save from this editor tab.' });
            let size = 0; const chunks: Buffer[] = [];
            for await (const chunk of req) { size += chunk.length; if (size > MAX_BYTES + 1024) throw new Error('The request exceeds 1 MiB.'); chunks.push(Buffer.from(chunk)); }
            const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            if(url.pathname==='/api/studio/palette')return json(res,200,{flying:getStudio().palette(input.flyingBaseId,input.flying),ground:getStudio().palette(input.baseId,input.ground)});
            if(url.pathname==='/api/studio/jump-seat')return json(res,200,getStudio().jumpSeat(input.mount));
            if(url.pathname==='/api/studio/presets')return json(res,200,mountAgent.save(input.document,input.revision));
            if(url.pathname==='/api/studio/mount-agent')return json(res,200,mountAgent.call(input.tool,input.arguments));
            return json(res, 200, saveZones(file, input.document, input.revision,undefined,DEFAULT_ZONES));
        }
        if (req.method === 'GET' && /^\/api\/tile\/\d+\/\d+$/.test(url.pathname)) {
            const [x, y] = url.pathname.split('/').slice(-2).map(Number);
            if (x > 255 || y > 99) return json(res, 400, { error: 'Tile outside the ground world.' });
            const pixels = Number(url.searchParams.get('pixels') ?? 4);
            if (![1, 2, 4].includes(pixels)) return json(res, 400, { error: 'Choose 1, 2 or 4 pixels per tile.' });
            cache ??= new ZoneMapCache(root);
            const bytes = await cache.tile(x, y, pixels);
            if (!bytes) { res.writeHead(204); res.end(); return; }
            res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'max-age=600' }); res.end(bytes); return;
        }
        const mountModule = url.pathname === '/mount-geometry.mjs' ? 'MountGeometry.mjs'
            : /^\/(?:client\/game\/plugins\/mounts\/)?(MountGeometry\.mjs|MountAppearance\.mjs|MountBurrow\.mjs|MountFlight\.mjs)$/.exec(url.pathname)?.[1];
        if(req.method==='GET'&&mountModule){
            const local=path.join(here,mountModule);res.writeHead(200,{'Content-Type':'text/javascript'});
            res.end(fs.readFileSync(local));return;
        }
        if(req.method==='GET'&&['/ActorPoseTilt.mjs','/client/rs/model/ActorPoseTilt.mjs'].includes(url.pathname)){
            const local=path.join(here,'ActorPoseTilt.mjs');
            res.writeHead(200,{'Content-Type':'text/javascript'});
            res.end(fs.readFileSync(local));
            return;
        }
        if (req.method === 'GET' && assets[url.pathname]) {
            const name = assets[url.pathname];
            res.writeHead(200, { 'Content-Type': name.endsWith('html') ? 'text/html' : name.endsWith('css') ? 'text/css' : 'text/javascript' });
            res.end(fs.readFileSync(path.join(here, name))); return;
        }
        if(req.method==='GET'){
            const publicAsset=url.pathname.match(/^\/([a-z][a-z0-9-]*\.mjs)$/),sharedAsset=url.pathname.match(/^\/shared\/([a-z][a-z0-9-]*\.mjs)$/);
            const asset=publicAsset?path.join(here,'public',publicAsset[1]):sharedAsset?path.join(here,'shared',sharedAsset[1]):null;
            if(asset&&fs.existsSync(asset)){res.writeHead(200,{'Content-Type':'text/javascript'});res.end(fs.readFileSync(asset));return;}
        }
        json(res, 404, { error: 'Not found.' });
    } catch (error: any) { json(res, error.status ?? 400, { error: error.message }); }
});
server.listen(port, '127.0.0.1', () => {
    const address = server.address();
    if (address && typeof address !== 'string') console.log(`Mount flight-zone editor: http://localhost:${address.port}`);
});
function stop() { server.close(); cache?.close();studio?.close(); }
process.once('SIGTERM', stop); process.once('SIGINT', stop);
