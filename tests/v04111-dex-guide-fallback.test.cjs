const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const ui = fs.readFileSync(path.join(root, "extension/dex-registration.js"), "utf8");
const names = fs.readFileSync(path.join(root, "extension/dex-filter-names.js"), "utf8");
class Node {
  constructor(tag) { this.tag = tag; this.children = []; this.dataset = {}; this.attrs = new Map(); }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(k,v) { this.attrs.set(k,v); }
  removeAttribute(k) { this.attrs.delete(k); }
  addEventListener() {}
}
test("no VGrid connection still renders complete compact results, grouped and reversible", () => {
  const resultPanel = new Node("result");
  const grid = new Node("native");
  const context = vm.createContext({
    doc:{createElement: tag => new Node(tag)}, resultPanel, filter:"shiny",
    shinyBonusBase:id=>id, breedingGaps:new Map(), evolutionGaps:new Map(),
    pkcDexFilterNames:{1:"이상해씨", 152:"치코리타", 721:"볼케니온"}
  });
  const start=ui.indexOf("  let fallbackGrid;");
  const end=ui.indexOf("  const buttons = [];",start);
  vm.runInContext(ui.slice(start,end),context);
  context.showFallback(grid,[1,152,721],undefined,false,false);
  assert.equal(resultPanel.hidden,false);
  assert.equal(grid.attrs.has("data-pkc-dex-guide-view"),true);
  assert.equal(resultPanel.children[0].textContent,"가이드 결과 3종 · 게임 검색/필터와 별도");
  assert.deepEqual(resultPanel.children.filter(n=>n.tag==="h3").map(n=>n.textContent),["관동 · 1종","성도 · 1종","칼로스 · 1종"]);
  const lists=resultPanel.children.filter(n=>n.dataset.pkcDexResultList==="");
  assert.deepEqual(lists.flatMap(n=>n.children).map(n=>n.children[0].textContent),["이상해씨","치코리타","볼케니온"]);
  const previous=resultPanel.children;
  context.showFallback(grid,[1,152,721],undefined,false,false);
  assert.equal(resultPanel.children,previous,"unchanged results must not rebuild");
  context.showFallback(grid,[],undefined,false,false);
  assert.equal(resultPanel.children.at(-1).textContent,"일치하는 포켓몬이 없어요.");
  context.clearFallback();
  assert.equal(grid.attrs.has("data-pkc-dex-guide-view"),false);
  assert.equal(resultPanel.hidden,true);
});
test("full names dataset is available to both Chrome and Safari watcher",()=>{
  const manifest=JSON.parse(fs.readFileSync(path.join(root,"extension/manifest.json"),"utf8"));
  const scripts=manifest.content_scripts.find(s=>s.js.includes("dex-registration.js")).js;
  assert.ok(scripts.indexOf("dex-filter-names.js")>=0 && scripts.indexOf("dex-filter-names.js")<scripts.indexOf("dex-registration.js"));
  const safari=fs.readFileSync(path.join(root,"downloads/pokecatch-guide-safari.user.js"),"utf8");
  assert.ok(safari.includes(names.replace('"use strict";\n\n',"")));
  const ctx=vm.createContext({});
  vm.runInContext(names+"\nglobalThis.names=pkcDexFilterNames;",ctx);
  assert.equal(ctx.names[1],"이상해씨");
  assert.ok(Object.keys(ctx.names).length>=721);
  assert.match(ui, /if \(!reflow\) \{[\s\S]*?showFallback\(grid, ids/);
  assert.ok(!ui.includes('setAttribute("data-pkc-dex-filtered"'));
  assert.doesNotMatch(ui, /#dex-regions\[data-pkc-dex-guide-view\][^}]*display:\s*none/);
});
