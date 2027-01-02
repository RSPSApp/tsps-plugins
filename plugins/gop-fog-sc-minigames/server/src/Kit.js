"use strict";

// Short ways to do the usual things to a player.

/** One set for each game: `game` is its Game.js, which knows the names of its things. */
module.exports = ({ id, as, core, api }) => {
  const random = (most) => Math.floor(Math.random() * most);
  const any = (list) => list[random(list.length)];
  const between = (low, high) => low + random(high - low + 1);
  const tile = ({ x, y, z = 0 }) => new (core().Location)(x, y, z);
  const at = (player) => { const place = player.getLocation(); return { x: place.getX(), y: place.getY(), z: place.getZ() }; };
  /** Tiles between two places in the way a player walks: the larger of the two differences. */
  const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  const inside = ({ x, y, z }, box) => x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY && (box.plane === undefined || z === box.plane);
  const here = (player) => player?.isRegistered?.() !== false;
  const name = (player) => player.getDisplayName?.() ?? player.getUsername();
  const animate = (mobile, animation) => mobile.performAnimation(new (core().Animation)(id(animation)));
  const graphic = (mobile, spot, height = "LOW", delay = 0) => mobile.performGraphic(core().Graphic.atHeight(id(spot), core().GraphicHeight[height] ?? 0, delay));
  /** A graphic on a tile, for everyone near it. */
  const graphicAt = (place, spot, height = 0) => near(place, 20).forEach((player) => player.getPacketSender().sendGraphic(core().Graphic.atHeight(id(spot), height), tile(place)));
  const near = (place, tiles) => [...core().World.getPlayers()].filter((player) => player && player.getLocation().getZ() === (place.z ?? 0) && distance(at(player), place) <= tiles);
  const level = (player, skill) => player.getSkillManager().getCurrentLevel(core().Skill[skill]);
  const real = (player, skill) => player.getSkillManager().getMaxLevel(core().Skill[skill]);
  const setLevel = (player, skill, value) => player.getSkillManager().setCurrentLevel(core().Skill[skill], value, true);
  const gain = (player, skill, experience) => player.getSkillManager().addExperiences(core().Skill[skill], experience);
  const count = (player, item) => player.getInventory().getAmount(id(item));
  const give = (player, item, amount = 1) => player.getInventory().forceAdd(player, new (core().Item)(id(item), amount));
  const take = (player, item, amount = 1) => player.getInventory().deleteNumber(id(item), amount);
  const fits = (player, item, amount = 1) => player.getInventory().getAddableAmount(new (core().Item)(id(item), amount)) >= amount;
  const worn = (player, slot) => player.getEquipment().getItems()[core().Equipment[slot]];
  /** Takes everything of a list of items off a player, from the pack and from what they wear. */
  function strip(player, items) {
    const gone = new Set(items.map(id));
    let some = false;
    for (const container of [player.getInventory(), player.getEquipment()]) {
      let changed = false;
      container.getItems().forEach((item, slot) => {
        if (!item || !gone.has(item.getId())) return;
        container.setItem(slot, new (core().Item)(-1, 0));
        changed = true;
      });
      if (changed) container.refreshItems();
      some ||= changed;
    }
    refreshWorn(player);
    return some;
  }
  /** What the server does after worn items change. */
  function refreshWorn(player) {
    const { BonusManager, WeaponInterfaceManager, Flag } = core();
    WeaponInterfaceManager.assign(player);
    BonusManager.update(player);
    player.getUpdateFlag().flag(Flag.APPEARANCE);
  }
  function wear(player, slot, item, amount = 1) {
    player.getEquipment().setItem(core().Equipment[slot], new (core().Item)(item === null ? -1 : id(item), item === null ? 0 : amount));
    player.getEquipment().refreshItems();
    refreshWorn(player);
  }
  /** Ends a fight and everything that goes with it, and fills hitpoints, prayer, levels and run energy. */
  function restore(player) {
    const { Skill, PrayerHandler } = core();
    player.getCombat().reset();
    player.getCombat().setUnderAttack?.(null);
    player.getCombat().getHitQueue?.()?.clear?.();
    PrayerHandler.deactivatePrayers?.(player);
    for (const skill of ["ATTACK", "STRENGTH", "DEFENCE", "RANGED", "MAGIC", "PRAYER", "HITPOINTS"]) player.getSkillManager().setCurrentLevel(Skill[skill], player.getSkillManager().getMaxLevel(Skill[skill]), true);
    player.setRunEnergy(100);
    player.getPacketSender().sendRunEnergy?.();
  }
  /** Runs `work` every tick until it returns false. */
  function every(work) {
    const task = new class extends core().Task {
      constructor() { super(1, false); }
      execute() { if (work() === false) this.stop(); }
    }();
    api().getTaskManager().submit(task);
    return task;
  }
  function later(ticks, work) {
    api().getTaskManager().submit(new class extends core().Task {
      constructor() { super(Math.max(1, ticks), false); }
      execute() { this.stop(); work(); }
    }());
  }
  const showAttack = (player, on) => player.getPacketSender().sendPlayerOption(1, on ? "Attack" : "", on);
  /** Administrators, owners and developers. */
  const isAdmin = (player) => player.getRights().getId() >= 2;
  const time = (ticks) => { const seconds = Math.max(0, Math.ceil(ticks * 0.6)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`; };

  return { random, any, between, tile, at, distance, inside, here, name, animate, graphic, graphicAt, near, level, real, setLevel, gain, count, give, take, fits, worn, wear, strip, refreshWorn, restore, every, later, showAttack, isAdmin, time, as, id, core };
};
