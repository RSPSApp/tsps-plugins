const whole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

// Cache 242: human_unconscious_transition_barely_conscious. The final frame
// puts the player on the ground, clutching their head.
export const WOUNDED_RIDER_SEQUENCE = 9433;
export const KNOCK_OFF_FALL_MS = 1800;

/** Cache variants can share exactly the same body while changing colours or animation IDs. */
export function sameMountModels(ground, flying) {
    if (!ground?.length || ground.length !== flying?.length) return false;
    for (let i = 0; i < ground.length; i++) {
        if (ground[i] !== flying[i]) return false;
    }
    return true;
}

/** Height samples are native model coordinates, before the configured creature scale. */
export function validateSeatAnchor(anchor, mount) {
    if (anchor == null) return undefined;
    if (anchor.npcId !== mount.flyingBaseId || anchor.sequence !== mount.fly
        || !whole(anchor.face, 0, 200000) || !Array.isArray(anchor.heights)
        || !anchor.heights.length || anchor.heights.length > 240
        || !whole(anchor.referenceFrame, 0, anchor.heights.length - 1)
        || !anchor.heights.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 8192)) {
        throw new Error('Choose the seat face again for this flying creature and animation.');
    }
    return { npcId: anchor.npcId, sequence: anchor.sequence, face: anchor.face,
        referenceFrame: anchor.referenceFrame, heights: [...anchor.heights] };
}

/** @param {{ next: number, alpha: number }=} sample */
export function seatHeightOffset(mount, frame = 0, sample = undefined) {
    const anchor = mount.seatAnchor;
    if (!anchor || anchor.npcId !== mount.flyingBaseId || anchor.sequence !== mount.fly) return 0;
    const height = seatSample(anchor.heights, frame, sample);
    return (anchor.heights[anchor.referenceFrame] - height) * mount.scale / 128;
}

/** Ground tracks share the idle face position as their origin. Up is positive Y. */
export function validateGroundSeatAnchor(anchor, mount) {
    if (anchor == null) return undefined;
    const sequences = new Set([mount.idle ?? -1, mount.follow ?? -1]);
    if (anchor.npcId !== mount.baseId || !whole(anchor.npcId, 0, 65534) ||
        !whole(anchor.face, 0, 200000) || !Array.isArray(anchor.tracks) ||
        anchor.tracks.length !== sequences.size || !whole(anchor.referenceFrame, 0, 239)) {
        throw new Error('Choose the seat face again for this ground creature and its animations.');
    }
    const { rotationWeight } = anchor;
    if (rotationWeight !== undefined && (!Number.isFinite(rotationWeight) || rotationWeight < 0 || rotationWeight > 1)) {
        throw new Error('Ground rider rotation follow amount must be between 0 and 1.');
    }
    const tracks = anchor.tracks.map(track => {
        if (!track || !sequences.delete(track.sequence) || !whole(track.sequence, -1, 65534) ||
            !Array.isArray(track.offsets) || !track.offsets.length || track.offsets.length > 240 ||
            track.sequence === -1 && track.offsets.length !== 1 ||
            !track.offsets.every(offset => Array.isArray(offset) && offset.length === 3 &&
                offset.every(value => Number.isFinite(value) && Math.abs(value) <= 8192))) {
            throw new Error('Invalid ground seat motion for the selected creature animations.');
        }
        if (!validSeatAngles(track.angles, track.offsets.length)) {
            throw new Error('Invalid rider angles for the selected ground animation.');
        }
        return { sequence: track.sequence, offsets: track.offsets.map(offset => [...offset]),
            ...(track.angles ? { angles: track.angles.map(pair => [...pair]) } : {}) };
    });
    const idle = tracks.find(track => track.sequence === (mount.idle ?? -1));
    if (!idle?.offsets[anchor.referenceFrame]?.every(value => value === 0)) {
        throw new Error('The ground seat reference must be a frame of the idle animation.');
    }
    return { npcId: anchor.npcId, face: anchor.face, referenceFrame: anchor.referenceFrame, tracks,
        ...(rotationWeight !== undefined ? { rotationWeight } : {}) };
}

function groundTrack(mount, sequence) {
    return mount.groundSeatAnchor?.npcId === mount.baseId
        ? mount.groundSeatAnchor?.tracks.find(track => track.sequence === sequence) : undefined;
}

