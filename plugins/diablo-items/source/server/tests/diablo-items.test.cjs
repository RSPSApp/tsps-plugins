const assert = require("node:assert/strict");
const path = require("node:path");
const { before, afterEach, test } = require("node:test");
require("./helpers/isolated-plugin-runtime.cjs")("diablo-items");
require("../dist/Server").Server.installProductionPathResolver();
const { CachePipeline } = require("../dist/game/cache/CachePipeline");
const { PluginManager: PM } = require("../dist/plugins/PluginManager");
const { Player } = require("../dist/game/entity/impl/player/Player");
const { PlayerSession } = require("../dist/net/PlayerSession");
const { PlayerSave } = require("../dist/game/entity/impl/player/persistence/PlayerSave");
const { Bank } = require("../dist/game/model/container/impl/Bank");
const { EquipPacketListener } = require("../dist/net/packet/impl/EquipPacketListener");
const { DropItemPacketListener } = require("../dist/net/packet/impl/DropItemPacketListener");
const { MagicOnItemPacketListener } = require("../dist/net/packet/impl/MagicOnItemPacketListener");
const { UseItemPacketListener } = require("../dist/net/packet/impl/UseItemPacketListener");
const { PlayerDeathTask } = require("../dist/game/task/impl/PlayerDeath");
const EquipmentEffects = require("../dist/game/content/combat/EquipmentEffects");
const { ClientConnection } = require("../dist/net/NetworkBuilder");
const Registry = require("../plugins/items/diabloitems/Registry.DiabloItems");
const Runtime = require("../plugins/items/diabloitems/Runtime.DiabloItems")._test;
const Hover = require("../plugins/items/diabloitems/Hover.DiabloItems")._test;
const SetDetails = require("../plugins/items/diabloitems/SetDetails.DiabloItems")._test;
const QuestEquipment = require("../plugins/items/diabloitems/QuestEquipment.DiabloItems");
const Progress = require("../plugins/items/diabloitems/Progress.DiabloItems");
const QuestRuntime = require("../plugins/quests/QuestRuntime");
const NpcDrops = require("../plugins/npcs/NpcDrops.plugin");
let core, I, codec, next = 12000;
const actors = [];

before(async () => {
  await CachePipeline.initialize(path.resolve(__dirname, ".."));
  core = PM.getCoreApi();
  I = core.ItemIdentifiers;
  require("../plugins/items/ItemDefinitionLoader.plugin").register(PM.createApi("ItemDefinitionLoader"));
  QuestRuntime.registerQuestWidgets(PM.createApi("Quests"));
  require("../plugins/items/DiabloItems.entry").register(PM.createApi("DiabloItems"));
  NpcDrops.register(PM.createApi("NpcDrops"));
  PM.emitServerStartup({ timestamp: Date.now() });
  require("../plugins/persistence/JsonPlayerPersistence.plugin").register({
    getSkillManager: () => core.SkillManager, setPlayerPersistence: (value) => { codec = value; }, log() {},
  });
});

afterEach(() => {
  for (const player of actors.splice(0)) {
    player.setRegistered(false);
    core.TaskManager.cancelTasks(player);
  }
  for (const ground of [...core.World.getItems()]) core.ItemOnGroundManager.deregister(ground);
});

function actor(t, stage = Progress.STAGE.COMPLETE) {
  const channel = { kind: "test", remoteAddress: "127.0.0.1", isOpen: () => true, send: () => true,
    close() {}, onData() {}, onError() {}, onClose() {} };
  const p = new Player(new PlayerSession(channel));
  p.setIndex(next++); p.setUsername("affix" + next); p.setRegistered(true);
  p.setAttribute("bot-skip-persistence", true);
  p.setAttribute(`quest.${Progress.KEY}.stage`, stage);
  p.setLocation(new core.Location(3222, 3218, 0)); p.needsPlacement = false;
  const messages = [];
  t.mock.method(p.getPacketSender(), "sendMessage", (text) => { messages.push(text); return p.getPacketSender(); });
  p.messages = messages;
  actors.push(p);
  return p;
}

const generate = (item, options) => Registry.generate(item, options, core);
const setPieces = (item) => Registry.setPieces(item, core);

function variant(id = I.ABYSSAL_WHIP, prefix = "brutal", suffix = "devotion", random = () => 0) {
  const item = new core.Item(id);
  assert.equal(generate(item, { prefix, suffix, random }), true);
  return item;
}
const meta = (item) => JSON.parse(JSON.stringify(item.getMeta()));
const find = (container, instanceId) => container.getValidItems().find((item) => Registry.read(item, core)?.instanceId === instanceId);

test("rarity boundaries, numerical endpoints, and affix counts", () => {
  for (const [roll, category] of [[0, "rare"], [0.01999, "rare"], [0.02, "magic"], [0.14999, "magic"], [0.1505, "unique"], [0.153, "set"], [0.156, null]]) {
    const item = new core.Item(I.ABYSSAL_WHIP);
    generate(item, { random: () => roll });
    const result = Registry.read(item, core);
    assert.equal(result?.category ?? null, category);
    if (result && (category === "rare" || category === "magic")) {
      const affixes=[result.prefix,result.suffix].filter(Boolean);
      assert.equal(affixes.length,category==="rare"?2:1);
    }
  }
  assert.deepEqual(Registry.read(variant(), core).prefix.rolls, [1]);
  assert.deepEqual(Registry.read(variant(I.ABYSSAL_WHIP, "brutal", null, () => 0.999999), core).prefix.rolls, [2]);
  const oldMagic=variant(I.ABYSSAL_WHIP, null, "devotion");
  const saved=oldMagic.getMetaValue(Registry.VARIANT_ATTRIBUTE);
  oldMagic.setMetaValue(Registry.VARIANT_ATTRIBUTE,{...saved,category:"uncommon"});
  assert.deepEqual(Registry.read(oldMagic,core),saved,"legacy Uncommon metadata reads as Magic without rerolling");
  const manual = Registry.read(variant(I.ABYSSAL_WHIP, "savage", null, () => 0.999999), core);
  assert.equal(manual.category, "magic", "a single manually selected affix remains Magic");
  assert.deepEqual(manual.prefix.rolls, [4, -4]);
  const oldDefiant = variant(I.RUNE_PLATEBODY, "defiant", null);
  const oldRoll = Registry.read(oldDefiant, core);
  oldDefiant.setMetaValue(Registry.VARIANT_ATTRIBUTE, {...oldRoll, prefix: {id: "defiant", rolls: [5]}});
  assert.deepEqual(Registry.effectsOf(Registry.read(oldDefiant, core)), [{stat: "all-defence", value: 5}]);
  for (const id of [I.ABYSSAL_WHIP,I.RUNE_WARHAMMER,I.MAGIC_SHORTBOW,I.STAFF_OF_FIRE,I.RUNE_PLATEBODY]) {
    for (const sample of [0,0.1,0.25,0.45,0.5,0.7,0.9,0.999999]) {
      for (const category of ["magic","rare"]) {
        const item=new core.Item(id);
        assert.ok(generate(item,{category,random:()=>sample}));
        const roll=Registry.read(item,core);
        const affixes=[roll.prefix,roll.suffix].filter(Boolean);
        assert.equal(roll.category,category);
        assert.equal(affixes.length, category === "rare" ? 2 : 1);
      }
    }
  }
  const pool = [{ weight: 100, id: "common" }, { weight: 25, id: "unusual" }];
  assert.equal(Registry.weighted(pool, () => 0.799).id, "common");
  assert.equal(Registry.weighted(pool, () => 0.8).id, "unusual");
});

test("Magic and Rare draw from the same affixes with a modest weight bonus on Rare", () => {
  const base = new core.Item(I.ABYSSAL_WHIP);
  const samples = 2048;
  for (const type of ["prefix", "suffix"]) {
    const compatible = Registry.pool("melee", type).filter(definition => Registry.compatible(definition, base));
    const counts = {};
    for (const category of ["magic", "rare"]) {
      const results = new Set();
      let favored = 0;
      for (let index = 0; index < samples; index++) {
        const item = new core.Item(base.getId());
        const quantile = (index + 0.5) / samples;
        let first = true;
        const random = () => {
          if (category === "magic" && first) {
            first = false;
            return type === "prefix" ? 0 : 0.75;
          }
          if (category === "rare" && type === "suffix" && first) {
            first = false;
            return 0;
          }
          return quantile;
        };
        assert.ok(generate(item, {category, random, valueRandom: () => 0}));
        const {id} = Registry.read(item, core)[type];
        results.add(id);
        if (Registry.AFFIXES.get(id).rareFavored) favored++;
      }
      assert.deepEqual(results, new Set(compatible.map(definition => definition.id)));
      counts[category] = favored;
    }
    const increase = (counts.rare - counts.magic) / samples;
    const favoredShare = rare => compatible.filter(definition => definition.rareFavored)
      .reduce((sum, definition) => sum + Registry.rollWeight(definition, rare), 0)
      / compatible.reduce((sum, definition) => sum + Registry.rollWeight(definition, rare), 0);
    assert.ok(increase > 0 && Math.abs(increase - (favoredShare(true) - favoredShare(false))) < 0.004);
  }
});

test("power tiers reduce drop weight even when a base only has an Exceptional choice", () => {
  const options = ['standard', 'greater', 'exceptional'].map(power => ({power, weight: 100}));
  assert.deepEqual(options.map(option => Registry.rollWeight(option)), [100, 40, 10]);
  const [standard, greater, exceptional] = options;
  assert.equal(Registry.rollEquipment(options, () => 0.22, true), standard);
  assert.equal(Registry.rollEquipment(options, () => 0.02, true), greater);
  assert.equal(Registry.rollEquipment(options, () => 0.019, true), exceptional);
  assert.equal(Registry.rollEquipment([exceptional], () => 0.019, true), exceptional);
  assert.equal(Registry.rollEquipment([exceptional], () => 0.02, true), null);
  assert.equal(Registry.rollEquipment([standard, greater], () => 0.019, true), greater);
  assert.equal(Registry.rollEquipment([exceptional], () => 0.999, false), exceptional, "the workshop can request the tier");
  assert.ok(Registry.rollWeight(Registry.AFFIXES.get('of-rupture'), true)
    < Registry.rollWeight(Registry.AFFIXES.get('of-the-bullseye'), true) / 3);
});

test('native equip requirements gate strong natural rolls across equipment progression', () => {
  const tiers = [I.IRON_SCIMITAR, I.RUNE_SCIMITAR, I.ABYSSAL_WHIP].map(id => Registry.baseProgression(new core.Item(id), core));
  assert.deepEqual(tiers, ['early', 'mid', 'late']);
  const rupture = Registry.AFFIXES.get('of-rupture');
  assert.deepEqual(tiers.map(tier => Math.round(Registry.rollWeight(rupture, false, tier) * 100)), [28, 84, 280]);
  const unique = Registry.UNIQUES.get('granite-heart');
  assert.deepEqual(tiers.map(tier => Registry.rollEquipment([unique], () => 0.003, true, tier)?.id), [
    undefined, 'granite-heart', 'granite-heart',
  ]);
  assert.deepEqual(tiers.map(tier => Registry.rollEquipment([unique], () => 0.01, true, tier)?.id), [
    undefined, undefined, 'granite-heart',
  ]);
});

test('ordinary hits preserve the iron-to-rune-to-whip progression even at the shared offensive caps', () => {
  const item = id => new core.Item(id).getDefinition();
  const [iron, rune, whip] = [I.IRON_SCIMITAR, I.RUNE_SCIMITAR, I.ABYSSAL_WHIP].map(item);
  const max = (definition, effectiveStrength, affixed) => {
    const strength = definition.getBonuses()[10] + (affixed ? Registry.BONUS_CAPS[10] : 0);
    const damage = Math.floor(0.5 + effectiveStrength * (64 + strength) / 640);
    return Math.floor(damage * (affixed ? 1.06 : 1));
  };
  for (const strength of [48, 78, 108, 140]) {
    assert.ok(max(iron, strength, true) < max(rune, strength, false));
    assert.ok(max(rune, strength, true) < max(whip, strength, false));
  }
  assert.equal(rune.getAttackSpeed(), whip.getAttackSpeed());
});

test("compatibility rejects ammo, food, notes, presets and rerolls", () => {
  for (const id of [I.COINS, I.SHARK, I.IRON_ARROW]) {
    assert.equal(generate(new core.Item(id), { category: "rare" }), false);
  }
  const note = new core.Item(new core.Item(I.RUNE_SCIMITAR).getDefinition().getNoteId());
  assert.equal(generate(note, { category: "rare" }), false);
  assert.equal(generate(new core.Item(I.ABYSSAL_WHIP, 2), { category: "rare" }), false);
  const preset = new core.Item(I.ABYSSAL_WHIP, 1, { preset: true });
  assert.equal(generate(preset, { category: "rare" }), false);
  assert.equal(generate(new core.Item(I.ABYSSAL_WHIP), { prefix: "arcane", suffix: null }), false);
  assert.equal(generate(new core.Item(I.ABYSSAL_WHIP), { prefix: "crushing", suffix: null }), false);
  const item = variant(); const before = meta(item);
  assert.equal(generate(item, { category: "rare" }), false);
  assert.deepEqual(item.getMeta(), before);
  assert.notEqual(Registry.read(item, core).instanceId, Registry.read(variant(), core).instanceId);
});

test("every live definition rolls a valid item with the expected effect shape", () => {
  const naturalAffixes = [...Registry.AFFIXES.keys()].filter(id => id !== Progress.DEMONSTRATION);
  assert.deepEqual(naturalAffixes, Registry.DATA.affixes.map(({ id }) => id));
  for (const definition of Registry.DATA.affixes) {
    const candidate = [I.RUNE_SCIMITAR, I.RUNE_WARHAMMER, I.ABYSSAL_WHIP, I.MAGIC_SHORTBOW, I.STAFF_OF_FIRE, I.RUNE_PLATEBODY].find(id => Registry.compatible(definition, new core.Item(id)));
    assert.ok(candidate, definition.id + " has a compatible base");
    const item = variant(candidate, definition.type === "prefix" ? definition.id : null,
      definition.type === "suffix" ? definition.id : null);
    const rolled = Registry.read(item, core)[definition.type];
    assert.deepEqual(rolled.rolls, definition.effects.map(({ value,min }) => value??min),definition.id);
    assert.ok(definition.effects.every(({ stat }) => Registry.STATS[stat]));
  }
});

test("equipping applies flat bonuses once, switching removes them, and drawbacks remain", (t) => {
  const p = actor(t);
  p.getSkillManager().setMaxLevel(core.Skill.ATTACK, 99, true).setCurrentLevel(core.Skill.ATTACK, 99, true);
  const item = variant(I.ABYSSAL_WHIP, "savage", "might"); const original = meta(item);
  const wornPackets=[];
  const pluginMessageOpcode=core.encodePluginMessage("diablo-items",{})[0];
  t.mock.method(p.getSession(),"sendClientPacket",packet=>{
    if (packet[0]===pluginMessageOpcode) {
      const {channel,data}=JSON.parse(packet.subarray(3).toString());
      if(channel==="diablo-items"&&data.scope==="equipment")wornPackets.push(data);
    }
    return true;
  });
  p.getInventory().add(item, false);
  EquipPacketListener.equip(p, item.getId(), 0, core.Inventory.INTERFACE_ID);
  const equipped = p.getEquipment().get(core.Equipment.WEAPON_SLOT);
  assert.deepEqual(equipped.getMeta(), original);
  assert.ok(wornPackets.at(-1)?.entries.some(entry=>entry.slot===3&&entry.itemId===item.getId()&&entry.text.includes('+4 melee strength')));
  assert.deepEqual(wornPackets.at(-1)?.equipmentEffects.map(line => line.replace(/<[^>]*>/g, '')),
    ["Abyssal whip", "+4 melee strength", "-8 melee defence"], "the effects panel combines matching bonuses");
  core.BonusManager.update(p);
  const native = item.getDefinition().getBonuses();
  assert.equal(p.getBonusManager().getOtherBonus()[0], native[10] + 4);
  assert.equal(p.getBonusManager().getDefenceBonus()[0], native[5] - 8);
  core.BonusManager.update(p);
  assert.equal(p.getBonusManager().getOtherBonus()[0], native[10] + 4, "recalculation does not stack");
  EquipPacketListener.unequip(p, core.Equipment.WEAPON_SLOT);
  assert.deepEqual(wornPackets.at(-1)?.equipmentEffects,[],"removing the last modifier clears the panel");
  core.BonusManager.update(p);
  assert.equal(p.getBonusManager().getOtherBonus()[0], 0);
  assert.deepEqual(p.getInventory().getValidItems()[0].getMeta(), original);
});

