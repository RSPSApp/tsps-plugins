"use strict";

const Layout = require("./Layout.Randomizer");
const Run = require("./Run.Randomizer");
const { getRecipeCatalog } = require("./Recipes.Randomizer");
const { CHAOS_NAMES, chaosEnabled, usesChaos, chaosAllowed } = require("./Settings.Randomizer");
const badge = require("./Badge.Randomizer");

const VIEW = { OVERVIEW: 0, SKILLING: 1, SKILLS: 2, LOOT: 3, CHAOS: 4 };
const VIEW_NAMES = ["Overview", "Skilling", "Skills", "Loot", "Chaos"];
const SKILLING = [
  ["recipeProduction", "Production recipes", "Swap eligible crafted, cooked and smithed outputs. The original ingredients, skill requirements and XP apply."],
  ["recipeGathering", "Gathering resources", "Swap eligible resources such as fish, ores, logs and crops. The Gathering payout rule sets how you receive the swapped item."],
  ["recipeRewards", "Skill rewards", "Swap eligible activity rewards in skills such as Agility, Firemaking, Slayer and Sailing."],
];
const NPC_LOOT = [
  ["lootSlayer", "Slayer monsters", "Swap eligible drops within the Slayer monster pool."],
  ["lootBoss", "Bosses", "Swap eligible drops within the boss pool."],
  ["lootSlayerBoss", "Slayer bosses", "Swap eligible drops within the Slayer boss pool."],
  ["lootRegular", "Regular monsters", "Swap eligible drops within the regular monster pool."],
];
const TREASURE = [
  ["lootClues", "Clue caskets", "Swap eligible rewards among caskets of the same clue tier."],
  ["lootBarrows", "Barrows equipment", "Swap eligible chest equipment among pieces in the same brother's set."],
];
const CHAOS = [
  ["chaosAll", CHAOS_NAMES.chaosAll, "Enable all Chaos rules. Eligible monster rolls can also change items across tiers. This locks the other Chaos switches and their settings."],
  ["chaosRecipes", CHAOS_NAMES.chaosRecipes, "Swap eligible skilling outputs across levels and item types. This locks Skilling and Skills. Gathering always replaces the original."],
  ["chaosNpcTables", CHAOS_NAMES.chaosNpcTables, "Eligible monsters borrow their drops from another monster's table. This locks all four monster pool switches."],
  ["chaosRewards", CHAOS_NAMES.chaosRewards, "Eligible clue and Barrows rewards swap across item types. This locks both treasure switches."],
];
const RECIPE_LOCK = "Recipe chaos includes every supported skill and ignores levels, skill scope and item value. Gathering replaces the original.";
const NPC_LOCK = "Loot-table chaos supplies eligible monster drops from other monsters' tables.";
const TREASURE_LOCK = "Treasure chaos includes eligible clue and Barrows rewards and ignores reward tiers.";
const CHAOS_OFF = "This world does not allow Chaos rules.";
const SCOPES = [
  ["mixed", "Mixed", "Prefer swaps between skills. Compatible outputs can still swap within a skill."],
  ["cross-skill", "Cross only", "Only swap eligible outputs between different skills."],
  ["same-skill", "Within skill", "Only swap eligible outputs within the same skill."],
];
const LEVELS = [
  ["exact", "Exact", "A level 20 recipe can swap with another level 20 recipe."],
  ["bands", "10-level", "Swap among compatible outputs within each 10-level band."],
];
const GATHERING = [
  ["bonus", "Bonus", "Keep the original resource and receive the swapped resource when your inventory has space."],
  ["replace", "Replace", "Receive the swapped resource in place of the original resource."],
];
const BALANCE = [
  ["tier", "Similar", "Loot swaps match similar item value and, for monster drops, similar source difficulty."],
  ["class", "Wider", "Allow wider difficulty and value ranges within each loot pool."],
];

const drafts = new WeakMap();
let api;

function canEnroll({ player, initial }) {
  if (initial) return true;
  const tutorial = { player, active: false };
  api.emitCustomEvent("tutorial:is-active", tutorial);
  return tutorial.active;
}

