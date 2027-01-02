// Native cache hitmarks (config 32). The charcoal splat uses sprite 4766 and white digits.
const SPLATS = {
  'crushing-blow': 73,
  'critical': 49,
  'execution': 48,
  'bane': 32,
  'bloodwake': 3,
  'follow-up': 76,
  'thorns': 71,
  'brittle': 72,
  'repentance': 51,
  'elemental-fire': 52,
  'elemental-water': 75,
  'elemental-earth': 80,
  'elemental-air': 50,
  'skeleton': 79,
};

// Native spotanims. Keep these on their own actor slot so spell/projectile impacts stay visible.
const GRAPHIC_SLOT = 58;
const GRAPHICS = {
  'sunder': 169,        // Vulnerability impact.
  'bind': 181,          // Bind impact.
  'weaken': 175,        // Curse impact.
  'misfire': 85,        // Spell splash.
  'wards': 321,         // Elysian spirit shield flare.
  'reap': 1542,         // Blood fury pulse.
  'prayer': 437,        // Retribution flare.
  'save-ammo': 177,     // Green spell swirl.
  'save-runes': 167,    // Gold spell swirl.
  'find': 190,          // Low alchemy's golden effect.
};

function graphic(core, actor, cue) {
  const id = GRAPHICS[cue];
  if (id != null) actor.performGraphicInSlot(GRAPHIC_SLOT, new core.Graphic(id));
}

function splat(hit, cue) {
  const id = SPLATS[cue];
  if (id != null) hit.setSplatTypes(id, id);
  return hit;
}

function markWhenLanded(hit, cue) {
  if (cue) hit.onApplied(taken => { if (taken > 0 && hit.getSplatType(true) == null) splat(hit, cue); });
}

function bonusHitsplat(cue, damage) {
  const id = SPLATS[cue];
  return { damage, mine: id, others: id };
}

function addBonus(event, damage, cue) {
  event.damage += damage;
  event.diabloDamageRider = true;
  event.bonusHitsplat = bonusHitsplat(cue, damage);
}

module.exports = { graphic, splat, markWhenLanded, addBonus, bonusHitsplat };
