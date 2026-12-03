#!/usr/bin/env node
import { realpath, readFile, writeFile, symlink, unlink, lstat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const plugin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const client = await realpath(process.argv[2] ?? path.join(plugin, ".sdk"));
const link = path.join(plugin, ".sdk");
const old = await lstat(link).catch(() => undefined);
if (old && !old.isSymbolicLink()) throw new Error("The SDK path already exists and is not a link");
if (old) await unlink(link);
await symlink(client, link, "dir");
const config = JSON.parse(await readFile(path.join(plugin, "tsconfig.json"), "utf8"));
config.extends = "./tsconfig.json";
config.compilerOptions.paths = {
    "@rsps/client/*": [client + "/*"],
    "@runelite/api/*": [client + "/runelite/api/*"],
    "@runelite/awt/*": [client + "/runelite/awt/*"],
    "@runelite/client/*": [client + "/runelite/client/*"],
    "@runelite/impl/*": [client + "/runelite/impl/*"],
    "gl-matrix": [client + "/node_modules/gl-matrix"],
    "jszip": [client + "/node_modules/jszip"],
    "picogl": [client + "/node_modules/picogl"]
};
config.compilerOptions.typeRoots = [client + "/node_modules/@types"];
config.include = ["src", client + "/**/*.d.ts"];
config.exclude = [client + "/node_modules", client + "/build"];
await writeFile(path.join(plugin, "tsconfig.local.json"), JSON.stringify(config, null, 2) + "\n");
console.log("Linked browser-plugin SDK to " + client);
