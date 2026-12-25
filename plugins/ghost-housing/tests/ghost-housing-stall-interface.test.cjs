"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const ctx = require("../server/ghosthousing/Context.GhostHousing");
const Stall = require("../server/ghosthousing/StallInterface.GhostHousing");

const definition = Stall.definition();
const claimButton = definition.widgets.find(widget => widget.actions?.[0] === "Collect coins");
const stockButtons = definition.widgets.filter(widget => widget.actions?.[0] === "Buy");

function fixture() {
  const prompts = [];
  const sentItems = [];
  const opens = [];
  const text = new Map();
  ctx.api = {
    sendMultiChatboxPrompt(_player, caption, acceptLabel, accept, backLabel, back) {
      prompts.push({ caption, acceptLabel, accept, backLabel, back });
    },
  };
  const packets = {
    sendSubInterface(target, group, type, options) { opens.push({ target, group, type, options }); },
    sendInterfaceScript() {},
    sendString(value, uid) { text.set(uid, value); },
    sendItemOnInterface(uid, itemId) { sentItems.push({ uid, itemId }); },
    sendInterfaceDisplayState() {},
    sendInterfaceActions() {},
  };
  let group = -1;
  const player = {
    setInterfaceId(id) { group = id; },
    getInterfaceId() { return group; },
    getPacketSender() { return packets; },
    sendMessage(message) { assert.fail(message); },
  };
  function click(button, extra = {}) {
    const event = { player, buttonId: button.uid, action: 1, handled: false, ...extra };
    Stall.click(event);
    return event.handled;
  }
  return { player, click, prompts, sentItems, opens, text };
}

test("the stall shows six addressable slots and native cache chrome", () => {
  const { widgets, scroll } = definition;
  assert.equal(new Set(widgets.map(widget => widget.fileId)).size, widgets.length);
  assert.equal(stockButtons.length, Stall.CAPACITY);
  assert.ok(widgets.every(widget => widget.type !== 4 || widget.textShadowed));
  assert.equal(widgets.filter(widget => widget.spriteId === 1120).length, Stall.CAPACITY);
  assert.equal(widgets.filter(widget => widget.itemQuantityMode === 0).length, Stall.CAPACITY);
  assert.ok(scroll[0].contentHeightComponent);
});

test("a buy click uses the displayed quote despite changes to live rows or packet item data", () => {
  const { player, click, prompts, sentItems, opens, text } = fixture();
  const listing = { id: "first", itemId: 4151, name: "Abyssal whip", quantity: 2, price: 40000, slot: 5 };
  const bought = [];
  Stall.open(player, { manage: false, listings: [listing], buy: offer => bought.push(offer) });
  assert.equal(opens[0].group, Stall.GROUP);
  assert.deepEqual(opens[0].options.postScripts.map(script => script.scriptId), [917, 227]);
  assert.equal(sentItems[0].itemId, 4151);
  assert.equal(text.get((Stall.GROUP << 16) | definition.scroll[0].contentHeightComponent), "38");
  assert.ok([...text.values()].includes("40,000 gp"));

  click(stockButtons[5], { slot: 0, itemId: 4151 });
  assert.equal(prompts.length, 0);
  click(stockButtons[0], { slot: 0, itemId: 995 });
  listing.price = 1;
  listing.itemId = 995;
  assert.equal(prompts[0].caption, "Buy 2 x Abyssal whip for 40,000 gp?");
  assert.equal(bought.length, 0);
  prompts[0].accept();
  assert.deepEqual(bought, [{ ...listing, itemId: 4151, price: 40000 }]);
});

test("owner operations require the matching open stall screen and a valid primary action", () => {
  const { player, click, prompts } = fixture();
  const listing = { id: "one", itemId: 4151, name: "Abyssal whip", quantity: 1, price: 40000 };
  const removed = [];
  let claimed = 0;
  const view = { listings: [listing], proceeds: 100, remove: row => removed.push(row), claim: () => claimed++ };
  Stall.open(player, { ...view, manage: false });
  click(claimButton);
  click(stockButtons[0]);
  assert.equal(claimed, 0);
  assert.equal(prompts.length, 0);

  Stall.open(player, { ...view, manage: true });
  click(claimButton, { action: 2 });
  click(claimButton, { scriptTrigger: true });
  assert.equal(claimed, 0);
  click(claimButton);
  assert.equal(claimed, 1);
  click(stockButtons[0]);
  assert.equal(prompts[0].acceptLabel, "Remove listing");
  prompts[0].accept();
  assert.deepEqual(removed, [listing]);

  Stall.closed({ player, interfaceId: Stall.GROUP });
  click(claimButton);
  click(stockButtons[0]);
  assert.equal(claimed, 1);
  assert.equal(prompts.length, 1);
});
