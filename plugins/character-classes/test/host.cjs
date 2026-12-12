const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { resolve } = require("node:path");

const tspsRoot = process.env.TSPS_ROOT;
assert.ok(tspsRoot, "Set TSPS_ROOT to the compatible TSPS checkout.");
const server = createRequire(resolve(tspsRoot, "server/package.json"));
server("ts-node").register({
  project: resolve(tspsRoot, "server/tsconfig.json"),
  transpileOnly: true,
});
module.exports = { server };
