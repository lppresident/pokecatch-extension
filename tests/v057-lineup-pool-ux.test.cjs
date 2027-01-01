// v0.5.7 가상 편성 탐색 풀 UX·Lv.100 회귀 테스트.
// ① 0/6(전체 비움)에서 '이 풀에서 전체 팀 찾기' 버튼으로 팀 탐색 → 진행률 → 초안 반영
// ② 0/6에서 실제 워커(elite-rank-five / elite-rank-five-all)가 고정 자리 없이 6마리 팀을 찾는다
// ③ '내 보유 V · Lv.100' 풀: 빈 자리 탐색·전체 팀 탐색·워커 모두 비대여 개체 rank 5·level 100, 대여 개체는 실제 유지
// ④ '탐색 후보 풀' 라디오가 상단 탐색 옵션으로 이동, 예전 v0.4.118 안내 문구 제거, Safari/Chrome 동기화
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const json = value => JSON.parse(JSON.stringify(value));

const html = read("extension/popup.html");
const css = read("extension/popup.css");
const simWorker = read("extension/simulation-worker.js");
const rankPanel = read("extension/rank-five-panel.js");
const safari = read("downloads/pokecatch-guide-safari.user.js");

const panelModules = [
  "game-data.js", "elite-data.js", "elite-threat.js", "status-data.js", "status-effects.js",
  "recommend.js", "raid-rules-data.js", "expedition-optimizer-data.js", "expedition-data.js",
  "expedition.js", "simulation-data.js", "elite-rules-data.js", "elite-battle.js",
  "elite-growth-data.js", "growth-guide.js", "farm-data.js", "farm-simulation.js",
  "daily-event-data.js", "daily-event-simulation.js", "farm-analysis.js", "expedition-loot.js",
  "tower-data.js", "tower-simulation.js", "dex-species-data.js", "shiny-dex-data.js",
  "shiny-trade-data.js", "shiny-trade-plan.js", "simulation-common.js", "sim-policy.js",
  "sim-settings.js", "friend-lend.js", "elite-projection.js", "rank-five-panel.js",
  "fixed-simulator.js", "simulation-popup.js", "saved-raid.js",
];
const workerImports = [...simWorker.match(/importScripts\(([^)]+)\)/)[1].matchAll(/"([^"]+)"/g)].map(match => match[1]);

function makeNode(tag, id, created) {
  const node = {
    tagName: String(tag || "").toUpperCase(), id: id || "", value: "", hidden: false, disabled: false,
    checked: false, textContent: "", className: "", dataset: {}, selectedIndex: 0, children: [], listeners: {},
    attributes: {}, style: {},
    options: [{value: "", textContent: ""}, {value: "5", textContent: "엘리트 V"}, {value: "6", textContent: "이로치 V"}],
    replaceChildren(...nodes) { this.children = [...nodes]; },
    append(...nodes) { this.children.push(...nodes); },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    removeAttribute(name) { delete this.attributes[name]; if (name === "value") this.value = ""; },
    querySelector: () => null, querySelectorAll: () => [],
    scrollIntoView() {}, focus() {}, replaceWith() {},
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
    click() { for (const fn of this.listeners.click ?? []) fn(); },
    dispatch(type, target = node) { for (const fn of this.listeners[type] ?? []) fn({target}); },
  };
  if (!id && created) created.push(node);
  return node;
}

function panelHarness() {
  const created = [];
  const workers = [];
  const calcResults = [];
  const elements = new Map();
  const getEl = selector => {
    if (!elements.has(selector)) elements.set(selector, makeNode(null, selector, null));
    return elements.get(selector);
  };
  const document = {
    getElementById: id => getEl("#" + id), createElement: tag => makeNode(tag, null, created),
    querySelector: selector => getEl(selector), querySelectorAll: () => [], hidden: false, addEventListener() {},
  };
  const store = {};
  const ctx = vm.createContext({
    console: {...console, error() {}, warn() {}}, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map,
    RegExp, Error, Boolean, structuredClone, document, created, workers, calcResults,
    localStorage: {
      getItem: key => (Object.hasOwn(store, key) ? store[key] : null),
      setItem: (key, value) => { store[key] = String(value); }, removeItem: key => { delete store[key]; },
    },
    performance: {now: () => Date.now()}, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0,
    clearInterval() {}, navigator: {}, URL, $: selector => getEl(selector),
    chrome: {runtime: {getManifest: () => ({version: "0.5.7"})}},
    pokemonIcons: {label: (node, id, text) => { node.textContent = text; return node; }},
  });
  for (const file of panelModules) vm.runInContext(read("extension/" + file), ctx, {filename: file});
  vm.runInContext(`
    var candidates = [], mode = "elite", game = null, observedThreat = null, gameTab = {id: 1, url: "https://pokecatch-online.app/"};
    function message() {}
    function showCompactRecommendation() {}
    function compactRosterMembers() { return []; }
    createSimulationWorker = function() {
      const worker = {index: workers.length, requests: [], terminated: false, onmessage: null, onerror: null,
        postMessage(data) { this.requests.push(data); }, terminate() { this.terminated = true; }};
      workers.push(worker);
      return worker;
    };
    renderLineupCalculation = function(payload) { calcResults.push(payload); };
    bindRankProjectionPanel();
  `, ctx);
  return {ctx, created, workers, calcResults, run: code => vm.runInContext(code, ctx)};
}

