"use strict";

// v0.5.25 후보: PC 포록 필터 · 도감 가이드 필터가 VGrid의 4줄 고정 묶음(position:absolute)
// 때문에 생기던 빈 구멍과 스크롤 밖 누락을 "원본 VGrid 숨김 + 컴팩트 5열 그리드"로 해결한다.
// - PC 포록 필터: 저장 세이브의 전체 PC 개체(여러 묶음·스크롤 밖 포함)를 게임 필터(전설·타입·검색 등)와
//   함께 적용해 빈칸 없이 렌더하고, 전체로 돌리면 원본 #pc-grid를 그대로 복원한다.
// - 도감 가이드 필터: 흐리게 처리하던 방식을 빼고 매칭되는 도감 종만 지역 섹션으로 모아 보여 주며
//   0건인 지역은 숨긴다. 필터를 해제하면 원본 #dex-regions를 복원한다.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const {createDocument} = require("./helpers/mini-dom.cjs");

const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");

function loadGameContext(doc, extra = {}) {
  const context = vm.createContext({
    console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean,
    document: doc, ...extra,
  });
  for (const name of ["game-data.js", "dex-species-data.js", "shiny-trade-data.js"]) {
    vm.runInContext(read("extension/" + name), context, {filename: name});
  }
  return context;
}

function pcPacked(uid, id, level, taste, extra = {}) {
  return [uid, id, level, 0, 0, null, null, {taste, ...extra}];
}

