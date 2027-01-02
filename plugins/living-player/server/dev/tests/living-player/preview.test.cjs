"use strict";

const { fakeSdk } = require("./fixtures/sdk.cjs");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const repo = path.resolve(__dirname, "../..");
const checkout = require("../../scripts/tsps-baseline.cjs").checkout();
const sdkRoot = path.join(checkout, "server/plugins/player-sdk");
const scripts = require("../../scripts/tsps-sdk.cjs").sdkModule("Script");
const plans = require(path.join(sdkRoot, "plan/Plans.PlayerSdk"));
const root = path.join(repo, "..");
const plugin = require(path.join(root, "src/LivingPlayer.plugin.js"));
const { propose } = require(path.join(root, "src/Decide.LivingPlayer"));
const key = "script:living-player";

// The plugin as the server loads it, on a bus with TSPS's custom-event semantics (synchronous, payload by reference, a throwing hook is skipped).
function register() {
    scripts.resetScripts();
    const hooks = new Map();
    const attributes = [];
    const api = {
        persistAttribute: name => attributes.push(name),
        onCustomEvent: (name, handler) => { (hooks.get(name) ?? hooks.set(name, []).get(name)).push(handler); },
        emitCustomEvent: (name, payload) => { for (const handler of hooks.get(name) ?? []) { try { handler(payload); } catch { /* the host logs and skips */ } } },
    };
    plugin.register(api);
    api.emitCustomEvent("plugins:loaded", { names: new Set() });
    assert.deepEqual(attributes, [key]);
    const errors = [];
    scripts.collectScripts((event, payload) => api.emitCustomEvent(event, payload), message => errors.push(message));
    assert.deepEqual(errors, []);
    return scripts.getScript("living_player");
}

async function preview(name, saved, remember = false) {
    const self = {};
    const writes = [];
    const sdk = fakeSdk({
        self: () => self,
        attribute(handle, attribute) {
            assert.equal(handle, self);
            assert.equal(attribute, key);
            return saved;
        },
        setAttribute(handle, attribute, value) {
            assert.equal(handle, self);
            assert.equal(attribute, key);
            writes.push(structuredClone(value));
            return true;
        },
        getPlayer: () => ({ name, hitpoints: 10, inCombat: false }),
        getSkills: () => [{ name: "Fishing", baseLevel: 14, level: 20 }],
        getInventory: () => [{ name: "Small fishing net" }],
        getEquipment: () => [],
        waitForTicks: async ticks => assert.equal(ticks, 20),
    });
    const result = await scripts.runScript(register(), { sdk, params: { act: false, life: false, remember }, state: {}, log() {} });
    return { result, writes };
}

test("private bundle registers with the host and both templates normalize", () => {
    const script = register();
    assert.equal(script.style, "run");
    const manifest = require(path.join(root, "../plugin.json")).server;
    assert.equal(manifest.name, plugin.name);
    for (const id of ["solo/living_player_solo", "living-players"]) {
        const template = require(path.join(root, "plans", id + ".json"));
        const plan = plans.normalize(template, { scripts: new Set([script.id]) });
        assert.deepEqual(plan.rows, template.rows);
        const params = plans.expand(plan, plans.resolveVariables(plan, {}))[0].params;
        const resolved = scripts.resolveParams(script, params);
        for (const [key, value] of Object.entries(params)) assert.deepEqual(resolved[key], value);
    }
});

test("a preview (act and life off) neither acts nor writes, and account names stay out of results", async () => {
    const result = await preview("ExampleAccount");
    assert.deepEqual(result.writes, []);
    assert.deepEqual(result, await preview("exampleaccount"));
    assert.doesNotMatch(JSON.stringify(result), /exampleaccount/i);
});

test("opt-in notes round trip independently and unknown versions are preserved", async () => {
    const first = await preview("Pip", null, true);
    const second = await preview("Rowan", null, true);
    assert.equal(first.writes.length, 1);
    assert.notDeepEqual(first.writes, second.writes);
    const loaded = await preview("Renamed", first.writes[0], true);
    assert.deepEqual(loaded.result.persona, first.result.persona);
    assert.deepEqual(loaded.writes, []);
    await assert.rejects(preview("Pip", { version: 2 }, true), /Preserving/);
});

