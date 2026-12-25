"use strict";

const { TYPE_RECTANGLE, TYPE_GRAPHIC, TYPE_TEXT, FLAG_OP1 } = require("../helpers/widgetGroup");

const COLOUR = Object.freeze({
  orange: 0xff981f, activeOrange: 0xffa82f, gold: 0xffb83f, white: 0xffffff,
  parchment: 0xe8dfd0, muted: 0xb8afa0, outer: 0x383023, inner: 0x5a5245,
  tint: 0x1e1913, header: 0x1a1510, recessed: 0x16120d,
  even: 0x3a3228, odd: 0x2b251d, crimson: 0x5c1a14, crimsonRim: 0x823028,
});
const HIDDEN = { hidden: true, isHidden: true };

function geometry(x, y, w, h, extra) {
  return { rawX: x, rawY: y, rawWidth: w, rawHeight: h, width: w, height: h, ...extra };
}

function box(x, y, w, h, extra) {
  return { type: TYPE_RECTANGLE, ...geometry(x, y, w, h), filled: true, color: COLOUR.tint, ...extra };
}

function text(x, y, w, h, value = "", extra) {
  return { type: TYPE_TEXT, ...geometry(x, y, w, h), fontId: 494, textColor: COLOUR.parchment,
    textShadowed: true, yTextAlignment: 1, text: value, ...extra };
}

function sprite(x, y, w, h, spriteId, extra) {
  return { type: TYPE_GRAPHIC, ...geometry(x, y, w, h), spriteId, ...extra };
}

function etchedBox(add, parent, id, x, y, w, h, fill = true) {
  if (fill) add(id, parent, box(x + 2, y + 2, w - 4, h - 4, { opacity: 195 }));
  add(id + 1, parent, box(x, y, w, h, { color: COLOUR.outer, filled: false }));
  add(id + 2, parent, box(x + 1, y + 1, w - 2, h - 2, { color: COLOUR.inner, filled: false }));
}

function bankPill(add, parent, id, w, h, active = false) {
  const c = 4;
  const widths = [c, w - 2 * c, c], heights = [c, h - 2 * c, c];
  const xs = [0, c, w - c], ys = [0, c, h - c];
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
    const offset = row * 3 + col;
    add(id + offset, parent, sprite(xs[col], ys[row], widths[col], heights[row],
      (active ? 1150 : 1141) + offset, { spriteTiling: row === 1 || col === 1 }));
  }
}

const bankActiveComponent = id => 2000 + id * 24 + 20;

function bankButton(add, parent, id, caption, x, y, w, h, extra = {}, selectable = false) {
  const frame = add(id, parent, geometry(x, y, w, h, extra));
  const base = 2000 + id * 24;
  const idle = add(base, frame, { widthMode: 1, heightMode: 1 });
  bankPill(add, idle, base + 1, w, h);
  if (selectable) {
    const active = add(bankActiveComponent(id), frame, { widthMode: 1, heightMode: 1, ...HIDDEN });
    bankPill(add, active, base + 10, w, h, true);
  }
  const label = add(base + 21, frame, { widthMode: 1, heightMode: 1 });
  return add(id + 1, label, text(0, 0, w, h, caption,
    { fontId: 495, textColor: COLOUR.orange, mouseOverColor: COLOUR.white, xTextAlignment: 1,
      actions: [caption], flags: FLAG_OP1 }));
}

function shortTab(add, parent, id, cap, middle) {
  add(id, parent, sprite(0, 0, 20, 21, cap));
  add(id + 1, parent, sprite(20, 0, 40, 21, middle, { widthMode: 1, spriteTiling: true }));
  add(id + 2, parent, sprite(0, 0, 20, 21, cap,
    { xPositionMode: 2, flippedH: true, horizontalFlip: true }));
}

function escapeText(value) {
  return String(value ?? "").replace(/[<>]/g, character => character === "<" ? "<lt>" : "<gt>");
}

module.exports = { COLOUR, HIDDEN, geometry, box, text, sprite, etchedBox, bankButton, bankActiveComponent, shortTab, escapeText };
