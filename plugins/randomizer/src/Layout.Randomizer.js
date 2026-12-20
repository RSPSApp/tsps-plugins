"use strict";

const FLAG_OP1 = 1 << 1;
const TYPE_LAYER = 0;
const TYPE_RECTANGLE = 3;
const TYPE_TEXT = 4;
const TYPE_GRAPHIC = 5;

const GROUP_ID = 30031;
const MAIN_MODAL_UID = (161 << 16) | 16;
// The native mainmodal keeps its usual width and fills the resizable pane vertically.
const MAIN_MODAL_EXPANSION = { scriptId: 917, args: [-1, -2] };
const WIDTH = 494;
const HEIGHT = 316;
const MAX_HEIGHT = 468;
const ROW_COUNT = 7;
const LIST = { x: 14, y: 63, width: 221, height: 159 };
const HIDDEN = { hidden: true, isHidden: true };
const COLOR = {
  orange: 0xff981f, text: 0xe8dfd0, muted: 0xb8afa0, white: 0xffffff,
  outer: 0x383023, inner: 0x5a5245, panel: 0x1e1913, header: 0x1a1510,
  rowEven: 0x3a3228, rowOdd: 0x2b251d, selected: 0x5c1a14,
};
const STONE = 297;
const RULES_SCROLL = 3472;
const TABS = {
  idle: [2279, 2280], hover: [2281, 2282], active: [2277, 2278],
};
const BANK_BUTTON_IDLE = 1141;
const BANK_BUTTON_ACTIVE = 1150;
const HOVER_SCRIPT = 69;

const widgets = [];
const uid = component => (GROUP_ID << 16) | component;

function widget(parent, rawX, rawY, width, height, properties = {}) {
  const component = widgets.length;
  widgets.push({
    id: uid(component), uid: uid(component), groupId: GROUP_ID, fileId: component,
    parentUid: parent === null ? -1 : uid(parent),
    type: TYPE_LAYER, isIf3: true, childIndex: -1,
    rawX, rawY, rawWidth: width, rawHeight: height, width, height,
    ...properties,
  });
  return component;
}

function rectangle(parent, x, y, width, height, color, properties = {}) {
  return widget(parent, x, y, width, height, { type: TYPE_RECTANGLE, filled: true, color, ...properties });
}

function sprite(parent, x, y, width, height, spriteId, properties = {}) {
  return widget(parent, x, y, width, height, { type: TYPE_GRAPHIC, spriteId, ...properties });
}

function text(parent, x, y, width, height, label, properties = {}) {
  return widget(parent, x, y, width, height, {
    type: TYPE_TEXT, fontId: 494, textColor: COLOR.text, textShadowed: true,
    yTextAlignment: 1, text: label, ...properties,
  });
}

function stretch(height) {
  return { heightMode: 1, rawHeight: HEIGHT - height };
}

function bottom(y, height) {
  return { yPositionMode: 2, rawY: HEIGHT - y - height };
}

function etched(parent, x, y, width, height, align) {
  rectangle(parent, x + 2, y + 2, width - 4, height - 4, COLOR.panel, {
    opacity: 195, ...align(y + 2, height - 4),
  });
  rectangle(parent, x, y, width, height, COLOR.outer, { filled: false, ...align(y, height) });
  rectangle(parent, x + 1, y + 1, width - 2, height - 2, COLOR.inner, {
    filled: false, ...align(y + 1, height - 2),
  });
}

function divider(parent, x, y, width) {
  rectangle(parent, x, y, width, 1, COLOR.outer);
  rectangle(parent, x, y + 1, width, 1, COLOR.inner);
}

function hitbox(parent, width, height, label, hover, properties = {}) {
  return uid(rectangle(parent, 0, 0, width, height, COLOR.text, {
    opacity: 254, flags: FLAG_OP1, actions: [label],
    onMouseOver: [HOVER_SCRIPT, 0, uid(hover)], onMouseLeave: [HOVER_SCRIPT, 1, uid(hover)],
    ...properties,
  }));
}

function tab(parent, x, width, label) {
  const height = 21;
  const id = widget(parent, x, 40, width, height);
  function art([cap, center], properties) {
    const layer = widget(id, 0, 0, width, height, properties);
    sprite(layer, 0, 0, 20, height, cap);
    sprite(layer, 20, 0, width - 40, height, center, { spriteTiling: true });
    sprite(layer, width - 20, 0, 20, height, cap, { flippedH: true });
    return layer;
  }
  art(TABS.idle);
  const hover = art(TABS.hover, HIDDEN);
  const active = art(TABS.active, HIDDEN);
  text(id, 0, 0, width, height, label, { fontId: 495, textColor: COLOR.orange, xTextAlignment: 1 });
  const button = hitbox(id, width, height, label, hover);
  return { id, active, button };
}

function row(parent, index) {
  const { width, height } = LIST;
  const rowHeight = Math.floor(height / ROW_COUNT);
  const id = widget(parent, 0, index * rowHeight, width, rowHeight, {
    yPositionMode: 3, rawY: Math.floor(index * 16384 / ROW_COUNT),
    heightMode: 2, rawHeight: Math.floor(16384 / ROW_COUNT), ...HIDDEN,
  });
  const fill = { heightMode: 1, rawHeight: 0 };
  const stripe = index % 2 === 0 ? COLOR.rowEven : COLOR.rowOdd;
  rectangle(id, 0, 0, width, rowHeight, stripe, { opacity: 175, ...fill });
  const hover = rectangle(id, 0, 0, width, rowHeight, COLOR.white, { opacity: 228, ...fill, ...HIDDEN });
  const active = rectangle(id, 0, 0, width, rowHeight, COLOR.selected, { opacity: 75, ...fill, ...HIDDEN });
  const label = text(id, 7, 0, 146, rowHeight, "", { fontId: 495, ...fill });
  const value = text(id, 154, 0, 59, rowHeight, "", { xTextAlignment: 2, ...fill });
  const button = hitbox(id, width, rowHeight, "Select", hover, fill);
  return { id, label, value, active, button };
}

