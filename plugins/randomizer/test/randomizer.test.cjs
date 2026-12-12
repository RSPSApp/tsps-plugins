const assert = require("node:assert/strict");
const test = require("node:test");
const { DEFAULT_SETTINGS, validateSettings } = require("../src/Settings.Randomizer");
const { decodeRunCode, encodeRunCode, runFingerprint } = require("../src/Seed.Randomizer");
const { buildPermutation } = require("../src/Permutation.Randomizer");
const Setup = require("../src/Setup.Randomizer");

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
