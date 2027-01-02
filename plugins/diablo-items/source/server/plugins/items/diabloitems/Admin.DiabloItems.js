const R = require('./Registry.DiabloItems');
const { modifierLine, mechanicLines, baseSpeedPenalty } = require('./Combat.DiabloItems');
const { chances } = require('./Runtime.DiabloItems');
const { GROUP_ID, MAIN_MODAL, FRAME_SCRIPT, C, P, uid, INVENTORY_SLOTS, VISIBLE_ROWS, TABS, ROLLS, DETAIL, buildInterface, previewOptions,
  inventoryComponents, rowComponents, tabComponents, quickComponents, buttons } = require('./Layout.DiabloItems');

const sessions = new WeakMap();
const names = { normal: 'Normal', magic: 'Magic', rare: 'Rare', unique: 'Unique', set: 'Set' };
const tiers = {
  Standard: R.COLORS.magic,
  Greater: R.COLORS.rare,
  Exceptional: R.COLORS.unique,
};
const column = R.colored;
const rgb15 = color => ((color >>> 19) & 31) << 10 | ((color >>> 11) & 31) << 5 | ((color >>> 3) & 31);
let detailAdvances;

function detailHeight(core, lines) {
  if (!detailAdvances && core.CachePipeline.isInitialized()) {
    const fonts = core.CacheIndexDat2.fromStore(13, core.CachePipeline.getStore());
    detailAdvances = fonts.getFile(DETAIL.font, 0)?.data;
  }
  let lineCount = 0;
  for (const line of lines) {
    lineCount++;
    let width = 0;
    for (const word of line.replace(/<[^>]*>/g, '').split(/ +/).filter(Boolean)) {
      const wordWidth = Array.from(word).reduce((sum, char) => sum + (detailAdvances?.[char.charCodeAt(0)] ?? 12), 0);
      const gap = width ? detailAdvances?.[32] ?? 4 : 0;
      if (width && width + gap + wordWidth > DETAIL.width - 1) {
        lineCount++;
        width = wordWidth;
      } else {
        width += gap + wordWidth;
      }
    }
  }
  return Math.max(DETAIL.height, lineCount * DETAIL.lineHeight + 4);
}

function eligible(item) {
  return item?.getId() > 0 && item.getAmount() === 1 && !item.isPresetItem?.() && !!R.familyOf(item);
}

function selected(player, state) {
  const item = player.getInventory().getItems()[state.slot];
  return eligible(item) && item === state.item && item.getId() === state.itemId ? item : null;
}

function categoryLabel(variant) {
  const category = variant?.category ?? 'normal';
  return column(R.COLORS[category], names[category]);
}

function effectTerms(effects) {
  return effects.flatMap(effect => {
    const text = R.effectText(effect);
    const label = R.STATS[effect.stat].label;
    return text.includes(label) ? [text] : [text, label];
  });
}

function choices(item, mode, variant, core) {
  if (!item) return [];
  if (mode === 'set') {
    return R.setPieces(item, core).map(({ id, set, piece }) => ({
      key: id, name: set.name, short: piece.name + ' / ' + set.pieces.length + ' pieces',
      tier: R.powerTier(set).label,
      terms: [set.style, ...effectTerms(piece.effects ?? []),
        ...set.bonuses.flatMap(bonus => [bonus.mechanic?.summary, ...effectTerms(bonus.effects)])]
        .filter(Boolean).join(' '),
      equipped: variant?.setPiece?.setId === set.id && variant.setPiece.pieceId === piece.id,
      options: { category: 'set', setPieceId: id },
    })).sort((a, b) => a.name.localeCompare(b.name));
  }
  const isAffix = mode === 'prefix' || mode === 'suffix';
  const retained = mode === 'prefix' ? 'suffix' : 'prefix';
  const definitions = isAffix ? R.pool(R.familyOf(item, core), mode).filter(definition =>
    R.compatible(definition, item, core) && R.canPairAffixes(definition.id, variant?.[retained]?.id))
    : R.uniqueChoices(item, core);
  const rows = definitions.map(definition => ({
    key: definition.id, name: definition.name,
    short: definition.mechanic?.summary ?? R.effectText(definition.effects[0]),
    tier: R.powerTier(definition).label,
    curse: isAffix && R.isCurse(definition),
    terms: [...effectTerms(definition.effects), ...(definition.mechanic?.lines ?? []),
      ...(definition.mechanic?.drawbacks ?? [])].join(' ').replace(/<[^>]*>/g, ''),
    equipped: variant?.[mode]?.id === definition.id,
    options: isAffix ? { [mode]: definition.id }
      : { category: 'unique', uniqueId: definition.id },
    retained: isAffix ? retained : undefined,
  })).sort((a, b) => a.name.localeCompare(b.name));
  if (isAffix && variant?.[mode]) {
    rows.unshift({
      key: 'remove', name: 'Remove ' + mode, short: variant[retained] ? 'Keep the other modifier' : 'Return to Normal',
      options: { [mode]: null }, retained,
    });
  }
  return rows;
}

