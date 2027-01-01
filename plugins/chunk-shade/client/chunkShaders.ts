import { MASK_HEIGHT, MASK_WIDTH, MASK_X, MASK_Y } from "./chunkMask";

export const MASK_SAMPLER = "u_chunkShadeMask";

const GLSL = `
uniform highp sampler2D ${MASK_SAMPLER};
vec3 chunkShade(vec3 color, vec3 worldPos) {
    ivec2 square = ivec2(floor(worldPos.xz / 64.0)) - ivec2(${MASK_X}, ${MASK_Y});
    if (square.x < 0 || square.y < 0 || square.x >= ${MASK_WIDTH} || square.y >= ${MASK_HEIGHT}) return color;
    vec4 mask = texelFetch(${MASK_SAMPLER}, square, 0);
    if (mask.r < 0.5) return color;
    return mix(color, vec3(dot(color, vec3(0.299, 0.587, 0.114))) * (1.0 - mask.b), mask.g);
}
`;

const WORLD_POS = "in vec3 v_worldPos;";
/** Where every scene shader with a world position mixes in the fog. */
const FOG_MIX = /vec3 finalRgb = mix\(\s*surface,/;

/** Adds the shade to a scene program. Programs without a world position (players) stay as they are. */
export function shadeProgram(source: [string, string]): [string, string] {
    const [vertex, fragment] = source;
    if (!fragment.includes(WORLD_POS) || !FOG_MIX.test(fragment) || fragment.includes(MASK_SAMPLER)) return source;
    return [vertex, fragment.replace(WORLD_POS, WORLD_POS + GLSL).replace(FOG_MIX, "vec3 finalRgb = mix(chunkShade(surface, v_worldPos),")];
}

/** The WGSL the scene extension adds; `binding` is its uniform block in group(1). */
export function shadeSlots(binding: number, actor: boolean) {
    const position = actor ? "input.v_chunkPos" : "input.v_worldPos.xz";
    return {
        declarations: `
struct ChunkShade {
    mask: array<vec4<u32>, 13>,
    look: vec4<f32>,
};
@group(1) @binding(${binding}) var<uniform> chunkShadeU: ChunkShade;
fn chunkShade(color: vec3<f32>, worldPos: vec2<f32>) -> vec3<f32> {
    let square = vec2<i32>(floor(worldPos / 64.0)) - vec2<i32>(${MASK_X}, ${MASK_Y});
    if (square.x < 0 || square.y < 0 || square.x >= ${MASK_WIDTH} || square.y >= ${MASK_HEIGHT}) {
        return color;
    }
    let index = u32(square.y * ${MASK_WIDTH} + square.x);
    let word = chunkShadeU.mask[index / 128u][(index / 32u) % 4u];
    if (((word >> (index % 32u)) & 1u) == 0u) {
        return color;
    }
    let gray = vec3<f32>(dot(color, vec3<f32>(0.299, 0.587, 0.114))) * (1.0 - chunkShadeU.look.y);
    return mix(color, gray, chunkShadeU.look.x);
}
`,
        varyings: actor ? "\n    @location(5) v_chunkPos: vec2<f32>," : "",
        vertex: actor ? "    out.v_chunkPos = localPos.xz;" : "",
        textureSample: "    textureColor = sampleModelTexture(input.v_texId, nativeTextureUv(input.v_texId, input.v_texCoord));",
        animateTexture: "true",
        palette: "",
        shade: `    surface = chunkShade(surface, ${position});`,
    };
}
