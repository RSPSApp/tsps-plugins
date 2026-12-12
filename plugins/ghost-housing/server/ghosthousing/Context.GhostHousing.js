"use strict";
module.exports = { INSIDE_ATTRIBUTE: "ghosthousing:inside", api: null, core: null, store: null, properties: new Map(), doors: new Map(), openDoors: new Map(), signProperties: new Map(), tileProperties: new Map(),
  doorLayouts: new Map(), doorCrossings: new Map(),
  layers: new Map(), views: new WeakMap(), selection: new WeakMap(), catalogue: [], signs: new Map(),
  creative:new WeakSet(),buildMode:new WeakSet(),drafts:new WeakMap(),previews:new WeakMap(),
  crossing: new WeakSet(), signIds: [], lastInside: new WeakMap(),lastState:new WeakMap(),
  sentScenery: new WeakMap(), cleanup: null };
