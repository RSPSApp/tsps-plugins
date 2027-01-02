"use strict";
// ::living and the owner's settings: permanent characters without editing a file, started by an administrator and by nobody else.
const { fakeSdk } = require("./fixtures/sdk.cjs");
const test = require("node:test");
const assert = require("node:assert/strict");
const Settings = require("../../../src/Settings.LivingPlayer");
const Town = require("../../../src/Town.LivingPlayer");
const TOWN = require("../../../plans/living-players.json");

// The bots plugin itself: its control surface and plan engine from the TSPS checkout. Only logging a character in or out is played.
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const checkout = require("../../scripts/tsps-baseline.cjs").checkout(), tsps = file => require(path.join(checkout, "server", file));
process.chdir(path.join(checkout, "server")); // the core reads its definitions from there
tsps("tests/helpers/sdk-core.cjs");
const Control = tsps("plugins/bots/Control.Bots"), Host = tsps("plugins/bots/Host.Bots"), Plans = tsps("plugins/player-sdk/plan/Plans.PlayerSdk");

function server(config = {}, { bots = true, refuse = null } = {}) {
    Plans.reset();
    Plans.pluginsLoaded({ files: [] });
    Plans._state.file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "living-")), "bot-plans.json");
    const h = { commands: {}, calls: [], online: new Set(), hooks: [] };
    const none = fakeSdk({ core: { PlayerRights: { ADMINISTRATOR: "admin" } }, emitCustomEvent() {}, onCustomEvent() {}, registerCommand() {}, log() {} });
    Control.registerControl(none);
    let made = 0;
    Host.deploy = ({ script, count, prefix }) => {
        if (refuse) throw new Error(refuse);
        const names = Array.from({ length: count }, () => prefix + ++made);
        names.forEach(name => h.online.add(name + ":" + script));
        return names;
    };
    Host.remove = name => { for (const one of h.online) if (one.startsWith(name + ":")) h.online.delete(one); };
    Host.host.scripts = new Map([["living_player", { name: "Living Player" }], ["roam", { name: "Roam" }]]);
    h.control = (action, args = {}) => { const event = { action, ...args }; Control.answer(event); if (event.error) throw new Error(event.error); return event.result; };
    h.plan = () => h.control("plans").find(p => p.id === Town.ID) ?? null;
    const api = new Proxy({
        core: none.core, getPluginConfig: (key, other) => config[key] ?? other,
        registerCommand: (name, handler, rights) => { h.commands[name] = { handler, rights }; },
        emitCustomEvent(name, event) { assert.equal(name, "bots:control"); h.calls.push(event.action); if (bots) Control.answer(event); },
    }, { get: (own, name) => own[name] ?? (/^on[A-Z]/.test(String(name)) ? () => h.hooks.push(name) : undefined) });
    Settings.load(api);
    h.town = Town.register(api);
    h.type = text => { const said = []; h.commands.living.handler({ player: { sendMessage: m => said.push(m) }, parts: ["living", ...text.split(" ").filter(Boolean)] }); return said.join("\n"); };
    h.count = () => (h.plan()?.rows ?? []).reduce((n, r) => n + r.count, 0);
    return h;
}

test("only administrators may use the command", () => {
    assert.equal(server().commands.living.rights, "admin");
});

test("nothing logs in by itself, and it listens to nothing: when they start is the bots plugin's", () => {
    const h = server();
    assert.deepEqual([h.calls, h.hooks, h.plan()], [[], [], null]);
});

test("add makes permanent characters and starts them; adding more keeps the ones there", () => {
    const h = server();
    assert.match(h.type("add 10"), /10 added: 10 characters. 10 logged in now/);
    const [row] = h.plan().rows;
    assert.deepEqual([row.script, row.count, row.persistent, row.setup.onboarded], ["living_player", 10, true, false]);
    const first = [...h.online];
    assert.match(h.type("add 5"), /5 added: 15 characters. 5 logged in now/);
    assert.equal(h.plan().rows.length, 1, "the same row grows, so nobody is started again");
    assert.deepEqual([...h.online].slice(0, 10), first);
    assert.equal(h.online.size, 15);
    assert.equal(h.calls.filter(c => c === "plan-deploy").length, 1);
});

