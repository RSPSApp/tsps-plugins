"use strict";

const { createWidgetGroup, FLAG_OP1 } = require("../helpers/widgetGroup");
const ctx = require("./Context.GhostHousing");
const { COLOUR, HIDDEN, geometry, box, text, sprite, etchedBox, escapeText } = require("./Style.GhostHousing");
const { CAPACITY } = require("./StallDisplay.GhostHousing");

const GROUP = 30027;
const MAIN_MODAL = (161 << 16) | 16;
const ROW_HEIGHT = 38;
const FIXED_VIEW_HEIGHT = 180;
const ROW_WIDTH = 448;
const FIXED_HEIGHT = 316;
const MAX_HEIGHT = FIXED_HEIGHT - FIXED_VIEW_HEIGHT + CAPACITY * ROW_HEIGHT;
const LIST_TOP = 64;
const DOCK_HEIGHT = 52;
const BOTTOM_INSET = 11;
const DOCK_GAP = 5;
const BANK_BUTTON = [1141, 1142, 1143, 1144, 1145, 1146, 1147, 1148, 1149];
const C = {
  ROOT: 0, PANEL: 1, FRAME: 2, LIST: 7, VIEW: 20, SCROLLBAR: 21, HEIGHT: 22, DOCK: 23,
  EMPTY: 42, TIP: 43, BALANCE_TITLE: 44, BALANCE: 45, CLAIM: 46, FIRST_ROW: 100,
};
const sessions = new WeakMap();
const uid = id => (GROUP << 16) | id;
const rowId = (slot, child = 0) => (child ? 200 + slot * 32 + child : C.FIRST_ROW + slot);
const buttonHover = id => id * 10 + 9;
const buttonText = id => id * 10 + 10;
const buttonHitbox = id => id * 10 + 11;
const formatNumber = number => number.toLocaleString("en-US");
const gp = number => `${formatNumber(number)} gp`;

