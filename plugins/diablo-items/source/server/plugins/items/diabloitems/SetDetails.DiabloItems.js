const { FLAG_OP1, TYPE_GRAPHIC, TYPE_RECTANGLE, TYPE_TEXT, createWidgetGroup } = require('../../interface/widgetGroup');
const { canRecognize } = require('./Progress.DiabloItems');
const R = require('./Registry.DiabloItems');
const Combat = require('./Combat.DiabloItems');

const GROUP = 30039;
const FLOATER = (161 << 16) | 18;
const CHANNEL = 'diablo-items';
const WIDTH = 494, HEIGHT = 316, VIEW_HEIGHT = 213, LINE_HEIGHT = 15;
const VIEW_WIDTH = 441, SECTION_X = 7, SECTION_WIDTH = VIEW_WIDTH - SECTION_X * 2;
const DETAIL_X = 13, DETAIL_WIDTH = VIEW_WIDTH - DETAIL_X - 3;
const TIER_HEIGHT = 22, TIER_GAP = 9;
const STEELBORDER = 227, SCROLLBAR_SETUP = 7631;
const C = { frame: 1, icon: 9, name: 10, selected: 11, worn: 12, view: 13, bar: 15, close: 16,
  bonusHeading: 17, rosterHeading: 18, roster: 19, rosterStatus: 20, tier: 21 };
const MAX_TIERS = Math.max(...[...R.SETS.values()].map(set => set.bonuses.length));
const uid = id => (GROUP << 16) | id;
const tierComponents = index => {
  const start = C.tier + index * 4;
  return { band: start, name: start + 1, status: start + 2, effects: start + 3 };
};
const sessions = new WeakMap();
const color = { orange: 0xff981f, text: 0xe8dfd0, muted: 0xcfc4b3, gold: 0xffb83f,
  active: 0x99ee99, band: 0x4c3d2a };
const HIDDEN = { hidden: true, isHidden: true };

function buildInterface() {
  const { widgets, add } = createWidgetGroup(GROUP);
  const root = add(0, -1, { rawWidth: WIDTH, rawHeight: HEIGHT, xPositionMode: 1, yPositionMode: 1,
    noClickThrough: true, fitToViewport: 'resizable' });
  const at = (rawX, rawY, rawWidth, rawHeight) => ({ rawX, rawY, rawWidth, rawHeight });
  const rect = (id, x, y, w, h, fill, properties) => add(id, root, {
    ...at(x, y, w, h), type: TYPE_RECTANGLE, color: fill, filled: true, ...properties,
  });
  const label = (id, parent, x, y, w, h, properties = {}) => add(id, parent, {
    ...at(x, y, w, h), type: TYPE_TEXT, fontId: 495, textColor: color.text, textShadowed: true,
    yTextAlignment: 1, ...properties,
  });
  add(C.frame, root, at(0, 0, WIDTH, HEIGHT));
  rect(2, 14, 40, 466, 45, 0x383023, { filled: false });
  rect(3, 15, 41, 464, 43, 0x5a5245, { filled: false });
  rect(4, 16, 42, 462, 41, 0x1e1913, { opacity: 195 });
  rect(5, 14, 89, 466, 217, 0x383023, { filled: false });
  rect(6, 15, 90, 464, 215, 0x5a5245, { filled: false });
  rect(7, 16, 91, 462, VIEW_HEIGHT, 0x1e1913, { opacity: 195 });
  add(8, root, { ...at(20, 44, 40, 36), type: TYPE_GRAPHIC, spriteId: 1120 });
  add(C.icon, root, { ...at(22, 46, 36, 32), type: TYPE_GRAPHIC, borderType: 1,
    graphicShadow: 0x333333, itemQuantityMode: 0 });
  label(C.name, root, 68, 45, 261, 17, { fontId: 496, textColor: color.orange });
  label(C.selected, root, 68, 64, 261, 14, { textColor: color.muted });
  label(C.worn, root, 329, 49, 139, 26, { fontId: 496, textColor: color.gold, xTextAlignment: 2 });
  const view = add(C.view, root, { ...at(17, 91, VIEW_WIDTH, VIEW_HEIGHT), scrollHeight: VIEW_HEIGHT });
  const heading = { fontId: 496, textColor: color.orange };
  const multiline = { lineHeight: LINE_HEIGHT, yTextAlignment: 0 };
  label(C.bonusHeading, view, SECTION_X, 5, SECTION_WIDTH, 20, { ...heading, text: 'Set bonuses' });
  label(C.rosterHeading, view, SECTION_X, 0, SECTION_WIDTH, 20, { ...heading, text: 'Set pieces' });
  label(C.roster, view, DETAIL_X, 0, DETAIL_WIDTH - 130, 2048, multiline);
  label(C.rosterStatus, view, VIEW_WIDTH - 137, 0, 124, 2048, { ...multiline, xTextAlignment: 2 });
  for (let index = 0; index < MAX_TIERS; index++) {
    const tier = tierComponents(index);
    add(tier.band, view, { ...at(SECTION_X, 0, SECTION_WIDTH, TIER_HEIGHT), type: TYPE_RECTANGLE,
      color: color.band, filled: true, ...HIDDEN });
    label(tier.name, view, DETAIL_X, 0, 160, TIER_HEIGHT, { fontId: 496, ...HIDDEN });
    label(tier.status, view, VIEW_WIDTH - 187, 0, 174, TIER_HEIGHT,
      { xTextAlignment: 2, ...HIDDEN });
    label(tier.effects, view, DETAIL_X, 0, DETAIL_WIDTH, 2048, { ...multiline, ...HIDDEN });
  }
  add(C.bar, root, { ...at(462, 91, 16, VIEW_HEIGHT), noClickThrough: true });
  // Steelborder draws the stock X. Route its hit area to this floater's own close action.
  rect(C.close, WIDTH - 31, 7, 25, 25, 0, { opacity: 254, noClickThrough: true,
    actions: ['Close'], flags: FLAG_OP1 });
  return { groupId: GROUP, native: true, overlay: true, widgets };
}