test("banking distinguishes same-base rolls and preserves them through note withdrawal and deposit", (t) => {
  const p = actor(t); const a = variant(I.RUNE_SCIMITAR); const b = variant(I.RUNE_SCIMITAR, "brutal", "might");
  const stateA = meta(a), stateB = meta(b), idA = Registry.read(a, core).instanceId;
  p.getInventory().add(a, false).add(b, false);
  p.setStatus(core.PlayerStatus.BANKING); p.setInterfaceId(Bank.MAIN_INTERFACE_ID);
  Bank.depositItems(p, p.getInventory(), false);
  assert.equal(p.getBank(0).getValidItems().length, 2);
  assert.deepEqual(find(p.getBank(0), idA).getMeta(), stateA);
  p.setNoteWithdrawal(true);
  Bank.withdraw(p, I.RUNE_SCIMITAR, 0, 1, 0);
  const noted = p.getInventory().getValidItems()[0];
  assert.equal(noted.getDefinition().isNoted(), true);
  assert.deepEqual(noted.getMeta(), stateA);
  assert.equal(Registry.read(noted, core).instanceId, idA);
  Bank.depositItems(p, p.getInventory(), false);
  assert.deepEqual(find(p.getBank(0), idA).getMeta(), stateA);
  assert.deepEqual(p.getBank(0).getValidItems().find((entry) => Registry.read(entry, core)?.instanceId !== idA).getMeta(), stateB);
});

test("bank clicks and quantity prompts keep plain and affixed copies separate", (t) => {
  const p = actor(t), id = I.RUNE_SCIMITAR;
  const inventory = p.getInventory(), bank = p.getBank(0);
  const a = variant(id), b = variant(id, "savage", "might");
  const savedA = meta(a), savedB = meta(b);
  inventory.add(a, false).add(new core.Item(id), false).add(b, false).add(new core.Item(id), false);
  p.setStatus(core.PlayerStatus.BANKING);
  p.setInterfaceId(Bank.MAIN_INTERFACE_ID);
  const deposit = (slot, buttonNum, option) => Bank.handleWidgetAction(p, {
    groupId: Bank.SIDE_INTERFACE_ID, childId: Bank.SIDE_ITEMS_CHILD, itemId: id, slot, buttonNum, option,
  });
  deposit(1, 1, "Deposit-1");
  assert.deepEqual(bank.getValidItems().map(meta), [null]);
  deposit(3, 7, "Deposit-All-but-1");
  assert.equal(inventory.getValidItems().length, 3);
  deposit(2, 8, "Deposit-All");
  assert.deepEqual(bank.getValidItems().map(meta), [null, savedB]);
  assert.deepEqual(inventory.getValidItems().map(meta), [savedA, null]);

  deposit(3, 6, "Deposit-X");
  const prompt = p.getEnteredAmountAction();
  assert.ok(prompt);
  inventory.swap(0, 3);
  prompt.execute(1);
  assert.deepEqual(bank.getValidItems().map(meta), [null, savedB]);
});

test("legacy bank search withdraws the selected roll and keeps the other result", t => {
  const player = actor(t), id = I.RUNE_SCIMITAR;
  const inventory = player.getInventory(), bank = player.getBank(0);
  const first = variant(id), selected = variant(id, "savage", "might");
  bank.add(first, false).add(selected, false);
  player.setStatus(core.PlayerStatus.BANKING);
  player.setInterfaceId(Bank.MAIN_INTERFACE_ID);
  Bank.search(player, "rune scimitar");
  const search = player.getBank(Bank.BANK_SEARCH_TAB_INDEX);
  const selectedSlot = search.getItems().findIndex(item => item.equals(selected));
  assert.ok(selectedSlot > 0, "the selected roll follows a different copy of the same item");

  Bank.withdraw(player, id, selectedSlot, 1, Bank.BANK_SEARCH_TAB_INDEX);
  assert.deepEqual(inventory.getValidItems().map(meta), [meta(selected)]);
  assert.deepEqual(bank.getValidItems().map(meta), [meta(first)]);
  assert.deepEqual(search.getValidItems().map(meta), [meta(first)]);
});

test("inventory and bank drag replies identify affixed copies even when the item IDs are identical", async (t) => {
  const p = actor(t), id = I.RUNE_SCIMITAR;
  const connection = Object.assign(Object.create(ClientConnection.prototype), { player: p });
  const updates = [];
  const opcode = core.encodePluginMessage("diablo-items", {})[0];
  t.mock.method(p.getSession(), "sendClientPacket", packet => {
    if (packet[0] === opcode) {
      const { channel, data } = JSON.parse(packet.subarray(3).toString());
      if (channel === "diablo-items") updates.push(data);
    }
    return true;
  });

  p.getInventory().add(variant(id), false).add(new core.Item(id), false);
  await connection.dispatch([{ type: "inventory_move", from: 0, to: 1 }], true);
  const inventory = updates.find(update => update.scope === "inventory" && update.move);
  assert.deepEqual(inventory.move, [0, 1]);
  assert.deepEqual(inventory.entries.map(({ slot, itemId }) => [slot, itemId]), [[1, id]]);

  p.setStatus(core.PlayerStatus.BANKING);
  p.setInterfaceId(Bank.MAIN_INTERFACE_ID);
  const side = (Bank.SIDE_INTERFACE_ID << 16) | Bank.SIDE_ITEMS_CHILD;
  await connection.dispatch([{ type: "widget_drag", sourceWidgetId: side, targetWidgetId: side,
    sourceSlot: 1, targetSlot: 0, sourceItemId: id, targetItemId: id }], true);
  const sideReply = updates.findLast(update => update.scope === "inventory" && update.move);
  assert.deepEqual(sideReply.move, [1, 0]);
  assert.deepEqual(sideReply.entries.map(({ slot, itemId }) => [slot, itemId]), [[0, id]]);

  p.getBank(0).add(variant(id), false).add(new core.Item(id), false);
  const grid = (Bank.MAIN_INTERFACE_ID << 16) | Bank.ITEMS_CHILD;
  await connection.dispatch([{ type: "widget_drag", sourceWidgetId: grid, targetWidgetId: grid,
    sourceSlot: 0, targetSlot: 1, sourceItemId: id, targetItemId: id }], true);
  const bank = updates.filter(update => update.scope === "bank");
  assert.deepEqual(bank.at(-2).entries.map(({ slot, itemId }) => [slot, itemId]), [[1, id]]);
  assert.deepEqual(bank.at(-1).move, [0, 1], "the metadata snapshot arrives before the bank move reply");
});

test("a completed direct trade and a declined trade preserve the actual item instance", (t) => {
  const p = actor(t), q = actor(t, Progress.STAGE.UNSTARTED), item = variant(), saved = meta(item);
  p.getInventory().add(item, false);
  p.getTrading().requestTrade(q); q.getTrading().requestTrade(p);
  p.getTrading().handleItem(item.getId(), 1, 0, p.getInventory(), p.getTrading().getContainer());
  assert.deepEqual(p.getTrading().getContainer().getValidItems()[0].getMeta(), saved);
  for (const trader of [p, q, p, q]) {
    trader.getTrading().button_delay.stop(); trader.getTrading().acceptTrade();
  }
  assert.deepEqual(q.getInventory().getValidItems()[0].getMeta(), saved);
  assert.equal(p.getInventory().getValidItems().length, 0);
  p.getTrading().request_delay.stop(); q.getTrading().request_delay.stop();
  q.getTrading().requestTrade(p); p.getTrading().requestTrade(q);
  q.getTrading().handleItem(item.getId(), 1, 0, q.getInventory(), q.getTrading().getContainer());
  q.getTrading().closeTrade();
  assert.deepEqual(q.getInventory().getValidItems()[0].getMeta(), saved);
});

test("bulk trade offers and removals never cross between plain gear and distinct rolls", (t) => {
  const p = actor(t), q = actor(t), id = I.RUNE_SCIMITAR;
  const first = variant(id), second = variant(id, "savage", "might");
  const savedFirst = meta(first), savedSecond = meta(second);
  const inventory = p.getInventory(), trading = p.getTrading(), offer = trading.getContainer();
  inventory.add(first, false).add(new core.Item(id), false).add(second, false);
  trading.requestTrade(q); q.getTrading().requestTrade(p);
  trading.handleItem(id, 28, 1, inventory, offer);
  assert.deepEqual(offer.getValidItems().map(meta), [null]);
  trading.handleItem(id, 28, 2, inventory, offer);
  assert.deepEqual(offer.getValidItems().map(meta), [null, savedSecond]);
  assert.deepEqual(inventory.getValidItems().map(meta), [savedFirst]);
  trading.handleItem(id, 28, 0, offer, inventory);
  assert.deepEqual(offer.getValidItems().map(meta), [savedSecond]);
  for (const trader of [p, q, p, q]) {
    trader.getTrading().button_delay.stop(); trader.getTrading().acceptTrade();
  }
  assert.deepEqual(q.getInventory().getValidItems().map(meta), [savedSecond]);
  assert.deepEqual(inventory.getValidItems().map(meta), [savedFirst, null]);
});

test("a declined trade returns existing gear unmodified even when it must go on the floor", t => {
  forceRarity(t, 'rare');
  const player = actor(t), partner = actor(t);
  const inventory = player.getInventory(), trading = player.getTrading();
  t.mock.method(core.World, 'getPlayerByName', username => username === player.getUsername() ? player : undefined);
  const id = I.RUNE_SCIMITAR;
  inventory.add(new core.Item(id), false);
  trading.requestTrade(partner);
  partner.getTrading().requestTrade(player);
  trading.handleItem(id, 1, 0, inventory, trading.getContainer());
  assert.equal(trading.getContainer().getAmount(id), 1);
  inventory.add(new core.Item(I.LOGS, inventory.getFreeSlots()), false);
  trading.closeTrade();
  const returned = core.World.getItems().find(ground => !ground.isPendingRemoval() && ground.getItem().getId() === id);
  assert.ok(returned, "a completely full pack causes the return to fall on the ground");
  assert.equal(returned.getItem().getMeta(), null);
});

test("saved inventory, equipment and bank metadata rehydrate with exact rolls and independent copies", (t) => {
  const p = actor(t), q = actor(t);
  const inventory = variant(), equipment = variant(I.STAFF_OF_FIRE, "arcane", "devotion"), bank = variant(I.RUNE_SCIMITAR);
  p.getInventory().add(inventory, false); p.getEquipment().setItem(core.Equipment.WEAPON_SLOT, equipment); p.getBank(0).add(bank, false);
  const saved = JSON.parse(JSON.stringify(PlayerSave.fromPlayer(p), codec.replacer.bind(codec)), codec.reviver.bind(codec));
  codec.hydratePlayerSave(saved).applyToPlayer(q);
  for (const [a, b] of [[inventory, q.getInventory().getValidItems()[0]], [equipment, q.getEquipment().get(core.Equipment.WEAPON_SLOT)], [bank, q.getBank(0).getValidItems()[0]]]) {
    assert.deepEqual(b.getMeta(), a.getMeta());
    assert.notEqual(b.getMeta(), a.getMeta());
    assert.equal(Registry.read(b, core).instanceId, Registry.read(a, core).instanceId);
  }
  q.getInventory().getValidItems()[0].getMetaValue(Registry.VARIANT_ATTRIBUTE).prefix.rolls[0] = 3;
  assert.deepEqual(Registry.read(inventory, core).prefix.rolls, [1]);
});

test("death, floor placement and pickup preserve metadata", (t) => {
  const p = actor(t), item = variant(), saved = meta(item);
  p.getInventory().add(item, false); p.setSkullTimer(100);
  PlayerDeathTask.dropItems(p, null, p.getLocation());
  const ground = core.World.getItems().find((entry) => entry.getItem().getId() === item.getId());
  assert.ok(ground); assert.deepEqual(ground.getItem().getMeta(), saved);
  core.ItemOnGroundManager.pickup(p, ground);
  assert.deepEqual(p.getInventory().getValidItems()[0].getMeta(), saved);
});

test("unfinished players can recover their own affixed gear but cannot take another player's", (t) => {
  const owner = actor(t), unfinished = actor(t, Progress.STAGE.RESOLVE);
  const { ItemOnGroundManager: ground, Skill } = core;
  const item = variant();
  const publicDrop = ground.registerLocation(owner, item, owner.getLocation(), null, { public: true });
  assert.equal(ground.transferToInventory(unfinished, publicDrop), 0);

  unfinished.getSkillManager().setCurrentLevel(Skill.MAGIC, 33);
  unfinished.getInventory().add(new core.Item(I.LAW_RUNE), false).add(new core.Item(I.AIR_RUNE), false);
  new MagicOnItemPacketListener().castGroundItem(unfinished, item.getId(), 3222, 3218, 1168);
  assert.equal(unfinished.getInventory().getAmount(I.LAW_RUNE), 1, "denied before spending runes");
  assert.match(unfinished.messages.at(-1), /Complete A Curious Edge/);

  assert.equal(ground.transferToInventory(owner, publicDrop), 1, "denial left the drop intact");
  const own = ground.registers(unfinished, item.clone());
  assert.equal(ground.transferToInventory(unfinished, own), 1, "traded gear remains recoverable");
  const ordinary = ground.registerLocation(owner, new core.Item(I.COINS), owner.getLocation(), null, { public: true });
  assert.equal(ground.transferToInventory(unfinished, ordinary), 1);

  owner.setSkullTimer(100);
  PlayerDeathTask.dropItems(owner, unfinished, owner.getLocation());
  const pvpDrop = core.World.getItems().find(entry => !entry.isPendingRemoval() && entry.getItem().getId() === item.getId());
  assert.equal(pvpDrop.getOwner(), unfinished.getUsername());
  assert.equal(ground.transferToInventory(unfinished, pvpDrop), 0, "PvP loot did not belong to the killer");
  unfinished.setAttribute(`quest.${Progress.KEY}.stage`, Progress.STAGE.COMPLETE);
  assert.equal(ground.transferToInventory(unfinished, pvpDrop), 1, "completion unlocks affixed PvP loot");
});

test("a committed SQLite save preserves affixes after reopening the persistence backend", async (t) => {
  const p = actor(t), q = actor(t), item = variant(), saved = meta(item);
  p.getInventory().add(item, false);
  p.getBank(0).add(variant(I.RUNE_SCIMITAR), false);
  let persistence;
  const Sqlite = require("../plugins/persistence/SqlitePlayerPersistence.plugin");
  Sqlite.register({ getSkillManager: () => core.SkillManager, setPlayerPersistence: (value) => { persistence = value; }, log() {} });
  async function close(backend) {
    const writer = backend.writer;
    backend.writer = null;
    await writer?.terminate();
    backend.database.close();
  }
  try {
    persistence.save(p, "affix-test");
    await persistence.flush();
  } finally {
    await close(persistence);
  }
  const reopened = new Sqlite.SqlitePlayerPersistence();
  try {
    reopened.load(p.getUsername()).applyToPlayer(q);
    assert.deepEqual(q.getInventory().getValidItems()[0].getMeta(), saved);
    assert.deepEqual(q.getBank(0).getValidItems()[0].getMeta(), p.getBank(0).getValidItems()[0].getMeta());
  } finally {
    await close(reopened);
  }
});

test("unsafe conversions are vetoed for exact instances without blocking ordinary copies", (t) => {
  const p = actor(t), a = variant(), plain = new core.Item(I.ABYSSAL_WHIP);
  p.getInventory().add(a, false).add(plain, false);
  assert.equal(PM.emitCanUseItem(p, a.getId(), "magic", undefined, a), false);
  assert.equal(PM.emitCanUseItem(p, plain.getId(), "magic", undefined, plain), null);
  assert.equal(PM.emitCanUseItem(p, a.getId(), "action", "Wield", a), null);
  const sale = { item: a, allow: true }; PM.emitCustomEvent("ge:can-sell-item", sale); assert.equal(sale.allow, false);
  const shop = { item: a, sellable: true }; PM.emitCustomEvent("shop:can-sell", shop); assert.equal(shop.sellable, false);
  UseItemPacketListener.itemOnItem(p, 0, 1);
  assert.deepEqual(p.getInventory().getItems()[0].getMeta(), a.getMeta());
  assert.ok(p.messages.some((line) => line.includes("cannot be converted")));
});

