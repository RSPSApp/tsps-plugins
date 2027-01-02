# Slayer Tracker

Show the current Slayer task, remaining kills, points, and task streaks. Task monsters in view get an outline, those of boss tasks too.

## For other plugins

`SlayerTrackerPlugin` is RuneLite's `SlayerPluginService`: `getTargets()`, `getTask()`, `getTaskLocation()`, `getInitialAmount()` and `getRemainingAmount()`. Get the plugin with `pluginManager.getPlugin(SlayerTrackerPlugin)`. It has no targets while it is off.

**Different from RuneLite:**

- A target goes by the task number the game gives a monster. RuneLite goes by name.
  - Bosses, and the monsters of a few other tasks, don't have that number. They are listed by name in `slayerTargets.ts`, as the server counts them.
  - A boss task marks the boss's Wilderness Slayer Cave form too, such as Artio for Callisto.
- A kraken's whirlpool is a target too.