test("a group larger than a plan's row is spread over rows, up to the owner's most", () => {
    const h = server({ "LivingPlayer:maxCharacters": 250 });
    assert.match(h.type("add 300"), /250/);
    assert.deepEqual(h.plan().rows.map(r => r.count), [100, 100, 50]);
    assert.match(h.type("add 1"), /most/i);
    assert.equal(h.count(), 250);
});

test("a nonsense number adds nobody and says how it is used", () => {
    const h = server();
    for (const word of ["add 0", "add -3", "add x", "add 1.5", "remove x", "dance"]) assert.match(h.type(word), /::living add/);
    assert.equal(h.plan(), null);
});

test("remove takes some away, stop logs everyone out and add or start brings them back", () => {
    const h = server();
    h.type("add 10"); h.type("remove 3");
    assert.deepEqual([h.count(), h.online.size], [7, 7]);
    assert.match(h.type("stop"), /^7 /);
    assert.deepEqual([h.online.size, h.count()], [0, 7], "they are kept");
    h.type("remove 2");
    assert.deepEqual([h.online.size, h.count()], [0, 5], "taking some away starts nobody");
    assert.match(h.type("start"), /5 of 5/);
    assert.match(h.type("start"), /already/);
    h.type("stop"); h.type("add 2");
    assert.deepEqual([h.online.size, h.count()], [7, 7]);
});

test("start logs nobody in when more are saved than the owner's limit allows now, and keeps them", () => {
    const config = { "LivingPlayer:maxCharacters": 200 }, h = server(config);
    let logins = 0;
    const { deploy } = Host;
    Host.deploy = (...args) => { const names = deploy(...args); logins += names.length; return names; };
    h.type("add 200"); h.type("stop");
    assert.deepEqual([logins, h.online.size], [200, 0]);
    config["LivingPlayer:maxCharacters"] = 10;
    assert.match(h.type("start"), /200 characters are saved and this server allows 10.*remove 190/);
    assert.match(h.town.say(["start"]), /Nobody was started/, "the client's panel, with the same words");
    assert.deepEqual([logins, h.online.size, h.count()], [200, 0, 200]);
    h.type("remove 190");
    assert.match(h.type("start"), /10 of 10/);
    assert.equal(logins, 210);
});

test("with everyone taken away there is no plan left, so neither ::bots nor a start can log anybody in", () => {
    for (const stopped of [false, true]) {
        const h = server();
        h.type("add 3");
        if (stopped) h.type("stop");
        assert.match(h.type("remove 3"), /3 taken away: 0 characters left/);
        assert.deepEqual([h.plan(), h.online.size, h.town.state().total], [null, 0, 0]);
        assert.throws(() => h.control("plan-deploy", { id: Town.ID, trigger: "now" }));
        assert.match(h.type("start"), /no characters/i);
        assert.match(h.type("remove 1"), /no characters/i);
        assert.equal(h.online.size, 0);
        h.type("add 2");
        assert.deepEqual([h.count(), h.online.size], [2, 2]);
    }
});

test("a plan of that name that is not ours is never changed, started or stopped", () => {
    const at = { x: 3200, y: 3200, z: 0 }, living = { script: "living_player", count: 2, persistent: true, location: at };
    const others = {
        "another script": { rows: [{ script: "roam", count: 4, location: at }], keep: true }, "one row of another script": { rows: [living, { script: "roam", count: 1, location: at }] },
        "characters that are not saved": { rows: [{ ...living, persistent: undefined }] }, "a real player": { rows: [{ script: "living_player", players: ["Somebody"] }] },
        "a number from a variable": { variables: { n: { type: "number", default: 3, min: 1, max: 9 } }, rows: [{ ...living, count: "$n" }] }, "a group of rows": { rows: [{ name: "Group", rows: [living] }] },
    };
    for (const [what, given] of Object.entries(others)) {
        const h = server();
        h.control("plan-save", { plan: { id: Town.ID, name: "Mine", ...given } });
        const before = h.plan();
        for (const word of ["add 1", "remove 1", "start", "stop", "status"]) assert.match(h.type(word), /not one ::living can change/, what + ": " + word);
        assert.deepEqual([h.plan(), h.online.size], [before, 0], what);
        assert.deepEqual([...new Set(h.calls)], ["plans"], what + ": it only looked");
        assert.match(h.town.state().missing[0], /not one ::living can change/);
    }
});

