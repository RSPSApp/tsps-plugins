import type { GeometryPluginHooks } from "@rsps/client/game/plugins/external/GeometryPlugins";
import { buildHdpsUnderwaterMap } from "./HdpsUnderwaterMap";
import { createHdpsTerrainAppearance } from "./HdpsTerrainAppearance";
import { createHdpsSceneryDecorations, createHdpsTitleScenery } from "./HdpsTitleScenery";
import { createHdpsSceneryAppearance } from "./HdpsSceneryAppearance";
import { buildHdpsTerrainShadow } from "./HdpsTerrainShadow";

export const geometry: GeometryPluginHooks = {
    buildUnderwater: buildHdpsUnderwaterMap,
    createTerrainAppearance: createHdpsTerrainAppearance,
    createTitleScenery: createHdpsTitleScenery,
    createSceneryDecorations: createHdpsSceneryDecorations,
    createSceneryAppearance: createHdpsSceneryAppearance,
    buildTerrainShadow: buildHdpsTerrainShadow,
};
