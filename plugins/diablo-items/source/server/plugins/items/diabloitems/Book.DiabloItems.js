"use strict";

const Registry = require("./Registry.DiabloItems");
const BookPanel = require("./BookPanel.DiabloItems");
const lore = require("../data/diablo-book-lore.json");

const { ID } = require("./Progress.DiabloItems");

const TITLE = "The Enchanter's Fieldbook";
const SOURCE = "diablo-items-book";
// Indexed book 680 has 15 lines of font 497 in two 202 px columns.
const BOOK_GROUP = 680;
const BOOK_FONT = 497;
const FONT_INDEX = 13;
const PAGE_LINES = 15;
const LINE_WIDTH = 202;
const BODY_LINES = PAGE_LINES - 2;
const RANGE_TARGET = 10;
// The native smaller button is right-aligned within the 512 px book layer.
const INDEX_CONTROL = { text: "Index", x: 420, y: 4 };
const equipmentList = new Intl.ListFormat("en-GB", { type: "disjunction" });
const WEAPON_LABELS = {
  SHORTBOW: "shortbows", LONGBOW: "longbows", CROSSBOW: "crossbows", KARILS_CROSSBOW: "Karil's crossbow",
  DARK_BOW: "dark bow", BALLISTA: "ballistae", BLOWPIPE: "blowpipes", JAVELIN: "javelins", THROWNAXE: "thrown axes",
};

function define({ CacheDefinitions, ItemIdentifiers }) {
  CacheDefinitions.registerCustomDefinitions([{
    kind: "item",
    id: ID.FIELDBOOK,
    baseId: ItemIdentifiers.DWARVEN_LORE,
    fields: {
      name: TITLE,
      examine: "Wizard Meriel's field notes on enchanted arms and armour.",
      isMembers: false,
      placeholder: -1,
    },
  }], SOURCE);
}

function cleanText(text) {
  return text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-");
}

function escapeText(text) {
  return text.replace(/[<>]/g, char => char === "<" ? "<lt>" : "<gt>");
}

function upperFirst(text) {
  return text[0].toUpperCase() + text.slice(1);
}

function lineLayout(advances, lineWidth = LINE_WIDTH) {
  const width = text => Array.from(text).reduce((sum, char) => sum + (advances[char.charCodeAt(0)] ?? 12), 0);
  function wrap(text) {
    const lines = [];
    let line = "";
    for (const word of cleanText(text).split(/\s+/)) {
      if (line && width(line + " " + word) > lineWidth) {
        lines.push(line);
        line = "";
      }
      for (const char of (line ? " " : "") + word) {
        if (width(line + char) > lineWidth) {
          lines.push(line);
          line = "";
        }
        line += char;
      }
    }
    lines.push(line);
    return lines;
  }
  function fittingLabel(text, suffix) {
    let base = cleanText(text);
    if (width(base + suffix) <= LINE_WIDTH) return base + suffix;
    while (base && width(base + "..." + suffix) > LINE_WIDTH) base = base.slice(0, -1);
    return base.trimEnd() + "..." + suffix;
  }
  return { wrap, fittingLabel };
}

function row(text, tone = "number") {
  return { text, tone };
}

function statRow(effect) {
  const value = effect.value ?? effect.max;
  return row(Registry.effectText(effect), Registry.isDrawback(effect.stat, value) ? "drawback" : "benefit");
}

function mechanicLines(mechanic) {
  if (!mechanic) return [];
  const details = mechanic.lines?.length ? mechanic.lines : [mechanic.summary].filter(Boolean);
  return [
    ...details.map(text => row(text, mechanic.curse ? "drawback" : "number")),
    ...(mechanic.drawbacks ?? []).map(text => row(text, "drawback")),
  ];
}

function effectRows(effects, mechanic, indented = false) {
  const rows = [...(effects ?? []).map(statRow), ...mechanicLines(mechanic)];
  return indented ? rows.map(effect => ({ ...effect, indented })) : rows;
}

function equipmentRestriction(definition) {
  if (definition.requiresSingleArrow) return "Single-arrow bows only.";
  if (definition.weaponTypes) {
    return upperFirst(equipmentList.format(definition.weaponTypes.map(type => WEAPON_LABELS[type] ?? type.toLowerCase()))) + ".";
  }
  const weapons = definition.families.filter(family => family !== "armour");
  const eligible = weapons.length ? [equipmentList.format(weapons) + " weapons"] : [];
  if (definition.families.includes("armour")) eligible.push("armour and accessories");
  return upperFirst(equipmentList.format(eligible)) + ".";
}

