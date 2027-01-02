"use strict";

// ::living, for a server's owners and administrators: a few words over the bots plugin's own plan controls (`bots:control`). The
// characters are an ordinary saved plan (its id is ID), so ::bots and the server panel show and change the same one, and the bots
// plugin alone logs anybody in or out. It also starts them with the server, when the owner lists the plan in BOT_PLANS_RUN (see the guide).
const Settings = require("./Settings.LivingPlayer");

// The basic starter set, besides its coins: the same as in plans/living-players.json (a test compares them).
const BASIC = [
    ["Bronze full helm", 1], ["Bronze platebody", 1], ["Bronze platelegs", 1], ["Bronze boots", 1], ["Bronze kiteshield", 1], ["Bronze scimitar", 1],
    ["Leather cowl", 1], ["Leather body", 1], ["Leather chaps", 1], ["Leather vambraces", 1], ["Leather boots", 1], ["Bronze arrow", 200],
    ["Staff of air", 1], ["Blue wizard hat", 1], ["Blue wizard robe", 1], ["Blue skirt", 1], ["Amulet of magic", 1], ["Air rune", 200],
    ["Mind rune", 200], ["Water rune", 50], ["Earth rune", 50], ["Fire rune", 50], ["Body rune", 25], ["Hammer", 1],
    ["Knife", 1], ["Chisel", 1], ["Needle", 1], ["Thread", 20], ["Shears", 1], ["Spade", 1],
    ["Fishing rod", 1], ["Fishing bait", 50], ["Trout", 20],
];
const START = { x: 3222, y: 3218, z: 0 }; // Lumbridge

const ID = "living-players";
const ROW = 100, ROWS = 12; // the most characters in a plan's row, and rows in a plan
const USAGE = "::living add <number> | remove <number> | start | stop | status";

/** How a new character begins: the game's own first login, and the starter set the owner chose in its bank. */
function setup() {
    const set = Settings.get("starterSet"), coins = Settings.get("starterCoins");
    const bank = set !== "basic" ? []
        : BASIC.map(entry => [...entry]);
    if (set !== "none" && coins > 0) bank.unshift(["Coins", coins]);
    return { onboarded: false, ...(bank.length ? { bank } : {}) };
}
const newRow = count => ({ script: "living_player", count, persistent: true, location: { ...START }, setup: setup(), prefix: String(Settings.get("namePrefix")).trim().slice(0, 8).trim() || "Living" });
const alike = (a, b) => JSON.stringify([a.setup, a.prefix]) === JSON.stringify([b.setup, b.prefix]);
const total = rows => rows.reduce((sum, row) => sum + row.count, 0);

/** The rows with `count` more: rows already there keep their setup and names (a change starts their characters again), so only their number grows. */
function grown(rows, count) {
    const out = rows.map(row => ({ ...row }));
    const like = newRow(0);
    for (const row of out) if (count > 0 && alike(row, like)) { const more = Math.min(count, ROW - row.count); row.count += more; count -= more; }
    while (count > 0 && out.length < ROWS) { const more = Math.min(count, ROW); out.push(newRow(more)); count -= more; }
    return out;
}
/** The rows with `count` fewer, the newest first. */
function shrunk(rows, count) {
    const out = rows.map(row => ({ ...row }));
    for (let i = out.length - 1; i >= 0 && count > 0; i--) { const less = Math.min(count, out[i].count); out[i].count -= less; count -= less; }
    return out.filter(row => row.count > 0);
}

