const Cues = require('./Cues.DiabloItems');

const SKELETON_ID = 65017;
const SKELETON_SOURCE = 'diablo-items-skeleton';
const SWORD_SWING = 5487;
const DEATH_ANIMATION = 5491;
const MAIDEN_BLOOD_SPLASH = 1579;
const LIFETIME = 8;
const ATTACK_INTERVAL = 3;
const MAX_HIT = 2;
const ATTACK_LIMIT = 2;
const ACTIVE_LIMIT = 12;
const MAX_OWNER_DISTANCE = 12;
const BOSS_LOG_PARAM = 1361;
const groups = new WeakMap();

function define({ CacheDefinitions, NpcIdentifiers }) {
  // Skeleton (79) uses the sword rig. Preserve its shading and recolour small accent faces red.
  CacheDefinitions.registerCustomDefinitions([{
    kind: 'npc',
    id: SKELETON_ID,
    baseId: NpcIdentifiers.SKELETON_10,
    fields: {
      name: 'Risen skeleton',
      actions: [null, null, null, null, null],
      combatLevel: -1,
      drawMapDot: false,
      isInteractable: false,
      isClickable: false,
      recolorFrom: [10304, 10299, 10308, 10295, 10291, 10287, 10279, 5268, 43270],
      recolorTo:   [   17,    12,    22,    15,     9,    10,   929,  935,   921],
    },
  }], SKELETON_SOURCE);
}

function live(player) {
  return player.isRegistered() && player.getHitpoints() > 0 && !player.isDyingReturn();
}

function eligible(core, player, target) {
  if (!target?.isNpc() || player.getPrivateArea() != null || target.getPrivateArea() != null
    || core.Wilderness.isIn(player) || core.Wilderness.isIn(target) || core.CombatPosition.acrossDeck(player, target)
    || target.getOwner() != null || target.isPet()) return false;
  const definition = target.getCurrentDefinition();
  if (!definition?.isAttackable()) return false;
  const isBoss = id => Number.isInteger(core.CacheDefinitions.getNpc(id)?.params?.get(BOSS_LOG_PARAM));
  return !isBoss(target.getId()) && (definition.getId() === target.getId() || !isBoss(definition.getId()));
}

function active(player) {
  return groups.has(player);
}

function engage(player, engagement) {
  for (const state of groups.get(player) ?? []) state.engagement = engagement;
}

function dismiss(core, player, state) {
  state.task.stop();
  const group = groups.get(player);
  if (!group?.delete(state)) return;
  if (!group.size) groups.delete(player);
  const additions = core.World.getAddNPCQueue();
  const pending = additions.indexOf(state.npc);
  if (pending >= 0) additions.splice(pending, 1);
  const removals = core.World.getRemoveNPCQueue();
  if (state.npc.isRegistered() && !removals.includes(state.npc)) removals.push(state.npc);
}

function swing(api, player, state, tick) {
  const { core } = api;
  const { npc, engagement } = state;
  if (!npc.isRegistered()) return;
  const target = engagement?.target;
  const method = engagement?.method;
  if (target !== player.getCombat().getTarget() || !eligible(core, player, target)
    || !target.isRegistered() || target.getHitpoints() <= 0 || target.isUntargetable()
    || core.CombatFactory.canAttackPermission(player, target, false, method) !== core.CanAttackResponse.CAN_ATTACK
    || !core.CombatRange.canReach(player, method, target)) {
    if (npc.getFollowing() !== player) npc.setFollowing(player);
    return;
  }
  const melee = core.CombatFactory.MELEE_COMBAT;
  if (!core.CombatRange.canReach(npc, melee, target)) {
    if (npc.getFollowing() !== target) npc.setFollowing(target);
    return;
  }
  if (tick < state.nextAttack) return;
  state.nextAttack = tick + ATTACK_INTERVAL;
  state.attacks++;
  npc.setFollowing(null);
  npc.getMovementQueue().reset();
  npc.setMobileInteraction(target);
  npc.performAnimation(new core.Animation(SWORD_SWING));

  const event = { player, thrall: npc, target, cancelled: false };
  api.emitCustomEvent('magic:thrall-attack', event);
  if (event.cancelled) return;
  const hit = new core.PendingHit(player, target, melee, {
    derivedDamage: true, origin: 'thrall', damage: core.Misc.randomInclusive(0, MAX_HIT), delay: 1,
  });
  const damage = hit.getHits()[0];
  Cues.markWhenLanded(damage, 'skeleton');
  core.CombatFactory.addPendingHit(hit);
}

function raise(api, player, target, mechanic, engagement) {
  const { core } = api;
  const group = groups.get(player) ?? new Set();
  if (group.size >= ACTIVE_LIMIT || !live(player) || !eligible(core, player, target)) return;
  const skills = player.getSkillManager();
  if (skills.getCurrentLevel(core.Skill.PRAYER) < mechanic.prayerCost) return;
  if (Math.random() * 100 >= mechanic.chance) return;
  const request = { player, refusal: null };
  api.emitCustomEvent('magic:can-resurrect-thrall', request);
  if (request.refusal) return;

  const corpse = target.getLocation().clone();
  const npc = core.NPC.create(SKELETON_ID, corpse);
  npc.setOwner(player);
  npc.setPet(true);
  npc.setUntargetable(true);
  npc.setFollowing(player);
  npc.__skipDefaultRespawn = true;
  player.getPacketSender().sendGlobalGraphic(new core.Graphic(MAIDEN_BLOOD_SPLASH), corpse);
  const tick = core.World.getProcessCycle();
  const state = { npc, engagement, expires: tick + LIFETIME, nextAttack: tick + 2, attacks: 0 };
  state.task = new class extends core.Task {
    constructor() { super(1); }
    execute() {
      const now = core.World.getProcessCycle();
      if (!live(player) || now > state.expires || player.getDueling().inDuel()
        || player.getPrivateArea() != null || core.Wilderness.isIn(player)
        || player.getLocation().getZ() !== npc.getLocation().getZ()
        || core.CombatPosition.edgeDistance(player, npc) > MAX_OWNER_DISTANCE) {
        dismiss(core, player, state);
        return;
      }
      if (state.attacks >= ATTACK_LIMIT || now === state.expires) {
        if (npc.isRegistered()) npc.performAnimation(new core.Animation(DEATH_ANIMATION));
        state.expires = now;
        return;
      }
      swing(api, player, state, now);
    }
  }();
  skills.decreaseCurrentLevel(core.Skill.PRAYER, mechanic.prayerCost, 0);
  group.add(state);
  groups.set(player, group);
  core.World.getAddNPCQueue().push(npc);
  core.TaskManager.submit(state.task);
}

function clear(core, { player }) {
  for (const state of groups.get(player) ?? []) dismiss(core, player, state);
}

function attach(api) {
  api.onServerStartup(define.bind(null, api.core));
  api.onCustomEvent('player:died', clear.bind(null, api.core));
  api.onPlayerLogout(clear.bind(null, api.core));
}

module.exports = { active, attach, engage, raise, eligible };
