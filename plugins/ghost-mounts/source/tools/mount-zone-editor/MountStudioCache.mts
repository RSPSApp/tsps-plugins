// Read-only cache and model access for the packaged Mount Studio.
import fs from 'node:fs';
import path from 'node:path';
import { CacheIndexDat2 } from '../../client/rs/cache/CacheIndex.ts';
import { getCacheLoaderFactory } from '../../client/rs/cache/loader/CacheLoaderFactory.ts';
import { ModelData } from '../../client/rs/model/ModelData.ts';
import { RigAnimationRegistry } from '../../client/custom/animations/RigAnimationRegistry.ts';
import { FileStore } from '../../server/src/main/typescript/elvarg/game/cache/codec/rs/cache/store/FileStore.ts';
import { assemble } from './shared/mesh.mjs';
import { encodeModel, modelVertexOrder } from './shared/model-codec.mjs';

function labels(groups: number[][] | undefined, count: number) {
    const result = Array(count).fill(-1);
    groups?.forEach((indices, group) => indices?.forEach(index => { result[index] = group; }));
    return result;
}

function vertices(model: ModelData) {
    return Array.from({ length: model.verticesCount }, (_, i) => [model.verticesX[i], model.verticesY[i], model.verticesZ[i]]);
}

function toMesh(model: ModelData) {
    if (model.textureRenderTypes?.some(type => type !== 0)) {
        throw new Error('Mount Studio cannot preview non-OSRS texture projections.');
    }
    const vertexLabels = model.vertexSkins ?? labels(model.vertexLabels, model.verticesCount);
    const faceLabels = model.faceSkins ?? labels(model.faceLabels, model.faceCount);
    return {
        vertices: vertices(model),
        faces: Array.from({ length: model.faceCount }, (_, i) => [model.indices1[i], model.indices2[i], model.indices3[i], model.faceColors[i]]),
        skins: Array.from({ length: model.verticesCount }, (_, i) => vertexLabels[i] ?? -1),
        bones: Array.from({ length: model.verticesCount }, (_, i) => Array.from(model.animMayaGroups?.[i] ?? [])),
        weights: Array.from({ length: model.verticesCount }, (_, i) => Array.from(model.animMayaScales?.[i] ?? [])),
        alpha: Array.from({ length: model.faceCount }, (_, i) => (model.faceAlphas?.[i] ?? 0) & 255),
        priorities: Array.from({ length: model.faceCount }, (_, i) => (model.faceRenderPriorities?.[i] ?? model.priority ?? 0) & 255),
        textures: Array.from({ length: model.faceCount }, (_, i) => model.faceTextures?.[i] ?? -1),
        textureCoords: Array.from({ length: model.faceCount }, (_, i) => {
            const coordinate = model.textureCoords?.[i] ?? -1;
            return coordinate === -1 ? -1 : coordinate & 255;
        }),
        textureMappings: Array.from({ length: model.textureFaceCount ?? model.texTriangleCount ?? 0 }, (_, i) =>
            [model.textureMappingP[i] & 65535, model.textureMappingM[i] & 65535, model.textureMappingN[i] & 65535]),
        faceLabels: Array.from({ length: model.faceCount }, (_, i) => faceLabels[i] ?? -1),
        renderTypes: Array.from({ length: model.faceCount }, (_, i) => (model.faceRenderTypes?.[i] ?? 0) & 255),
    };
}

function applyAppearance(model: ModelData, definition: {
    recolorFrom?: ArrayLike<number>;
    recolorTo?: ArrayLike<number>;
    retextureFrom?: ArrayLike<number>;
    retextureTo?: ArrayLike<number>;
}) {
    for (let i = 0; i < (definition.recolorFrom?.length ?? 0); i++) {
        model.recolor(definition.recolorFrom![i], definition.recolorTo![i]);
    }
    for (let i = 0; i < (definition.retextureFrom?.length ?? 0); i++) {
        model.retexture(definition.retextureFrom![i], definition.retextureTo![i]);
    }
    return toMesh(model);
}

function combine(meshes: ReturnType<typeof toMesh>[]) {
    return assemble(meshes.map((mesh, i) => ({ id: String(i), mesh })));
}

export class RigSequenceLoader {
    constructor(
        private readonly base: ReturnType<ReturnType<typeof getCacheLoaderFactory>['getSeqTypeLoader']>,
        private readonly info: Parameters<typeof getCacheLoaderFactory>[0],
    ) {}