function isOpen(draft) {
  if (draft.native) return draft.player.getPacketSender().getChatboxOwner() === draft;
  return draft.player.getInterfaceId() === Layout.GROUP_ID;
}

function show(draft) {
  const { player } = draft;
  if (drafts.get(player) !== draft || !player.isRegistered()) return;
  if (draft.native) return showNative(draft);
  if (!isOpen(draft)) {
    if (player.getInterfaceId() >= 0) return;
    const expansion = Layout.MAIN_MODAL_EXPANSION;
    const sender = player.getPacketSender();
    player.setInterfaceId(Layout.GROUP_ID);
    sender.sendInterfaceScript(expansion.scriptId, expansion.args);
    sender.sendSubInterface(Layout.MAIN_MODAL_UID, Layout.GROUP_ID, 0, { postScripts: [expansion] });
    draft.expanded = true;
  }
  refresh(draft);
}

function offer(option) {
  const { player } = option;
  if (option.handled || option.mode !== "none" || Run.getRun(player) || player.isPlayerBot?.()
    || player.getProfile?.() === "league" || !canEnroll(option)) return;
  option.handled = true;
  if (drafts.has(player)) return;
  const draft = {
    player, option, settings: { ...Run.DEFAULT_SETTINGS, disabledSkills: [] },
    screen: "mode", view: VIEW.OVERVIEW, selected: -1, page: 0, status: "",
    native: player.getAttribute(api.core.NATIVE_CLIENT_ATTRIBUTE) === true,
    nativeMenu: "home", prompt: 0,
  };
  drafts.set(player, draft);
  show(draft);
}

function release(draft) {
  const { player } = draft;
  drafts.delete(player);
  const sender = player.getPacketSender();
  if (draft.input && player.getEnteredSyntaxAction() === draft.input) sender.abortInputPrompt();
  if (draft.native) sender.closeChatboxFor(draft);
  else if (isOpen(draft)) sender.sendInterfaceRemoval();
  if (draft.expanded) sender.sendInterfaceScript(Layout.MAIN_MODAL_EXPANSION.scriptId, [-1, -1]);
}

function openStandard(draft) {
  release(draft);
  draft.option.openStandard();
}

function currentSettings(draft) {
  return draft.shared?.settings ?? draft.settings;
}

function navigate(draft, screen, view = VIEW.OVERVIEW) {
  draft.screen = screen;
  draft.view = view;
  draft.selected = -1;
  draft.page = 0;
  draft.status = "";
  draft.nativeMenu = "home";
}

function onOff(on) {
  return on ? "<col=92cc7a>On</col>" : "<col=d98977>Off</col>";
}

function lockedRow(label, detail, title) {
  return { label, title, detail, value: "<col=ffb83f>Locked</col>" };
}

function toggleRow(draft, [key, label, detail], lock) {
  if (lock) return lockedRow(label, lock);
  return { label, detail, value: onOff(currentSettings(draft)[key]), select: () => {
    if (!draft.shared) draft.settings[key] = !draft.settings[key];
  } };
}

function cycleRow(draft, key, label, options, lock) {
  if (lock) return lockedRow(label, lock);
  const index = options.findIndex(([code]) => code === currentSettings(draft)[key]);
  const [, value, text] = options[index];
  const detail = draft.shared ? text : text + "<br><br>Select this row to change the setting.";
  return { label, detail, value, select: () => {
    if (!draft.shared) draft.settings[key] = options[(index + 1) % options.length][0];
  } };
}

function skillRows(draft) {
  draft.skills ??= [...new Set(getRecipeCatalog(api).map(recipe => recipe.skill))].sort();
  const { disabledSkills } = currentSettings(draft);
  const lock = chaosEnabled(currentSettings(draft), "chaosRecipes");
  const skills = draft.shared ? [...new Set([...draft.skills, ...disabledSkills])].sort() : draft.skills;
  return skills.map(skill => {
    const enabled = !disabledSkills.includes(skill);
    const title = skill.split("-").map(word => word[0].toUpperCase() + word.slice(1)).join(" ");
    const label = title.length > 23 ? title.slice(0, 22) + "…" : title;
    if (lock) return lockedRow(label, RECIPE_LOCK, title);
    const detail = title + (enabled ? " outputs can swap when they match the run's rules." : " outputs keep their original rewards.");
    return { label, title, detail, value: onOff(enabled), select: () => {
      if (draft.shared) return;
      draft.settings.disabledSkills = enabled ? [...disabledSkills, skill] : disabledSkills.filter(id => id !== skill);
    } };
  });
}

