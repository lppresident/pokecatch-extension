const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");

// Game v0.6.40 (build 4e68b45bee) WORLD_TRADE constants copied into shiny-trade-data.js: unchanged since v0.6.35 (SHINY_MYST.POP 2/3).
const dataSrc = fs.readFileSync(path.join(root, "extension/shiny-trade-data.js"), "utf8");
const dataContext = vm.createContext({});
vm.runInContext(dataSrc + "\nglobalThis.shinyTradeData = shinyTradeData;", dataContext);
const data = dataContext.shinyTradeData;

test("shiny trade data carries the v0.6.40 build and the v0.6.34 WORLD_TRADE constants", () => {
  assert.equal(data.build, "4e68b45bee");
  assert.deepEqual(JSON.parse(JSON.stringify(data.shinyNew)), [[0, 0.15]]);
  assert.equal(data.shinyMore, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(data.shinyMyst)), {
    EVERY: [7.5, 15, 10], FIRST: [2, 8], P: [0.02, 0.108],
    BANDS: [[0.8, 1.25], [0.5, 1], [0, 0.8]], POP: 2 / 3,
  });
  // Unchanged v0.6.34 WORLD_TRADE values used by the planner (still current in v0.6.40).
  assert.equal(data.shinyDaily, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(data.shinyDemand)), [0.45, 0.8, 2.5]);
  assert.equal(data.shinyWait, 1.5);
  assert.equal(data.shinyLast, 3);
  assert.equal(data.shinyLastHalf, 18);
  assert.equal(data.shinyOffers, 3);
});

test("Safari userscript embeds the same shiny trade data in both copies", () => {
  const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
  assert.equal(safari.split('build: "4e68b45bee"').length - 1, 2);
  assert.ok(!safari.includes('build: "94ea9c5723"'));
  assert.ok(!safari.includes('build: "3a36937a76"'));
  assert.equal(safari.split("shinyMore: 3,").length - 1, 2);
  assert.equal(safari.split("shinyNew: [[0,0.15]],").length - 1, 2);
  assert.equal(safari.split('"POP":0.6666666666666666').length - 1, 2);
  assert.ok(!safari.includes("shinyNew: [[0,0.05]]"));
});

test("world trade demand and wait formulas are unchanged in v0.6.40", () => {
  const planSrc = fs.readFileSync(path.join(root, "extension/shiny-trade-plan.js"), "utf8");
  const head = planSrc.slice(0, planSrc.indexOf("function compareTradeCoverage("));
  const ctx = vm.createContext({shinyTradeData: data, dexSpeciesData: {formBase: {}}, Date});
  vm.runInContext(head + "\nglobalThis.api = {worldTradeWeight, worldTradeRatio, worldTradeDelay, worldTradeDemandLevel};", ctx);
  const api = ctx.api;
  // No latest-region multiplier for Kanto: weight equals the shipped demand[1] (1.97129074).
  assert.ok(Math.abs(api.worldTradeWeight(1, Date.parse("2026-12-27T00:00:00Z")) - data.demand[1]) < 1e-7);
  // Same species with 50% IV averages out the level term: ratio = 0.9 + 0.2 * 0.5 = 1.0.
  const ratio = api.worldTradeRatio({id: 1, iv: 0.5}, 1);
  assert.ok(Math.abs(ratio - 1) < 1e-9);
  assert.equal(api.worldTradeDemandLevel(ratio), 2);
  const expected = Math.max(1, 8 * (1.5 / 1.2 / 1) ** 2.5);
  assert.ok(Math.abs(api.worldTradeDelay({id: 1, iv: 0.5}, 1) - expected) < 1e-9);
  // Below the first threshold there is no shiny offer.
  assert.equal(api.worldTradeDemandLevel(0.4), 0);
  assert.equal(api.worldTradeDelay({id: 6, iv: 0}, 1), null);
});
