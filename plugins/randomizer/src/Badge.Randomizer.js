"use strict";

const pixels = [
  "001111111100", "015555555310", "152222222331", "152422242331",
  "152222222331", "152224222331", "152222222331", "152422242331",
  "153333333331", "013333333310", "001111111100",
];
const palette = [0x00000000, 0x112e2aff, 0x218976ff, 0x125a4eff, 0xf8f4d8ff, 0x6cd7b8ff];
const rgba = Buffer.alloc(pixels.length * pixels[0].length * 4);
for (const [index, color] of [...pixels.join("")].entries()) rgba.writeUInt32BE(palette[Number(color)], index * 4);

module.exports = { frame: 250, width: pixels[0].length, height: pixels.length, rgba: rgba.toString("base64") };
