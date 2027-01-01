/** The overworld in map squares (64 x 64 tiles): dungeons and instances lie outside and never turn gray. */
export const MASK_X = 15;
export const MASK_Y = 32;
export const MASK_WIDTH = 48;
export const MASK_HEIGHT = 34;

/** Uniform block of the WebGPU shader: 1632 bits in 13 vec4<u32>, then strength, darkness and two spares. */
export const MASK_WORDS = 52;
export const UNIFORM_BYTES = (MASK_WORDS + 4) * 4;

/**
 * Locked squares as one byte each, row by row from the south-west, or null when the world has no
 * chunks for this player. `open` holds map square ids (x << 8 | y).
 */
export function lockedSquares(open: unknown): Uint8Array | null {
    if (!Array.isArray(open)) return null;
    const mask = new Uint8Array(MASK_WIDTH * MASK_HEIGHT).fill(1);
    for (const id of open) {
        if (!Number.isInteger(id)) continue;
        const x = (id >> 8) - MASK_X;
        const y = (id & 255) - MASK_Y;
        if (x >= 0 && y >= 0 && x < MASK_WIDTH && y < MASK_HEIGHT) mask[y * MASK_WIDTH + x] = 0;
    }
    return mask;
}

/** RGBA texels for WebGL: locked, strength, darkness. */
export function maskTexels(mask: Uint8Array | null, strength: number, darkness: number): Uint8Array {
    const texels = new Uint8Array(MASK_WIDTH * MASK_HEIGHT * 4);
    if (!mask) return texels;
    for (let i = 0; i < mask.length; i++) {
        texels[i * 4] = mask[i] ? 255 : 0;
        texels[i * 4 + 1] = Math.round(strength * 255);
        texels[i * 4 + 2] = Math.round(darkness * 255);
        texels[i * 4 + 3] = 255;
    }
    return texels;
}

/** The same for WebGPU's uniform block. */
export function maskUniforms(mask: Uint8Array | null, strength: number, darkness: number): ArrayBuffer {
    const buffer = new ArrayBuffer(UNIFORM_BYTES);
    const words = new Uint32Array(buffer);
    if (mask) for (let i = 0; i < mask.length; i++) if (mask[i]) words[i >> 5] |= 1 << (i & 31);
    new Float32Array(buffer).set([strength, darkness], MASK_WORDS);
    return buffer;
}