function workerHarness() {
  const posted = [];
  const ctx = vm.createContext({
    console: {...console, error() {}, warn() {}}, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map,
    WeakMap, RegExp, Error, Boolean, structuredClone, performance: {now: () => Date.now()},
    self: {postMessage: data => posted.push(data), posted}, importScripts() {},
  });
  for (const file of workerImports) vm.runInContext(read("extension/" + file), ctx, {filename: file});
  vm.runInContext(simWorker, ctx, {filename: "simulation-worker.js"});
  vm.runInContext(`
    function __mon(spec) {
      const id = Number(spec.id);
      const profile = gameData.dex[id];
      const taste = spec.taste ? {h: spec.taste.h, up: {...spec.taste.up}} : null;
      return {id, profile, rosterIndex: spec.rosterIndex, guideUid: spec.guideUid ?? ("uid-" + id + "-" + spec.rosterIndex),
        level: spec.level ?? 100, rank: spec.rank ?? 5, rankKnown: true,
        shiny: Boolean(spec.shiny), shinyBonus: spec.shiny ? (spec.shinyBonus ?? 0.1) : undefined,
        taste, bannedMoves: [], lent: Boolean(spec.lent), lentFrom: null, statMult: 1,
        region: spec.region ?? "kanto", elite: true, captureEligible: true, eliteProjection: true,
        expedition: false, farmEligible: false, eliteLeague: true, eventEligible: false, tower: false,
        away: false, virtual: Boolean(spec.virtual)};
    }
    function __threat() { return makeEliteThreat({mode: "elite", target: 64801, zone: 64801, tier: 5, level: 100, chroma: 2}); }
  `, ctx);
  return {
    posted, ctx, run: code => vm.runInContext(code, ctx),
    runTask(data) {
      posted.length = 0;
      ctx.__taskData = json(data);
      vm.runInContext(`{
        const task = simulationTask({data: __taskData});
        let step = task.next();
        while (!step.done) step = task.next();
      }`, ctx);
      return json(posted[posted.length - 1]);
    },
  };
}

function panelWithMon() {
  const h = panelHarness();
  h.run(`
    function __mon(spec) {
      const id = Number(spec.id);
      return {id, profile: gameData.dex[id], rosterIndex: spec.rosterIndex, guideUid: spec.guideUid ?? ("uid-" + id + "-" + spec.rosterIndex),
        level: spec.level ?? 100, rank: spec.rank ?? 5, rankKnown: true, shiny: Boolean(spec.shiny),
        shinyBonus: spec.shiny ? (spec.shinyBonus ?? 0.1) : undefined, taste: spec.taste ?? null, bannedMoves: [],
        lent: Boolean(spec.lent), statMult: 1, region: spec.region ?? "kanto", elite: true, captureEligible: true,
        eliteProjection: true, virtual: Boolean(spec.virtual)};
    }
    function __ctx() {
      return {mode: "elite", target: 64801, zone: 64801, level: 100, size: 6, legendaryMega: false, worldBoss: false,
        chroma: 2, night: true, opponentTier: 6, opponentStage: 6, stageLabel: "이로치 V", bossName: "메로엣타 (스텝폼)",
        label: "엘리트 · 메로엣타 (스텝폼) · 이로치 V",
        screen: {target: 64801, zone: 64801, level: 100, size: 6, night: true, chroma: 2, mode: "elite"},
        threat: {target: gameData.dex[64801], foeTypes: ["normal", "fighting"], tier: 5, available: [], foeStats: {atk: 128, spa: 77}}};
    }
  `);
  return h;
}

function monsWorker(worker, specs) {
  worker.ctx.__specs = json(specs);
  worker.run("var __made = __specs.map(__mon);");
  return "__made";
}

