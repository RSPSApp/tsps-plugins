import type { NPC } from "@runelite/api/Client";
import type { NpcRef } from "@runelite/api/events";
import { SlayerArea, SlayerTask, SlayerTaskSublist } from "@runelite/api/gameval/DBTableID";
import * as VarbitID from "@runelite/api/gameval/VarbitID";
import * as VarPlayerID from "@runelite/api/gameval/VarPlayerID";
import { ConfigManager } from "@runelite/client/config/ConfigManager";
import { Plugin, type PluginDescriptor } from "@runelite/client/plugins/Plugin";
import { CLIENT_TOKEN, inject } from "@runelite/client/plugins/PluginInjector";
import { ClientImpl } from "../../../runelite/impl/ClientImpl";
import type { NpcOutline, WidgetOverlay } from "../ClientPluginManager";
import type { OsrsClient } from "../../OsrsClient";
import { AssistantPanelOverlay } from "../skillassistants/AssistantPanelOverlay";
import type { SlayerPluginService } from "./SlayerPluginService";
import { SlayerTrackerConfig } from "./SlayerTrackerConfig";
import { BOSS_NPCS, TASK_NPCS } from "./slayerTargets";

const SLAYER_BOSS_TASK = 98;
const NPC_SLAYER_TASK_PARAM = 50;
/** The modifier that changes how many a task is for. */
const QUANTITY_MODIFIER = 2;
/** What a target has one of: zygomites are picked as fungi, and krakens disturbed as whirlpools. */
const FIGHT_OPTIONS = ["Attack", "Pick", "Disturb"];
const ORANGE = 0xff981f;

type SlayerSnapshot = {
    count: number;
    originalCount: number;
    target: number;
    name: string | null;
    points: number;
    standardStreak: number;
    wildernessStreak: number;
};

/** Task counter, points, streaks, and visible task-target highlights from Slayer varps. */
export class SlayerTrackerPlugin extends Plugin implements SlayerPluginService {
    static descriptor: PluginDescriptor = {
        name: "Slayer Tracker",
        description: "Show the current Slayer task, remaining kills, points, and task streaks.",
        tags: ["slayer", "combat", "overlay", "npc highlight"],
        enabledByDefault: false,
        configKey: "slayertrackerplugin",
    };

    static config = SlayerTrackerConfig;

    private readonly client: OsrsClient;
    private readonly runeLite: ClientImpl;
    private readonly config = inject(ConfigManager).getConfig(SlayerTrackerConfig);
    private snapshot: SlayerSnapshot = {
        count: 0,
        originalCount: 0,
        target: 0,
        name: null,
        points: 0,
        standardStreak: 0,
        wildernessStreak: 0,
    };
    private targetNpcs: NPC[] = [];
    readonly widgetOverlay: WidgetOverlay;

    constructor(client?: OsrsClient) {
        super();
        this.client = client ?? inject<OsrsClient>(CLIENT_TOKEN);
        this.runeLite = new ClientImpl(this.client);
        this.widgetOverlay = new AssistantPanelOverlay(
            "SlayerTrackerOverlay",
            "BOTTOM_LEFT",
            "Slayer tracker",
            () => this.rows(),
        );
    }

    protected async startUp(): Promise<void> {
        this.refresh();
    }

    protected async shutDown(): Promise<void> {
        this.targetNpcs = [];
        this.snapshot = { count: 0, originalCount: 0, target: 0, name: null, points: 0, standardStreak: 0, wildernessStreak: 0 };
    }

    onGameTick(): void {
        this.refresh();
    }

    npcOutlines(): NpcOutline[] {
        if (!this.isStarted() || !this.config.highlightTargets() || this.snapshot.count <= 0) return [];
        return this.targetNpcs.map((npc) => ({
            ecsId: (npc as NpcRef).ecsId,
            serverId: npc.getIndex(),
            color: ORANGE,
            alpha: 0.82,
            width: 2,
        }));
    }

    private refresh(): void {
        const vars = this.client.varManager;
        if (!vars) return;
        if (!this.client.isLoggedIn()) {
            this.targetNpcs = [];
            this.snapshot = { count: 0, originalCount: 0, target: 0, name: null, points: 0, standardStreak: 0, wildernessStreak: 0 };
            return;
        }
        this.snapshot = {
            count: Math.max(0, vars.getVarp(VarPlayerID.SLAYER_COUNT) | 0),
            originalCount: this.getInitialAmount(),
            target: vars.getVarp(VarPlayerID.SLAYER_TARGET) | 0,
            name: this.getTask(),
            points: Math.max(0, vars.getVarbit(VarbitID.SLAYER_POINTS) | 0),
            standardStreak: Math.max(0, vars.getVarbit(VarbitID.SLAYER_TASKS_COMPLETED) | 0),
            wildernessStreak: Math.max(0, vars.getVarbit(VarbitID.SLAYER_WILDERNESS_TASKS_COMPLETED) | 0),
        };
        this.targetNpcs = this.config.highlightTargets() ? this.getTargets() : [];
    }