test("GE offers refuse affixed instances and sell only ordinary copies beside them", (t) => {
  const ge = require("../plugins/interface/GrandExchange.plugin")._test;
  ge.setApi(PM.createApi("GrandExchange"));
  const p = actor(t), item = variant(), saved = meta(item);
  p.getInventory().add(item, false);
  p.setInterfaceId(465);
  const offer = { itemId: item.getId(), quantity: 1, price: 1, sell: true, slot: 0 };
  const warned = { itemId: offer.itemId, quantity: 1, price: 1 };
  ge.setOffer(p, offer);
  ge.confirm(p, offer, warned);
  assert.deepEqual(p.getInventory().getValidItems()[0].getMeta(), saved);
  assert.match(p.messages.at(-1), /Affixed equipment cannot be converted/);
  const oldPersistence = core.GameConstants.PLAYER_PERSISTENCE;
  core.GameConstants.PLAYER_PERSISTENCE = { save() {} };
  t.after(() => { core.GameConstants.PLAYER_PERSISTENCE = oldPersistence; });
  p.getInventory().add(new core.Item(item.getId()), false);
  ge.confirm(p, offer, warned);
  assert.equal(p.getInventory().getValidItems().length, 1);
  assert.deepEqual(p.getInventory().getValidItems()[0].getMeta(), saved);
  assert.equal(p.getAttribute(ge.OFFERS_ATTRIBUTE)[0].quantity, 1);
});

test("loadout caps limit bonuses while preserving a weapon's defence drawback", (t) => {
  const p = actor(t);
  for (const id of [I.RUNE_FULL_HELM, I.RUNE_PLATEBODY, I.RUNE_PLATELEGS, I.RUNE_KITESHIELD, I.RUNE_BOOTS]) {
    const item = variant(id, "defiant", "fortitude", () => 0.999999);
    p.getEquipment().setItem(item.getDefinition().getEquipmentType().getSlot(), item);
  }
  p.getEquipment().setItem(core.Equipment.WEAPON_SLOT, variant(I.ABYSSAL_WHIP, "savage", "devotion"));
  const bonuses = new Array(14).fill(0);
  Runtime.applyBonuses({ core }, { player: p, bonuses });
  assert.equal(bonuses[5], Registry.BONUS_CAPS[5] - 8);
  assert.equal(bonuses[8], 15);
  const vetoed = new Array(14).fill(0);
  Runtime.applyBonuses({ core: { ...core, PluginManager: { emitCanUseItem: () => false } } }, { player: p, bonuses: vetoed });
  assert.deepEqual(vetoed, new Array(14).fill(0), "mode-disabled equipment grants no affix bonuses");
});

test("NPC placement rolls each unit once and never rolls noted rewards", (t) => {
  const p = actor(t); const grounded = [];
  t.mock.method(PM, "getPluginConfig", (key, fallback) => key === "DiabloItems:rarePercent" ? 100 : ["DiabloItems:uncommonPercent", "DiabloItems:uniquePercent", "DiabloItems:setPercent"].includes(key) ? 0 : fallback);
  t.mock.method(core.ItemOnGroundManager, "registerLocation", (_p, item) => { grounded.push(item); });
  NpcDrops.__internals.placeDrops(p, [{ itemId: I.RUNE_SCIMITAR, amount: 2 }, { itemId: I.RUNE_SCIMITAR, amount: 1, noted: true }], p.getLocation());
  assert.equal(grounded.length, 3);
  assert.equal(Registry.read(grounded[0], core).category, "rare");
  assert.notEqual(Registry.read(grounded[0], core).instanceId, Registry.read(grounded[1], core).instanceId);
  assert.equal(grounded[2].getMeta(), null);
});

test("hover data contains only modifier changes and leaves native totals in the equipment screen", (t) => {
  const text = Hover.tooltip(variant(I.ABYSSAL_WHIP, "savage", "might"), core);
  assert.match(text.replace(/<[^>]*>/g,''), /Savage Abyssal whip of Might/);
  assert.match(text, /\+4 melee strength/);
  assert.match(text, /ff8888>-8 melee defence/);
  assert.doesNotMatch(text.split('<br>').slice(1).join('<br>'),/Savage|of Might/,"modifier names appear only in the action title");
  assert.doesNotMatch(text, /Item totals|Melee strength: \+86|Stab accuracy:/);
  assert.equal(Hover.tooltip(new core.Item(I.ABYSSAL_WHIP), core), null);
  const p = actor(t);
  const bow = variant(I.MAGIC_SHORTBOW, "relentless", null);
  p.getEquipment().setItem(core.Equipment.WEAPON_SLOT, bow);
  let interval = 3;
  t.mock.method(p, "getBaseAttackSpeed", () => interval);
  const messages = [];
  t.mock.method(p.getSession(), "sendClientPacket", data => messages.push(data));
  const api = { core: { ...core, encodePluginMessage: (_channel, data) => data } };
  const sendEquipment = () => {
    Hover.sendScope(api, p, "equipment", p.getEquipment().getItems(), Combat.aggregate(p, core));
    const { entries, equipmentEffects } = messages.pop();
    return [entries[0].text, equipmentEffects.join(" ")];
  };
  for (const lines of sendEquipment()) {
    assert.match(lines, /Attack every 2 ticks \(was 3\)/);
    assert.match(lines, /-40% max hit, -8% accuracy roll/);
  }
  interval = 2;
  for (const lines of sendEquipment()) {
    assert.match(lines, /No speed change in this style/);
    assert.doesNotMatch(lines, /max hit|accuracy/);
  }
  const bases=[I.RUNE_SCIMITAR,I.RUNE_WARHAMMER,I.ABYSSAL_WHIP,I.MAGIC_SHORTBOW,I.STAFF_OF_FIRE,I.RUNE_FULL_HELM,I.RUNE_PLATEBODY,I.RUNE_PLATELEGS,I.RUNE_BOOTS,I.LEATHER_GLOVES,I.RUNE_KITESHIELD,I.AMULET_OF_FURY,I.RING_OF_RECOIL,I.OBSIDIAN_CAPE];
  for(const id of bases)for(const options of [
    {category:'rare'},...Registry.uniqueChoices(new core.Item(id),core).map(d=>({category:'unique',uniqueId:d.id})),
    ...setPieces(new core.Item(id)).map(d=>({category:'set',setPieceId:d.id})),
  ]) {
    const item=new core.Item(id);
    if(generate(item,{...options,random:()=>0.999999}))assert.ok(Hover.tooltip(item,core).length<=2000,`${id} ${JSON.stringify(options)} fits the client tooltip limit`);
  }
});

test('item names keep the base white and color only modifier names by rarity',()=>{
  const rare=Registry.describe(variant(),core);
  assert.match(rare.name,/<col=ffff00>Brutal<\/col> <col=ffffff>Abyssal whip<\/col> <col=ffff00>of Devotion<\/col>/);
  const magic=Registry.describe(variant(I.ABYSSAL_WHIP,'brutal',null),core);
  assert.match(magic.name,/<col=7799ff>Brutal<\/col> <col=ffffff>Abyssal whip<\/col>/);
  const item=new core.Item(I.RUNE_FULL_HELM);generate(item,{category:'set',setPieceId:'sigons-guard:head'});
  assert.match(Registry.describe(item,core).name,/<col=44ff44>Kinshra Bulwark<\/col> <col=ffffff>Rune full helm<\/col>/);
  const unique=new core.Item(I.ABYSSAL_WHIP);
  generate(unique,{category:'unique',uniqueId:'dawncleaver-reforged'});
  assert.match(Registry.describe(unique,core).name,/<col=ff9900>Dawncleaver<\/col> <col=ffffff>Abyssal whip<\/col>/);
});

test("curses roll alone or with ordinary affixes and color only the harmful title red", () => {
  const itemId = I.ABYSSAL_WHIP;
  const prefix = variant(itemId, "broken", null);
  const mixed = variant(itemId, "brutal", "suffering");
  const backfire = variant(itemId, "backfiring", "might");
  assert.equal(Registry.read(prefix, core).category, "magic");
  assert.match(Hover.tooltip(prefix, core), /<col=ff5555>Broken<\/col> <col=ffffff>Abyssal whip<\/col>/);
  assert.equal(Registry.read(mixed, core).category, "rare");
  assert.match(Hover.tooltip(mixed, core), /<col=ffff00>Brutal<\/col> <col=ffffff>Abyssal whip<\/col> <col=ff5555>of Suffering<\/col>/);
  assert.equal(Registry.isCurse(Registry.AFFIXES.get("sluggish")), true, "slower attacks are harmful");
  assert.equal(Registry.isCurse(Registry.AFFIXES.get("savage")), false, "tradeoffs are not curses");
  assert.match(Hover.tooltip(backfire, core), /<col=ff5555>Backfiring<\/col>/);
  assert.match(Hover.tooltip(backfire, core), /<col=ff8888>20% chance to lose up to 2 HP when you hit a monster/);
  const rupture = variant(itemId, null, "of-rupture");
  assert.match(Hover.tooltip(rupture, core), /<col=7799ff>of Rupture<\/col>/);
  assert.match(Hover.tooltip(rupture, core), /<col=ff8888>Costs 4 HP/);
  const foulBlood = variant(itemId, "adder-tipped", "of-foul-blood");
  assert.match(Hover.tooltip(foulBlood, core), /<col=ff5555>of Foul Blood<\/col>/);

  for (const curse of require("../plugins/items/data/diablo-cursed-affixes.json")) {
    assert.ok(Registry.isCurse(curse), curse.id);
    assert.equal(curse.rareFavored, undefined);
  }
  for (const family of ["melee", "ranged", "magic", "armour"]) {
    for (const type of ["prefix", "suffix"]) {
      const entries = Registry.pool(family, type);
      const cursed = entries.filter(definition => Registry.isCurse(definition));
      assert.ok(cursed.length >= 2);
      assert.ok(cursed.reduce((sum, definition) => sum + Registry.rollWeight(definition), 0)
        < entries.reduce((sum, definition) => sum + Registry.rollWeight(definition), 0) * 0.1);
    }
  }
});

const Combat = require('../plugins/items/diabloitems/Combat.DiabloItems');
const Admin = require('../plugins/items/diabloitems/Admin.DiabloItems')._test;
function forceRarity(t, category) {
  t.mock.method(PM, 'getPluginConfig', (key, fallback) => {
    const names = { uncommon:'uncommonPercent', rare:'rarePercent', unique:'uniquePercent', set:'setPercent' };
    for (const [name,suffix] of Object.entries(names)) if (key === `DiabloItems:${suffix}`) return category === name ? 100 : 0;
    return fallback;
  });
}

test('crafting rolls only the new product, not an earlier bank withdrawal sharing its base', t => {
  forceRarity(t,'rare'); const p=actor(t);
  p.getInventory().add(new core.Item(I.RUNE_SCIMITAR),false);
  const items = p.getInventory().addWithReceipt(new core.Item(I.RUNE_SCIMITAR), false);
  const [fresh] = items;
  PM.emitCustomEvent('skills:produced',{player:p,itemId:I.RUNE_SCIMITAR,amount:1,items});
  assert.equal(Registry.hasVariant(p.getInventory().getItems()[0]),false);
  assert.equal(Registry.read(fresh,core).category,'rare');const saved=meta(fresh);
  PM.emitCustomEvent('crafting:made',{player:p,itemId:I.RUNE_SCIMITAR,items});
  assert.deepEqual(fresh.getMeta(),saved,'duplicate production notifications never reroll');
});

test('a stale exact crafting output cannot fall back to a different copy in inventory', t => {
  forceRarity(t, 'rare');
  const player = actor(t), inventory = player.getInventory();
  const output = new core.Item(I.BLOODBARK_BODY);
  inventory.add(new core.Item(output.getId()), false);
  const unrelated = inventory.getItems()[0];
  PM.emitCustomEvent('runecrafting:bark-infused', { player, itemId: output.getId(), item: output });
  assert.equal(Registry.read(unrelated, core), null);
  assert.equal(unrelated.getMetaValue(Registry.ORIGIN_ATTRIBUTE), undefined);
});

test('specialized crafting events roll new equipment, including slot-replacement products', t => {
  forceRarity(t,'rare');const p=actor(t);
  for(const [name,id,fields] of [
    ['crystal-singing:sung',I.CRYSTAL_HALBERD,{itemId:I.CRYSTAL_HALBERD}],
    ['crafting:gem-sickle-made',I.RUBY_SICKLE_B_,{product:I.RUBY_SICKLE_B_}],
    ['runecrafting:bark-infused',I.BLOODBARK_BODY,{itemId:I.BLOODBARK_BODY}],
  ]) {
    assert.ok(Number.isInteger(id),name);
    const slot=p.getInventory().getEmptySlot();
    if(name==='runecrafting:bark-infused')p.getInventory().set(slot,new core.Item(id));
    else p.getInventory().add(new core.Item(id),false);
    const item=p.getInventory().getItems()[slot];
    PM.emitCustomEvent(name,{player:p,...fields,item});
    assert.equal(Registry.read(item,core)?.category,'rare',name);
  }
});

test('shop provenance survives saves and prevents affixes when a purchase is dropped', t => {
  forceRarity(t,'rare');const p=actor(t);p.getInventory().add(new core.Item(I.ABYSSAL_WHIP),false);
  const purchased=p.getInventory().getItems()[0];PM.emitCustomEvent('shop:prepare-delivery',{player:p,item:purchased});
  const ground=core.ItemOnGroundManager.registers(p,purchased.clone());assert.equal(Registry.hasVariant(ground.getItem()),false);
  const saved=JSON.parse(JSON.stringify(PlayerSave.fromPlayer(p),codec.replacer.bind(codec)),codec.reviver.bind(codec));
  const q=actor(t);codec.hydratePlayerSave(saved).applyToPlayer(q);
  assert.equal(q.getInventory().getItems()[0].getMetaValue(Registry.ORIGIN_ATTRIBUTE),'shop');
  const noted=new core.Item(new core.Item(I.RUNE_SCIMITAR).getDefinition().getNoteId());
  PM.emitCustomEvent('shop:prepare-delivery',{player:p,item:noted});
  noted.setId(I.RUNE_SCIMITAR);
  assert.equal(generate(noted,{category:'rare'}),false,'unnoting a shop purchase cannot evade its saved exclusion');
});

test('ground creation supports any equipment base, preserves native charges and cannot reroll', t => {
  forceRarity(t,'rare');const p=actor(t),item=new core.Item(I.AMULET_OF_FURY);
  t.mock.method(core.World, 'getPlayerByName', username => username === p.getUsername() ? p : undefined);
  const ground=core.ItemOnGroundManager.registers(p,item),saved=meta(ground.getItem());
  assert.equal(Registry.read(item,core).category,'rare');
  core.ItemOnGroundManager.pickup(p,ground);
  const second=core.ItemOnGroundManager.registers(p,p.getInventory().getValidItems()[0].clone());assert.deepEqual(second.getItem().getMeta(),saved);
  const charged=new core.Item(I.TOXIC_BLOWPIPE,1,{'toxic-blowpipe':{scales:100,dartId:I.IRON_DART,dartAmount:10}});
  assert.equal(generate(charged,{category:'rare'}),true);assert.equal(charged.getMetaValue('toxic-blowpipe').scales,100);
});

