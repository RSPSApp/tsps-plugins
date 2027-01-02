"use strict";

// What a character can choose from on this server: the activities with their adapters, the monsters it may fight, the requirements
// it plans by, and the combat style and gear for one.
const Refusal = require("./Refusal.LivingPlayer");
const Fighting = require("./Fighting.LivingPlayer");
const Choices = require("./Choices.LivingPlayer");
const Registry = require("./Registry.LivingPlayer");
const Questing = require("./Questing.LivingPlayer");
const World = require("./World.LivingPlayer");
const { reserve } = require("./Supplies.LivingPlayer");
const Styles = require("./Styles.LivingPlayer");
const Account = require("./Account.LivingPlayer");
const Settings = require("./Settings.LivingPlayer");

// The knowledge package's requirements plus what the game has refused it (Refusal): one function per distinct learned set, so the planner's world is reused.
const reqCache = { sig: null, base: null, fn: null };
const reqWith = (base, learned) => {
    const sig = JSON.stringify(Object.entries(learned ?? {}).map(([k, v]) => [k, v.quests]));
    if (reqCache.sig === sig && reqCache.base === base) return reqCache.fn;
    Object.assign(reqCache, { sig, base, fn: Object.keys(learned ?? {}).length ? k => [...new Set([...(base?.(k) ?? []), ...Refusal.questsFor(learned, k)])] : base });
    return reqCache.fn;
};
// The knowledge package's requirements plus the quests TSPS gates a skill behind (read.skillMethods `quests`: Herblore needs Druidic
// Ritual), so the planner does the quest first instead of learning it from a refusal (seen live: a bot trained combat for
// "herblore 3" with Druidic Ritual started and unfinished). One function per world and knowledge base, so reqWith's cache holds.
const gateCache = new WeakMap();
const withGates = (base, world, catalogue) => {
    if (!world || !catalogue) return base;
    const byBase = gateCache.get(world) ?? gateCache.set(world, new Map()).get(world);
    if (byBase.has(base)) return byBase.get(base);
    const keyOf = new Map(catalogue.filter(e => e.family === "quests").map(e => [String(e.name).toLowerCase(), e.key]));
    const gates = new Map();
    const gateOf = k => {
        const skill = /^skills\/(.+)$/.exec(k)?.[1];
        if (!skill) return [];
        // Only the quests every method needs gate the skill (Druidic Ritual); one recipe's own (Sanfew's Zogre Flesh Eaters, ogre
        // arrows' Big Chompy Bird Hunting) gates that recipe alone, never the whole skill.
        if (!gates.has(skill)) { let qs = []; try { const ms = world.methods(skill) ?? []; qs = (ms[0]?.quests ?? []).filter(q => ms.every(m => (m.quests ?? []).includes(q))); } catch { qs = []; }
            gates.set(skill, [...new Set(qs)].map(q => keyOf.get(String(q).toLowerCase())).filter(Boolean)); }
        return gates.get(skill);
    };
    const fn = k => { const own = base?.(k) ?? [], g = gateOf(k); return g.length ? [...new Set([...own, ...g])] : own; };
    byBase.set(base, fn);
    return fn;
};
// Every attackable monster TSPS spawns (World.attackable), for the chooser and the fight picker; the old six-entry table only when the
// SDK cannot list them (owner, 2026-12-20: "why is it hardcoded?? We want variety").
const fightNames = world => { try { const a = world.attackable?.() ?? []; return a.length ? a.map(name => ({ name })) : Fighting.MONSTERS; } catch { return Fighting.MONSTERS; } };
// The fight candidates: each spawned monster with the catalogue's (osrsreboxed) lowest combat level and its Slayer level, which it must have.
// Kept by world and catalogue: the spawns are the world's, so one world's answer is never another's.
const candidateCache = new WeakMap();
/** How many tiles wide a monster stands (TSPS's own facts); one when they do not say. */
const sizeOf = (world, npc) => world.monsters({ npc: npc.id })[0]?.size ?? 1;
const fightCandidates = (world, catalogue, slayer) => {
    const names = fightNames(world);
    if (names === Fighting.MONSTERS || !Array.isArray(catalogue)) return Fighting.MONSTERS;
    const byCatalogue = candidateCache.get(world) ?? candidateCache.set(world, new WeakMap()).get(world);
    if (!byCatalogue.has(catalogue)) {
        const spawned = new Set(names.map(n => n.name)), by = new Map();
        for (const e of catalogue) {
            if (e?.family !== "monsters" || !Array.isArray(e.combat) || !(e.combat[0] > 0)) continue;
            const key = String(e.name).toLowerCase();
            if (!spawned.has(key)) continue;
            const was = by.get(key);
            if (!was || e.combat[0] < was.level) by.set(key, { name: e.name, level: e.combat[0], slayerLevel: e.slayerLevel ?? 1 });
        }
        byCatalogue.set(catalogue, [...by.values()]);
    }
    return byCatalogue.get(catalogue).filter(m => m.slayerLevel <= (slayer ?? 1));
};
// What it counts as a monster's loot when it is in the bag (to sell or bank): the wiki drops (sdk.data.db.drops) it gets at least one kill
// in fifty, bones first, ten at most. Its own tuning, and no limit on what it picks up: that is Fighting.lootOrder and wantsLoot's.
const lootOfFor = world => name => { const d = (world.drops?.({ npc: name }) ?? []).filter(x => !x.tertiary && (x.rarity == null || x.rarity >= 0.02)).map(x => x.name);
    return [...new Set(["Bones", ...d])].slice(0, 10); };
