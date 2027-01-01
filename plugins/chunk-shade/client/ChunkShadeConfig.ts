import { ConfigGroup, ConfigItem } from "@runelite/client/config/ConfigItem";

export const ChunkShadeConfig = ConfigGroup("chunkshade", {
    strength: ConfigItem({
        name: "Gray strength",
        description: "How much colour locked chunks lose. 100 is fully gray, 0 turns the effect off.",
        position: 1,
        units: "%",
        range: { min: 0, max: 100 },
        default: 90,
    }),
    darkness: ConfigItem({
        name: "Darkness",
        description: "How much darker locked chunks are.",
        position: 2,
        units: "%",
        range: { min: 0, max: 90 },
        default: 40,
    }),
});
