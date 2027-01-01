import { PicoGL, type DrawCall, type Program, type Texture } from "picogl";
import type { ConfigOf } from "@runelite/client/config/ConfigItem";
import { ConfigManager } from "@runelite/client/config/ConfigManager";
import { Plugin, type PluginDescriptor } from "@runelite/client/plugins/Plugin";
import { CLIENT_TOKEN, inject } from "@runelite/client/plugins/PluginInjector";
import { GameState } from "@runelite/api/GameState";
import { fetchContent } from "../../../network/serverConnection/contentApi";
import type { WebGLOsrsRenderer } from "../../../render/WebGLOsrsRenderer";
import type { ProgramSource } from "../../../render/shaders/ShaderUtil";
import {
    SCENE_EXTENSION_FIRST_BINDING,
    type WebGPUSceneExtension,
    type WebGPUSceneExtensionContext,
} from "../../../render/webgpu/sceneExtension";
import { toRuneLiteGameState } from "../../../runelite/impl/GameStateMapping";
import type { OsrsClient } from "../../OsrsClient";
import { ChunkShadeConfig } from "./ChunkShadeConfig";
import { MASK_HEIGHT, MASK_WIDTH, UNIFORM_BYTES, lockedSquares, maskTexels, maskUniforms } from "./chunkMask";
import { MASK_SAMPLER, shadeProgram, shadeSlots } from "./chunkShaders";

const POLL_MS = 3000;
/** GPUBufferUsage.UNIFORM | COPY_DST and GPUShaderStage.FRAGMENT, which the DOM types leave out. */
const UNIFORM_COPY_DST = 0x40 | 0x08;
const FRAGMENT_STAGE = 0x2;
type LinkedProgram = Program & { samplers?: Record<string, number> };

/**
 * Grays out the ground, scenery and NPCs of map squares the player has not unlocked. The server's
 * Chunk Locker plugin says which are open (GET /api/chunk-locker/<name>); other worlds answer
 * nothing and look as usual. Works on WebGL and WebGPU by adding a few lines to the scene shaders.
 */
export class ChunkShadePlugin extends Plugin {
    static descriptor: PluginDescriptor = {
        name: "Chunk Shade",
        enabledByDefault: false,
        description: "Grays out the parts of the world you have not unlocked",
        tags: ["chunk", "locked", "region", "gray"],
        configKey: "chunkshadeplugin",
    };

    static config = ChunkShadeConfig;

    readonly config: ConfigOf<typeof ChunkShadeConfig>;
    private readonly osrsClient: OsrsClient;
    private readonly fetchJson: (path: string) => Promise<any>;
    private mask: Uint8Array | null = null;
    private openKey = "";
    private revision = 0;
    private look = "";
    private timer?: ReturnType<typeof setInterval>;
    private loading = false;
    private readonly textures = new Map<WebGLOsrsRenderer, { texture: Texture; revision: number }>();

    constructor(osrsClient?: OsrsClient, deps?: { configManager?: ConfigManager; fetchJson?: (path: string) => Promise<any> }) {
        super();
        this.osrsClient = osrsClient ?? inject<OsrsClient>(CLIENT_TOKEN);
        this.config = (deps?.configManager ?? inject(ConfigManager)).getConfig(ChunkShadeConfig);
        this.fetchJson = deps?.fetchJson ?? fetchContent;
    }

    protected async startUp(): Promise<void> {
        this.timer = setInterval(() => void this.poll(), POLL_MS);
        void this.poll();
    }

    protected async shutDown(): Promise<void> {
        clearInterval(this.timer);
        this.timer = undefined;
        this.setOpen(null);
    }