test('dropping existing plain gear by hand or on death never creates an affix', t => {
  forceRarity(t, 'rare');
  const player = actor(t), inventory = player.getInventory();
  t.mock.method(core.World, 'getPlayerByName', username => username === player.getUsername() ? player : undefined);
  inventory.add(new core.Item(I.RUNE_SCIMITAR), false);
  DropItemPacketListener.drop(player, I.RUNE_SCIMITAR, inventory.constructor.INTERFACE_ID, 0, true);
  const dropped = core.World.getItems().find(ground => !ground.isPendingRemoval() && ground.getItem().getId() === I.RUNE_SCIMITAR);
  assert.ok(dropped, 'the native drop action put the item on the floor');
  assert.equal(dropped.getItem().getMeta(), null);

  for (let i = 0; i < 4; i++) inventory.add(new core.Item(I.RUNE_PLATEBODY), false);
  PlayerDeathTask.dropItems(player, null, player.getLocation());
  const deathDrop = core.World.getItems().find(ground => !ground.isPendingRemoval() && ground.getItem().getId() === I.RUNE_PLATEBODY);
  assert.ok(deathDrop, 'a plain item outside the kept slots reached the floor');
  assert.equal(deathDrop.getItem().getMeta(), null);
});

test('native charging and jewellery actions preserve affixes and exact instance identity', t => {
  const Trident=require('../plugins/items/Trident.plugin');Trident.register(PM.createApi('AffixTridentTest'));
  const p=actor(t), item=variant(I.UNCHARGED_TRIDENT,'arcane','devotion');
  p.getInventory().add(item,false);
  for(const [id,amount] of [[I.DEATH_RUNE,2],[I.CHAOS_RUNE,2],[I.FIRE_RUNE,10],[I.COINS,20]])p.getInventory().add(new core.Item(id,amount),false);
  const held=p.getInventory().getItems()[0],saved=Registry.read(held,core);
  UseItemPacketListener.itemOnItem(p,1,0);
  assert.equal(held.getId(),I.TRIDENT_OF_THE_SEAS,'the native item-on-item charge handler ran');
  assert.equal(Trident._test.getCharges(held),2);
  assert.equal(Registry.read(held,core)?.instanceId,saved.instanceId,'charged ID retains its affix identity');
  assert.deepEqual(Registry.read(held,core).prefix,saved.prefix);
  assert.equal(PM.emitCanUseItem(p,held.getId(),'action','Uncharge',held),null);
  Trident._test.unchargeTrident({player:p,item:held});
  assert.equal(Registry.read(held,core)?.instanceId,saved.instanceId);
  const jewellery=variant(I.AMULET_OF_GLORY_6_,'defiant','devotion');
  for(const option of ['Rub','Teleport','Check'])assert.equal(PM.emitCanUseItem(p,jewellery.getId(),'action',option,jewellery),null);
  assert.equal(PM.emitCanUseItem(p,held.getId(),'action','Dismantle',held),false);
  const fang=new core.Item(I.MAGIC_FANG);
  assert.equal(PM.emitCanUseItem(p,held.getId(),'use',undefined,held,{items:[held,fang]}),false,'an upgrade component is not a charge resource');
});

test('normal drops are checked once so repeated dropping cannot farm better rolls', t => {
  forceRarity(t,'normal');const p=actor(t),item=new core.Item(I.ABYSSAL_WHIP);core.ItemOnGroundManager.registers(p,item);
  assert.equal(Registry.hasVariant(item),false);assert.equal(item.getMetaValue(Registry.ORIGIN_ATTRIBUTE),'drop');
  assert.equal(generate(item,{category:'rare'}),false);
});

test('unique packages are exclusive, compatible, and persist beside fixed set-piece identities', t => {
  const bases=[I.ABYSSAL_WHIP,I.RUNE_SCIMITAR,I.RUNE_WARHAMMER,I.DRAGON_DAGGER,I.MAGIC_SHORTBOW,I.STAFF_OF_FIRE,I.RUNE_PLATEBODY];
  for (const definition of Registry.DATA.uniques) {
    const base = bases.find(id => Registry.compatible(definition, new core.Item(id), core));
    assert.ok(base, definition.id);
    for (const [random, endpoint] of [[0, 'min'], [0.999999, 'max']]) {
      const item = new core.Item(base);
      assert.ok(generate(item, {category:'unique',uniqueId:definition.id,random:()=>random}), definition.id);
      const roll = Registry.read(item, core);
      assert.equal(roll.category, 'unique');
      assert.equal(roll.prefix, null);
      assert.equal(roll.suffix, null);
      assert.equal(roll.setPiece, null);
      assert.deepEqual(roll.unique.rolls, definition.effects.map(effect => effect.value ?? effect[endpoint]));
      if (definition.mechanic) {
        assert.ok(Registry.describe(item, core).lines.includes(definition.mechanic.summary));
        assert.ok(definition.mechanic.lines.every(line => Hover.tooltip(item, core).includes(line)));
      }
    }
  }
  const needle=new core.Item(I.MAGIC_SHORTBOW);
  assert.ok(generate(needle,{category:'unique',uniqueId:'wraith-needle-reforged',random:()=>0}));
  const needleRoll=Registry.read(needle,core);
  assert.deepEqual(needleRoll.unique.rolls,[-1,150,20,-8]);
  const p=actor(t),q=actor(t),unique=new core.Item(I.ABYSSAL_WHIP),piece=new core.Item(I.RUNE_FULL_HELM);
  generate(unique,{category:'unique',uniqueId:'dawncleaver-reforged'});generate(piece,{category:'set',setPieceId:'sigons-guard:head'});
  p.getInventory().add(unique,false);p.getBank(0).add(piece,false);
  const saved=JSON.parse(JSON.stringify(PlayerSave.fromPlayer(p),codec.replacer.bind(codec)),codec.reviver.bind(codec));
  codec.hydratePlayerSave(saved).applyToPlayer(q);
  assert.deepEqual(q.getInventory().getItems()[0].getMeta(),unique.getMeta());assert.deepEqual(q.getBank(0).getValidItems()[0].getMeta(),piece.getMeta());
  for (const id of [I.RUNE_CROSSBOW, I.BOW_OF_FAERDHINEN, I.BOW_OF_FAERDHINEN_INACTIVE_, I.CRYSTAL_BOW, I.DARK_BOW]) {
    assert.ok(!Registry.uniqueChoices(new core.Item(id), core).some(definition => definition.id === 'stormpin'),
      'Stormpin needs a bow that fires one arrow from the ammo slot');
  }
});

test("new affixes follow native weapon profiles and saved rolls remain readable", t => {
  require('../plugins/items/EclipseAtlatl.plugin').register(PM.createApi('AffixAtlatlTest'));
  const atlatl = new core.Item(I.ECLIPSE_ATLATL);
  const atlatlChoices = Registry.uniqueChoices(atlatl, core);
  assert.ok(atlatlChoices.some(definition => definition.id === 'snowpiercer'));
  assert.ok(!atlatlChoices.some(definition => definition.id === 'stormpin'
    || definition.effects.some(effect => effect.stat === 'ranged-strength')));
  assert.equal(generate(atlatl, { prefix: 'deadly', suffix: null }), false);
  assert.ok(!setPieces(atlatl).some(choice => choice.set.id === 'fremennik-wayfinders'));

  const spear = new core.Item(I.BLUE_MOON_SPEAR);
  assert.equal(Registry.familyOf(spear, core), 'magic');
  assert.ok(generate(spear, { category: 'unique', uniqueId: 'stillwater' }));
  const saved = Registry.read(spear, core);
  const oldUnique = { id: 'dawncleaver-reforged', rolls: [5, 8, 2, -8] };
  spear.setMetaValue(Registry.VARIANT_ATTRIBUTE, { ...saved, unique: oldUnique });
  assert.deepEqual(Registry.read(spear, core).unique, oldUnique);

  const bow = new core.Item(I.BOW_OF_FAERDHINEN_INACTIVE_);
  assert.ok(generate(bow, { prefix: 'precise', suffix: null }));
  const bowRoll = Registry.read(bow, core);
  const player = actor(t);
  player.getEquipment().setItem(core.Equipment.WEAPON_SLOT, bow);
  assert.equal(Combat.aggregate(player, core).bonuses[4], 0, 'inactive weapons grant no affix bonuses');
  bow.setId(I.BOW_OF_FAERDHINEN);
  assert.deepEqual(Registry.read(bow, core), { ...bowRoll, baseItemId: bow.getId() });
  assert.equal(Combat.aggregate(player, core).bonuses[4], bowRoll.prefix.rolls[0]);
  bow.setId(I.BOW_OF_FAERDHINEN_INACTIVE_);
  bow.setMetaValue(Registry.VARIANT_ATTRIBUTE, { ...bowRoll, prefix: { id: 'brutal', rolls: [2] } });
  bow.setId(I.BOW_OF_FAERDHINEN);
  assert.equal(Registry.read(bow, core).prefix.id, 'brutal', 'old inactive bows keep their original rolls after charging');

  const crossbow = new core.Item(I.RUNE_CROSSBOW);
  const thrown = new core.Item(I.TONALZTICS_OF_RALOS);
  const setPieceId = 'keldagrim-crossbowmen:weapon';
  assert.ok(generate(crossbow, { category: 'set', setPieceId }));
  assert.equal(generate(thrown, { category: 'set', setPieceId }), false);
  const setRoll = Registry.read(crossbow, core);
  thrown.setMetaValue(Registry.VARIANT_ATTRIBUTE, { ...setRoll, baseItemId: thrown.getId() });
  assert.deepEqual(Registry.read(thrown, core).setPiece, setRoll.setPiece, 'older pieces survive the new weapon filter');
});

test('set thresholds count distinct worn pieces, ignore banked pieces and deactivate on removal', t => {
  const p=actor(t),set=Registry.SETS.get('sigons-guard');
  const bases={head:I.RUNE_FULL_HELM,body:I.RUNE_PLATEBODY,legs:I.RUNE_PLATELEGS,hands:I.FEROCIOUS_GLOVES,feet:I.RUNE_BOOTS,shield:I.RUNE_KITESHIELD};
  for(const piece of set.pieces){const item=new core.Item(bases[piece.id]);assert.equal(generate(item,{category:'set',setPieceId:`${set.id}:${piece.id}`}),true);p.getBank(0).add(item,false);}
  assert.equal(Combat.aggregate(p,core).activeSets.length,0);
  const piece = p.getBank(0).getValidItems()[0].clone();
  p.getEquipment().setItem(core.Equipment.HEAD_SLOT,piece);
  const single = Combat.aggregate(p,core);
  assert.equal(single.bonuses[5],1,"a single piece grants its own defence");
  assert.equal(single.activeSets[0].bonuses.length,0,"thresholds remain locked with a single piece");
  assert.equal(Registry.read(piece,core).version,2);
  for(const item of p.getBank(0).getValidItems())p.getEquipment().setItem(item.getDefinition().getEquipmentType().getSlot(),item.clone());
  const a=Combat.aggregate(p,core);assert.equal(a.activeSets[0].count,6);assert.equal(a.bonuses[10],4);assert.equal(a.bonuses[13],-2);
  p.getEquipment().setItem(core.Equipment.BODY_SLOT,new core.Item(-1,0));assert.equal(Combat.aggregate(p,core).activeSets[0].count,5);assert.equal(Combat.aggregate(p,core).bonuses[10],0);
  assert.equal(Registry.read(p.getEquipment().get(core.Equipment.HEAD_SLOT).clone().setId(I.RUNE_PLATEBODY),core),null);
  const event={player:p,lines:[],setTexts:[]};PM.emitCustomEvent('equipment:effects',event);assert.ok(event.lines.some(line=>line.includes('Kinshra Bulwark')));assert.ok(event.affixLines.length>0);
  const messages = [];
  const opcode = core.encodePluginMessage("diablo-items", {})[0];
  t.mock.method(p.getSession(), "sendClientPacket", packet => {
    if (packet[0] === opcode) messages.push(JSON.parse(packet.subarray(3).toString()).data);
  });
  const api = { core };
  const bank = p.getBank(0).getValidItems();
  Hover.sendScope(api, p, "bank", bank);
  const [definition, snapshot] = messages;
  assert.equal(definition.set.id, set.id);
  assert.deepEqual(definition.set.bonuses[0].lines, [
    '<col=99ee99>+4 melee defence</col>', '<col=ff8888>-2 magic accuracy</col>',
  ]);
  assert.deepEqual(definition.set.pieces.find(piece => piece.id === "body"),
    { id: "body", name: "Fortress Plate", slot: "Body", lines: ['<col=99ee99>+2 melee defence</col>'] });
  assert.equal(snapshot.entries[0].setPiece.pieceId, "head");
  assert.deepEqual(snapshot.entries[0].text.split('<br>').slice(1), ['<col=99ee99>+1 melee defence</col>'],
    "the item tooltip shows its own stat while the roster and thresholds are shared");
  const worn = Combat.aggregate(p, core);
  Hover.sendScope(api, p, "equipment", p.getEquipment().getItems(), worn);
  const progress = messages.find(message => message.scope === "equipment").setProgress[0];
  assert.equal(progress.worn.length, 5);
  assert.ok(!progress.worn.includes("body"));
  assert.ok(!progress.lines.some(line => line.includes("melee strength")), "locked threshold effects are absent from live progress");
  assert.equal(messages.filter(message => message.set).length, 1, "equipment and bank share one set definition");
});

function setPiece(itemId, pieceId) {
  const item = new core.Item(itemId);
  assert.ok(generate(item, { category: "set", setPieceId: "sigons-guard:" + pieceId }));
  return item;
}

function viewSet(player, item, overrides = {}) {
  const { setId, pieceId } = Registry.read(item, core).setPiece;
  const event = {
    player, channel: "diablo-items", handled: false,
    data: { type: "view-set", scope: "inventory", slot: 0, itemId: item.getId(), setId, pieceId, ...overrides },
  };
  PM.emitCustomEvent("network:plugin-message", event);
  assert.equal(event.handled, true);
  return player.getPacketSender().getSubInterfaceAt(SetDetails.FLOATER);
}

test("Set Details resolves the current authorized container and rejects stale set items", t => {
  const player = actor(t, Progress.STAGE.DELIVER);
  const partner = actor(t);
  const helm = setPiece(I.RUNE_FULL_HELM, "head");
  const body = setPiece(I.RUNE_PLATEBODY, "body");
  const inventory = player.getInventory();
  const sender = player.getPacketSender();
  const { GROUP, FLOATER } = SetDetails;
  const close = () => sender.closeSubInterface(FLOATER);

  inventory.add(helm, false).add(new core.Item(helm.getId()), false);
  assert.equal(viewSet(player, helm), undefined, "Meriel's lesson is required for recognition");
  player.setAttribute("quest." + Progress.KEY + ".stage", Progress.STAGE.RECOGNITION);
  assert.equal(viewSet(player, helm, { slot: 1 }), undefined, "a plain copy with the same base ID cannot satisfy a stale request");
  assert.equal(viewSet(player, helm, { pieceId: "body" }), undefined, "the server checks the actual set piece");
  assert.equal(viewSet(player, helm, { setId: "arceuus-ossuary" }), undefined, "the server checks the actual set");
  assert.equal(viewSet(player, helm, { itemId: body.getId() }), undefined, "the server checks the current base item");
  assert.equal(viewSet(player, helm, { slot: -1 }), undefined);
  assert.equal(viewSet(player, helm)?.groupId, GROUP);
  close();

  player.getBank(1).add(helm, false);
  assert.equal(viewSet(player, helm, { scope: "bank" }), undefined, "a closed bank cannot be inspected");
  player.setStatus(core.PlayerStatus.BANKING);
  player.setInterfaceId(Bank.MAIN_INTERFACE_ID);
  assert.equal(viewSet(player, helm, { scope: "bank" })?.groupId, GROUP);
  close();
  player.setInterfaceId(-1);
  player.setStatus(core.PlayerStatus.NONE);

  partner.getInventory().add(body, false);
  assert.equal(viewSet(player, body, { scope: "trade-other" }), undefined, "a closed trade cannot be inspected");
  player.getTrading().requestTrade(partner);
  partner.getTrading().requestTrade(player);
  for (const [trader, item] of [[player, helm], [partner, body]]) {
    const trading = trader.getTrading();
    trading.handleItem(item.getId(), 1, 0, trader.getInventory(), trading.getContainer());
  }
  assert.equal(viewSet(player, body, { scope: "trade-own" }), undefined);
  assert.equal(viewSet(player, body, { scope: "trade-other" })?.groupId, GROUP);
  close();
  assert.equal(viewSet(player, helm, { scope: "trade-own" })?.groupId, GROUP);
  close();
  player.getTrading().closeTrade();
  assert.equal(viewSet(player, helm, { scope: "trade-own" }), undefined);
});

