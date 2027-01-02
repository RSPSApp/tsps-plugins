"use strict";

// What you see while you wait and play: the score, the time, the altars that were won and your activity.

const { id, api } = require("./Game.js");
const { FONT, COLOUR, board, well, window, register, open, write, showHud, hideHud, forget } = require("./Board.js");
const { ALTARS, ACTIVITY } = require("./Data.js");

const HUD = id("hud"), RESULT = id("result");
const AT = { title: 10, yellow: 11, green: 12, time: 13, activity: 14, won: 20 };
const ROW = { altar: 20, tokens: 40, summary: 41 };
const WINNER = { yellow: "<col=ffff00>Y", green: "<col=0dc10d>G", "": "<col=ffffff>-" };

function start() {
  const hud = board(HUD, 188, 92, { centred: false, x: 6, y: 22 });
  well(hud, 0, 0, 188, 92);
  hud.text("The Great Orb Project", 4, 4, 180, 14, { component: AT.title, fontId: FONT.bold });
  hud.text("", 4, 20, 90, 14, { component: AT.yellow, textColor: COLOUR.yellow });
  hud.text("", 94, 20, 90, 14, { component: AT.green, textColor: COLOUR.green });
  hud.text("", 4, 35, 180, 14, { component: AT.time, textColor: COLOUR.white });
  ALTARS.forEach((altar, index) => {
    hud.image(null, 6 + index * 22, 50, 22, 20, { itemId: altar.rune, itemQuantity: 1, itemQuantityMode: 0 });
    hud.text("", 6 + index * 22, 62, 22, 12, { component: AT.won + index });
  });
  hud.text("", 4, 76, 180, 12, { component: AT.activity });
  register(api(), hud, { overlay: true });

  const result = window(RESULT, 340, 300);
  well(result, 10, 42, 320, 190);
  ALTARS.forEach((altar, index) => {
    result.image(null, 20, 46 + index * 23, 24, 22, { itemId: altar.rune, itemQuantity: 1, itemQuantityMode: 0 });
    result.text(`${altar.name} altar`, 56, 46 + index * 23, 110, 22, { xTextAlignment: 0, fontId: FONT.normal });
    result.text("", 170, 46 + index * 23, 150, 22, { component: ROW.altar + index, fontId: FONT.normal });
  });
  result.text("", 10, 238, 320, 20, { component: ROW.summary, fontId: FONT.bold });
  result.text("", 10, 262, 320, 20, { component: ROW.tokens, fontId: FONT.normal, textColor: COLOUR.white });
  register(api(), result, { title: "The Great Orb Project" });
}

/** `view`: { yellow, green, time, winners, activity } */
function draw(player, view) {
  showHud(player, HUD);
  write(player, HUD, AT.yellow, `Yellow: ${view.yellow}`);
  write(player, HUD, AT.green, `Green: ${view.green}`);
  write(player, HUD, AT.time, view.time);
  write(player, HUD, AT.activity, view.activity === null ? "" : `<col=${view.activity <= ACTIVITY.low ? "ff4040" : "ffffff"}>Activity: ${Math.ceil(view.activity / ACTIVITY.most * 100)}%`);
  ALTARS.forEach((_altar, index) => write(player, HUD, AT.won + index, index < view.winners.length ? WINNER[view.winners[index]] : ""));
}

function result(player, team, winners, tokens) {
  forget(player, RESULT);
  open(player, RESULT);
  const won = winners.filter((one) => one === team).length, lost = winners.filter((one) => one && one !== team).length;
  ALTARS.forEach((_altar, index) => write(player, RESULT, ROW.altar + index, index >= winners.length ? "Not played" : winners[index] === "" ? "<col=ffffff>Tied" : winners[index] === "yellow" ? "<col=ffff00>Yellow" : "<col=0dc10d>Green"));
  write(player, RESULT, ROW.summary, won > lost ? "Your team won the most altars!" : won === lost ? "Both teams won as many altars." : "The other team won the most altars.");
  write(player, RESULT, ROW.tokens, `You receive ${tokens} Runecrafting guild tokens.`);
}

module.exports = { start, draw, result, hide: hideHud, HUD, RESULT, BUSY: HUD << 16 | AT.activity };
