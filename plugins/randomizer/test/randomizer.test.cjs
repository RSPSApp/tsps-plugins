const assert = require("node:assert/strict");
const test = require("node:test");
const { DEFAULT_SETTINGS, validateSettings } = require("../src/Settings.Randomizer");
const { decodeRunCode, encodeRunCode, runFingerprint } = require("../src/Seed.Randomizer");
const { buildPermutation } = require("../src/Permutation.Randomizer");
const Setup = require("../src/Setup.Randomizer");
const Run = require("../src/Run.Randomizer");
const Recipes = require("../src/Recipes.Randomizer");
const { getRecipeCatalog } = require("../src/Recipes.Randomizer");

test("share codes reproduce the rules and bind borrowed loot tables to the seed", () => {
  const seed = "00".repeat(16);
  const skills = () => [];
  const balanced = { seed, settings: validateSettings(DEFAULT_SETTINGS), recipes: { test: 7 } };
  const r1 = "R1-AAAAAAAAAAAAAAAAAAAAAAA_RlKUjH48ZPU";
  assert.equal(encodeRunCode(balanced, skills), r1);
  assert.equal(decodeRunCode(r1, skills).fingerprint, runFingerprint(balanced));

  const settings = validateSettings({ ...DEFAULT_SETTINGS, chaosNpcTables: true, chaosRewards: true });
  const npcTables = { chicken: { id: "zulrah", fingerprint: "original" } };
  const chaos = { ...balanced, settings, npcTables };
  const code = encodeRunCode(chaos, skills);
  assert.ok(code.startsWith("R2-") && code.length <= 80);
  assert.deepEqual(decodeRunCode(code, skills), { seed, settings, fingerprint: runFingerprint(chaos) });
  npcTables.chicken.fingerprint = "changed";
  assert.notEqual(encodeRunCode(chaos, skills), code);
  assert.equal(decodeRunCode(code + "=", skills), null);
});

test("cross-skill swap order stays stable even when providers register in a different order", () => {
  const rows = [
    { key: "fish-a", skill: "fishing", itemId: 1 },
    { key: "fish-b", skill: "fishing", itemId: 2 },
    { key: "smith-a", skill: "smithing", itemId: 1 },
    { key: "smith-b", skill: "smithing", itemId: 2 },
  ];
  const build = entries => buildPermutation(entries, "example", "recipes", () => "20", row => row.skill);
  assert.deepEqual(build(rows), build(rows.toReversed()));
  const result = build(rows);
  assert.equal(Object.keys(result).length, rows.length);
  assert.ok(rows.every(row => result[row.key] !== row.itemId));
});

test("the Hub selects recipes and builds reward tiers from a mode-neutral host catalogue", () => {
  const I = { BRONZE_SCIMITAR: 1, BRONZE_DAGGER: 2, RAW_LOBSTER: 3, RAW_MONKFISH: 4 };
  const seeds = [
    { key: "scimitar", itemId: I.BRONZE_SCIMITAR, skill: "smithing", source: "anvil", label: "Scimitar" },
    { key: "dagger", itemId: I.BRONZE_DAGGER, skill: "smithing", source: "anvil", label: "Dagger" },
    { key: "lobster", itemId: I.RAW_LOBSTER, skill: "fishing", source: "catch", category: "gathering" },
    { key: "monkfish", itemId: I.RAW_MONKFISH, skill: "fishing", source: "catch", category: "gathering" },
    { key: "silk", itemId: 5, skill: "thieving", source: "stall:silk", label: "silk", chance: 0.5, category: "rewards" },
    { key: "salvage", itemId: 6, skill: "sailing", source: "salvage:small", label: "Bronze bar", chance: 0.04, category: "rewards" },
    { key: "wintertodt", itemId: 7, skill: "firemaking", source: "wintertodt:farming", sourceLevel: 41, category: "rewards" },
    { key: "custom", itemId: 8, skill: "gem-cutting", category: "rewards", pool: "custom shards" },
  ];
  const core = {
    ItemIdentifiers: I,
    ItemDefinition: { forId: id => ({ getId: () => id, getName: () => "item", isNoted: () => false, isStackable: () => false }) },
    CacheDefinitions: { getItem: () => ({ placeholderTemplate: -1, isMembers: false }) },
  };
  const api = {
    core,
    emitCustomEvent(name, request) {
      assert.equal(name, "skilling:recipe-catalog");
      assert.deepEqual(Object.keys(request), ["recipes"]);
      request.recipes.push(...seeds.map(row => ({ level: 1, amount: 1, ...row })));
    },
  };
  const balanced = getRecipeCatalog(api);
  const chaos = getRecipeCatalog(api, true);
  assert.deepEqual(balanced.map(row => row.key), ["lobster", "salvage", "wintertodt", "custom"]);
  assert.deepEqual(chaos.map(row => row.key), ["scimitar", ...balanced.map(row => row.key)]);
  assert.deepEqual(balanced.map(row => row.pool), [undefined, "uncommon reward", "wintertodt:farming:2", "custom shards"]);
});