test("Set Details updates worn thresholds and closes only its own floater", t => {
  const player = actor(t);
  const helm = setPiece(I.RUNE_FULL_HELM, "head");
  const body = setPiece(I.RUNE_PLATEBODY, "body");
  const { HEAD_SLOT, BODY_SLOT } = core.Equipment;
  const { GROUP, FLOATER, C, uid, tierComponents } = SetDetails;
  const sender = player.getPacketSender();
  const mainPane = (161 << 16) | 16;
  const underlying = sender.mountSubInterface(mainPane, Bank.MAIN_INTERFACE_ID, 0);
  player.setInterfaceId(Bank.MAIN_INTERFACE_ID);
  const equipment = player.getEquipment();
  equipment.setItem(HEAD_SLOT, helm);
  const strings = new Map();
  const positions = new Map();
  const sendString = sender.sendString.bind(sender);
  const sendPosition = sender.sendInterfacePosition.bind(sender);
  t.mock.method(sender, "sendString", (value, component) => {
    strings.set(component, value);
    return sendString(value, component);
  });
  t.mock.method(sender, "sendInterfacePosition", (component, x, y) => {
    positions.set(component, y);
    return sendPosition(component, x, y);
  });
  const open = () => viewSet(player, helm, { scope: "equipment", slot: HEAD_SLOT });
  const close = () => PM.emitInterfaceActionClick({ player, buttonId: uid(C.close), action: 1, handled: false });
  assert.equal(open()?.groupId, GROUP);
  assert.equal(strings.get(uid(C.name)), "Kinshra Bulwark");
  assert.equal(strings.get(uid(C.worn)), "1 / 6 pieces worn");
  const first = tierComponents(0), second = tierComponents(1);
  assert.equal(strings.get(uid(first.name)), "2 pieces");
  assert.match(strings.get(uid(first.status)), /Next \(1 more\)/);
  assert.match(strings.get(uid(C.rosterStatus)), /Selected  \/  <col=[\da-f]+>Worn/);
  const effectRows = strings.get(uid(first.effects)).split("<br>").length;
  const effectLineHeight = SetDetails.buildInterface().widgets.find(entry => entry.uid === uid(first.effects)).lineHeight;
  assert.ok(positions.get(uid(second.band)) > positions.get(uid(first.effects)) + effectRows * effectLineHeight,
    "the next tier leaves a visible gap below the preceding effects");

  equipment.setItem(BODY_SLOT, body);
  equipment.refreshItems();
  assert.equal(strings.get(uid(C.worn)), "2 / 6 pieces worn");
  assert.match(strings.get(uid(first.status)), /Active/);
  equipment.setItem(HEAD_SLOT, new core.Item(-1, 0));
  equipment.refreshItems();
  assert.equal(strings.get(uid(C.worn)), "1 / 6 pieces worn");
  assert.match(strings.get(uid(first.status)), /Next \(1 more\)/);
  assert.match(strings.get(uid(C.rosterStatus)), /Selected  \/  <col=[\da-f]+>Not worn/);
  assert.equal(close(), true);
  assert.equal(sender.getSubInterfaceAt(FLOATER), undefined);
  assert.equal(sender.getSubInterfaceAt(mainPane), underlying);
  assert.equal(player.getInterfaceId(), Bank.MAIN_INTERFACE_ID);
  assert.equal(open(), undefined, "the old equipped slot is now empty");

  equipment.setItem(HEAD_SLOT, helm);
  assert.equal(open()?.groupId, GROUP);
  const replacement = sender.mountSubInterface(FLOATER, 680, 1);
  assert.equal(close(), false, "a stale close action cannot claim a replacement popup");
  assert.equal(sender.getSubInterfaceAt(FLOATER), replacement);
  assert.equal(open(), replacement, "viewing a set does not replace another popup");
});

test("caster weapons qualify for magic sets even when their melee accuracy is higher", () => {
  for (const id of [I.ANCIENT_STAFF, I.ANCIENT_SCEPTRE, I.AHRIMS_STAFF, I.STAFF_OF_LIGHT,
    I.TUMEKENS_SHADOW, I.VOID_KNIGHT_MACE, I.TOKTZ_MEJ_TAL]) {
    const item = new core.Item(id);
    assert.deepEqual(Registry.setStyles(item, core), ['magic'], item.getDefinition().getName());
    const choices = setPieces(item);
    assert.ok(choices.some(choice => choice.id === 'ashen-covenant:weapon'));
    assert.ok(choices.every(choice => choice.set.style === 'magic'));
  }
  const ancientStaff = new core.Item(I.ANCIENT_STAFF);
  assert.equal(generate(ancientStaff, {category: 'set', setPieceId: 'bloodletters-oath:weapon'}), false);
  assert.ok(generate(ancientStaff, {category: 'set', setPieceId: 'ashen-covenant:weapon'}));
  const saved = Registry.read(ancientStaff, core);
  const oldPiece = {setId: 'bloodletters-oath', pieceId: 'weapon'};
  ancientStaff.setMetaValue(Registry.VARIANT_ATTRIBUTE, {...saved, setPiece: oldPiece});
  assert.deepEqual(Registry.read(ancientStaff, core).setPiece, oldPiece, 'existing set pieces keep their identity');
});

test("other equipment uses positive offensive accuracy and combat equip requirements", () => {
  const equipment = (bonuses, levels, slot = 4) => Object.assign(new core.Item(I.STAFF_OF_FIRE), {
    getDefinition: () => ({
      getName: () => "Test equipment", isNoted: () => false, isStackable: () => false, unNote: () => I.STAFF_OF_FIRE,
      getEquipmentType: () => ({getSlot: () => slot}), getBonuses: () => bonuses,
      getRequirements: () => Object.fromEntries(Object.entries(levels).map(([skill, level]) => [core.Skill[skill].getIndex(), level])),
    }),
  });
  const styles = (bonuses, levels, slot) => Registry.setStyles(equipment(bonuses, levels, slot), core);
  assert.deepEqual(styles([0, 0, 40, 10, 0], { MAGIC: 70 }, 3), ["melee"], "attack stats win without a casting interface");
  assert.deepEqual(styles([0, 0, 0, 6, 8], { DEFENCE: 70, MAGIC: 70 }), ["ranged"]);
  assert.deepEqual(styles([0, 6, 0, 6, 0], {}), ["melee", "magic"], "equally strong styles both qualify");
  assert.deepEqual(styles([], { DEFENCE: 70 }), ["melee"]);
  assert.deepEqual(styles([], { DEFENCE: 70, MAGIC: 70 }), ["magic"]);
  assert.deepEqual(styles([], { MAGIC: 70 }), ["magic"]);
  assert.deepEqual(styles([], { RANGED: 40, DEFENCE: 70 }), ["ranged"]);
  assert.deepEqual(styles([0, -2, -1, 0, -3, 80], { PRAYER: 70 }), []);
  assert.deepEqual(setPieces(new core.Item(I.RING_OF_RECOIL)), []);

  const helm = new core.Item(I.RUNE_FULL_HELM);
  assert.ok(setPieces(helm).every(choice => choice.set.style === "melee"));
});

test("all sets can be completed and the longest sets earn their full bonuses", t => {
  const bases = {
    0: [I.RUNE_FULL_HELM, I.SARADOMIN_COIF, I.INFINITY_HAT],
    1: [I.MYTHICAL_CAPE_2, I.AVAS_ASSEMBLER, I.SARADOMIN_CAPE],
    2: [I.AMULET_OF_TORTURE, I.NECKLACE_OF_ANGUISH, I.OCCULT_NECKLACE],
    3: [I.ABYSSAL_WHIP, I.RUNE_CROSSBOW, I.MAGIC_SHORTBOW, I.STAFF_OF_FIRE],
    4: [I.RUNE_PLATEBODY, I.BLACK_DHIDE_BODY, I.INFINITY_TOP],
    5: [I.DRAGON_DEFENDER, I.ODIUM_WARD, I.MAGES_BOOK],
    7: [I.RUNE_PLATELEGS, I.BLACK_DHIDE_CHAPS, I.INFINITY_BOTTOMS],
    9: [I.FEROCIOUS_GLOVES, I.ZARYTE_VAMBRACES, I.TORMENTED_BRACELET],
    10: [I.PRIMORDIAL_BOOTS, I.RANGER_BOOTS, I.ETERNAL_BOOTS],
    12: [I.WARRIOR_RING, I.ARCHERS_RING, I.SEERS_RING],
  };
  const sets = Registry.DATA.sets;
  const sizes = [...new Set(Registry.DATA.sets.map(set => set.pieces.length))].sort((a, b) => a - b);
  assert.deepEqual(sizes, [3, 4, 5, 6, 7, 8, 10]);
  for (const size of sizes) {
    assert.deepEqual(sets.filter(set => set.pieces.length === size).map(set => set.style).sort(),
      ["magic", "melee", "ranged"], `exactly one set per style for ${size} pieces`);
  }
  const player = actor(t);
  const results = new Map();
  for (const set of sets) {
    for (const piece of set.pieces) {
      assert.ok(piece.effects.length && piece.effects.every(effect => effect.value > 0 && effect.value <= 2), set.id + ':' + piece.id);
      const setPieceId = `${set.id}:${piece.id}`;
      const id = bases[piece.slot].find(id => setPieces(new core.Item(id)).some(choice => choice.id === setPieceId));
      assert.ok(id, setPieceId);
      const item = new core.Item(id);
      assert.ok(generate(item, {category: "set", setPieceId}));
      player.getEquipment().setItem(piece.slot, item);
    }
    const worn = Combat.aggregate(player, core);
    assert.equal(worn.activeSets[0].count, set.pieces.length, set.id);
    const mechanic = set.bonuses.at(-1).mechanic;
    if (mechanic) {
      const lines = Combat.equipmentEffectLines(player, core, worn);
      assert.ok(lines.includes(`<col=44ff44>${set.pieces.length} pieces (active)</col>`), set.id);
      assert.ok(mechanic.lines.every(line => lines.some(effect => effect.includes(line))), set.id);
    }
    results.set(set.id, worn);
    for (const piece of set.pieces) player.getEquipment().setItem(piece.slot, new core.Item(-1, 0));
  }
  const ashen = results.get("ashen-covenant");
  assert.equal(ashen.bonuses[3], 16);
  assert.equal(ashen.bonuses[12], 4);
  assert.equal(ashen.special["damage-percent"], 3);
  const sanguinesti = results.get("sanguinesti-vigil");
  assert.equal(sanguinesti.special["lifesteal-bp"], 200);
  assert.equal(sanguinesti.bonuses[10], 6);
  assert.equal(sanguinesti.bonuses[13], -2);
  const reliquary = results.get("temple-knight-reliquary");
  assert.equal(reliquary.special["incoming-damage-percent"], -3);
  assert.equal(reliquary.bonuses[13], 6);
  assert.equal(reliquary.bonuses[0], 10);
  assert.equal(reliquary.bonuses[10], 5);
  assert.ok(!setPieces(new core.Item(I.RUNE_CROSSBOW)).some(choice => choice.set.id === "iorwerth-hunt"));
});

test('whole-tick speed packages never improve direct DPS and gear switches preserve cooldowns', t => {
  const p=actor(t);p.getEquipment().setItem(core.Equipment.WEAPON_SLOT,variant(I.ABYSSAL_WHIP,'relentless',null));
  let native=4;t.mock.method(p,'getBaseAttackSpeed',()=>native);
  for(native=3;native<=8;native++){
    const event={attacker:p,target:null,combatType:core.CombatType.MELEE,speed:native};Combat._test.attackSpeed({core},event);assert.equal(event.speed,native-1);
    for(let max=1;max<=80;max++)assert.ok(Combat._test.maxHit({core},core.CombatType.MELEE,p,max)/event.speed <= max/native*0.901);
    assert.equal(Combat._test.accuracy({core},core.CombatType.MELEE,p,1000),920);
  }
  native=4;const otherMode={attacker:p,combatType:core.CombatType.MELEE,speed:2};Combat._test.attackSpeed({core},otherMode);assert.equal(otherMode.speed,2);
  const cooldown=p.getCombat();cooldown.setAttackDelay(6);p.getEquipment().setItem(core.Equipment.WEAPON_SLOT,new core.Item(I.RUNE_SCIMITAR));p.getEquipment().refreshItems();
  assert.equal(cooldown.getAttackDelay(),6);
});

test('damage-reduction benefits cap before vulnerability penalties', t => {
  const p=actor(t);
  for(const id of [I.RUNE_FULL_HELM,I.RUNE_PLATEBODY,I.RUNE_PLATELEGS,I.RUNE_KITESHIELD]){
    const item=variant(id,'stalagmite',null);p.getEquipment().setItem(item.getDefinition().getEquipmentType().getSlot(),item);
  }
  p.getEquipment().setItem(core.Equipment.WEAPON_SLOT,variant(I.ABYSSAL_WHIP,null,'sacrifice'));
  assert.equal(Combat.aggregate(p,core).special['incoming-damage-percent'],-1,'four reduction points cap at three, then the two-point vulnerability applies');
  const disabled={...core,PluginManager:{emitCanUseItem:()=>false}};
  p.getEquipment().setItem(core.Equipment.WEAPON_SLOT,variant(I.ABYSSAL_WHIP,'relentless',null));
  assert.equal(Combat.speedPackage(p,disabled),null,'mode-disabled equipment cannot change attack intervals');
});

test('utility affixes change running and active Prayer within loadout caps', t => {
  const p = actor(t);
  const { applyRunEnergyDrainModifiers: run, applyPrayerDrainRateModifiers: prayer,
    applySpecialEnergyCostModifiers: special, applyPrayerDrainModifiers: directDrain } = EquipmentEffects;
  const wear = (id, prefix, suffix) => {
    const item = variant(id, prefix, suffix);
    p.getEquipment().setItem(item.getDefinition().getEquipmentType().getSlot(), item);
  };
  wear(I.RUNE_PLATEBODY, "burdensome", "of-spiritual-decay");
  wear(I.RUNE_PLATELEGS, "burdensome", "of-spiritual-decay");
  wear(I.RUNE_FULL_HELM, "burdensome", null);
  assert.equal(run(p, 100), 125);
  assert.equal(prayer(p, 100), 120);
  assert.equal(directDrain(p, 100), 100);
  assert.equal(special(p, 25), 25);
  assert.equal(special(p, 0), 0);

  wear(I.RUNE_PLATEBODY, null, "of-the-long-road");
  wear(I.RUNE_PLATELEGS, null, "of-the-long-road");
  wear(I.RUNE_FULL_HELM, null, "of-the-long-road");
  assert.equal(run(p, 100), 84);
  assert.equal(prayer(p, 100), 100);
});

test('typed defence uses the native incoming hit style and caps resistance before vulnerability', t => {
  const p = actor(t);
  for (const id of [I.RUNE_PLATEBODY, I.RUNE_PLATELEGS]) {
    const item = variant(id, "spellwarded", "of-fractures");
    p.getEquipment().setItem(item.getDefinition().getEquipmentType().getSlot(), item);
  }
  const incoming = type => {
    const hit = new core.HitDamage(100, core.HitMask.RED);
    EquipmentEffects.applyIncomingDamageModifiers(p, hit, { type });
    return hit.getDamage();
  };
  assert.equal(incoming(core.CombatType.MAGIC), 95);
  assert.equal(incoming(core.CombatType.MELEE), 112);
  assert.equal(incoming(core.CombatType.RANGED), 100);
});

