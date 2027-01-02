// Read-only adapter. Reuses the client's world-map decoder and the installed cache.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { CacheIndexDat2 } from '../../client/rs/cache/CacheIndex.ts';
import { getCacheLoaderFactory } from '../../client/rs/cache/loader/CacheLoaderFactory.ts';
import { WorldMapArchiveRenderer } from '../../client/rs/map/WorldMapArchiveRenderer.ts';
import { WorldMapState } from '../../client/rs/map/WorldMapArea.ts';
import { FileStore } from '../../server/src/main/typescript/elvarg/game/cache/codec/rs/cache/store/FileStore.ts';

// The cache's ground sprites are JPEGs. Pillow is already present in the dev environment.
// Only this tiny drawImage/getImageData adapter needs browser canvas APIs.
function installImageDecoder() {
    (globalThis as any).createImageBitmap = async (blob: Blob) => {
        const data = Buffer.from(await blob.arrayBuffer());
        const bytes: Buffer = await new Promise((resolve, reject) => {
            const child = spawn('python3', ['-c', 'import sys,io,struct;from PIL import Image;i=Image.open(io.BytesIO(sys.stdin.buffer.read())).convert("RGBA");i.thumbnail((64,64));sys.stdout.buffer.write(struct.pack("<II",*i.size)+i.tobytes())'], { stdio: ['pipe', 'pipe', 'pipe'] });
            const chunks: Buffer[] = []; let size = 0, errors = '';
            child.stdout.on('data', chunk => { size += chunk.length; if (size > 65536) child.kill(); else chunks.push(chunk); });
            child.stderr.on('data', chunk => { errors = (errors + chunk.toString()).slice(-1000); });
            child.on('error', reject); child.on('exit', code => code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(errors || 'Cannot decode the map image.')));
            child.stdin.end(data);
        });
        return { width: bytes.readUInt32LE(0), height: bytes.readUInt32LE(4), data: new Uint8ClampedArray(bytes.subarray(8)), close() {} };
    };
    (globalThis as any).OffscreenCanvas = class {
        constructor(public width: number, public height: number) {}
        getContext() { let image: any; return { drawImage(value: any) { image = value; }, getImageData() { return { data: image.data }; } }; }
    };
}
export class ZoneMapCache {
    private store: FileStore;
    private renderer: WorldMapArchiveRenderer;
    private area: any;
    constructor(root: string) {
        installImageDecoder();
        const name = fs.readFileSync(path.join(root, 'server/target.txt'), 'utf8').trim();
        const directory = path.join(root, 'server/caches', name);
        const info = { ...JSON.parse(fs.readFileSync(path.join(directory, 'info.json'), 'utf8')), name, game: 'oldschool', revision: Number(name.match(/^osrs-(\d+)/)?.[1]), environment: 'live' };
        this.store = new FileStore(directory);
        const indices = new Map();
        const system: any = { decodeProfile: {}, getIndex: (id: number) => {
            if (!indices.has(id)) indices.set(id, CacheIndexDat2.fromStore(id, this.store as any));
            return indices.get(id);
        }, indexExists: (id: number) => { try { return !!system.getIndex(id); } catch { return false; } } };
        const factory = getCacheLoaderFactory(info as any, system);
        this.area = WorldMapState.load(system).mainArea;
        if (!this.area) throw new Error('The cache has no main world map.');
        this.renderer = new WorldMapArchiveRenderer({ cacheSystem: system, locTypeLoader: factory.getLocTypeLoader(),
            overlayTypeLoader: factory.getOverlayTypeLoader(), textureLoader: factory.getTextureLoader(), mapScenes: factory.getMapScenes(), maxRenderedRegionBytes: 16 * 1024 * 1024 });
    }
    async tile(x: number, y: number, pixelsPerTile: number): Promise<Buffer | undefined> {
        const tile = await this.renderer.loadTile(this.area, x, y, pixelsPerTile);
        if (!tile) return undefined;
        const header = Buffer.alloc(8); header.writeUInt32LE(tile.width, 0); header.writeUInt32LE(tile.height, 4);
        return Buffer.concat([header, Buffer.from(tile.pixels)]);
    }
    close(): void { this.renderer.clear(); this.store.close(); }
}
