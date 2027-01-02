const { createWidgetGroup, FLAG_OP1, FLAG_OP2, FLAG_OP3, TYPE_TEXT, TYPE_RECTANGLE, TYPE_GRAPHIC } = require('../../interface/widgetGroup');
const { COLORS } = require('./Registry.DiabloItems');

const GROUP_ID = 30025;
const MAIN_MODAL = (161 << 16) | 16;
const FRAME_SCRIPT = 227;
const HOVER_SCRIPT = 69;
const ITEM_PLATE = 1120;
const BANK_SEARCH = 1043;
const BANK_IDLE = 1141;
const BANK_CRIMSON = 1150;
const TAB_ART = { idle: 2279, hover: 2281, active: 2277 };
const INVENTORY_SLOTS = 28;
const ROW_SLOTS = 7;
const ROW_HEIGHT = 36;
const LIST_HEIGHT = ROW_HEIGHT * 4;
const LIST_WIDTH = 160;
const DETAIL = { width: 128, height: 113, font: 494, lineHeight: 14 };
const VISIBLE_ROWS = Math.floor(LIST_HEIGHT / ROW_HEIGHT);
const C = {
  ROOT: 0, FRAME: 1, INV_PANE: 2, LIST_PANE: 3, DETAIL_PANE: 4, ITEM_PLATE: 5,
  INV_TITLE: 8, ITEM: 9, ITEM_NAME: 10, RARITY: 11, DETAIL_VIEW: 12,
  DETAIL_SCROLL: 13, DETAILS: 14, DETAIL_HEIGHT: 15, FEEDBACK: 16,
  TAB: 20, TAB_LABEL: 24, TABS: 28, SEARCH_BOX: 30, SEARCH: 31, SEARCH_ICON: 32,
  STATUS: 33, DATA: 34, VIEW: 35, SCROLL: 36, EMPTY: 37, DETAILS_LABEL: 38,
  BUTTON_SPRITE: 70, APPLY: 80, DISCARD: 81, QUICK: 82, UNDO: 87, CLEAR: 88,
  SLOT: 100, SLOT_BORDER: 130, ICON: 160, RARITY_MARK: 190,
  ROW_BG: 230, ROW: 240, ROW_DETAIL: 250, ROW_TIER: 260, INELIGIBLE_ICON: 270,
  TAB_HOVER: 300, TAB_ACTIVE: 304,
};
const TABS = [
  { key: 'prefix', label: 'Prefixes' },
  { key: 'suffix', label: 'Suffixes' },
  { key: 'unique', label: 'Uniques' },
  { key: 'set', label: 'Sets' },
];
const ROLLS = [
  { key: 'random', label: 'Loot odds' },
  { key: 'magic', label: 'Magic' },
  { key: 'rare', label: 'Rare' },
  { key: 'set', label: 'Set' },
  { key: 'unique', label: 'Unique' },
];

const P = { gold: 0xff981f, text: 0xe8dfd0, muted: 0xc9bfaf, dim: 0xa39a8b,
  shadow: 0x383023, highlight: 0x5a5245, well: 0x1e1913,
  row: 0x3a3228, stripe: 0x2b251d, hover: 0x5c1a14 };
