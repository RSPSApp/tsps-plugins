"use strict";
// Persistent progression: offline fixtures on the real catalogue, requirement resolver and chooser (plan: "First implementation and
// proof"). Simulated observations only; none of this is live evidence.
const test = require("node:test");
const assert = require("node:assert");
const P = require("../../../src/Progression.LivingPlayer.js");
const C = require("../../../src/Choices.LivingPlayer.js");
const Account = require("../../../src/Account.LivingPlayer.js");
const W = require("../../../src/data/knowledge/World.LivingPlayer.js");
const Fighting = require("../../../src/Fighting.LivingPlayer.js");
const Questing = require("../../../src/Questing.LivingPlayer.js");

const catalogue = W.catalogue();
const world = P.world({ catalogue, lookup: W.lookup, requirementsOf: W.requirementsOf });
const registry = C.adapters({ gathering: ["fishing", "woodcutting", "mining", "firemaking", "fletching", "smithing"], quests: Questing.QUESTS, monsters: Fighting.MONSTERS });
const base = { attack: 1, strength: 1, defence: 1, hitpoints: 10, firemaking: 1, woodcutting: 1, fishing: 1, mining: 1, smithing: 1, fletching: 1, cooking: 1, agility: 1, crafting: 1 };
const rulesFor = (persona, build = "main") => Account.policy({ persona, build });
const plan = (persona, extra = {}) => P.plan({ world, catalogue, persona, rules: rulesFor(persona, extra.build), registry, levels: base, done: () => false, guide: W.guideOrder(), now: 1000, ...extra });
const choose = (persona, extra = {}) => C.choose(catalogue, { persona, rules: rulesFor(persona, extra.build), levels: extra.levels ?? base, done: extra.done ?? (() => false), combatLevel: 3, registry, ...extra });

test("Tombs at Firemaking 54: the raid pulls in Firemaking 55, and reports what it cannot yet do", () => {
    const persona = { name: "tomb", likes: { fishing: 1 } };
    const r = plan(persona, { wish: "raids/tombs-of-amascut", levels: { ...base, firemaking: 54 } });
    assert.strictEqual(r.step.key, "skills/firemaking");
    assert.strictEqual(r.step.target, 55);
    assert.deepStrictEqual(r.step.parents, ["raids/tombs-of-amascut"]);
    assert.deepStrictEqual(r.step.stop, { skill: "firemaking", level: 55 });
    assert.ok(r.step.why.includes("towards Tombs of Amascut"));
    // The rest of the chain is known and explained, not acted on.
    const missing = r.missing.map(m => m.key);
    for (const k of ["skills/agility", "skills/crafting", "quests/gertrudes-cat"]) assert.ok(missing.includes(k), k);
    assert.strictEqual(r.missing.find(m => m.key === "skills/agility").target, 62);
});

test("compared with ordinary auto on the same observations, the ambition changes the choice, and says why", () => {
    const persona = { name: "tomb", likes: { fishing: 1 } };
    const levels = { ...base, firemaking: 54 };
    const ordinary = choose(persona, { levels });
    const r = plan(persona, { wish: "raids/tombs-of-amascut", levels });
    const guided = choose(persona, { levels, goal: { entry: r.step.entry, why: "towards Tombs of Amascut (firemaking 55)" } });
    assert.notStrictEqual(ordinary.activity, "firemaking", "a fisher left alone fishes");
    assert.strictEqual(guided.activity, "firemaking");
    assert.strictEqual(guided.goal, true);
    assert.strictEqual(guided.why[0], "towards Tombs of Amascut (firemaking 55)");
    // A manual priority still wins and the plan is untouched by it.
    const manual = choose(persona, { levels, goal: { entry: r.step.entry }, priority: "fishing" });
    assert.strictEqual(manual.activity, "fishing");
    assert.strictEqual(manual.why[0], "operator priority: fishing");
});