test("PC 포록 필터: 여러 묶음·스크롤 밖 매칭까지 빈칸 없이 컴팩트 5열로 렌더하고 클릭 시 게임 상세로 연결한다", () => {
  const mounted = `<div class="pc-cell" data-uid="u1"></div><div class="pc-cell" data-uid="u2"></div>`;
  const doc = createDocument(`<div id="screen-team" class="active">
    <div class="pc-sticky">
      <div class="pc-filters"><input id="pc-search"><div id="pc-sf"></div></div>
      <div class="pc-active" id="pc-active" hidden></div>
    </div>
    <div class="pkc-grid pc-grid" id="pc-grid">${mounted}</div>
  </div>`);
  const rows = [];
  // 30 atk (u1..u30) spread over two VGrid 4-row blocks (20 per block) and far below the viewport.
  for (let i = 1; i <= 30; i++) rows.push(pcPacked(`u${i}`, i, 9 + i, {up: {atk: 25}}, {rank: i % 6}));
  for (let i = 31; i <= 40; i++) rows.push(pcPacked(`u${i}`, i, 20, {up: {spa: 25}}, {shiny: i === 31}));
  for (let i = 41; i <= 45; i++) rows.push(pcPacked(`u${i}`, i, 30, {up: {atk: 0}}));
  rows.push(pcPacked("u46", 150, 70, {up: {atk: 0}}, {rank: 5})); // 뮤츠 legendary, psychic
  rows.push(pcPacked("u47", 151, 70, {up: {atk: 0}}));             // 뮤 legendary, psychic
  const save = {fmt: 2, team: ["t0"], mz: {m: rows}};
  let raw = JSON.stringify(save);
  let tick, border = "xp";
  const context = loadGameContext(doc, {
    localStorage: {getItem: key => key === "gachamon-save-v1" ? raw : null},
    setInterval: fn => { tick = fn; return 1; }, clearInterval() {},
    getBorder: () => border,
  });
  vm.runInContext(read("extension/pc-taste-filter.js"), context, {filename: "pc-taste-filter.js"});
  const stop = vm.runInContext("watchPcTasteFilter(document, getBorder)", context);
  const grid = doc.querySelector("#pc-grid");
  const opened = [];
  grid.addEventListener("click", event => {
    const cell = event.target.closest?.(".pc-cell");
    if (cell) opened.push(cell.dataset.uid);
  });
  const wrap = doc.querySelector("[data-pkc-cg-pc-wrap]");
  const filter = doc.querySelector(".pc-sticky > .pkc-taste-filter");
  const select = filter.querySelector("select");
  const summary = filter.querySelector("[data-pkc-taste-summary]");

  assert.equal(wrap.hidden, true, "전체일 때는 컴팩트 그리드를 숨긴다");
  assert.equal(grid.hasAttribute("data-pkc-taste-compact-hidden"), false);

  select.value = "atk";
  select.dispatchEvent({type: "change"});
  assert.equal(grid.hasAttribute("data-pkc-taste-compact-hidden"), true, "필터 중에는 원본 VGrid를 숨긴다");
  assert.equal(wrap.hidden, false);
  const cellUids = doc.querySelectorAll("[data-pkc-cg-uid]").map(cell => cell.dataset.pkcCgUid);
  assert.equal(cellUids.length, 30, "앞 묶음에 갇히지 않고 스크롤 밖 30마리 전부를 한 번에 보여 준다");
  assert.deepEqual(cellUids.slice(0, 3), ["u1", "u2", "u3"]);
  assert.ok(cellUids.includes("u30"));
  assert.equal(doc.querySelectorAll("[data-pkc-cg-pc]").length, 1);
  assert.equal(doc.querySelectorAll(".pkc-cg-cell").length, 30);
  // Every cell carries sprite (same URL pattern as the game), name/level, rank, taste border marker.
  const first = doc.querySelector('[data-pkc-cg-uid="u1"]');
  assert.equal(first.querySelector("img").src, "assets/pokemon/1.png?i=2012");
  assert.ok(first.textContent.includes("이상해씨"));
  assert.ok(first.textContent.includes("Lv.10"));
  assert.equal(first.dataset.pkcTaste, "atk");
  assert.equal(first.querySelector(".pkc-cg-rank").textContent, "I");
  const u30 = doc.querySelector('[data-pkc-cg-uid="u30"]');
  assert.equal(u30.querySelector("img").src, "assets/pokemon/30.png?i=2012");
  assert.equal(u30.querySelector(".pkc-cg-rank"), null, "rank 0은 랭크 표시를 생략한다");
  assert.equal(getOriginal("u1", doc).hasAttribute("hidden"), false, "원본 셀은 display:none으로 숨기지 않는다");
  assert.ok(summary.textContent.includes("PC 30마리"));

  // Clicking a compact cell whose real VGrid cell is not mounted opens the game's own detail handler.
  doc.querySelector('[data-pkc-cg-uid="u25"]').click();
  assert.deepEqual(opened, ["u25"], "숨긴 원본 #pc-grid의 클릭 핸들러로 상세가 열린다");
  assert.equal(grid.children.length, 2, "프록시 셀은 즉시 정리된다");

  // spa filter keeps only spa mons and shows the shiny sprite URL.
  select.value = "spa";
  select.dispatchEvent({type: "change"});
  assert.equal(doc.querySelectorAll("[data-pkc-cg-uid]").length, 10);
  assert.equal(doc.querySelector('[data-pkc-cg-uid="u31"]').querySelector("img").src, "assets/pokemon/shiny/31.png?i=2012");

  // Game filter chips (전설/타입) are respected on top of the Pokéblock filter.
  select.value = "none";
  select.dispatchEvent({type: "change"});
  assert.equal(doc.querySelectorAll("[data-pkc-cg-uid]").length, 7);
  doc.querySelector("#pc-active").innerHTML = '<button class="pill" data-clear="tier:legendary">전설 ✕</button>';
  tick();
  assert.deepEqual(doc.querySelectorAll("[data-pkc-cg-uid]").map(cell => cell.dataset.pkcCgUid), ["u46", "u47"]);
  assert.ok(summary.textContent.includes("PC 2마리"));
  assert.ok(summary.textContent.includes("전설"));
  doc.querySelector("#pc-active").innerHTML =
    '<button class="pill" data-clear="tier:legendary">전설 ✕</button>' +
    '<button class="pill type-pill" data-clear="type:fire">fire ✕</button>';
  tick();
  assert.equal(doc.querySelectorAll("[data-pkc-cg-uid]").length, 0);
  assert.equal(doc.querySelector("[data-pkc-cg-empty]").textContent, "해당하는 포켓몬이 없습니다.");
  assert.ok(summary.textContent.includes("PC 0마리"));

  // Search box text (and unsupported evo/rank note) is reflected in the summary.
  doc.querySelector("#pc-active").innerHTML = '<button class="pill" data-clear="evo">진화 가능 ✕</button>';
  const search = doc.querySelector("#pc-search");
  search.value = "뮤츠";
  tick();
  assert.deepEqual(doc.querySelectorAll("[data-pkc-cg-uid]").map(cell => cell.dataset.pkcCgUid), ["u46"]);
  assert.ok(summary.textContent.includes("검색 «뮤츠»"));
  assert.ok(summary.textContent.includes("진화·랭크 필터 미반영"));
  search.value = "";

  // Border preference also colours the compact cells.
  border = "taste";
  tick();
  assert.equal(grid.hasAttribute("data-pkc-pc-taste-border"), true);
  assert.equal(wrap.hasAttribute("data-pkc-pc-taste-border"), true);

  // Back to 전체 restores the original VGrid untouched (no hidden cells left over).
  select.value = "all";
  select.dispatchEvent({type: "change"});
  assert.equal(grid.hasAttribute("data-pkc-taste-compact-hidden"), false);
  assert.equal(wrap.hidden, true);
  assert.equal(doc.querySelectorAll("[data-pkc-cg-uid]").length, 0);
  assert.equal(doc.querySelectorAll("#pc-grid .pc-cell[hidden]").length, 0);
  assert.equal(grid.children.length, 2);

  stop();
  assert.equal(doc.querySelector(".pkc-taste-filter"), null);
  assert.equal(doc.querySelector("[data-pkc-cg-pc-wrap]"), null);
  assert.equal(grid.hasAttribute("data-pkc-taste-compact-hidden"), false);
  assert.equal(grid.hasAttribute("data-pkc-pc-taste-border"), false);
});