function overviewRows(draft) {
  const settings = currentSettings(draft);
  const active = options => options.filter(([key]) => settings[key]).length;
  const recipeChaos = chaosEnabled(settings, "chaosRecipes");
  const lootChaos = chaosEnabled(settings, "chaosNpcTables") || chaosEnabled(settings, "chaosRewards");
  return [
    { label: "Skilling rules", value: recipeChaos ? "Chaos" : active(SKILLING) + "/3",
      select: () => navigate(draft, "rules", VIEW.SKILLING) },
    { label: "Included skills", value: !recipeChaos && settings.disabledSkills.length ? settings.disabledSkills.length + " off" : "All",
      select: () => navigate(draft, "rules", VIEW.SKILLS) },
    { label: "Loot pools", value: lootChaos ? "Chaos" : active([...NPC_LOOT, ...TREASURE]) + "/6",
      select: () => navigate(draft, "rules", VIEW.LOOT) },
    { label: "Chaos rules", value: settings.chaosAll ? "All" : active(CHAOS) + "/3",
      select: () => navigate(draft, "rules", VIEW.CHAOS) },
  ];
}

function viewRows(draft) {
  const settings = currentSettings(draft);
  const recipeLock = chaosEnabled(settings, "chaosRecipes") && RECIPE_LOCK;
  const npcLock = chaosEnabled(settings, "chaosNpcTables") && NPC_LOCK;
  const treasureLock = chaosEnabled(settings, "chaosRewards") && TREASURE_LOCK;
  switch (draft.view) {
    case VIEW.SKILLING:
      return [
        ...SKILLING.map(rule => toggleRow(draft, rule, recipeLock)),
        cycleRow(draft, "recipeScope", "Skill scope", SCOPES, recipeLock),
        cycleRow(draft, "recipeLevels", "Level matching", LEVELS, recipeLock),
        cycleRow(draft, "gatheringMode", "Gathering payout", GATHERING, recipeLock),
      ];
    case VIEW.SKILLS:
      return skillRows(draft);
    case VIEW.LOOT:
      return [
        ...NPC_LOOT.map(rule => toggleRow(draft, rule, npcLock)),
        ...TREASURE.map(rule => toggleRow(draft, rule, treasureLock)),
        cycleRow(draft, "lootBalance", "Loot balance", BALANCE,
          npcLock && treasureLock && "Chaos rules set the rewards for every loot pool."),
      ];
    case VIEW.CHAOS:
      return CHAOS.map(rule => toggleRow(draft, rule, (!chaosAllowed(api) && CHAOS_OFF) ||
        settings.chaosAll && rule[0] !== "chaosAll" && "True chaos enables this rule.<br><br>" + rule[2]));
    default:
      return overviewRows(draft);
  }
}

function modePage(draft) {
  const rows = [
    { label: "Regular and Ironman", detail: "Continue to the regular account mode menu to choose a standard account or an Ironman mode." },
    { label: "Randomizer Ironman", detail: "Start a permanent Ironman with personal recipe and loot swaps. Set your rules or enter a run code to match a friend's swaps." },
  ];
  const selected = rows[draft.selected];
  return {
    title: "Choose your account mode", subtitle: "Select a mode to see how it works.", rows,
    detailTitle: selected?.label ?? "Account modes",
    detail: selected?.detail ?? "Choose a mode on the left. Randomizer runs keep their own rules and rewards on each character.",
    buttons: [null, null, selected ? ["Continue", () => {
      if (draft.selected === 0) openStandard(draft);
      else navigate(draft, "rules");
    }] : null],
  };
}