test("at 55 the derived step retires, the raid ambition stays, and the next decision reconsiders", () => {
    const persona = { name: "tomb" };
    const first = plan(persona, { wish: "raids/tombs-of-amascut", levels: { ...base, firemaking: 54 } });
    const saved = JSON.parse(JSON.stringify(P.remember(null, first, 1000)));
    assert.deepStrictEqual(saved.parents.map(p => p.key), ["raids/tombs-of-amascut"]);
    // A later session, no wish passed: the saved parent carries it.
    const after = plan(persona, { saved, levels: { ...base, firemaking: 55 }, now: 5000 });
    assert.deepStrictEqual(after.retired.map(r => [r.key, r.target]), [["skills/firemaking", 55]]);
    assert.deepStrictEqual(after.parents.map(p => p.key), ["raids/tombs-of-amascut"]);
    assert.ok(!after.missing.concat(after.step ? [after.step] : []).some(s => s.key === "skills/firemaking"));
    assert.strictEqual(after.step, null, "nothing else on the raid's path is playable yet");
    const kept = P.remember(saved, after, 5000);
    assert.strictEqual(kept.retired.length, 1);
    assert.deepStrictEqual(kept.parents.map(p => p.key), ["raids/tombs-of-amascut"]);
    // Planning again does not retire it twice.
    assert.strictEqual(P.remember(kept, plan(persona, { saved: kept, levels: { ...base, firemaking: 55 } }), 9000).retired.length, 1);
});

test("a completionist who dislikes questing: Woodcutting with ten minutes left, a quest in a longer session", () => {
    const persona = { name: "comp", likes: { questing: -1, woodcutting: 1 }, ambitions: [{ kind: "quest cape", priority: 3 }, { kind: "max cape", priority: 1 }] };
    const others = new Set(["quests/dorics-quest", "quests/rune-mysteries", "quests/sheep-shearer"]);
    const done = k => others.has(k);
    const short = plan(persona, { build: "completionist", done, minutesLeft: 10 });
    const long = plan(persona, { build: "completionist", done, minutesLeft: 90 });
    assert.notStrictEqual(short.step.kind, "quest");
    assert.ok(short.step.why.includes("likes woodcutting") || short.step.activity !== "questing");
    assert.strictEqual(long.step.key, "quests/cooks-assistant");
    assert.ok(long.step.why.some(w => /dislikes questing, but it leads somewhere/.test(w)));
    // Through the chooser: short goes woodcutting, long questing.
    const pick = r => choose(persona, { build: "completionist", done, minutesLeft: r === short ? 10 : 90, goal: { entry: r.step.entry, why: r.step.why[0] } });
    assert.strictEqual(pick(short).activity, "woodcutting");
    assert.strictEqual(pick(long).activity, "questing");
    assert.strictEqual(pick(long).key, "quests/cooks-assistant");
});

test("only the ambitions change, and the choice changes with a reason; a skiller and a specialist differ too", () => {
    const traits = { name: "same", likes: {} };
    const none = plan(traits);
    assert.strictEqual(none.step, null, "no ambition, no derived step: the chooser keeps its own way");
    const quester = plan({ ...traits, ambitions: [{ kind: "quest cape", priority: 3 }] });
    assert.strictEqual(quester.step.kind, "quest");
    assert.ok(quester.step.why.includes("towards quest cape"));
    const maxer = plan({ ...traits, ambitions: [{ kind: "max cape", priority: 2 }] });
    assert.strictEqual(maxer.step.kind, "skill");
    // A skiller with a max cape never gets a combat step: those skills are forbidden, and say so.
    const skiller = plan({ ...traits, ambitions: [{ kind: "max cape", priority: 2 }] }, { build: "skiller" });
    assert.ok(!["attack", "strength", "defence"].includes(skiller.step.skill));
    assert.ok(skiller.forbidden.some(f => f.key === "skills/attack" && /skiller build does not train attack/.test(f.why)));
    // A non-maxing specialist with a boss ambition but no fights: the fighting steps are forbidden, not chosen.
    const spec = plan({ ...traits, likes: { fishing: 1 }, ambitions: [{ kind: "boss completion", priority: 2 }] }, { build: "specialist" });
    assert.ok(!spec.step || spec.step.activity !== "combat");
});