    // ------------------------------------------------------------------ SlayerPluginService

    // Read from the game each time, so it never matters which plugin hears of a change first.

    getTargets(): NPC[] {
        if (!this.isStarted() || this.getRemainingAmount() <= 0) return [];
        const task = this.runeLite.getVarpValue(VarPlayerID.SLAYER_TARGET);
        if (task <= 0) return [];
        const listed = task === SLAYER_BOSS_TASK
            ? BOSS_NPCS[this.runeLite.getVarbitValue(VarbitID.SLAYER_TARGET_BOSSID)]
            : TASK_NPCS[task];
        return this.runeLite.getNpcs().filter((npc) => {
            const type = npc.getTransformedComposition();
            if (!type?.getActions().some((action) => FIGHT_OPTIONS.includes(action ?? ""))) return false;
            return listed?.includes(type.getName()) || listed?.includes(type.getId())
                || type.getIntValue(NPC_SLAYER_TASK_PARAM) === task
                // The form it takes for the player, such as a zygomite's fungi, doesn't always say so itself.
                || this.client.npcTypeLoader.load((npc as NpcRef).id)?.params?.get(NPC_SLAYER_TASK_PARAM) === task;
        });
    }

    getTask(): string | null {
        if (this.getRemainingAmount() <= 0) return null;
        const task = this.runeLite.getVarpValue(VarPlayerID.SLAYER_TARGET);
        if (task !== SLAYER_BOSS_TASK) return this.taskName(this.row(SlayerTask.ID, SlayerTask.COL_ID, task));
        const boss = this.row(SlayerTaskSublist.ID, SlayerTaskSublist.COL_TASK_SUBTABLE_ID, this.runeLite.getVarbitValue(VarbitID.SLAYER_TARGET_BOSSID));
        return boss === undefined ? null : this.taskName(Number(this.runeLite.getDBTableField(boss, SlayerTaskSublist.COL_TASK, 0)[0]));
    }

    getTaskLocation(): string | null {
        const area = this.runeLite.getVarpValue(VarPlayerID.SLAYER_AREA);
        if (this.getRemainingAmount() <= 0) return null;
        const row = this.row(SlayerArea.ID, SlayerArea.COL_AREA_ID, area);
        return row === undefined ? null : String(this.runeLite.getDBTableField(row, SlayerArea.COL_AREA_NAME_IN_HELPER, 0)[0] ?? "") || null;
    }

    getInitialAmount(): number {
        if (this.getRemainingAmount() <= 0) return 0;
        const amount = this.runeLite.getVarpValue(VarPlayerID.SLAYER_COUNT_ORIGINAL);
        if (this.runeLite.getVarbitValue(VarbitID.SLAYER_MODIFIER_ID) !== QUANTITY_MODIFIER) return amount;
        const change = this.runeLite.getVarbitValue(VarbitID.SLAYER_MODIFIER_VALUE);
        return amount + (this.runeLite.getVarbitValue(VarbitID.SLAYER_MODIFIER_NEGATIVE) === 1 ? -change : change);
    }

    getRemainingAmount(): number {
        return this.client.isLoggedIn() ? Math.max(0, this.runeLite.getVarpValue(VarPlayerID.SLAYER_COUNT)) : 0;
    }

    private row(table: number, column: number, value: number): number | undefined {
        return this.runeLite.getDBRowsByValue(table, column, 0, value)[0];
    }

    private taskName(row: number | undefined): string | null {
        if (row === undefined) return null;
        return String(this.runeLite.getDBTableField(row, SlayerTask.COL_NAME_UPPERCASE, 0)[0] ?? "").trim() || null;
    }

    private rows(): string[] {
        if (!this.isStarted() || !this.client.isLoggedIn()) return [];
        const { count, originalCount, target, name, points, standardStreak, wildernessStreak } = this.snapshot;
        const rows: string[] = [];
        if (count > 0 && target > 0) {
            rows.push(`${name ?? `Task #${target}`}: ${count.toLocaleString()} remaining`);
            if (originalCount > count) rows.push(`Completed this task: ${(originalCount - count).toLocaleString()}`);
        } else {
            rows.push("No active task");
        }
        if (this.config.showPoints()) rows.push(`Points: ${points.toLocaleString()}`);
        if (this.config.showStreak()) {
            rows.push(`Task streak: ${standardStreak.toLocaleString()}`);
            rows.push(`Wilderness streak: ${wildernessStreak.toLocaleString()}`);
        }
        return rows;
    }
}
