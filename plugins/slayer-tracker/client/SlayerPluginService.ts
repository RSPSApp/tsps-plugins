import type { NPC } from "@runelite/api/Client";

/**
 * RuneLite's SlayerPluginService: the player's Slayer task, for other plugins. The Slayer Tracker
 * is the service, so get it with `pluginManager.getPlugin(SlayerTrackerPlugin)`.
 */
export interface SlayerPluginService {
    /** The task's monsters in view that can be fought. None while the plugin is off. */
    getTargets(): NPC[];
    /** The task's name, such as "Aberrant spectres", or the boss's for a boss task. Null without a task. */
    getTask(): string | null;
    /** Where the task has to be done, for a master who says so. */
    getTaskLocation(): string | null;
    /** How many the task was for, with what a modifier added or took off. */
    getInitialAmount(): number;
    /** How many are left. */
    getRemainingAmount(): number;
}
