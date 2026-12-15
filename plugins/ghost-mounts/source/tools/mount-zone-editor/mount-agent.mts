import { animationContactSheet, encodePng } from './shared/animation-observation.mjs';
import { bounds } from './shared/mesh.mjs';
import { boardingPlan } from '../../client/game/plugins/mounts/MountGeometry.mjs';
import { connectedShadowFaces, sameMountModels } from '../../client/game/plugins/mounts/MountAppearance.mjs';
import { mountPreviewDuration, mountPreviewScene } from './mount-preview.mjs';
import { readZones, saveZones } from './store.mjs';
import { BURROW_DESTINATIONS, DEFAULT_MOUNTS, validatePresets, type MountStudio } from './studio.mts';
import contract from './mount-mcp.cjs';

const fallback = { version: 1, mounts: DEFAULT_MOUNTS };
const template = validatePresets({ version: 1, mounts: [DEFAULT_MOUNTS[0]] }).mounts[0];
const fields = {
    creature: ['name', 'movement', 'baseId', 'flyingBaseId', 'speed', 'scale', 'groundScale', 'follow', 'idle', 'fly', 'flightHeight', 'flightHandoffFrame'],
    rider: ['riderX', 'riderY', 'riderZ', 'riderYaw', 'groundRiderX', 'groundRiderY', 'groundRiderZ', 'poseSeq', 'poseFrame'],
    boarding: ['mountSeq', 'mountDuration', 'settleDuration', 'approachSide', 'approachDistance', 'climbHeight', 'climbDistance'],
    specialMotion: ['jumpSeq', 'jumpSeat', 'digSeq', 'digNpcSeq', 'emergeNpcSeq'],
    accessories: ['whistle', 'shadowFaces'],
};
const editable = new Set(Object.values(fields).flat());
const derived = ['walkBounds', 'jumpBounds', 'flightHandoffMinHeight', 'seatAnchor', 'groundSeatAnchor', 'palette'];
const optional = new Set([...derived, 'flightHandoffFrame', 'groundRiderX', 'groundRiderY', 'groundRiderZ', 'jumpSeat', 'shadowFaces', 'whistle']);
const guide = {
    workflow: {
        steps: [
            'Use mount_inspect for the current catalogue revision. Supply that revision to validation, previews and writes.',
            'Use mount_search to discover a visible cache NPC or paired flight/ground forms and compatible animations.',
            'Start a draft by giving it a unique id and a creature. Supplying an existing id prepares an edit. Set overrides and use unset to remove optional settings.',
            'Use mount_geometry for candidate back face indices. groundSeat and flyingSeat track the chosen face. Tune idle and walking lean with groundSeat.rotationWeight and jump lean with jump.pitchWeight and jump.rollWeight.',
            'Use mount_preview to inspect the unsaved fit from several angles, then mount_validate to check the draft and inspect the normalized settings.',
            'Send the same draft to mount_create or mount_edit. The game reloads the saved catalogue. A stale revision fails without overwriting newer work.',
        ],
        urls: { studio: '/studio', mcp: '/mount-mcp' },
        notes: [
            'Selecting a creature seeds the native idle and walk animations. Choose a compatible flight sequence and separate flying form when needed.',
            'Rider and climb offsets use 128 model units per tile. Rider Y increases upward, while native geometry Y increases downward. Seat reference frames start at zero.',
            'Use several preview times in ground idle, ride and jump to check what the rider follows. The preview is a diagnostic; world collision and teleport effects depend on the live game.',
        ],
    },
    fields: {
        groups: fields,
        defaults: template,
        settings: {
            movement: 'ground or flying. Flying mounts can ride on the ground.',
            scale: '16 to 512; 128 is unscaled. The same NPC mesh in both forms uses one scale.',
            speed: '1 to 10 for ground mounts, 3 to 10 for flying mounts.',
            rider: 'riderX/Y/Z and riderYaw place the rider. Flying mounts can override riderX/Y/Z on the ground with groundRiderX/Y/Z. poseSeq selects a player sequence and poseFrame selects one fixed pose or -1 to loop.',
            flightHandoffFrame: 'A low altitude frame of the flying creature for a handoff between different forms. Studio measures its minimum height.',
            boarding: 'approachSide is left, right, or rear; approachDistance is tiles, mountDuration and settleDuration are milliseconds, and climbHeight and climbDistance are model units.',
            groundSeat: "Select a back face and an idle reference frame. rotationWeight sets how much of the face's pitch and roll the rider follows while grounded. 0 keeps the rider upright, 1 follows the full rotation, and the default is 0.6. Supply rotationWeight alone to keep the existing face and reference frame.",
            jump: 'Assign jumpSeq, select a ground back face, and provide jump.pitchWeight and jump.rollWeight from 0 to 1. Both default to 0.6. jump.pivot holds [height, depth] in rider units, default [74, 0]. Use jump.resample when changing the anchor. For custom per-frame values set jumpSeat on the draft.',
            palette: 'Use palette.ground and palette.flying arrays of [nativeHslFrom, nativeHslTo]. mount_geometry reports the native face colours. Omit flying to use the ground list for both forms.',
            shadow: 'Use shadowFace to select connected flat faces or set shadowFaces to explicit indices on the flying model (the ground model on ground-only mounts).',
            whistle: 'Set {itemId,baseItemId,dropNpcIds,dropOneIn,wildernessTeleportLevel,destinations,travelStyle}. The item ID is a unique custom ID 50000 to 65534. Use mount_search kind item for the base appearance. Destinations are {name,x,y,z,wilderness?}. wildernessTeleportLevel is 0 to 56 and controls where teleporting can start (0 disables Wilderness departures). Destination confirmations are separate. travelStyle is flight or burrow. Standard destinations require a flying mount and ground-floor tiles. Ground mounts need burrow travel to have destinations, and can only use the reviewed public tiles below.',
        },
        burrowDestinations: BURROW_DESTINATIONS,
    },
    examples: {
        search: { tool: 'mount_search', arguments: { kind: 'npc', query: 'unicorn' } },
        fit: { tool: 'mount_geometry', arguments: { npcId: 2837, near: [0, -100, 0], limit: 12 } },
        editGroundLean: {
            tool: 'mount_preview',
            arguments: {
                revision: '<revision from mount_inspect>',
                draft: { id: 'unicorn', groundSeat: { rotationWeight: .6 } },
                motion: 'ride',
            },
        },
        editJump: {
            tool: 'mount_preview',
            arguments: {
                revision: '<revision from mount_inspect>',
                draft: { id: 'unicorn', jump: { pitchWeight: .8, rollWeight: .4 } },
                motion: 'jump', timesMs: [550, 700, 875, 1050, 1200],
            },
        },
    },
};