test('life steal uses landed damage, fractional rounding and missing HP rather than overkill', t => {
  const p=actor(t);p.getEquipment().setItem(core.Equipment.WEAPON_SLOT,variant(I.ABYSSAL_WHIP,'vampiric','leeching'));
  p.getSkillManager().setMaxLevel(core.Skill.HITPOINTS,99,true);p.setHitpoints(80);t.mock.method(Math,'random',()=>0);
  const damage=new core.HitDamage(1000,core.HitMask.RED);Combat._test.onHitQueued({core},{player:p,hit:{getHits:()=>[damage]}});damage.notifyApplied(10);assert.equal(p.getHitpoints(),81);
  const blocked=new core.HitDamage(100,core.HitMask.RED);Combat._test.onHitQueued({core},{player:p,hit:{getHits:()=>[blocked]}});blocked.notifyApplied(0);assert.equal(p.getHitpoints(),81);
  p.setHitpoints(98);const large=new core.HitDamage(10000,core.HitMask.RED);Combat._test.onHitQueued({core},{player:p,hit:{getHits:()=>[large]}});large.notifyApplied(10000);assert.equal(p.getHitpoints(),99);
  assert.equal(Combat._test.stochastic(1.5,()=>0.9),1);assert.equal(Combat._test.stochastic(1.5,()=>0.1),2);
});

test('affix workshop previews exact rolls, preserves the other affix, and undoes single-affix removal', t => {
  const player = actor(t), api = PM.createApi('AffixAdminTest'), { C, uid } = Admin;
  player.getInventory().add(variant(I.ABYSSAL_WHIP, 'savage', 'devotion'), false).add(new core.Item(I.ABYSSAL_WHIP), false);
  const item = player.getInventory().getItems()[0], other = player.getInventory().getItems()[1];
  item.setMetaValue('fixture:charges', 7);
  const original = Registry.read(item, core);
  assert.deepEqual(Registry.effectsOf(Registry.read(variant(I.ABYSSAL_WHIP, 'reckless-v2', null), core)), [
    { stat: 'melee-strength', value: 2 }, { stat: 'melee-accuracy', value: -9 },
  ]);
  const click = (component, slot, action = 1) => Admin.action(api, {player, buttonId: uid(component), slot, action});
  assert.equal(click(C.APPLY), false);
  Admin.open(api, {player});
  click(C.ICON);
  const state = Admin.sessions.get(player);
  const row = key => state.choices.find(choice => choice.key === key).id;
  assert.equal(state.choices.find(choice => choice.key === 'savage').tier, 'Greater');
  assert.equal(state.choices.find(choice => choice.key === 'brutal').tier, 'Standard');
  assert.doesNotMatch(Hover.tooltip(item, core), /Standard|Greater|Exceptional/);
  click(C.ROW, row('brutal'), 3);
  assert.deepEqual(Registry.read(item, core), original);
  assert.deepEqual(state.preview.after.variant.prefix, {id: 'brutal', rolls: [2]});
  click(C.APPLY);
  const applied = Registry.read(item, core);
  assert.equal(applied.instanceId, original.instanceId);
  assert.deepEqual(applied.prefix, {id: 'brutal', rolls: [2]});
  assert.deepEqual(applied.suffix, original.suffix);
  assert.equal(Registry.hasVariant(other), false);
  click(C.ROW, row('remove'));
  click(C.APPLY);
  assert.equal(Registry.read(item, core).prefix, null);
  assert.deepEqual(Registry.read(item, core).suffix, original.suffix);
  click(C.UNDO);
  assert.deepEqual(Registry.read(item, core), applied);
  click(C.CLEAR);
  click(C.DISCARD);
  click(C.APPLY);
  assert.deepEqual(Registry.read(item, core), applied);
  assert.equal(item.getMetaValue('fixture:charges'), 7);
  click(C.TAB + 2);
  assert.equal(state.choices.find(choice => choice.key === 'bloodwake').tier, 'Exceptional');
  click(C.ROW, row('bloodwake'));
  assert.deepEqual(state.preview.after.variant.unique, {id: 'bloodwake', rolls: []});
});

test('removed definitions do not leave test gear affixed or remove a surviving roll', () => {
  for (const [id, options, removed] of [
    [I.ABYSSAL_WHIP, { prefix: 'reckless', suffix: null }, { category: 'magic', prefix: { id: 'reckless', rolls: [2, -12] } }],
    [I.MAGIC_SHORTBOW, { category: 'unique', uniqueId: 'wraith-needle' }, { category: 'unique', unique: { id: 'wraith-needle', rolls: [-1, -6] } }],
    [I.RUNE_FULL_HELM, { category: 'set', setPieceId: 'gnome-outriders:hood' }, { category: 'set', setPiece: { setId: 'gnome-outriders', pieceId: 'hood' } }],
    [I.RUNE_FULL_HELM, { category: 'set', setPieceId: 'sigons-guard:missing-piece' }, { category: 'set', setPiece: { setId: 'sigons-guard', pieceId: 'missing-piece' } }],
  ]) {
    const item = new core.Item(id);
    assert.equal(generate(item, options), false);
    item.setMetaValue('fixture:charges', 7);
    item.setMetaValue(Registry.VARIANT_ATTRIBUTE, {
      version: 2, instanceId: 'obsolete-roll', baseItemId: id, prefix: null, suffix: null, unique: null, setPiece: null, ...removed,
    });
    assert.equal(item.getTransferKey(), undefined);
    assert.equal(Registry.read(item, core), null);
    assert.deepEqual(item.getMeta(), { 'fixture:charges': 7 });
  }
  const item = variant(I.ABYSSAL_WHIP, 'brutal', 'devotion');
  const saved = Registry.read(item, core);
  item.setMetaValue(Registry.VARIANT_ATTRIBUTE, { ...saved, prefix: { id: 'reckless', rolls: [2, -12] } });
  assert.deepEqual(Registry.read(item, core), { ...saved, category: 'magic', prefix: null });
  assert.equal(item.getTransferKey(), 'diablo-items:' + saved.instanceId);
  const plain = new core.Item(I.ABYSSAL_WHIP, 1, { [Registry.VARIANT_ATTRIBUTE]: null });
  assert.equal(Registry.hasVariant(plain), false);
  assert.equal(plain.getTransferKey(), undefined);
  assert.equal(plain.getMetaValue(Registry.VARIANT_ATTRIBUTE), undefined);
});

test('affix workshop rejects previews after metadata or inventory slot changes', t => {
  const player = actor(t), api = PM.createApi('AffixAdminTest'), { C, uid } = Admin;
  player.getInventory().add(new core.Item(I.ABYSSAL_WHIP), false);
  const item = player.getInventory().getItems()[0];
  const click = component => Admin.action(api, {player, buttonId: uid(component), action: 1});
  Admin.open(api, {player});
  click(C.QUICK + 2);
  const state = Admin.sessions.get(player);
  assert.equal(state.preview.after.variant.category, 'rare');
  item.setMetaValue(Registry.ORIGIN_ATTRIBUTE, 'shop');
  click(C.APPLY);
  assert.equal(Registry.hasVariant(item), false);
  assert.equal(item.getMetaValue(Registry.ORIGIN_ATTRIBUTE), 'shop');
  click(C.QUICK + 2);
  const replacement = new core.Item(I.ABYSSAL_WHIP);
  player.getInventory().setItem(0, replacement);
  click(C.APPLY);
  assert.equal(Registry.hasVariant(replacement), false);
  assert.equal(Registry.hasVariant(item), false);
});

function assertSameRoll(item, saved) {
  assert.deepEqual(Registry.read(item, core), {
    ...saved,
    baseItemId: item.getDefinition().unNote(),
  });
  assert.equal(item.getMetaValue(Registry.ORIGIN_ATTRIBUTE), 'drop');
}

test('Barrows weapon and armour affixes survive degradation, dropping and repair', t => {
  const Barrows = require('../plugins/items/BarrowsEquipment.plugin');
  const Combat = require('../plugins/items/diabloitems/Combat.DiabloItems');
  Barrows.register(PM.createApi('AffixBarrowsTest'));
  const { setDurability, repairAll, breakOnDrop } = Barrows._test;
  const player = actor(t);
  const inventory = player.getInventory();
  inventory.add(variant(I.KARILS_CROSSBOW, 'deadly', 'marksmanship'), false);
  inventory.add(variant(I.DHAROKS_HELM, 'defiant', 'devotion'), false);
  inventory.add(new core.Item(I.COINS, 300000), false);
  const item = inventory.getItems()[0];
  const helm = inventory.getItems()[1];
  const saved = Registry.read(item, core);
  const savedHelm = Registry.read(helm, core);
  assert.ok(setDurability(item, 1));
  assert.equal(item.getId(), I.KARILS_CROSSBOW_25);
  assertSameRoll(item, saved);
  breakOnDrop({ item });
  assert.equal(item.getId(), I.KARILS_CROSSBOW_0);
  assertSameRoll(item, saved);
  breakOnDrop({ item: helm });
  assert.equal(helm.getId(), I.DHAROKS_HELM_0);
  assertSameRoll(helm, savedHelm);
  const ground = core.ItemOnGroundManager.registers(player, item.clone());
  assertSameRoll(ground.getItem(), saved);

  const equipment = player.getEquipment();
  equipment.setItem(core.Equipment.WEAPON_SLOT, item.clone());
  equipment.setItem(core.Equipment.HEAD_SLOT, helm.clone());
  assert.deepEqual(Combat.aggregate(player, core).items, []);
  equipment.setItem(core.Equipment.WEAPON_SLOT, new core.Item(-1));
  equipment.setItem(core.Equipment.HEAD_SLOT, new core.Item(-1));

  // Legacy drops could receive melee affixes while the broken crossbow had no ranged accuracy.
  const legacy = item.clone();
  const legacyRoll = { ...Registry.read(variant(), core), baseItemId: I.KARILS_CROSSBOW_0 };
  legacy.setMetaValue(Registry.VARIANT_ATTRIBUTE, legacyRoll);
  inventory.add(legacy, false);
  assertSameRoll(inventory.getItems()[3], legacyRoll);
  repairAll(player);
  assert.equal(item.getId(), I.KARILS_CROSSBOW);
  assert.equal(helm.getId(), I.DHAROKS_HELM);
  assertSameRoll(item, saved);
  assertSameRoll(helm, savedHelm);
  assertSameRoll(inventory.getItems()[3], legacyRoll);
});

test('blowpipe affixes survive the last dart and loading the empty pipe', t => {
  const ToxicBlowpipe = require('../plugins/items/ToxicBlowpipe.plugin');
  ToxicBlowpipe.register(PM.createApi('AffixBlowpipeTest'));
  const { BlowpipeState } = ToxicBlowpipe._test;
  for (const [chargedId, emptyId, ammoId] of [
    [I.TOXIC_BLOWPIPE, I.TOXIC_BLOWPIPE_EMPTY_, I.ZULRAHS_SCALES],
    [I.BLAZING_BLOWPIPE, I.BLAZING_BLOWPIPE_EMPTY_, I.IRON_DART],
    [I.DRYGORE_BLOWPIPE, I.DRYGORE_BLOWPIPE_EMPTY_, I.IRON_DART],
  ]) {
    const player = actor(t);
    const inventory = player.getInventory();
    inventory.add(variant(chargedId, 'deadly', 'marksmanship'), false);
    inventory.add(new core.Item(ammoId, 2), false);
    const item = inventory.getItems()[0];
    const saved = Registry.read(item, core);
    BlowpipeState.write(item, { dartId: I.IRON_DART, dartAmount: 1 });
    assert.equal(BlowpipeState.consumeDart(item), 0);
    assert.equal(item.getId(), emptyId);
    assertSameRoll(item, saved);
    UseItemPacketListener.itemOnItem(player, 1, 0);
    assert.equal(item.getId(), chargedId);
    assert.equal(BlowpipeState.read(item)[ammoId === I.ZULRAHS_SCALES ? 'scales' : 'dartAmount'], 2);
    assertSameRoll(item, saved);
  }
});

test('both Sanguinesti variants retain affixes through depletion and recharging', async t => {
  const Sanguinesti = require('../plugins/items/SanguinestiStaff.plugin');
  Sanguinesti.register(PM.createApi('AffixSanguinestiTest'));
  const { setCharges, useCharge, chargesOf } = Sanguinesti._test;
  for (const [chargedId, emptyId] of [
    [I.SANGUINESTI_STAFF, I.SANGUINESTI_STAFF_UNCHARGED_],
    [I.HOLY_SANGUINESTI_STAFF, I.HOLY_SANGUINESTI_STAFF_UNCHARGED_],
  ]) {
    const player = actor(t);
    player.getEquipment().setItem(core.Equipment.WEAPON_SLOT, variant(chargedId, 'arcane', 'devotion'));
    const item = player.getEquipment().get(core.Equipment.WEAPON_SLOT);
    const saved = Registry.read(item, core);
    setCharges(player, item, 1);
    useCharge(player);
    assert.equal(item.getId(), emptyId);
    assert.equal(chargesOf(item), 0);
    assertSameRoll(item, saved);
    EquipPacketListener.unequip(player, core.Equipment.WEAPON_SLOT);
    const inventory = player.getInventory();
    inventory.add(new core.Item(I.BLOOD_RUNE, 4), false);
    UseItemPacketListener.itemOnItem(player, 1, 0);
    assert.ok(player.getEnteredAmountAction());
    assert.equal(chargesOf(inventory.getItems()[0]), 0);
    const connection = Object.assign(Object.create(ClientConnection.prototype), { player });
    await connection.dispatch([{ type: 'dialogue_amount', amount: 2 }], true);
    const recharged = inventory.getItems()[0];
    assert.equal(recharged.getId(), chargedId);
    assert.equal(chargesOf(recharged), 2);
    assert.equal(inventory.getAmount(I.BLOOD_RUNE), 0);
    assertSameRoll(recharged, saved);
  }
});

test('the confirmed whip upgrade retains the affixes until the whip is consumed', t => {
  const AbyssalTentacle = require('../plugins/items/AbyssalTentacle.plugin');
  const api = PM.createApi('AffixTentacleTest');
  t.mock.method(api, 'onServerStartup', callback => callback());
  AbyssalTentacle.register(api);
  const { MultiChatboxPrompt } = require('../dist/game/model/menu/MultiChatboxPrompt');
  const player = actor(t);
  const inventory = player.getInventory();
  inventory.add(variant(), false).add(new core.Item(I.KRAKEN_TENTACLE), false);
  const item = inventory.getItems()[0];
  const saved = Registry.read(item, core);
  UseItemPacketListener.itemOnItem(player, 1, 0);
  assert.match(player.getDialogueManager().getCurrent()?.getText(), /gradually consume your whip/);
  player.getDialogueManager().advance();
  assert.equal(MultiChatboxPrompt.handleInterfaceActionClick({
    player, buttonId: MultiChatboxPrompt.OPTIONS_WIDGET_ID, slot: 1,
  }), true);
  assert.equal(item.getId(), I.ABYSSAL_TENTACLE);
  assert.equal(inventory.getItems()[1].getId(), -1);
  assertSameRoll(item, saved);

  item.setMetaValue('abyssal-tentacle', 1);
  player.getEquipment().setItem(core.Equipment.WEAPON_SLOT, item);
  const worn = player.getEquipment().get(core.Equipment.WEAPON_SLOT);
  const attack = { attacker: player, method: { type: () => core.CombatType.MELEE } };
  AbyssalTentacle._test.onAttackStarted(attack);
  assertSameRoll(worn, saved);
  AbyssalTentacle._test.onAttackFinished(attack);
  assert.equal(worn.getId(), I.KRAKEN_TENTACLE);
  assert.equal(Registry.hasVariant(worn), false);
});

test('a crystal bow keeps its ranged rolls when its last shot depletes it', t => {
  const player = actor(t);
  const bow = variant(I.CRYSTAL_BOW_1_10, 'deadly', 'marksmanship');
  const { CRYSTAL_BOW_SHOTS_META } = core.CombatFactory;
  bow.setMetaValue(CRYSTAL_BOW_SHOTS_META, core.CrystalBow.CRYSTAL_BOW_SHOTS_PER_STAGE - 1);
  const saved = Registry.read(bow, core);
  player.getEquipment().setItem(core.Equipment.WEAPON_SLOT, bow);
  const held = player.getEquipment().get(core.Equipment.WEAPON_SLOT);
  t.mock.method(player.getCombat(), 'getRangedWeapon', () => core.RangedWeapon.CRYSTAL_BOW);
  core.CombatFactory.decrementAmmo(player, player.getLocation(), 1);
  assert.equal(held.getId(), I.NEW_CRYSTAL_BOW);
  assertSameRoll(held, saved);
  assert.equal(held.getMetaValue(CRYSTAL_BOW_SHOTS_META), undefined);
});