const HIDDEN = { hidden: true, isHidden: true };
const uid = component => (GROUP_ID << 16) | component;
const range = (start, length) => Array.from({ length }, (_, index) => start + index);
const inventoryComponents = range(C.ICON, INVENTORY_SLOTS);
const rowComponents = [C.ROW_BG, C.ROW, C.ROW_DETAIL, C.ROW_TIER].flatMap(start => range(start, ROW_SLOTS));
const tabComponents = [C.TAB, C.TAB_LABEL].flatMap(start => range(start, TABS.length));
const quickComponents = range(C.QUICK, ROLLS.length);
const buttons = [...inventoryComponents, ...rowComponents, ...tabComponents, ...quickComponents, C.APPLY, C.DISCARD, C.UNDO, C.CLEAR];
const layout = (rawX, rawY, width, height) => ({ rawX, rawY, rawWidth: width, rawHeight: height, width, height });
const text = (x, y, w, h, extra = {}) => ({
  ...layout(x, y, w, h), type: TYPE_TEXT, text: '', fontId: DETAIL.font, textColor: P.text, textShadowed: true,
  lineHeight: DETAIL.lineHeight, ...extra,
});
const rect = (x, y, w, h, color, extra = {}) => ({
  ...layout(x, y, w, h), type: TYPE_RECTANGLE, filled: true, color, ...extra,
});
const icon = (x, y, w, h, extra = {}) => ({ ...layout(x, y, w, h), type: TYPE_GRAPHIC, spriteId: -1, ...extra });
const op = (name, options = []) => ({ actions: [name, ...options], flags: FLAG_OP1 | (options.length ? FLAG_OP2 | FLAG_OP3 : 0) });
const hover = widget => ({ onMouseOver: [HOVER_SCRIPT, 0, widget], onMouseLeave: [HOVER_SCRIPT, 1, widget] });
const previewOptions = ['Preview minimum values', 'Preview maximum values'];