function sendRows(core, player, state, item, variant, reset = false) {
  const sender = player.getPacketSender();
  const mode = TABS[state.tab];
  const next = choices(item, mode.key, variant, core);
  const previousIds = reset ? new Map() : new Map(state.choices.map(choice => [choice.key, choice.id]));
  state.choices = next.map(choice => {
    const id = previousIds.get(choice.key) ?? (state.nextRowId = state.nextRowId % 32767 + 1);
    return { ...choice, id };
  });
  sender.sendString(JSON.stringify(state.choices.map(choice => ({
    id: choice.id, name: choice.name, terms: [choice.short, choice.terms, choice.tier, choice.curse && 'Curse'].filter(Boolean).join(' '),
    panel: {
      title: column(choice.curse ? R.CURSE_COLOR
        : state.preview?.rowId === choice.id ? P.gold : choice.equipped ? 0x9ee5a1 : P.text, choice.name),
      primary: column(P.muted, choice.short),
      tier: choice.tier ? column(choice.curse ? R.CURSE_COLOR : tiers[choice.tier], choice.tier) : '',
    },
  }))), uid(C.DATA));
  const tabs = TABS.map((_, i) => i === state.tab ? state.choices.map(choice => choice.id) : []);
  sender.sendString(JSON.stringify(reset ? { active: state.tab, tabs } : { tabs }), uid(C.TABS));
  if (reset) {
    player.getFrameUpdater().clear(uid(C.SEARCH));
    sender.sendString('', uid(C.SEARCH));
  }
  const empty = item && mode.key === 'set' && !R.setStyles(item, core).length
    ? 'No combat style for sets.'
    : item ? 'No compatible ' + mode.label.toLowerCase() + '.' : '';
  sender.sendInterfaceDisplayState(uid(C.EMPTY), state.choices.length > 0)
    .sendInterfaceDisplayState(uid(C.SCROLL), state.choices.length <= VISIBLE_ROWS)
    .sendInterfaceDisplayState(uid(C.STATUS), !state.choices.length)
    .sendString(empty, uid(C.EMPTY));
}

function snapshot(item) {
  return {
    id: item.getId(),
    variant: item.getMetaValue(R.VARIANT_ATTRIBUTE),
    origin: item.getMetaValue(R.ORIGIN_ATTRIBUTE),
  };
}

function sameSnapshot(item, saved) {
  return JSON.stringify(snapshot(item)) === JSON.stringify(saved);
}

function restore(item, saved) {
  item.setMetaValue(R.VARIANT_ATTRIBUTE, saved.variant);
  item.setMetaValue(R.ORIGIN_ATTRIBUTE, saved.origin);
}