    load(id: number) { return RigAnimationRegistry.sequence(id, this.info) ?? this.base.load(id); }

    getCount() {
        return Math.max(this.base.getCount(), ...RigAnimationRegistry.all().map(row => row.id + 1));
    }

    clearCache() { this.base.clearCache(); }
}

export class MountStudioCache {
    readonly info: Parameters<typeof getCacheLoaderFactory>[0];
    factory: ReturnType<typeof getCacheLoaderFactory>;
    private readonly store: FileStore;
    private readonly getIndex: (id: number) => CacheIndexDat2;
    private names?: Map<number, string>;
    private items?: { id: number; name: string; wearable: boolean }[];
    private rider?: ReturnType<typeof combine>;

    constructor(root: string) {
        const name = fs.readFileSync(path.join(root, 'server/target.txt'), 'utf8').trim();
        const directory = path.join(root, 'server/caches', name);
        if (!fs.existsSync(directory)) {
            throw new Error('TSPS cache is missing. Run TSPS setup before opening Mount Studio.');
        }
        const source = JSON.parse(fs.readFileSync(path.join(directory, 'info.json'), 'utf8'));
        this.info = { ...source, name, game: source.game ?? 'oldschool', revision: Number(name.match(/^osrs-(\d+)/)?.[1]), environment: 'live' };
        this.store = new FileStore(directory);
        const indices = new Map<number, CacheIndexDat2>();
        this.getIndex = id => {
            let index = indices.get(id);
            if (!index) {
                index = CacheIndexDat2.fromStore(id, this.store);
                indices.set(id, index);
            }
            return index;
        };
        try {
            this.factory = getCacheLoaderFactory(this.info, { decodeProfile: {}, getIndex: this.getIndex });
        } catch (error) {
            this.store.close();
            throw error;
        }
    }

    close() { this.store.close(); }

    sequenceNames() {
        if (!this.names) {
            this.names = new Map();
            try {
                const archive = this.getIndex(24).getArchive(7);
                for (const id of archive.fileIds) {
                    const data = archive.getFile(id)?.data;
                    if (data) this.names.set(id, Buffer.from(data).toString('utf8').replace(/\0+$/, ''));
                }
            } catch {
                // Older caches may have no gameval names.
            }
        }
        return this.names;
    }

    search(_kind: 'item', query: string, offset = 0) {
        if (!this.items) {
            const loader = this.factory.getObjTypeLoader();
            this.items = [];
            for (let id = 0; id < loader.getCount(); id++) {
                try {
                    const item = loader.load(id);
                    if (!item.name || item.name === 'null' || item.name === 'Hidden' ||
                        item.model < 0 || item.noteTemplate >= 0 || item.placeholderTemplate >= 0) continue;
                    this.items.push({ id, name: item.name, wearable: item.maleModel >= 0 || item.femaleModel >= 0 });
                } catch {
                    // Skip unreadable item definitions.
                }
            }
        }
        const needle = query.slice(0, 100).trim().toLowerCase();
        const start = Math.max(0, Math.min(100000, Math.floor(offset) || 0));
        const exact = /^\d+$/.test(needle);
        const words = needle.split(/\s+/);
        const rows = this.items.filter(row => exact ? String(row.id) === needle : words.every(word => row.name.toLowerCase().includes(word)));
        if (!exact) {
            const score = (name: string) => name === needle ? 2 : Number(name.startsWith(needle));
            rows.sort((a, b) => score(b.name.toLowerCase()) - score(a.name.toLowerCase()) || a.id - b.id);
        }
        return { rows: rows.slice(start, start + 50), total: rows.length };
    }