const adapterCache = new WeakMap();
const adaptersFor = world => { if (!adapterCache.has(world)) adapterCache.set(world, Choices.adapters({ gathering: Registry.activities(Registry.forWorld(world)), quests: Questing.QUESTS, monsters: fightNames(world) })); return adapterCache.get(world); };
// The world as TSPS defines it, through the SDK (World.LivingPlayer.js): one per SDK, so its static answers are read once.
const worlds = new WeakMap();
const worldOf = ({ sdk }) => { if (!worlds.has(sdk)) worlds.set(sdk, World.of(sdk)); return worlds.get(sdk); };
// Whether members content counts for it: the world is a members world (a client rule) and the plan's `members` was not turned off.
const playsMembers = (sdk, params) => params.members !== false && (() => { try { return Boolean(sdk.data.cache.membersWorld()); } catch { return false; } })();
// The account as the client shows it (the account-type varbits) and the build it plays (the plan's parameter, else remembered, else
// the persona's). Restrictions first: the policy is what every activity follows.
/**
 * The combat style it trains and the kit for it (Styles), from what a client knows: its equipment, bag and bank, the game's shops
 * (read.shops), items (sdk.data.db.item) and spells (read.skillMethods, queries.canCast). `{ style, kit, prep }`: `prep` the step that
 * gets the kit ready, null when it is. Prices to choose by are the items' values (sdk.data.db.item); the shop's own price is read when it opens.
 */
