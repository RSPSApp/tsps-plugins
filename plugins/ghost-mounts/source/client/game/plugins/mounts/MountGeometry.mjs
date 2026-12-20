import {seatHeightOffset} from './MountAppearance.mjs';

export function mountClipDuration(lengths, frameDuration = 20) {
    return lengths.reduce((total, length) => total + Math.max(1, length) * frameDuration, 0);
}

/** A finite pose cache needs a bounded number of interpolations per pair of native frames. */
export function sampleMountFrames(lengths, elapsed, loop = true, frameDuration = 20) {
    const total = mountClipDuration(lengths, frameDuration);
    if (!total) return { frame: 0, next: 0, alpha: 0 };
    let time = Math.max(0, elapsed);
    time = loop ? time % total : Math.min(time, total);
    for (let frame = 0; frame < lengths.length; frame++) {
        const duration = Math.max(1, lengths[frame]) * frameDuration;
        const last = frame === lengths.length - 1;
        if (time < duration || last) {
            const next = last ? loop ? 0 : frame : frame + 1;
            const alpha = next === frame ? 0 : Math.min(15, Math.floor(time / duration * 16)) / 16;
            return { frame, next, alpha };
        }
        time -= duration;
    }
    return { frame: 0, next: 0, alpha: 0 };
}

export function mountAirWeight(height, flightHeight) {
    const lift = Math.max(0, Math.min(1, height / Math.max(1, flightHeight)));
    return lift * lift * (3 - 2 * lift);
}
/** Model units: 128 per tile. These calculations are shared by Studio and gameplay. */
export function approachVector(side) {
    return side === 'right' ? [1, 0] : side === 'rear' ? [0, 1] : side === 'front' ? [0, -1] : [-1, 0];
}
export function rotateOffset(x,z,rotation=0) {
    const a=rotation*Math.PI/1024,c=Math.cos(a),s=Math.sin(a);
    return {x:x*c+z*s,z:-x*s+z*c};
}
export function groundedMountSeat(mount) {
    return {
        x: mount.groundRiderX ?? mount.riderX,
        y: mount.groundRiderY ?? mount.riderY,
        z: mount.groundRiderZ ?? mount.riderZ,
    };
}
export function boardingPlan(mount,rotation=0) {
    const direction = approachVector(mount.approachSide);
    const offset=rotateOffset(direction[0]*mount.approachDistance*128,direction[1]*mount.approachDistance*128,rotation);
    // The native walk ends at a tile centre even when the creature faces diagonally.
    const side = {x:Math.round(offset.x/128)*128,z:Math.round(offset.z/128)*128};
    const grounded = groundedMountSeat(mount);
    const seat = { ...rotateOffset(grounded.x,grounded.z,rotation), y: Math.max(0, grounded.y) };
    const dx = side.x - seat.x, dz = side.z - seat.z, distance = Math.hypot(dx, dz);
    const reach = Math.min(distance, mount.climbDistance);
    const from = { x: seat.x + (distance ? dx / distance * reach : 0), z: seat.z + (distance ? dz / distance * reach : 0) };
    const inset=Math.min(32,reach/4);
    const top={x:seat.x+(distance?dx/distance*inset:0),y:Math.min(seat.y,mount.climbHeight),z:seat.z+(distance?dz/distance*inset:0)};
    return { side, seat, from, top, reach, walkDuration: (distance - reach) / 160 * 1000,
        valid: mount.riderY >= 0 && grounded.y >= 0,
        error: mount.riderY < 0 || grounded.y < 0 ? 'The rider seat is below ground. Raise the rider before boarding.' : '' };
}
export function boardingPosition(mount, phase, progress,rotation=0) {
    const plan = boardingPlan(mount,rotation), p = Math.max(0, Math.min(1, progress));
    if (phase === 'walk') return { x: plan.side.x + (plan.from.x - plan.side.x) * p, y: 0, z: plan.side.z + (plan.from.z - plan.side.z) * p };
    const t = p * p * (3 - 2 * p);
    if(phase==='settle')return {x:plan.top.x+(plan.seat.x-plan.top.x)*t,y:plan.top.y+(plan.seat.y-plan.top.y)*t,z:plan.top.z+(plan.seat.z-plan.top.z)*t};
    return { x: plan.from.x + (plan.top.x - plan.from.x) * t,
        y: plan.top.y * t, z: plan.from.z + (plan.top.z - plan.from.z) * t };
}
/** @param {{ next: number, alpha: number }=} sample */
export function riderPosition(mount, elevation, rotation = 0, frame = 0, anchorWeight = 1, sample = undefined) {
    const a = rotation * Math.PI / 1024, c = Math.cos(a), s = Math.sin(a);
    return { x: mount.riderX * c + mount.riderZ * s, y: elevation + mount.riderY + seatHeightOffset(mount, frame, sample) * anchorWeight,
        z: -mount.riderX * s + mount.riderZ * c, rotation: (rotation + Math.round(mount.riderYaw * 2048 / 360) + 2048) & 2047 };
}

/** Use the old ground seat to choose a safe bridge for profiles with distinct bodies. */
export function mountFlightBridge(mount) {
    if (Number.isInteger(mount.flightHandoffFrame)) {
        return { frame: mount.flightHandoffFrame, minHeight: mount.flightHandoffMinHeight ?? 0 };
    }
    const differentBodies = mount.baseId !== undefined && mount.flyingBaseId !== undefined && mount.baseId !== mount.flyingBaseId;
    if (!differentBodies && (mount.groundScale ?? mount.scale ?? 128) === (mount.scale ?? 128)) return undefined;
    const ground = groundedMountSeat(mount);
    const lift = mount.riderY + seatHeightOffset(mount, 0) - ground.y;
    return { frame: 0, minHeight: Math.min(Math.max(0, Math.ceil(lift)), Math.max(0, mount.flightHeight - 64)) };
}

/** Join different models at a low pose whose geometry clears the ground.
 * @param {{ next: number, alpha: number }=} airSample
 */
export function flightHandoff(mount, elevation, frame, skeletal = false, airSample = undefined) {
    const bridgePose = mountFlightBridge(mount);
    if (!bridgePose) return undefined;
    const { frame: bridge, minHeight: start } = bridgePose;
    const height = Math.min(start + 384, mount.flightHeight);
    if (height <= start || elevation < start || elevation >= height) return undefined;
    const smooth = p => p * p * (3 - 2 * p);
    const progress = (elevation - start) / (height - start);
    const blend = smooth(Math.max(0, progress * 2 - 1));
    const anchor = seatHeightOffset(mount, bridge);
    const ground = groundedMountSeat(mount);
    const groundedWeight = 1 - smooth(progress);
    const lift = (ground.y - mount.riderY - anchor) * groundedWeight;
    // Skeletal poses use actual clip samples. Classic NPCs can blend two frame transforms.
    const bodyFrame = skeletal ? Math.round(bridge + (frame - bridge) * blend) : bridge;
    const animatedSeat = skeletal ? seatHeightOffset(mount, bodyFrame)
        : anchor + (seatHeightOffset(mount, frame, airSample) - anchor) * blend;
    return { frame: bodyFrame, blend: skeletal ? 0 : blend, lift,
        x: (ground.x - mount.riderX) * groundedWeight,
        z: (ground.z - mount.riderZ) * groundedWeight,
        seatHeight: mount.riderY + animatedSeat };
}

export function blendAngle(from,to,progress){
    const delta=((to-from+3072)&2047)-1024,p=Math.max(0,Math.min(1,progress));
    return Math.round(from+delta*p)&2047;
}