function buildInterface() {
  const { widgets, add } = createWidgetGroup(GROUP_ID);
  let art = 320;
  const decoration = (parent, widget) => add(art++, parent, widget);
  const root = add(C.ROOT, -1, { ...layout(0, 0, 494, 316), xPositionMode: 1, yPositionMode: 1, noClickThrough: true,
    fitToViewport: 'resizable' });
  add(C.FRAME, root, layout(0, 0, 494, 316));

  function etchedPane(component, x, width) {
    const height = 200;
    const pane = add(component, root, layout(x, 60, width, height));
    decoration(pane, rect(0, 0, width, height, P.shadow, { filled: false }));
    decoration(pane, rect(1, 1, width - 2, height - 2, P.highlight, { filled: false }));
    decoration(pane, rect(2, 2, width - 4, height - 4, P.well, { opacity: 186 }));
  }
  etchedPane(C.INV_PANE, 12, 126);
  etchedPane(C.LIST_PANE, 141, 184);
  etchedPane(C.DETAIL_PANE, 328, 154);
  add(C.INV_TITLE, root, text(16, 62, 118, 17, { text: 'Inventory', fontId: 495, textColor: P.gold,
    xTextAlignment: 1, yTextAlignment: 1 }));

  for (let slot = 0; slot < INVENTORY_SLOTS; slot++) {
    const x = 16 + slot % 4 * 30, y = 79 + Math.floor(slot / 4) * 25;
    add(C.SLOT + slot, root, icon(x, y, 28, 24, { spriteId: ITEM_PLATE }));
    add(C.SLOT_BORDER + slot, root, rect(x, y, 28, 24, P.gold, { filled: false, ...HIDDEN }));
    add(C.ICON + slot, root, icon(x + 2, y + 1, 24, 22, { ...op('Select'), itemQuantityMode: 0, ...HIDDEN }));
    add(C.INELIGIBLE_ICON + slot, root, icon(x + 2, y + 1, 24, 22, { opacity: 155, itemQuantityMode: 0, ...HIDDEN }));
    add(C.RARITY_MARK + slot, root, rect(x + 2, y + 19, 3, 3, COLORS.magic, HIDDEN));
  }

  function tabArt(parent, width, cap) {
    decoration(parent, icon(0, 0, 20, 21, { spriteId: cap }));
    decoration(parent, icon(20, 0, width - 40, 21, { spriteId: cap + 1, spriteTiling: true }));
    decoration(parent, icon(width - 20, 0, 20, 21, { spriteId: cap, flippedH: true, horizontalFlip: true }));
  }
  TABS.forEach(({ label }, index) => {
    const x = 13 + index * 117;
    const width = 115;
    const mouse = hover(uid(C.TAB_HOVER + index));
    const tab = add(C.TAB + index, root, { ...layout(x, 39, width, 21), ...op(label), ...mouse });
    tabArt(tab, width, TAB_ART.idle);
    const hoverLayer = add(C.TAB_HOVER + index, tab, { ...layout(0, 0, width, 21), ...HIDDEN });
    tabArt(hoverLayer, width, TAB_ART.hover);
    const active = add(C.TAB_ACTIVE + index, tab, { ...layout(0, 0, width, 21), ...(index === 0 ? {} : HIDDEN) });
    tabArt(active, width, TAB_ART.active);
    add(C.TAB_LABEL + index, root, text(x, 39, width, 21, { text: label, fontId: 495, textColor: P.gold,
      xTextAlignment: 1, yTextAlignment: 1, ...op(label), ...mouse }));
  });

  const search = add(C.SEARCH_BOX, root, { ...layout(145, 64, 176, 20), ...op('Search') });
  decoration(search, icon(0, 0, 4, 20, { spriteId: 1123 }));
  decoration(search, icon(4, 0, 168, 20, { spriteId: 1124, spriteTiling: true }));
  decoration(search, icon(172, 0, 4, 20, { spriteId: 1125 }));
  add(C.SEARCH_ICON, root, icon(150, 66, 16, 16, { spriteId: BANK_SEARCH }));
  add(C.SEARCH, root, text(171, 64, 145, 20, { yTextAlignment: 1, overflowScroll: true, ...op('Search') }));
  add(C.DATA, root, { type: TYPE_TEXT, ...HIDDEN });
  add(C.TABS, root, { type: TYPE_TEXT, ...HIDDEN });

  const view = add(C.VIEW, root, { ...layout(145, 88, LIST_WIDTH, LIST_HEIGHT), scrollHeight: LIST_HEIGHT, scrollWidth: LIST_WIDTH });
  add(C.SCROLL, root, { ...layout(145 + LIST_WIDTH, 88, 16, LIST_HEIGHT), noClickThrough: true });
  const rowOps = op('Preview', previewOptions);
  for (let i = 0; i < ROW_SLOTS; i++) {
    add(C.ROW_BG + i, view, rect(0, 0, LIST_WIDTH, ROW_HEIGHT - 1, P.row, { opacity: 120, mouseOverColor: P.hover, ...rowOps, ...HIDDEN }));
    add(C.ROW + i, view, text(6, 1, LIST_WIDTH - 10, 15, { fontId: 495, overflowScroll: true, ...rowOps, ...HIDDEN }));
    add(C.ROW_DETAIL + i, view, text(6, 13, LIST_WIDTH - 10, 12, { textColor: P.muted, overflowScroll: true, ...rowOps, ...HIDDEN }));
    add(C.ROW_TIER + i, view, text(6, 24, LIST_WIDTH - 10, 12, { ...rowOps, ...HIDDEN }));
  }
  add(C.EMPTY, root, text(151, 118, 164, 52, { xTextAlignment: 1, textColor: P.muted, ...HIDDEN }));
  add(C.STATUS, root, text(148, 237, 171, 18, { xTextAlignment: 1, yTextAlignment: 1, textColor: P.muted }));

  add(C.ITEM_PLATE, root, icon(333, 64, 40, 36, { spriteId: ITEM_PLATE }));
  add(C.ITEM, root, icon(335, 66, 36, 32, { itemQuantityMode: 0, ...HIDDEN }));
  add(C.ITEM_NAME, root, text(377, 65, 100, 18, { fontId: 495, overflowScroll: true }));
  add(C.RARITY, root, text(378, 83, 99, 15, { textColor: P.muted }));
  add(C.DETAILS_LABEL, root, text(333, 101, 144, 17, { fontId: 495, textColor: P.gold }));
  const detail = add(C.DETAIL_VIEW, root, { ...layout(334, 119, DETAIL.width, DETAIL.height),
    scrollHeight: DETAIL.height, scrollWidth: DETAIL.width });
  add(C.DETAIL_SCROLL, root, { ...layout(334 + DETAIL.width, 119, 16, DETAIL.height), noClickThrough: true, ...HIDDEN });
  add(C.DETAILS, detail, text(0, 0, DETAIL.width, 1024));
  add(C.DETAIL_HEIGHT, root, { type: TYPE_TEXT, ...HIDDEN });

  function button(component, sprite, x, y, width, title, options = [], color = P.text) {
    const height = 22, corner = 4;
    const plate = add(sprite, root, layout(x, y, width, height));
    const firstSprite = component === C.APPLY ? BANK_CRIMSON : BANK_IDLE;
    const xs = [0, corner, width - corner], ys = [0, corner, height - corner];
    const widths = [corner, width - 2 * corner, corner], heights = [corner, height - 2 * corner, corner];
    for (let index = 0; index < 9; index++) {
      const col = index % 3, row = Math.floor(index / 3);
      decoration(plate, icon(xs[col], ys[row], widths[col], heights[row], { spriteId: firstSprite + index,
        spriteTiling: col === 1 || row === 1 }));
    }
    const highlight = decoration(plate, rect(2, 2, width - 4, height - 4, 0xffffff, { opacity: 228, ...HIDDEN }));
    add(component, root, text(x, y, width, height, { text: title, textColor: color,
      fontId: 495, xTextAlignment: 1, yTextAlignment: 1, ...op(title, options), ...hover(highlight) }));
  }
  button(C.DISCARD, C.BUTTON_SPRITE, 332, 235, 66, 'Discard');
  button(C.APPLY, C.BUTTON_SPRITE + 1, 400, 235, 78, 'Apply', [], P.gold);
  ROLLS.forEach(({ key, label }, index) =>
    button(C.QUICK + index, C.BUTTON_SPRITE + 2 + index, 13 + 59 * index, 279, 56, label, previewOptions, COLORS[key] ?? P.gold));
  button(C.UNDO, C.BUTTON_SPRITE + 7, 343, 279, 61, 'Undo');
  button(C.CLEAR, C.BUTTON_SPRITE + 8, 408, 279, 73, 'Clear all');
  add(6, root, rect(13, 262, 468, 1, P.shadow));
  add(7, root, rect(13, 263, 468, 1, P.highlight));
  add(39, root, text(16, 264, 284, 14, { text: 'Roll preview (right-click for min/max)', textColor: P.muted }));
  add(C.FEEDBACK, root, text(301, 264, 178, 14, { textColor: P.gold, overflowScroll: true }));

  return {
    groupId: GROUP_ID, widgets,
    search: {
      inputComponent: C.SEARCH, backgroundComponent: C.SEARCH_BOX, dataComponent: C.DATA,
      maxLength: 50, placeholder: '<col=c9bfaf>Search name or stat</col>', caret: '|', textTemplate: '%s', focusOnOpen: false,
    },
    tabs: {
      components: TABS.map((_, i) => C.TAB + i), labelComponents: TABS.map((_, i) => C.TAB_LABEL + i),
      labels: TABS.map(tab => tab.label), layoutComponent: C.TABS, serverDriven: true, clearQuery: true,
      visibility: TABS.map((_, i) => ({ component: C.TAB_ACTIVE + i, tabs: [i] })),
      activeTemplate: '<col=ffffff>%s</col>',
    },
    list: {
      viewComponent: C.VIEW, scrollbarComponent: C.SCROLL, slotCount: ROW_SLOTS, columns: 1, rowHeight: ROW_HEIGHT,
      iconStart: C.ROW, backgroundStart: C.ROW_BG, detailStart: C.ROW_DETAIL, detailLabel: '%detail',
      textOnly: true, clickable: true, nameTarget: true, stripeColors: [P.row, P.stripe],
      textColumns: [{ start: C.ROW, field: 'title', baseY: 1 }, { start: C.ROW_DETAIL, field: 'primary', baseY: 13 },
        { start: C.ROW_TIER, field: 'tier', baseY: 24 }],
    },
    scroll: [{ viewComponent: C.DETAIL_VIEW, scrollbarComponent: C.DETAIL_SCROLL,
      contentHeightComponent: C.DETAIL_HEIGHT, contentHeight: DETAIL.height, resetOnComponents: buttons }],
    status: { component: C.STATUS, matches: '%total found', empty: 'No matches' },
  };
}

module.exports = { GROUP_ID, MAIN_MODAL, FRAME_SCRIPT, C, P, uid, INVENTORY_SLOTS, VISIBLE_ROWS, TABS, ROLLS, DETAIL, buildInterface, previewOptions,
  inventoryComponents, rowComponents, tabComponents, quickComponents, buttons };
