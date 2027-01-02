"use strict";

// The sums of the three games, which need no server.

const test = require("node:test");
const assert = require("node:assert/strict");
const Fog = require("../src/fog/Rules.js");
const FogData = require("../src/fog/Data.js");
const Sc = require("../src/sc/Rules.js");
const ScData = require("../src/sc/Data.js");

test("Fist of Guthix: the nearer the middle, the faster the charge", () => {
  const { ARENA } = FogData, at = (tiles) => Fog.rate({ x: ARENA.x + ARENA.centre + tiles, y: ARENA.y + ARENA.centre, z: 0 });
  const rates = [0, 6, 12, 20, 30, 45].map(at);
  assert.deepEqual(rates, [...rates].sort((a, b) => b - a));
  assert.equal(rates[0], 28);
  assert.equal(rates.at(-1), 3);
});

test("Fist of Guthix: the higher charge wins and a tie has no winner", () => {
  assert.equal(Fog.victor(100, 50), 0);
  assert.equal(Fog.victor(50, 100), 1);
  assert.equal(Fog.victor(70, 70), -1);
});

test("Stealing Creation: every island has both bases, a kiln, an altar and all plots filled", () => {
  for (let run = 0; run < 50; run++) {
    const plots = Sc.island(), all = plots.flat();
    assert.equal(all.length, ScData.SIZE ** 2);
    assert.ok(all.every(Boolean));
    assert.equal(all.filter(({ type }) => type === "base").length, 2);
    assert.equal(plots[0][0].team, 0);
    assert.equal(plots[ScData.SIZE - 1][ScData.SIZE - 1].team, 1);
    assert.ok(all.some(({ type }) => type === "kiln"));
    assert.ok(all.some(({ type }) => type in ScData.GATHER));
  }
});

test("Stealing Creation: a better tool is never slower", () => {
  for (const kind of [1, 2, 3, 4, 5]) for (const level of [1, 50, 99]) {
    const delays = [0, 1, 2, 3, 4, 5].map((tool) => Sc.gatherDelay(kind, level, tool));
    assert.deepEqual(delays, [...delays].sort((a, b) => b - a));
    assert.ok(delays.every((delay) => delay >= ScData.LEAST_DELAY));
  }
});

test("Fist of Guthix: the scoreboard names the winner first", () => {
  const a = { score: 800, who: "Ann" }, b = { score: 1240, who: "Bob" }, name = (side) => side.who;
  assert.equal(Fog.report(a, b, b, null, name), "Bob (1240) defeated Ann (800)");
  assert.equal(Fog.report(a, b, b, a, name), "Bob defeated Ann, who forfeited");
  assert.equal(Fog.report(a, { ...b, score: 800 }, null, null, name), "Ann drew with Bob (800 each)");
});
test("Stealing Creation: the winner gets a tenth more", () => {
  const score = { ...Sc.newScore(0, "a"), gathering: 1000 };
  assert.equal(Sc.total(score), 1000);
  assert.equal(Sc.total(score, 0), 1100);
  assert.equal(Sc.total(score, 1), 1000);
});