function success(data: object, png?: Buffer) {
    const content: object[] = [{ type: 'text', text: JSON.stringify(data) }];
    if (png) content.push({ type: 'image', mimeType: 'image/png', data: png.toString('base64') });
    return { structuredContent: data, content };
}

function textureReader(studio: MountStudio) {
    return (id: number) => {
        const texture = studio.cache.texture(id);
        return { ...texture, material: texture.material ?? { animU: 0, animV: 0, animSpeed: 0 },
            rgbaFrames: texture.frames.map((frame: string) => Buffer.from(frame, 'base64')) };
    };
}

function combinedGeometry(items: { mesh: any }[]) {
    const out = { vertices: [] as number[][], faces: [] as number[][], textures: [] as number[], alpha: [] as number[],
        textureMappings: [] as number[][], textureCoords: [] as number[] };
    for (const { mesh } of items) {
        const start = out.vertices.length, textureStart = out.textureMappings.length;
        out.vertices.push(...mesh.vertices);
        for (const mapping of mesh.textureMappings ?? []) out.textureMappings.push(mapping.map((index: number) => index + start));
        for (const [index, [a, b, c, colour]] of mesh.faces.entries()) {
            if (mesh.renderTypes?.[index] === 2) continue;
            out.faces.push([a + start, b + start, c + start, colour]);
            out.textures.push(mesh.textures?.[index] ?? -1);
            out.alpha.push(mesh.alpha?.[index] ?? 0);
            const mapping = mesh.textureCoords?.[index] ?? -1;
            out.textureCoords.push(mapping >= 0 ? mapping + textureStart : -1);
        }
    }
    return out;
}

