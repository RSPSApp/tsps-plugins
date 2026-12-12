"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

let root = process.env.TSPS_ROOT ?? __dirname;
while (!fs.existsSync(path.join(root, "server/package.json"))) {
    const parent = path.dirname(root);
    if (parent === root) throw new Error("Mount MCP requires a TSPS checkout.");
    root = parent;
}
const requireHost = createRequire(path.join(root, "server/package.json"));
const { z } = requireHost("zod");

const npcId = z.number().int().min(0).max(65534);
const sequenceId = npcId.min(-1);
const revision = z.string().regex(/^[a-f0-9]{64}$/);
const mountId = z.string().regex(/^[a-z][-a-z0-9]{0,63}$/);
const frame = z.number().int().min(0).max(4095);
const face = z.number().int().min(0).max(200000);
const vector = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
const colours = z.array(z.tuple([z.number().int().min(0).max(65535), z.number().int().min(0).max(65535)])).max(256);
const surface = z.object({ face, referenceFrame: frame.default(0) }).strict();
const movement = z.enum(["flying", "ground"]);
const motion = z.enum(["follow", "idle", "grounded", "ride", "fly", "mount", "takeoff", "land", "dismount", "jump", "burrow", "emerge"]);
const views = z.enum(["perspective", "front", "side", "back", "top"]);

const draft = z.object({
    id: mountId,
    copyFrom: mountId.optional().describe("Start from a saved preset while keeping the target mount's identity."),
    creature: z.object({ baseId: npcId, flyingBaseId: npcId.optional(), movement: movement.default("ground") }).strict()
        .optional().describe("Select a new creature. Seeds native idle/walk sequences and fit. Resets appearance and movement tied to the old creature."),
    set: z.record(z.string(), z.unknown()).default({}).describe("Set editable mount fields from mount_guide. Nested objects replace their current value."),
    unset: z.array(z.string()).max(32).default([]).describe("Remove optional fields such as a face anchor or shadow faces."),
    groundSeat: z.object({
        face: face.optional().describe("Ground back face. Omit to keep the existing face."),
        referenceFrame: frame.optional().describe("Ground idle frame. Omit to keep the existing reference or use frame zero for a new attachment."),
        rotationWeight: z.number().min(0).max(1).optional().describe("Idle and walking pitch and roll follow amount. Defaults to 0.6."),
        resample: z.boolean().default(false).describe("Regenerate the idle and walk tracks from the selected face."),
    }).strict().optional().describe("Attach the rider to a ground face, or adjust the current attachment."),
    flyingSeat: surface.optional().describe("Sample one face on the flying creature through the flight cycle."),
    jump: z.object({
        face: face.optional().describe("Sample this ground face in the jump. Defaults to the current ground seat face."),
        referenceFrame: frame.optional().describe("Ground idle reference frame. Defaults to the current ground seat's reference frame."),
        pitchWeight: z.number().min(0).max(1).optional(),
        rollWeight: z.number().min(0).max(1).optional(),
        pivot: z.tuple([z.number().finite(), z.number().finite()]).optional().describe("Rider-model pivot [height, depth] in native units, measured upward and toward the rear."),
        resample: z.boolean().default(false).describe("Regenerate an existing track from the selected ground face."),
    }).strict().optional(),
    palette: z.object({ ground: colours, flying: colours.optional() }).strict().optional()
        .describe("Native HSL palette swaps as [from,to] pairs. Ground-only mounts use the ground swaps for both forms."),
    shadowFace: face.optional().describe("Mark the connected flat shadow surrounding this face, as in Mount Studio."),
}).strict();