function seatSample(samples, frame, sample) {
    const at = index => samples[Math.max(0, Math.min(samples.length - 1, Math.floor(index)))];
    const from = at(frame);
    if (!sample?.alpha) return from;
    const to = at(sample.next);
    if (typeof from === 'number') return from + (to - from) * sample.alpha;
    return from.map((value, axis) => value + (to[axis] - value) * sample.alpha);
}

function validSeatAngles(angles, frameCount) {
    return angles === undefined || Array.isArray(angles) && angles.length === frameCount &&
        angles.every(pair => Array.isArray(pair) && pair.length === 2 &&
            pair.every(value => Number.isFinite(value) && Math.abs(value) <= 180));
}

/** @param {{ next: number, alpha: number }=} sample */
export function groundSeatOffset(mount, sequence, frame = 0, sample = undefined) {
    const track = groundTrack(mount, sequence);
    if (!track) return [0, 0, 0];
    return seatSample(track.offsets, frame, sample).map(value => value * mount.groundScale / 128);
}

/** @param {{ next: number, alpha: number }=} sample */
export function groundSeatTilt(mount, sequence, frame = 0, sample = undefined) {
    const track = groundTrack(mount, sequence);
    const weight = mount.groundSeatAnchor?.rotationWeight ?? .6;
    if (!track?.angles || weight === 0) return undefined;
    let [pitch, roll] = seatSample(track.angles, frame, sample);
    if (mount.riderYaw && (pitch || roll)) {
        // Change coordinate axes using the animated up vector.
        const radians = Math.PI / 180;
        const sp = Math.sin(pitch * radians), cp = Math.cos(pitch * radians);
        const sr = Math.sin(roll * radians), cr = Math.cos(roll * radians);
        const sy = Math.sin(mount.riderYaw * radians), cy = Math.cos(mount.riderYaw * radians);
        const x = sr * cp * cy - sp * sy, y = cr * cp, z = sr * cp * sy + sp * cy;
        pitch = Math.atan2(z, Math.hypot(x, y)) / radians;
        roll = Math.atan2(x, y) / radians;
    }
    pitch = Math.round(pitch * weight * 10) / 10;
    roll = Math.round(roll * weight * 10) / 10;
    if (pitch === 0 && roll === 0) return undefined;
    const [pivotY, pivotZ] = mount.jumpSeat?.pivot ?? [74, 0];
    return { pitch, roll, pivotY, pivotZ };
}

/** Seat motion measured against the creature's native jump frames in scaled model units. */
export function validateJumpSeat(track, mount) {
    if (track == null || track.sequence !== mount.jumpSeq || track.npcId !== mount.baseId) return undefined;
    if (!whole(track.sequence, 0, 65534) || !whole(track.scale, 16, 512) || !Array.isArray(track.offsets) ||
        !track.offsets.length || track.offsets.length > 240 ||
        !track.offsets.every(offset => Array.isArray(offset) && offset.length === 3 &&
            offset.every(value => Number.isFinite(value) && Math.abs(value) <= 512))) {
        throw new Error('Invalid rider offsets for the selected jumping animation.');
    }
    const { angles, pivot, pitchWeight, rollWeight } = track;
    if (!validSeatAngles(angles, track.offsets.length)) {
        throw new Error('Invalid rider angles for the selected jumping animation.');
    }
    if (pivot !== undefined && (!Array.isArray(pivot) || pivot.length !== 2 ||
        !pivot.every(value => Number.isFinite(value) && Math.abs(value) <= 256))) {
        throw new Error('Invalid rider pivot for the selected jumping animation.');
    }
    if ([pitchWeight, rollWeight].some(weight => weight !== undefined &&
        (!Number.isFinite(weight) || weight < 0 || weight > 1))) {
        throw new Error('Jump rider pitch and roll follow amounts must be between 0 and 1.');
    }
    return { npcId: track.npcId, sequence: track.sequence, scale: track.scale, offsets: track.offsets.map(offset => [...offset]),
        ...(angles ? { angles: angles.map(pair => [...pair]) } : {}), ...(pivot ? { pivot: [...pivot] } : {}),
        ...(pitchWeight !== undefined ? { pitchWeight } : {}), ...(rollWeight !== undefined ? { rollWeight } : {}) };
}

const jumpSeatBlend = progress => Math.max(0, Math.min(1, (1 - progress) * 10));