test("shared unlock: Agility 25 is one step serving both The Grand Tree and an Agility objective, counted once each", () => {
    const agility = { name: "agility course", family: "skills", offers: e => e.key === "skills/agility" ? { activity: "agility" } : null };
    const reg = [...registry, agility];
    const persona = { name: "gnome" };
    const saved = { v: 1, parents: [{ key: "skills/agility", ambition: "wish", priority: 2, target: 60 }], step: null, blockers: {}, retired: [] };
    const r = plan(persona, { registry: reg, saved, wish: "quests/the-grand-tree" });
    assert.strictEqual(r.step.key, "skills/agility");
    assert.strictEqual(r.step.target, 25);
    assert.strictEqual(r.step.then, 60);
    assert.deepStrictEqual(r.step.parents.sort(), ["quests/the-grand-tree", "skills/agility"]);
    // A blocked method stays visible: nothing here plays The Grand Tree itself yet.
    assert.ok(!r.missing.some(m => m.key === "quests/the-grand-tree"), "the quest is not startable before 25 Agility");
    // At 25 only the satisfied target goes; the objective remains with its own target.
    const at25 = plan(persona, { registry: reg, saved: P.remember(saved, r, 1000), levels: { ...base, agility: 25 } });
    assert.deepStrictEqual(at25.retired.map(x => [x.key, x.target]), [["skills/agility", 25]]);
    const step = at25.step.key === "skills/agility" ? at25.step : at25.alternatives.find(a => a.key === "skills/agility");
    assert.strictEqual(step.target, 60);
    assert.ok(at25.missing.some(m => m.key === "quests/the-grand-tree"), "now startable, but unsupported");
});

test("a duplicate dependency counts once: many paths to Agility 25 inside one goal give one parent's weight", () => {
    const agility = { name: "agility course", family: "skills", offers: e => e.key === "skills/agility" ? { activity: "agility" } : null };
    const r = plan({ name: "mm" }, { registry: [...registry, agility], wish: "quests/monkey-madness-ii" });
    const leaf = r.step?.key === "skills/agility" ? r.step : r.alternatives.find(a => a.key === "skills/agility");
    assert.ok(leaf, "Agility is a step on the way");
    const full = r.step.key === "skills/agility" ? r.step : null;
    if (full) assert.deepStrictEqual(full.parents, ["quests/monkey-madness-ii"]);
    assert.ok(leaf.score <= 3, "one parent of priority 3, however many paths: " + leaf.score);
});

test("a circular requirement is blocked with its path, never a trap", () => {
    const cat = [
        { key: "quests/a", name: "A", family: "quests", requires: { quests: ["quests/b"] } },
        { key: "quests/b", name: "B", family: "quests", requires: { quests: ["quests/a"] } },
        { key: "skills/fishing", name: "Fishing", family: "skills" },
    ];
    const r = P.plan({ catalogue: cat, persona: { name: "x" }, registry, levels: base, done: () => false, wish: "quests/a" });
    assert.match(r.blocked[0].why, /^circular: quests\/a -> quests\/b -> quests\/a$/);
    assert.strictEqual(r.step, null);
});

test("a goal with no supported route explains itself and leaves the chooser free", () => {
    // The Grand Tree needs Agility 25, and nothing here trains Agility yet.
    const r = plan({ name: "far" }, { wish: "quests/the-grand-tree" });
    assert.strictEqual(r.step, null);
    assert.ok(r.missing.length > 0);
    assert.ok(r.missing.every(m => /no supported method/.test(m.why)));
    const pick = choose({ name: "far" }, { goal: null });
    assert.ok(pick.activity, "the chooser still picks something useful");
});