function getOriginal(uid, doc) {
  return doc.querySelector(`#pc-grid .pc-cell[data-uid="${uid}"]`);
}

function loadDexContext(doc, {save, roster, ...extra}) {
  const context = vm.createContext({
    console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean,
    document: doc,
    localStorage: {getItem: key => key === "gachamon-save-v1" ? save : null},
    setInterval: () => 1, clearInterval() {},
    setTimeout: () => 1, clearTimeout() {},
    MutationObserver: class { observe() {} disconnect() {} },
    readGameRoster: () => roster(),
    ...extra,
  });
  vm.runInContext(read("extension/game-data.js"), context, {filename: "game-data.js"});
  vm.runInContext(read("extension/dex-species-data.js"), context, {filename: "dex-species-data.js"});
  vm.runInContext(read("extension/shiny-trade-data.js"), context, {filename: "shiny-trade-data.js"});
  vm.runInContext(read("extension/shiny-dex-data.js"), context, {filename: "shiny-dex-data.js"});
  vm.runInContext(read("extension/dex-registration.js"), context, {filename: "dex-registration.js"});
  return context;
}

function dexDocument() {
  const region = (key, name, color, cells) => `<section class="dex-region" data-region="${key}" style="--rc:${color}">
      <div class="dex-region-head"><h3>${name}</h3><span class="count"></span></div>
      <div class="dex-grid">${cells.map(id => `<div class="dex-cell" data-id="${id}"></div>`).join("")}</div>
    </section>`;
  return createDocument(`<div id="screen-pokedex" class="active">
    <div class="pc-sticky">
      <div class="pc-filters dex-filters">
        <input id="dex-search"><button id="dex-shiny" class="chip"></button>
        <div id="dex-sf"><div class="sf-fp"><div class="sf-tog"></div></div></div>
      </div>
      <div class="pc-active" id="dex-active" hidden></div>
    </div>
    <div id="dex-regions">
      ${region("kanto", "관동", "#ff6b6b", [25, 1])}
      ${region("johto", "성도", "#4ea3ff", [152])}
      ${region("hoenn", "호연", "#6de6b7", [252])}
    </div>
    <div class="pc-empty" id="dex-empty" hidden></div>
  </div>`);
}

