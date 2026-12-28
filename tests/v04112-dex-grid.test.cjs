const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(root,name),"utf8");
const ui = read("extension/dex-view.js");
const css = read("extension/popup.css");
const safari = read("downloads/pokecatch-guide-safari.user.js");
const block = source => source.slice(source.indexOf("  function appendRows()"),source.indexOf("  function shownCopies"));
class Element {
  constructor(tag) { this.tag = tag; this.children=[]; this.dataset={}; this.attrs={}; this.listeners={}; }
  append(...nodes) { this.children.push(...nodes); }
  setAttribute(k,v) { this.attrs[k]=v; }
  addEventListener(k,v) { this.listeners[k]=v; }
}
function run(mode, rows) {
  const list=new Element("ul"),more={},targets=[],calls=[];
  const ctx=vm.createContext({document:{createElement:t=>new Element(t)},mode,matches:rows,shown:0,pageSize:40,list,more,
    labels:["흔함","조금 드묾","드묾","전설","유일","지존"],rarity:{1:0,2:1,3:2},
    baseOf:id=>id, copies:{value:""},gameData:{dex:{4:{name:"파이리"}}},
    searchUrl:"https://example.test/", activateTab:x=>targets.push(x),shinyTradePanel:{setTarget:(...a)=>targets.push(a)},
    pokemonIcons:{icon:(...a)=>{calls.push(a);return new Element("img");}}
  });
  vm.runInContext(block(ui)+"\nappendRows();",ctx);
  return {list,more,targets,calls};
}
test("guide grid keeps sprite, small name/number, rarity and trade action",()=>{
  const {list,targets,calls,more}=run("shiny", [{id:1,name:"이상해씨"},{id:2,name:"이상해풀"},{id:3,name:"이상해꽃"}]);
  assert.deepEqual(list.children.map(x=>x.dataset.rarity),["0","1","2"]);
  const card=list.children[0];
  const name=card.children[0];
  assert.equal(name.children[0].textContent,"No.001");
  assert.equal(name.children[1].children[0].tag,"img");
  assert.equal(name.children[2].textContent,"이상해씨");
  assert.ok(card.title.includes("흔함"));
  assert.ok(calls.every(c=>c[1]===true));
  card.children.at(-1).listeners.click();
  assert.deepEqual(targets,[true,["shiny",1]]);
  assert.equal(more.hidden,true);
});
test("owned and evolution details remain available in tiles",()=>{
  const {list}=run("owned",[{id:1,name:"이상해씨",quantity:2,shiny:1,maxLevel:100,count:2,level100Count:2,level100Spare:1,evolutionSources:[{target:4,count:1}]}]);
  const tile=list.children[0];
  assert.equal(tile.className,"dex-level100-row");
  assert.ok(tile.children[1].children[0].textContent.includes("최고 Lv.100"));
  assert.ok(tile.children[0].children.at(-1).textContent.includes("파이리"));
  assert.ok(tile.children[1].children[1].children[1].textContent.includes("교환 가능"));
});
test("Chrome and Safari share grid renderer and CSS, no game VGrid hook remains",()=>{
  assert.equal(block(ui),block(safari));
  const start=safari.lastIndexOf("mountSafariGuide({markup:");
  const embedded=JSON.parse(safari.slice(start).match(/, css: ("(?:[^"\\]|\\.)*"), assets:/)[1]);
  assert.ok(embedded.includes(css.slice(css.indexOf("/* Compact guide dex only:"))));
  assert.match(css,/#dex-list > \.dex-modes \{ grid-template-columns: repeat\(3,/);
  for(const grade of [0,1,2]) assert.ok(css.includes('data-rarity="'+grade+'"'));
  const manifest=read("extension/manifest.json");
  assert.ok(!manifest.includes("dex-vgrid-main"));
  assert.ok(!safari.includes("pkcg.dex-vgrid.v1"));
  assert.ok(!safari.includes("data-pkc-dex-guide-view"));
});