function previewClips(studio: MountStudio, mount: any, motion: string) {
    const groundClip = studio.clip(mount.baseId, mount.follow);
    const flyClip = mount.movement === 'flying' ? studio.clip(mount.flyingBaseId, mount.fly) : null;
    const groundIdleClip = studio.clip(mount.baseId, mount.idle);
    const poseClip = studio.clip(null, mount.poseSeq);
    const onboarding = motion === 'mount' || motion === 'dismount';
    const burrow = motion === 'burrow' || motion === 'emerge';
    return {
        flyClip, groundClip, groundIdleClip, poseClip,
        climbClip: onboarding ? studio.clip(null, mount.mountSeq) : undefined,
        walkClip: onboarding ? studio.clip(null, 819) : undefined,
        settleClip: onboarding ? studio.transition(mount.mountSeq, mount.poseSeq, Math.max(0, mount.poseFrame)) : undefined,
        idleClip: onboarding || motion === 'follow' ? studio.clip(null, 808) : undefined,
        jumpClip: motion === 'jump' && mount.jumpSeq >= 0 ? studio.clip(mount.baseId, mount.jumpSeq) : undefined,
        digNpcClip: motion === 'burrow' && mount.digNpcSeq >= 0 ? studio.clip(mount.baseId, mount.digNpcSeq) : undefined,
        emergeClip: burrow && mount.emergeNpcSeq >= 0 ? studio.clip(mount.baseId, mount.emergeNpcSeq) : undefined,
        dirtClip: burrow ? studio.burrowClip() : undefined,
    };
}

function preview(studio: MountStudio, mount: any, args: any) {
    const { motion, size, views } = args;
    if (mount.movement === 'ground' && ['fly', 'takeoff', 'land'].includes(motion)) throw new Error('Choose a ground motion for this mount.');
    if (mount.whistle?.travelStyle !== 'burrow' && ['burrow', 'emerge'].includes(motion)) throw new Error('Choose a mount with burrow travel.');
    const clips = previewClips(studio, mount, motion);
    const durationMs = Math.ceil(mountPreviewDuration(mount, clips, motion));
    const times: number[] = args.timesMs ?? (motion === 'jump' ? [0, 650, 875, 1100, 1200] :
        [...new Set([0, Math.floor(durationMs / 3), Math.floor(durationMs * 2 / 3), durationMs - 1])]);
    if (times.some(time => time >= durationMs)) throw new Error(`Choose times from 0 to ${durationMs - 1} ms for this preview.`);
    const separateScales = !sameMountModels(studio.npc(mount.baseId).models, studio.npc(mount.flyingBaseId).models);
    const scenes = times.map(elapsed => mountPreviewScene(mount, clips, {
        mode: motion, elapsed, separateScales, pairs: (form: 'flying' | 'ground') => mount.palette?.[form]?.pairs ?? [],
    }));
    const meshes = scenes.map(scene => combinedGeometry(scene.items));
    const framing = meshes.map(mesh => ({ vertices: mesh.vertices }));
    const texture = textureReader(studio), width = size * times.length, height = (size + 24) * views.length;
    const image = Buffer.alloc(width * height * 4);
    const panels = meshes.map((mesh, column) => {
        const { rgba, panels } = animationContactSheet({
            mesh, frames: [mesh], times: [times[column]], views, size, texture,
            framing, floorY: 0, raw: true,
        });
        for (let y = 0; y < height; y++) rgba.copy(image, (y * width + column * size) * 4, y * size * 4, (y + 1) * size * 4);
        return { timeMs: times[column], phase: scenes[column].phase, nativeFrame: scenes[column].nativeFrame, views: panels.map(panel => ({
            view: panel.view,
            bounds: { ...panel.bounds, x: column * size },
        })) };
    });
    return {
        png: encodePng(width, height, image),
        data: { id: mount.id, name: mount.name, motion, durationMs, width, height, panels },
    };
}

