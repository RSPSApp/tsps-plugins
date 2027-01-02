import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { isMainThread, parentPort, Worker } from "node:worker_threads";
import { once } from "node:events";
import { watchPlugin } from "./watch-plugin.mjs";
import { idPattern, prepare, readPlugins } from "./catalogues.mjs";

const [action, id] = process.argv.slice(2);
assert(["build", "check", "dev", "test"].includes(action));
assert(id || action === "check", "Specify a plugin ID");
const sibling = basename(process.cwd()).replace(/^tsps-plugins(?=-|$)/, "tsps");
const paired = resolve("..", sibling);
const defaultRoot = paired !== process.cwd() && existsSync(join(paired, "client/package.json")) ? paired : "../tsps";
const client = resolve(process.env.TSPS_CLIENT ?? join(process.env.TSPS_ROOT ?? defaultRoot, "client"));
process.env.TSPS_ROOT = resolve(client, "..");
const previewScript = join(process.env.TSPS_ROOT, "scripts/plugin-preview.cjs");
const preview = isMainThread && action === "dev" && existsSync(previewScript) ? createRequire(import.meta.url)(previewScript) : undefined;
const stage = resolve("dist/client-source");
const run = (cmd, args, cwd = process.cwd()) => execFileSync(cmd, args, { cwd, stdio: "inherit" });
const script = (name, ...args) => run(process.execPath, [resolve("client-hub/scripts/" + name + ".mjs"), ...args], stage);
const node = (...args) => run(process.execPath, args);

function build() {
    const { clients, manifests, website } = readPlugins();
    const row = clients.plugins.find(p => p.id === id);
    assert(!id || row || manifests.has(id), "Unknown plugin " + id);
    if (!id || manifests.has(id)) {
        node("scripts/check-bundles.mjs");
        run(process.platform === "win32" ? "python" : "python3", ["scripts/package-plugin.py", id ?? "--catalogue"]);
        const folder = "plugins/" + id + "/server/test";
        if (action === "test" && existsSync(folder)) {
            const files = readdirSync(folder, { recursive: true }).filter(f => /\.test\.[cm]?js$/.test(f));
            if (files.length) node("--test", ...files.map(file => join(folder, file)));
            const ts = readdirSync(folder, { recursive: true }).filter(f => f.endsWith(".test.ts"));
            if (ts.length) {
                run(process.execPath, ["--import", "tsx", "--test", ...ts.map(f => resolve(folder, f))], client);
            }
        }
    }
    const previewAssets = action === "dev" && website.plugins.find(p => p.id === id)?.assets;
    const manifest = manifests.get(id);
    const zip = manifest && resolve("dist", id + "-" + manifest.version + ".zip");
    if (id && !row && !previewAssets) return { zip };

    prepare("client");
    if (action === "check") return script("check");
    assert(existsSync(join(client, "node_modules")), "Set TSPS_CLIENT to a TSPS client with dependencies installed");
    // Preview and smoke tests need the full catalogue, including inter-plugin imports.
    const out = resolve("dist/client");
    rmSync(out, { recursive: true, force: true });
    script("package", client, out);
    script("smoke", client, out);
    if (previewAssets) cpSync("dist/cache", join(out, "cache"), { recursive: true });
    if (action === "dev") return { zip, out };
    if (action !== "test") return;
    const tests = join(stage, "plugins", row.directory, "tests");
    if (!existsSync(tests)) return;
    const files = readdirSync(tests).filter(f => f.endsWith(".test.ts"));
    if (!files.length) return;
    const copy = resolve("dist/test/client");
    rmSync(resolve("dist/test"), { recursive: true, force: true });
    cpSync(client, copy, { recursive: true, filter: file => !["node_modules", ".plugin-preview", "build", ".git"].includes(file.split(/[\\/]/).at(-1)) });
    symlinkSync(join(client, "node_modules"), join(copy, "node_modules"), "junction");
    const server = resolve(client, "../server");
    if (existsSync(server)) symlinkSync(server, "dist/test/server", "junction");
    script("stage", copy);
    cpSync("client-hub/scripts/register-assets.cjs", join(copy, "tests/register-css.cjs"));
    process.env.TSPS_PLUGINS_ROOT = process.cwd();
    run(process.execPath, ["scripts/run-tests.mjs", ...files], copy);
}
if (action !== "dev") build();
else if (!isMainThread) parentPort.postMessage(build());
else {
    assert(idPattern.test(id), "Invalid plugin ID");
    if (preview) process.on("exit", preview.stop);
    else console.log("Update TSPS for automatic previews. On this version, reinstall the server ZIP and refresh the client with ?plugin-preview.");
    for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(0));
    await watchPlugin(join("plugins", id), async () => {
        // Keep the preview heartbeat on this thread while packaging blocks the worker.
        const worker = new Worker(new URL(import.meta.url), { argv: [action, id] });
        const [{ zip, out }] = await once(worker, "message");
        if (preview) preview.publish(zip, out);
        else if (out) cpSync(out, join(client, ".plugin-preview"), { recursive: true });
    });
    console.log("Watching plugins/" + id + " in " + process.env.TSPS_ROOT + ". Run yarn start there. Ctrl+C stops the preview.");
}