function setLines(variant) {
  const definition = R.SETS.get(variant.setPiece.setId);
  const lines = [column(R.COLORS.set, definition.name), ...R.effectsOf(variant).map(modifierLine)];
  for (const bonus of definition.bonuses) {
    lines.push(column(P.gold, bonus.pieces + ' pieces'), ...bonus.effects.map(modifierLine), ...mechanicLines(bonus.mechanic));
  }
  lines.push('', column(P.gold, 'Set pieces'));
  for (const piece of definition.pieces) {
    const color = piece.id === variant.setPiece.pieceId ? R.COLORS.set : P.muted;
    lines.push(column(color, piece.name + ' (' + R.SLOT_LABELS[piece.slot] + ')'));
  }
  return lines;
}

function itemLines(variant, item, core) {
  if (!variant) return [column(P.muted, 'No modifiers')];
  if (variant.setPiece) return setLines(variant);
  const color = R.COLORS[variant.category];
  const lines = [];
  for (const type of ['prefix', 'suffix', 'unique']) {
    const rolled = variant[type];
    if (!rolled) continue;
    const definition = (type === 'unique' ? R.UNIQUES : R.AFFIXES).get(rolled.id);
    lines.push(type === 'unique' ? column(color, definition.name) : R.affixTitle(rolled, variant.category),
      ...rolled.rolls.map((value, i) => modifierLine({ stat: definition.effects[i].stat, value })), ...mechanicLines(definition.mechanic));
  }
  lines.push(...baseSpeedPenalty(item, variant, core));
  return lines;
}

function differences(before, after) {
  const values = new Map();
  for (const [variant, direction] of [[before, -1], [after, 1]]) {
    for (const { stat, value } of variant ? R.effectsOf(variant) : []) {
      values.set(stat, (values.get(stat) ?? 0) + value * direction);
    }
  }
  return [...values].filter(([, value]) => value !== 0).map(([stat, value]) => modifierLine({ stat, value }));
}

function sendInventory(api, player, item) {
  const sender = player.getPacketSender();
  const inventory = player.getInventory().getItems();
  for (let slot = 0; slot < INVENTORY_SLOTS; slot++) {
    const entry = inventory[slot];
    const shown = eligible(entry);
    const dimmed = !shown && entry?.getId() > 0 && entry.getAmount() > 0;
    const variant = shown ? R.read(entry, api.core) : null;
    sender.sendInterfaceDisplayState(uid(C.ICON + slot), !shown)
      .sendInterfaceDisplayState(uid(C.SLOT_BORDER + slot), item !== entry)
      .sendInterfaceDisplayState(uid(C.INELIGIBLE_ICON + slot), !dimmed)
      .sendInterfaceDisplayState(uid(C.RARITY_MARK + slot), !variant);
    if (shown) {
      sender.sendItemOnInterface(uid(C.ICON + slot), entry.getId(), 0, 1)
        .sendInterfaceActions(uid(C.ICON + slot), ['Select ' + entry.getDefinition().getName()]);
    }
    if (dimmed) sender.sendItemOnInterface(uid(C.INELIGIBLE_ICON + slot), entry.getId(), 0, 1);
    if (variant) sender.sendInterfaceColour(uid(C.RARITY_MARK + slot), rgb15(R.COLORS[variant.category]));
  }
}

function control(sender, component, label, enabled, color, actions = [label]) {
  sender.sendInterfaceColour(uid(component), rgb15(enabled ? color : P.dim));
  sender.sendInterfaceActions(uid(component), enabled ? actions : []);
}