function combatStyle({ sdk, world, inv, poss, lv, persona, policy, wielded, failed = () => false, questDone = null }) {
    const count = i => i?.amount ?? i?.count ?? 1;
    const worn = (sdk.client.read.getEquipment?.() ?? []).filter(i => i?.id > 0);
    const KIT = /bow$|bow \(|arrow|dart|knife|thrownaxe|javelin| rune$|staff/i;
    const owned = [...worn.map(i => ({ id: i.id, name: i.name, where: "worn", count: count(i) })), ...inv.map(i => ({ id: i.id, name: i.name, where: "carried", count: count(i) }))];
    for (const [n, c] of poss.banked ?? new Map()) if (c > 0 && KIT.test(n)) { const id = world.itemId(n); if (id) owned.push({ id, name: world.item(id)?.name ?? n, where: "bank", count: c }); }
    const shops = (world.allShops?.() ?? []).filter(s => !s.currency || /^coins?$/i.test(s.currency));
    const stocked = new Map();
    for (const s of shops) for (const i of s.stock ?? []) if (KIT.test(i.name ?? "")) { const e = stocked.get(i.id) ?? { id: i.id, name: i.name, keepers: [] }; e.keepers.push(...(s.keepers ?? []).map(k => k.name)); stocked.set(i.id, e); }
    const value = id => Math.max(1, world.shopValue?.(id) ?? world.item(id)?.value ?? 1);
    // The Exchange too, for runes and arrows no shop it knows stocks (a player buys its chaos runes there): priced at the guide.
    const exchange = policy.routes({ via: "ge" }) && policy.bank !== false;
    const guide = id => { try { const v = sdk.data.db.itemValue?.(id); return v?.guide > 1 ? v.guide : null; } catch { return null; } };
    if (exchange) for (const n of [...["Air", "Water", "Earth", "Fire", "Mind", "Body", "Chaos", "Death", "Nature", "Law", "Cosmic", "Blood", "Soul"].map(r => r + " rune"), ...["Bronze", "Iron", "Steel", "Mithril", "Adamant", "Rune"].map(m => m + " arrow")]) {
        const id = world.itemId(n); const g = id != null && !stocked.has(id) ? guide(id) : null; if (g) stocked.set(id, { id, name: world.item(id)?.name ?? n, keepers: [], ge: g }); }
    const priceOf = e => e.ge ?? value(e.id);
    // Not what it lately failed to buy (no keeper it could reach, or a price it could not pay): the next best kit instead.
    const sold = [...stocked.values()].filter(e => !failed(e.name)).map(e => ({ ...e, price: priceOf(e) }));
    // What it may spend on a kit: its coins above the emergency reserve (Supplies.reserve), as for any other purchase.
    const coins = Math.max(0, (poss.coins?.carried ?? 0) + (poss.coins?.banked ?? 0) - reserve({ persona }).coins);
    const buy = (name, amount) => { const e = [...stocked.values()].find(x => x.name.toLowerCase() === String(name).toLowerCase());
        return e?.keepers.length ? { do: "buy", item: e.name, amount, via: "shop", keepers: [...new Set(e.keepers)], price: value(e.id), forMethod: "combat", why: "buys " + (amount > 1 ? amount + " " : "a ") + e.name.toLowerCase() + " to train combat" }
            : e?.ge ? { do: "buy", item: e.name, amount, via: "ge", implemented: true, price: e.ge, forMethod: "combat", why: "buys " + (amount > 1 ? amount + " " : "a ") + e.name.toLowerCase() + " on the Exchange to train combat" } : null; };
    const has = n => owned.filter(o => o.name.toLowerCase() === n.toLowerCase());
    const ranged = Styles.rangedKit({ owned, sold, item: world.item, canWear: id => world.canWear(lv, id, questDone), coins });
    // To hand (worn or carried), apart from the bank: a banked rune casts nothing until it is taken out.
    const runesHeld = n => has(n).filter(o => o.where !== "bank").reduce((t, o) => t + o.count, 0);
    const runesBanked = n => has(n).filter(o => o.where === "bank").reduce((t, o) => t + o.count, 0);
    const self = (() => { try { return sdk.client.read.self(); } catch { return null; } })();
    const magic = Styles.magicKit({ wields: wielded, book: (() => { try { return sdk.client.read.spellbook?.(sdk.client.read.self()) ?? "normal"; } catch { return "normal"; } })(), spells: world.methods("magic") ?? [], level: lv.magic ?? 1, castable: name => { try { return sdk.client.queries.canCast?.(self, name) === true; } catch { return false; } },
        runes: runesHeld, banked: runesBanked, sold: n => { const e = sold.find(x => x.name.toLowerCase() === n.toLowerCase()); return e ? e.price : null; }, coins, casts: 150 });
    const wieldedId = worn.find(i => i.name === wielded)?.id;
    const current = Styles.styleOf(world.item(wieldedId));
    const style = Styles.choose({ levels: lv, persona, rules: policy, current, can: s => (s === "ranged" ? Boolean(ranged) : s === "magic" ? Boolean(magic) : true) });
    const kit = style === "ranged" ? ranged : style === "magic" ? magic : null;
    const ammoName = kit?.ammo?.name;
    const prep = Styles.prepare({ style, kit, ammo: ammoName ? has(ammoName).filter(o => o.where !== "bank").reduce((t, o) => t + o.count, 0) : 0,
        ammoBanked: ammoName ? has(ammoName).filter(o => o.where === "bank").reduce((t, o) => t + o.count, 0) : 0,
        banked: n => has(n).filter(o => o.where === "bank").reduce((t, o) => t + o.count, 0), carried: n => has(n).filter(o => o.where === "carried").reduce((t, o) => t + o.count, 0), buy, coins, priceOf: n => sold.find(x => x.name.toLowerCase() === String(n).toLowerCase())?.price ?? null });
    return { style, kit, prep, current };
}
function accountOf(sdk, persona, params, life) {
    const varbit = id => { try { return typeof sdk.client.read.getVarbit === "function" ? sdk.client.read.getVarbit(id) : undefined; } catch { return undefined; } };
    const read = Account.readMode(varbit(Account.MODE_VARBIT), varbit(Account.HARDCORE_DEAD_VARBIT) ?? 0, life?.mode);
    const mode = read.mode;
    const build = Account.buildFor(persona, params.build && params.build !== "auto" ? params.build : life?.build);
    return { mode, build, modeConfirmed: read.confirmed, ...(read.why ? { modeWhy: read.why } : {}), policy: Settings.policy(Account.policy({ mode, build, persona }), params),
        change: Account.change(life?.mode, mode, read.confirmed) };
}
// The note after one acted step: what it learned (places, bank, group storage), what it did and how that went (per-activity statistics).
// A quest errand that got it killed (the Cauldron of Thunder's skeletons): the quest now needs the killer's combat level, as a player
// learns "come back stronger" (seen live: a bot, combat 13, died there twice, with food the second time). The planner then
// trains combat first (Progression: requires.combat), and the quest waits (Questing.next skip).
function questCombatAfter(saved, step) {
    // Its own walkthrough's quest, else the catalogue entry a Quest Helper step plays (step.entry).
    const key = Questing.QUESTS[step?.step?.quest]?.key ?? step?.step?.entry ?? null, level = step?.killer?.level;
    if (!step?.died || !key || !(level > 0)) return saved ?? {};
    return { ...(saved ?? {}), [key]: Math.max(saved?.[key] ?? 0, level) };
}
const withQuestCombat = (entry, questCombat = {}) => entry && questCombat[entry.key] > (entry.requires?.combat ?? 0) ? { ...entry, requires: { ...(entry.requires ?? {}), combat: questCombat[entry.key] } } : entry;

module.exports = { withGates, fightCandidates, combatStyle, questCombatAfter, withQuestCombat, accountOf, playsMembers, worldOf, adaptersFor,
    reqWith, lootOfFor, sizeOf };
