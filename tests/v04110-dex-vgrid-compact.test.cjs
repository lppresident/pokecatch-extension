const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const main = fs.readFileSync(path.join(root, "extension/dex-vgrid-main.js"), "utf8");
const ui = fs.readFileSync(path.join(root, "extension/dex-registration.js"), "utf8");

function harness() {
  class CustomEvent extends Event {
    constructor(type, options) { super(type); this.detail = options.detail; }
  }
  const window = new EventTarget();
  let compact;
  window.addEventListener("pkcg-dex-vgrid-applied", e => { compact = JSON.parse(e.detail).compact; });
  const ctx = vm.createContext({window, CustomEvent});
  vm.runInContext(main, ctx);
  const createGrid = vm.runInContext(`() => {
    const calls = [];
    const registry = [];
    const vg = {count: 0, set(items, render, empty) { calls.push({items, render, empty}); },
      rect(){}, offset(){}, nearest(){}, cells(){}, flat(){}, pin(){}, blank(){}};
    if (registry.push(vg) !== 1) throw Error("push result changed");
    return {vg, calls};
  }`, ctx);
  let requestId = 0;
  return {ctx, createGrid, send(ids) {
    compact = undefined;
    window.dispatchEvent(new CustomEvent("pkcg-dex-vgrid-filter", {detail: JSON.stringify({ids, requestId: ++requestId})}));
    return compact;
  }};
}
const item = id => ({id, form:false, d:false, seen:false, lost:false, fresh:false, out:false});
const ids = call => Array.from(call.items, x => x.id);
const render = () => "";
test("native VGrid compacts full arrays and preserves native search, order, renderer and restoration", () => {
  const h = harness(), a = h.createGrid(), pc = h.createGrid();
  const source = [item(3), item(1), item(2), item(4)];
  a.vg.set(source, render, "empty"); pc.vg.set([{id:1}], render);
  assert.equal(h.send([2,3]), true);
  assert.deepEqual(ids(a.calls.at(-1)), [3,2]);
  assert.deepEqual(source.map(x => x.id), [3,1,2,4]);
  assert.equal(a.calls.at(-1).render, render);
  assert.equal(a.calls.at(-1).empty, "empty");
  assert.equal(pc.calls.length, 1);
  const before = a.calls.length;
  h.send([3,2]);
  assert.equal(a.calls.length, before, "same allowlist does not rebuild");
  a.vg.set([item(1),item(2)], render);
  assert.deepEqual(ids(a.calls.at(-1)), [2]);
  a.vg.set([], render);
  assert.deepEqual(ids(a.calls.at(-1)), []);
  h.send(null);
  assert.deepEqual(ids(a.calls.at(-1)), [], "native empty search must not resurrect old results");
  a.vg.set([item(1),item(3)], render);
  h.send([3]); h.send(null);
  assert.deepEqual(ids(a.calls.at(-1)), [1,3]);
});
test("late capture, empty allowlist, multiple regions, unrelated push and malformed request", () => {
  const h = harness();
  assert.equal(h.send([2]), false);
  const a = h.createGrid(), b = h.createGrid();
  a.vg.set([], render); a.vg.set([item(1),item(2)], render);
  b.vg.set([item(3)], render);
  assert.deepEqual(ids(a.calls.at(-1)), [2]);
  assert.deepEqual(ids(b.calls.at(-1)), []);
  assert.equal(h.send([2]),true);
  assert.equal(h.send([]),true);
  assert.deepEqual(ids(a.calls.at(-1)), []);
  assert.equal(h.send(["2"]),undefined);
  h.send(null);
  assert.deepEqual(ids(b.calls.at(-1)),[3]);
  assert.equal(vm.runInContext("const x=[]; x.push(1,2); x.push({foo:1}); x.length",h.ctx),3);
});
test("all five guide criteria use full source data, not mounted cells", () => {
  const ctx = vm.createContext({shinyBonusSpecies:new Set([1,2,3,4,99]), shinyBonusBase:id=>id===99?3:id});
  vm.runInContext(ui.slice(ui.indexOf("function dexGuideFilterIds"), ui.indexOf("function watchDexRegistration")), ctx);
  const data = {registeredShinySpecies:new Set([3,4]), shinyOwned:new Set([3]),
    breedingGaps:new Map([[3,[1]],[4,[2]]]), evolutionGaps:new Map([[3,[2]],[4,[1]]]), levels:new Map([[2,99],[4,1]])};
  for (const [mode, expected] of Object.entries({shiny:[1,2],breedOwned:[3],breedMissing:[4],evolveOwned:[3],under100:[2,4]})) {
    assert.deepEqual(Array.from(ctx.dexGuideFilterIds(mode,data)),expected);
  }
});
test("Chrome and Safari install identical bridge before game and keep safe fallback", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root,"extension/manifest.json"),"utf8"));
  assert.ok(manifest.content_scripts.some(s=>s.world==="MAIN" && s.run_at==="document_start" && s.js.includes("dex-vgrid-main.js")));
  const safari = fs.readFileSync(path.join(root,"downloads/pokecatch-guide-safari.user.js"),"utf8");
  assert.ok(safari.includes(main.replace('"use strict";\n\n',"")));
  assert.ok(safari.indexOf("pkcg.dex-vgrid.v1") < safari.indexOf("pkcg.friend-lend.collector.v2"));
  assert.ok(ui.includes("if (!reflow)"));
  assert.ok(ui.includes("restoreNativeGrid()"));
});
