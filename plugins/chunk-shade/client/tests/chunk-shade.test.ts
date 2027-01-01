import assert from "node:assert/strict";
import { MASK_HEIGHT, MASK_WIDTH, UNIFORM_BYTES, lockedSquares, maskTexels, maskUniforms } from "../chunkMask";
import { MASK_SAMPLER, shadeProgram } from "../chunkShaders";

const LUMBRIDGE = (50 << 8) | 50;
const cell = (50 - 32) * MASK_WIDTH + (50 - 15);

assert.equal(lockedSquares(null), null, "a world without chunks locks nothing");
const mask = lockedSquares([LUMBRIDGE, 1, "x"])!;
assert.equal(mask.length, MASK_WIDTH * MASK_HEIGHT);
assert.equal(mask[cell], 0, "an open chunk keeps its colour");
assert.equal(mask.reduce((sum, locked) => sum + locked, 0), mask.length - 1, "every other square is locked");

const texels = maskTexels(mask, 1, 0.5);
assert.deepEqual([...texels.slice(cell * 4, cell * 4 + 3)], [0, 255, 128]);
assert.equal(texels[(cell + 1) * 4], 255);
assert.ok(maskTexels(null, 1, 0.5).every((value) => value === 0));

const block = maskUniforms(mask, 0.9, 0.4);
assert.equal(block.byteLength, UNIFORM_BYTES);
const words = new Uint32Array(block);
assert.equal((words[cell >> 5] >>> (cell & 31)) & 1, 0);
assert.equal((words[(cell + 1) >> 5] >>> ((cell + 1) & 31)) & 1, 1);

const world: [string, string] = ["v", "in vec3 v_worldPos;\nvoid main() {\n    vec3 finalRgb = mix(surface, u_skyColor.rgb, fog);\n}"];
const shaded = shadeProgram(world);
assert.ok(shaded[1].includes("mix(chunkShade(surface, v_worldPos), u_skyColor.rgb, fog)"));
assert.equal(shadeProgram(shaded), shaded, "added once");
const player: [string, string] = ["v", "void main() { vec3 finalRgb = mix(surface, sky, fog); }"];
assert.equal(shadeProgram(player), player, "a program without a world position stays as it is");
assert.ok(shaded[1].includes(MASK_SAMPLER));
console.log("chunk-shade tests passed");