test("what an operator set on our plan stays when the numbers change", () => {
    const h = server();
    h.type("add 4");
    const { rows } = h.plan(), own = { ...rows[0], keep: true, activity: "town", params: { build: "skiller" } };
    h.control("plan-update", { id: Town.ID, changes: { name: "Our town", description: "Ours", rows: [own], keep: true, retry: { max: 2 } } });
    const without = p => { const { rows: list, deployed, instances, solo, ...rest } = p; /* solo: the host's word for a plan of one */ return [rest, list.map(({ count, ...row }) => row)]; };
    const before = without(h.plan());
    for (const word of ["remove 2", "stop", "remove 1", "start"]) h.type(word);
    assert.equal(h.count(), 1);
    assert.deepEqual(without(h.plan()), before);
    h.type("add 3");
    const [rest, [first]] = without(h.plan());
    assert.deepEqual([rest, first], [before[0], before[1][0]]);
    assert.equal(h.count(), 4);
});

test("without the bots plugin nothing is reported as done", () => {
    const h = server({}, { bots: false });
    for (const word of ["add 3", "remove 1", "start", "stop", "status"]) assert.match(h.type(word), /Bots plugin does not answer/);
    assert.deepEqual(h.town.state().missing.length, 1);
    assert.deepEqual(require("./fixtures/source.cjs").player().dependsOn, ["Bots"]);
});

test("characters that could not log in are not counted as logged in, and why is said", () => {
    const h = server({}, { refuse: "the world is full" });
    assert.match(h.type("add 3"), /0 logged in now.*the world is full/);
    h.type("stop");
    assert.match(h.type("start"), /0 of 3.*the world is full/);
});

test("status says how many there are and whether they run", () => {
    const h = server();
    assert.match(h.type("status"), /no characters/i);
    h.type("add 3");
    assert.match(h.type("status"), /3 characters.*running/i);
    h.type("stop");
    assert.match(h.type("status"), /3 characters.*stopped/i);
    assert.match(h.type("stop"), /not|run/i);
});

test("the starter set and the names are the owner's; characters already there are not started again for a change", () => {
    const config = {};
    const h = server(config);
    h.type("add 2");
    assert.deepEqual(h.plan().rows[0].setup.bank, TOWN.rows[0].setup.bank, "the set in the guide's plan");
    Object.assign(config, { "LivingPlayer:starterSet": "coins", "LivingPlayer:starterCoins": 1234, "LivingPlayer:namePrefix": "Townfolk of X" });
    h.type("add 1");
    assert.deepEqual(h.plan().rows.map(r => [r.count, r.prefix]), [[2, "Living"], [1, "Townfolk"]]);
    assert.deepEqual(h.plan().rows[1].setup.bank, [["Coins", 1234]]);
    config["LivingPlayer:starterSet"] = "none";
    h.type("add 1");
    assert.equal(h.plan().rows[2].setup.bank, undefined);
});

test("status says the server has no Quest Helper once a character was told so, until one is answered", () => {
    const h = server();
    h.type("add 2");
    const off = { success: false, message: "Quest Helper did not answer: Quest Helper isn't enabled on this world. Tutorial Island and Recipe for Disaster guides still work." };
    assert.equal(Town.noteGuide(off), off, "the answer goes on to who asked");
    assert.match(h.type("status"), /Missing: Quest Helper/);
    Town.noteGuide({ success: false, message: "Quest Helper did not answer: no reply" });
    assert.match(h.type("status"), /Missing: Quest Helper/, "a slow answer says nothing either way");
    Town.noteGuide({ success: true });
    assert.doesNotMatch(h.type("status"), /Missing/);
});