// Whether a character was told this server has no Quest Helper: the server says it only to a player who asks.
let guideOff = false;
/** Notes what a character's Quest Helper answered, and hands the answer on. */
function noteGuide(answer) {
    if (answer?.success) guideOff = false;
    else if (/isn't enabled on this world/i.test(answer?.message ?? "")) guideOff = true;
    return answer;
}

const DESCRIPTION = "This server's Living Players. Made and changed by ::living.";
const REFUSED = `The saved bot plan "${ID}" is not one ::living can change: it runs something else, or has rows ::living does not make. Nothing was changed. Rename or delete it in ::bots, or change it there.`;
/** Is it a plan of saved characters of this script and nothing else, each row with a plain number of them? */
const ours = p => ["saved", "edited", "default"].includes(p.source) && p.rows.length > 0 && p.rows.every(row => row.script === "living_player" && row.persistent === true && Number.isInteger(row.count) && !row.players && !row.rows && !row.near);

function register(api) {
    // The Bots plugin answers at once. No result and no error: nobody listened.
    const ask = (action, args = {}) => {
        const event = { action, ...args };
        api.emitCustomEvent("bots:control", event);
        if (event.error) throw new Error(event.error);
        if (event.result === undefined) throw new Error("The Bots plugin does not answer, so nothing was changed. Is it switched on?");
        return event.result;
    };
    /** The saved plan, or null when there is none. Throws when a plan of that name is not ours, so nothing is done to it. */
    const plan = () => {
        const p = ask("plans").find(({ id }) => id === ID) ?? null;
        if (p && !ours(p)) throw new Error(REFUSED);
        return p;
    };
    const rowsOf = p => p?.rows ?? [], running = p => Boolean(p?.deployed || p?.instances?.length);
    const problems = list => (list.length ? " Not all could: " + [...new Set(list)].slice(0, 3).join("; ") + "." : "");
    const start = () => ask("plan-deploy", { id: ID, trigger: "now", source: "living-player" });
    const grow = (p, rows) => {
        if (!p) ask("plan-save", { plan: { id: ID, name: "Living Players", category: "world", description: DESCRIPTION, rows } });
        // The plan's other fields, and every row's own, stay as they are.
        else {
            const { runs = [] } = ask("plan-update", { id: ID, changes: { rows }, applyToRuns: running(p) });
            if (running(p)) return { bots: runs.flatMap(run => run.added ?? []), problems: runs.flatMap(run => run.problems ?? []) };
        }
        return start();
    };

    const number = word => { const n = Number(word); if (!/^\d+$/.test(word ?? "") || n < 1) throw new Error(USAGE); return n; };
    const absent = () => (guideOff ? ["Quest Helper, for quests (see the plugin's guide)"] : []);
    const missing = () => { const list = absent(); return list.length ? " Missing: " + list.join(", ") + "." : ""; };
    const words = {
        add(word) {
            const wanted = number(word), p = plan(), rows = rowsOf(p), most = Math.min(Settings.get("maxCharacters"), ROW * ROWS);
            // An untouched template is a suggestion until the owner starts or edits it.
            const before = p?.source === "default" && !running(p) ? [] : rows;
            const after = grown(before, Math.min(wanted, Math.max(0, most - total(before)))), added = total(after) - total(before);
            if (p?.rows[0]?.params) for (const row of after) row.params ??= { ...p.rows[0].params };
            if (!added) return `There are ${total(rows)} already, the most this server allows (Most characters at once, in the server panel).`;
            const done = grow(p, after);
            return `${added} added: ${total(after)} characters. ${done.bots.length} logged in now.${problems(done.problems ?? [])}${missing()}`;
        },
        remove(word) {
            const less = number(word), p = plan(), rows = rowsOf(p), after = shrunk(rows, less);
            if (!p) return "There are no characters yet. " + USAGE;
            // A plan has at least one row: with nobody left it goes (which logs its characters out first), so nothing can start it.
            if (!after.length) ask("plan-delete", { id: ID });
            else ask("plan-update", { id: ID, changes: { rows: after }, applyToRuns: running(p) });
            return `${total(rows) - total(after)} taken away: ${total(after)} characters left.`;
        },
        start() {
            const p = plan(), rows = rowsOf(p);
            if (!p) return "There are no characters yet. " + USAGE;
            if (running(p)) return `${total(rows)} characters are running already.`;
            const most = Settings.get("maxCharacters");
            if (total(rows) > most) return `Nobody was started: ${total(rows)} characters are saved and this server allows ${most}. Take some away (::living remove ${total(rows) - most}) or raise Most characters at once in the server panel.`;
            const done = start();
            return `${done.bots.length} of ${total(rows)} characters logged in.${problems(done.problems ?? [])}${missing()}`;
        },
        stop() { return plan() ? `${ask("plan-stop", { id: ID }).removed.length} characters logged out. They are kept: ::living start brings them back.` : "There are no characters yet. " + USAGE; },
        status() {
            const p = plan(), rows = rowsOf(p);
            return (p ? `${total(rows)} characters, ${running(p) ? "running" : "stopped"}. ${Settings.online()} playing now.` : "There are no characters yet. " + USAGE) + missing();
        },
    };
    const say = ([word = "status", count]) => { try { return Object.hasOwn(words, word) ? words[word](count) : USAGE; } catch (error) { return error.message; } };
    api.registerCommand?.("living", ({ player, parts = [] }) => { player.sendMessage(say(parts.slice(1)).slice(0, 240)); }, api.core?.PlayerRights?.ADMINISTRATOR, "Living Players: " + USAGE);

    // For the client's panel (Window): the same words, and the same state in figures.
    const state = () => {
        let p = null, trouble = [];
        try { p = plan(); } catch (error) { trouble = [error.message]; }
        return { total: total(rowsOf(p)), running: running(p), playing: Settings.online(), most: Settings.get("maxCharacters"), missing: [...trouble, ...absent()] };
    };
    return { say, state };
}

module.exports = { ID, USAGE, setup, grown, shrunk, noteGuide, register };