    describe(kind: 'npc' | 'item', id: number, variant = kind === 'npc' ? 'body' : 'inventory') {
        const loader = kind === 'npc' ? this.factory.getNpcTypeLoader() : this.factory.getObjTypeLoader();
        if (!Number.isInteger(id) || id < 0 || id >= loader.getCount()) {
            throw new Error('This source definition does not exist in the current cache.');
        }
        const definition = loader.load(id);
        const modelIds = 'modelIds' in definition ? definition.modelIds ?? [] : [definition.model];
        const warnings: string[] = [];
        const meshes = [];
        for (const modelId of modelIds) {
            if (modelId < 0) continue;
            const model = this.factory.getModelLoader().getModel(modelId);
            if (model) meshes.push(applyAppearance(model, definition));
            else warnings.push(`Model ${modelId} is missing.`);
        }
        if (!meshes.length) throw new Error(`This ${definition.name} has no ${variant} model.`);
        const mesh = combine(meshes);
        const [x, y, z] = 'modelIds' in definition
            ? [definition.widthScale, definition.heightScale, definition.widthScale]
            : [definition.resizeX, definition.resizeY, definition.resizeZ];
        for (const vertex of mesh.vertices) {
            vertex[0] *= (x ?? 128) / 128;
            vertex[1] *= (y ?? 128) / 128;
            vertex[2] *= (z ?? 128) / 128;
        }
        return { kind, id, variant, name: definition.name, mesh, warnings: [...new Set(warnings)] };
    }

    mannequin() {
        if (!this.rider) {
            const loader = this.factory.getIdkTypeLoader();
            const meshes = [];
            const parts = new Set<number>();
            const bodyColours = new Map([[6798, 16], [8741, 12], [25238, 12], [4626, 12], [55232, 16], [9104, 12]]);
            for (let id = 0; id < loader.getCount(); id++) {
                const kit = loader.load(id);
                const part = kit.bodyPartyId;
                if (part < 0 || part > 6 || kit.nonSelectable || parts.has(part) || !kit.modelIds?.length) continue;
                parts.add(part);
                for (const modelId of kit.modelIds) {
                    const model = this.factory.getModelLoader().getModel(modelId);
                    if (!model) continue;
                    const mesh = applyAppearance(model, kit);
                    for (const face of mesh.faces) face[3] = bodyColours.get(face[3]) ?? face[3];
                    meshes.push(mesh);
                }
            }
            this.rider = combine(meshes);
        }
        return { mesh: this.rider };
    }

    texture(id: number) {
        const loader = this.factory.getTextureLoader();
        if (!Number.isInteger(id) || !loader.getTextureIds().includes(id)) {
            throw new Error('Texture is not available in this cache.');
        }
        const size = 128;
        const count = Math.max(1, Math.min(32, loader.getFrameCount(id)));
        const frames = [];
        for (let frame = 0; frame < count; frame++) {
            const argb = loader.getPixelsArgb(id, size, false, 1, frame);
            const rgba = Buffer.alloc(size * size * 4);
            for (let i = 0; i < argb.length; i++) {
                const colour = argb[i];
                rgba[i * 4] = colour >>> 16;
                rgba[i * 4 + 1] = colour >>> 8;
                rgba[i * 4 + 2] = colour;
                rgba[i * 4 + 3] = colour >>> 24;
            }
            frames.push(rgba.toString('base64'));
        }
        return { id, size, frames, material: loader.getMaterial(id) };
    }

    effect(id: number) {
        const loader = this.factory.getSpotAnimTypeLoader();
        if (!Number.isInteger(id) || id < 0 || id >= loader.getCount()) throw new Error('Choose a VFX from this cache.');
        const type = loader.load(id);
        const model = this.factory.getModelLoader().getModel(type.modelId);
        if (!model) throw new Error('This VFX has no available model.');
        const mesh = applyAppearance(model, type);
        if (mesh.vertices.length > 40000) throw new Error('This VFX exceeds the preview geometry limit.');
        const result = type.sequenceId >= 0
            ? this.animate(mesh, type.sequenceId, Math.max(1, Math.floor(260000 / mesh.vertices.length)))
            : { mesh, frames: [{ duration: 1000, vertices: mesh.vertices }], length: 1 };
        const angle = (type.orientation ?? 0) * Math.PI / 180;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const width = (type.widthScale ?? 128) / 128;
        const height = (type.heightScale ?? 128) / 128;
        const transform = ([x, y, z]: number[]) => [(x * cos + z * sin) * width, y * height, (-x * sin + z * cos) * width];
        const frames = result.frames.map(frame => ({ ...frame, vertices: frame.vertices.map(transform) }));
        return {
            ...result,
            id,
            sequence: type.sequenceId,
            mesh: { ...result.mesh, vertices: result.mesh.vertices.map(transform) },
            frames,
            duration: frames.reduce((total, frame) => total + frame.duration, 0),
        };
    }