function gearSections(definition) {
  const tier = Registry.powerTier(definition).label;
  const faster = definition.effects.some(effect => effect.stat === "attack-ticks" && (effect.value ?? effect.min) < 0);
  const combatRunes = definition.mechanic?.kind === "preserve-runes";
  return [{
    heading: "Effects",
    rows: [
      ...effectRows(definition.effects, definition.mechanic),
      ...(faster ? [
        row("Requires at least 3 ticks between attacks."),
        row("Max hit × 90% × (new ticks / old ticks).", "drawback"),
        row("8% lower accuracy roll.", "drawback"),
      ] : []),
      row(""),
      row(equipmentRestriction(definition), "meta"),
      ...(combatRunes ? [row("Excludes powered staves.", "meta")] : []),
      row(`${tier} ${definition.type ?? "unique"}${Registry.isCurse(definition) ? " (curse)" : ""}.`, "meta"),
      ...(definition.rareFavored ? [row("More common on Rare gear.", "meta")] : []),
    ],
  }];
}

function setSections(set) {
  return [
    {
      heading: "Set bonuses",
      rows: [...set.bonuses].sort((first, second) => first.pieces - second.pieces).flatMap(bonus => [
        row(`${bonus.pieces} pieces worn`, "heading"),
        ...effectRows(bonus.effects, bonus.mechanic, true),
        row(""),
      ]),
    },
    {
      heading: "Set pieces",
      rows: [
        row(`${Registry.powerTier(set).label} ${set.style} set.`, "meta"),
        ...set.pieces.flatMap(piece => [
          row([piece.name, Registry.SLOT_LABELS[piece.slot], piece.weaponType]
            .filter(Boolean).join(" / "), "meta"),
          ...effectRows(piece.effects, undefined, true),
        ]),
      ],
    },
  ];
}

const STUDIES = [
  ["Affixes and rarity", lore.studies.affixes, [
    "Magic has one prefix or suffix. Rare has one of each. Either can carry a curse.",
    "Uniques have their own effects. Sets have bonuses for wearing matching pieces.",
    "Eligible drops and some crafted gear can roll affixes. Shop stock has none.",
    "Higher gear requirements improve the odds of Greater and Exceptional affixes.",
    "Ranges show possible rolls. The roll stays on the item.",
    "Rare drop modifiers multiply the chance. +20% changes 2% to 2.4%.",
  ]],
  ["Elemental weapons", lore.studies.elements, [
    "Conversion changes the element and keeps the combat style.",
    "Weakness is fixed for each monster variant. Fire giants have 100% water weakness and imps have 10%.",
    "Elemental affixes use part of a matching weakness as a damage bonus, subject to the listed caps.",
    "A matching spell keeps its normal weakness bonus.",
  ]],
  ["Wearing a set", lore.studies.equipment, [
    "Wear different pieces from the same set to unlock its bonuses.",
    "Each new threshold adds to the earlier bonuses.",
  ]],
];

function sortName(name) {
  return name.replace(/^of (?:the )?/i, "");
}

function initial({ name }) {
  return sortName(name)[0].toUpperCase();
}

function alphabeticRanges(records) {
  const ranges = [];
  let range = [];
  for (const letter of Map.groupBy(records, initial).values()) {
    if (range.length && range.length + letter.length > RANGE_TARGET) {
      ranges.push(range);
      range = [];
    }
    for (const record of letter) {
      if (range.length === BODY_LINES + PAGE_LINES) {
        ranges.push(range);
        range = [];
      }
      range.push(record);
    }
  }
  if (range.length) ranges.push(range);
  return ranges;
}