function reviewPage(draft) {
  const settings = currentSettings(draft);
  const chaos = settings.chaosAll ? [CHAOS_NAMES.chaosAll]
    : CHAOS.filter(([key]) => settings[key]).map(([, name]) => name);
  const permanent = "Standard Ironman restrictions, the run's rules and its item swaps stay with this character.";
  return {
    title: "Start your Randomizer run",
    subtitle: draft.shared ? "Confirm the settings from the shared run code." : "Confirm the settings you chose.",
    rows: overviewRows(draft).map(({ label, value }) => ({ label, value })),
    detailTitle: "Permanent Ironman",
    detail: chaos.length ? permanent + "<br><br>Chaos rules: " + chaos.join(", ") + "." : permanent,
    buttons: [["Back", () => navigate(draft, "rules", draft.view)], null, null, ["Start run", () => start(draft)]],
  };
}

function rulesPage(draft) {
  const rows = viewRows(draft);
  const pageSize = Layout.rows.length;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const items = rows.slice(draft.page * pageSize, (draft.page + 1) * pageSize);
  const selected = items[draft.selected];
  const viewTitles = ["Randomizer rules", "Skilling", "Included skills", "Loot pools", "Chaos rules"];
  const descriptions = [
    "Set which items can swap on this character. Open a category to see its settings.<br><br>Use a shared run code to play with the same swaps as another character.",
    "Choose which skilling activities can swap their rewards. Each activity keeps its original requirements, inputs and XP.",
    "Each of these skills provides eligible outputs. Select a skill to turn its swaps on or off.",
    "Choose which sources can swap loot. Loot balance applies to pools outside Chaos.",
    "Choose which Chaos rules to enable. Each rule locks the settings it replaces. Turn it off to restore your previous choices.",
  ];
  const detail = draft.shared && draft.view === VIEW.SKILLS
    ? "These skills follow the shared run's rules. Select a skill to see if its outputs can swap."
    : descriptions[draft.view];
  return {
    title: draft.shared ? "Shared Randomizer run" : "Randomizer Ironman",
    subtitle: draft.shared ? "Review the shared rules before starting." : "Set the rules for this character.",
    rows: items, pageCount, showTabs: true,
    detailTitle: selected?.title ?? selected?.label ?? viewTitles[draft.view],
    detail: selected?.detail ?? detail,
    buttons: [
      draft.shared ? ["Use my rules", () => {
        draft.shared = null;
        navigate(draft, "rules");
      }] : ["Account modes", () => navigate(draft, "mode")],
      ["Enter run code", () => enterRunCode(draft)],
      ["Review run", () => review(draft)],
    ],
  };
}

function pageFor(draft) {
  if (draft.screen === "mode") return modePage(draft);
  if (draft.screen === "review") return reviewPage(draft);
  return rulesPage(draft);
}

function nativeButton(label, select) {
  return { label, select };
}

function nativeFooter([label, select]) {
  return nativeButton(label, select);
}

function nativeOptions(draft) {
  const page = pageFor(draft);
  if (draft.screen === "mode") {
    return [page.title, page.rows.map(({ label }, index) => nativeButton(label, () => {
      draft.selected = index;
      modePage(draft).buttons[2][1]();
    }))];
  }
  if (draft.screen === "review") {
    return ["Permanently start this Randomizer Ironman?", page.buttons.filter(Boolean).map(nativeFooter)];
  }
  const back = nativeButton("Back", () => {
    draft.nativeMenu = draft.nativeMenu === "rows" ? "views" : "home";
    draft.status = "";
  });
  if (draft.nativeMenu === "home") {
    return [draft.status || page.title, [
      nativeButton(draft.shared ? "Review shared rules" : "Set run rules", () => {
        draft.nativeMenu = "views";
        draft.status = "";
      }),
      ...page.buttons.slice(1).map(nativeFooter), nativeFooter(page.buttons[0]),
    ]];
  }
  if (draft.nativeMenu === "views") {
    const views = VIEW_NAMES.slice(1).map((label, index) => nativeButton(label, () => {
      navigate(draft, "rules", index + 1);
      draft.nativeMenu = "rows";
    }));
    return ["Choose a rules category", [...views, back]];
  }
  const rows = viewRows(draft);
  const pageSize = 3;
  const first = draft.page * pageSize;
  const options = rows.slice(first, first + pageSize).map((row, index) => nativeButton(
    row.value ? row.label + " / " + row.value.replace(/<[^>]+>/g, "") : row.label,
    () => {
      row.select?.();
      const current = viewRows(draft)[first + index];
      draft.status = row.label + " / " + (current?.value ?? "").replace(/<[^>]+>/g, "");
    },
  ));
  if (rows.length > pageSize) options.push(nativeButton("Next page", () => {
    draft.page = (draft.page + 1) % Math.ceil(rows.length / pageSize);
    draft.status = "";
  }));
  return [draft.status || VIEW_NAMES[draft.view], [...options, back]];
}

