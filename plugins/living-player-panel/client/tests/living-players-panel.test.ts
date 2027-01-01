import "./browser-self";
import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConfigManager } from "@runelite/client/config/ConfigManager";
import { PluginInjector } from "@runelite/client/plugins/PluginInjector";
import { ClientToolbar } from "@runelite/client/ui/ClientToolbar";
import { GameState } from "@runelite/api/GameState";
import { LivingPlayersState, type Request } from "../game/plugins/livingplayers/LivingPlayersState";

require.extensions[".glsl"] = module => { module.exports = ""; };
require.extensions[".css"] = module => { module.exports = {}; };
const { LivingPlayersPlugin } = require("../game/plugins/livingplayers/LivingPlayersPlugin") as typeof import("../game/plugins/livingplayers/LivingPlayersPlugin");
const { LivingPlayersPanel } = require("../game/plugins/livingplayers/LivingPlayersPanel") as typeof import("../game/plugins/livingplayers/LivingPlayersPanel");

const CHANNEL = "living-player-panel";
const status = { type: "status", total: 40, running: true, playing: 38, most: 100, missing: [] as unknown[], memory: 900 };
const list = { type: "list", from: 25, of: 38, rows: [{ name: "Living 1", doing: "fishing", step: "fish Raw shrimps", total: 40 }] };
const one = { type: "one", name: "Living 1", doing: "fishing", step: "fish Raw shrimps", why: "food", went: "IN_PROGRESS", goal: "Fishing 20", combat: 3, quests: 2,
    total: 40, at: { x: 3240, y: 3150, z: 0 }, recent: [{ at: 1, text: "fishing 5" }] };

async function started() {
    const toolbar = new ClientToolbar(), asked: Request[] = [];
    const plugin = new PluginInjector(new ConfigManager(undefined)).provide(ClientToolbar, toolbar).runWith(() => new LivingPlayersPlugin());
    const inner = plugin as any;
    inner.ask = (data: Request) => { asked.push(data); };
    inner.isStarted = () => true;
    await inner.startUp();
    return { plugin, asked, shown: () => !!inner.navigation, tell: (data: unknown, channel = CHANNEL) => plugin.onPluginMessage({ channel, data } as any),
        state: (value: GameState) => plugin.onGameStateChanged({ getGameState: () => value } as any),
        html: () => renderToStaticMarkup(React.createElement(LivingPlayersPanel, { plugin })) };
}

test("the button comes only once the server answers as to an administrator, and goes when it refuses", async () => {
    const h = await started();
    assert.deepEqual(h.asked, [{ type: "status" }]);
    assert.equal(h.shown(), false);
    h.tell({ type: "unavailable" });
    assert.equal(h.shown(), false, "a server without the plugin");
    h.tell({ type: "refused" });
    assert.equal(h.shown(), false, "not an administrator");
    h.tell(status, "bestiary");
    assert.equal(h.shown(), false, "another plugin's message");
    h.tell(status);
    assert.equal(h.shown(), true);
    h.tell({ type: "refused" });
    assert.equal(h.shown(), false, "no longer an administrator");
});

test("a logout forgets everything, a login asks again and loading a scene does neither", async () => {
    const h = await started();
    h.tell(status); h.tell(list);
    h.state(GameState.LOADING);
    assert.ok(h.plugin.getState().list);
    h.state(GameState.LOGIN_SCREEN);
    assert.deepEqual([h.shown(), h.plugin.getState().list], [false, undefined]);
    h.asked.length = 0;
    h.state(GameState.LOGGED_IN);
    assert.deepEqual(h.asked, [{ type: "status" }]);
});

test("the open panel asks for its figures; pages, names and buttons go as the server reads them", async () => {
    const h = await started();
    h.tell(status); h.tell(list);
    h.asked.length = 0;
    const close = h.plugin.opened();
    close();
    assert.deepEqual(h.asked, [{ type: "status" }, { type: "list", from: 25, find: "" }]);
    h.asked.length = 0;
    h.plugin.find("liv"); h.plugin.page(-25); h.plugin.show("Living 1"); h.plugin.run("add", "5"); h.plugin.run("stop");
    assert.deepEqual(h.asked, [{ type: "list", from: 0, find: "liv" }, { type: "list", from: 0, find: "liv" }, { type: "one", name: "Living 1" },
        { type: "do", words: ["add", "5"] }, { type: "do", words: ["stop"] }]);
});

test("the panel shows the counts, the list, then one character; a name that is markup stays text", async () => {
    const h = await started();
    h.tell(status); h.tell({ ...list, rows: [...list.rows, { name: "<img src=x>", doing: null, step: null, total: null }] });
    let html = h.html();
    for (const part of ["38", "38 playing", "100 at most", "40 in all", "900 MB", "Living 1", "fish Raw shrimps", "26 to 27 of 38", "Stop all"]) assert.ok(html.includes(part), part);
    assert.ok(!html.includes("<img"), "escaped");
    assert.ok(!html.includes("Missing"));
    h.tell({ ...status, missing: ["Quest Helper"], running: false });
    h.plugin.show("Living 1");
    h.tell(one);
    html = h.html();
    for (const part of ["Missing: Quest Helper", "stopped", "Fishing 20", "in progress", "3240, 3150, 0", "fishing 5", "Back to the list"]) assert.ok(html.includes(part), part);
    h.tell({ type: "gone", name: "Living 1" });
    assert.ok(h.html().includes("Living 1 is not playing now."));
});