test("도감 가이드 필터: 흐리게 처리 대신 매칭 종만 지역별 컴팩트 그리드로 모으고 0건 지역은 숨긴다", () => {
  const doc = dexDocument();
  let tick;
  const save = JSON.stringify({
    dex: {1: [1, 0, 0, 0, 1], 25: [1, 0, 0, 1, 0], 150: [1, 0, 0, 0, 1], 152: [1, 0, 0, 0, 1]},
    seen: {252: true},
  });
  let rows = [
    {id: 25, maxLevel: 40}, {id: 150, maxLevel: 20}, {id: 1, maxLevel: 95}, {id: 152, maxLevel: 50},
  ];
  const context = loadDexContext(doc, {
    save,
    roster: () => ({
      ownedDex: [{id: 25, shiny: 1, quantity: 1}, {id: 1, quantity: 1}],
      tradeGuide: {rows},
    }),
    setInterval: fn => { tick = fn; return 1; },
  });
  doc.defaultView = {localStorage: {getItem: () => save}, requestAnimationFrame: () => 1, cancelAnimationFrame() {}};
  const opened = [];
  for (const dexGrid of doc.querySelectorAll(".dex-grid")) {
    dexGrid.addEventListener("click", event => {
      const cell = event.target.closest?.(".dex-cell");
      if (cell) opened.push(Number(cell.dataset.id));
    });
  }
  vm.runInContext("watchDexRegistration(document)", context);
  const grid = doc.querySelector("#dex-regions");
  const compact = doc.querySelector("[data-pkc-dex-compact]");
  assert.equal(compact, null, "필터가 꺼져 있으면 컴팩트 그리드를 만들지 않는다");
  assert.equal(grid.hasAttribute("data-pkc-dex-compact-source"), false);

  const under = [...doc.querySelectorAll("[data-pkc-dex-filters] button.sf-t")]
    .find(button => button.textContent.includes("Lv.100 미만"));
  assert.ok(under, "기존 가이드 필터 버튼이 유지된다");
  under.click();

  assert.equal(grid.hasAttribute("data-pkc-dex-compact-source"), true, "필터 중에는 원본 #dex-regions를 숨긴다");
  const wrap = doc.querySelector("[data-pkc-dex-compact]");
  assert.ok(wrap);
  assert.equal(wrap.hidden, false);
  assert.ok(wrap.querySelector("[data-pkc-dex-compact-head]").textContent.includes("도감 전체 4종"));
  const sections = doc.querySelectorAll(".pkc-cg-dex-region");
  assert.deepEqual(sections.map(section => section.dataset.pkcCgRegionKey), ["kanto", "johto"],
    "0건인 호연 지역은 숨기고 매칭이 있는 지역만 남긴다");
  assert.equal(sections[0].querySelector("h3").textContent, "관동", "원본 지역 헤더 이름을 유지한다");
  assert.equal(sections[0].querySelector(".pkc-cg-dex-count").textContent, "3종");
  assert.equal(sections[1].querySelector("h3").textContent, "성도");
  const cellIds = doc.querySelectorAll("[data-pkc-cg-dex-id]").map(cell => Number(cell.dataset.pkcCgDexId));
  assert.deepEqual(cellIds, [1, 25, 150, 152], "원본 VGrid에 마운트되지 않은 150까지 포함해 빈칸 없이 모은다");
  assert.equal(doc.querySelectorAll(".pkc-cg-dex-grid").length, 2);
  assert.equal(doc.querySelector("#dex-regions .dex-cell[data-pkc-dex-filtered]"), null, "기존 흐리게 처리 속성을 쓰지 않는다");

  const cell25 = doc.querySelector('[data-pkc-cg-dex-id="25"]');
  assert.equal(cell25.querySelector("img").src, "assets/pokemon/25.png?i=2012");
  assert.equal(cell25.querySelector(".pkc-cg-dex-num").textContent, "N° 025");
  assert.equal(cell25.querySelector(".pkc-cg-dex-name").textContent, "피카츄");
  assert.equal(cell25.querySelector("[data-pkc-dex-registration]").dataset.pkcDexRegistration, "2");
  assert.ok(cell25.querySelector("[data-pkc-dex-registration]").textContent.includes("이로치 등록"));
  assert.equal(cell25.querySelector("[data-pkc-dex-level]").textContent, "최고 Lv.40");
  const cell150 = doc.querySelector('[data-pkc-cg-dex-id="150"]');
  assert.equal(cell150.querySelector(".pkc-cg-dex-name").textContent, gameName(context, 150));
  assert.equal(cell150.querySelector("[data-pkc-dex-level]").textContent, "최고 Lv.20");

  // Clicking a compact card opens the game's native dex detail for that species.
  cell150.click();
  assert.deepEqual(opened, [150], "원본 .dex-grid 클릭 핸들러(상세 열기)로 연결된다");
  assert.equal(doc.querySelectorAll(".dex-region[data-region='kanto'] .dex-grid .dex-cell").length, 2, "프록시 셀은 정리된다");

  // Filtered region count 0: empty message, no region sections.
  rows = [];
  tick();
  assert.equal(doc.querySelectorAll(".pkc-cg-dex-region").length, 0);
  assert.equal(doc.querySelector("[data-pkc-cg-dex-empty]").textContent, "조건에 맞는 도감 포켓몬이 없습니다.");
  rows = [{id: 25, maxLevel: 40}, {id: 150, maxLevel: 20}, {id: 1, maxLevel: 95}, {id: 152, maxLevel: 50}];
  tick();
  assert.equal(doc.querySelectorAll("[data-pkc-cg-dex-id]").length, 4);

  // Revoking the guide filter restores the original VGrid.
  doc.querySelector("[data-pkc-dex-active] button").click();
  assert.equal(grid.hasAttribute("data-pkc-dex-compact-source"), false);
  assert.equal(doc.querySelector("[data-pkc-dex-compact]").hidden, true);
  assert.equal(doc.querySelectorAll("[data-pkc-cg-dex-id]").length, 0);
  assert.equal(doc.querySelectorAll("#dex-regions .dex-cell").length, 4);
  assert.ok(doc.querySelector("#dex-regions .dex-cell[data-id='25'] [data-pkc-dex-registration]"), "원본 셀 등록 배지는 유지된다");
});

function gameName(context, id) {
  return vm.runInContext(`gameData.dex[${id}].name`, context);
}
