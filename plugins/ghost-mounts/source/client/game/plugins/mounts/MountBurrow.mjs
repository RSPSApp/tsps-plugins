// Cache 242: mole_mud_cloud_spotanim, model 12078 and sequence 3317.
export const BURROW_DIRT_ACTOR_ID = 64500;
export const BURROW_DIRT_MODEL_ID = 12078;
export const BURROW_DIRT_SEQUENCE_ID = 3317;
export const BURROW_DIRT_GRAPHIC_ID = 571;
export const BURROW_DIRT_WIDTH_SCALE = 136;
export const BURROW_DIRT_HEIGHT_SCALE = 60;
export const BURROW_DIG_END = 0.30;
export const BURROW_EMERGE_START = 0.70;

// Use the native effect's low, opaque clods. The first frames are collapsed.
const FIRST_DIRT_FRAME = 6;
const DIRT_FRAMES = 5;

export function isBuried(progress) {
    return progress >= BURROW_DIG_END && progress < BURROW_EMERGE_START;
}

export function burrowTraversalPosition(progress, depth) {
    const travel = Math.min(1, Math.max(0, (progress - BURROW_DIG_END) / (BURROW_EMERGE_START - BURROW_DIG_END)));
    const sink = Math.max(0, Math.min(1, progress / BURROW_DIG_END, (1 - progress) / (1 - BURROW_EMERGE_START)));
    const ease = value => value * value * (3 - 2 * value);
    return { travel: ease(travel), elevation: -depth * ease(sink) };
}

export function burrowBodyPose(progress, digSequence, emergeSequence, dirtElapsed) {
    if (isBuried(progress)) {
        const travel = (progress - BURROW_DIG_END) / (BURROW_EMERGE_START - BURROW_DIG_END);
        return {
            hiddenRider: true, typeId: BURROW_DIRT_ACTOR_ID, sequence: BURROW_DIRT_SEQUENCE_ID,
            frame: FIRST_DIRT_FRAME + (dirtElapsed === undefined
                ? Math.min(DIRT_FRAMES - 1, Math.floor(travel * DIRT_FRAMES))
                : Math.floor(dirtElapsed / 100) % DIRT_FRAMES), elevation: 2,
        };
    }
    const digging = progress < BURROW_DIG_END;
    return {
        hiddenRider: false,
        sequence: digging ? digSequence : emergeSequence,
        clipProgress: digging ? progress / BURROW_DIG_END : (progress - BURROW_EMERGE_START) / (1 - BURROW_EMERGE_START),
    };
}
