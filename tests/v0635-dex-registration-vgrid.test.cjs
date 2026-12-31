const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");

// Game v0.6.35 (app.443c0fff1a.js) replaced #dex-regions .dex-grid with VGrid:
// 4-row absolute .vg-block rows whose tops are fixed from the un-badged .dex-cell
// height, so dex-registration must overlay badges without changing layout height,
// observe mounted blocks, and dim filtered cells in place instead of display:none.
const source = fs.readFileSync(path.join(root, "extension/dex-registration.js"), "utf8");
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
const styleStart = source.indexOf("style.textContent = `");
const style = source.slice(styleStart, source.indexOf("`;", styleStart));

test("dex-registration overlays badges without changing .dex-cell height", () => {
  const registration = style.slice(style.indexOf("[data-pkc-dex-registration] {"), style.indexOf("[data-pkc-dex-registration] > span"));
  assert.ok(registration.includes("position: absolute"));
  assert.ok(!registration.includes("margin-top"));
  const level = style.slice(style.indexOf("[data-pkc-dex-level] {"), style.indexOf("@media"));
  assert.ok(level.includes("position: absolute"));
  assert.ok(level.includes("overflow: hidden"));
  assert.ok(!style.includes("opacity: .18"), "guide filters no longer dim cells in place");
  assert.ok(!style.includes("data-pkc-dex-filtered"));
  assert.ok(style.includes("#dex-regions[data-pkc-dex-compact-source] { display: none !important; }"));
  assert.ok(style.includes(".pkc-cg-dex-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr));"));
  assert.ok(style.includes("@media (max-width: 640px)"));
  assert.ok(style.includes("#dex-regions .dex-cell:has(> [data-pkc-dex-level]) > [data-pkc-dex-registration],"));
  assert.ok(style.includes(".pkc-cg-dex-cell:has(> [data-pkc-dex-level]) > [data-pkc-dex-registration] { display: none; }"));
});

test("dex-registration watches VGrid block mutations only while the Pokedex is active", () => {
  assert.ok(source.includes("new MutationObserver(onDexMutations)"));
  assert.ok(source.includes("observer.observe(grid, {childList: true, subtree: true})"));
  assert.ok(source.includes("if (observer) { observer.disconnect(); observer = null; observedGrid = null; }"));
  assert.ok(source.includes("syncObserver(null)"));
  assert.ok(source.includes("syncObserver(grid)"));
  assert.ok(source.includes("requestAnimationFrame"));
  assert.ok(source.includes("cancelAnimationFrame"));
  assert.ok(source.includes("isBadgeNode"));
});

test("readDexRegistration accepts packed and unpacked save entries", () => {
  const start = source.indexOf("function readDexRegistration(raw) {");
  const end = source.indexOf("function watchDexRegistration(doc) {");
  assert.ok(start >= 0 && end > start);
  const context = vm.createContext({});
  vm.runInContext(source.slice(start, end) + "\nglobalThis.readDexRegistration = readDexRegistration;", context);
  const packed = context.readDexRegistration(JSON.stringify({dex: {1: [1, 0, 0, 0, 1], 4: [1, 0, 0, 1, 0], 7: [1, 0, 0, 1, 1]}}));
  assert.equal(packed.get("1"), 1);
  assert.equal(packed.get("4"), 2);
  assert.equal(packed.get("7"), 3);
  const unpacked = context.readDexRegistration(JSON.stringify({dex: {1: {caught: 1}, 4: {caught: 1, shiny: true, n: false}}}));
  assert.equal(unpacked.get("1"), 1);
  assert.equal(unpacked.get("4"), 2);
  assert.equal(context.readDexRegistration("not json"), null);
});

test("Safari userscript carries the same dex-registration source", () => {
  const body = source.replace('"use strict";\n\n', "");
  assert.ok(safari.includes(body), "Safari dex-registration block is out of sync");
  assert.ok(safari.includes("data-pkc-dex-compact-source"));
  assert.ok(!safari.includes("data-pkc-dex-filtered"));
});
