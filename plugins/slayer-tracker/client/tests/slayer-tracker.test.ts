import assert from "node:assert/strict";
import { test } from "node:test";
import * as VarPlayerID from "@runelite/api/gameval/VarPlayerID";
import * as VarbitID from "@runelite/api/gameval/VarbitID";
import { inject } from "@runelite/client/plugins/PluginInjector";
import { ConfigManager } from "@runelite/client/config/ConfigManager";
import { NpcEcs } from "../game/ecs/NpcEcs";
import { SlayerTrackerConfig } from "../game/plugins/slayertracker/SlayerTrackerConfig";
import { SlayerTrackerPlugin } from "../game/plugins/slayertracker/SlayerTrackerPlugin";
import { BOSS_NPCS, TASK_NPCS } from "../game/plugins/slayertracker/slayerTargets";
import { CacheSystem } from "../rs/cache/CacheSystem";
import { getCacheLoaderFactory } from "../rs/cache/loader/CacheLoaderFactory";
import { DbRepository } from "../rs/config/db/DbRepository";
import { loadCache, loadCacheInfos, loadCacheList } from "../scripts/cache/load-util";

// The player's Slayer task, for the panel, the outlines and other plugins.

const KRAKEN = 1, WHIRLPOOL = 2, CROW = 3, CAVE_KRAKEN = 4, PET = 5, ZYGOMITE = 6, FUNGI = 7, FEVER_SPIDER = 8, SPIDER = 9;
const param = (task: number) => ({ params: new Map([[50, task]]) });
const types: Record<number, any> = {
    [KRAKEN]: { name: "Kraken", actions: ["Attack"], ...param(92) },
    [WHIRLPOOL]: { name: "Whirlpool", actions: ["Disturb"], ...param(92) },
    [CROW]: { name: "Crow", actions: [], ...param(5) },
    [CAVE_KRAKEN]: { name: "Cave kraken", actions: [null, "Attack"], ...param(92) },
    [PET]: { name: "Kraken", actions: ["Talk-to", "Pick-up"] },
    [ZYGOMITE]: { name: "null", actions: [], transforms: [FUNGI], transform: () => types[FUNGI], ...param(74) },
    [FUNGI]: { name: "Ancient Fungi", actions: ["Pick"] },
    [FEVER_SPIDER]: { name: "Fever spider", actions: ["Attack"], ...param(4) },
    [SPIDER]: { name: "Spider", actions: ["Attack"], ...param(4) },
};
for (const [id, type] of Object.entries(types)) Object.assign(type, { id: Number(id), size: 1 });

const row = (id: number, columns: Record<number, number | string>) => ({
    id, getColumn: (column: number) => (column in columns ? { types: [0], values: [columns[column]] } : undefined),
});
const TABLES: Record<number, any[]> = {
    113: [row(10, { 0: 92, 10: "Cave kraken" }), row(11, { 0: -1, 10: "The Cave Kraken boss" }), row(12, { 0: 5, 10: "Birds" })],
    115: [row(20, { 0: 3, 3: "Kraken Cove" })],
    116: [row(30, { 1: 18, 4: 11 })],
};
for (const [table, rows] of Object.entries(TABLES)) for (const each of rows) each.tableId = Number(table);

async function setUp(started = true) {
    const npcEcs = new NpcEcs(32), varps = new Map<number, number>(), varbits = new Map<number, number>();
    const all = Object.values(TABLES).flat();
    const client: any = {
        loggedIn: true,
        npcEcs,
        npcTypeLoader: { load: (id: number) => types[id] },
        varManager: { getVarp: (id: number) => varps.get(id) ?? 0, getVarbit: (id: number) => varbits.get(id) ?? 0 },
        isLoggedIn: () => client.loggedIn,
        cs2Vm: { context: { dbRepository: {
            getRows: (table: number) => TABLES[table] ?? [], getRowById: (id: number) => all.find((each) => each.id === id), getTables: () => new Map(),
        } } },
    };
    const indexes = Object.keys(types).map(Number);
    for (const id of indexes) npcEcs.setServerMapping(npcEcs.createNpc(50, 50, id, 1, 64, 64, 0, 0, 3200, 3200), id);
    inject(ConfigManager).setConfigValue(SlayerTrackerConfig, "highlightTargets", true);
    const plugin = new SlayerTrackerPlugin(client);
    if (started) await plugin.start();
    /** A task, as the server sends it. */
    const task = (target: number, count: number, more: { original?: number; area?: number; boss?: number; modifier?: [number, number, number] } = {}) => {
        const [id, value, negative] = more.modifier ?? [0, 0, 0];
        for (const [varp, held] of [[VarPlayerID.SLAYER_TARGET, target], [VarPlayerID.SLAYER_COUNT, count],
            [VarPlayerID.SLAYER_COUNT_ORIGINAL, more.original ?? count], [VarPlayerID.SLAYER_AREA, more.area ?? 0]]) varps.set(varp, held);
        for (const [varbit, held] of [[VarbitID.SLAYER_TARGET_BOSSID, more.boss ?? 0], [VarbitID.SLAYER_MODIFIER_ID, id],
            [VarbitID.SLAYER_MODIFIER_VALUE, value], [VarbitID.SLAYER_MODIFIER_NEGATIVE, negative]]) varbits.set(varbit, held);
    };
    const targets = () => plugin.getTargets().map((npc) => npc.getIndex()).sort();
    const panel = () => { plugin.onGameTick(); return (plugin as any).rows() as string[]; };
    return { plugin, client, task, targets, panel };
}