    /** Asks the world for this player's open chunks. */
    async poll(): Promise<void> {
        const client = this.osrsClient as any;
        const name = String(client.localPlayerName || "").trim();
        if (toRuneLiteGameState(client.gameState) !== GameState.LOGGED_IN || !name) {
            // Keep the picture through a map load; drop it at the title screen.
            if (toRuneLiteGameState(client.gameState) === GameState.LOGIN_SCREEN) this.setOpen(null);
            return;
        }
        if (this.loading) return;
        this.loading = true;
        try {
            const answer = await this.fetchJson("/api/chunk-locker/" + encodeURIComponent(name));
            if (this.timer !== undefined) this.setOpen(answer?.open);
        } catch {
            // A world without Chunk Locker answers 404: nothing is locked.
            this.setOpen(null);
        } finally {
            this.loading = false;
        }
    }

    private setOpen(open: unknown): void {
        const key = Array.isArray(open) ? open.join() : "";
        if (key === this.openKey) return;
        this.openKey = key;
        this.mask = lockedSquares(key ? open : null);
        this.revision++;
    }

    private strength(): number {
        return Math.max(0, Math.min(100, Number(this.config.strength()))) / 100;
    }

    private darkness(): number {
        return Math.max(0, Math.min(90, Number(this.config.darkness()))) / 100;
    }

    /** Counts a changed setting as a new revision, so both renderers upload it. */
    private currentRevision(): number {
        const look = this.strength() + ":" + this.darkness();
        if (look !== this.look) {
            this.look = look;
            this.revision++;
        }
        return this.revision;
    }

    // WebGL

    transformSceneProgram(source: ProgramSource): ProgramSource {
        return shadeProgram(source);
    }

    sceneProgramsReady(renderer: WebGLOsrsRenderer, _programs: Program[]): void {
        this.textureFor(renderer);
    }

    /** Turned on after the scene shaders were built: build them again with the shade. */
    beforeSceneRender(renderer: WebGLOsrsRenderer): void {
        if (this.textures.has(renderer)) return;
        this.textureFor(renderer);
        renderer.rebuildScenePrograms().catch((error: unknown) => console.error("Chunk Shade: scene shader rebuild failed", error));
    }

    configureSceneDrawCall(renderer: WebGLOsrsRenderer, drawCall: DrawCall): void {
        if ((drawCall.currentProgram as LinkedProgram | undefined)?.samplers?.[MASK_SAMPLER] === undefined) return;
        drawCall.texture(MASK_SAMPLER, this.textureFor(renderer));
    }

    private textureFor(renderer: WebGLOsrsRenderer): Texture {
        const revision = this.currentRevision();
        const known = this.textures.get(renderer);
        if (known?.revision === revision) return known.texture;
        known?.texture.delete();
        const texture = renderer.app.createTexture2D(
            maskTexels(this.mask, this.strength(), this.darkness()), MASK_WIDTH, MASK_HEIGHT,
            { minFilter: PicoGL.NEAREST, magFilter: PicoGL.NEAREST },
        );
        this.textures.set(renderer, { texture, revision });
        return texture;
    }

    disposeRenderer(renderer: WebGLOsrsRenderer): void {
        this.textures.get(renderer)?.texture.delete();
        this.textures.delete(renderer);
    }

    // WebGPU

    createWebGPUSceneExtension({ device }: WebGPUSceneExtensionContext): WebGPUSceneExtension {
        const binding = SCENE_EXTENSION_FIRST_BINDING;
        const buffer = device.createBuffer({
            label: "chunk shade",
            size: UNIFORM_BYTES,
            usage: UNIFORM_COPY_DST,
        });
        let uploaded = -1;
        return {
            shaders: { world: { ...shadeSlots(binding, false), floorWater: "false" }, actor: shadeSlots(binding, true) },
            layoutEntries: [{ binding, visibility: FRAGMENT_STAGE, buffer: { type: "uniform" } }],
            bindGroupEntries: [{ binding, resource: { buffer } }],
            isActive: () => {
                if (!this.isStarted() || !this.mask || this.strength() === 0) return false;
                const revision = this.currentRevision();
                if (uploaded !== revision) {
                    device.queue.writeBuffer(buffer, 0, maskUniforms(this.mask, this.strength(), this.darkness()));
                    uploaded = revision;
                }
                return true;
            },
            dispose: () => buffer.destroy(),
        };
    }
}