test('Perdu repairs the chosen Set item even when an identical base ID moved into its slot', t => {
  const BrokenItems = require('../plugins/items/BrokenItems.plugin');
  const { MultiChatboxPrompt } = require('../dist/game/model/menu/MultiChatboxPrompt');
  BrokenItems.register(PM.createApi('AffixPerduTest'));
  const player = actor(t);
  const cape = new core.Item(I.FIRE_CAPE);
  const piece = Registry.setPieces(cape, core)[0];
  assert.ok(piece);
  assert.ok(generate(cape, { category: 'set', setPieceId: piece.id }));
  const saved = Registry.read(cape, core);
  const death = require('../plugins/items/brokenitems/Death.BrokenItems');
  t.mock.method(core.Wilderness, 'isIn', () => true);
  t.mock.method(core.Wilderness, 'levelAt', () => 10);
  death.breakOnPvpDeath({ player, killer: {}, item: cape });
  assert.equal(cape.getId(), I.FIRE_CAPE_BROKEN_);
  assertSameRoll(cape, saved);

  const inventory = player.getInventory();
  inventory.add(cape, false).add(new core.Item(I.FIRE_CAPE_BROKEN_), false).add(new core.Item(I.COINS, 200000), false);
  const chosen = inventory.getItems()[0];
  const ordinary = inventory.getItems()[1];
  const perdu = {
    getLocation: () => player.getLocation(),
    getContentId: () => 7457,
    getCurrentDefinition: () => ({ getName: () => 'Perdu' }),
  };
  t.mock.method(core.World.getNpcs(), 'get', () => perdu);
  t.mock.method(player.getMovementQueue(), 'walkToEntity', (_target, action) => action());
  UseItemPacketListener.itemOnNpc(player, core.Inventory.INTERFACE_ID, 1, chosen.getId(), 0);
  assert.match(MultiChatboxPrompt.getPending(player)?.title, /What would you like to do/);
  inventory.swap(0, 1);
  assert.equal(MultiChatboxPrompt.handleInterfaceActionClick({
    player, buttonId: MultiChatboxPrompt.OPTIONS_WIDGET_ID, slot: 1,
  }), true);
  assert.equal(ordinary.getId(), I.FIRE_CAPE_BROKEN_);
  assert.equal(chosen.getId(), I.FIRE_CAPE);
  assertSameRoll(chosen, saved);
  assert.equal(inventory.getAmount(I.COINS), 50000);
});

test('ornamenting and reverting a Unique item preserves its roll and refunds the kit', t => {
  const OrnamentKits = require('../plugins/items/OrnamentKits.plugin');
  OrnamentKits.register(PM.createApi('AffixOrnamentsTest'));
  const player = actor(t), inventory = player.getInventory();
  const item = new core.Item(I.DRAGON_SCIMITAR);
  assert.ok(generate(item, { category: 'unique', random: () => 0 }));
  const saved = Registry.read(item, core);
  inventory.add(item, false).add(new core.Item(I.DRAGON_SCIMITAR_ORNAMENT_KIT), false);
  const held = inventory.getItems()[0];
  UseItemPacketListener.itemOnItem(player, 1, 0);
  assert.equal(held.getId(), I.DRAGON_SCIMITAR_OR_);
  assertSameRoll(held, saved);
  assert.equal(inventory.getAmount(I.DRAGON_SCIMITAR_ORNAMENT_KIT), 0);
  const actions = core.CacheDefinitions.getItem(held.getId()).inventoryActions;
  const actionIndex = actions.findIndex(option => option === 'Dismantle' || option === 'Revert');
  assert.ok(actionIndex >= 0);
  const { ItemActionPacketListener } = require('../dist/net/packet/impl/ItemActionPacketListener');
  ItemActionPacketListener.handleAction(player, core.Inventory.INTERFACE_ID, held.getId(), 0, actionIndex + 1, actions[actionIndex]);
  assert.equal(held.getId(), I.DRAGON_SCIMITAR);
  assertSameRoll(held, saved);
  assert.equal(inventory.getAmount(I.DRAGON_SCIMITAR_ORNAMENT_KIT), 1);
});

test('depleted crystal and serpentine armour can recharge without changing their affixes', t => {
  const CrystalArmour = require('../plugins/items/CrystalArmour.plugin');
  const Serpentine = require('../plugins/items/SerpentineHelm.plugin');
  CrystalArmour.register(PM.createApi('AffixCrystalArmourTest'));
  Serpentine.register(PM.createApi('AffixSerpentineTest'));
  const player = actor(t);
  const inventory = player.getInventory();
  const helm = variant(I.SERPENTINE_HELM, 'defiant', 'devotion');
  helm.setMetaValue('serpentine-helm', 5);
  inventory.add(helm, false);
  const held = inventory.getItems()[0];
  const saved = Registry.read(held, core);
  Serpentine._test.uncharge({ player, item: held });
  assert.equal(held.getId(), I.SERPENTINE_HELM_UNCHARGED_);
  assertSameRoll(held, saved);
  UseItemPacketListener.itemOnItem(player, 1, 0);
  assert.equal(held.getId(), I.SERPENTINE_HELM);
  assert.equal(Serpentine._test.charges(held), 5);
  assertSameRoll(held, saved);

  const body = variant(I.CRYSTAL_BODY, 'defiant', 'devotion');
  body.setMetaValue('crystal-armour', { charges: 1 });
  inventory.setItem(1, body);
  inventory.setItem(2, new core.Item(I.CRYSTAL_SHARD));
  const crystal = inventory.getItems()[1];
  const crystalRoll = Registry.read(crystal, core);
  CrystalArmour._test.useCharge(player, crystal);
  assert.equal(crystal.getId(), I.CRYSTAL_BODY_INACTIVE_);
  assertSameRoll(crystal, crystalRoll);
  UseItemPacketListener.itemOnItem(player, 2, 1);
  const charge = player.getEnteredAmountAction();
  assert.ok(charge);
  charge.execute(1);
  assert.equal(crystal.getId(), I.CRYSTAL_BODY);
  assert.equal(CrystalArmour._test.charges(crystal), 100);
  assertSameRoll(crystal, crystalRoll);
});

test("recognition reveals the unchanged Burdensome roll while ordinary affix generation waits for completion", t => {
  forceRarity(t, "rare");
  const player = actor(t, Progress.STAGE.INVESTIGATE);
  const quest = QuestRuntime.questNamed(Progress.NAME);
  const drops = [];
  t.mock.method(core.ItemOnGroundManager, "registerLocation", (_player, item) => drops.push(item));
  const rollDrop = () => NpcDrops.__internals.placeDrops(player,
    [{ itemId: I.BRONZE_SQ_SHIELD, amount: 1 }], player.getLocation());
  rollDrop();
  assert.equal(Registry.read(drops.at(-1), core), null);

  const hidden = QuestEquipment.create(core, Progress.ID.SHIELD);
  const native = QuestEquipment.identifyShield(core, hidden);
  player.getEquipment().setItem(core.Equipment.SHIELD_SLOT, hidden);
  assert.ok(Math.abs(EquipmentEffects.applyRunEnergyDrainModifiers(player, 10) - 11.4) < 1e-9);
  assert.deepEqual(Combat.equipmentEffectLines(player, core), []);

  quest.setStage(player, Progress.STAGE.RECOGNITION);
  player.getEquipment().setItem(core.Equipment.SHIELD_SLOT, native);
  assert.match(Combat.equipmentEffectLines(player, core).join(" "), /14% run energy cost/);
  assert.match(Registry.describe(native, core).name, /Burdensome.*Bronze sq shield/);
  assert.equal(Registry.read(native, core).instanceId, Registry.read(hidden, core).instanceId);
  assert.ok(Math.abs(EquipmentEffects.applyRunEnergyDrainModifiers(player, 10) - 11.4) < 1e-9);
  rollDrop();
  assert.equal(Registry.read(drops.at(-1), core), null);

  quest.setStage(player, Progress.STAGE.COMPLETE);
  rollDrop();
  assert.equal(Registry.read(drops.at(-1), core).category, "rare");
});

test("unrecognized affixed gear has a Strange name in inventory and bank without revealing its effects", t => {
  const player = actor(t, Progress.STAGE.UNSTARTED), item = variant(I.RUNE_SCIMITAR);
  const messages = [];
  const opcode = core.encodePluginMessage("diablo-items", {})[0];
  t.mock.method(player.getSession(), "sendClientPacket", packet => {
    if (packet[0] === opcode) messages.push(JSON.parse(packet.subarray(3).toString()).data);
  });
  for (const scope of ["inventory", "bank", "equipment", "trade-other"]) {
    Hover.sendScope({ core }, player, scope, [item]);
    const entry = messages.at(-1).entries[0];
    assert.match(entry.text, /^<col=ffffff>Strange Rune scimitar<\/col>$/);
    assert.equal(entry.category, undefined);
    assert.equal(entry.color, undefined);
    assert.equal(entry.setPiece, undefined);
  }
  player.setAttribute(`quest.${Progress.KEY}.stage`, Progress.STAGE.RECOGNITION);
  Hover.sendScope({ core }, player, "bank", [item]);
  assert.match(messages.at(-1).entries[0].text, /Brutal/);
});

test("Meriel issues a certificate and Sani redeems it once, preserving it when the pack is full", t => {
  const player = actor(t, Progress.STAGE.VISIT_MERIEL), inventory = player.getInventory();
  inventory.add(QuestEquipment.create(core, Progress.ID.ORIGINAL), false);
  const finishDialogue = () => {
    for (let count = 0; count < 110 && player.getDialogueManager().isActive(); count++) player.getDialogueManager().advance();
  };
  const talk = npc => PM.emitNpcInteraction({ player, npc, npcId: npc.getId(), clickType: 1, handled: false });
  player.setLocation(new core.Location(3106, 3160, 0));
  const meriel = new core.NPC(Progress.ID.MERIEL, new core.Location(3106, 3161, 0));
  talk(meriel);
  finishDialogue();
  assert.equal(Progress.stage(player), Progress.STAGE.INVESTIGATE);
  assert.equal(inventory.getAmount(Progress.ID.CERTIFICATE), 1);
  assert.equal(inventory.getAmount(I.IRON_BAR), 0);
  assert.equal(inventory.getAmount(I.HAMMER), 0);
  player.setLocation(new core.Location(3187, 3424, 0));
  const sani = new core.NPC(core.NpcIdentifiers.SANI, new core.Location(3187, 3423, 0));
  inventory.add(new core.Item(I.LOGS, inventory.getFreeSlots()), false);
  talk(sani);
  finishDialogue();
  assert.equal(inventory.getAmount(Progress.ID.CERTIFICATE), 1);
  inventory.deleteNumber(I.LOGS, 4);
  talk(sani);
  finishDialogue();
  assert.equal(inventory.getAmount(Progress.ID.CERTIFICATE), 0);
  assert.equal(inventory.getAmount(I.IRON_BAR), 3);
  assert.equal(inventory.getAmount(I.HAMMER), 1);
  assert.equal(player.getAttribute(Progress.SUPPLIES_ATTRIBUTE), true);
  talk(sani);
  finishDialogue();
  assert.equal(inventory.getAmount(I.IRON_BAR), 3);
});

test("the native quest overview flashes the same map element that the quest publishes at its start", t => {
  const player = actor(t, Progress.STAGE.UNSTARTED);
  const quest = QuestRuntime.getRegisteredQuests().find(quest => quest.key === Progress.KEY);
  const packet = player.getPacketSender();
  const content = t.mock.method(packet, "sendContentData", () => packet);
  const script = t.mock.method(packet, "sendInterfaceScript", () => packet);
  const opens = t.mock.method(packet, "toggleWorldMap", () => packet);
  PM.emitCustomEvent("player:bootstrap-complete", { player });
  const rows = content.mock.calls.find(call => call.arguments[0] === "quest-runtime").arguments[1][0].rows;
  const { CacheDefinitions: cache } = core;
  const column = name => cache.getDbColumn(0, name);
  const row = rows.find(row => row.columns[column("displayname")][0] === Progress.NAME);
  assert.equal(row.questStage, Progress.STAGE.UNSTARTED);
  const [slot] = row.columns[column("id")];
  const clickQuestRow = action => PM.emitInterfaceActionClick({ player, buttonId: (399 << 16) | 7, action, slot });
  const scriptsBeforeWikiClick = script.mock.callCount();
  clickQuestRow(4);
  clickQuestRow(5);
  assert.equal(script.mock.callCount(), scriptsBeforeWikiClick, "custom quests have no OSRS Wiki link");
  clickQuestRow(2);
  assert.equal(script.mock.calls.at(-1).arguments[0], 6821, "Read journal opens the native overview before starting");
  PM.emitInterfaceActionClick({ player, buttonId: (782 << 16) | 7, action: 1, slot: 1 });

  const [coord] = row.columns[column("startcoord")];
  const [element] = row.columns[column("mapelement")] ?? [-1];
  assert.equal(opens.mock.callCount(), 1);
  assert.deepEqual(script.mock.calls.at(-1).arguments, [3331, [(595 << 16) | 3, coord, element]]);
  assert.ok(element >= 65536, "the flash needs a unique map-element id");
  assert.equal(row.mapIcon?.coord, coord);
  assert.ok(row.mapIcon.templateId >= 0);
  t.mock.method(packet, "isSubInterfaceOpen", group => group === 399);
  quest.setStage(player, Progress.STAGE.TEST_SWORD);
  const updated = content.mock.calls.at(-1).arguments[1][0].rows.find(entry => entry.rowId === row.rowId);
  assert.equal(updated.questStage, Progress.STAGE.TEST_SWORD);
  assert.deepEqual(updated.columns, row.columns);
  assert.equal(script.mock.calls.at(-1).arguments[0], 1340, "an open native list rebuilds after the new stage arrives");
});

test("the equipped quest sword fits the appearance packet and uses the iron sword models", t => {
  const player = actor(t, Progress.STAGE.TEST_SWORD);
  const sword = QuestEquipment.create(core, Progress.ID.ORIGINAL);
  const slot = core.Equipment.WEAPON_SLOT;
  player.getInventory().setItem(0, sword);
  EquipPacketListener.equip(player, sword.getId(), 0, core.Inventory.INTERFACE_ID);
  assert.equal(player.getEquipment().get(slot).getId(), sword.getId());
  assert.equal(player.getInventory().getAmount(sword.getId()), 0);

  // The appearance's first three equipment slots are empty, so its next word is the weapon.
  const { appearance } = player.getSession().createPlayerView(player, true);
  assert.equal(appearance.readUInt16BE(6) - 2048, sword.getId());
  const visual = core.CacheDefinitions.getItem(sword.getId());
  const iron = core.CacheDefinitions.getItem(I.IRON_SHORTSWORD);
  for (const field of ["model", "maleModel", "femaleModel"]) {
    assert.ok(iron[field] > 0);
    assert.equal(visual[field], iron[field]);
  }
});

test("logging in repairs an equipped quest sword from an older save", t => {
  const player = actor(t, Progress.STAGE.TEST_SWORD);
  const sword = QuestEquipment.create(core, Progress.ID.ORIGINAL);
  const variant = Registry.read(sword, core);
  const worn = player.getEquipment();
  const slot = core.Equipment.WEAPON_SLOT;
  const legacy = new core.Item(65018, 1, sword.getMeta());
  legacy.setMetaValue(Registry.VARIANT_ATTRIBUTE, { ...variant, baseItemId: legacy.getId() });
  worn.setItem(slot, legacy);

  PM.emitPlayerLogin({ player, username: player.getUsername(), isNewAccount: false });
  assert.equal(worn.get(slot).getId(), sword.getId());
  assert.deepEqual(Registry.read(worn.get(slot), core), variant);
});