test("unlocking a saved run stops reward swaps and the badge across relog", () => {
  const hooks = new Map();
  const saved = { version: 2, settings: DEFAULT_SETTINGS, recipes: { "example": 2 } };
  const attributes = new Map([["randomizer:run", saved], ["ironman:locked-mode", "ironman"]]);
  const playerFor = () => ({ getAttribute: key => attributes.get(key) });
  const api = {
    core: {
      ItemDefinition: { forId: id => ({ getId: () => id, getName: () => "item", isNoted: () => false, isStackable: () => false }) },
      CacheDefinitions: { getItem: () => ({ placeholderTemplate: -1 }) },
    },
    emitCustomEvent(name, query) {
      assert.equal(name, "ironman:mode");
      query.mode = "ironman";
      query.locked = query.player.getAttribute("ironman:locked-mode") === "ironman";
    },
    onCustomEvent: (name, handler) => hooks.set(name, handler),
    persistAttribute() {},
    registerCommand() {},
    registerCustomInterface() {},
    onInterfaceActionButton() {},
    onPlayerLogout() {},
    onPlayerDisconnect() {},
    onCommand() {},
  };
  Run.attach(api);
  Recipes.attach(api);
  Setup.attach(api);
  function check(player, itemId, hasBadge) {
    const reward = { player, recipeKey: "example", itemId: 1 };
    hooks.get("skilling:recipe-output")(reward);
    assert.equal(reward.itemId, itemId);
    const badge = { player };
    hooks.get("account:chat-icon")(badge);
    assert.equal(Boolean(badge.badges?.length), hasBadge);
    assert.equal(Run.getRun(player), saved);
  }
  const player = playerFor();
  check(player, 2, true);
  attributes.delete("ironman:locked-mode");
  check(player, 1, false);
  check(playerFor(), 1, false);
});

test("native setup uses stock chatbox choices and keeps confirmation behind a separate prompt", () => {
  const hooks = new Map();
  let prompt;
  let owner;
  const sender = {
    getChatboxOwner: () => owner,
    withChatboxOwner(next, show) { owner = next; show(); },
    closeChatboxFor() { owner = null; },
    sendEnterInputPrompt() {},
  };
  const player = {
    isRegistered: () => true,
    getAttribute: key => key === "native-client" ? true : undefined,
    getInterfaceId: () => -1,
    getPacketSender: () => sender,
    setEnteredSyntaxAction() {},
  };
  Setup.attach({
    core: { NATIVE_CLIENT_ATTRIBUTE: "native-client" },
    onCustomEvent: (name, callback) => hooks.set(name, callback),
    registerCustomInterface() {},
    onInterfaceActionButton() {},
    onPlayerLogout() {},
    onPlayerDisconnect() {},
    onCommand() {},
    sendMultiChatboxPrompt(_, title, ...options) {
      assert.ok(options.length <= 10, "the stock options widget supports five choices");
      prompt = { title, options };
    },
  });
  const offer = { player, mode: "none", initial: true };
  hooks.get("ironman:setup-options")(offer);
  assert.equal(offer.handled, true);
  function choose(label) {
    const index = prompt.options.indexOf(label);
    assert.ok(index >= 0, `Missing option ${label}`);
    const callback = prompt.options[index + 1];
    callback();
    return callback;
  }
  choose("Randomizer Ironman");
  choose("Set run rules");
  choose("Chaos");
  choose("True chaos / Off");
  assert.ok(prompt.options.includes("Recipe chaos / Locked"));
  choose("Next page");
  assert.ok(prompt.options.includes("Treasure chaos / Locked"));
  choose("Back");
  choose("Back");
  const repeat = choose("Review run");
  assert.match(prompt.title, /Permanently start/);
  const confirmation = prompt;
  repeat();
  assert.equal(prompt, confirmation, "a superseded callback cannot advance the confirmation");
  assert.ok(prompt.options.includes("Start run"));
});