function geometry(studio: MountStudio, args: any) {
    const { id } = studio.npc(args.npcId);
    const clip = studio.clip(id, args.sequence);
    const { mesh } = clip;
    if (args.frame >= clip.length) throw new Error('Choose a native frame within this animation.');
    const sample = clip.frames.find((frame: any) => frame.nativeFrame === args.frame) ??
        studio.cache.sample(mesh, args.sequence).frames[args.frame];
    const { vertices, alpha } = sample;
    const rows = mesh.faces.map(([a, b, c, colour]: number[], index: number) => {
        const points: number[][] = [vertices[a], vertices[b], vertices[c]];
        const centroid = points[0].map((x, axis) => (x + points[1][axis] + points[2][axis]) / 3);
        const u = points[1].map((x, axis) => x - points[0][axis]), v = points[2].map((x, axis) => x - points[0][axis]);
        const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const norm = Math.hypot(...normal) || 1;
        const distance = args.near ? Math.hypot(...centroid.map((x, axis) => x - args.near[axis])) : 0;
        return { index, colour, texture: mesh.textures?.[index] ?? -1, alpha: alpha?.[index] ?? 0, distance, centroid,
            normal: normal.map(x => Math.round(x / norm * 1000) / 1000), points };
    });
    if (args.near) rows.sort((a: any, b: any) => a.distance - b.distance || a.index - b.index);
    const faces = rows.slice(args.offset, args.offset + args.limit);
    const data = { npcId: id, sequence: args.sequence, frame: args.frame, frameCount: clip.length, bounds: bounds({ vertices }),
        total: rows.length, offset: args.offset, faces };
    let png;
    if (args.render) {
        const marked = faces[0]?.index;
        const coloured = { ...mesh, faces: mesh.faces.map((row: number[], index: number) => index === marked ?
            [...row.slice(0, 3), 11196] : row), textures: mesh.textures?.map((id: number, index: number) => index === marked ? -1 : id) };
        png = animationContactSheet({ mesh: coloured, frames: [sample], times: [args.frame], views: ['perspective', 'side', 'top'],
            size: 240, texture: textureReader(studio) }).png;
    }
    return success(data, png);
}

function chooseCreature(studio: MountStudio, mount: any, { baseId, flyingBaseId, movement }: any) {
    const ground = studio.npc(baseId), flying = movement === 'ground' ? ground : studio.npc(flyingBaseId ?? baseId);
    const scale = (scale: number) => Math.max(16, Math.min(512, scale));
    const groundScale = scale(ground.scale), size = scale(flying.scale);
    const follow = ground.walk >= 0 ? ground.walk : ground.idle, idle = ground.idle;
    const fly = movement === 'ground' ? -1 : flying.walk >= 0 ? flying.walk : flying.idle;
    const seatHeight = (npc: number, motion: number, size: number) => {
        const vertices = studio.clip(npc, motion, true).frames[0].vertices;
        const factor = size / 128;
        const heights = vertices.filter(([x, , z]: number[]) => Math.abs(x * factor) < 48 && Math.abs(z * factor) < 96)
            .map(([, y]: number[]) => y * factor).sort((a: number, b: number) => a - b);
        return heights.length > 8 ? Math.max(0, Math.min(1024, Math.round(-heights[Math.floor(heights.length * .1)] - 90))) : 128;
    };
    const riderY = seatHeight(flying.id, movement === 'ground' ? idle : fly, size), groundY = seatHeight(ground.id, idle, groundScale);
    for (const field of [...derived, 'flightHandoffFrame', 'groundRiderX', 'groundRiderY', 'groundRiderZ', 'jumpSeat', 'shadowFaces']) delete mount[field];
    return Object.assign(mount, {
        name: ground.name.slice(0, 60), movement, baseId: ground.id, flyingBaseId: flying.id, idle, follow, fly,
        speed: mount.movement === movement ? mount.speed : movement === 'ground' ? 3 : 4,
        groundScale, scale: size, flightHeight: movement === 'ground' ? 0 : 480,
        riderX: 0, riderY, riderZ: 0, riderYaw: 0, ...(movement === 'flying' ? { groundRiderY: groundY } : {}),
        climbHeight: Math.ceil(groundY / 32) * 32, climbDistance: 160,
        jumpSeq: -1, digSeq: -1, digNpcSeq: -1, emergeNpcSeq: -1,
    });
}