for (const fullPack of [false, true]) {
  test(`Meriel delivers the Fieldbook at the handoff${fullPack ? " with a full pack" : ""}`, t => {
    const player = actor(t, Progress.STAGE.DELIVER);
    t.after(() => PM.emitPlayerLogout({ player }));
    player.setLocation(new core.Location(3106, 3160, 0));
    const inventory = player.getInventory();
    const samples = [new core.Item(I.IRON_SHORTSWORD), new core.Item(I.IRON_SHORTSWORD),
      QuestEquipment.create(core, Progress.ID.CRAFTED)];
    samples.forEach((item, serial) => {
      item.setMetaValue(Progress.SAMPLE_ATTRIBUTE, { owner: player.getUsername(), serial: String(serial) });
      inventory.add(item, false);
    });
    inventory.add(QuestEquipment.create(core, Progress.ID.SHIELD), false);
    if (fullPack) inventory.add(new core.Item(I.LOGS, inventory.getFreeSlots()), false);
    player.setRunning(true);
    const animations = [];
    const animate = player.performAnimation.bind(player);
    t.mock.method(player, "performAnimation", animation => {
      animations.push(animation.getId());
      return animate(animation);
    });
    const fades = [];
    const sleepGraphics = [];
    const graphic = player.performGraphicInSlot.bind(player);
    t.mock.method(player, "performGraphicInSlot", (slot, effect) => {
      sleepGraphics.push([slot, effect?.getId() ?? null]);
      return graphic(slot, effect);
    });
    const sender = player.getPacketSender();
    const script = sender.sendInterfaceScript.bind(sender);
    t.mock.method(sender, "sendInterfaceScript", (id, args) => {
      if (id === 948 && args[1] > args[3]) fades.push([255 - args[1], 255 - args[3]]);
      return script(id, args);
    });

    const meriel = new core.NPC(Progress.ID.MERIEL, new core.Location(3106, 3161, 0));
    assert.equal(PM.emitNpcInteraction({ player, npc: meriel, npcId: meriel.getId(), clickType: 1, handled: false }), true);
    assert.equal(player.isRunningReturn(), false);
    const dialogue = player.getDialogueManager();
    const prompt = core.MultiChatboxPrompt;
    let waitedForSleepGraphic = false;
    for (let i = 0; i < 180 && !prompt.getPending(player); i++) {
      if (player.getRenderAnimations() && !waitedForSleepGraphic) {
        for (let tick = 0; tick < 9; tick++) core.TaskManager.process();
        waitedForSleepGraphic = true;
      }
      const entry = dialogue.getCurrent();
      if (entry && !(entry instanceof core.ActionDialogue)) dialogue.advance();
      else core.TaskManager.process();
    }
    assert.equal(prompt.getPending(player)?.options[0], "Yes.");
    assert.ok(animations.includes(core.CacheDefinitions.getSeqId("dream_player_dream_spell_ready")));
    const zeds = core.CacheDefinitions.getSpotanimId("dream_zeds_spotanim");
    assert.ok(sleepGraphics.filter(([, id]) => id === zeds).length >= 2, "the native Z effect repeats while asleep");
    assert.deepEqual(sleepGraphics.at(-1), [1, null], "waking clears the Z effect");
    assert.deepEqual(fades, [[55, 115], [115, 180], [180, 230], [230, 255]]);
    assert.equal(prompt.handleInterfaceActionClick({ player, buttonId: prompt.OPTIONS_WIDGET_ID, slot: 1 }), true);
    for (let i = 0; i < 8 && dialogue.getCurrent()?.getText?.() !== "Here. Take a copy of my Fieldbook."; i++) dialogue.advance();
    assert.equal(dialogue.getCurrent()?.getText?.(), "Here. Take a copy of my Fieldbook.");

    if (!fullPack) {
      assert.equal(inventory.getAmount(Progress.ID.FIELDBOOK), 1);
      return;
    }
    assert.equal(inventory.getAmount(Progress.ID.FIELDBOOK), 0);
    const floorBook = () => QuestEquipment.floorItem(core, player, Progress.ID.FIELDBOOK);
    const dropped = floorBook();
    assert.ok(dropped, "the full pack should put the Fieldbook on the floor");
    assert.ok(dropped.getPosition().equals(player.getLocation()));
    assert.ok(core.ItemOnGroundManager.canSee(player, dropped));

    const createGroundItem = t.mock.method(sender, "createGroundItem", () => sender);
    for (let i = 0; i < 60 && dialogue.isActive(); i++) dialogue.advance();
    assert.equal(player.getPrivateArea(), null);
    assert.equal(player.isRunningReturn(), true);
    assert.equal(player.getRenderAnimations(), null);
    const outside = floorBook();
    assert.ok(outside && core.ItemOnGroundManager.canSee(player, outside));
    assert.ok(outside.getPosition().equals(player.getLocation()));
    assert.ok(createGroundItem.mock.calls.some(call => call.arguments[0] === outside));
    core.ItemOnGroundManager.pickup(player, outside);
    assert.equal(inventory.getAmount(Progress.ID.FIELDBOOK), 1);
    assert.equal(floorBook(), undefined);
  });
}

test("Meriel recovers a missed Fieldbook when the player resumes after the lesson", t => {
  const player = actor(t, Progress.STAGE.RECOGNITION);
  const meriel = new core.NPC(Progress.ID.MERIEL, new core.Location(3106, 3161, 0));
  player.setLocation(new core.Location(3106, 3160, 0));
  for (let i = 0; i < 2; i++) {
    assert.equal(PM.emitNpcInteraction({ player, npc: meriel, npcId: meriel.getId(), clickType: 1, handled: false }), true);
    assert.equal(player.getInventory().getAmount(Progress.ID.FIELDBOOK), 1);
  }
});

test("quest ground items obey the same stage and duplicate checks when telegrabbed", t => {
  const player = actor(t, Progress.STAGE.TEST_SWORD);
  const { ORIGINAL } = Progress.ID;
  const ground = core.ItemOnGroundManager.registerLocation(player, QuestEquipment.create(core, ORIGINAL),
    player.getLocation().clone(), undefined, { goesGlobal: false });
  const quest = QuestRuntime.questNamed(Progress.NAME);
  const canGrab = () => {
    const request = { player, groundItem: ground, allow: true };
    PM.emitCustomEvent("magic:can-telekinetic-grab", request);
    return request.allow;
  };

  quest.setStage(player, Progress.STAGE.INVESTIGATE);
  assert.equal(canGrab(), false, "Meriel should already have the sword");
  assert.equal(core.ItemOnGroundManager.transferToInventory(player, ground, "telegrab"), 0);
  assert.equal(player.getInventory().getAmount(ORIGINAL), 0);

  quest.setStage(player, Progress.STAGE.TEST_SWORD);
  const duplicate = QuestEquipment.create(core, ORIGINAL);
  player.getEquipment().setItem(core.Equipment.WEAPON_SLOT, duplicate);
  assert.equal(canGrab(), false, "another copy is already equipped");
  assert.equal(core.ItemOnGroundManager.transferToInventory(player, ground, "telegrab"), 0);

  player.getEquipment().setItem(core.Equipment.WEAPON_SLOT, new core.Item(-1, 0));
  assert.equal(canGrab(), true, "a legitimate take is still allowed");
  assert.equal(core.ItemOnGroundManager.transferToInventory(player, ground, "telegrab"), 1);
  assert.equal(player.getInventory().getAmount(ORIGINAL), 1);
});

test("the Lumbridge shield stays at the goblin if the killer enters a private area before the drop", t => {
  const player = actor(t, Progress.STAGE.INVESTIGATE);
  const tile = new core.Location(3241, 3244, 0);
  const goblin = new core.NPC(core.NpcIdentifiers.GOBLIN_30, tile);
  const die = () => PM.emitNpcDeath({ killer: player, npc: goblin, npcId: goblin.getId(),
    location: { x: tile.getX(), y: tile.getY(), z: tile.getZ() } });
  player.setLocation(tile.clone());
  die();
  die();
  assert.equal(QuestEquipment.floorItem(core, player, Progress.ID.SHIELD), undefined);

  player.setArea(new core.PrivateArea());
  die();
  const shield = QuestEquipment.floorItem(core, player, Progress.ID.SHIELD);
  assert.ok(shield);
  assert.equal(shield.getPrivateArea(), goblin.getPrivateArea());
  assert.ok(shield.getPosition().equals(tile));
  player.setArea(null);
  core.ItemOnGroundManager.pickup(player, shield);
  assert.equal(player.getInventory().getAmount(Progress.ID.SHIELD), 1);
});

test("the quest sword keeps working with recoil for the first fight and refuses a second fight", t => {
  const player = actor(t, Progress.STAGE.TEST_SWORD);
  const sword = QuestEquipment.create(core, Progress.ID.ORIGINAL);
  const weaponSlot = core.Equipment.WEAPON_SLOT;
  player.getEquipment().setItem(weaponSlot, sword);
  const target = new core.NPC(core.NpcIdentifiers.GUARD, player.getLocation().clone().add(1, 0));
  assert.ok(target.getCurrentDefinition().getCombatLevel() > 15);
  assert.notEqual(PM.emitCanAttackDecision(player, target, core.CombatFactory.MELEE_COMBAT).allow, false);
  const recoil = [];
  t.mock.method(player.getCombat().getHitQueue(), "addPendingDamage", hits => recoil.push(...hits));
  const cries = [];
  t.mock.method(player, "forceChat", text => cries.push(text));
  t.mock.method(player.getCombat(), "getTarget", () => target);

  const roll = (amount, accurate) => {
    const damage = new core.HitDamage(amount, core.HitMask.RED);
    PM.emitCombatHitDamage({ attacker: player, target, combatType: core.CombatType.MELEE, damage, accurate });
    return damage;
  };
  const miss = roll(0, false);
  miss.notifyApplied(0);
  assert.equal(Progress.stage(player), Progress.STAGE.TEST_SWORD);
  assert.equal(recoil.length, 0);

  const strike = roll(5, true);
  assert.equal(strike.getDamage(), 7);
  strike.notifyApplied(5); // The target had 5 HP. Recoil uses the boosted roll before the HP cap.
  assert.equal(recoil[0].getDamage(), 4);
  assert.equal(Progress.stage(player), Progress.STAGE.REPORT);
  assert.notEqual(PM.emitCanAttackDecision(player, target, core.CombatFactory.MELEE_COMBAT).allow, false);
  const second = roll(5, true);
  assert.equal(second.getDamage(), 7);
  second.notifyApplied(7);
  assert.equal(recoil.length, 2);
  assert.deepEqual(cries, ["Ow!", "Ow!"]);
  assert.notEqual(PM.emitCanEquip(player, weaponSlot, sword), false);
  const other = new core.NPC(core.NpcIdentifiers.GUARD, player.getLocation().clone().add(0, 1));
  assert.equal(PM.emitCanAttackDecision(player, other, core.CombatFactory.MELEE_COMBAT).allow, false);
  const killingStrike = roll(5, true);
  target.setHitpoints(0);
  killingStrike.notifyApplied(1);
  assert.equal(recoil.length, 3, "the killing blow also hurts the wielder");
  assert.deepEqual(cries, ["Ow!", "Ow!", "Ow!"]);
  t.mock.method(player.getCombat(), "getTarget", () => null);
  target.getCombat().reset(false);
  assert.equal(PM.emitCanAttackDecision(player, target, core.CombatFactory.MELEE_COMBAT).allow, false);
  assert.equal(PM.emitCanEquip(player, weaponSlot, sword), false);

  const inventory = player.getInventory();
  inventory.addItem(new core.Item(I.LOGS, inventory.capacity()));
  assert.equal(inventory.getFreeSlots(), 0);
  const sani = new core.NPC(core.NpcIdentifiers.SANI, new core.Location(3187, 3423, 0));
  assert.equal(PM.emitNpcInteraction({ player, npc: sani, npcId: sani.getId(), clickType: 1, handled: false }), true);
  assert.equal(player.getEquipment().get(weaponSlot), sword);
  assert.equal(inventory.getAmount(Progress.ID.ORIGINAL), 0);
  assert.equal(Progress.stage(player), Progress.STAGE.REPORT);
});

test("Meriel accepts the required samples when a dropped sword and its replacement are both carried", t => {
  const player = actor(t, Progress.STAGE.INVESTIGATE);
  t.after(() => PM.emitPlayerLogout({ player }));
  player.setLocation(new core.Location(3106, 3160, 0));
  const inventory = player.getInventory();
  const swords = [
    new core.Item(I.IRON_SHORTSWORD), new core.Item(I.IRON_SHORTSWORD),
    new core.Item(I.IRON_SHORTSWORD), QuestEquipment.create(core, Progress.ID.CRAFTED),
  ];
  swords.forEach((item, serial) => {
    item.setMetaValue(Progress.SAMPLE_ATTRIBUTE, { owner: player.getUsername(), serial: String(serial) });
    inventory.add(item, false);
  });
  inventory.add(QuestEquipment.create(core, Progress.ID.SHIELD), false);
  PM.emitCustomEvent("inventory:acquired", { player, itemId: Progress.ID.SHIELD });
  assert.equal(Progress.stage(player), Progress.STAGE.DELIVER);

  const meriel = new core.NPC(Progress.ID.MERIEL, new core.Location(3106, 3161, 0));
  assert.equal(PM.emitNpcInteraction({ player, npc: meriel, npcId: meriel.getId(), clickType: 1, handled: false }), true);
  assert.ok(player.getPrivateArea(), "Meriel starts the lesson with the required swords");
  const dialogue = player.getDialogueManager();
  const prompt = core.MultiChatboxPrompt;
  for (let i = 0; i < 180 && !prompt.getPending(player); i++) {
    if (dialogue.getCurrent() && !(dialogue.getCurrent() instanceof core.ActionDialogue)) dialogue.advance();
    else core.TaskManager.process();
  }
  assert.equal(prompt.handleInterfaceActionClick({ player, buttonId: prompt.OPTIONS_WIDGET_ID, slot: 1 }), true);
  for (let i = 0; i < 60 && dialogue.isActive(); i++) dialogue.advance();
  assert.equal(Progress.stage(player), Progress.STAGE.RESOLVE);
  assert.equal(inventory.getAmount(Progress.ID.CRAFTED), 0);
  assert.equal(inventory.getAmount(I.IRON_SHORTSWORD), 1, "Meriel takes only two plain swords");
});

test("resetting A Curious Edge clears the prior run and restores its local adventurer", t => {
  const player = actor(t, Progress.STAGE.COMPLETE);
  t.after(() => PM.emitPlayerLogout({ player }));
  player.setLocation(new core.Location(3187, 3424, 0));
  player.setAttribute(Progress.INTRO_ATTRIBUTE, true);
  player.setAttribute("diablo-items:curious-edge-sword-returned", true);
  player.setAttribute(Progress.GOBLINS_ATTRIBUTE, 3);
  player.setAttribute(Progress.SUPPLIES_ATTRIBUTE, true);
  const shield = QuestEquipment.identifyShield(core, QuestEquipment.create(core, Progress.ID.SHIELD));
  const inventory = player.getInventory();
  inventory.add(shield, false);
  inventory.add(new core.Item(Progress.ID.FIELDBOOK), false);
  inventory.add(new core.Item(Progress.ID.CERTIFICATE), false);

  require("../plugins/quests/QuestCommand.plugin")._test.adminQuestRequest({ player, key: Progress.KEY, action: "reset" });
  assert.equal(Progress.stage(player), Progress.STAGE.UNSTARTED);
  assert.equal(player.getAttribute(Progress.INTRO_ATTRIBUTE), false);
  assert.equal(player.getAttribute("diablo-items:curious-edge-sword-returned"), false);
  assert.equal(player.getAttribute(Progress.GOBLINS_ATTRIBUTE), 0);
  assert.equal(player.getAttribute(Progress.SUPPLIES_ATTRIBUTE), false);
  assert.equal(inventory.getAmount(Progress.ID.CERTIFICATE), 0);
  assert.equal(inventory.getAmount(Progress.ID.FIELDBOOK), 1);
  assert.equal(Registry.read(inventory.getValidItems().find(item => item.getId() === I.BRONZE_SQ_SHIELD), core).prefix.id, "burdensome");
  const npc = [...core.World.getNpcs()].find(npc => npc.getOwner() === player && npc.getId() === Progress.ID.ADVENTURER);
  assert.ok(npc);
  const sender = player.getPacketSender();
  const camera = t.mock.method(sender, "sendCameraMoveTo", () => sender);
  assert.equal(PM.emitNpcInteraction({ player, npc, npcId: npc.getId(), clickType: 1, handled: false }), true);
  assert.ok(player.getPrivateArea(), "Talk-to replays the private intro");
  assert.equal(camera.mock.callCount(), 1);
});
