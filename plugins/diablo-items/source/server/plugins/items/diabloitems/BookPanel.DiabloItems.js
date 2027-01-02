"use strict";

const { createWidgetGroup, TYPE_GRAPHIC, TYPE_RECTANGLE, TYPE_TEXT } = require("../../interface/widgetGroup");

const GROUP = 30026;
// indexed_book (680): right text layer (60), 202 × 244.
const MOUNT = (680 << 16) | 60;
const WIDTH = 202;
const HEIGHT = 244;
const FRAME_X = 3;
const FRAME_Y = 4;
const FRAME_WIDTH = WIDTH - FRAME_X * 2;
const FRAME_HEIGHT = HEIGHT - FRAME_Y * 2;
const VIEW_Y = 30;
const VIEW_HEIGHT = HEIGHT - VIEW_Y - FRAME_Y - 2;
const VIEW_X = FRAME_X + 2;
const BAR_X = WIDTH - FRAME_X - 18;
const FONT = 494;
const LINE_HEIGHT = 14;
const TEXT_X = 8;
const TEXT_Y = 4;
const TEXT_WIDTH = BAR_X - VIEW_X - TEXT_X - 4;
const TRADEBACKING = 297;
const SCROLLBAR_SETUP = 7631;
const SCROLLBAR_RESET = 72;
const C = {
  root: 0, stone: 1, tint: 2, border: 3, bevel: 4, header: 5,
  rule: 6, ruleHighlight: 7, heading: 8, view: 9, text: 10, bar: 11, height: 12,
};
const COLOR = {
  tint: 0x1e1913, header: 0x1a1510, edge: 0x383023, bevel: 0x5a5245, text: 0xe8dfd0,
  heading: "ffb83f", benefit: "c0e49f", drawback: "ffb396", number: "a9d7f3", meta: "d8c5a7",
};
const bounds = (rawX, rawY, rawWidth, rawHeight) => ({ rawX, rawY, rawWidth, rawHeight });
const rectangle = (color, extra = {}) => ({ type: TYPE_RECTANGLE, color, filled: true, ...extra });

function buildInterface() {
  const { widgets, add } = createWidgetGroup(GROUP);
  const root = add(C.root, -1, { rawWidth: WIDTH, rawHeight: HEIGHT });
  const frame = bounds(FRAME_X, FRAME_Y, FRAME_WIDTH, FRAME_HEIGHT);
  const inset = bounds(FRAME_X + 1, FRAME_Y + 1, FRAME_WIDTH - 2, FRAME_HEIGHT - 2);
  const body = bounds(VIEW_X, FRAME_Y + 2, FRAME_WIDTH - 4, FRAME_HEIGHT - 4);
  const headerHeight = VIEW_Y - body.rawY - 2;
  add(C.stone, root, { ...body, type: TYPE_GRAPHIC, spriteId: TRADEBACKING, spriteTiling: true });
  add(C.tint, root, { ...body, ...rectangle(COLOR.tint, { opacity: 195 }) });
  add(C.border, root, { ...frame, ...rectangle(COLOR.edge, { filled: false }) });
  add(C.bevel, root, { ...inset, ...rectangle(COLOR.bevel, { filled: false }) });
  add(C.header, root, {
    ...bounds(VIEW_X, body.rawY, body.rawWidth, headerHeight),
    ...rectangle(COLOR.header, { opacity: 155 }),
  });
  add(C.rule, root, { ...bounds(VIEW_X, VIEW_Y - 2, body.rawWidth, 1), ...rectangle(COLOR.edge) });
  add(C.ruleHighlight, root, { ...bounds(VIEW_X, VIEW_Y - 1, body.rawWidth, 1), ...rectangle(COLOR.bevel) });
  add(C.heading, root, {
    ...bounds(VIEW_X + TEXT_X, body.rawY, body.rawWidth - TEXT_X * 2, headerHeight),
    type: TYPE_TEXT, fontId: 496, textColor: 0xff981f, textShadowed: true, yTextAlignment: 1,
  });
  const view = add(C.view, root, bounds(VIEW_X, VIEW_Y, BAR_X - VIEW_X, VIEW_HEIGHT));
  add(C.text, view, {
    ...bounds(TEXT_X, TEXT_Y, TEXT_WIDTH, 2048),
    type: TYPE_TEXT, fontId: FONT, textColor: COLOR.text, textShadowed: true, lineHeight: LINE_HEIGHT,
  });
  add(C.bar, root, { ...bounds(BAR_X, VIEW_Y, 16, VIEW_HEIGHT), noClickThrough: true });
  add(C.height, root, { type: TYPE_TEXT, hidden: true, isHidden: true });
  return {
    groupId: GROUP, widgets, native: true,
    scroll: [{
      viewComponent: C.view, scrollbarComponent: C.bar, contentHeightComponent: C.height, contentHeight: VIEW_HEIGHT,
    }],
  };
}

const definition = buildInterface();
const uid = child => (GROUP << 16) | child;

function show(player, panel) {
  const sender = player.getPacketSender();
  if (!panel) {
    if (sender.getSubInterfaceAt(MOUNT)?.groupId === GROUP) sender.closeSubInterface(MOUNT);
    return;
  }
  const height = panel.lines.length * LINE_HEIGHT + TEXT_Y + 8;
  // Run the stock scripts only after the mounted widgets are available.
  sender.sendSubInterface(MOUNT, GROUP, 0, { postScripts: [
    { scriptId: SCROLLBAR_SETUP, args: [Math.max(height, VIEW_HEIGHT), uid(C.bar), uid(C.view)] },
    { scriptId: SCROLLBAR_RESET, args: [uid(C.bar), uid(C.view), 0] },
  ] });
  sender.sendString(panel.heading, uid(C.heading));
  sender.sendString(panel.lines.join("<br>"), uid(C.text));
  sender.sendString(String(height), uid(C.height));
  sender.sendInterfaceDisplayState(uid(C.bar), height <= VIEW_HEIGHT);
}

module.exports = { definition, show, FONT, TEXT_WIDTH, COLOR, GROUP, MOUNT, C, uid, VIEW_HEIGHT };