const definitions = {
    mount_guide: {
        description: "Start here for Mount Studio authoring. Shows the revision workflow, field groups, model units and example tool calls.",
        schema: z.object({ topic: z.enum(["workflow", "fields", "examples"]).default("workflow") }).strict(),
        readOnly: true,
    },
    mount_search: {
        description: "Find any visible NPC, suggested paired flying forms, compatible animations, or native whistle appearance items.",
        schema: z.object({
            kind: z.enum(["npc", "paired", "flying", "animation", "item"]), query: z.string().max(100).default(""),
            offset: z.number().int().min(0).max(100000).default(0), npcId: npcId.optional(),
            actor: z.enum(["npc", "rider"]).default("npc"),
            role: z.enum(["", "idle", "follow", "fly", "jump", "pose", "climb", "dig", "dig-npc", "emerge"]).default(""),
        }).strict(),
        readOnly: true,
    },
    mount_inspect: {
        description: "Read the current catalogue revision and saved mount summaries, or get the complete settings for one mount.",
        schema: z.object({ id: mountId.optional(), query: z.string().max(100).default("") }).strict(),
        readOnly: true,
    },
    mount_geometry: {
        description: "Inspect native NPC face indices, colours, vertices, centroids and normals for fitting seats, shadows and palette. Pages can be ordered by distance to a point in model units.",
        schema: z.object({
            npcId, sequence: sequenceId.default(-1), frame: frame.default(0), offset: z.number().int().min(0).max(65534).default(0),
            limit: z.number().int().min(1).max(100).default(24), near: vector.optional(),
            render: z.boolean().default(true).describe("Return an inline image of the pose and mark the first returned face."),
        }).strict(),
        readOnly: true,
    },
    mount_preview: {
        description: "Render side-by-side poses of a saved mount or unsaved revision-checked draft as an inline PNG. Review the exact seat, jump lean, palette and boarding motion from selectable views.",
        schema: z.object({
            revision, draft, motion: motion.default("ride"), timesMs: z.array(z.number().int().min(0).max(30000)).min(1).max(6).optional(),
            views: z.array(views).min(1).max(3).default(["perspective", "side"]),
            size: z.number().int().min(160).max(360).default(240),
        }).strict(),
        readOnly: true,
    },
    mount_validate: {
        description: "Validate a saved mount or an unsaved draft using the same cache checks as Mount Studio. Returns the normalized preset and generated animation tracks without saving.",
        schema: z.object({ revision, draft }).strict(),
        readOnly: true,
    },
    mount_create: {
        description: "Create a mount in the live catalogue using a discovered NPC form or a copy of a saved mount. Validates all settings before the atomic save.",
        schema: z.object({ revision, draft }).strict(),
    },
    mount_edit: {
        description: "Edit or replace a saved mount. Retains the mount ID and NPC slots. Preview and validate the same draft before saving.",
        schema: z.object({ revision, draft }).strict(),
    },
    mount_delete: {
        description: "Delete a saved mount and its whistle from the catalogue. Requires the current revision.",
        schema: z.object({ revision, id: mountId }).strict(),
    },
};

function errorResult(error) {
    const data = {
        code: error.code ?? (error.status === 409 ? "REVISION_CONFLICT" : "MOUNT_ERROR"),
        message: error.message ?? String(error),
        ...(error.issues ? { issues: error.issues } : {}),
        recovery: error.status === 409 ? "Call mount_inspect for the latest revision and reapply your draft." : "Use mount_guide for fields and examples.",
    };
    return { isError: true, structuredContent: data, content: [{ type: "text", text: JSON.stringify(data) }] };
}

function parseCall(name, args) {
    const definition = Object.hasOwn(definitions, name) ? definitions[name] : undefined;
    if (!definition) throw Object.assign(new Error("Unknown Mount Studio tool."), { code: "UNKNOWN_TOOL" });
    const parsed = definition.schema.safeParse(args ?? {});
    if (!parsed.success) {
        throw Object.assign(new Error("Mount Studio arguments do not match the tool schema."), {
            code: "INVALID_ARGUMENTS",
            issues: parsed.error.issues.map(({ path, message }) => ({ path, message })),
        });
    }
    return parsed.data;
}

function registerMountTools(server, call) {
    for (const [name, { description, schema, readOnly }] of Object.entries(definitions)) {
        server.registerTool(name, {
            description,
            inputSchema: schema,
            annotations: {
                readOnlyHint: !!readOnly,
                destructiveHint: name === "mount_edit" || name === "mount_delete",
                idempotentHint: !!readOnly,
                openWorldHint: false,
            },
        }, async args => {
            try {
                return await call(name, parseCall(name, args));
            } catch (error) {
                return errorResult(error);
            }
        });
    }
    server.registerResource?.("mount-guide", "mount://guide", {
        description: "Mount Studio authoring workflow",
        mimeType: "application/json",
    }, async uri => ({
        contents: [{ uri: String(uri), mimeType: "application/json", text: JSON.stringify((await call("mount_guide", {})).structuredContent) }],
    }));
}

module.exports = { requireHost, parseCall, errorResult, registerMountTools };