function sourceItem(core, player, scope, slot) {
  switch (scope) {
    case 'inventory': return player.getInventory().getItems()[slot];
    case 'equipment': return player.getEquipment().getItems()[slot];
    case 'bank':
      return player.getInterfaceId() === core.Bank.MAIN_INTERFACE_ID ? core.Bank.layout(player)[slot]?.item : null;
    case 'trade-own':
    case 'trade-other': {
      const trade = player.getTrading(), partner = trade.getInteract();
      if (!partner || ![334, 335].includes(player.getInterfaceId())) return null;
      return (scope === 'trade-own' ? trade : partner.getTrading()).getContainer().getItems()[slot];
    }
  }
}

function listingLayout(set, piece) {
  let rosterY = 28;
  const tiers = set.bonuses.map((bonus, index) => {
    const y = rosterY;
    const lines = bonus.effects.length + Combat.mechanicLines(bonus.mechanic).length;
    rosterY += TIER_HEIGHT + 2 + lines * LINE_HEIGHT + TIER_GAP;
    return { tier: tierComponents(index), bonus, y };
  });
  const height = rosterY + 24 + (set.pieces.length + (piece.effects?.length ?? 0)) * LINE_HEIGHT + 7;
  return { tiers, rosterY, height };
}

function positionListing(sender, set, piece, { tiers, rosterY }) {
  for (const { tier, bonus, y } of tiers) {
    sender.sendInterfacePosition(uid(tier.band), SECTION_X, y);
    sender.sendInterfacePosition(uid(tier.name), DETAIL_X, y);
    sender.sendInterfacePosition(uid(tier.status), VIEW_WIDTH - 187, y);
    sender.sendInterfacePosition(uid(tier.effects), DETAIL_X, y + TIER_HEIGHT + 2);
    for (const component of Object.values(tier)) sender.sendInterfaceDisplayState(uid(component), false);
    sender.sendString(`${bonus.pieces} pieces`, uid(tier.name));
  }
  sender.sendInterfacePosition(uid(C.rosterHeading), SECTION_X, rosterY);
  sender.sendInterfacePosition(uid(C.roster), DETAIL_X, rosterY + 24);
  sender.sendInterfacePosition(uid(C.rosterStatus), VIEW_WIDTH - 137, rosterY + 24);
  const roster = [];
  for (const member of set.pieces) {
    roster.push(`${member.name} ${R.colored(color.muted, `(${R.SLOT_LABELS[member.slot]})`)}`);
    if (member === piece) {
      roster.push(...(member.effects ?? []).map(effect => '\u00a0\u00a0' + Combat.modifierLine(effect)));
    }
  }
  sender.sendString(roster.join('<br>'), uid(C.roster));
}

