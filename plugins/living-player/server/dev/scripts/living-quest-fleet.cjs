#!/usr/bin/env node
"use strict";
// Quests played start to finish on a throwaway server: runs in the server/ folder of a compiled TSPS, never on
// a shared world. It starts its own server with empty saves and the agent MCP, logs in new accounts, each pinned to one quest (or, with
// --fresh, accounts with nothing that choose for themselves), and at the end reports from the saves. Raw rows go to stdout as "Q {json}".
//
//   RUN_EXTRA="scripts/living-quest-fleet.cjs scripts/living-quest-kit.cjs scripts/living-quests.cjs data/questhelper-requirements.json" \
//     scripts/dedi-test.sh run 'node extra/living-quest-fleet.cjs --quests cooks_assistant,sheep_shearer --per 3 --minutes 60'
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
// --slot N: this server's ports as scripts/wt numbers them (game 43700 + N, agent MCP 49800 + N, world config page 49600 + N), so the page,
// the client and the panels work through a tunnel on the same numbers. Without it, the default ports inside the container.
const SLOT = Number(arg("--slot", 0)), PORT = SLOT ? 49800 + SLOT : 49700;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function mcp(name, args, timeout = 300_000) {
    const r = await fetch("http://127.0.0.1:" + PORT + "/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), signal: AbortSignal.timeout(timeout) });
    const text = await r.text();
    const line = text.split(/\r?\n/).filter(l => l.startsWith("data:")).pop();
    const m = JSON.parse(line ? line.slice(5) : text);
    if (m.error || m.result?.isError) throw new Error(name + ": " + JSON.stringify(m.error ?? m.result).slice(0, 1500));
    return (m.result?.content ?? []).map(c => c.text ?? "").join("\n");
}

const params = extra => ({ minutes: 240, remember: true, reroll: "", life: true, build: "auto", act: true, members: true, activity: "questing", priority: "auto",
    method: "", diary: "", cycles: 200, probeChild: false, wish: "", fight: "", train: "", ...extra });

// What must be done before a quest can start: quests it names ("Finished X Marks the Spot"), or for quest points a few that give them.
// Each with the points it gives, taken in order until there are enough.
const POINTS = { "Cook's Assistant": 1, "Sheep Shearer": 1, "Rune Mysteries": 1, "Doric's Quest": 1, "Romeo & Juliet": 5, "Vampyre Slayer": 3, "Goblin Diplomacy": 5, "The Restless Ghost": 1, "Imp Catcher": 1, "Witch's Potion": 1,
    "Ernest the Chicken": 4, "The Knight's Sword": 1, "Prince Ali Rescue": 3, "Demon Slayer": 3, "Black Knights' Fortress": 3, "Pirate's Treasure": 2, "Druidic Ritual": 4, "Lost City": 3, "Waterfall Quest": 1, "Merlin's Crystal": 6, "Tree Gnome Village": 2 };
// Miniquests whose own lists do not name the one before them.
const AFTER = { "Monkey Madness II": ["Monkey Madness I"], "The Great Brain Robbery": ["Recipe for Disaster"], "Mage Arena II": ["Mage Arena I"], "Perilous Moons": ["Twilight's Promise"], "The Enchanted Key": ["Making History"], "Recipe for Disaster": ["Cook's Assistant"], "Song of the Elves": ["Druidic Ritual"], "Rag and Bone Man II": ["Creature of Fenkenstrain", "Zogre Flesh Eaters", "The Lost Tribe", "Death to the Dorgeshuun"] };
// A finished quest's stage where "complete" alone leaves out what every player who finished it has: Elemental Workshop I's valves, wheel,
// bellows and lit furnace (its stage is their bits: ElementalWorkshopI.Quest's BIT).
const LEFT = { "Elemental Workshop I": [1, 2, 3, 4, 5, 6, 7, 9, 13, 14, 16, 20].reduce((all, bit) => all | (1 << bit), 0),
    // Its scroll read: unread, Edmond speaks of nothing else (PlagueCity.Quest's STAGE_READ_SCROLL).
    "Plague City": 30 };
// Begun first, not finished: Mort Myre's gate, on the way to Mort'ton, opens to who has met Nature Spirit's Drezel.
const BEGUN = { "Shades of Mort'ton": { "Nature Spirit": 5 }, "Haunted Mine": { "Nature Spirit": 5 } };
const pointsOf = q => Number(/(\d+) quest points?/i.exec((q?.rewards ?? []).join("\n"))?.[1] ?? 0);
function before(general, own = "", needs = null, all = {}) {
    const out = new Set([...(general ?? []).flatMap(g => /^(?:finished|started|partial completion of)\s+(.+)$/i.exec(g)?.[1] ?? []), ...(AFTER[own] ?? []), ...(own !== "Pandemonium" && (general ?? []).some(g => /^\d+ Sailing\b/i.test(g)) ? ["Pandemonium"] : []), ...(needs?.quests ?? []).map(k => all[k]?.name).filter(Boolean)]);
    // Theirs too, to the end (a Set may grow while it is gone through).
    for (const name of out) for (const k of Object.values(all).find(q => q?.name === name)?.needs?.quests ?? []) if (all[k]?.name && all[k].name !== own) out.add(all[k].name);
    let short = Math.max(0, needs?.points ?? 0, ...(general ?? []).map(g => Number(/^(\d+) quest points?$/i.exec(g)?.[1] ?? 0)));
    for (const [name, points] of Object.entries(POINTS)) if (short > 0 && name !== own) { if (!out.has(name)) short -= points; out.add(name); }
    // Still short (180 for While Guthix Sleeps): any other quest that does not come after this one, the most points first.
    short -= Object.values(all).filter(q => out.has(q?.name) && !(q.name in POINTS)).reduce((sum, q) => sum + pointsOf(q), 0);
    const later = k => (all[k]?.needs?.quests ?? []).some(n => all[n]?.name === own || later(n));
    for (const [k, q] of Object.entries(all).sort((a, b) => pointsOf(b[1]) - pointsOf(a[1]))) if (short > 0 && q.name !== own && !out.has(q.name) && !later(k)) { out.add(q.name); short -= pointsOf(q); }
    return { ...Object.fromEntries([...out].map(n => [n, LEFT[n] ?? "complete"])), ...Object.fromEntries(Object.entries(BEGUN[own] ?? {}).filter(([n]) => !out.has(n))) };
}

/** One row per quest, `per` new accounts each (names Q01a, Q01b, ...), the bank holding what that quest lists and nothing another does:
 * a quest refuses who already has what it gives (Merlin's Crystal, 0 of 3 with Holy Grail's Excalibur in the bank). */
function questPlan(quests, per, all, items) {
    const Kit = require("./living-quest-kit.cjs");
    const base = Kit.plan({ count: 1, bank: [] }), row = base.rows[0];
    return { ...base, id: "living-quest-fleet", name: "Quest fleet", rows: quests.map((q, i) => ({ ...row, count: per,
        setup: { ...row.setup, bank: Kit.bankFor({ [q]: all[q] }, items).bank, quests: before(all[q].general, all[q].name, all[q].needs, all) },
        names: Array.from({ length: per }, (_, n) => "Q" + String(i + 1).padStart(2, "0") + String.fromCharCode(97 + n)), params: params({ wish: "quests/" + q.replace(/_/g, "-") }) })) };
}
// What a self-directed account starts with when asked (--pack <coins>): money, the basic tools, a weapon and some food, as a friend hands a new player.
const PACK = [["Bronze axe", 1], ["Bronze pickaxe", 1], ["Tinderbox", 1], ["Small fishing net", 1], ["Hammer", 1], ["Knife", 1], ["Chisel", 1], ["Bronze scimitar", 1], ["Wooden shield", 1], ["Bread", 10]];
// How a new account starts, as the town plan has it (on the dedi the plan lies beside this script).
const newAccount = () => require(["./living-players.json", "../../plans/living-players.json"].find(f => fs.existsSync(path.join(__dirname, f)))).rows[0].setup;
function freshPlan(count, coins = 0) {
    return { id: "living-fresh-fleet", name: "Fresh fleet", category: "world", requires: { scripts: ["living_player"] }, rows: Array.from({ length: Math.ceil(count / 60) }, (_, k) => Math.min(60, count - k * 60)).map((n, k) => ({ script: "living_player", count: n, persistent: true, location: { x: 3222, y: 3218, z: 0 },
        names: Array.from({ length: n }, (_, i) => "Fresh " + String(k * 60 + i + 1).padStart(3, "0")), setup: coins > 0 ? { onboarded: true, inventory: [["Coins", coins], ...PACK] } : newAccount(), params: params({ activity: "auto" }) })) };
}

// The combat accounts (--combat <per>): one row for each style and level, in gear of that level, its food, ammunition or runes in the bank.
// Which monster, how much food, when to leave and what to carry stay the character's own choice: that is what is measured.
const RUNES = [["Air rune", 5000], ["Water rune", 3000], ["Earth rune", 3000], ["Mind rune", 3000], ["Chaos rune", 3000], ["Death rune", 2000], ["Law rune", 100], ["Fire rune", 1000]];
const COMBAT = [
    { style: "melee", level: 1, wear: ["Bronze scimitar", "Wooden shield"], bank: [["Trout", 60]] },
    { style: "melee", level: 20, wear: ["Mithril scimitar", "Mithril full helm", "Mithril chainbody", "Mithril platelegs", "Mithril kiteshield", "Amulet of strength"], bank: [["Trout", 300]] },
    { style: "melee", level: 40, wear: ["Rune scimitar", "Rune full helm", "Rune chainbody", "Rune platelegs", "Rune kiteshield", "Amulet of power"], bank: [["Lobster", 300]] },
    { style: "melee", level: 60, wear: ["Rune scimitar", "Rune full helm", "Rune chainbody", "Rune platelegs", "Rune kiteshield", "Amulet of glory"], bank: [["Lobster", 400]] },
    { style: "melee", level: 75, wear: ["Abyssal whip", "Bandos chestplate", "Bandos tassets", "Dragon boots", "Amulet of fury", "Rune full helm", "Rune kiteshield"], bank: [["Shark", 400]] },
    { style: "ranged", level: 20, wear: ["Willow shortbow", "Coif", "Studded body", "Studded chaps", "Leather vambraces"], bank: [["Trout", 300], ["Steel arrow", 2000]] },
    { style: "ranged", level: 40, wear: ["Yew shortbow", "Coif", "Studded body", "Green d'hide chaps", "Green d'hide vambraces"], bank: [["Lobster", 300], ["Adamant arrow", 2000]] },
    { style: "ranged", level: 60, wear: ["Magic shortbow", "Coif", "Red d'hide body", "Red d'hide chaps", "Red d'hide vambraces"], bank: [["Lobster", 400], ["Rune arrow", 2000]] },
    { style: "magic", level: 20, wear: ["Staff of fire", "Blue wizard hat", "Blue wizard robe", "Amulet of magic"], bank: [["Trout", 300], ...RUNES] },
    { style: "magic", level: 40, wear: ["Staff of fire", "Mystic hat", "Mystic robe top", "Mystic robe bottom", "Amulet of magic"], bank: [["Lobster", 300], ...RUNES] },
    { style: "magic", level: 60, wear: ["Staff of fire", "Mystic hat", "Mystic robe top", "Mystic robe bottom", "Amulet of glory"], bank: [["Lobster", 400], ...RUNES] },
];
const OTHERS = 8; // how far the other styles are ahead: a character trains the one furthest behind (Styles.choose)
function combatPlan(per, items) {
    const all = Object.values(items);
    const idOf = name => name === "Coins" ? 995 : all.find(d => d.name === name && !d.noted)?.id ?? (() => { throw new Error("no item " + name + " on this server"); })();
    return { id: "living-combat-fleet", name: "Combat fleet", category: "combat", requires: { scripts: ["living_player"] }, rows: COMBAT.map(({ style, level, wear, bank }) => {
        const of = s => (s === style || level === 1 ? level : Math.min(99, level + OTHERS));
        return { script: "living_player", count: per, persistent: true, location: { x: 3185, y: 3436, z: 0 },
            names: Array.from({ length: per }, (_, i) => style[0].toUpperCase() + style.slice(1) + " " + level + String.fromCharCode(97 + i)),
            setup: { onboarded: true, skills: { attack: of("melee"), strength: of("melee"), defence: Math.max(level, 1), hitpoints: Math.max(10, level), ranged: of("ranged"), magic: of("magic"), prayer: Math.max(1, level - 10) },
                equipment: wear.map(idOf), bank: [["Coins", level * 2500], ...bank].map(([n, count]) => [idOf(n), count]), heal: true, running: true, runEnergy: 100 },
            params: params({ activity: "combat" }) };
    }) };
}

// What a quest asks for besides quests and levels, as the game keeps it: a test account cannot be set up with these, and a new one takes days to earn them.
const RFD = "recipe-for-disaster:";
// A house with a workshop on three sides of its garden, a crafting table 3 in each (one of them has its door to the garden).
const WORKSHOP = rotation => ({ roomKey: "WORKSHOP", rotation, furniture: { CRAFTING_TABLE: "CRAFTING_TABLE_3" } });
const HOUSE = () => {
    const rooms = Array.from({ length: 3 }, () => Array.from({ length: 8 }, () => Array(8).fill(null)));
    rooms[1][4][4] = { roomKey: "GARDEN", rotation: 0, furniture: { CENTERPIECE: "EXIT_PORTAL" } }; rooms[1][4][5] = { roomKey: "PARLOUR", rotation: 0, furniture: {} };
    rooms[1][3][4] = WORKSHOP(0); rooms[1][5][4] = WORKSHOP(1); rooms[1][4][3] = WORKSHOP(2);
    return { rooms, owned: true, defaultBuildingMode: false };
};
const GRANTS = { cold_war: { "construction:house": HOUSE() }, my_arms_big_adventure: { "tai-bwo-wannai-cleanup:points": 1000, "tai-bwo-wannai-cleanup:max-points": 1000 }, bone_voyage: { "museum:kudos": 153 }, heroes_quest: { "shield-of-arrav.gang": 1 }, mage_arena_ii: { "mage-arena:cape-received": true, "mage-arena:charge:saradomin": 100, "mage-arena:charge:guthix": 100, "mage-arena:charge:zamorak": 100 }, great_brain_robbery: { [RFD + "rescues"]: 255, [RFD + "pirate-stage"]: 110 },
    // Freeing King Awowogei, and the balloon's way to the Grand Tree (BalloonTransport's stations, a bit each).
    monkey_madness_ii: { [RFD + "rescues"]: 255, [RFD + "pirate-stage"]: 110, "balloon-transport:routes": 32 } };
/** Writes them into the saves of those accounts (Q01a: the first quest's), while they are logged out. How many it changed. */
function grant(file, quests) {
    const { DatabaseSync } = require("node:sqlite"), db = new DatabaseSync(file);
    let n = 0;
    try {
        for (const { username, save_json } of db.prepare("select username, save_json from player_saves").all()) {
            const save = JSON.parse(save_json), given = GRANTS[quests[Number(/^q(\d\d)/i.exec(save.displayName ?? username)?.[1]) - 1]];
            if (!given) continue;
            db.prepare("update player_saves set save_json = ? where username = ?").run(JSON.stringify({ ...save, attributes: { ...save.attributes, ...given } }), username); n++;
        }
    } finally { db.close(); }
    return n;
}
const savesFile = () => fs.readdirSync("data/saves", { recursive: true }).map(f => path.join("data/saves", String(f))).find(f => f.endsWith("players.sqlite"));

function saves(file) {
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(file, { readOnly: true });
    try { return db.prepare("select * from player_saves").all(); } finally { db.close(); }
}

/** Runs the plan, 12 rows at most in each, its bots with every game turn (`fullSpeed`): one that waits with nobody near else has one in twelve,
 *  and its run energy comes back that slowly. A setup that finishes quests only sets their stage: which NPCs and boats show for them is sent at
 *  login, so those bots log out and in once more (saved accounts keep their setup, it is not handed out again). */
async function startPlans(call, plan, wait = sleep, log = console.log, between = () => {}) {
    const plans = [];
    for (let i = 0; i < plan.rows.length; i += 12) plans.push({ ...plan, fullSpeed: true, id: plan.id + "-" + (i / 12 + 1), rows: plan.rows.slice(i, i + 12) });
    const run = async () => { const ran = []; for (const p of plans) {
        const answer = await call("bot_plan", { op: "run", plan: p });
        log("PLAN " + answer.slice(0, 400));
        if (/"ok":\s*false/.test(answer)) throw new Error("the plan did not start");
        ran.push(/"instance":\s*"([^"]+)"/.exec(answer)?.[1] ?? p.id);
    } return ran; };
    const ran = await run();
    if (!plan.rows.some(r => Object.keys(r.setup?.quests ?? {}).length)) return;
    await wait(30_000);
    for (const id of ran) log("STOP " + (await call("bot_plan", { op: "stop", id })).slice(0, 200));
    await wait(20_000);
    await between();
    await run();
}

