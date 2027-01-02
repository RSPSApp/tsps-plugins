"use strict";

// Windows in the look of Old School: its frame (script 227), its buttons, fonts and insets.

/** One set for each game: `game` is its Game.js, which knows the names of its things. */
module.exports = ({ main, core }) => {
  const FONT = { small: 494, normal: 495, bold: 496, fancy: 497 };
  const COLOUR = { title: 0xff981f, white: 0xffffff, grey: 0x9f9f9f, green: 0x0dc10d, yellow: 0xffff00, blue: 0x66aaff, red: 0xff4040, dark: 0x0e0e0c, light: 0x474745 };
  const FRAME_SCRIPT = 227, FRAME = 2, BACK = 3, BUTTON = 1141, CORNER = 6;
  const MAIN_MODAL = 161 << 16 | 16, HUD = 161 << 16 | 8;
  const uid = (group, component) => group << 16 | component;
  /** The flags that let a click on the first `n` options through. */
  const ops = (actions) => ({ actions, flags: actions.reduce((bits, _action, index) => bits | 1 << index + 1, 0) });
  const titles = new Map(), texts = new WeakMap();

  function board(group, width, height, { centred = true, x = 0, y = 0 } = {}) {
    const { TYPE_RECTANGLE, TYPE_TEXT, TYPE_GRAPHIC, TYPE_MODEL, createWidgetGroup } = main().widgets;
    const { widgets, add } = createWidgetGroup(group);
    const box = (left, top, w, h) => ({ rawX: left, rawY: top, rawWidth: w, rawHeight: h, x: left, y: top, width: w, height: h });
    const root = add(0, -1, { ...box(x, y, width, height), ...centred ? { xPositionMode: 1, yPositionMode: 1 } : {} });
    let next = 1000;
    const back = add(BACK, root, box(0, 0, width, height)), at = (component) => component ?? next++;
    return {
      widgets, root, back, group,
      layer: (left, top, w, h, component, more) => add(at(component), root, { ...box(left, top, w, h), ...more }),
      image: (sprite, left, top, w, h, { parent = root, component, ...more } = {}) => add(at(component), parent, { ...box(left, top, w, h), type: TYPE_GRAPHIC, spriteId: sprite ?? -1, ...more }),
      text: (text, left, top, w, h, { parent = root, component, ...more } = {}) => add(at(component), parent, { ...box(left, top, w, h), type: TYPE_TEXT, text, fontId: FONT.small, textShadowed: true, xTextAlignment: 1, yTextAlignment: 1, textColor: COLOUR.title, color: more.textColor ?? COLOUR.title, ...more }),
      fill: (left, top, w, h, { parent = root, component, ...more } = {}) => add(at(component), parent, { ...box(left, top, w, h), type: TYPE_RECTANGLE, filled: true, color: 0, ...more }),
      model: (model, left, top, w, h, { parent = root, component, ...more } = {}) => add(at(component), parent, { ...box(left, top, w, h), type: TYPE_MODEL, modelId: model, ...more }),
    };
  }

  /** A button of nine images with a text on it; the text over the whole of it takes the click. */
  function button({ layer, image, text }, label, x, y, w, h, component, actions) {
    const parent = layer(x, y, w, h);
    const wide = [[0, CORNER], [CORNER, w - 2 * CORNER], [w - CORNER, CORNER]], high = [[0, CORNER], [CORNER, h - 2 * CORNER], [h - CORNER, CORNER]];
    high.forEach(([top, tall], row) => wide.forEach(([left, broad], column) => image(BUTTON + row * 3 + column, left, top, broad, tall, { parent, spriteTiling: true })));
    text(label, 0, 0, w, h, { parent, component, ...ops(actions) });
  }

  /** A dark inset with the double line of Old School's lists. */
  function well({ fill, back }, x, y, w, h) {
    fill(x, y, w, h, { parent: back, opacity: 200, transparency: 200 });
    fill(x, y, w, h, { parent: back, filled: false, color: COLOUR.dark });
    fill(x + 1, y + 1, w - 2, h - 2, { parent: back, filled: false, color: COLOUR.light });
  }

  function register(api, tools, { title, scroll, overlay } = {}) {
    if (title) titles.set(tools.group, title);
    api.registerCustomInterface({ groupId: tools.group, widgets: tools.widgets, ...title && { title }, ...scroll && { scroll }, ...overlay && { overlay: true } });
  }
  /** A framed window of the usual size. */
  function window(group, width = 488, height = 334) {
    const tools = board(group, width, height);
    tools.layer(0, 0, width, height, FRAME);
    return tools;
  }

  function open(player, group) {
    player.setInterfaceId(group);
    player.getPacketSender().sendSubInterface(MAIN_MODAL, group, 0, { postScripts: [{ scriptId: FRAME_SCRIPT, args: [uid(group, FRAME), titles.get(group)] }] });
  }
  const isOpen = (player, group) => player.getInterfaceId() === group;

  /** Writes a text, only when it is another one than the last time. */
  function write(player, group, component, text) {
    if (!texts.has(player)) texts.set(player, new Map());
    const last = texts.get(player), at = uid(group, component);
    if (last.get(at) === text) return;
    last.set(at, text);
    player.getPacketSender().sendString(text, at);
  }
  /** After a window opens again, its texts are those it was made with. */
  function forget(player, group) {
    for (const at of texts.get(player)?.keys() ?? []) if (at >>> 16 === group) texts.get(player).delete(at);
  }

  const huds = new WeakMap();
  function showHud(player, group) {
    if (huds.get(player) === group) return;
    huds.set(player, group);
    forget(player, group);
    player.getPacketSender().sendSubInterface(HUD, group, 1);
  }
  function hideHud(player) {
    if (!huds.delete(player)) return;
    if (player.isRegistered?.() !== false) player.getPacketSender().closeSubInterface(HUD);
  }

  /** A shop of its own points: a grid of four in a row. */
  const SHOP = { icon: 100, cost: 300, view: 50, bar: 51, balance: 60 };
  const COLUMNS = 4, CELL = 112, ROW = 62;
  function shop(api, group, title, rows, options, onPick, balance) {
    const tools = window(group), { layer, image, text, fill } = tools;
    well(tools, 10, 42, 468, 258);
    const lines = Math.ceil(rows.length / COLUMNS), view = layer(12, 44, 448, 254, SHOP.view, { scrollHeight: Math.max(254, lines * ROW) });
    layer(460, 44, 16, 254, SHOP.bar, { noClickThrough: true });
    for (let line = 0; line < lines; line++) fill(0, line * ROW, 448, ROW, { parent: view, opacity: line % 2 ? 235 : 255, transparency: line % 2 ? 235 : 255 });
    rows.forEach((row, index) => {
      const x = index % COLUMNS * CELL, y = Math.floor(index / COLUMNS) * ROW;
      image(null, x + 38, y + 2, 36, 32, { parent: view, component: SHOP.icon + index, itemId: row.item, itemQuantity: row.amount ?? 1, itemQuantityMode: (row.amount ?? 1) > 1 ? 1 : 0, borderType: 1, spriteShadow: 0x333333, name: `<col=ff9040>${row.name}`, ...ops(typeof options === "function" ? options(row) : options) });
      text(`${row.name}<br>${row.price}`, x, y + 34, 112, 26, { parent: view, component: SHOP.cost + index, lineHeight: 12 });
    });
    text("", 10, 304, 468, 20, { component: SHOP.balance, fontId: FONT.bold });
    register(api, tools, { title, scroll: [{ viewComponent: SHOP.view, scrollbarComponent: SHOP.bar, contentHeight: lines * ROW }] });
    api.onInterfaceActionButton(rows.map((_row, index) => uid(group, SHOP.icon + index)), (event) => {
      if (!isOpen(event.player, group)) return;
      event.handled = true;
      onPick(event.player, rows[(event.buttonId & 0xffff) - SHOP.icon], event.opId ?? event.action);
      write(event.player, group, SHOP.balance, balance(event.player));
    });
    return (player) => {
      forget(player, group);
      open(player, group);
      write(player, group, SHOP.balance, balance(player));
    };
  }

  return { FONT, COLOUR, board, button, well, window, register, open, isOpen, write, forget, showHud, hideHud, shop, ops, uid, core };
};