function createBook(advances, { affixes, uniques, sets } = Registry.DATA, effectAdvances = advances) {
  const { wrap, fittingLabel } = lineLayout(advances);
  const { wrap: wrapEffects } = lineLayout(effectAdvances, BookPanel.TEXT_WIDTH);
  // The native text wrapper drops leading regular spaces.
  const indent = "\u00a0".repeat(3);
  const indentWidth = indent.length * effectAdvances[32];
  const { wrap: wrapIndentedEffects } = lineLayout(effectAdvances, BookPanel.TEXT_WIDTH - indentWidth);
  const spreads = [[]];
  const panels = new Map();
  const destinations = new Map();

  function link(text, spread, suffix = "") {
    const styled = ending => `<u>${escapeText(fittingLabel(text, ending))}</u>`;
    let index = styled(suffix);
    for (let duplicate = 2; destinations.has(index) && destinations.get(index) !== spread; duplicate++) {
      index = styled(`${suffix} [${duplicate}]`);
    }
    destinations.set(index, spread);
    return { index };
  }

  function page(heading, rows) {
    const title = heading ? wrap(heading).map(line => `<u>${escapeText(line)}</u>`) : [];
    const lines = [...title, ...(title.length === 1 ? [""] : []), ...rows];
    return [...lines, ...Array(Math.max(0, PAGE_LINES - lines.length)).fill("")];
  }

  function directorySpread(heading, links) {
    return [page(heading, links.slice(0, BODY_LINES)), page("", links.slice(BODY_LINES))];
  }

  function textLines(text) {
    return wrap(text).map(escapeText);
  }

  function styledLines({ text, tone, indented }) {
    const color = BookPanel.COLOR[tone];
    const colored = value => `<col=${color}>${value}</col>`;
    const numbers = /[+-]?\d+(?:\.\d+)?[%+]?/g;
    const wrapRow = indented ? wrapIndentedEffects : wrapEffects;
    return wrapRow(text).map(escapeText).map(line => {
      if (!line) return "";
      if (tone === "heading" || tone === "meta") return colored(line);
      const marked = line.replace(numbers, colored);
      const content = tone === "drawback" && marked === line ? colored(line) : marked;
      return indented ? indent + content : content;
    });
  }

  function addDetail(name, discovery, sections) {
    const rows = sections.flatMap(({ heading, rows }) =>
      sections.length === 1 ? rows : [row(heading, "heading"), ...rows]);
    panels.set(spreads.length, {
      heading: sections.length === 1 ? sections[0].heading : "Set reference",
      lines: rows.flatMap(styledLines),
    });
    spreads.push([page(name, discovery ? textLines(discovery) : []), Array(PAGE_LINES).fill("")]);
  }

  const studyLinks = STUDIES.map(([name, discovery, effects]) => {
    const entry = link(name, spreads.length);
    addDetail(name, discovery, [{ heading: "Field reference", rows: effects.map(text => row(text)) }]);
    return entry;
  });

  const chapters = [
    ["Prefixes", affixes.filter(affix => affix.type === "prefix" && !Registry.isCurse(affix)), lore.affixes, gearSections],
    ["Suffixes", affixes.filter(affix => affix.type === "suffix" && !Registry.isCurse(affix)), lore.affixes, gearSections],
    ["Curses", affixes.filter(affix => Registry.isCurse(affix)), lore.affixes, gearSections],
    ["Uniques", uniques, lore.uniques, gearSections],
    ["Equipment sets", sets, lore.sets, setSections],
  ];
  const chapterLinks = [];
  for (const [title, definitions, accounts, sectionsFor] of chapters) {
    if (!definitions.length) continue;
    const ordered = [...definitions].sort((first, second) => sortName(first.name).localeCompare(sortName(second.name)));
    const records = ordered.map(definition => ({
      name: definition.name,
      discovery: accounts[definition.id],
      sections: sectionsFor(definition),
    }));
    chapterLinks.push(link(title, spreads.length));
    const directories = alphabeticRanges(records);
    const directoryStart = spreads.length + (directories.length > 1 ? 1 : 0);
    const firstRecord = directoryStart + directories.length;
    const ranges = [];
    let recordNumber = 0;
    const directorySpreads = directories.map((directory, i) => {
      const first = initial(directory[0]);
      const last = initial(directory.at(-1));
      const section = `${title} ${first === last ? first : `${first}-${last}`}`;
      ranges.push(link(section, directoryStart + i, ` (${directory.length})`));
      const entries = directory.map(record => link(record.name, firstRecord + recordNumber++));
      return directorySpread(section, entries);
    });
    if (directories.length > 1) {
      spreads.push(directorySpread(title, ranges));
    }
    spreads.push(...directorySpreads);
    for (const { name, discovery, sections } of records) addDetail(name, discovery, sections);
  }

  spreads[0] = [
    page("Contents", [...studyLinks, "", ...chapterLinks]),
    page("From the Tower", lore.foreword.flatMap((paragraph, i) => i ? ["", ...textLines(paragraph)] : textLines(paragraph))),
  ];
  return { title: TITLE, spreads, panels, spreadOf: label => destinations.get(label), indexControl: INDEX_CONTROL };
}

let book;

function showEffects(player, spread) {
  BookPanel.show(player, book.panels.get(spread));
}

function read(core, openIndexedBook, { player }) {
  if (!book) {
    const fonts = core.CacheIndexDat2.fromStore(FONT_INDEX, core.CachePipeline.getStore());
    book = createBook(fonts.getFile(BOOK_FONT, 0).data, Registry.DATA, fonts.getFile(BookPanel.FONT, 0).data);
  }
  const open = player.getInterfaceId();
  if (open >= 0 && open !== BOOK_GROUP) player.getPacketSender().sendInterfaceRemoval();
  player.performAnimation(new core.Animation(core.CacheDefinitions.getSeqId("human_readbook")));
  openIndexedBook(player, { ...book, onSpread: showEffects });
}

function attach(api) {
  const runtime = {};
  api.emitCustomEvent("quest:runtime", runtime);
  if (!runtime.services) throw new Error("DiabloItems requires the Quests runtime");
  api.registerCustomInterface(BookPanel.definition);
  api.onServerStartup(define.bind(null, api.core));
  api.onItemAction(TITLE, { Read: read.bind(null, api.core, runtime.services.openIndexedBook) });
}

module.exports = attach;
module.exports.createBook = createBook;