test("an out-of-reach boss still motivates training it can do (combat for Abyssal Sire), and lists the rest", () => {
    // A quest of its chain it can play now comes first (The Restless Ghost, playable since 2026-12-18; Sire -> Fairytale II -> Nature Spirit -> Priest in Peril -> it).
    // With its playable quests done (it and Rune Mysteries, for Enter the Abyss), training takes over.
    const first = plan({ name: "sire" }, { wish: "bosses/abyssal-sire" });
    assert.deepStrictEqual([first.step.kind, first.step.key, first.step.parents], ["quest", "quests/the-restless-ghost", ["bosses/abyssal-sire"]]);
    const r = plan({ name: "sire" }, { wish: "bosses/abyssal-sire", done: n => /restless[- ]ghost|rune[- ]mysteries/i.test(String(n)) });
    assert.strictEqual(r.step.kind, "combat");
    assert.strictEqual(r.step.target, 85);
    assert.strictEqual(r.step.activity, "combat");
    // Slayer 85 is trained now (Slayer tasks), so the rest lists only what it has no method for yet.
    assert.ok(!r.missing.some(m => m.key === "skills/slayer"));
    assert.ok(r.missing.some(m => m.key === "skills/thieving" && m.target === 40));
    const skiller = plan({ name: "sire" }, { wish: "bosses/abyssal-sire", build: "skiller" });
    assert.strictEqual(skiller.step, null, "a skiller does nothing in the name of a goal it can never reach (not even its quests)");
    assert.match(skiller.blocked.find(b => b.parent === "bosses/abyssal-sire").why, /skiller build .*needs combat 85/);
    // A cap counts too: a 1 Defence pure cannot wish its way to a quest that needs Defence it will never train.
    const pure = P.plan({ catalogue: [{ key: "quests/x", name: "X", family: "quests", requires: { skills: [{ skill: "defence", level: 30 }, { skill: "fishing", level: 5 }] } }, { key: "skills/fishing", name: "Fishing", family: "skills" }, { key: "skills/defence", name: "Defence", family: "skills" }],
        persona: { name: "p" }, rules: rulesFor({}, "pure"), registry, levels: base, done: () => false, wish: "quests/x" });
    assert.strictEqual(pure.step, null, "no fishing for an impossible quest");
    assert.match(pure.blocked[0].why, /pure build/);
});

test("a missing knowledge provider means no plan, not a crash", () => {
    const r = P.plan({ catalogue: [], persona: { name: "x", ambitions: [{ kind: "quest cape", priority: 3 }, { kind: "boss completion", priority: 1 }, { kind: "music cape", priority: 1 }] }, registry, levels: base, done: () => null });
    assert.strictEqual(r.step, null);
    assert.ok(r.unsupported.some(u => /music cape/.test(u.why)));
});

test("an interruption or restart keeps the goal: the saved step carries on, and its start time survives", () => {
    const persona = { name: "tomb" };
    const first = plan(persona, { wish: "raids/tombs-of-amascut", levels: { ...base, firemaking: 50 } });
    const saved = JSON.parse(JSON.stringify(P.remember(null, first, 1000)));
    // A supply detour or relog: same levels a while later, no wish passed again.
    const again = plan(persona, { saved, levels: { ...base, firemaking: 52 }, now: 60000 });
    assert.strictEqual(again.step.key, "skills/firemaking");
    assert.ok(again.step.why.includes("carries on toward it"));
    assert.strictEqual(P.remember(saved, again, 60000).step.since, 1000);
});

test("a step that keeps failing is deferred with its reason, another is tried, and it comes back later", () => {
    const persona = { name: "def", ambitions: [{ kind: "max cape", priority: 2 }] };
    const r = plan(persona);
    let saved = P.remember(null, r, 0);
    saved = P.defer(saved, r.step.key, "no tinderbox found", 0);
    const next = plan(persona, { saved, now: 1000 });
    assert.notStrictEqual(next.step.key, r.step.key);
    assert.deepStrictEqual(next.deferred.map(d => [d.key, d.why]), [[r.step.key, "no tinderbox found"]]);
    const later = plan(persona, { saved, now: 31 * 60000 });
    assert.ok([later.step.key, ...later.alternatives.map(a => a.key)].includes(r.step.key));
    // Three failures in a row: four hours.
    for (let i = 0; i < 2; i++) saved = P.defer(saved, r.step.key, "again", 0);
    assert.strictEqual(saved.blockers[r.step.key].until, 240 * 60000);
});

test("old or unknown progress notes are replaced cleanly, never trusted", () => {
    const r = plan({ name: "x", ambitions: [{ kind: "max cape", priority: 1 }] }, { saved: { v: 99, parents: [{ key: "nonsense" }], blockers: { x: { until: 1e15 } } } });
    assert.ok(r.step);
    const kept = P.remember({ v: 99, retired: [1, 2, 3] }, r, 0);
    assert.strictEqual(kept.v, P.VERSION);
    assert.deepStrictEqual(kept.retired, []);
});