/* ---------------- ① 0/6 전체 비움에서 전체 팀 탐색 ---------------- */
test("① 0/6(전체 비움)에서 '이 풀에서 전체 팀 찾기' 버튼이 보이고 클릭 시 워커 탐색·진행률·초안 반영까지 동작한다", async () => {
  const h = panelWithMon();
  const state = h.run(`
    (() => {
      candidates = [
        __mon({id: 250, rosterIndex: 0, level: 60, rank: 2}), __mon({id: 130, rosterIndex: 1, level: 55, rank: 2}),
        __mon({id: 103, rosterIndex: 2, level: 50, rank: 1}), __mon({id: 376, rosterIndex: 3, level: 70, rank: 3}),
        __mon({id: 479, rosterIndex: 4, level: 45, rank: 1}), __mon({id: 80, rosterIndex: 5, level: 80, rank: 4}),
      ];
      game = {screen: {mode: "elite"}, growthInventory: {jewels: {}, normalStones: {}, shinyStones: {}, linkedRegion: null},
        ownedDex: [], registeredShinyDex: []};
      lineupState.open = true; lineupState.busy = null; lineupState.searchSource = "owned";
      lineupState.context = __ctx();
      lineupState.slots = [null, null, null, null, null, null];
      lineupState.excluded = [];
      renderLineupEditor();
      const teamBtn = document.getElementById("lineup-team-search");
      const fillBtn = document.getElementById("lineup-fill-search");
      const empty = {teamHidden: teamBtn.hidden, teamText: teamBtn.textContent, fillHidden: fillBtn.hidden,
        summary: document.getElementById("lineup-summary").textContent};
      teamBtn.click();
      const w = workers[workers.length - 1];
      const req = w.requests[0];
      const immediate = {busy: lineupState.busy, status: document.getElementById("lineup-status").textContent,
        progressHidden: document.getElementById("lineup-progress").hidden,
        kind: req.kind, keepRank: req.keepRank, poolSize: req.candidates.length,
        poolLevels: req.candidates.slice(0, 2).map(m => [m.level, m.rank])};
      w.onmessage({data: {searchProgress: {stage: "후보 평가", done: 3, total: 10, fraction: 0.3}}});
      const mid = {status: document.getElementById("lineup-status").textContent,
        value: document.getElementById("lineup-progress").value};
      w.onmessage({data: {result: {scenarios: [{best: {team: [0, 1, 2, 3, 4, 5].map(id => ({id}))}}]}}});
      const after = {busy: lineupState.busy, progressHidden: document.getElementById("lineup-progress").hidden,
        slots: lineupState.slots.map(slot => slot?.base ? {rosterIndex: slot.base.rosterIndex, level: slot.base.level, rank: slot.base.rank} : null),
        status: document.getElementById("lineup-status").textContent,
        teamTextAfter: teamBtn.textContent, teamHiddenAfter: teamBtn.hidden};

      // 전체 도감 V 풀에서도 0/6 이면 전체 팀 찾기(가상 후보)가 실행된다.
      lineupState.slots = [null, null, null, null, null, null];
      lineupState.busy = null; lineupState.searchSource = "all";
      renderLineupEditor();
      const allEmpty = {teamHidden: teamBtn.hidden, teamText: teamBtn.textContent};
      teamBtn.click();
      const w2 = workers[workers.length - 1];
      const req2 = w2.requests[0];
      const allImmediate = {kind: req2.kind, count: req2.candidates.length,
        allVirtual: req2.candidates.every(m => m.virtual === true && m.rosterIndex <= -1000),
        status: document.getElementById("lineup-status").textContent};
      const ids = req2.candidates.slice(0, 6).map(m => m.rosterIndex);
      w2.onmessage({data: {result: {scenarios: [{best: {team: ids.map(id => ({id}))}}]}}});
      const allAfter = {slots: lineupState.slots.map(slot => slot?.base ? {rosterIndex: slot.base.rosterIndex, virtual: Boolean(slot.base.virtual)} : null),
        status: document.getElementById("lineup-status").textContent};

      // 1~5마리에서는 빈 자리 탐색만, 6마리에서는 '팀 다시 찾기'만 보인다.
      lineupState.slots = [null, null, null, null, null, null];
      lineupState.slots[0] = {base: lineupSnapshotFromRoster(candidates[0], 0), override: null, missing: false};
      lineupState.searchSource = "owned"; lineupState.busy = null;
      renderLineupEditor();
      const partial = {teamHidden: teamBtn.hidden, fillHidden: fillBtn.hidden};
      return {empty, immediate, mid, after, allEmpty, allImmediate, allAfter, partial};
    })()
  `);
  assert.equal(state.empty.teamHidden, false, "0/6에서 전체 팀 찾기 버튼이 보여야 한다");
  assert.equal(state.empty.teamText, "이 풀에서 전체 팀 찾기 · 내 보유");
  assert.equal(state.empty.fillHidden, true);
  assert.ok(state.empty.summary.includes("편성 0/6"));
  assert.equal(state.immediate.busy, "search");
  assert.ok(state.immediate.status.includes("내 보유 팀 탐색"), state.immediate.status);
  assert.equal(state.immediate.progressHidden, false);
  assert.equal(state.immediate.kind, "elite-rank-five");
  assert.equal(state.immediate.keepRank, true);
  assert.equal(state.immediate.poolSize, 6);
  assert.ok(!state.mid.status.includes("3/10") && state.mid.status.includes("전체 약 30%"), state.mid.status);
  assert.equal(state.mid.value, 0.3);
  assert.equal(state.after.busy, null);
  assert.equal(state.after.progressHidden, true);
  assert.deepEqual(state.after.slots.map(row => row && row.rosterIndex), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(state.after.slots.map(row => row && row.level), [60, 55, 50, 70, 45, 80]);
  assert.ok(state.after.status.includes("내 보유 탐색 결과를 초안에 불러왔어요"));
  assert.equal(state.after.teamHiddenAfter, false);
  assert.equal(state.after.teamTextAfter, "이 풀에서 팀 다시 찾기 · 내 보유");
  assert.equal(state.allEmpty.teamHidden, false);
  assert.equal(state.allEmpty.teamText, "이 풀에서 전체 팀 찾기 · 전체 도감 V");
  assert.equal(state.allImmediate.kind, "elite-rank-five-all");
  assert.ok(state.allImmediate.count > 100);
  assert.equal(state.allImmediate.allVirtual, true);
  assert.ok(state.allAfter.slots.every(row => row && row.virtual === true && row.rosterIndex <= -1000));
  assert.ok(state.allAfter.status.includes("전체 도감 V 탐색 결과를 초안에 불러왔어요"));
  assert.equal(state.partial.teamHidden, true);
  assert.equal(state.partial.fillHidden, false);
});

/* ---------------- ② 0/6 실제 워커 탐색 ---------------- */
test("② 고정 자리 0개여도 워커 elite-rank-five / elite-rank-five-all 이 6마리 팀을 찾아 반환한다", () => {
  const w = workerHarness();
  monsWorker(w, [
    {id: 250, rosterIndex: 0, level: 100, rank: 5}, {id: 130, rosterIndex: 1, level: 100, rank: 5},
    {id: 103, rosterIndex: 2, level: 100, rank: 5}, {id: 376, rosterIndex: 3, level: 100, rank: 5},
    {id: 479, rosterIndex: 4, level: 100, rank: 5}, {id: 80, rosterIndex: 5, level: 100, rank: 5},
    {id: 6, rosterIndex: 6, level: 100, rank: 5}, {id: 65, rosterIndex: 7, level: 100, rank: 5},
  ]);
  const base = {
    kind: "elite-rank-five", keepRank: true, modeKind: "elite", opponentTier: 6, trials: 30, deep: true,
    threat: null, screen: {target: 64801, zone: 64801, size: 6, level: 100, night: true, tier: 5, chroma: 2},
  };
  w.ctx.__base = json(base);
  w.run("__base.threat = __threat(); __base.candidates = __made; __base.screen.currentTeam = [];");
  const owned = w.runTask(w.run("JSON.parse(JSON.stringify(__base))"));
  assert.equal(owned.error, undefined, owned.message);
  const ownedTeam = owned.result.scenarios[0].best.team;
  assert.equal(ownedTeam.length, 6, "0/6 에서도 6마리 팀: " + JSON.stringify(ownedTeam.map(m => m.id)));
  assert.equal(new Set(ownedTeam.map(m => m.id)).size, 6);
  assert.ok(owned.result.scenarios[0].best.trials > 0);

  // 전체 도감 V 가상 후보에도 고정 자리 없이 6마리 팀을 찾는다.
  monsWorker(w, [250, 130, 103, 376, 479, 80, 6, 65].map((id, i) => ({id, rosterIndex: -(1000 + i), virtual: true, level: 100, rank: 5})));
  w.run("__base.kind = 'elite-rank-five-all'; __base.keepRank = false; __base.candidates = __made; __base.screen.fullDexProjection = true;");
  const all = w.runTask(w.run("JSON.parse(JSON.stringify(__base))"));
  assert.equal(all.error, undefined, all.message);
  const allTeam = all.result.scenarios[0].best.team;
  assert.equal(allTeam.length, 6);
  assert.equal(new Set(allTeam.map(m => m.id)).size, 6);
  assert.ok(allTeam.every(m => m.id <= -1000), "가상 후보 rosterIndex 로 팀이 구성돼야 한다");
});

/* ---------------- ③ 내 보유 V · Lv.100 ---------------- */
test("③ '내 보유 V · Lv.100': 빈 자리 탐색·전체 팀 탐색·워커 모두 비대여 개체는 rank 5·level 100, 대여 개체는 실제 랭크·레벨 유지", async () => {
  const h = panelWithMon();
  const state = h.run(`
    (() => {
      candidates = [
        __mon({id: 250, rosterIndex: 0, level: 42, rank: 2, shiny: true, shinyBonus: 0.12}),
        __mon({id: 130, rosterIndex: 1, level: 77, rank: 3}),
        __mon({id: 80, rosterIndex: 2, level: 55, rank: 1}),
        __mon({id: 103, rosterIndex: 3, level: 60, rank: 2}),
        __mon({id: 376, rosterIndex: 4, level: 65, rank: 2}),
        __mon({id: 479, rosterIndex: 5, level: 50, rank: 1}),
        __mon({id: 6, rosterIndex: 6, level: 80, rank: 4, lent: true, guideUid: "f:f1:m1"}),
      ];
      game = {screen: {mode: "elite"}, growthInventory: {jewels: {}, normalStones: {}, shinyStones: {}, linkedRegion: null},
        ownedDex: [], registeredShinyDex: []};
      lineupState.context = __ctx();
      lineupState.excluded = [];
      simSettings.includeFriendLend = true;
      const ctxLine = {label: lineupSourceLabel("ownedV"), note: lineupPoolNote("ownedV")};
      const fillV = lineupFillPool([], "ownedV").map(entry => ({key: entry.key, level: entry.mon.level, rank: entry.mon.rank,
        shinyBonus: entry.mon.shinyBonus, lent: Boolean(entry.mon.lent)}));
      const fillOwned = lineupFillPool([], "owned").map(entry => ({key: entry.key, level: entry.mon.level, rank: entry.mon.rank}));

      // (a) 빈 자리 조합 탐색 — ownedV 풀이 Lv.100·랭크 V를 가정한다.
      lineupState.open = true; lineupState.busy = null; lineupState.searchSource = "ownedV";
      lineupState.slots = [null, null, null, null, null, null];
      [0, 1, 3, 4, 5].forEach(i => { lineupState.slots[i] = {base: lineupSnapshotFromRoster(candidates[i], i), override: null, missing: false}; });
      lineupState.slots[2] = null;
      renderLineupEditor();
      lineupRunFillSearch();
      const fillWorker = workers[workers.length - 1];
      const fillReq = fillWorker.requests[0];
      const fillPosted = {kind: fillReq.kind, rule: simCandidateRules().includeMega,
        candidates: fillReq.candidates.map(m => ({id: m.id, level: m.level, rank: m.rank})),
        fillMons: fillReq.fillMons.map(m => ({id: m.id, level: m.level, rank: m.rank, lent: Boolean(m.lent)}))};
      lineupStopWorker();

      // (b) 팀 전체 탐색 — ownedV 풀
      lineupStopWorker();
      lineupState.busy = null; lineupState.searchSource = "ownedV";
      lineupState.slots = [null, null, null, null, null, null];
      renderLineupEditor();
      document.getElementById("lineup-team-search").click();
      const w = workers[workers.length - 1];
      const req = w.requests[0];
      const searchPosted = {kind: req.kind, keepRank: req.keepRank,
        progress: document.getElementById("lineup-status").textContent,
        candidates: req.candidates.map(m => ({id: m.id, level: m.level, rank: m.rank, lent: Boolean(m.lent), shinyBonus: m.shinyBonus}))};
      w.onmessage({data: {result: {scenarios: [{best: {team: [0, 1, 2, 3, 4, 5].map(id => ({id}))}}]}}});
      const searchDone = {status: document.getElementById("lineup-status").textContent,
        slots: lineupState.slots.map(slot => slot?.base ? {id: slot.base.id, level: slot.base.level, rank: slot.base.rank, lent: Boolean(slot.base.lent)} : null)};

      // (c) 내 보유(실제) 풀은 그대로 실제 랭크·레벨을 쓴다.
      lineupState.busy = null; lineupState.searchSource = "owned";
      lineupState.slots = [null, null, null, null, null, null];
      renderLineupEditor();
      document.getElementById("lineup-team-search").click();
      const w2 = workers[workers.length - 1];
      const req2 = w2.requests[0];
      const ownedPosted = {kind: req2.kind, keepRank: req2.keepRank,
        candidates: req2.candidates.map(m => ({id: m.id, level: m.level, rank: m.rank}))};
      lineupStopWorker();
      return {ctxLine, fillV, fillOwned, fillPosted, searchPosted, searchDone, ownedPosted};
    })()
  `);
  assert.equal(state.ctxLine.label, "내 보유 V · Lv.100");
  assert.ok(state.ctxLine.note.includes("Lv.100") && state.ctxLine.note.includes("랭크 V"));
  assert.ok(state.ctxLine.note.includes("대여 개체는 실제 랭크·레벨"));
  const vOwn = state.fillV.find(row => row.key === "uid-250-0");
  const vLent = state.fillV.find(row => row.key === "f:f1:m1");
  assert.equal(vOwn.level, 100, "빈 자리 탐색 ownedV: 비대여 개체 Lv.100 가정");
  assert.equal(vOwn.rank, 5);
  assert.equal(vOwn.shinyBonus, 0.12, "이로치 보너스는 그대로");
  assert.equal(vLent.level, 80, "대여 개체는 실제 레벨 유지");
  assert.equal(vLent.rank, 4, "대여 개체는 실제 랭크 유지");
  const oOwn = state.fillOwned.find(row => row.key === "uid-250-0");
  assert.equal(oOwn.level, 42, "내 보유(실제) 풀은 실제 레벨 유지");
  assert.equal(oOwn.rank, 2);
  // 빈 자리 탐색 요청: fillMons 의 내 개체는 Lv.100·랭크 V, 대여는 실제
  const fillOwn = state.fillPosted.fillMons.find(m => m.id === 80);
  const fillLent = state.fillPosted.fillMons.find(m => m.id === 6);
  assert.ok(fillOwn, "빈 자리 후보에 비대여 개체 80 이 있어야 한다: " + JSON.stringify(state.fillPosted.fillMons));
  assert.equal(state.fillPosted.kind, "lineup-fill");
  assert.equal(fillOwn.level, 100);
  assert.equal(fillOwn.rank, 5);
  assert.equal(fillLent.level, 80);
  assert.equal(fillLent.rank, 4);
  // 고정 자리(슬롯)는 사용자가 정한 실제 스냅샷 그대로
  assert.equal(state.fillPosted.candidates[0].level, 42);
  // 팀 전체 탐색 요청: ownedV 후보 모두 Lv.100·랭크 V (대여 제외)
  assert.equal(state.searchPosted.kind, "elite-rank-five");
  assert.equal(state.searchPosted.keepRank, false);
  assert.ok(state.searchPosted.progress.includes("Lv.100"), state.searchPosted.progress);
  for (const row of state.searchPosted.candidates.filter(row => !row.lent)) {
    assert.equal(row.level, 100, "ownedV 팀 탐색 후보 Lv.100: " + JSON.stringify(row));
    assert.equal(row.rank, 5);
  }
  const lentCand = state.searchPosted.candidates.find(row => row.lent);
  assert.equal(lentCand.level, 80);
  assert.equal(lentCand.rank, 4);
  assert.ok(state.searchDone.status.includes("Lv.100·랭크 V"), state.searchDone.status);
  const doneOwn = state.searchDone.slots.find(row => row && row.id === 250);
  assert.ok(doneOwn, "debug: " + JSON.stringify(state.searchPosted.candidates.map(c => [c.id, c.level, c.rank, c.lent])) + " | " + JSON.stringify(state.searchDone.slots) + " | " + state.searchDone.status);
  assert.equal(doneOwn.level, 100);
  assert.equal(doneOwn.rank, 5);
  // 내 보유(실제) 팀 탐색은 실제 레벨·랭크 + keepRank true
  assert.equal(state.ownedPosted.kind, "elite-rank-five");
  assert.equal(state.ownedPosted.keepRank, true);
  assert.ok(state.ownedPosted.candidates.filter(row => row.id !== 6).every(row => row.level !== 100 || row.id === 376));
  assert.equal(state.ownedPosted.candidates.find(row => row.id === 250).level, 42);
});

test("③ 워커 계약: keepRank=false(내 보유 V)는 비대여 개체를 Lv.100·랭크 V로, 대여 개체·keepRank=true·전체 도감 V 는 규칙대로 둔다", () => {
  const w = workerHarness();
  monsWorker(w, [
    {id: 3, rosterIndex: 0, level: 42, rank: 2},
    {id: 25, rosterIndex: 1, level: 80, rank: 4, lent: true, shiny: true, shinyBonus: 0.2},
  ]);
  const base = {
    kind: "elite-rank-five", modeKind: "elite", trials: 20, deep: false,
    threat: null, screen: {target: 150, zone: 150, size: 6, level: 100, tier: 5, chroma: null, encounter: "zone", region: "kanto"},
    opponentTier: 5,
  };
  w.ctx.__base = json(base);
  w.run("__base.threat = __threat(); __base.candidates = __made;");
  // ownedV (keepRank:false) → 비대여 Lv.100·랭크 V, 대여 실제 유지
  w.run("__base.keepRank = false;");
  const ownedV = w.runTask(w.run("JSON.parse(JSON.stringify(__base))"));
  assert.ok(ownedV.result, JSON.stringify(ownedV).slice(0, 160));
  const vOwn = ownedV.result.members.find(mon => mon.id === 3);
  const vLent = ownedV.result.members.find(mon => mon.id === 25);
  assert.equal(vOwn.level, 100, "워커 ownedV: 비대여 개체 Lv.100");
  assert.equal(vOwn.rank, 5, "워커 ownedV: 비대여 개체 랭크 V");
  assert.equal(vLent.level, 80, "워커 ownedV: 대여 개체 실제 레벨 유지");
  assert.equal(vLent.rank, 4, "워커 ownedV: 대여 개체 실제 랭크 유지");
  assert.equal(vLent.shinyBonus, 0.2);
  // owned (keepRank:true) → 실제 레벨·랭크 유지
  w.run("__base.keepRank = true;");
  const owned = w.runTask(w.run("JSON.parse(JSON.stringify(__base))"));
  const oOwn = owned.result.members.find(mon => mon.id === 3);
  assert.equal(oOwn.level, 42, "keepRank=true 는 실제 레벨 유지");
  assert.equal(oOwn.rank, 2, "keepRank=true 는 실제 랭크 유지");
  // 전체 도감 V → Lv.100
  monsWorker(w, [{id: 3, rosterIndex: -1000, virtual: true, level: 42, rank: 2}, {id: 25, rosterIndex: -1001, virtual: true, level: 42, rank: 2}]);
  w.run("__base.kind = 'elite-rank-five-all'; __base.keepRank = false; __base.candidates = __made; __base.screen.fullDexProjection = true;");
  const all = w.runTask(w.run("JSON.parse(JSON.stringify(__base))"));
  assert.ok(all.result, JSON.stringify(all).slice(0, 160));
  assert.ok(all.result.members.every(mon => mon.level === 100), "전체 도감 V 는 Lv.100");
});

/* ---------------- ④ UI 구조·문구·안내 제거·Safari 동기화 ---------------- */
test("④ 후보 풀 라디오는 상단 탐색 옵션 안으로 이동, '내 보유 V · Lv.100' 표기, 예전 v0.4.118 안내 제거", () => {
  const findMenu = html.indexOf('id="lineup-find-menu"');
  const pool = html.indexOf('id="lineup-pool"');
  const slots = html.indexOf('id="lineup-slots"');
  const actions = html.indexOf('class="lineup-actions"');
  assert.ok(findMenu > 0 && pool > findMenu && pool < slots && slots < actions,
    "후보 풀 라디오는 탐색 옵션(details) 안, 슬롯 위에 있어야 한다");
  // 하단 액션 영역에는 라디오가 없다.
  const lower = html.slice(html.indexOf('id="lineup-error"'), html.indexOf('id="lineup-results"'));
  assert.ok(!lower.includes("lineup-pool-") && !lower.includes("lineup-search-pool"));
  for (const needle of ["id=\"lineup-pool-owned\"", "id=\"lineup-pool-ownedV\"", "id=\"lineup-pool-all\"",
    "내 보유 V · Lv.100", "전체 도감 V · Lv.100 (미보유 포함)", "탐색 옵션 · 후보 풀 · 가정"]) {
    assert.ok(html.includes(needle), "popup.html missing: " + needle);
  }
  assert.ok(!html.includes("레벨 유지"), "popup.html 에 '레벨 유지' 문구가 남으면 안 된다");
  assert.ok(!rankPanel.includes("레벨 유지"), "rank-five-panel.js 에 '레벨 유지' 문구가 남으면 안 된다");
  assert.ok(!rankPanel.includes("예전 v0.4.118 가상 편성 초안"), "v0.4.118 안내 문구 제거");
  assert.ok(rankPanel.includes("이 풀에서 전체 팀 찾기"), "0/6 전체 팀 찾기 라벨");
  assert.ok(rankPanel.includes("이 풀에서 팀 다시 찾기"), "6/6 팀 다시 찾기 라벨");
  assert.ok(rankPanel.includes("내 보유 V · Lv.100"));
  // CSS: 탐색 옵션 안에서 여백만 줄인 .lineup-pool
  assert.ok(css.includes(".lineup-pool { display: grid; gap: 4px; margin: 2px 0;"));
  // Safari 유저스크립트 동기화(마크업·CSS·패널·워커)
  assert.ok(safari.includes(rankPanel), "Safari rank-five-panel.js 사본이 최신 소스와 다르다");
  assert.ok(safari.includes("내 보유 V · Lv.100"));
  assert.ok(!safari.includes("레벨 유지"), "Safari 사본에 '레벨 유지' 문구가 남으면 안 된다");
  assert.ok(!safari.includes("예전 v0.4.118 가상 편성 초안"));
  assert.ok(safari.includes("이 풀에서 전체 팀 찾기"));
  assert.ok(safari.includes("if (keepRank || mon.lent) return mon;"), "Safari 워커 사본 동기화");
  assert.ok(safari.includes(".lineup-pool { display: grid; gap: 4px; margin: 2px 0;"), "Safari CSS 사본 동기화");
  // Safari 마크업은 JSON 문자열이므로 순서를 디코드해서 확인한다.
  const litStart = safari.indexOf("mountSafariGuide({markup: ") + "mountSafariGuide({markup: ".length;
  let litEnd = litStart + 1;
  while (litEnd < safari.length && safari[litEnd] !== '"') litEnd += safari[litEnd] === '\\' ? 2 : 1;
  const dec = JSON.parse(safari.slice(litStart, litEnd + 1));
  assert.ok(dec.indexOf('id="lineup-find-menu"') < dec.indexOf('id="lineup-pool"') && dec.indexOf('id="lineup-pool"') < dec.indexOf('id="lineup-slots"'));
});

test("④ 예전 v0.4.118 초안 복원은 동작하지만 하단 안내 문구는 표시되지 않는다", () => {
  const h = panelWithMon();
  const out = h.run(`
    (() => {
      const c = __mon({id: 250, rosterIndex: 0, level: 100, rank: 5});
      candidates = [c];
      game = {screen: {mode: "elite", target: 64801, zone: 64801, level: 100, size: 6, night: true, chroma: 2, tier: 5,
        selected: [], selectedCount: 0, region: "kanto"}, registeredShinyDex: [], growthInventory: null, ownedDex: []};
      observedThreat = makeEliteThreat(game.screen);
      rankLegacyDraft = [{id: 250, rank: 5, shiny: false, taste: null}, null, null, null, null, null];
      lineupState.open = false; lineupState.slots = [null, null, null, null, null, null]; lineupState.busy = null;
      lineupOpenBlank();
      const status = document.getElementById("lineup-status").textContent;
      return {open: lineupState.open, note: lineupState.legacyNote, status,
        restored: lineupState.slots.filter(slot => slot?.base).length};
    })()
  `);
  assert.equal(out.open, true);
  assert.equal(out.restored, 1, "초안 복원 기능 자체는 유지");
  assert.equal(out.note, "", "v0.4.118 안내 문구를 넣지 않는다");
  assert.ok(!out.status.includes("v0.4.118"), "하단 상태에 v0.4.118 문구가 뜨면 안 된다: " + out.status);
});

test("가상 편성에서 전원 V·공격형 포록·슬롯 비우기·원본 복원을 실행한다", () => {
  const h = panelWithMon();
  const out = h.run(`(() => {
    const physical = __mon({id:214, rosterIndex:1, rank:2});
    const special = __mon({id:80, rosterIndex:2, rank:3});
    const lent = __mon({id:25, rosterIndex:3, rank:1, lent:true});
    openLineupEditor({context:__ctx(), roster:[physical,special,lent], team:[{id:1},{id:2},{id:3}]});
    rankNode("lineup-all-v").click();
    rankNode("lineup-offensive-taste").click();
    const edited = lineupEffectiveMembers().map(mon => [mon.rank, mon.taste?.up.atk, mon.taste?.up.spa, mon.taste?.h]);
    rankNode("lineup-clear-slots").click();
    const empty = lineupEffectiveMembers().length;
    rankNode("lineup-restore").click();
    return {edited, empty, restored:lineupEffectiveMembers().map(mon=>[mon.rank,mon.taste])};
  })()`);
  assert.deepEqual(json(out), {edited:[[5,25,0,"spa"],[5,0,25,"atk"],[1,null,null,null]],empty:0,restored:[[2,null],[3,null],[1,null]]});
});

test("전체 도감 탐색 중 가정을 변경하면 기존 워커 결과가 편성을 덮어쓰지 않는다", () => {
  const h = panelWithMon();
  const out = h.run(`(() => {
    openLineupEditor({context:__ctx(),source:"blank"});
    lineupStartSearch("all");
    const worker = workers[0];
    const mon = worker.requests[0].candidates[0];
    const toggle = rankNode("lineup-all-shiny");
    toggle.checked = true;
    toggle.dispatch("change");
    worker.onmessage({data:{result:{scenarios:[{best:{team:[{id:mon.rosterIndex}]}}]}}});
    return {terminated:worker.terminated, slots:lineupEffectiveMembers().length};
  })()`);
  assert.deepEqual(json(out), {terminated:true, slots:0});
});

test("메가진화 후보는 보정된 원본과 같은 레벨·랭크를 쓰며 고정 개체를 다시 평가하지 않는다", () => {
  const w = workerHarness();
  w.ctx.__meta = {};
  const data = w.run(`(() => {
    const slow = __mon({id:80, rosterIndex:80, level:64, rank:1, shiny:true});
    const other = __mon({id:130, rosterIndex:130});
    const config = {threat:__threat(), opponentTier:6, trials:100, deep:false,
      screen:{target:64801,zone:64801,size:6,level:100,night:true,chroma:2,
      formCandidates:[slow],megaInventory:{shinyStones:{slowbronite:1},owned:[]}}};
    const makeForms = raidFormEntries;
    raidFormEntries = (pool, inventory, makeEntry) => {
      const forms = makeForms(pool, inventory, makeEntry);
      __meta.forms = forms.map(({mon}) => [mon.id,mon.level,mon.rank,mon.rosterIndex]);
      return forms;
    };
    return {whole:{...config,kind:"elite-rank-five",candidates:[slow,other],keepRank:false},
      fill:{...config,kind:"lineup-fill",modeKind:"elite",candidates:[{...slow,rosterIndex:-1}],fillMons:[other]}};
  })()`);
  assert.equal(w.runTask(data.whole).error, undefined);
  assert.deepEqual(json(w.ctx.__meta.forms), [[70801,100,5,80]]);
  assert.equal(w.runTask(data.fill).error, undefined);
  assert.deepEqual(json(w.ctx.__meta.forms), []);
});

test("같은 개체는 제외하되 별도 개체의 합법적인 메가진화 폼은 비교할 수 있다", () => {
  const h = panelWithMon();
  const rows = h.run(`(() => {
    const fixed = __mon({id:80, rosterIndex:1, rank:5});
    const other = __mon({id:80, rosterIndex:2, rank:1, level:75});
    game = {growthInventory:{normalStones:{slowbronite:1}}, ownedDex:[]};
    candidates = [fixed, other];
    lineupState.context = __ctx();
    return lineupFillPool([fixed],"ownedV").map(({mon}) => [mon.rosterIndex,mon.level,mon.rank]);
  })()`);
  assert.deepEqual(json(rows), [[2,100,5]]);
});
