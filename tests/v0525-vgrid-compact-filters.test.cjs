"use strict";

// Supersedes v0.5.25 replacement grids: native VGrid remains authoritative.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const {createDocument} = require("./helpers/mini-dom.cjs");
const read = rel => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");

test("PC 포록 테두리는 원본 VGrid 셀만 장식하고 스크롤·검색·클릭을 그대로 유지한다", () => {
  const doc = createDocument(`<div id="screen-team" class="active">
    <div class="pc-sticky"><div class="pc-filters"><input id="pc-search"></div></div>
    <div id="pc-grid"><div class="vg-block" style="top:0px">
      <div class="pc-cell" data-uid="a"></div><div class="pc-cell" data-uid="b" hidden></div>
    </div></div></div>`);
  const packed = (uid, taste) => [uid, 25, 10, 0, 0, null, null, {taste}];
  let raw = JSON.stringify({fmt:2,mz:{m:[packed("a",{up:{atk:25}}),
    packed("b",{up:{spa:25}}),packed("c",{up:{def:25}})]}});
  let tick, border = "taste";
  const context = vm.createContext({document:doc, localStorage:{getItem:()=>raw},
    setInterval:fn=>{tick=fn;return 1;}, clearInterval(){}, getBorder:()=>border});
  vm.runInContext(read("extension/pc-taste-filter.js"), context);
  const grid = doc.querySelector("#pc-grid");
  const block = grid.querySelector(".vg-block"), a = grid.querySelector('[data-uid="a"]'), b = grid.querySelector('[data-uid="b"]');
  const stop = vm.runInContext("watchPcTasteBorder(document,getBorder)", context);
  assert.equal(grid.hasAttribute("data-pkc-pc-taste-border"), true);
  assert.equal(a.getAttribute("data-pkc-taste"), "atk");
  assert.equal(b.getAttribute("data-pkc-taste"), "spa");
  assert.equal(b.hasAttribute("hidden"), true, "게임의 기본 필터를 건드리지 않는다");
  assert.equal(doc.querySelector(".pkc-taste-filter"), null);
  assert.equal(doc.querySelector("[data-pkc-cg-pc-wrap]"), null);
  assert.equal(grid.hasAttribute("data-pkc-taste-compact-hidden"), false);
  assert.equal(grid.children.length, 1);
  assert.equal(block.children.length, 2);
  let clicked;
  grid.addEventListener("click", event => {clicked = event.target.dataset.uid;});
  a.click();
  assert.equal(clicked, "a");
  // VGrid mounts a new block and reuses the existing cell for a different UID.
  b.remove();
  a.dataset.uid = "c";
  tick();
  assert.equal(a.getAttribute("data-pkc-taste"), "other");
  assert.equal(b.hasAttribute("data-pkc-taste"), false);
  assert.equal(block.getAttribute("style"), "top:0px");
  border = "xp"; tick();
  assert.equal(grid.hasAttribute("data-pkc-pc-taste-border"), false);
  raw = "{"; tick();
  assert.equal(a.hasAttribute("data-pkc-taste"), false);
  stop();
  assert.equal(grid.querySelector(".pc-cell"), a);
  assert.equal(grid.children[0], block);
});

test("도감 등록 표시만 원본 카드에 추가하고 네이티브 지역·검색·상세 보기를 보존한다", () => {
  const doc = createDocument(`<div id="screen-pokedex" class="active">
    <div class="pc-sticky"><div id="dex-sf"><div class="sf-fp"><div class="sf-tog"></div></div></div>
      <input id="dex-search"><div id="dex-active" hidden></div></div>
    <div id="dex-regions"><section class="dex-region" data-region="kanto">
      <div class="dex-grid"><div class="vg-block" style="top:0px">
        <div class="dex-cell" data-id="1"><img src="native.png"></div>
        <div class="dex-cell" data-id="25"></div>
        <div class="dex-cell" data-id="7" hidden></div>
      </div></div></section></div></div>`);
  let raw = JSON.stringify({dex:{1:[1,0,0,0,1],25:[1,0,0,1,0],7:[1,0,0,1,1]}});
  let tick, callback, frame, disconnected = false;
  doc.removeEventListener = () => {};
  doc.defaultView = {localStorage:{getItem:()=>raw}, requestAnimationFrame:fn=>{frame=fn;return 1;}, cancelAnimationFrame(){}};
  const context = vm.createContext({document:doc, setInterval:fn=>{tick=fn;return 1;},clearInterval(){},
    setTimeout:()=>1,clearTimeout(){},MutationObserver:class {
      constructor(fn){callback=fn;} observe(){} disconnect(){disconnected=true;}
    }});
  vm.runInContext(read("extension/dex-registration.js"), context);
  const grid = doc.querySelector("#dex-regions"), block = grid.querySelector(".vg-block");
  const one = block.querySelector('[data-id="1"]'), two = block.querySelector('[data-id="25"]'), hidden = block.querySelector('[data-id="7"]');
  const img = one.querySelector("img");
  const stop = vm.runInContext("watchDexRegistration(document)",context);
  const badge = cell=>cell.querySelector("[data-pkc-dex-registration]");
  assert.equal(badge(one).dataset.pkcDexRegistration,"1");
  assert.equal(badge(two).dataset.pkcDexRegistration,"2");
  assert.equal(badge(hidden),null);
  assert.equal(doc.querySelector("[data-pkc-dex-filters]"),null);
  assert.equal(doc.querySelector("[data-pkc-dex-compact]"),null);
  assert.equal(grid.hasAttribute("data-pkc-dex-compact-source"),false);
  assert.equal(grid.querySelector(".vg-block"),block);
  assert.equal(one.querySelector("img"),img);
  assert.equal(block.children.length,3);
  let clicked;
  grid.addEventListener("click",event=>{clicked=event.target.dataset.id;});
  two.click(); assert.equal(clicked,"25");
  // Newly mounted native cells obtain their badge via the existing observer.
  const next = doc.createElement("div"); next.className="dex-cell"; next.dataset.id="7";
  block.append(next);
  callback([{addedNodes:[next],removedNodes:[]}]); frame();
  assert.equal(badge(next).dataset.pkcDexRegistration,"3");
  raw = JSON.stringify({dex:{1:[1,0,0,1,1]}});
  tick();
  assert.equal(badge(one).dataset.pkcDexRegistration,"3");
  assert.equal(badge(two).dataset.pkcDexRegistration,"0");
  stop();
  assert.equal(disconnected,true);
  assert.equal(doc.querySelector("[data-pkc-dex-registration]"),null);
  assert.equal(grid.querySelector(".vg-block"),block);
  assert.equal(block.children.length,4);
  assert.equal(hidden.hasAttribute("hidden"),true);
});