function mountDraft(studio: MountStudio, document: any, draft: any) {
    const existing = document.mounts.find((mount: any) => mount.id === draft.id);
    const source = draft.copyFrom ? document.mounts.find((mount: any) => mount.id === draft.copyFrom) : existing;
    if (draft.copyFrom && !source) throw new Error('The mount to copy does not exist.');
    if (!source && !draft.creature) throw new Error('Choose a creature or give the ID of a mount to copy.');
    const mount = { ...structuredClone(source ?? template), id: draft.id,
        npcId: existing?.npcId, groundId: existing?.groundId, whistle: existing?.whistle ?? null };
    if (draft.creature) chooseCreature(studio, mount, draft.creature);
    for (const key of Object.keys(draft.set)) if (!editable.has(key)) throw new Error(`Unknown or generated mount field '${key}'. See mount_guide topic fields.`);
    const prior = { ...mount };
    for (const key of draft.unset) {
        if (!optional.has(key)) throw new Error(`The mount field '${key}' is required or cannot be removed.`);
        if (key === 'whistle') mount.whistle = null;
        else delete mount[key];
    }
    Object.assign(mount, draft.set);
    if (Object.hasOwn(draft.set, 'whistle') && mount.whistle && mount.whistle.wildernessTeleportLevel === undefined) {
        mount.whistle = { ...mount.whistle, wildernessTeleportLevel: existing?.whistle?.wildernessTeleportLevel ?? 0 };
    }
    if (mount.movement === 'ground') {
        mount.flyingBaseId = mount.baseId;
        mount.fly = -1;
        mount.scale = mount.groundScale;
    }
    if (mount.baseId !== prior.baseId) delete mount.groundSeatAnchor;
    if (mount.flyingBaseId !== prior.flyingBaseId || mount.fly !== prior.fly) {
        if (!draft.flyingSeat) delete mount.seatAnchor;
        if (!Object.hasOwn(draft.set, 'flightHandoffFrame')) delete mount.flightHandoffFrame;
    }
    if (mount.flyingBaseId !== prior.flyingBaseId && !Object.hasOwn(draft.set, 'shadowFaces')) delete mount.shadowFaces;
    if (mount.baseId !== prior.baseId || mount.flyingBaseId !== prior.flyingBaseId) delete mount.palette;
    const anchor = mount.groundSeatAnchor, groundSeat = draft.groundSeat;
    const face = groundSeat?.face ?? anchor?.face;
    if (groundSeat && face === undefined) throw new Error('Choose a ground back face before editing the seat attachment.');
    const weight = groundSeat?.rotationWeight ?? anchor?.rotationWeight;
    if (face !== undefined && (mount.idle !== prior.idle || mount.follow !== prior.follow ||
        groundSeat?.face !== undefined || groundSeat?.referenceFrame !== undefined || groundSeat?.resample)) {
        const referenceFrame = groundSeat?.referenceFrame ?? anchor?.referenceFrame ?? 0;
        mount.groundSeatAnchor = studio.groundSeatAnchor(mount.baseId, mount.idle, mount.follow, face, referenceFrame, weight);
    } else if (groundSeat?.rotationWeight !== undefined) {
        mount.groundSeatAnchor = { ...anchor, rotationWeight: weight };
    }
    if (draft.flyingSeat && mount.movement === 'ground') throw new Error('Use a ground seat face for this mount.');
    if (draft.flyingSeat) {
        mount.seatAnchor = studio.seatAnchor(mount.flyingBaseId, mount.fly, draft.flyingSeat.face, draft.flyingSeat.referenceFrame);
    }
    if (draft.palette) {
        const { ground, flying = ground } = draft.palette;
        mount.palette = { ground: studio.palette(mount.baseId, ground),
            flying: studio.palette(mount.flyingBaseId, mount.movement === 'ground' ? ground : flying) };
    }
    if (draft.shadowFace !== undefined) {
        const { mesh } = studio.clip(mount.flyingBaseId, -1, true);
        if (!mesh.faces[draft.shadowFace]) throw new Error('Choose a shadow face present on this creature.');
        mount.shadowFaces = connectedShadowFaces(mesh, draft.shadowFace);
        if (!mount.shadowFaces.length) throw new Error('This face does not belong to a connected flat shadow.');
    }
    if (mount.jumpSeq !== prior.jumpSeq && !Object.hasOwn(draft.set, 'jumpSeat')) delete mount.jumpSeat;
    if (draft.jump) {
        const { pitchWeight, rollWeight, pivot, face, referenceFrame, resample } = draft.jump;
        if (!mount.jumpSeat || resample || face !== undefined || referenceFrame !== undefined) mount.jumpSeat = studio.jumpSeat(mount, face, referenceFrame);
        mount.jumpSeat = { ...mount.jumpSeat, ...(pitchWeight !== undefined ? { pitchWeight } : {}),
            ...(rollWeight !== undefined ? { rollWeight } : {}), ...(pivot ? { pivot } : {}) };
    }
    return mount;
}