/** @param {{ next: number, alpha: number }=} sample */
export function jumpSeatOffset(mount, frame, progress, sample = undefined) {
    const track = mount.jumpSeat;
    if (!track || track.sequence !== mount.jumpSeq || track.npcId !== mount.baseId || progress === undefined) return [0, 0, 0];
    const offset = seatSample(track.offsets, frame, sample);
    const blend = mount.groundScale / track.scale * jumpSeatBlend(progress);
    return offset.map(value => value * blend);
}

/** @param {{ next: number, alpha: number }=} sample */
export function jumpSeatTilt(mount, frame, progress, sample = undefined) {
    const track = mount.jumpSeat;
    if (!track?.angles || track.sequence !== mount.jumpSeq || track.npcId !== mount.baseId || progress === undefined) return undefined;
    const angles = seatSample(track.angles, frame, sample);
    const blend = jumpSeatBlend(progress);
    const pitch = Math.round(angles[0] * (track.pitchWeight ?? .6) * blend * 10) / 10;
    const roll = Math.round(angles[1] * (track.rollWeight ?? .6) * blend * 10) / 10;
    if (pitch === 0 && roll === 0) return undefined;
    const [pivotY, pivotZ] = track.pivot ?? [74, 0];
    return { pitch, roll, pivotY, pivotZ };
}

export function validateMountPalette(palette) {
    if (palette == null) return undefined;
    const result = {};
    for (const form of ['flying', 'ground']) {
        const row = palette[form];
        if (!row || !whole(row.npcId, 0, 65534) || !Array.isArray(row.pairs) || row.pairs.length > 256
            || !row.pairs.every(p => Array.isArray(p) && p.length === 2 && p.every(n => whole(n, 0, 65535)))
            || new Set(row.pairs.map(p => p[0])).size !== row.pairs.length
            || !Array.isArray(row.recolorFrom) || !Array.isArray(row.recolorTo)
            || row.recolorFrom.length !== row.recolorTo.length || row.recolorFrom.length > 1024
            || ![...row.recolorFrom, ...row.recolorTo].every(n => whole(n, 0, 65535))) {
            throw new Error('Mount palettes need valid native colour swaps for both forms.');
        }
        result[form] = { npcId: row.npcId, pairs: row.pairs.map(p => [...p]),
            recolorFrom: [...row.recolorFrom], recolorTo: [...row.recolorTo] };
    }
    return result;
}

export function paletteFields(mount, form) {
    const palette = mount.palette?.[form], npcId = form === 'flying' ? mount.flyingBaseId : mount.baseId;
    return palette?.npcId === npcId ? { recolorFrom: palette.recolorFrom, recolorTo: palette.recolorTo } : {};
}

export function paletteMesh(mesh, pairs = []) {
    if (!pairs.length) return mesh;
    const colours = new Map(pairs);
    return { ...mesh, faces: mesh.faces.map(face => [...face.slice(0, 3), colours.get(face[3]) ?? face[3]]) };
}

/** Native shadows are flat, dark faces at the bottom of a creature mesh. Preview before saving. */
export function flatShadowFaces(mesh){
    const bottom=Math.max(...mesh.vertices.map(v=>v[1]));
    return mesh.faces.flatMap((face,index)=>face[3]%128<=8&&face.slice(0,3).every(vertex=>Math.abs(mesh.vertices[vertex][1]-bottom)<=2)?[index]:[]);
}
export function connectedShadowFaces(mesh,face){
    const triangle=mesh.faces[face];if(!triangle)return[];
    const ys=triangle.slice(0,3).map(vertex=>mesh.vertices[vertex][1]);
    if(Math.max(...ys)-Math.min(...ys)>8)throw new Error('Pick a flat face in the built-in shadow.');
    const y=ys.reduce((a,b)=>a+b)/3,vertices=new Set(triangle.slice(0,3)),result=new Set([face]);let changed=true;
    while(changed){changed=false;mesh.faces.forEach((f,i)=>{
        if(result.has(i)||!f.slice(0,3).some(v=>vertices.has(v))||!f.slice(0,3).every(v=>Math.abs(mesh.vertices[v][1]-y)<=8))return;
        result.add(i);for(const v of f.slice(0,3))vertices.add(v);changed=true;
    });}
    return[...result].sort((a,b)=>a-b);
}