function showNative(draft) {
  if (draft.input) return;
  const { player } = draft;
  if (player.getInterfaceId() >= 0) return;
  const [title, options] = nativeOptions(draft);
  const prompt = ++draft.prompt;
  const pairs = options.flatMap(({ label, select }) => [label, () => {
    if (drafts.get(player) !== draft || draft.prompt !== prompt) return;
    select();
    if (drafts.get(player) === draft) showNative(draft);
  }]);
  player.getPacketSender().withChatboxOwner(draft, () => api.sendMultiChatboxPrompt(player, title, ...pairs));
}

function refresh(draft) {
  if (!isOpen(draft)) return;
  const { C, uid, tabs, rows, footer, pageButtons } = Layout;
  const sender = draft.player.getPacketSender();
  const page = pageFor(draft);
  const display = (component, visible) => sender.sendInterfaceDisplayState(uid(component), !visible);
  const text = (component, value) => sender.sendString(value, uid(component));
  text(C.TITLE, page.title);
  text(C.SUBTITLE, page.subtitle);
  text(C.DETAIL_TITLE, page.detailTitle);
  text(C.DETAIL_BODY, page.detail);
  text(C.STATUS, draft.status);
  display(C.TABS, Boolean(page.showTabs));
  tabs.forEach((tab, index) => display(tab.active, index === draft.view));
  rows.forEach((row, index) => {
    const item = page.rows[index];
    display(row.id, Boolean(item));
    display(row.active, index === draft.selected);
    if (!item) return;
    text(row.label, item.label);
    text(row.value, item.value ?? "");
  });
  const paginated = page.pageCount > 1;
  display(C.PAGING, paginated);
  if (paginated) {
    text(C.PAGE_LABEL, (draft.page + 1) + " / " + page.pageCount);
    display(pageButtons.previousId, draft.page > 0);
    display(pageButtons.nextId, draft.page + 1 < page.pageCount);
  }
  footer.forEach((button, index) => {
    const spec = page.buttons[index];
    display(button.id, Boolean(spec));
    if (spec) text(button.label, spec[0]);
  });
}

function changePage(draft, direction, page) {
  const destination = draft.page + direction;
  if (destination < 0 || destination >= page.pageCount) return;
  draft.page = destination;
  draft.selected = -1;
  draft.status = "";
}

function click({ player, buttonId, action, opId }) {
  const draft = drafts.get(player);
  if (!draft || !isOpen(draft) || (opId ?? action) !== 1) return false;
  if (draft.input) return true;
  const page = pageFor(draft);
  const tab = Layout.tabs.findIndex(entry => entry.button === buttonId);
  const row = Layout.rows.findIndex(entry => entry.button === buttonId);
  const button = Layout.footer.findIndex(entry => entry.button === buttonId);
  if (tab >= 0 && page.showTabs) navigate(draft, "rules", tab);
  else if (button >= 0) page.buttons[button]?.[1]();
  else if (buttonId === Layout.pageButtons.previous && page.pageCount > 1) changePage(draft, -1, page);
  else if (buttonId === Layout.pageButtons.next && page.pageCount > 1) changePage(draft, 1, page);
  else if (row >= 0 && page.rows[row] && draft.screen !== "review") {
    draft.selected = row;
    draft.status = "";
    page.rows[row].select?.();
  }
  if (drafts.get(player) === draft) refresh(draft);
  return true;
}

