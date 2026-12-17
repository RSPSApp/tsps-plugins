"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const { before, test } = require("node:test");
const { CachePipeline } = require("../dist/game/cache/CachePipeline");
const { CacheIndexDat2 } = require("../dist/game/cache/codec/rs/cache/CacheIndex");
const { IndexType } = require("../dist/game/cache/codec/rs/cache/IndexType");
const { RegionManager } = require("../dist/game/collision/RegionManager");
const { GroundItemSpawnDefinitionLoader } = require("../dist/game/definition/loader/impl/GroundItemSpawnDefinitionLoader");
const { MapObjects } = require("../dist/game/entity/impl/object/MapObjects");
const { World } = require("../dist/game/World");
const { PluginManager } = require("../dist/plugins/PluginManager");
const QuestRuntime = require("../plugins/quests/QuestRuntime");
const { ID } = require("../plugins/items/diabloitems/Progress.DiabloItems");
const Book = require("../plugins/items/diabloitems/Book.DiabloItems");
const BookPanel = require("../plugins/items/diabloitems/BookPanel.DiabloItems");
const Registry = require("../plugins/items/diabloitems/Registry.DiabloItems");
const { DATA } = Registry;
const lore = require("../plugins/items/data/diablo-book-lore.json");

const INDEXED_BOOK = 680;
const uid = child => (INDEXED_BOOK << 16) | child;
const TITLE = "The Enchanter's Fieldbook";
const unstyled = text => text.replace(/<\/?u>|<\/?col(?:=[0-9a-f]{6})?>/g, "");
let fonts;
let effectFont;
let widgets;
let core;

before(async () => {
  await CachePipeline.initialize(path.resolve(__dirname, ".."));
  core = PluginManager.getCoreApi();
  const store = CachePipeline.getStore();
  const fontIndex = CacheIndexDat2.fromStore(IndexType.DAT2.fonts, store);
  fonts = fontIndex.getFile(497, 0).data;
  effectFont = fontIndex.getFile(BookPanel.FONT, 0).data;
  widgets = CacheIndexDat2.fromStore(IndexType.DAT2.interfaces, store);
  QuestRuntime.registerQuestWidgets(PluginManager.createApi("Quests"));
  Book(PluginManager.createApi("DiabloItems"));
  RegionManager.init();
  assert.equal(new GroundItemSpawnDefinitionLoader().load(), true);
  PluginManager.emitServerStartup({ timestamp: Date.now() });
});

test("the Fieldbook has a readable definition and no public spawn between the Varrock anvils", () => {
  const [x, y, z] = [3188, 3425, 0];
  assert.ok(!World.getItems().some(spawn => spawn.getItem().getId() === ID.FIELDBOOK));
  assert.ok(RegionManager.canMove(x - 1, y, x, y, z, 1, 1, null));
  for (const dy of [-1, 1]) {
    const objects = MapObjects.mapObjects.get(MapObjects.getHash(x, y + dy, z)) ?? [];
    assert.ok(objects.some(object => core.CacheDefinitions.getObject(object.getId()).name === "Anvil"));
  }

  const id = ID.FIELDBOOK;
  const type = core.CacheDefinitions.getItem(id);
  assert.equal(type.name, TITLE);
  assert.equal(type.inventoryActions[0], "Read");
  assert.ok(type.model > 0);
  const clientDatasets = core.CacheDefinitions.getCustomDefinitionDatasets();
  assert.ok(clientDatasets.some(dataset => dataset.key === "customDefinitionsAppend" &&
    dataset.rows.some(row => row.id === id && row.fields.name === TITLE)));
});

test("the index reaches every spread and every line fits the cache", () => {
  const { spreads, spreadOf, indexControl } = Book.createBook(fonts, DATA, effectFont);
  assert.equal(indexControl.text, "Index");
  const widget = child => Buffer.from(widgets.getFile(INDEXED_BOOK, child).data);
  const width = Math.min(...[44, 60, 76, 92].map(child => widget(child).readUInt16BE(8)));
  const reached = new Set([0]);
  const pending = [0];
  while (pending.length) {
    const spread = pending.pop();
    for (const page of spreads[spread]) {
      assert.equal(page.length, 15);
      for (const row of page) {
        const text = unstyled(typeof row === "string" ? row : row.index);
        const pixels = [...text.replaceAll("<lt>", "<").replaceAll("<gt>", ">")]
          .reduce((sum, character) => sum + fonts[character.charCodeAt(0)], 0);
        assert.ok(pixels <= width, `Page ${spread + 1}: ${text}`);
        if (!row.index) continue;
        assert.notEqual(unstyled(row.index), "Index", "the native header supplies the sole Index control");
        const destination = spreadOf(row.index);
        assert.ok(Number.isInteger(destination) && destination >= 0 && destination < spreads.length, row.index);
        if (reached.has(destination)) continue;
        reached.add(destination);
        pending.push(destination);
      }
    }
  }
  assert.equal(reached.size, spreads.length);
  // Cached navigation widgets use the pause-button flag, so their native clicks take the
  // dialogue_continue route to emitInterfaceActionClick.
  for (const child of [9, 77, 91, 93, 107, 108, 110]) {
    const data = widget(child);
    const flagsOffset = data[1] === 4 ? data.indexOf(0, 21) + 1 + 8 : 19 + 5;
    assert.equal(data.readUIntBE(flagsOffset, 3) & 1, 1, String(child));
  }
});

