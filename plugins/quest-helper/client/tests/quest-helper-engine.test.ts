import { strict as assert } from "node:assert";
import { evaluate, progressOf } from "../game/plugins/questhelper/engine/Guide";
import { present } from "../game/plugins/questhelper/engine/Present";

for (const [questKey, field, id, end] of [
    ["a_night_at_the_theatre", "varbits", 12276, 86],
    ["a_kingdom_divided", "varbits", 12296, 150],
    ["the_blood_moon_rises", "varbits", 15464, 178],
    ["daddys_home", "varbits", 10570, 13],
    ["a_ruff_situation", "varbits", 15889, 120],
    ["fight_arena", "varps", 17, 14],
    ["in_search_of_the_myreque", "varps", 387, 105],
] as const) {
    const snapshot = { [field]: { [id]: end - 1 } };
    assert.equal(progressOf(snapshot).states[questKey], "IN_PROGRESS");
    snapshot[field][id]++;
    const session = { active: true };
    assert.equal(evaluate({ questKey, snapshot }, session)?.status, "closed");
    assert.equal(evaluate({ questKey, snapshot }, session)?.status, "complete");
}

for (const [gang, varp, stage] of [["PHOENIX", 146, 3], ["BLACK_ARM", 145, 6]] as const) {
    const snapshot = {varbits: {13716: 1}, varps: {[varp]: stage}};
    const result = evaluate({questKey: "shield_of_arrav", helperVariant: "SHIELD_OF_ARRAV_" + gang + "_GANG", snapshot}, {active: true});
    assert.equal(result?.status, "closed");
    assert.equal(progressOf(snapshot).states.shield_of_arrav, "IN_PROGRESS");
}

const demon = {questKey: "demon_slayer", snapshot: {
    varbits: {2561: 1}, varps: {}, inventory: [], equipment: [], widgets: [], localPlayer: {x: 3200, y: 3200, plane: 0},
}};
const session = {};
const section = (locked?: boolean, state = session) =>
    evaluate({...demon, lockSection: {section: 1, locked}}, state)?.sections[1];
assert.equal(section().lockable, true);
assert.equal(section(true).locked, true);
assert.equal(section().locked, true);
assert.equal(section(undefined, {}).locked, false);
assert.equal(section(false).locked, false);

// The on-screen panel: the quest's name, the step's text, then each requirement in its pass or fail colour (makeOverlayHint).
const cook = (inventory: {id: number; quantity: number; slot: number}[]) => evaluate({questKey: "cooks_assistant", snapshot: {
    varbits: {}, varps: {29: 0}, inventory, equipment: [], bank: [], widgets: [], skills: {}, localPlayer: {name: "Player", x: 3200, y: 3200, plane: 0},
}}, {})?.overlayPanel;
const bucket = [{kind: "line", left: "Cook's Assistant"}, {kind: "line", left: ""},
    {kind: "line", left: "Purchase a bucket from the Lumbridge General Store.", leftColor: "#bebebe"}, {kind: "line", left: "Requirements:"}];
assert.deepEqual(cook([]), [...bucket, {kind: "line", left: "2 x Coins", state: "fail"},
    {kind: "line", left: "- Necessary if you do not have a pot / bucket", leftColor: "#808080"}]);
assert.deepEqual(cook([{id: 995, quantity: 2, slot: 0}]), [...bucket, {kind: "line", left: "2 x Coins", state: "pass"}]);

// A step inside another: the outer text comes first and its requirements last, each requirement once.
const item = (name: string, id: number, extra = {}) => ({type: "requirements.item.ItemRequirement", name, id, quantity: 1, ...extra});
const inner = {type: "steps.DetailedQuestStep", text: ["Long text."], overlayText: ["Short text."], requirements: [{ref: 2}, {ref: 3}], teleport: [{ref: 4}]};
const graph: any = {name: "Quest", stages: [], nodes: [
    {type: "steps.ConditionalStep", text: ["Outer."], requirements: [{ref: 3}, {ref: 4}]}, inner,
    item("Sword", 1, {mustBeEquipped: true}), item("Rope", 2), item("Tablet", 3),
]};
const request = {questKey: "quest", snapshot: {inventory: [{id: 1, quantity: 1}, {id: 2, quantity: 1}], equipment: []}};
const lines = () => present(graph, 1, request, {path: [0, 1]})?.overlayPanel.map((l: any) => [l.left, l.state].filter(Boolean).join(" | "));
const body = ["Quest", "Outer.", "", "Short text."];
assert.deepEqual(lines(), [...body, "Requirements:", "Sword | fail", "(equipped) | fail", "Rope | pass", "Tablet | fail", "Teleports:", "Tablet | fail"]
    .map(l => l.replace(/^(Sword|Rope|Tablet)/, "1 x $1")));
graph.nodes[1] = {...inner, hideRequirements: true};
assert.deepEqual(lines(), body);