export function createMountAgent(presetsFile: string, getStudio: () => MountStudio) {
    const read = () => readZones(presetsFile, validatePresets, fallback);
    const save = (document: unknown, revision: string) => saveZones(presetsFile, document, revision, (value: unknown) => getStudio().validate(value), fallback);
    const find = (document: any, id: string) => document.mounts.find((mount: any) => mount.id === id);
    const checkedRevision = (revision: string) => {
        const current = read();
        if (current.revision !== revision) throw Object.assign(new Error('The mount catalogue changed. Reload before saving or previewing.'), { status: 409 });
        return current.document;
    };
    const search = (args: any) => {
        const { kind, query, offset } = args, studio = getStudio();
        if (kind === 'item') return studio.cache.search('item', query, offset);
        if (kind === 'animation') {
            if (args.actor === 'npc' && args.npcId === undefined) throw new Error('Supply the creature form NPC id or use actor rider.');
            return studio.animations(query, args.actor === 'rider' ? null : args.npcId, args.role, offset);
        }
        const result = studio.creatures({ mode: kind, query, offset });
        // Discovery returns the motion suggestions; read a saved preset separately for full tracks.
        return { ...result, rows: result.rows.map(({ fit, ...row }: any) => row) };
    };
    const call = (name: string, input: unknown) => {
        try {
            const args = contract.parseCall(name, input);
            if (name === 'mount_guide') return success(guide[args.topic as keyof typeof guide]);
            if (name === 'mount_search') return success(search(args));
            if (name === 'mount_geometry') return geometry(getStudio(), args);
            if (name === 'mount_inspect') {
                const { document, revision } = read();
                if (args.id) {
                    const mount = find(document, args.id);
                    if (!mount) throw new Error('That mount is not in the catalogue.');
                    return success({ revision, mount, boarding: boardingPlan(mount) });
                }
                const query = args.query.trim().toLowerCase();
                return success({ revision, mounts: document.mounts.filter((m: any) => `${m.name} ${m.id}`.toLowerCase().includes(query))
                    .map(({ id, name, movement, speed, baseId, flyingBaseId, follow, idle, fly, jumpSeq, npcId, groundId, whistle }: any) =>
                        ({ id, name, movement, speed, baseId, flyingBaseId, follow, idle, fly, jumpSeq, npcId, groundId, whistleId: whistle?.itemId, wildernessTeleportLevel: whistle?.wildernessTeleportLevel })) });
            }
            const document = checkedRevision(args.revision);
            if (name === 'mount_delete') {
                if (!find(document, args.id)) throw new Error('That mount is not in the catalogue.');
                const next = save({ ...document, mounts: document.mounts.filter((m: any) => m.id !== args.id) }, args.revision);
                return success({ revision: next.revision, deleted: args.id });
            }
            const index = document.mounts.findIndex((m: any) => m.id === args.draft.id);
            if (name === 'mount_create' && index >= 0) throw new Error('That mount ID is already used. Choose another ID or call mount_edit.');
            if (name === 'mount_edit' && index < 0) throw new Error('That mount is not in the catalogue. Call mount_create to add it.');
            const studio = getStudio(), draft = mountDraft(studio, document, args.draft);
            const mounts = [...document.mounts];
            if (index < 0) mounts.push(draft);
            else mounts[index] = draft;
            const edited = { version: 2, mounts };
            if (name === 'mount_create' || name === 'mount_edit') {
                const next = save(edited, args.revision);
                return success({ revision: next.revision, mount: find(next.document, draft.id) });
            }
            // Run catalogue identity/whistle checks before inspecting this draft's cache data.
            const normalized = find(validatePresets(edited), draft.id);
            const [mount] = studio.validate({ version: 2, mounts: [normalized] }).mounts;
            if (name === 'mount_preview') {
                const { data, png } = preview(studio, mount, args);
                return success({ revision: args.revision, ...data }, png);
            }
            return success({ revision: args.revision, mount, boarding: boardingPlan(mount) });
        } catch (error) {
            return contract.errorResult(error);
        }
    };
    return { read, save, call, template };
}