function refresh(api, player, state, { reset = false, inventory = false } = {}) {
  const sender = player.getPacketSender();
  const item = selected(player, state);
  const variant = item ? R.read(item, api.core) : null;
  const preview = item ? state.preview : null;
  if (inventory) sendInventory(api, player, item);
  sendRows(api.core, player, state, item, variant, reset);
  sender.sendInterfaceDisplayState(uid(C.ITEM), !item);
  if (item) sender.sendItemOnInterface(uid(C.ITEM), item.getId(), 0, 1);
  const emptyTitle = player.getInventory().getItems().some(eligible) ? 'Select equipment' : 'No eligible equipment';
  const itemName = item?.getDefinition().getName() ?? emptyTitle;
  sender.sendString(itemName, uid(C.ITEM_NAME))
    .sendString(item ? categoryLabel(variant) : '', uid(C.RARITY))
    .sendString(preview ? 'Preview: ' + categoryLabel(preview.after.variant) : item ? 'Current modifiers' : '', uid(C.DETAILS_LABEL));

  let lines = item ? itemLines(variant, item, api.core) : [];
  if (preview) {
    const updated = preview.after.variant;
    const changes = differences(variant, updated);
    lines = itemLines(updated, item, api.core);
    if (variant && changes.length && !updated?.setPiece) lines.push('', column(P.gold, 'Change from current'), ...changes);
    if (variant) lines.push('', column(P.gold, 'Current modifiers'), ...itemLines(variant, item, api.core));
  }
  const height = detailHeight(api.core, lines);
  sender.sendString(lines.join('<br>'), uid(C.DETAILS))
    .sendString(String(height), uid(C.DETAIL_HEIGHT))
    .sendInterfaceDisplayState(uid(C.DETAIL_SCROLL), height <= DETAIL.height)
    .sendString(state.feedback, uid(C.FEEDBACK));

  control(sender, C.APPLY, 'Apply', !!preview, P.gold);
  control(sender, C.DISCARD, 'Discard', !!preview, P.text);
  control(sender, C.UNDO, 'Undo', !!item && !!state.undo.get(item), P.text);
  control(sender, C.CLEAR, 'Clear all', !!variant, P.text, ['Preview clearing all modifiers']);
  ROLLS.forEach(({ key, label }, i) => {
    const possible = item && (key === 'set' ? R.setPieces(item, api.core).length : key === 'unique'
      ? R.uniqueChoices(item, api.core).length : true);
    control(sender, C.QUICK + i, label, !!possible, R.COLORS[key] ?? P.gold,
      ['Preview ' + (key === 'random' ? 'loot roll' : label + ' roll'), ...(key === 'set' ? [] : previewOptions)]);
  });
}

function select(api, player, state, slot, feedback = '') {
  const entry = player.getInventory().getItems()[slot];
  state.item = eligible(entry) ? entry : null;
  state.slot = state.item ? slot : -1;
  state.itemId = state.item?.getId();
  state.preview = null;
  state.feedback = feedback;
  const variant = state.item && R.read(state.item, api.core);
  state.tab = variant?.category === 'unique' ? 2 : variant?.category === 'set' ? 3
    : variant?.suffix && !variant.prefix ? 1 : 0;
  refresh(api, player, state, { reset: true, inventory: true });
}

function open(api, { player }) {
  if (player.getSession().getChannel?.()?.kind === 'tcp') {
    player.sendMessage('Open the Affix Workshop in the TSPS browser client.');
    return true;
  }
  if (player.busy?.() && player.getInterfaceId() !== GROUP_ID) {
    player.sendMessage('Close your current activity before opening the affix workshop.');
    return true;
  }
  const state = { tab: 0, slot: -1, item: null, choices: [], nextRowId: 0, preview: null, feedback: '', undo: new WeakMap() };
  sessions.set(player, state);
  player.setInterfaceId(GROUP_ID);
  player.getPacketSender().sendSubInterface(MAIN_MODAL, GROUP_ID, 0,
    { postScripts: [{ scriptId: FRAME_SCRIPT, args: [uid(C.FRAME), 'Affix workshop'] }] });
  const slots = player.getInventory().getItems().flatMap((item, slot) => eligible(item) ? [slot] : []);
  select(api, player, state, slots.length === 1 ? slots[0] : -1);
  return true;
}

function stage(api, player, state, item, options, action, row) {
  const original = snapshot(item);
  const clone = item.clone();
  const valueRandom = action === 2 ? () => 0 : action === 3 ? () => 1 - Number.EPSILON : undefined;
  clone.setMetaValue(R.ORIGIN_ATTRIBUTE, undefined);
  R.generate(clone, { ...options, retainAffix: row?.retained, force: true, source: 'admin', valueRandom }, api.core);
  if (clone.getMetaValue(R.ORIGIN_ATTRIBUTE) !== 'admin') {
    state.preview = null;
    state.feedback = 'That choice does not fit this item.';
  } else {
    state.preview = { before: original, after: snapshot(clone), rowId: row?.id };
    state.feedback = action === 2 ? 'Minimum roll values' : action === 3 ? 'Maximum roll values' : '';
  }
  refresh(api, player, state);
}