async function main() {
    const fresh = Number(arg("--fresh", 0)), per = Number(arg("--per", 3)), minutes = Number(arg("--minutes", 60));
    const quests = String(arg("--quests", "")).split(",").filter(Boolean);
    let plan;
    const combat = Number(arg("--combat", 0));
    if (fresh) plan = freshPlan(fresh, Number(arg("--pack", 0)));
    else if (combat) plan = combatPlan(combat, JSON.parse(fs.readFileSync("data/definitions/item-gameplay.json", "utf8")));
    else {
        const items = JSON.parse(fs.readFileSync("data/definitions/item-gameplay.json", "utf8"));
        const { quests: all } = JSON.parse(fs.readFileSync(path.join(__dirname, "questhelper-requirements.json"), "utf8"));
        const unknown = quests.filter(q => !all[q]);
        if (!quests.length || unknown.length) throw new Error("unknown quests: " + (unknown.join(", ") || "none given"));
        plan = questPlan(quests, per, all, items);
    }
    // --xp N: the world's own experience rate (world.json experienceMultiplier) for this throwaway server.
    // The plugin's own limit on characters is for owners; a fleet plays as many as it logs in.
    fs.writeFileSync("data/definitions/world.local.json", JSON.stringify({ experienceMultiplier: Number(arg("--xp", 1)), pluginConfig: { "LivingPlayer:maxCharacters": 2000 } }));
    fs.mkdirSync("data/saves", { recursive: true });
    const out = fs.openSync("/tmp/server.log", "w");
    const server = spawn("node", ["--max-old-space-size=" + Number(arg("--heap", 6000)), ...String(arg("--node", "")).split(",").filter(Boolean), "./dist/Server.js"], { stdio: ["ignore", out, out],
        env: { ...process.env, AGENT_MCP: "1", AGENT_MCP_PORT: String(PORT), ...(SLOT ? { WEBSOCKET_PORT: String(43700 + SLOT), WORLD_ADMIN_PORT: String(49600 + SLOT) } : {}), WEBSOCKET_BIND_HOST: "127.0.0.1", BOT_RUNTIME_EVENT_LOGGING: "0", BOT_RUNTIME_TELEMETRY_ENABLED: "0", TASK_SLOW_WARN_ENABLED: "0" } });
    let gone = null; server.on("exit", (code, signal) => { gone = code ?? signal; });
    const tail = () => fs.readFileSync("/tmp/server.log", "utf8").split("\n").slice(-40).join("\n");
    for (let i = 0; ; i++) {
        if (gone != null || i > 150) throw new Error("the server did not start (" + gone + ")\n" + tail());
        await sleep(2000);
        try { await fetch("http://127.0.0.1:" + PORT + "/mcp"); break; } catch { /* not yet */ }
    }
    await sleep(15_000); // the bridge
    try { await startPlans(mcp, plan, sleep, console.log, () => console.log("GRANTED " + grant(savesFile(), quests))); } catch (error) { server.kill("SIGTERM"); throw error; }
    const t0 = Date.now(); let told = 0;
    while (Date.now() - t0 < minutes * 60_000 && gone == null) {
        await sleep(300_000);
        console.log("T " + Math.round((Date.now() - t0) / 60_000) + " min, server rss " + Math.round(Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync("/proc/" + server.pid + "/status", "utf8"))?.[1] ?? 0) / 1024) + " MB");
        // What the last three minutes cost: work and lateness of a tick (drift near zero is full speed).
        try { const { topPhases, ...p } = JSON.parse(await mcp("server_perf", { ticks: 300 })); console.log("PERF " + JSON.stringify({ ...p, phases: topPhases.slice(0, 6).map(f => f.name + " " + f.avgMs) })); } catch (error) { console.log("PERF failed " + error.message); }
        if (Date.now() - told > 890_000) { told = Date.now(); try { report(quests, "I"); } catch (error) { console.log("I failed " + error.message); } }
    }
    if (gone == null) { server.kill("SIGTERM"); for (let i = 0; i < 60 && gone == null; i++) await sleep(1000); }
    console.log("SERVER ended " + gone);
    report(quests, "Q");
    console.log("LOG " + fs.readFileSync("/tmp/server.log", "utf8").split("\n").filter(l => /error|warn|quest-helper|fatal/i.test(l)).slice(-30).join("\nLOG "));
}

/** One line per account from the saves: `tag` Q at the end, I on the way (the saves as last written). */
function report(quests, tag) {
    const Quests = require("./living-quests.cjs");
    const file = savesFile();
    for (const r of saves(file)) {
        const save = JSON.parse(r.save_json), life = Quests.lifeOf(save);
        const name = save.displayName ?? r.username;
        const quest = /^q(\d\d)/i.exec(String(name));
        console.log(tag + " " + JSON.stringify({ name, quest: quest ? quests[Number(quest[1]) - 1] : null, at: save.position ?? null, questLog: life?.questLog ?? null,
            journal: (life?.journal ?? []).slice(-25), levels: Object.fromEntries(Object.entries(save.skills ?? {}).slice(0, 30)), questsDone: life?.questsDone ?? null, census: life?.census ?? null, stats: life?.stats ?? null, holds: life?.holds ?? null, monsters: life?.monsters ?? null, dangers: life?.dangers ?? null }));
    }
}
if (require.main === module) main().then(() => process.exit(0), e => { console.log("FLEET FAILED " + e.stack); process.exit(1); });
module.exports = { questPlan, freshPlan, combatPlan, COMBAT, before, startPlans, grant, GRANTS };
