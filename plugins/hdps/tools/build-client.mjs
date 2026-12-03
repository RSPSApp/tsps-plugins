#!/usr/bin/env node
import { createRequire } from "node:module";
import { readFile, mkdir, writeFile, realpath, rename, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";

const plugin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const values = new Map();
const options = new Set(["--client", "--out", "--assets", "--asset-url", "--version", "--cache-zip-url"]);
for (let i = 2; i < process.argv.length; i += 2) {
    const option = process.argv[i];
    const value = process.argv[i + 1];
    if (!options.has(option) || !value || value.startsWith("--") || values.has(option)) {
        throw new Error("Usage: build-client.mjs [--client DIR] [--out DIR] [--version VERSION] [--assets MANIFEST] [--asset-url URL] [--cache-zip-url HTTPS_URL]");
    }
    values.set(option, value);
}
const version = values.get("--version") ?? "0.1.0-dev";
if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(version)) throw new Error("Invalid release version");
if (values.has("--asset-url") && !values.has("--assets")) throw new Error("--asset-url requires --assets");
if (values.has("--cache-zip-url") && !values.has("--assets")) throw new Error("--cache-zip-url requires --assets");
const client = await realpath(values.get("--client") ?? path.join(plugin, ".sdk"));
const out = path.resolve(values.get("--out") ?? path.join(plugin, ".cache", "release"));
const require = createRequire(path.join(client, "package.json"));
const { build } = require("esbuild");
const hash = data => createHash("sha256").update(data).digest("hex");
let assets;
let appearance;
if (values.has("--assets")) {
    const assetFile = path.resolve(values.get("--assets"));
    const bytes = await readFile(assetFile);
    const manifest = JSON.parse(bytes);
    if (manifest.pluginId !== "hdps") throw new Error("Asset manifest belongs to another plugin");
    const manifestSha256 = hash(bytes);
    const cacheZipUrl = values.get("--cache-zip-url");
    if (cacheZipUrl) {
        const url = new URL(cacheZipUrl);
        if (url.protocol !== "https:" || url.username || url.password) throw new Error("Cache ZIP download URL requires HTTPS");
    }
    assets = { manifestUrl: values.get("--asset-url") ?? `../../hdps/${manifest.version}/manifest.json`, manifestSha256,
        archive: cacheZipUrl ? { downloadUrl: cacheZipUrl } : {} };
    const file = manifest.files.find(file => file.path === "translations.json.gz");
    if (file) {
        const translations = await readFile(path.join(path.dirname(assetFile), file.path));
        if (translations.length !== file.size || hash(translations) !== file.sha256) {
            throw new Error("Translation bundle does not match the asset manifest");
        }
        const bundle = JSON.parse(gunzipSync(translations));
        const theme = bundle.uiThemes?.find(theme => theme.id === "2010");
        if (theme) {
            appearance = { target: bundle.target, gzip: gzipSync(JSON.stringify(theme)).toString("base64") };
        }
    }
}
await mkdir(out, { recursive: true });
const entries = {};
for (const [kind, entry, exportName] of [["client", "HdpsPlugin.ts", "HdpsPlugin"], ["geometry", "geometry.ts", "geometry"]]) {
    const result = await build({ entryPoints: [path.join(plugin, "src", entry)], bundle: true, write: false,
        platform: "browser", format: "cjs", target: "es2020", minify: true, metafile: true,
        external: ["@rsps/client/*"], nodePaths: [path.join(client, "node_modules")],
        define: { __HDPS_BUNDLED_UI__: kind === "client" && appearance ? JSON.stringify(appearance) : "undefined" },
        tsconfig: path.join(plugin, "tsconfig.json") });
    const code = `export function create(sdk){const module={exports:{}};const exports=module.exports;const require=id=>sdk.require(id);${result.outputFiles[0].text}\nreturn module.exports.${exportName};}\n`;
    const sha256 = hash(code), filename = `${kind}.${sha256}.mjs`, bytes = Buffer.byteLength(code);
    if (bytes > 1048576) throw new Error(`The ${kind} module exceeds the browser plugin's 1 MiB limit`);
    await writeFile(path.join(out, filename), code);
    entries[kind] = { path: filename, bytes, sha256 };
    const dependencies = [...new Set(Object.values(result.metafile.outputs).flatMap(output => output.imports.filter(i => i.external).map(i => i.path)))].sort();
    await writeFile(path.join(out, `${kind}-sdk.json`), JSON.stringify(dependencies, null, 2) + "\n");
}
const manifest = { format: "rsps-client-plugin", apiVersion: 1, id: "hdps", name: "HDPS", version,
    description: "HDPS graphics and animations in the browser", entries, ...(assets ? { assets } : {}) };
const pendingManifest = path.join(out, `.plugin.${process.pid}.tmp`);
try {
    await writeFile(pendingManifest, JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
    await rename(pendingManifest, path.join(out, "plugin.json"));
} finally {
    await rm(pendingManifest, { force: true });
}
console.log(JSON.stringify({ manifest: path.join(out, "plugin.json"), entries }, null, 2));