function bankButton(parent, x, y, width, height, action, first, align, corner, hidden) {
  const id = widget(parent, x, y, width, height, { ...align, ...hidden });
  const xs = [0, corner, width - corner];
  const ys = [0, corner, height - corner];
  const ws = [corner, width - 2 * corner, corner];
  const hs = [corner, height - 2 * corner, corner];
  for (let i = 0; i < 9; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    sprite(id, xs[col], ys[row], ws[col], hs[row], first + i, { spriteTiling: col === 1 || row === 1 });
  }
  const hover = rectangle(id, 2, 2, width - 4, height - 4, COLOR.white, { opacity: 228, ...HIDDEN });
  const label = text(id, 4, 0, width - 8, height, action, {
    fontId: 495, textColor: COLOR.orange, xTextAlignment: 1,
  });
  const button = hitbox(id, width, height, action, hover);
  return { id, label, button };
}

const root = widget(null, 0, 0, 0, 0, { widthMode: 1, heightMode: 1 });
const panel = widget(root, 0, 0, WIDTH, HEIGHT, {
  heightMode: 1, rawHeight: 18, maxHeight: MAX_HEIGHT,
  xPositionMode: 1, yPositionMode: 1, noClickThrough: true,
});
sprite(panel, 2, 2, WIDTH - 4, HEIGHT - 4, STONE, { spriteTiling: true, ...stretch(HEIGHT - 4) });
rectangle(panel, 0, 0, WIDTH, HEIGHT, COLOR.outer, { filled: false, ...stretch(HEIGHT) });
rectangle(panel, 1, 1, WIDTH - 2, HEIGHT - 2, COLOR.inner, { filled: false, ...stretch(HEIGHT - 2) });
rectangle(panel, 2, 2, WIDTH - 4, 34, COLOR.header, { opacity: 155 });
divider(panel, 2, 36, WIDTH - 4);

etched(panel, 12, 61, 225, 186, (_, height) => stretch(height));
etched(panel, 241, 61, 241, 186, (_, height) => stretch(height));
etched(panel, 12, 253, 470, 52, bottom);

const C = {
  TITLE: text(panel, 12, 3, 470, 20, "Choose your account mode", {
    fontId: 496, textColor: COLOR.orange, xTextAlignment: 1,
  }),
  SUBTITLE: text(panel, 12, 23, 470, 13, "", { textColor: COLOR.muted, xTextAlignment: 1 }),
  TABS: widget(panel, 0, 0, WIDTH, 61, HIDDEN),
};
const tabs = ["Overview", "Skilling", "Skills", "Loot", "Chaos"].map((label, index) =>
  tab(C.TABS, 13 + index * 94, 92, label));

const list = widget(panel, LIST.x, LIST.y, LIST.width, LIST.height, stretch(LIST.height));
const rows = Array.from({ length: ROW_COUNT }, (_, index) => row(list, index));
C.PAGING = widget(panel, LIST.x, 224, LIST.width, 21, { ...bottom(224, 21), ...HIDDEN });
const previous = bankButton(C.PAGING, 1, 0, 66, 20, "Previous", BANK_BUTTON_IDLE, {}, 4);
const next = bankButton(C.PAGING, 154, 0, 66, 20, "Next", BANK_BUTTON_IDLE, {}, 4);
C.PAGE_LABEL = text(C.PAGING, 72, 0, 77, 20, "", { textColor: COLOR.muted, xTextAlignment: 1 });
const pageButtons = { previous: previous.button, next: next.button, previousId: previous.id, nextId: next.id };

rectangle(panel, 243, 63, 237, 29, COLOR.header, { opacity: 155 });
sprite(panel, 250, 68, 18, 18, RULES_SCROLL);
C.DETAIL_TITLE = text(panel, 275, 64, 195, 26, "", { fontId: 496, textColor: COLOR.orange });
divider(panel, 249, 95, 225);
C.DETAIL_BODY = text(panel, 250, 104, 222, 136, "", {
  yTextAlignment: 0, lineHeight: 13, ...stretch(136),
});
C.STATUS = text(panel, 21, 259, 108, 40, "", {
  textColor: COLOR.muted, lineHeight: 11, ...bottom(259, 40),
});
const footer = [
  [135, 107, "Go back", BANK_BUTTON_IDLE],
  [245, 113, "Enter run code", BANK_BUTTON_IDLE],
  [361, 113, "Select", BANK_BUTTON_IDLE],
  [361, 113, "Start run", BANK_BUTTON_ACTIVE],
].map(([x, width, action, first]) =>
  bankButton(panel, x, 262, width, 34, action, first, bottom(262, 34), 6, HIDDEN));

module.exports = {
  GROUP_ID, MAIN_MODAL_UID, MAIN_MODAL_EXPANSION, C, uid, tabs, rows, pageButtons, footer,
  definition: { groupId: GROUP_ID, widgets, native: true },
};