function definition() {
  const { widgets, add } = createWidgetGroup(GROUP);
  const root = add(C.ROOT, -1, { widthMode: 1, heightMode: 1 });
  const panel = add(C.PANEL, root, {
    rawWidth: 494, width: 494, rawHeight: 18, heightMode: 1, maxHeight: MAX_HEIGHT,
    xPositionMode: 1, yPositionMode: 1, noClickThrough: true,
  });
  add(C.FRAME, panel, { widthMode: 1, heightMode: 1 });
  const rect = (id, parent, x, y, w, h, color, options) => add(id, parent, box(x, y, w, h, { color, ...options }));
  const graphic = (id, parent, x, y, w, h, spriteId, options) => add(id, parent, sprite(x, y, w, h, spriteId, options));
  const label = (id, parent, x, y, w, h, value, options) => add(id, parent, text(x, y, w, h, value, { fontId: 495, ...options }));
  const divider = (id, parent, x, y, h, options) => {
    rect(id, parent, x, y, 1, h, COLOUR.outer, options);
    rect(id + 1, parent, x + 1, y, 1, h, COLOUR.inner, options);
  };
  const button = (id, parent, x, y, w, h, corner, value, hidden) => {
    const layer = add(id, parent, geometry(x, y, w, h, hidden));
    const coords = (size) => [0, corner, size - corner];
    const left = coords(w);
    const top = coords(h);
    const widths = [corner, w - 2 * corner, corner];
    const heights = [corner, h - 2 * corner, corner];
    BANK_BUTTON.forEach((spriteId, index) => {
      const row = Math.floor(index / 3);
      const col = index % 3;
      graphic(id * 10 + index, layer, left[col], top[row], widths[col], heights[row], spriteId,
        { spriteTiling: row === 1 || col === 1 });
    });
    const hover = buttonHover(id);
    rect(hover, layer, 1, 1, w - 2, h - 2, COLOUR.white, { opacity: 228, ...HIDDEN });
    label(buttonText(id), layer, 0, 0, w, h, value, {
      xTextAlignment: 1, textColor: COLOUR.orange,
    });
    rect(buttonHitbox(id), layer, 0, 0, w, h, COLOUR.white, {
      opacity: 254, flags: FLAG_OP1, actions: [value],
      onMouseOver: [69, 0, uid(hover)], onMouseLeave: [69, 1, uid(hover)],
    });
  };

  etchedBox(add, panel, 3, 12, 36, 470, 26);
  rect(6, panel, 14, 38, 466, 22, COLOUR.header, { opacity: 160 });
  const stretch = { heightMode: 1 };
  const list = add(C.LIST, panel, geometry(12, LIST_TOP, 470, LIST_TOP + DOCK_GAP + DOCK_HEIGHT + BOTTOM_INSET, stretch));
  rect(8, list, 2, 2, 466, 4, COLOUR.tint, { opacity: 195, ...stretch });
  rect(9, list, 0, 0, 470, 0, COLOUR.outer, { filled: false, ...stretch });
  rect(10, list, 1, 1, 468, 2, COLOUR.inner, { filled: false, ...stretch });
  divider(11, list, 450, 2, 4, stretch);
  const view = add(C.VIEW, list, {
    ...geometry(2, 2, ROW_WIDTH, 4, stretch), scrollWidth: ROW_WIDTH,
  });
  add(C.SCROLLBAR, list, geometry(452, 2, 16, 4, { noClickThrough: true, ...stretch }));
  label(C.HEIGHT, panel, 0, 0, 0, 0, "0", HIDDEN);
  const dock = add(C.DOCK, panel, geometry(12, BOTTOM_INSET, 470, DOCK_HEIGHT, { yPositionMode: 2 }));
  etchedBox(add, dock, 13, 0, 0, 470, DOCK_HEIGHT);
  rect(16, dock, 2, 2, 158, 48, COLOUR.recessed, { opacity: 120 });
  divider(17, dock, 160, 2, 48);
  graphic(19, dock, 11, 13, 20, 18, 1112);
  const column = { textColor: COLOUR.orange };
  label(36, panel, 23, 38, 200, 22, "Item", column);
  label(37, panel, 235, 38, 80, 22, "Quantity", { ...column, xTextAlignment: 2 });
  label(38, panel, 320, 38, 88, 22, "Listing price", { ...column, xTextAlignment: 2 });
  label(C.EMPTY, list, 14, -13, 422, 34, "There is nothing for sale.", {
    textColor: COLOUR.muted, xTextAlignment: 1, yPositionMode: 1, ...HIDDEN,
  });
  label(C.TIP, dock, 172, 2, 158, 48, "Each listing is sold as a full lot.", { fontId: 494, textColor: COLOUR.muted });
  label(C.BALANCE_TITLE, dock, 38, 9, 116, 13, "Listings", { fontId: 494, textColor: COLOUR.muted });
  label(C.BALANCE, dock, 38, 24, 116, 14, "", { textColor: COLOUR.gold });
  button(C.CLAIM, dock, 337, 8, 122, 36, 6, "Collect coins", HIDDEN);

  for (let slot = 0; slot < CAPACITY; slot++) {
    const row = add(rowId(slot), view, geometry(0, slot * ROW_HEIGHT, ROW_WIDTH, ROW_HEIGHT, HIDDEN));
    rect(rowId(slot, 1), row, 0, 0, ROW_WIDTH, ROW_HEIGHT, slot % 2 ? COLOUR.odd : COLOUR.even,
      { opacity: slot % 2 ? 175 : 210 });
    graphic(rowId(slot, 2), row, 4, 1, 40, 36, 1120);
    graphic(rowId(slot, 3), row, 6, 3, 36, 32, -1, {
      borderType: 1, graphicShadow: 0x333333, shadowColor: 0x333333, itemQuantityMode: 0,
    });
    label(rowId(slot, 4), row, 50, 0, 165, ROW_HEIGHT, "", { lineHeight: 12 });
    label(rowId(slot, 5), row, 221, 0, 80, ROW_HEIGHT, "", { fontId: 494, xTextAlignment: 2 });
    label(rowId(slot, 6), row, 306, 0, 88, ROW_HEIGHT, "", { fontId: 494, xTextAlignment: 2, textColor: COLOUR.gold });
    button(rowId(slot, 7), row, 398, 7, 48, 24, 4, "Buy", HIDDEN);
  }
  return {
    groupId: GROUP, widgets,
    scroll: [{
      viewComponent: C.VIEW, scrollbarComponent: C.SCROLLBAR, contentHeightComponent: C.HEIGHT,
      contentHeight: 0, resetOnComponents: [],
    }],
  };
}

function showButton(sender, id, caption, visible) {
  sender.sendInterfaceDisplayState(uid(id), !visible);
  sender.sendInterfaceDisplayState(uid(buttonHover(id)), true);
  if (visible) {
    sender.sendString(caption, uid(buttonText(id)));
    sender.sendInterfaceActions(uid(buttonHitbox(id)), [caption]);
  }
}