test("combat level and planning cost are what the client could work out, and cheap", () => {
    assert.strictEqual(P.combatLevel({}), 3);
    assert.strictEqual(P.combatLevel({ attack: 99, strength: 99, defence: 99, hitpoints: 99, prayer: 99, ranged: 99, magic: 99 }), 126);
    const t = process.hrtime.bigint();
    for (let i = 0; i < 20; i++) plan({ name: "speed" + i, ambitions: [{ kind: "quest cape", priority: 3 }, { kind: "max cape", priority: 1 }, { kind: "boss completion", priority: 2 }] });
    const ms = Number(process.hrtime.bigint() - t) / 1e6 / 20;
    assert.ok(ms < 100, "a plan takes " + ms.toFixed(1) + " ms");
});

test("an achievement-diaries ambition follows the diary tasks it can play: trains what the next one needs, then marks it ready", () => {
    const persona = { name: "diarist", ambitions: [{ kind: "achievement diaries", priority: 3 }] };
    const oak = { key: "diary:lumbridge:easy:oak", needs: [{ skill: "woodcutting", level: 15 }, { skill: "firemaking", level: 15 }], done: false };
    const short = plan(persona, { diaries: [oak], levels: { ...base, woodcutting: 35, firemaking: 3 } });
    assert.strictEqual(short.step.key, "skills/firemaking");
    assert.strictEqual(short.step.target, 15);
    assert.deepStrictEqual(short.step.parents, ["ambition/achievement diaries"]);
    assert.ok(!short.unsupported.some(u => u.parent === "ambition/achievement diaries"), JSON.stringify(short.unsupported));
    assert.strictEqual(short.diaryReady, null);
    const ready = plan(persona, { diaries: [oak], levels: { ...base, woodcutting: 35, firemaking: 15 } });
    assert.strictEqual(ready.diaryReady, "diary:lumbridge:easy:oak");
    const done = plan(persona, { diaries: [{ ...oak, done: true }], levels: { ...base, woodcutting: 35, firemaking: 15 } });
    assert.strictEqual(done.diaryReady, null);
    assert.ok(done.unsupported.some(u => u.parent === "ambition/achievement diaries"), "no task left it can play: untracked, as before");
});

test("of the diary tasks it could play, the one nearest to ready comes first", () => {
    const persona = { name: "diarist", ambitions: [{ kind: "achievement diaries", priority: 3 }] };
    const oak = { key: "oak", needs: [{ skill: "woodcutting", level: 15 }, { skill: "firemaking", level: 15 }], done: false };
    const browse = { key: "browse", needs: [], done: false };
    assert.strictEqual(plan(persona, { diaries: [oak, browse] }).diaryReady, "browse");
    assert.strictEqual(plan(persona, { diaries: [oak, { ...browse, done: true }], levels: { ...base, woodcutting: 15, firemaking: 15 } }).diaryReady, "oak");
});