function changed(api, player, state, feedback) {
  state.preview = null;
  state.feedback = feedback;
  player.getInventory().refreshItems();
  api.emitCustomEvent('diablo-items:changed', { player });
  refresh(api, player, state, { inventory: true });
}

function commit(api, player, state, item) {
  const preview = state.preview;
  if (!preview) return;
  if (!sameSnapshot(item, preview.before)) {
    state.preview = null;
    state.feedback = 'The item changed. Preview it again.';
    refresh(api, player, state, { reset: true, inventory: true });
    return;
  }
  restore(item, preview.after);
  state.undo.set(item, { before: preview.before, after: preview.after });
  changed(api, player, state, 'Applied');
}

function undo(api, player, state, item) {
  const edit = state.undo.get(item);
  if (!edit) return;
  state.undo.delete(item);
  if (!sameSnapshot(item, edit.after)) {
    state.feedback = 'The item changed since your last edit.';
    state.preview = null;
    refresh(api, player, state, { inventory: true });
    return;
  }
  restore(item, edit.before);
  changed(api, player, state, 'Edit undone');
}

function action(api, { player, buttonId, slot, action = 1 }) {
  const state = sessions.get(player);
  if (!state || player.getInterfaceId() !== GROUP_ID || buttonId >>> 16 !== GROUP_ID) return false;
  const component = buttonId & 0xffff;
  if (inventoryComponents.includes(component) && action === 1) {
    select(api, player, state, component - C.ICON);
    return true;
  }
  const tab = tabComponents.indexOf(component);
  if (tab >= 0 && action === 1) {
    state.tab = tab % TABS.length;
    state.preview = null;
    state.feedback = '';
    refresh(api, player, state, { reset: true });
    return true;
  }
  if (!buttons.includes(component)) return false;
  const item = selected(player, state);
  if (!item) {
    select(api, player, state, -1, 'Select an inventory item.');
    return true;
  }
  if (rowComponents.includes(component) && action >= 1 && action <= 3) {
    const row = state.choices.find(choice => choice.id === slot);
    if (row) stage(api, player, state, item, row.options, action, row);
  } else if (quickComponents.includes(component) && action >= 1 && action <= 3) {
    const category = ROLLS[component - C.QUICK].key;
    if (category === 'set' && !R.setPieces(item, api.core).length) return true;
    if (category === 'unique' && !R.uniqueChoices(item, api.core).length) return true;
    stage(api, player, state, item, category === 'random' ? chances(api) : { category }, action);
  } else if (action === 1) {
    if (component === C.APPLY) commit(api, player, state, item);
    if (component === C.UNDO) undo(api, player, state, item);
    if (component === C.CLEAR && R.hasVariant(item)) stage(api, player, state, item, { category: 'normal' }, action);
    if (component === C.DISCARD) {
      state.preview = null;
      state.feedback = '';
      refresh(api, player, state);
    }
  }
  return true;
}

function closed({ player, interfaceId }) {
  if (interfaceId === GROUP_ID) sessions.delete(player);
}
function logout({ player }) { sessions.delete(player); }

module.exports = function attach(api) {
  api.registerCustomInterface(buildInterface());
  api.registerCommand('affixspawn', open.bind(null, api), api.core.PlayerRights.ADMINISTRATOR, 'Open the affix workshop');
  api.registerCommand('affix', open.bind(null, api), api.core.PlayerRights.ADMINISTRATOR, 'Open the affix workshop');
  api.onInterfaceActionButton(buttons.map(uid), action.bind(null, api));
  api.onCustomEvent('interface:closed', closed);
  api.onPlayerLogout(logout);
};
module.exports._test = { GROUP_ID, C, uid, buildInterface, choices, open, action, sessions };