function enterRunCode(draft) {
  const { player } = draft;
  function resume(rawCode) {
    if (drafts.get(player) !== draft || draft.input !== action) return;
    draft.input = null;
    const code = rawCode.trim();
    if (code) {
      const shared = Run.parseSharedRunCode(code);
      if (shared && usesChaos(shared.settings) && !chaosAllowed(api)) draft.status = CHAOS_OFF;
      else if (shared) {
        draft.shared = shared;
        navigate(draft, "rules");
      } else draft.status = "Invalid run code. Enter the full code.";
    }
    show(draft);
  }
  const action = { execute: resume, cancel: () => queueMicrotask(() => resume("")) };
  draft.input = action;
  draft.status = "";
  player.setEnteredSyntaxAction(action);
  player.getPacketSender().sendEnterInputPrompt("Enter a shared Randomizer run code:");
}

function review(draft) {
  if (!draft.shared && !Run.validateSettings(draft.settings)) {
    draft.status = "Enable at least one type of randomization.";
    return;
  }
  navigate(draft, "review", draft.view);
}

function start(draft) {
  const { player, settings, shared, option } = draft;
  if (!canEnroll(option)) return openStandard(draft);
  let foundSwaps = true;
  const started = option.commit("ironman", () => {
    foundSwaps = Boolean(Run.createRun(player, settings, shared));
    return foundSwaps;
  });
  if (!started) {
    navigate(draft, "rules");
    draft.status = foundSwaps ? "Randomizer is unavailable for this character."
      : shared ? "This world cannot reproduce that run code." : "Those settings have no compatible swaps.";
    return;
  }
  release(draft);
  api.core.GameConstants.PLAYER_PERSISTENCE.requestSave(player, "randomizer-start");
  player.sendMessage("Your Randomizer Ironman run has started. Use ::randomizer to see your settings.");
}

function close({ player, interfaceId }) {
  const draft = drafts.get(player);
  if (!draft) return;
  const own = draft.native ? api.core.MultiChatboxPrompt.OPTIONS_WIDGET_ID >>> 16 : Layout.GROUP_ID;
  const prompt = draft.prompt;
  queueMicrotask(() => {
    if (drafts.get(player) !== draft) return;
    if (interfaceId === own) {
      if (!draft.native || draft.prompt === prompt) show(draft);
    } else if (!isOpen(draft)) show(draft); // Setup waited for this other window to close.
  });
}

function abandon({ player }) {
  drafts.delete(player);
}

function skip({ player }) {
  const draft = drafts.get(player);
  if (draft) release(draft);
}

function holdInput(event) {
  if (drafts.has(event.player)) event.handled = true;
}

function holdWidget(event) {
  const draft = drafts.get(event.player);
  if (!draft) return;
  const group = event.packet.widgetId >>> 16;
  const expected = draft.native ? api.core.MultiChatboxPrompt.OPTIONS_WIDGET_ID >>> 16 : Layout.GROUP_ID;
  if (group !== expected || !isOpen(draft)) event.handled = true;
}

function holdMovement({ player, packet }) {
  if (drafts.has(player)) packet.active = false;
}

function chatBadge(request) {
  if (!Run.getActiveRun(request.player)) return;
  request.badges ??= [];
  request.badges.push(badge.frame);
}

function customChatIcons({ rows }) {
  rows.push(badge);
}

function attach(pluginApi) {
  api = pluginApi;
  api.registerCustomInterface(Layout.definition);
  api.onInterfaceActionButton([
    ...Layout.tabs.map(tab => tab.button),
    ...Layout.rows.map(row => row.button),
    Layout.pageButtons.previous, Layout.pageButtons.next,
    ...Layout.footer.map(button => button.button),
  ], click);
  api.onCustomEvent("ironman:setup-options", offer);
  api.onCustomEvent("interface:closed", close);
  api.onCustomEvent("player:world-input", holdInput);
  api.onCustomEvent("player:widget-action", holdWidget);
  api.onCustomEvent("player:movement-input", holdMovement);
  api.onCustomEvent("side-journal:shortcut", holdInput);
  api.onCustomEvent("account:skip-onboarding", skip);
  api.onCustomEvent("account:chat-icon", chatBadge);
  api.onCustomEvent("account:custom-chat-icons", customChatIcons);
  api.onPlayerLogout(abandon);
  api.onPlayerDisconnect(abandon);
  api.onCommand(holdInput);
}

module.exports = { attach };