function render(player, view) {
  const sender = player.getPacketSender();
  const count = view.listings.filter(Boolean).length;
  sender.sendString(String(view.listings.length * ROW_HEIGHT), uid(C.HEIGHT));
  sender.sendString(view.manage ? "Use an item on the stall to list it." : "Each listing is sold as a full lot.", uid(C.TIP));
  sender.sendString(view.manage ? "Uncollected coins" : "Listings", uid(C.BALANCE_TITLE));
  sender.sendString(view.manage ? gp(view.proceeds) : `${count} / ${CAPACITY}`, uid(C.BALANCE));
  sender.sendInterfaceDisplayState(uid(C.EMPTY), view.manage || count > 0);
  showButton(sender, C.CLAIM, "Collect coins", view.manage && view.proceeds > 0 && typeof view.claim === "function");

  for (let slot = 0; slot < CAPACITY; slot++) {
    const listing = view.listings[slot];
    const visible = view.manage || !!listing;
    sender.sendInterfaceDisplayState(uid(rowId(slot)), !visible);
    if (!visible) continue;
    sender.sendInterfaceDisplayState(uid(rowId(slot, 3)), !listing);
    sender.sendString(listing ? escapeText(listing.name) : "<col=b8afa0>Empty slot</col>", uid(rowId(slot, 4)));
    sender.sendString(listing ? formatNumber(listing.quantity) : "", uid(rowId(slot, 5)));
    sender.sendString(listing ? gp(listing.price) : "", uid(rowId(slot, 6)));
    if (listing) sender.sendItemOnInterface(uid(rowId(slot, 3)), listing.itemId, 0, 1);
    showButton(sender, rowId(slot, 7), view.manage ? "Remove" : "Buy", !!listing);
  }
}

function run(player, action) {
  try {
    Promise.resolve(action()).catch(error => player.sendMessage(error.message));
  } catch (error) {
    player.sendMessage(error.message);
  }
}

function quantityAndName(listing) {
  return `${formatNumber(listing.quantity)} x ${escapeText(listing.name)}`;
}

function select(player, view, listing, back) {
  const action = view.manage ? view.remove : view.buy;
  if (typeof action !== "function") return;
  const item = quantityAndName(listing);
  const title = view.manage ? `Remove ${item} from the stall?` : `Buy ${item} for ${gp(listing.price)}?`;
  ctx.api.sendMultiChatboxPrompt(player, title,
    view.manage ? "Remove listing" : "Buy listing", () => run(player, () => action(listing)),
    "Go back", back);
}

function show(player, view) {
  if (player.getInterfaceId() !== GROUP) {
    player.setInterfaceId(GROUP);
    const sender = player.getPacketSender();
    sender.sendInterfaceScript(917, [-1, -3]);
    sender.sendSubInterface(MAIN_MODAL, GROUP, 0, { postScripts: [
      { scriptId: 917, args: [-1, -3] },
      { scriptId: 227, args: [uid(C.FRAME), view.manage ? "Manage market stall" : "Market stall"] },
    ] });
  }
  sessions.set(player, view);
  render(player, view);
}

function open(player, { manage, listings, proceeds = 0, buy, remove, claim }) {
  const rows = Array(CAPACITY).fill(null);
  for (const [index, listing] of listings.entries()) {
    if (!listing) continue;
    const slot = listing.slot ?? index;
    if (Number.isInteger(slot) && slot >= 0 && slot < CAPACITY) rows[slot] = Object.freeze({ ...listing });
  }
  show(player, { manage, listings: manage ? rows : rows.filter(Boolean), proceeds, buy, remove, claim });
}

function click(event) {
  if (event.groupId !== GROUP && event.buttonId >>> 16 !== GROUP) return;
  event.handled = true;
  const { player } = event;
  if (event.action !== 1 || event.scriptTrigger || player.getInterfaceId() !== GROUP) return;
  const view = sessions.get(player);
  if (!view) return;
  const child = event.childId ?? (event.buttonId & 65535);
  if (child === buttonHitbox(C.CLAIM) && view.manage && view.proceeds > 0 && typeof view.claim === "function") {
    run(player, view.claim);
    return;
  }
  for (let slot = 0; slot < CAPACITY; slot++) {
    if (child === buttonHitbox(rowId(slot, 7)) && view.listings[slot]) {
      select(player, view, view.listings[slot], () => show(player, view));
      return;
    }
  }
}

function closed({ player, interfaceId }) {
  if (interfaceId === GROUP) sessions.delete(player);
}

module.exports = { GROUP, CAPACITY, definition, open, click, closed };