function display(core, player, state) {
  const { set, piece } = state;
  const worn = Combat.aggregate(player, core).activeSets.find(entry => entry.definition.id === set.id)?.pieces ?? new Set();
  const signature = [...worn].sort().join(',');
  if (signature === state.signature) return;
  state.signature = signature;
  const sender = player.getPacketSender();
  sender.sendString(`${worn.size} / ${set.pieces.length} pieces worn`, uid(C.worn));
  const next = set.bonuses.find(bonus => bonus.pieces > worn.size);
  for (const [index, bonus] of set.bonuses.entries()) {
    const tier = tierComponents(index);
    const remaining = bonus.pieces - worn.size;
    const active = remaining <= 0;
    const status = active ? 'Active' : `${bonus === next ? 'Next' : 'Locked'} (${remaining} more)`;
    const tone = active ? color.active : bonus === next ? color.gold : color.muted;
    sender.sendString(R.colored(tone, status), uid(tier.status));
    const effects = [
      ...bonus.effects.map(effect => active ? Combat.modifierLine(effect) : R.colored(color.muted, R.effectText(effect))),
      ...Combat.mechanicLines(bonus.mechanic, active),
    ];
    sender.sendString(effects.join('<br>'), uid(tier.effects));
  }
  const rosterStatus = [];
  for (const member of set.pieces) {
    const equipped = worn.has(member.id);
    const status = R.colored(equipped ? color.active : color.muted, equipped ? 'Worn' : 'Not worn');
    rosterStatus.push(member === piece ? `Selected  /  ${status}` : status);
    if (member === piece && member.effects) rosterStatus.push(...member.effects.map(() => ''));
  }
  sender.sendString(rosterStatus.join('<br>'), uid(C.rosterStatus));
}

function open(api, event) {
  if (event.handled || event.channel !== CHANNEL || event.data?.type !== 'view-set') return;
  event.handled = true;
  const { player, data } = event;
  if (!canRecognize(player) || !Number.isInteger(data.slot) || data.slot < 0 || data.slot > 2000) return;
  const item = sourceItem(api.core, player, data.scope, data.slot);
  if (!item || item.getId() !== data.itemId || item.getAmount() <= 0) return;
  const variant = R.read(item, api.core);
  if (!variant?.setPiece || variant.setPiece.setId !== data.setId || variant.setPiece.pieceId !== data.pieceId) return;
  const set = R.SETS.get(data.setId), piece = set?.pieces.find(member => member.id === data.pieceId);
  if (!piece) return;
  const sender = player.getPacketSender();
  const existing = sender.getSubInterfaceAt(FLOATER);
  if (existing && existing.groupId !== GROUP) {
    player.sendMessage('Close the current popup to view the set.');
    return;
  }
  const layout = listingLayout(set, piece);
  const { height } = layout;
  const postScripts = [{ scriptId: STEELBORDER, args: [uid(C.frame), 'Set details'] }];
  if (height > VIEW_HEIGHT) {
    postScripts.push({ scriptId: SCROLLBAR_SETUP, args: [height, uid(C.bar), uid(C.view)] });
  }
  const mount = sender.mountSubInterface(FLOATER, GROUP, 1, { postScripts });
  const state = { set, piece, mount };
  sessions.set(player, state);
  sender.sendString(set.name, uid(C.name));
  sender.sendString(`${piece.name} (${R.SLOT_LABELS[piece.slot]})`, uid(C.selected));
  sender.sendItemOnInterface(uid(C.icon), item.getId(), 0, 1);
  sender.sendInterfaceDisplayState(uid(C.bar), height <= VIEW_HEIGHT);
  positionListing(sender, set, piece, layout);
  display(api.core, player, state);
}

function refresh(api, { player }) {
  const state = sessions.get(player);
  if (!state) return;
  if (player.getPacketSender().getSubInterfaceAt(FLOATER) !== state.mount) sessions.delete(player);
  else display(api.core, player, state);
}

function close({ player }) {
  const state = sessions.get(player);
  if (!state) return false;
  sessions.delete(player);
  return player.getPacketSender().closeSubInterfaceMount(state.mount);
}

module.exports = function attach(api) {
  api.registerCustomInterface(buildInterface());
  api.onCustomEvent('network:plugin-message', open.bind(null, api));
  api.onCustomEvent('equipment:changed', refresh.bind(null, api));
  api.onInterfaceActionButton(uid(C.close), close);
  api.onPlayerLogout(close);
};
module.exports._test = { GROUP, FLOATER, C, uid, buildInterface, tierComponents };