test("chapter directories split the alphabet into counted groups", () => {
  const { spreads, spreadOf, panels } = Book.createBook(fonts, DATA, effectFont);
  const chapterSizes = new Map([
    ["Equipment sets", DATA.sets.length],
    ["Prefixes", DATA.affixes.filter(affix => affix.type === "prefix" && !Registry.isCurse(affix)).length],
    ["Suffixes", DATA.affixes.filter(affix => affix.type === "suffix" && !Registry.isCurse(affix)).length],
    ["Curses", DATA.affixes.filter(affix => Registry.isCurse(affix)).length],
    ["Uniques", DATA.uniques.length],
  ]);
  const directoryLinks = ([left, right]) => {
    const links = [...left, ...right].filter(row => row.index);
    const header = unstyled(left[0]);
    assert.deepEqual(left.slice(2).filter(Boolean), links.slice(0, 13), header);
    assert.deepEqual(right.filter(Boolean), links.slice(13), header);
    return links;
  };
  for (const [chapter, size] of chapterSizes) {
    const ranges = directoryLinks(spreads[spreadOf(`<u>${chapter}</u>`)]);
    const destinations = new Set();
    for (const { index } of ranges) {
      const count = Number(unstyled(index).match(/\((\d+)\)$/)?.[1]);
      assert.ok(count > 0 && count <= 13, index);
      const members = directoryLinks(spreads[spreadOf(index)]);
      assert.equal(members.length, count, index);
      for (const member of members) {
        const destination = spreadOf(member.index);
        assert.ok(panels.has(destination) && !destinations.has(destination), member.index);
        destinations.add(destination);
      }
    }
    assert.equal(destinations.size, size, chapter);
  }
});

test("a full directory continues from the first line of the right page", () => {
  const uniques = Array.from({ length: 28 }, (_, i) => {
    const name = `Amber ${String(i + 1).padStart(2, "0")}`;
    return { ...DATA.uniques[0], id: name, name };
  });
  const { spreads, spreadOf } = Book.createBook(fonts, { affixes: [], sets: [], uniques }, effectFont);
  const [left, right] = spreads[spreadOf("<u>Uniques</u>")];
  const label = row => row.index ? unstyled(row.index) : row;
  assert.deepEqual(left.slice(2).map(label), uniques.slice(0, 13).map(item => item.name));
  assert.deepEqual(right.map(label), uniques.slice(13).map(item => item.name));
});