test("a plan's pinned method or named activity comes before the diary task the ambition has ready (live: a cooking probe went to browse Thessalia's)", () => {
    const src = require("./fixtures/source.cjs").source();
    assert.match(src, /const asked = Boolean\(params\.method\) \|\| \(params\.activity && params\.activity !== "auto"\);\s*const diaryPinned = Objectives\.DIARY_TASKS\.find\(r => r\.key === \(params\.diary \|\| \(asked \? null : planned\?\.diaryReady\)\)/);
});

test("a step lasts as long as the character wants (Agenda.stepLength); no plan parameter overrides it", () => {
    const src = require("./fixtures/source.cjs").source();
    // Its length comes from its own agenda, the minutes it has spent on the activity and whether it likes it; a diary or lap-count
    // step keeps its task size (live 2026-12-21: a fixed ten minutes, and the panel's stepMinutes 6, ignored what the character wanted).
    assert.match(src, /step = \{ \.\.\.step, sessionMinutes: Agenda\.stepLength\(\{ agenda: session\.agenda \?\? \{\}, onActivity: session\.onActivity\?\.\[goal\.session\] \?\? 0,/);
    // An errand (a quest's few ores, Gathering.mineFor) keeps its own short length too.
    assert.match(src, /task: step\.diary \|\| step\.laps \|\| step\.errand \? step\.sessionMinutes \?\? null : null \}\) \};\s*const result = \{ step, goal,/);
    assert.match(src, /preview\.life = await live\(ctx, seen, persona, life, current, \{ acting, bored: boredOf, left, over, transfers, agenda, onActivity, synced, guided, tell \}\)/);
    // No fixed ten-minute ceiling left on a timed loop, and no operator parameter to cut a step short.
    assert.doesNotMatch(src, /Math\.min\(600000/);
    assert.doesNotMatch(src, /stepMinutes/);
});

test("the character chooses through Choices.reconsider with its holds, so everything held is not a reason to idle", () => {
    const src = require("./fixtures/source.cjs").source();
    // Live 2026-12-21: 18 fresh bots idled for hours at Draynor with every activity on hold ("no permitted alternative available").
    assert.match(src, /const pick = Choices\.reconsider\(catalogue, \{ priority, skip,/);
    assert.match(src, /committed: life\?\.chosen\?\.key \? life\.chosen : null, now \}, \{ holds: life\?\.holds \?\? \{\}, until: Activity\.holdUntil \}\);/);
    assert.doesNotMatch(src, /const pick = Choices\.choose\(/);
});

test("one clock: it keeps to a chosen goal as long as its agenda says, the clock its steps run to", () => {
    const src = require("./fixtures/source.cjs").source();
    assert.match(src, /const commitMinutes = Agenda\.commitment\(\{ agenda: session\.agenda \?\? \{\}, left: session\.left \?\? Infinity \}\);/);
    assert.match(src, /at: now, minutes: commitMinutes \}/);
    assert.doesNotMatch(src, /20 \+ Math\.round\(\(persona\.patience/, "the chooser's own 20 + patience x 0.3 clock is gone");
});

test("an acting run answers a new character's first-login screens before anything else (Onboarding)", () => {
    const src = require("./fixtures/source.cjs").source();
    const at = src.indexOf("if (params.act && Onboarding.pending(sdk)) {");
    assert.ok(at > 0 && at < src.indexOf("const choice = propose(observation, persona, params.minutes);"), "before its first choice");
    assert.match(src, /const first = await Onboarding\.firstLogin\(sdk, ctx\.actions, \{ seed: persona\.seed \?\? Persona\.seedFor\(observation\.name\) \}\);/);
    const failed = src.slice(src.indexOf("if (!first?.done) {"), src.indexOf("return { mode: \"onboarding\", persona, status, onboarding: first, waitTicks: retry.waitTicks };"));
    assert.ok(failed.length > 0, "a first login that did not finish has its own branch");
    assert.match(failed, /const retry = Onboarding\.afterFailure\(saved \?\? \{\}, first, \{ at: sdk\.client\.read\.location\?\.\(sdk\.client\.read\.self\(\)\) \?\? null \}\);/);
    assert.match(failed, /if \(params\.remember\) store\(sdk, mergeLife\(saved, \{ journal: retry\.journal \}\)\);/, "it is in the journal the panel reads");
    assert.match(failed, /await sdk\.client\.actions\.waitForTicks\(retry\.waitTicks\);/, "it waits before the next run tries again");
});

test("the town plan keeps a new account's first login (setup onboarded: false, TSPS #9196)", () => {
    const town = require("../../../plans/living-players.json");
    assert.ok(town.rows.every(r => r.setup?.onboarded === false && !("onboarding" in r)));
});

test("a new account's bank holds a starter set: coins, bronze armour, ranged and magic gear, arrows, runes, tools and food", () => {
    const { setup } = require("../../../plans/living-players.json").rows[0];
    assert.equal(setup.inventory, undefined, "leaving Tutorial Island clears what is carried and worn, not the bank");
    assert.equal(setup.equipment, undefined);
    const has = Object.fromEntries(setup.bank);
    assert.equal(Object.keys(has).length, setup.bank.length, "each thing once");
    for (const [name, least] of [["Coins", 1000], ["Bronze full helm", 1], ["Bronze platebody", 1], ["Bronze platelegs", 1], ["Bronze kiteshield", 1], ["Bronze scimitar", 1],
        ["Leather body", 1], ["Leather chaps", 1], ["Bronze arrow", 100], ["Staff of air", 1], ["Blue wizard hat", 1], ["Air rune", 100], ["Mind rune", 100],
        ["Hammer", 1], ["Knife", 1], ["Chisel", 1], ["Trout", 10]]) assert.ok(has[name] >= least, name);
});