test("without a task there is nothing to tell", async () => {
    const { plugin, client, task, targets, panel } = await setUp();
    const nothing = () => assert.deepEqual([plugin.getTask(), plugin.getTaskLocation(), plugin.getInitialAmount(), plugin.getRemainingAmount(), targets()], [null, null, 0, 0, []]);
    nothing();
    assert.equal(panel()[0], "No active task");
    task(92, 0, { original: 50, area: 3 });
    nothing();
    task(92, 50, { area: 3 });
    client.loggedIn = false;
    nothing();
});

test("a task's name, place and amounts", async () => {
    const { plugin, task, panel } = await setUp();
    task(92, 30, { original: 100, area: 3 });
    assert.deepEqual([plugin.getTask(), plugin.getTaskLocation(), plugin.getInitialAmount(), plugin.getRemainingAmount()], ["Cave kraken", "Kraken Cove", 100, 30]);
    assert.deepEqual(panel().slice(0, 2), ["Cave kraken: 30 remaining", "Completed this task: 70"]);
    task(92, 30, { original: 100, modifier: [2, 20, 1] });
    assert.deepEqual([plugin.getTaskLocation(), plugin.getInitialAmount()], [null, 80]);
    assert.equal(panel()[1], "Completed this task: 50");
    task(92, 30, { original: 100, modifier: [2, 20, 0] });
    assert.equal(plugin.getInitialAmount(), 120);
    task(92, 30, { original: 100, modifier: [5, 20, 0] });
    assert.equal(plugin.getInitialAmount(), 100, "another kind of modifier");
    task(7, 3);
    assert.deepEqual([plugin.getTask(), panel()[0]], [null, "Task #7: 3 remaining"]);
});

test("a task's monsters are those with its number that can be fought", async () => {
    const { task, targets } = await setUp();
    task(92, 30);
    assert.deepEqual(targets(), [KRAKEN, WHIRLPOOL, CAVE_KRAKEN]);
    task(5, 30);
    assert.deepEqual(targets(), [], "a crow is a bird, but can't be fought");
    task(74, 30);
    assert.deepEqual(targets(), [ZYGOMITE], "its own number is on the form it starts from");
    task(69, 30);
    assert.deepEqual(targets(), [FEVER_SPIDER], "by name: its number is the spiders'");
    task(4, 30);
    assert.deepEqual(targets(), [FEVER_SPIDER, SPIDER]);
});

test("a boss task goes by the boss's name", async () => {
    const { plugin, task, targets, panel } = await setUp();
    task(98, 10, { boss: 18 });
    assert.deepEqual(targets(), [KRAKEN], "not its pet, nor the cave krakens");
    assert.equal(plugin.getTask(), "The Cave Kraken boss");
    assert.equal(panel()[0], "The Cave Kraken boss: 10 remaining");
    task(98, 10, { boss: 99 });
    assert.deepEqual([plugin.getTask(), targets(), panel()[0]], [null, [], "Task #98: 10 remaining"]);
});

test("the outlines are the targets', unless turned off", async () => {
    const { plugin, client, task, targets } = await setUp();
    task(98, 10, { boss: 18 });
    plugin.onGameTick();
    assert.deepEqual(plugin.npcOutlines().map((each) => [each.ecsId, each.serverId]), [[client.npcEcs.getEcsIdForServer(KRAKEN), KRAKEN]]);
    inject(ConfigManager).setConfigValue(SlayerTrackerConfig, "highlightTargets", false);
    plugin.onGameTick();
    assert.deepEqual([plugin.npcOutlines(), targets()], [[], [KRAKEN]], "other plugins still get them");
    await plugin.stop();
    assert.deepEqual([targets(), plugin.getRemainingAmount()], [[], 10], "none while the plugin is off");
});

// --- The installed cache ---------------------------------------------------------------------------

const cacheInfo = (() => { try { return loadCacheList(loadCacheInfos())?.latest; } catch { return undefined; } })();
test("the game's own data has every boss task and every name listed", { skip: !cacheInfo && "no cache installed" }, () => {
    const cache = CacheSystem.fromFiles(cacheInfo!, loadCache(cacheInfo!).files);
    const npcs = getCacheLoaderFactory(cacheInfo!, cache).getNpcTypeLoader(), db = new DbRepository(cache);
    const bosses = db.getRows(116).map((each) => Number(each.getColumn(1)?.values[0]));
    assert.deepEqual(Object.keys(BOSS_NPCS).map(Number).sort(), bosses.sort(), "the sublist's numbers");
    const fought = new Set<string | number>();
    for (let id = 0; id < npcs.getCount(); id++) {
        const type = npcs.load(id);
        if (type?.actions?.some((action) => action === "Attack")) fought.add(type.name).add(id);
    }
    const missing = [...Object.values(BOSS_NPCS), ...Object.values(TASK_NPCS)].flat().filter((name) => !fought.has(name));
    assert.deepEqual(missing, []);
});