    private sequence(id: number) {
        const loader = this.factory.getSeqTypeLoader();
        if (!Number.isInteger(id) || id < 0 || id >= loader.getCount()) {
            throw new Error('Choose a valid animation from the OSRS cache.');
        }
        const sequence = loader.load(id);
        const skeletal = sequence.isSkeletalSeq();
        const length = skeletal ? sequence.getSkeletalDuration() : sequence.frameIds?.length;
        if (!length) throw new Error('This sequence has no playable frames.');
        return { sequence, skeletal, length };
    }

    private prepareAnimation(mesh: ReturnType<typeof toMesh>, id: number) {
        const { sequence, skeletal, length } = this.sequence(id);
        if (skeletal && !mesh.bones?.some(row => row.length)) {
            throw new Error('This animation needs a weighted model with a compatible rig.');
        }
        const clip = skeletal ? this.factory.getSkeletalSeqLoader()?.load(sequence.skeletalId) : undefined;
        if (skeletal && !clip) throw new Error('This skeletal animation is missing from the cache.');
        const encoded = new Int8Array(encodeModel(mesh));
        const textureLoader = this.factory.getTextureLoader();
        const frameLoader = this.factory.getSeqFrameLoader();
        return {
            encoded,
            sequence,
            skeletal,
            length,
            duration: (frame: number) => 20 * Math.max(1, skeletal ? 1 : sequence.frameLengths?.[frame] ?? 1),
            frame: (index: number) => {
                const model = ModelData.decode(encoded).light(textureLoader, 64, 850, -30, -50, -30);
                if (clip) {
                    model.animateSkeletal(clip, index + sequence.skeletalStart);
                } else {
                    const frame = frameLoader.load(sequence.frameIds[index]);
                    if (!frame) throw new Error('This animation frame is missing from the cache.');
                    model.animate(frame, undefined, false);
                }
                return { vertices: vertices(model), alpha: Array.from(model.faceAlphas ?? mesh.alpha ?? [], value => value & 255) };
            },
        };
    }

    animate(mesh: ReturnType<typeof toMesh>, id: number, count = 24) {
        const animation = this.prepareAnimation(mesh, id);
        const { sequence, skeletal, length } = animation;
        const samples = Math.min(length, Math.max(1, Math.min(48, count)));
        if (mesh.vertices.length * samples > 280000) {
            throw new Error('Preview is too large. Use fewer samples or a smaller model.');
        }
        const frames = Array.from({ length: samples }, (_, sample) => {
            const start = Math.floor(sample * length / samples);
            const end = Math.floor((sample + 1) * length / samples);
            let duration = 0;
            for (let i = start; i < end; i++) duration += animation.duration(i);
            return { ...animation.frame(start), duration };
        });
        const soundEvents = [];
        let timeMs = 0;
        for (let frame = 0; frame < length && soundEvents.length < 256; frame++) {
            let sounds = sequence.frameSounds?.get(skeletal ? frame + (sequence.skeletalStart ?? 0) : frame);
            const packed = sequence.soundEffects?.[frame];
            if (!sounds?.length && packed > 0) sounds = [{ id: packed >> 8, loops: (packed >> 4) & 7, location: packed & 15 }];
            for (const sound of sounds ?? []) {
                if (sound.id > 0 && (sound.loops ?? 1) > 0) {
                    soundEvents.push({ id: sound.id, loops: Math.min(10, sound.loops ?? 1), timeMs, weight: sound.weight, location: sound.location ?? 0 });
                }
            }
            timeMs += animation.duration(frame);
        }
        // Encoding reorders vertices by first use. Return the matching face indices.
        return { mesh: toMesh(ModelData.decode(animation.encoded)), frames, skeletal, length, soundEvents: soundEvents.slice(0, 256) };
    }

    sample(mesh: ReturnType<typeof toMesh>, id: number) {
        const animation = this.prepareAnimation(mesh, id);
        if (animation.length > 240 || animation.length * mesh.vertices.length > 3000000) {
            throw new Error('This animation exceeds the 240-frame sampling budget. Choose a shorter movement.');
        }
        const order = modelVertexOrder(mesh);
        const frames = Array.from({ length: animation.length }, (_, i) => {
            const frame = animation.frame(i);
            const sourceVertices = new Array(order.length);
            order.forEach((original, index) => { sourceVertices[original] = frame.vertices[index]; });
            return { vertices: sourceVertices, alpha: frame.alpha, duration: animation.duration(i) };
        });
        return { mesh, frames, duration: frames.reduce((total, frame) => total + frame.duration, 0) };
    }
}
