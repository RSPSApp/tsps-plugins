import type { VisualAssetBundle } from "@rsps/client/common/cache/VisualAssetBundle";
import type { LoadedCache } from "@rsps/client/game/Caches";
import type { HdpsUiThemeData } from "./HdpsUiThemeData";

type BundledTheme = { target: VisualAssetBundle["target"]; gzip: string };
type CacheInfo = LoadedCache["info"];

declare const __HDPS_BUNDLED_UI__: BundledTheme | undefined;
const bundled = typeof __HDPS_BUNDLED_UI__ === "undefined" ? undefined : __HDPS_BUNDLED_UI__;
let theme: Promise<HdpsUiThemeData | undefined> | undefined;

export function hasBundledHdpsUi(info: CacheInfo | undefined, target = bundled?.target): boolean {
    return !!info && !!target && target.game === info.game && target.revision === info.revision && target.cacheName === info.name;
}

export function loadBundledHdpsUi(info: CacheInfo | undefined): Promise<HdpsUiThemeData | undefined> | undefined {
    if (!bundled || !hasBundledHdpsUi(info)) return undefined;
    return theme ??= decodeTheme(bundled.gzip).catch(error => {
        console.warn("HDPS: bundled 2010 artwork could not be loaded", error);
        return undefined;
    });
}

async function decodeTheme(gzip: string): Promise<HdpsUiThemeData> {
    const bytes = Uint8Array.from(atob(gzip), character => character.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).json();
}
