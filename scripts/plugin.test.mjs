import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, win32 } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { modulePath } from "../client-hub/scripts/module-path.mjs";
import { snapshot, watchPlugin } from "./watch-plugin.mjs";

test("Windows paths match shared modules, parent imports and client API keys", () => {
    const root = "C:\\Temp\\plugin build";
    for (const id of ["attacktimer/attackTimerState", "../client/Plugin", "runelite/api/gameval/ItemID"]) {
        assert.equal(modulePath(win32.relative(root, win32.resolve(root, id))), id);
        assert.equal(modulePath(id), id);
    }
});

function fixture(t) {
    const dir = mkdtempSync(join(tmpdir(), "hub-watch-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    return dir;
}

test("a read or access time change leaves the source snapshot intact", t => {
    const dir = fixture(t);
    const file = join(dir, "source.js");
    writeFileSync(file, "a");
    utimesSync(file, 1, 2);
    const before = snapshot(dir);
    readFileSync(file);
    utimesSync(file, 3, 2);
    assert.equal(snapshot(dir), before);
    writeFileSync(file, "b");
    assert.notEqual(snapshot(dir), before);
    renameSync(file, join(dir, "other.js"));
    const renamed = snapshot(dir);
    rmSync(join(dir, "other.js"));
    assert.notEqual(snapshot(dir), renamed);
});

test("edits during a slow build produce one serial follow-up", { timeout: 6000 }, async t => {
    const dir = fixture(t);
    const file = join(dir, "source.js");
    writeFileSync(file, "first");
    const builds = [];
    const watcher = await watchPlugin(dir, async () => {
        builds.push(readFileSync(file, "utf8"));
        if (builds.length === 1) {
            writeFileSync(file, "second");
            await delay(400);
            writeFileSync(file, "third");
            await delay(400);
            assert.deepEqual(builds, ["first"]);
        }
    });
    try {
        while (builds.length < 2) await delay(50, undefined, { signal: t.signal });
        await delay(400);
        assert.deepEqual(builds, ["first", "third"]);
    } finally {
        watcher.close();
    }
});