test("an answer about a character nobody is looking at any more changes nothing", async () => {
    const h = await started();
    const leave: Record<string, () => void> = {
        "back to the list": () => h.plugin.back(),
        "to the settings": () => h.plugin.openSettings(),
        "to another character": () => h.plugin.show("Living 2"),
        "to the login screen": () => { h.state(GameState.LOGIN_SCREEN); h.tell(status); },
    };
    for (const [where, go] of Object.entries(leave)) {
        h.tell(status); h.tell(list);
        h.plugin.show("Living 1"); h.tell(one);
        assert.equal(h.plugin.getState().one?.name, "Living 1", where);
        h.plugin.opened()(); // the refresh asks again, and its answer is still on its way
        go();
        const before = h.plugin.getState().one;
        h.tell(one);
        assert.equal(h.plugin.getState().one, before, where);
        h.tell({ type: "gone", name: "Living 1" });
        assert.equal(h.plugin.getState().said, undefined, where);
        h.plugin.back();
    }
    h.plugin.show("Living 1"); h.tell({ type: "gone", name: "Living 1" });
    assert.equal(h.plugin.getState().said, "Living 1 is not playing now.");
    h.asked.length = 0;
    h.plugin.opened()();
    assert.deepEqual(h.asked.map(({ type }) => type), ["status", "list"], "one that is gone is not asked for again");
});

test("a message that is not as it should be changes nothing", () => {
    const state = new LivingPlayersState();
    for (const bad of [null, 5, [], {}, { type: "status" }, { ...status, total: -1 }, { ...status, playing: "3" }, { type: "list", from: 0 }, { type: "one" }, { type: "dance" }]) assert.equal(state.accept(bad), false);
    assert.equal(state.status, undefined);
    assert.equal(state.accept({ type: "list", from: 0, of: 1e6, rows: [null, { name: 4 }, ...Array(500).fill(list.rows[0])] }), true);
    assert.ok(state.list!.rows.length <= 25);
    state.chosen = "Living 1";
    assert.equal(state.accept({ ...one, at: { x: "a" }, recent: "no" }), true);
    assert.deepEqual([state.one!.at, state.one!.recent], [null, []]);
});

const rows = [
    { key: "maxPlayers", label: "Most at once", help: "How many may play.", type: "number", min: 1, max: 2000, value: 137 },
    { key: "quests", label: "Quests", help: "They do quests.", type: "boolean", value: true },
    { key: "starterSet", label: "Starter set", help: "What they begin with.", type: "enum", values: [{ value: "basic", label: "Basic" }, { value: "none", label: "Nothing" }], value: "none" },
    { key: "namePrefix", label: "Name prefix", help: "Their names.", type: "string", value: "Living" },
];

test("the settings open and close, show what each stands at and offer nothing to change", async () => {
    const h = await started();
    h.tell(status); h.tell(list);
    h.asked.length = 0;
    h.plugin.openSettings();
    assert.deepEqual(h.asked, [{ type: "settings" }]);
    h.tell({ type: "settings", rows });
    let html = h.html();
    for (const part of ["Most at once", "How many may play.", "137", "Quests", ">On<", "Starter set", "Nothing", "Name prefix", "Plugins panel"]) assert.ok(html.includes(part), part);
    assert.ok(!html.includes("Living 1"), "the list makes room");
    assert.ok(!/<(input|select)/.test(html), "nothing to change here");
    h.asked.length = 0;
    h.plugin.opened()();
    assert.deepEqual(h.asked, [{ type: "status" }], "no need of the list");
    h.plugin.back();
    html = h.html();
    assert.ok(html.includes("Living 1") && !html.includes("How many may play."));
    h.tell({ type: "settings", rows });
    assert.ok(!h.html().includes("How many may play."), "an answer that comes late does not open them again");
});

test("the settings stand under the server's headings, a long row of switches side by side and without help", async () => {
    const h = await started();
    h.tell(status);
    h.plugin.openSettings();
    const skills = Array.from({ length: 18 }, (_, i) => ({ key: "train" + i, label: "Skill " + i, help: "They train it.", type: "boolean", value: i !== 3, group: "Skills they may train" }));
    h.tell({ type: "settings", rows: [{ ...rows[0], group: "The server" }, { ...rows[1], group: "What they may do" }, ...skills] });
    const html = h.html(), at = (part: string) => html.indexOf(part);
    assert.ok(at("The server") >= 0 && at("The server") < at("What they may do") && at("What they may do") < at("Skills they may train") && at("Skills they may train") < at("Skill 0"));
    assert.equal(html.split("living-switches").length, 2, "only the long one");
    assert.ok(html.includes("They do quests.") && !html.includes("They train it."));
    assert.equal(html.split(">On<").length - 1, 18);
    assert.equal(html.split(">Off<").length - 1, 1, "the one that is off shows it");
    h.tell({ type: "settings", rows });
    assert.ok(h.html().includes("Quests") && !h.html().includes("<h4></h4>"), "an older server sends no headings");
});

test("a setting that is not as it should be is left out", () => {
    const state = new LivingPlayersState();
    state.settings = [];
    assert.equal(state.accept({ type: "settings" }), false);
    assert.equal(state.accept({ type: "settings", rows: [null, { key: "a" }, { ...rows[0], value: "2" }, { ...rows[1], value: 1 }, { ...rows[2], values: "x" }, { ...rows[3], type: "json" }, ...rows, ...Array(100).fill(rows[1])] }), true);
    assert.deepEqual(state.settings.slice(0, 4).map(option => option.key), ["maxPlayers", "quests", "starterSet", "namePrefix"]);
    assert.ok(state.settings.length <= 40);
});
