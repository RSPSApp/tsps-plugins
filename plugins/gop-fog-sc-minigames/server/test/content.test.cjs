"use strict";

// What the plugin names has to be in its cache.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const { cache, server } = JSON.parse(fs.readFileSync(path.join(ROOT, "plugin.json"), "utf8"));
const files = (folder) => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(path.join(folder, entry.name)) : [path.join(folder, entry.name)]);

test("everything in plugin.json is there and has the name of its game", () => {
  for (const [kind, things] of Object.entries(cache)) for (const [alias, file] of Object.entries(things ?? {})) {
    assert.match(alias, /^(gop|fog|sc|people)-/, `${kind} ${alias}`);
    if (typeof file === "string") assert.ok(fs.existsSync(path.join(ROOT, "cache", file)) || fs.existsSync(path.join(ROOT, file)), file);
  }
  for (const name of Object.keys(server.resources)) assert.match(name, /^(gop|fog|sc|people)-/);
});

test("items, NPCs and objects point at models and animations that are packed", () => {
  const known = { models: new Set(Object.keys(cache.models)), animations: new Set(Object.keys(cache.animations)) };
  for (const kind of ["items", "npcs", "objects"]) for (const file of files(path.join(ROOT, "cache", kind))) {
    for (const [, sort, alias] of fs.readFileSync(file, "utf8").matchAll(/"(models|animations):([a-z0-9_-]+)"/g)) assert.ok(known[sort].has(alias), `${path.basename(file)}: ${sort}:${alias}`);
  }
});

test("the code names animations and graphics that are packed", () => {
  for (const game of ["gop", "fog", "sc"]) for (const file of files(path.join(ROOT, "server/src", game)).filter((one) => one.endsWith(".js"))) {
    for (const [, sort, alias] of fs.readFileSync(file, "utf8").matchAll(/"(animations|graphics)\/([a-z]\d+)"/g)) assert.ok(`${game}-${alias}` in cache[sort], `${path.basename(file)}: ${sort}/${alias}`);
  }
});

test("the objects of the laid map squares are packed", () => {
  for (const file of files(path.join(ROOT, "server/src")).filter((one) => one.endsWith(".json"))) {
    const game = path.basename(path.dirname(file));
    for (const [, prefix, alias] of fs.readFileSync(file, "utf8").matchAll(/"([a-z]+):([a-z0-9-]+)"/g)) assert.ok(`${game}-${alias}` in cache.objects, `${path.basename(file)}: ${prefix}:${alias}`);
  }
});

test("floors are drawn at any distance", () => {
  // The client leaves plain floor decorations out beyond a few tiles on slow devices; here they are the floor itself.
  for (const file of files(path.join(ROOT, "cache/objects"))) {
    const { fields } = JSON.parse(fs.readFileSync(file, "utf8"));
    if (fields.types?.includes(22)) assert.equal(fields.obstructsGround, true, file);
  }
});