test("net fishing respects base level, gear, completion and safety", () => {
    const persona = { aspiration: "maxing", patience: 60 };
    const plan = (baseLevel, extra) => propose({
        skills: [{ name: "fishing", level: 20, baseLevel }], hasNet: true, ...extra,
    }, persona, 30);
    assert.deepEqual(plan(14).possibleCatch, ["raw shrimps"]);
    assert.deepEqual(plan(15).possibleCatch, ["raw shrimps", "raw anchovies"]);
    assert.equal(plan(15).verifiedInGame, false);
    assert.match(plan(14, { hasNet: false }).intent, /bank/);
    assert.equal(plan(99).intent, "review goals");
    assert.equal(plan(15, { busy: true }).intent, "wait");
});

test("different priorities produce different decisions for identical skills", () => {
    const snapshot = { skills: [{ name: "mining", baseLevel: 4 }, { name: "cooking", baseLevel: 71 }] };
    const pick = aspiration => propose(snapshot, { aspiration, patience: 80 }, 10);
    assert.equal(pick("maxing").goal.skill, "mining");
    assert.equal(pick("specialist").goal.skill, "cooking");
    assert.equal(pick("wealth").intent, "review supplies");
    assert.equal(pick("maxing").session, "short");
});

test("no source file reaches for the server's own objects, the network or a timer", () => {
    const src = path.join(repo, "..", "src");
    for (const file of fs.readdirSync(src, { recursive: true }).filter(f => f.endsWith(".js")))
        assert.doesNotMatch(fs.readFileSync(path.join(src, file), "utf8"), /\bsdk\.(?:server|admin|plan|player)\b|\b(?:fetch|setInterval|setTimeout)\s*\(/, file);
});

function fixtureReads() {
    const fx = require("./fixtures/world.json");
    const fake = require(path.join(root, "src/World.LivingPlayer.js")).fake(fx);
    const ids = Object.fromEntries(Object.entries(fx.ids).map(([name, id]) => [name.toLowerCase().replace(/[^a-z0-9]+/g, "_"), id]));
    return {
        skillMethods: ({ skill } = {}) => fake.methods(skill),
        objectSites: ({ name, near, limit }) => fake.sites(name, near, limit, { anyFloor: near?.z == null }),
        shops: () => [],
        obj: key => ids[key] ?? null,
    };
}

function childHarness(name, saved, params, child) {
    const self = {};
    const calls = [];
    const sdk = fakeSdk({
        self: () => self,
        attribute: () => saved,
        setAttribute: () => true,
        location: handle => { assert.equal(handle, self); return { x: 3222, y: 3218, z: 0 }; },
        getPlayer: () => ({ name, hitpoints: 10, inCombat: false, x: 3222, y: 3218, z: 0 }),
        getSkills: () => [{ name: "Fishing", baseLevel: 14, level: 14 }],
        getInventory: () => [],
        getEquipment: () => [],
        waitForTicks: async () => {},
        // The SDK's static reads, as TSPS answers them (tests/living-player/fixtures/world.json).
        ...fixtureReads(),
    });
    const lookup = id => (id === "walk_to" ? { id, style: "run", params: { tile: { type: "tile" }, tolerance: { type: "number", default: 2 } }, run: async ctx => child(ctx, calls) } : null);
    const state = {};
    return { sdk, lookup, calls, state, run: () => scripts.runScript(register(), { sdk, params: { act: false, life: false, remember: false, ...params }, state, log() {}, lookup }) };
}

test("probeChild runs one bounded child on the current tile and reports it", async () => {
    const h = childHarness("Pip", undefined, { probeChild: true }, async (ctx, calls) => { calls.push(ctx.params); return { success: true }; });
    const result = await h.run();
    assert.equal(h.calls.length, 1);
    assert.deepEqual(h.calls[0].tile, { x: 3222, y: 3218, z: 0 });
    assert.equal(result.child.id, "walk_to");
    assert.equal(result.child.status, "ok");
});

test("no child is called unless probeChild is set", async () => {
    const h = childHarness("Pip", undefined, {}, async (ctx, calls) => { calls.push(1); });
    const result = await h.run();
    assert.equal(h.calls.length, 0);
    assert.equal(result.child, undefined);
});

test("a failing child is reported and never escapes the parent", async () => {
    const h = childHarness("Pip", undefined, { probeChild: true }, async () => { throw new Error("no route"); });
    const result = await h.run();
    assert.equal(result.child.status, "failed");
    assert.match(result.child.error, /no route/);
});

test("repeated and alternating runs share no child counters", async () => {
    const h = childHarness("Pip", undefined, { probeChild: true }, async (ctx, calls) => { calls.push(1); return {}; });
    await h.run();
    await h.run();
    assert.equal(h.calls.length, 2);
    assert.deepEqual(Object.keys(h.state.living), ["signature"]);
});

test("a second account never reads the first account's note", async () => {
    const store = new Map();
    const make = name => {
        const self = { name };
        return fakeSdk({
            self: () => self,
            attribute: (h, k) => store.get(h.name + k),
            setAttribute: (h, k, v) => { store.set(h.name + k, structuredClone(v)); return true; },
            getPlayer: () => ({ name, hitpoints: 10, inCombat: false }),
            getSkills: () => [{ name: "Fishing", baseLevel: 14, level: 14 }],
            getInventory: () => [],
            getEquipment: () => [],
            waitForTicks: async () => {},
        });
    };
    const a = make("Pip"), b = make("Rowan");
    await scripts.runScript(register(), { sdk: a, params: { act: false, life: false, remember: true }, state: {}, log() {} });
    assert.equal(store.size, 1);
    assert.equal(b.attribute(b.self(), key), undefined);
    await scripts.runScript(register(), { sdk: b, params: { act: false, life: false, remember: true }, state: {}, log() {} });
    assert.equal(store.size, 2);
    assert.notDeepEqual(store.get("Pip" + key), store.get("Rowan" + key));
});

test("a wish names a distant goal and the preview still takes no action", async () => {
    const h = childHarness("Pip", undefined, { wish: "raids/tombs-of-amascut" }, async () => { throw new Error("no child"); });
    const asked = [];
    h.sdk.getSkills = () => ["Fishing", "Agility", "Firemaking", "Crafting"].map(name => ({ name, baseLevel: 1, level: 1 }));
    h.sdk.questComplete = (handle, name) => { asked.push(name); return false; };
    const result = await h.run();
    assert.deepEqual(asked.sort(), ["Beneath Cursed Sands", "Contact!", "Gertrude's Cat", "Icthlarin's Little Helper", "Prince Ali Rescue"]);
    assert.equal(result.wish.name, "Tombs of Amascut");
    assert.equal(result.wish.eligible, "no");
    assert.equal(result.wish.path.length, 5);
    assert.ok(result.wish.skillGaps.length > 0);
    assert.equal(h.calls.length, 0);
});

test("no wish asks no quest and an unknown wish is reported", async () => {
    const h = childHarness("Pip", undefined, {}, async () => {});
    h.sdk.questComplete = () => { throw new Error("asked"); };
    assert.equal((await h.run()).wish, undefined);
    const g = childHarness("Pip", undefined, { wish: "raids/not-a-raid" }, async () => {});
    g.sdk.questComplete = () => { throw new Error("asked"); };
    assert.equal((await g.run()).wish.known, false);
});

test("a fight target gets combat advice at the observed levels and takes no action", async () => {
    const h = childHarness("Pip", undefined, { fight: "monsters/abyssal-demon" }, async () => { throw new Error("no child"); });
    h.sdk.getSkills = () => ["Attack", "Strength", "Defence", "Slayer"].map(name => ({ name, baseLevel: name === "Slayer" ? 60 : 70, level: 70 }));
    const result = await h.run();
    assert.equal(result.fight.known, true);
    assert.equal(result.fight.eligible, false);
    assert.deepEqual(result.fight.missing, [{ skill: "slayer", level: 85 }]);
    assert.deepEqual(result.fight.protect, ["protect_from_melee"]);
    assert.ok(result.fight.order.length <= 3);
    assert.equal(h.calls.length, 0);
});

test("a train target lists the Wiki methods for the observed level and takes no action", async () => {
    const h = childHarness("Pip", undefined, { train: "Woodcutting" }, async () => { throw new Error("no child"); });
    h.sdk.getSkills = () => [{ name: "Woodcutting", baseLevel: 50, level: 50 }];
    const result = await h.run();
    assert.equal(result.train.skill, "woodcutting");
    assert.equal(result.train.level, 50);
    assert.ok(result.train.now.length > 0);
    assert.ok(result.train.next.every(m => m.min > 50));
    assert.equal(h.calls.length, 0);
});

test("a training look-up offers a free account free methods only, and says what it did not check", async () => {
    const { methodsFor } = require("../../../src/data/skilling/Train.LivingPlayer.js");
    const ask = async (world, members, done = []) => {
        const h = childHarness("Pip", undefined, { train: "woodcutting", members }, async () => { throw new Error("no child"); });
        h.sdk.getSkills = () => [{ name: "Woodcutting", baseLevel: 50, level: 50 }];
        h.sdk.membersWorld = () => world;
        h.sdk.questComplete = (_, name) => done.includes(name);
        return (await h.run()).train;
    };
    const names = members => methodsFor("woodcutting", 50, { members }).slice(0, 3).map(m => m.n);
    assert.notDeepEqual(names(true), names(false), "the two lists differ, or this proves nothing");
    const free = await ask(false), off = await ask(true, false), paid = await ask(true);
    assert.deepEqual([free.members, off.members, paid.members], [false, false, true]);
    assert.deepEqual(free.now.map(m => m.name), names(false), "a free world");
    assert.deepEqual(off.now.map(m => m.name), names(false), "a members world, with the character kept to free content");
    assert.deepEqual(paid.now.map(m => m.name), names(true));
    const maple = free.now.find(m => /Maple/.test(m.name));
    assert.deepEqual(maple.unfinishedQuests, ["quests/dragon-slayer-i", "quests/the-corsair-curse"]);
    assert.deepEqual((await ask(false, true, ["Dragon Slayer I"])).now.find(m => /Maple/.test(m.name)).unfinishedQuests, ["quests/the-corsair-curse"]);
    assert.ok(paid.now[0].gear.length, "the gear its guide names");
    assert.match(free.note, /level and membership/i);
    assert.match(free.note, /not checked/i);
});

test("a boss the Wiki gates behind quests is not eligible even when combat advice is", async () => {
    const h = childHarness("Pip", undefined, { fight: "monsters/vorkath" }, async () => { throw new Error("no child"); });
    h.sdk.getSkills = () => ["Attack", "Strength", "Defence", "Ranged", "Magic"].map(name => ({ name, baseLevel: 99, level: 99 }));
    h.sdk.questComplete = () => false;
    const result = await h.run();
    assert.equal(result.fight.world.eligible, "no");
    assert.equal(result.fight.eligible, false);
    assert.equal(result.fight.world.firstStep.kind, "quest");
});

test("combat priority prepares, falls back without a target, and retries when a target appears", async () => {
    // A character that has seen its (empty) bank: a new one would look in it first (Banks.lookFirst).
    const { seedFor } = require(path.join(root, "src/Persona.LivingPlayer.js"));
    const h = childHarness("Pip", { version: 1, seed: seedFor("Pip"), life: { bank: { items: {}, coins: 0, full: true } } }, { life: true, priority: "combat", build: "main" }, async () => {});
    h.sdk.questComplete = () => false;
    h.sdk.npcClusters = () => [];
    const blocked = (await h.run()).life;
    assert.equal(blocked.detours?.[0]?.activity, "combat", JSON.stringify(blocked));
    assert.notEqual(blocked.chose.activity, "combat");
    assert.notEqual(blocked.step.do, "idle");
    h.sdk.npcClusters = () => [{ x: 3224, y: 3219, z: 0 }];
    // Isolate target availability from the separate supply requirement.
    h.sdk.getInventory = () => Array(16).fill({ name: "Shrimps", amount: 1 });
    // A place that showed nobody is looked at again after a few seconds.
    const real = Date.now;
    Date.now = () => real() + 5000;
    const retry = await h.run().then(r => r.life).finally(() => { Date.now = real; });
    assert.equal(retry.chose?.activity, "combat", JSON.stringify(retry));
    assert.notEqual(retry.step.do, "idle");
    assert.equal(retry.acted, false);
});

test("a skiller given combat priority chooses another activity", async () => {
    const h = childHarness("Pip", undefined, { life: true, priority: "combat", build: "skiller" }, async () => {});
    h.sdk.questComplete = () => false;
    h.sdk.npcClusters = () => [{ x: 3224, y: 3219, z: 0 }];
    const result = (await h.run()).life;
    assert.ok(result.chose, JSON.stringify(result));
    assert.notEqual(result.chose.activity, "combat");
    assert.notEqual(result.step.do, "fight");
});

test("a goal saved in the note drives the next session's choice, and retires when the client shows the level", async () => {
    const { seedFor } = require(path.join(root, "src/Persona.LivingPlayer.js"));
    const seed = seedFor("Tam"); // its own ambition (music cape) has no tracked steps, so the saved raid is what pulls
    const progress = { v: 1, parents: [{ key: "raids/tombs-of-amascut", ambition: "wish", priority: 3 }], step: null, blockers: {}, retired: [] };
    const at = (level, saved = progress) => {
        const h = childHarness("Tam", { version: 1, seed, life: { progress: saved } }, { life: true, build: "main" }, async () => {});
        h.sdk.questComplete = () => false;
        h.sdk.npcClusters = () => [];
        h.sdk.getSkills = () => [{ name: "Fishing", baseLevel: 14, level: 14 }, { name: "Firemaking", baseLevel: level, level }, { name: "Woodcutting", baseLevel: 1, level: 1 }];
        return h.run();
    };
    const before = (await at(54)).life;
    assert.equal(before.plan.step, "firemaking 55 for Tombs of Amascut", JSON.stringify(before.plan));
    assert.equal(before.plan.followed, true);
    assert.equal(before.chose.activity, "firemaking");
    assert.equal(before.chose.why[0], "towards firemaking 55 for Tombs of Amascut");
    assert.equal(before.goal.milestone, "firemaking 55 for Tombs of Amascut", "the reason and the milestone agree");
    assert.equal(before.progress.step.key, "skills/firemaking");
    assert.equal(before.acted, false, "preview takes no step");
    const after = (await at(55, before.progress)).life; // the next session reads what the last one kept
    assert.deepEqual(after.plan.retired, ["skills/firemaking 55"]);
    assert.deepEqual(after.progress.parents.map(p => p.key), ["raids/tombs-of-amascut"], "the raid ambition is kept");
    assert.equal(after.plan.followed, false);
    assert.notEqual(after.goal.milestone, "firemaking 55 for Tombs of Amascut");
});

test("plain auto reconsiders a choice that cannot start, before any walk or click (simulator regression 3)", async () => {
    // A fighter with no monster on the map: no priority set, yet it must not idle on combat.
    for (const name of ["Pip", "Tam", "Dee", "Bo", "Cy"]) {
        const h = childHarness(name, undefined, { life: true, build: "main" }, async () => {});
        h.sdk.questComplete = () => false;
        h.sdk.npcClusters = () => [];
        const r = (await h.run()).life;
        assert.ok(r.step, JSON.stringify(r));
        if (r.detours?.length) assert.notEqual(r.chose.activity, r.detours[0].activity);
        assert.ok(r.step.do !== "idle" || (r.detours ?? []).length > 0, name + " idled without reconsidering: " + JSON.stringify(r.step));
        assert.equal(r.acted, false);
    }
});
// Appended to preview.test.cjs for a trial.
test("a step that throws stops its watchdog and tracker (live 2026-12-20: thrown steps left them polling every tick to the session's end)", async () => {
    let ticks = 0, armed = false;
    const self = {};
    const sdk = fakeSdk({
        self: () => self,
        attribute: () => undefined,
        setAttribute: () => true,
        location: () => ({ x: 3222, y: 3218, z: 0 }),
        getPlayer: () => ({ name: "Pip", hitpoints: 10, inCombat: false, x: 3222, y: 3218, z: 0, index: 1 }),
        getSkills: () => [{ name: "Fishing", baseLevel: 14, level: 14 }],
        // Once the step's pollers have ticked, the step's next inventory read throws, as a step's own error would.
        getInventory: () => { if (armed && ticks > 2) { armed = false; throw new Error("the step threw"); } return []; },
        getEquipment: () => [],
        getNearbyNpcs: () => [],
        waitForTicks: () => { ticks++; armed = true; return new Promise(resolve => setImmediate(resolve)); },
        ...fixtureReads(),
    });
    const run = scripts.runScript(register(), { sdk, params: { act: true, life: true, cycles: 1, minutes: 60 }, state: {}, log() {}, lookup: () => null });
    await run.catch(() => {});
    const settle = () => new Promise(resolve => setTimeout(resolve, 30));
    await settle();
    const after = ticks;
    await settle(); await settle();
    assert.equal(ticks, after, "nothing still polls after the step ended");
});

// Repair brief F6 and P1: a run of several steps on one character, its note written after each as the host does.
function longRun(over = {}, cycles = 4) {
    const h = childHarness("Pip", undefined, { act: true, life: true, remember: true, cycles, minutes: 60, activity: "fishing" }, async () => ({ success: true }));
    const notes = [];
    let note = null, steps = 0;
    Object.assign(h.sdk, fakeSdk({ attribute: () => note, setAttribute: (_, __, value) => { note = structuredClone(value); if (value.life) { notes.push(note.life); steps = notes.length; } return true; },
        getNearbyNpcs: () => [], getChat: () => [], ...over }));
    return { h, notes, step: () => steps };
}

test("F6: a Hardcore Ironman that dies during a run is noted as an Ironman in that run, once", async () => {
    let run;
    const mode = (id) => (id === 1777 ? 3 : id === 5403 ? (run.step() >= 1 ? 1 : 0) : 0);
    run = longRun({ getVarbit: mode }, 5);
    await run.h.run();
    assert.deepEqual(run.notes.map(n => n.mode).slice(0, 3), ["hardcore", "ironman", "ironman"]);
    assert.deepEqual(run.notes.at(-1).history.map(h => [h.from, h.to]), [["hardcore", "ironman"]]);
});

test("P1: when each Exchange offer was first seen is kept in the note, and an exchange not seen changes nothing", async () => {
    let run;
    const offer = { slot: 0, type: "sell", item: "Logs", itemId: 1511, quantity: 5, price: 20, finished: false, collectable: [] };
    run = longRun(fakeSdk({ getGEState: () => run.step() === 0 ? { isOpen: true, offers: [offer] } : run.step() === 1 ? { isOpen: false, offersKnown: false, offers: [] } : { isOpen: true, offers: [offer, { ...offer, slot: 1, item: "Oak logs" }] } }), 3);
    await run.h.run();
    const [a, b, c] = run.notes.map(n => n.offers);
    assert.equal(a.length, 1);
    assert.deepEqual(b, a);
    assert.equal(c[0].at, a[0].at);
    assert.equal(c.length, 2);
});

/** Names the source reads that nothing declares, and calls of a name whose nearest declaration, not a function, hides a function further out. */
function wrongNames(source) {
    const { parse } = require("acorn"), wrong = [], known = new Set([...Object.getOwnPropertyNames(globalThis), "require", "module", "exports", "__dirname", "__filename", "arguments", "undefined"]);
    const names = p => !p ? [] : p.type === "Identifier" ? [p.name] : p.type === "ObjectPattern" ? p.properties.flatMap(q => names(q.value ?? q.argument)) : p.type === "ArrayPattern" ? p.elements.flatMap(names) : p.type === "AssignmentPattern" ? names(p.left) : p.type === "RestElement" ? names(p.argument) : [];
    const isFunction = n => /Function/.test(n?.type ?? ""), kids = n => Object.entries(n).filter(([k]) => k !== "type").flatMap(([, v]) => Array.isArray(v) ? v : [v]).filter(v => typeof v?.type === "string");
    // What a data value is; the rest (a call, a parameter) may hold a function.
    const isData = n => n && !isFunction(n) && !["Identifier", "MemberExpression", "ConditionalExpression", "LogicalExpression", "AssignmentExpression", "ClassExpression"].includes(n.type) && !(n.type === "CallExpression" && n.callee.name === "require");
    const declare = (scope, body, top) => { for (const n of body) {
        if (!n) continue;
        if (n.type === "FunctionDeclaration" || n.type === "ClassDeclaration") scope.set(n.id.name, "function");
        else if (n.type === "VariableDeclaration") for (const d of n.declarations) for (const name of names(d.id)) scope.set(name, d.id.type !== "Identifier" ? "any" : isFunction(d.init) ? "function" : isData(d.init) ? "data" : "any");
    } };
    const walk = (n, scopes) => {
        const inner = isFunction(n) || ["BlockStatement", "Program", "ForStatement", "ForOfStatement", "ForInStatement", "CatchClause", "SwitchStatement"].includes(n.type) ? [new Map(), ...scopes] : scopes, own = inner[0];
        if (isFunction(n)) { for (const name of n.params.flatMap(names)) own.set(name, "any"); if (n.type === "FunctionExpression" && n.id) own.set(n.id.name, "function"); }
        if (n.type === "CatchClause") for (const name of names(n.param)) own.set(name, "any");
        if (n.type === "BlockStatement" || n.type === "Program") declare(own, n.body);
        if (n.type === "SwitchStatement") declare(own, n.cases.flatMap(c => c.consequent));
        if (/^For/.test(n.type)) declare(own, [n.init ?? n.left]);
        if (n.type === "Identifier") { if (!inner.some(s => s.has(n.name)) && !known.has(n.name)) wrong.push(n.name + " is not declared, line " + n.loc.start.line); return; }
        if (n.type === "CallExpression" && n.callee.type === "Identifier") {
            const held = inner.filter(s => s.has(n.callee.name)).map(s => s.get(n.callee.name));
            if (held[0] === "data" && held.includes("function")) wrong.push(n.callee.name + " is no function here, line " + n.loc.start.line);
        }
        for (const kid of kids(n)) {
            if ((n.type === "MemberExpression" && kid === n.property || ["Property", "MethodDefinition", "PropertyDefinition"].includes(n.type) && kid === n.key && kid !== n.value) && !n.computed) continue;
            if (["LabeledStatement", "BreakStatement", "ContinueStatement"].includes(n.type) && kid === n.label) continue;
            walk(kid, inner);
        }
    };
    walk(parse(source, { ecmaVersion: "latest", sourceType: "script", allowHashBang: true, allowReturnOutsideFunction: true, locations: true }), []);
    return [...new Set(wrong)];
}

// Live 2026-12-26: "refused2 is not a function" at the first click of every quest fight: a list of the same name was nearer. And a talk nothing declared.
test("no source file calls a name that is something else there, or reads one that nothing declares", () => {
    assert.deepEqual(wrongNames("const f = () => 1; function g() { const f = make(); return f(); } function make() { return {}; }"), ["f is no function here, line 1"]);
    assert.deepEqual(wrongNames("async function g({ a, b: [c] }, ...d) { for (const e of a) { try { e(c, d, h); } catch (x) { x(); } } }"), ["h is not declared, line 1"]);
    const dir = path.join(repo, "../src");
    assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith(".js")).flatMap(f => wrongNames(fs.readFileSync(path.join(dir, f), "utf8")).map(w => f + ": " + w)), []);
});