function installTemplate() {
    const folder = path.dirname(Plans._state.file), dir = path.join(folder, "living-player");
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "plugin.json"), JSON.stringify({ format: 1, id: "living-player", name: "LivingPlayer", botPlans: [TOWN] }));
    fs.writeFileSync(path.join(dir, "LivingPlayer.plugin.js"), "");
    Plans.pluginsLoaded({ files: [path.join(dir, "LivingPlayer.plugin.js")] });
}

test("an installed template stays stopped, and the first add uses the requested population", () => {
    const h = server();
    installTemplate();
    assert.equal(h.plan().source, "default");
    assert.equal(h.online.size, 0);
    assert.match(h.type("add 3"), /3 added: 3 characters/);
    assert.equal(h.plan().source, "edited");
    assert.equal(h.plan().rows[0].params.activities.combat, "$combat");
    assert.equal(h.online.size, 3);
});

test("a plan can restrict activities without changing other characters or overriding world limits", () => {
    Settings.load({ getPluginConfig: (key, fallback) => key === "LivingPlayer:wilderness" ? false : fallback });
    const rules = { combat: true, wilderness: true, trains: () => true };
    const params = { activities: { trainFishing: false, combat: false, quests: false, wilderness: true } };
    const policy = Settings.policy(rules, params);
    assert.equal(policy.combat, false);
    assert.equal(policy.wilderness, false);
    assert.equal(policy.trains("fishing"), false);
    assert.equal(policy.trains("mining"), true);
    assert.equal(Settings.questHeld(() => false, params)("cooks_assistant"), true);
    assert.equal(Settings.policy(rules).trains("fishing"), true);
    Settings.load({});
});

test("start uses owner settings on the template and keeps them after a stop", () => {
    const config = { "LivingPlayer:starterSet": "coins", "LivingPlayer:starterCoins": 123, "LivingPlayer:namePrefix": "Town" };
    const h = server(config);
    installTemplate();
    assert.match(h.type("start"), /10 of 10/);
    assert.equal(h.plan().rows[0].prefix, "Town");
    assert.deepEqual(h.plan().rows[0].setup.bank, [["Coins", 123]]);
    assert.equal(h.plan().rows[0].params.activities.combat, "$combat");
    h.type("stop");
    config["LivingPlayer:starterSet"] = "none";
    h.type("start");
    assert.deepEqual(h.plan().rows[0].setup.bank, [["Coins", 123]]);
});

test("upgrading and recreating a town keep the template switches and existing row choices", () => {
    const h = server();
    h.control("plan-save", { plan: { id: Town.ID, rows: [{ ...Town.grown([], 2)[0], params: { members: false, build: "skiller" } }] } });
    installTemplate();
    assert.match(h.type("add 1"), /1 added/);
    assert.equal(h.plan().rows[0].params.members, false);
    assert.equal(h.plan().rows[0].params.build, "skiller");
    assert.equal(h.plan().rows[0].params.activities.combat, "$combat");
    assert.equal(Object.keys(h.plan().variables).length, 24);
    h.type("remove 3");
    assert.equal(h.plan(), null);
    h.type("add 2");
    assert.equal(h.count(), 2);
    assert.equal(h.plan().rows[0].params.activities.combat, "$combat");
    assert.equal(Object.keys(h.plan().variables).length, 24);
});

test("the template leaves unfinished quests to the world unless explicitly restricted", () => {
    const params = Plans.expand(TOWN, Plans.resolveVariables(TOWN, {}))[0].params;
    for (const allowed of [false, true]) {
        server({ "LivingPlayer:unfinishedQuests": allowed });
        assert.equal(Settings.questHeld(() => false, params)("dragon_slayer_ii"), !allowed);
    }
    params.activities.unfinishedQuests = false;
    assert.equal(Settings.questHeld(() => false, params)("dragon_slayer_ii"), true);
    Settings.load({});
});