test("each catalog entry keeps all its effects on one facing panel", () => {
  const { spreads, panels } = Book.createBook(fonts, DATA, effectFont);
  const entries = new Map();
  for (const [index, panel] of panels) {
    const [left, right] = spreads[index];
    const name = unstyled(left[0]);
    assert.ok(left.slice(2).some(Boolean), name);
    assert.doesNotMatch(left.slice(2).join(" "), /%|pieces worn|\b(?:cooldown|ticks?|chance|damage taken)\b/i, name);
    assert.ok(right.every(line => line === ""), name);
    for (const line of panel.lines) {
      const visible = unstyled(line).replaceAll("<lt>", "<").replaceAll("<gt>", ">").replaceAll("\u00a0", " ");
      const pixels = [...visible].reduce((sum, char) => sum + (effectFont[char.charCodeAt(0)] ?? 12), 0);
      assert.ok(pixels <= BookPanel.TEXT_WIDTH, `${name}: ${visible}`);
    }
    const heading = left.slice(0, 2).filter(line => line.startsWith("<u>")).map(unstyled).join(" ");
    const entry = entries.get(heading) ?? [];
    entry.push(panel);
    entries.set(heading, entry);
  }

  const expectedCounts = new Map();
  for (const definition of [...DATA.affixes, ...DATA.uniques, ...DATA.sets]) {
    expectedCounts.set(definition.name, (expectedCounts.get(definition.name) ?? 0) + 1);
  }
  for (const [name, count] of expectedCounts) assert.equal(entries.get(name)?.length, count, name);

  for (const set of DATA.sets) {
    const panel = entries.get(set.name)[0];
    assert.equal(panel.heading, "Set reference");
    const effects = panel.lines.map(unstyled).join(" ").replace(/ +/g, " ");
    for (const piece of set.pieces) assert.ok(effects.includes(piece.name), piece.name);
    for (const bonus of set.bonuses) assert.ok(effects.includes(`${bonus.pieces} pieces worn`), set.name);
  }
  const text = [...panels.values()].flatMap(panel => panel.lines).map(unstyled).join(" ").replace(/ +/g, " ");
  const ember = entries.get("Ember-etched")[0].lines.map(unstyled).join(" ");
  assert.match(ember, /Deals fire damage\. Gain 40% of the target's fire weakness as a damage bonus\./);
  assert.equal(ember.match(/fire damage/g)?.length, 1, "the Fieldbook skips the separate workshop summary");
  assert.match(text, /16% chance.*killing|16% chance.*kill/i);
  assert.doesNotMatch(text, /hitsplat|watch for|black-and-red/i);
  const rupture = entries.get("of Rupture")[0].lines.join(" ");
  const temple = entries.get("Temple Knight Reliquary")[0].lines;
  assert.ok(rupture.includes(`<col=${BookPanel.COLOR.number}>7%</col>`));
  assert.ok(rupture.includes(`<col=${BookPanel.COLOR.drawback}>+2%</col> damage taken`));
  assert.ok(temple.includes(`\u00a0\u00a0\u00a0<col=${BookPanel.COLOR.benefit}>-3%</col> damage taken`));
  for (const name of ["Relentless", "Wraith Needle"]) {
    const effects = entries.get(name)[0].lines.map(unstyled).join(" ");
    assert.match(effects, /3 ticks between attacks.*90%.*new ticks.*old ticks.*8% lower accuracy roll/i, name);
  }
  assert.match(entries.get("Glyphbound")[0].lines.map(unstyled).join(" "), /Excludes powered staves/);
});

test("each affix, curse, Unique and set renders a distinct account under a distinct name", () => {
  const { spreads, spreadOf } = Book.createBook(fonts, DATA, effectFont);
  const names = new Set();
  const stories = new Set();
  const normalize = text => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  for (const chapter of ["affixes", "uniques", "sets"]) {
    const accounts = lore[chapter];
    assert.deepEqual(Object.keys(accounts).sort(), DATA[chapter].map(definition => definition.id).sort());
    for (const { id, name } of DATA[chapter]) {
      assert.ok(!names.has(normalize(name)), name);
      names.add(normalize(name));
      const spread = spreadOf(`<u>${name}</u>`);
      assert.ok(Number.isInteger(spread), name);
      const account = spreads[spread][0].slice(2).join(" ").trim();
      assert.equal(account, accounts[id], name);
      assert.ok(!stories.has(normalize(account)), name);
      stories.add(normalize(account));
    }
  }
});

test("Read, a chapter link and the compact native Index button open the right spreads", () => {
  const texts = new Map();
  const hidden = new Map();
  const positions = new Map();
  const mounted = new Map();
  let currentInterface = -1;
  const animations = [];
  const sender = {
    sendString: (text, component) => texts.set(component, text),
    sendInterfaceDisplayState: (component, hide) => hidden.set(component, hide),
    sendInterfacePosition: (component, x, y) => positions.set(component, [x, y]),
    sendInterface: id => { currentInterface = id; },
    sendSubInterface: (target, groupId, _type, options) => mounted.set(target, { groupId, options }),
    getSubInterfaceAt: target => mounted.get(target),
    closeSubInterface: target => mounted.delete(target),
    sendInterfaceScript: () => {},
    sendConfig: () => {},
  };
  const player = {
    getPacketSender: () => sender,
    getInterfaceId: () => currentInterface,
    performAnimation: animation => animations.push(animation.getId()),
    performGraphic: () => {},
  };
  const item = new core.Item(ID.FIELDBOOK);
  const read = () => PluginManager.emitItemAction({ player, item, itemId: item.getId(), slot: 0, clickType: 1, handled: false });
  function click(child) {
    assert.equal(hidden.get(uid(child)), false, `component ${child} is visible`);
    return PluginManager.emitInterfaceActionClick({
      player, buttonId: uid(child), groupId: INDEXED_BOOK, childId: child, action: -1, handled: false,
    });
  }
  const select = label => {
    const entry = [...texts].find(([id, text]) => hidden.get(id) === false &&
      (id & 0xffff) >= 77 && (id & 0xffff) <= 107 &&
      (label instanceof RegExp ? label.test(unstyled(text)) : unstyled(text) === label));
    assert.ok(entry, `no visible link for ${label}`);
    assert.equal(click(entry[0] & 0xffff), true);
  };
  assert.equal(read(), true);
  assert.equal(currentInterface, INDEXED_BOOK);
  assert.equal(texts.get(uid(6)), TITLE);
  assert.equal(animations[0], core.CacheDefinitions.getSeqId("human_readbook"));
  assert.equal(hidden.get(uid(108)), true);
  assert.equal(mounted.has(BookPanel.MOUNT), false);

  select("Prefixes");
  assert.equal(texts.get(uid(45)), "<u>Prefixes</u>");
  const book = Book.createBook(fonts, DATA, effectFont);
  function selectFromChapter(chapter, entry) {
    const destination = book.spreadOf(`<u>${entry}</u>`);
    const ranges = book.spreads[book.spreadOf(`<u>${chapter}</u>`)].flat().filter(row => row.index);
    const range = ranges.find(row => book.spreads[book.spreadOf(row.index)].flat()
      .some(link => link.index && book.spreadOf(link.index) === destination));
    select(unstyled(range.index));
    select(entry);
  }
  selectFromChapter("Prefixes", "Ember-etched");
  assert.equal(texts.get(uid(45)), "<u>Ember-etched</u>");
  assert.equal(texts.get(uid(61)), "");
  assert.equal(mounted.get(BookPanel.MOUNT)?.groupId, BookPanel.GROUP);
  assert.equal(texts.get(BookPanel.uid(BookPanel.C.heading)), "Effects");
  assert.equal(hidden.get(BookPanel.uid(BookPanel.C.bar)), true);
  assert.equal(texts.get(uid(9)), "Index");
  assert.deepEqual(positions.get(uid(9)), [book.indexControl.x, book.indexControl.y]);
  assert.equal(click(9), true);
  assert.equal(texts.get(uid(45)), "<u>Contents</u>");
  assert.equal(hidden.get(uid(9)), true);
  assert.equal(mounted.has(BookPanel.MOUNT), false);
  function openSet() {
    select("Equipment sets");
    selectFromChapter("Equipment sets", "Temple Knight Reliquary");
    const mount = mounted.get(BookPanel.MOUNT);
    const contentHeight = Number(texts.get(BookPanel.uid(BookPanel.C.height)));
    const bar = BookPanel.uid(BookPanel.C.bar);
    const view = BookPanel.uid(BookPanel.C.view);
    assert.equal(mount?.groupId, BookPanel.GROUP);
    assert.equal(hidden.get(bar), false);
    assert.ok(contentHeight > BookPanel.VIEW_HEIGHT);
    assert.equal(BookPanel.definition.native, true);
    assert.deepEqual(mount.options.postScripts, [
      { scriptId: 7631, args: [contentHeight, bar, view] },
      { scriptId: 72, args: [bar, view, 0] },
    ]);
  }
  assert.equal(click(110), true);
  assert.equal(texts.get(uid(45)), "<u>Affixes and rarity</u>");
  assert.equal(click(108), true);
  assert.equal(texts.get(uid(45)), "<u>Contents</u>");
  openSet();
  const openDiary = () => QuestRuntime.openIndexedBook(player, { title: "A diary", spreads: [[[], []], [[], []]] });
  openDiary();
  assert.equal(mounted.has(BookPanel.MOUNT), false);
  assert.equal(click(110), true);
  assert.equal(texts.get(uid(9)), "First Page");
  assert.deepEqual(positions.get(uid(9)), [35, 4], "an ordinary book restores the cache position");
  assert.equal(read(), true);
  openSet();
  PluginManager.emitCustomEvent("interface:closed", { player, interfaceId: INDEXED_BOOK });
  assert.equal(mounted.has(BookPanel.MOUNT), false);
  assert.equal(PluginManager.emitInterfaceActionClick({
    player, buttonId: uid(110), groupId: INDEXED_BOOK, childId: 110, action: -1, handled: false,
  }), false);
  openDiary();
  assert.equal(click(110), true);
  assert.equal(texts.get(uid(9)), "First Page");
  assert.deepEqual(positions.get(uid(9)), [35, 4]);
});
