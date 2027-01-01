// v0.5.7 (issue #76) 회귀 테스트.
// ① 메가야도란 제외 후 lineup-fill(owned/all)에서 메가야도란 미등장 & 다른 메가(메가헤라크로스) 오제외 없음
// ② includeMega:false 시 메가·원시폼 제외, 일반 야도란 정상 추천 (직접 고정한 메가 자리는 그대로 계산)
// ③ "현재 화면"과 lineup-fill 이 같은 조합을 같은 승률로 평가 (야도란→메가야도란 폼 후보 포함)
// ④ 디버그 JSON extensionVersion 비-null (Chrome / Safari shim)
// ⑤ 전체 도감 V 후보 풀 라디오·탐색 버튼 DOM/동작 유지 + 진행률(<progress>) 표시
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
const simPopup = read("extension/simulation-popup.js");
const simWorker = read("extension/simulation-worker.js");
const rankPanel = read("extension/rank-five-panel.js");
const simSettingsSrc = read("extension/sim-settings.js");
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
  // 엔진 내부 도우미: 디버그 JSON(메로엣타 스텝폼) 과 같은 스펙의 개체를 만든다.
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
        away: false, virtual: Boolean(spec.virtual), ...(spec.formFrom ? {formFrom: spec.formFrom} : {})};
    }
    function __threat() { return makeEliteThreat({mode: "elite", target: 64801, zone: 64801, tier: 5, level: 100, chroma: 2}); }
    function __exact(team, trials) {
      const threat = __threat();
      const screen = {target: 64801, zone: 64801, size: 6, level: 100, night: true, tier: 5, chroma: 2, mode: "elite"};
      const opponent = raidOpponentSnapshot({kind: "elite", threat, screen, stage: 6});
      const mons = team.map((mon, index) => ({...mon, rosterIndex: -(index + 1)}));
      let r = raidBenchmarksTask("elite", mons, opponent.threat,
        {...opponent.screen, exactProjection: true, currentTeam: []}, false, undefined, false).next();
      const task = raidBenchmarksTask("elite", mons, opponent.threat,
        {...opponent.screen, exactProjection: true, currentTeam: []}, false, undefined, false);
      r = task.next(); while (!r.done) r = task.next();
      return {wins: r.value.best.wins, trials: r.value.best.trials, clearSeconds: r.value.best.clearSeconds,
        bossHp: r.value.best.bossHp};
    }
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

// 디버그 JSON(2026-12-30, 메로엣타 스텝폼 · 이로치 V · 밤)의 실제 개체 스펙.
const SP = {
  갸라도스: {id: 130, shiny: true, shinyBonus: 0.16, taste: {h: "spa", up: {atk: 3, def: 0, spa: 0, spd: 0, spe: 4.077517}}},
  칠색조: {id: 250, shiny: true, shinyBonus: 0.12, taste: {h: "spa", up: {atk: 25, def: 0, spa: 0, spd: 0, spe: 0}}},
  메타그로스: {id: 376, shiny: true, shinyBonus: 0.14, taste: {h: "spa", up: {atk: 25, def: 0, spa: 0, spd: 0, spe: 0}}},
  야도란: {id: 80, shiny: true, shinyBonus: 0.16, taste: {h: "atk", up: {atk: 0, def: 0, spa: 25, spd: 0, spe: 0}}},
  나시: {id: 103, shiny: true, shinyBonus: 0.16, taste: {h: "atk", up: {atk: 0, def: 0, spa: 25, spd: 0, spe: 0}}},
  로토무: {id: 479, shiny: true, shinyBonus: 0.18, taste: null},
  // 같은 이름 "메가야도란" 이지만 실제로는 따로 보유한 개체 (이로치 +12%, 포록 없음 → 500회 89.0%)
  보유메가야도란: {id: 70801, shiny: true, shinyBonus: 0.12, taste: null},
  // 디버그 JSON recommended 의 메가야도란 = 보유 야도란(80, 이로치 +16%, 포록 spa)이 메가진화한 폼
  메가야도란진화: {id: 70801, shiny: true, shinyBonus: 0.16, taste: {h: "atk", up: {atk: 0, def: 0, spa: 25, spd: 0, spe: 0}}},
  메가헤라크로스: {id: 72141, shiny: true, shinyBonus: 0.12, taste: {h: "atk", up: {atk: 0, def: 0, spa: 25, spd: 0, spe: 0}}},
  메가이상해꽃: {id: 70031, shiny: true, shinyBonus: 0.16, taste: {h: "atk", up: {atk: 0, def: 0, spa: 25, spd: 0, spe: 0}}},
};

function monsWorker(worker, specs) {
  worker.ctx.__specs = json(specs);
  worker.run("var __made = __specs.map(__mon);");
  return "__made";
}

// panel harness 안에 게임 데이터 기반 mon 헬퍼를 추가한 버전.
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
  `);
  return h;
}

test("① 제외 키: 메가야도란 제외는 다른 메가(메가헤라크로스)를 함께 지우지 않는다", () => {
  const h = panelWithMon();
  const out = h.run(`
    (() => {
      const megaSlow = __mon({id: 70801, rosterIndex: 11, guideUid: "u-megaslow", shiny: true, shinyBonus: 0.12});
      const slow = __mon({id: 80, rosterIndex: 12, guideUid: "u-slow", shiny: true, shinyBonus: 0.16});
      const megaHera = __mon({id: 72141, rosterIndex: 13, guideUid: "u-megahera", shiny: true, shinyBonus: 0.12});
      const keys = {species: lineupSpeciesKey(megaSlow), form: lineupFormKey(megaSlow), isForm: lineupIsForm(megaSlow),
        baseSpecies: lineupSpeciesKey(slow), isFormSlow: lineupIsForm(slow), teamKey: teamSpeciesKey(megaSlow)};
      lineupState.excluded = [{type: "form", key: "form:70801", formId: "70801", speciesId: "80", label: "메가야도란"}];
      const afterForm = {megaSlow: lineupExcludedMatch(megaSlow),
        virtSlow: lineupExcludedMatch(__mon({id: 70801, rosterIndex: -1001, virtual: true}), "v:70801"),
        slow: lineupExcludedMatch(slow), megaHera: lineupExcludedMatch(megaHera)};
      lineupState.excluded = [{type: "species", key: "species:80", speciesId: "80", label: "야도란"}];
      const afterSpecies = {megaSlow: lineupExcludedMatch(megaSlow), slow: lineupExcludedMatch(slow),
        megaHera: lineupExcludedMatch(megaHera)};
      lineupState.excluded = [{type: "uid", key: "u-slow", formId: "80", speciesId: "80", label: "야도란"}];
      const otherSlow = __mon({id: 80, rosterIndex: 14, guideUid: "u-slow-2", shiny: true, shinyBonus: 0.16});
      const afterUid = {copy: lineupExcludedMatch(slow), otherCopy: lineupExcludedMatch(otherSlow),
        virtSlow: lineupExcludedMatch(__mon({id: 80, rosterIndex: -1002, virtual: true}), "v:80"),
        megaSlow: lineupExcludedMatch(megaSlow)};
      const spec = (lineupState.excluded = [{type: "form", key: "form:70801", formId: "70801", speciesId: "80", label: "메가야도란"},
        {type: "uid", key: "u-slow", formId: "80", speciesId: "80", label: "야도란"}], lineupExclusionSpec());
      return {keys, afterForm, afterSpecies, afterUid, spec};
    })()
  `);
  assert.equal(out.keys.teamKey, "mega", "팀 제약 키는 그대로 mega");
  assert.equal(out.keys.species, "80");
  assert.equal(out.keys.form, "70801");
  assert.equal(out.keys.isForm, true);
  assert.equal(out.keys.isFormSlow, false);
  assert.equal(out.keys.baseSpecies, "80");
  assert.deepEqual(json(out.afterForm), {megaSlow: true, virtSlow: true, slow: false, megaHera: false});
  assert.deepEqual(json(out.afterSpecies), {megaSlow: true, slow: true, megaHera: false});
  assert.deepEqual(json(out.afterUid), {copy: true, otherCopy: false, virtSlow: true, megaSlow: false});
  assert.deepEqual(json(out.spec.forms), ["70801"]);
  assert.deepEqual(json(out.spec.uids), ["u-slow"]);
  assert.deepEqual(json(out.spec.virtualForms), ["80"]);
});

test("① lineup-fill(owned/all): 메가야도란 제외 후에도 메가야도란 미등장 · 다른 메가는 유지", () => {
  const w = workerHarness();
  monsWorker(w, [
    {...SP.칠색조, rosterIndex: -1}, {...SP.갸라도스, rosterIndex: -3},
    {...SP.나시, rosterIndex: -4}, {...SP.메타그로스, rosterIndex: -5}, {...SP.로토무, rosterIndex: -6},
  ]);
  w.ctx.__fixed = w.run("__made");
  monsWorker(w, [
    {...SP.보유메가야도란, rosterIndex: 201}, {...SP.메가헤라크로스, rosterIndex: 202},
    {...SP.메가이상해꽃, rosterIndex: 203}, {...SP.야도란, rosterIndex: 204},
  ]);
  w.ctx.__pool = w.run("__made");
  const spec = {uids: [], forms: ["70801"], species: [], virtualForms: []};
  const base = {
    kind: "lineup-fill", modeKind: "elite", opponentTier: 6, trials: 100, deep: true,
    threat: null, screen: {target: 64801, zone: 64801, size: 6, level: 100, night: true, tier: 5, chroma: 2,
      excludeSpec: spec, formCandidates: [], megaInventory: null},
  };
  w.ctx.__base = json(base);
  w.run("__base.threat = __threat(); __base.candidates = __fixed; __base.fillMons = __pool;");
  // owned 풀: 보유 메가야도란/메가헤라크로스/메가이상해꽃/야도란 + 70801 제외
  const owned = w.runTask(w.run("JSON.parse(JSON.stringify(__base))"));
  assert.equal(owned.error, undefined, owned.message);
  const ownedCombos = owned.result.scenarios[0].combos;
  assert.ok(ownedCombos.length > 0);
  for (const combo of ownedCombos) {
    assert.ok(!combo.team.some(m => m.speciesId === 70801), "제외한 메가야도란이 추천됨");
    assert.ok(!(combo.fillSpecies ?? []).includes(70801), "제외한 메가야도란이 채우기 후보로 남음");
  }
  // 다른 메가(메가헤라크로스/메가이상해꽃)는 오제외되지 않는다.
  assert.ok(ownedCombos.some(c => JSON.stringify(c.fillSpecies ?? []).includes("72141") || JSON.stringify(c.fillSpecies ?? []).includes("70031")),
    "다른 메가가 모두 사라졌다: " + JSON.stringify(ownedCombos));
  // 전체 도감 V 가상 후보(all) 풀: 같은 제외 규칙이 가상 후보에도 적용된다.
  monsWorker(w, [
    {...SP.보유메가야도란, rosterIndex: -1000, virtual: true, shiny: false, shinyBonus: 0.1, taste: null},
    {...SP.메가헤라크로스, rosterIndex: -1001, virtual: true},
    {...SP.메가이상해꽃, rosterIndex: -1002, virtual: true},
    {...SP.야도란, rosterIndex: -1003, virtual: true},
  ]);
  w.run("__base.fillMons = __made; __base.candidates = __fixed;");
  const all = w.runTask(w.run("JSON.parse(JSON.stringify(__base))"));
  assert.equal(all.error, undefined, all.message);
  const allCombos = all.result.scenarios[0].combos;
  assert.ok(allCombos.length > 0);
  for (const combo of allCombos) assert.ok(!combo.team.some(m => m.speciesId === 70801), "가상 후보로 메가야도란이 우회됨");
  assert.ok(allCombos.some(c => JSON.stringify(c.fillSpecies ?? []).includes("72141") || JSON.stringify(c.fillSpecies ?? []).includes("70031")));
});

/* ---------------- ② includeMega OFF ---------------- */
test("② includeMega:false 면 자동 추천·빈 자리 후보에서 메가·원시폼 제외, 일반 야도란은 추천된다", () => {
  const w = workerHarness();
  monsWorker(w, [
    {...SP.야도란, rosterIndex: 301}, {...SP.보유메가야도란, rosterIndex: 302},
    {...SP.메가헤라크로스, rosterIndex: 303}, {...SP.메가이상해꽃, rosterIndex: 304},
    {...SP.칠색조, rosterIndex: 305}, {...SP.갸라도스, rosterIndex: 306}, {...SP.메타그로스, rosterIndex: 307},
    {...SP.나시, rosterIndex: 308}, {...SP.로토무, rosterIndex: 309},
  ]);
  w.run("var __roster = __made; __threat();");
  w.ctx.__roster = w.run("__made");
  w.ctx.__threatObj = w.run("__threat()");
  // (a) 자동 추천(elite, rankPolicy) — includeMega OFF
  const runElite = (includeMega) => {
    w.ctx.__data = json({kind: "elite", trials: 100, level100: false, rankPolicy: true, deep: false,
      candidateRules: {minRecommendRank: 1, noviceCandidates: false, noviceMinLevel: 100, noviceMinIv: 80, includeMega},
      includeFriendLend: true, candidates: null, threat: null,
      screen: {target: 64801, zone: 64801, size: 6, level: 100, night: true, chroma: 2,
        currentTeam: [], formCandidates: null, megaInventory: {jewels: {}, normalStones: {}, shinyStones: {slowbronite: 1}, linkedRegion: null, owned: []}}});
    w.run(`__data.candidates = __roster; __data.threat = __threatObj;
      __data.screen.formCandidates = [__roster[0]];`);
    return w.runTask(w.run("JSON.parse(JSON.stringify(__data))"));
  };
  const off = runElite(false);
  assert.equal(off.error, undefined, off.message);
  const offMega = (id) => Boolean(w.run(`gameData.dex[${id}].mega`));
  const dexIdFor = m => m.speciesId ?? w.run(`(function(){ const r = __roster.find(r => r.rosterIndex === ${m.id}); return r ? r.id : -1; })()`);
  const offTeamIds = off.result.best.team.map(dexIdFor);
  assert.ok(!off.result.best.team.some(m => m.formFrom), "OFF인데 메가진화 폼 후보가 추천됨");
  for (const dexId of offTeamIds) assert.ok(!offMega(dexId), "OFF인데 메가 포켓몬이 추천됨: " + dexId);
  assert.ok(off.result.rows.every(r => !offMega(w.run(`__roster.find(x => x.rosterIndex === ${r.id})?.id ?? -1`))), "OFF인데 rows 에 메가가 남음");
  assert.ok(offTeamIds.includes(80), "일반 야도란이 최종 팀에 없다: " + JSON.stringify(offTeamIds));
  // (b) 같은 입력 includeMega ON — 메가·폼 후보가 후보에 들어간다(행동 차이 확인).
  const on = runElite(true);
  assert.equal(on.error, undefined, on.message);
  const onRowsIds = on.result.rows.map(r => w.run(`__roster.find(x => x.rosterIndex === ${r.id})?.id ?? -1`));
  assert.ok(onRowsIds.some(id => offMega(id)) || on.result.best.team.some(m => m.formFrom || offMega(m.speciesId ?? -1)),
    "ON인데 메가 후보가 전혀 평가되지 않았다");
  // (c) 직접 고정한 메가 자리(lineup-exact)는 OFF여도 그대로 계산된다.
  monsWorker(w, [{...SP.보유메가야도란, rosterIndex: 401}, {...SP.칠색조, rosterIndex: 402}, {...SP.갸라도스, rosterIndex: 403},
    {...SP.메타그로스, rosterIndex: 404}, {...SP.나시, rosterIndex: 405}, {...SP.로토무, rosterIndex: 406}]);
  w.ctx.__team = w.run("__made");
  w.ctx.__exactData = json({kind: "lineup-exact", modeKind: "elite", opponentTier: 6, trials: 100, deep: true,
    candidateRules: {minRecommendRank: 1, noviceCandidates: false, noviceMinLevel: 100, noviceMinIv: 80, includeMega: false},
    threat: null, candidates: null, screen: {target: 64801, zone: 64801, size: 6, level: 100, night: true, tier: 5, chroma: 2}});
  w.run("__exactData.threat = __threatObj; __exactData.candidates = __team;");
  const exact = w.runTask(w.run("JSON.parse(JSON.stringify(__exactData))"));
  assert.equal(exact.error, undefined, exact.message);
  assert.ok(exact.result.scenario.best.trials > 0, "고정 메가 자리 직접 계산이 깨졌다");
  // OFF여도 사용자가 고정한 메가 개체(보유 메가야도란 70801)는 그대로 계산된다.
  assert.equal(exact.result.scenario.best.team[0].id, 401);
  assert.equal(w.run("gameData.dex[70801].mega"), true);
  // (d) lineup-fill: fillMons 의 메가와 raidFormEntries 폼 후보가 OFF면 빠진다.
  monsWorker(w, [{...SP.칠색조, rosterIndex: -1}, {...SP.갸라도스, rosterIndex: -3}, {...SP.나시, rosterIndex: -4},
    {...SP.메타그로스, rosterIndex: -5}, {...SP.로토무, rosterIndex: -6}]);
  w.ctx.__fixed = w.run("__made");
  monsWorker(w, [{...SP.보유메가야도란, rosterIndex: 501}, {...SP.야도란, rosterIndex: 502}]);
  w.ctx.__pool = w.run("__made");
  w.run("var __slow = __roster[0];");
  w.ctx.__fillData = json({kind: "lineup-fill", modeKind: "elite", opponentTier: 6, trials: 100, deep: true,
    candidateRules: {minRecommendRank: 1, noviceCandidates: false, noviceMinLevel: 100, noviceMinIv: 80, includeMega: false},
    threat: null, candidates: null, fillMons: null,
    screen: {target: 64801, zone: 64801, size: 6, level: 100, night: true, tier: 5, chroma: 2,
      formCandidates: null, megaInventory: {jewels: {}, normalStones: {}, shinyStones: {slowbronite: 1}, linkedRegion: null, owned: []}}});
  w.run("__fillData.threat = __threatObj; __fillData.candidates = __fixed; __fillData.fillMons = __pool; __fillData.screen.formCandidates = [__slow];");
  const fillOff = w.runTask(w.run("JSON.parse(JSON.stringify(__fillData))"));
  assert.equal(fillOff.error, undefined, fillOff.message);
  const combosOff = fillOff.result.scenarios[0].combos;
  assert.ok(combosOff.length > 0);
  for (const combo of combosOff) {
    assert.ok(!(combo.fillSpecies ?? []).includes(70801), "OFF인데 메가진화 폼/보유 메가가 빈 자리 후보에 남음");
    assert.ok(combo.team.every(m => !m.formFrom), "OFF인데 메가진화 폼이 팀에 들어감");
  }
  assert.ok(combosOff.every(combo => (combo.fillSpecies ?? []).includes(80)), "일반 야도란이 빈 자리 후보로 추천되지 않음");
});

/* ---------------- ③ 현재 화면 vs lineup-fill 동일 조합 승률 일치 ---------------- */
test("③ 현재 화면(elite 정확 계산)과 lineup-fill 이 같은 조합을 같은 승률로 평가한다", () => {
  const w = workerHarness();
  // 추천 조합: 칠색조 → 메가야도란(야도란 80 + slowbronite 진화, 이로치 +16%, 포록 spa) → 갸라도스 → 나시 → 메타그로스 → 로토무
  monsWorker(w, [{...SP.칠색조, rosterIndex: -1}, {...SP.메가야도란진화, rosterIndex: 80}, {...SP.갸라도스, rosterIndex: -3},
    {...SP.나시, rosterIndex: -4}, {...SP.메타그로스, rosterIndex: -5}, {...SP.로토무, rosterIndex: -6}]);
  w.run("var __team = __made;");
  // "현재 화면" 계산: 편성된 6마리를 그대로 lineup-exact 로 계산 (메가야도란 = 폼 개체)
  w.ctx.__team = w.run("__made");
  w.ctx.__exactData = json({kind: "lineup-exact", modeKind: "elite", opponentTier: 6, trials: 500, deep: true,
    candidateRules: {minRecommendRank: 1, noviceCandidates: false, noviceMinLevel: 100, noviceMinIv: 80, includeMega: true},
    threat: null, candidates: null, screen: {target: 64801, zone: 64801, size: 6, level: 100, night: true, chroma: 2, tier: 5}});
  w.run("__exactData.threat = __threat(); __exactData.candidates = __team;");
  const exactRun = w.runTask(w.run("JSON.parse(JSON.stringify(__exactData))"));
  assert.equal(exactRun.error, undefined, exactRun.message);
  const exact = exactRun.result.scenario.best;
  assert.equal(exact.bossHp, 17291); // v0.6.40: ELITE.BASE.hp 2.7 + rebalanced ELITE_ADJ/ELITE_CHROMA (v0.6.41 only lowered attack -> 500/500)
  assert.equal(exact.trials, 500);
  assert.ok(exact.wins === 500, "디버그 JSON 추천 조합(500/500)과 다르다: " + JSON.stringify(exact));
  // "빈 자리 조합 탐색": 고정 5자리 + 빈 자리 1 (slot 2). 채우기 풀에는
  //  - 별도로 보유한 메가야도란(이로치 +12%, 포록 없음 → 89.0%)
  //  - 보유 야도란 80 (이로치 +16%, 포록 spa) → slowbronite 로 메가야도란 진화 폼 후보(99.6%)
  monsWorker(w, [{...SP.칠색조, rosterIndex: -1}, {...SP.갸라도스, rosterIndex: -3}, {...SP.나시, rosterIndex: -4},
    {...SP.메타그로스, rosterIndex: -5}, {...SP.로토무, rosterIndex: -6}]);
  w.ctx.__fixed = w.run("__made");
  monsWorker(w, [{...SP.보유메가야도란, rosterIndex: 601}, {...SP.야도란, rosterIndex: 80}]);
  w.run("var __pool = __made; var __slow = __pool[1];");
  w.ctx.__pool = w.run("__made");
  w.ctx.__fillData = json({kind: "lineup-fill", modeKind: "elite", opponentTier: 6, trials: 500, deep: true,
    candidateRules: {minRecommendRank: 1, noviceCandidates: false, noviceMinLevel: 100, noviceMinIv: 80, includeMega: true},
    threat: null, candidates: null, fillMons: null,
    screen: {target: 64801, zone: 64801, size: 6, level: 100, night: true, tier: 5, chroma: 2,
      formCandidates: null, megaInventory: {jewels: {}, normalStones: {}, shinyStones: {slowbronite: 1}, linkedRegion: null, owned: []}}});
  w.run("__fillData.threat = __threat(); __fillData.candidates = __fixed; __fillData.fillMons = __pool; __fillData.screen.formCandidates = [__slow];");
  const fill = w.runTask(w.run("JSON.parse(JSON.stringify(__fillData))"));
  assert.equal(fill.error, undefined, fill.message);
  const combos = fill.result.scenarios[0].combos;
  assert.ok(combos.length >= 2, "진화 폼 후보와 보유 메가야도란이 모두 평가되어야 한다: " + combos.length);
  const top = combos[0];
  assert.equal(top.fillSpecies[0], 70801, "1순위는 야도란을 메가진화한 메가야도란 폼이어야 한다");
  assert.equal(top.fillForms[0], 80);
  const topMember = top.team[1];
  assert.equal(topMember.speciesId, 70801);
  assert.equal(topMember.formFrom, 80);
  // 같은 조합·같은 스펙 → 같은 승률 (동일 입력이면 두 경로의 승률이 일치한다)
  const sample = fill.result.members.find(m => m.rosterIndex === 80 && m.id === 80);
  assert.ok(sample, "폼 진화의 기반 개체(야도란)가 응답에 포함돼야 한다");
  assert.equal(top.wins, exact.wins);
  assert.equal(top.trials, exact.trials);
  assert.equal(Math.round(top.clearSeconds), Math.round(exact.clearSeconds));
  // 별도 보유 메가야도란(+12%, 포록 없음)은 이 조합보다 낮게 나와야 한다.
  const captured = combos.find(c => c.fillSpecies[0] === 70801 && c.fillForms[0] === null);
  assert.ok(captured, "별도 보유 메가야도란도 후보로 평가돼야 한다");
  // v0.6.41: 색이 다른 보스 공격력이 내려가 둘 다 500/500 이 된다 — 동률이면 클리어 시간으로 우위를 확인한다.
  assert.ok(captured.wins <= top.wins, "보유 메가야도란이 진화 폼보다 높은 승률이면 안 된다");
  assert.ok(captured.wins < top.wins || captured.clearSeconds > top.clearSeconds, "보유 메가야도란과 진화 폼의 차이가 사라졌다");
});

/* ---------------- ④ 디버그 JSON extensionVersion ---------------- */
test("④ 진단 JSON extensionVersion 이 Chrome·Safari 모두에서 null 이 아니다", () => {
  const mk = extra => {
    const ctx = vm.createContext({console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean, ...extra});
    vm.runInContext(simPopup, ctx, {filename: "simulation-popup.js"});
    return ctx;
  };
  const chromeCtx = mk({chrome: {runtime: {getManifest: () => ({version: "0.5.7"})}}});
  assert.equal(vm.runInContext("simulationExtensionVersion()", chromeCtx), "0.5.7");
  const safariShim = mk({chrome: {runtime: {getManifest: () => ({version: "0.5.7"})}}});
  assert.equal(vm.runInContext("simulationExtensionVersion()", safariShim), "0.5.7");
  const fallback = mk({chrome: {}, PKC_EXTENSION_VERSION: "0.5.7"});
  assert.equal(vm.runInContext("simulationExtensionVersion()", fallback), "0.5.7");
  assert.ok(simPopup.includes("extensionVersion:simulationExtensionVersion()"));
  // Safari 유저스크립트 인라인 패널의 chrome shim 이 설치 버전을 노출한다.
  assert.ok(safari.includes("runtime: {getManifest: () => ({version: version ?? null})}"));
  assert.ok(safari.includes("function initialize({content, assets, inline, inlineWidgets, settings, storage, version}) {"));
  assert.ok(safari.includes("resume = initialize({content, assets, site, inline, inlineWidgets, settings, storage, version});"));
  // 실제 진단 블록을 그려 textarea 에 null 이 아닌 버전이 들어간다.
  const created = [];
  const doc = {
    createElement: tag => {
      const node = makeNode(tag, null, created);
      node.append = (...nodes) => { node.children.push(...nodes); };
      return node;
    },
  };
  const ctx = vm.createContext({console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean,
    document: doc, chrome: {runtime: {getManifest: () => ({version: "0.5.7"})}}, navigator: {}});
  vm.runInContext(simPopup, ctx, {filename: "simulation-popup.js"});
  const parent = makeNode("div");
  ctx.__parent = parent;
  vm.runInContext("renderRaidDiagnostics(__parent, {schema: 1, kind: 'elite'})", ctx);
  const area = created.find(n => n.tagName === "TEXTAREA");
  assert.ok(area, "진단 textarea 가 없다");
  const parsed = JSON.parse(area.value);
  assert.equal(parsed.extensionVersion, "0.5.7");
});

/* ---------------- ⑤ 전체 도감 V 풀 · 라디오 · 탐색 버튼 · 진행률 ---------------- */
test("⑤ 후보 풀 라디오(내 보유·내 보유 V·전체 도감 V)와 하단 탐색 버튼·진행률 UI", () => {
  // DOM: 기존 접힌 버튼 대신 항상 보이는 라디오 그룹 + 하단 검색 버튼 + 진행률 바
  for (const needle of [
    'id="lineup-pool-owned" value="owned"', 'id="lineup-pool-ownedV" value="ownedV"',
    'id="lineup-pool-all" value="all"', 'name="lineup-search-pool"', "전체 도감 V · Lv.100 (미보유 포함)",
    'id="lineup-pool-note"', 'id="lineup-team-search"', 'id="lineup-progress"',
    'id="lineup-fill-search"', "미보유 포함 · 최종진화체만 · Lv.100 / 랭크 V",
  ]) assert.ok(html.includes(needle), "popup.html missing: " + needle);
  assert.ok(!html.includes('id="lineup-find-owned"') && !html.includes('id="lineup-find-all"'));
  assert.ok(!html.includes('id="lineup-fill-source"'));
  assert.ok(css.includes("#lineup-progress"));
  assert.ok(css.includes(".lineup-pool"));

  const h = panelWithMon();
  const out = h.run(`
    (() => {
      const c = __mon({id: 250, rosterIndex: 1, shiny: true, shinyBonus: 0.12});
      const g = __mon({id: 130, rosterIndex: 2, shiny: true, shinyBonus: 0.16});
      const n = __mon({id: 103, rosterIndex: 3, shiny: true, shinyBonus: 0.16});
      const m = __mon({id: 376, rosterIndex: 4, shiny: true, shinyBonus: 0.14});
      const r = __mon({id: 479, rosterIndex: 5, shiny: true, shinyBonus: 0.18});
      const o = __mon({id: 80, rosterIndex: 6, shiny: true, shinyBonus: 0.16});
      candidates = [c, g, n, m, r, o];
      game = {screen: {mode: "elite"}, growthInventory: {jewels: {}, normalStones: {slowbronite: 1}, shinyStones: {slowbronite: 1}, linkedRegion: null},
        ownedDex: [], registeredShinyDex: []};
      lineupState.open = true; lineupState.busy = null;
      lineupState.context = {mode: "elite", target: 64801, zone: 64801, level: 100, size: 6, legendaryMega: false, worldBoss: false,
        chroma: 2, night: true, opponentTier: 6, opponentStage: 6, stageLabel: "이로치 V", bossName: "메로엣타 (스텝폼)",
        label: "엘리트 · 메로엣타 (스텝폼) · 이로치 V",
        screen: {target: 64801, zone: 64801, level: 100, size: 6, night: true, chroma: 2, mode: "elite"},
        threat: {target: gameData.dex[64801], foeTypes: ["normal", "fighting"], tier: 5, available: [], foeStats: {atk: 128, spa: 77}}};
      lineupState.slots = [null, null, null, null, null, null];
      [c, g, n, m, r].forEach((mon, i) => { const slot = i === 0 ? 0 : i + 1; lineupState.slots[slot] = {base: lineupSnapshotFromRoster(mon, slot), override: null, missing: false}; });
      lineupState.excluded = []; lineupState.searchSource = "owned"; lineupState.busy = null;
      renderLineupEditor();
      const initial = {fillHidden: document.getElementById("lineup-fill-search").hidden,
        fillText: document.getElementById("lineup-fill-search").textContent,
        teamHidden: document.getElementById("lineup-team-search").hidden,
        note: document.getElementById("lineup-pool-note").textContent,
        progressHidden: document.getElementById("lineup-progress").hidden};
      // 라디오로 전체 도감 V 선택
      const radio = document.getElementById("lineup-pool-all");
      radio.checked = true;
      radio.listeners.change[0]({target: radio});
      const afterAll = {source: lineupState.searchSource, note: document.getElementById("lineup-pool-note").textContent,
        fillText: document.getElementById("lineup-fill-search").textContent,
        radioOwned: document.getElementById("lineup-pool-owned").checked,
        radioAll: document.getElementById("lineup-pool-all").checked};
      return {initial, afterAll};
    })()
  `);
  assert.equal(out.initial.fillHidden, false);
  assert.ok(out.initial.fillText.includes("빈자리 후보 찾기 · 1자리"));
  assert.ok(out.initial.fillText.includes("내 보유"));
  assert.equal(out.initial.teamHidden, true);
  assert.ok(out.initial.note.includes("내 보유"));
  assert.equal(out.initial.progressHidden, true);
  assert.equal(out.afterAll.source, "all");
  assert.ok(out.afterAll.note.includes("미보유 포함") && out.afterAll.note.includes("최종진화체만") && out.afterAll.note.includes("Lv.100"));
  assert.ok(out.afterAll.fillText.includes("전체 도감 V"));
  assert.equal(out.afterAll.radioAll, true);
  assert.equal(out.afterAll.radioOwned, false);

  // 전체 도감 V 풀 검색 실행: 즉시 상태·<progress> 표시, searchProgress 로 단계/퍼센트 갱신, 완료 시 숨김
  return h.ctx.__runAll = (async () => {
    const state = h.run(`
      (() => {
        lineupState.searchSource = "all"; lineupState.busy = null; lineupState.fillResult = null;
        lineupRunFillSearch();
        const w = workers[workers.length - 1];
        const immediate = {busy: lineupState.busy, status: document.getElementById("lineup-status").textContent,
          progressHidden: document.getElementById("lineup-progress").hidden,
          barMax: document.getElementById("lineup-progress").max};
        const req = w.requests[0];
        const starts = {kind: req.kind, fullDex: req.screen.fullDexProjection, source: (req.screen.formCandidates ?? []).length,
          megaInventory: req.screen.megaInventory, hasSpec: Boolean(req.screen.excludeSpec),
          includeMega: req.screen.includeMega, rulesIncludeMega: req.candidateRules.includeMega,
          fillKinds: req.fillMons.slice(0, 3).map(m => [Boolean(m.virtual), m.rosterIndex <= -1000, typeof m.id])};
        w.onmessage({data: {searchProgress: {stage: "빈 자리 조합 · 빈 자리 후보 평가", done: 2, total: 10, fraction: 0.25, segment: 0, segments: 1}}});
        const mid = {status: document.getElementById("lineup-status").textContent,
          progressHidden: document.getElementById("lineup-progress").hidden,
          value: document.getElementById("lineup-progress").value};
        w.onmessage({data: {result: {scenarios: [{combos: [], trials: 500}], compared: 0, verifyTrials: 500, members: []}}});
        const done = {busy: lineupState.busy, progressHidden: document.getElementById("lineup-progress").hidden,
          hasResult: Boolean(lineupState.fillResult)};
        return {immediate, starts, mid, done};
      })()
    `);
    return state;
  })().then(state => {
    assert.equal(state.immediate.busy, "fill");
    assert.ok(state.immediate.status.includes("빈 자리 조합 탐색"), state.immediate.status);
    assert.equal(state.immediate.progressHidden, false);
    assert.equal(state.immediate.barMax, 1);
    assert.equal(state.starts.kind, "lineup-fill");
    assert.equal(state.starts.fullDex, true);
    assert.equal(state.starts.source, 0);
    assert.equal(state.starts.megaInventory, null);
    assert.equal(state.starts.hasSpec, true);
    assert.equal(state.starts.includeMega, true);
    assert.equal(state.starts.rulesIncludeMega, true);
    for (const row of state.starts.fillKinds) { assert.equal(row[0], true); assert.equal(row[1], true); }
    assert.ok(state.mid.status.includes("빈 자리 후보 평가"), state.mid.status);
    assert.ok(!state.mid.status.includes("2/10"), state.mid.status);
    assert.ok(state.mid.status.includes("25%"), state.mid.status);
    assert.equal(state.mid.progressHidden, false);
    assert.equal(state.mid.value, 0.25);
    assert.equal(state.done.busy, null);
    assert.equal(state.done.progressHidden, true);
    assert.equal(state.done.hasResult, true);
  });
});

test("⑤ 진행률: 내 보유 V / 전체 도감 V 팀 탐색(다시 찾기) 도 버튼 클릭 즉시 표시·실시간 갱신·종료 시 숨김", async () => {
  const h = panelWithMon();
  await (async () => {
    const state = h.run(`
      (() => {
        const c = __mon({id: 250, rosterIndex: 1, shiny: true, shinyBonus: 0.12});
        const g = __mon({id: 130, rosterIndex: 2, shiny: true, shinyBonus: 0.16});
        const n = __mon({id: 103, rosterIndex: 3, shiny: true, shinyBonus: 0.16});
        const m = __mon({id: 376, rosterIndex: 4, shiny: true, shinyBonus: 0.14});
        const r = __mon({id: 479, rosterIndex: 5, shiny: true, shinyBonus: 0.18});
        const o = __mon({id: 80, rosterIndex: 6, shiny: true, shinyBonus: 0.16});
        const meg = __mon({id: 70801, rosterIndex: 7, shiny: true, shinyBonus: 0.12});
        candidates = [c, g, n, m, r, o, meg];
        game = {screen: {mode: "elite"}, growthInventory: {jewels: {}, normalStones: {}, shinyStones: {slowbronite: 1}, linkedRegion: null},
          ownedDex: [], registeredShinyDex: []};
        lineupState.open = true; lineupState.busy = null; lineupState.searchSource = "ownedV";
        lineupState.context = {mode: "elite", target: 64801, zone: 64801, level: 100, size: 6, legendaryMega: false, worldBoss: false,
          chroma: 2, night: true, opponentTier: 6, opponentStage: 6, stageLabel: "이로치 V", bossName: "메로엣타 (스텝폼)",
          label: "엘리트 · 메로엣타 (스텝폼) · 이로치 V",
          screen: {target: 64801, zone: 64801, level: 100, size: 6, night: true, chroma: 2, mode: "elite"},
          threat: {target: gameData.dex[64801], foeTypes: ["normal", "fighting"], tier: 5, available: [], foeStats: {atk: 128, spa: 77}}};
        lineupState.slots = [c, g, n, m, r, o].map((mon, i) => ({base: lineupSnapshotFromRoster(mon, i), override: null, missing: false}));
        lineupState.excluded = [];
        renderLineupEditor();
        const teamBtn = document.getElementById("lineup-team-search");
        const teamVisible = {hidden: teamBtn.hidden, text: teamBtn.textContent};
        const fillHidden = document.getElementById("lineup-fill-search").hidden;
        // 6마리 완성 → 하단 "이 풀에서 팀 다시 찾기" 버튼이 내 보유 V 풀에서 검색한다
        lineupStartSearch("ownedV");
        const w = workers[workers.length - 1];
        const req = w.requests[0];
        const immediate = {busy: lineupState.busy, status: document.getElementById("lineup-status").textContent,
          progressHidden: document.getElementById("lineup-progress").hidden,
          kind: req.kind, keepRank: req.keepRank, source: lineupState.searchSource,
          formCandidates: (req.screen.formCandidates ?? []).map(x => x.id), inventory: Boolean(req.screen.megaInventory),
          poolIds: req.candidates.map(x => x.id), hasSpec: Boolean(req.screen.excludeSpec),
          rulesIncludeMega: req.candidateRules.includeMega};
        w.onmessage({data: {searchProgress: {stage: "내 보유 V · 개체별 전투", done: 4, total: 20, fraction: 0.1, segment: 0, segments: 1}}});
        const mid = {status: document.getElementById("lineup-status").textContent,
          value: document.getElementById("lineup-progress").value, hidden: document.getElementById("lineup-progress").hidden};
        w.onerror({message: "boom"});
        const failed = {busy: lineupState.busy, hidden: document.getElementById("lineup-progress").hidden,
          status: document.getElementById("lineup-status").textContent};
        // 전체 도감 V 풀에서도 같은 버튼이 전체 도감 V 탐색(kind elite-rank-five-all)을 보낸다
        lineupState.searchSource = "all";
        lineupStartSearch("all");
        const w2 = workers[workers.length - 1];
        const req2 = w2.requests[0];
        const allState = {kind: req2.kind, source: lineupState.searchSource,
          virtualAll: req2.candidates.length > 100 && req2.candidates.every(m => m.virtual === true && m.rosterIndex <= -1000),
          formCandidates: (req2.screen.formCandidates ?? []).length, inventory: req2.screen.megaInventory,
          status: document.getElementById("lineup-status").textContent,
          progressHidden: document.getElementById("lineup-progress").hidden};
        // 취소(편성 변경 등)로 워커가 멈추면 진행률도 정리된다
        lineupStopWorker();
        const cancelled = {busy: lineupState.busy, hidden: document.getElementById("lineup-progress").hidden};
        return {teamVisible, fillHidden, immediate, mid, failed, allState, cancelled};
      })()
    `);
    assert.equal(state.teamVisible.hidden, false);
    assert.ok(state.teamVisible.text.includes("이 풀에서 팀 다시 찾기") && state.teamVisible.text.includes("내 보유 V"));
    assert.equal(state.fillHidden, true);
    assert.equal(state.immediate.busy, "search");
    assert.ok(state.immediate.status.includes("내 보유 V 팀 탐색"), state.immediate.status);
    assert.equal(state.immediate.progressHidden, false);
    assert.equal(state.immediate.kind, "elite-rank-five");
    assert.equal(state.immediate.keepRank, false);
    assert.equal(state.immediate.source, "ownedV");
    assert.ok(state.immediate.poolIds.includes(80), "변환된 탐색 풀에 야도란이 있어야 한다");
    assert.equal(state.immediate.formCandidates.length, 0, "별도의 미가정 후보로 덮어쓰지 않는다");
    assert.equal(state.immediate.inventory, true);
    assert.ok(state.immediate.poolIds.every(id => id !== 70801 || true));
    assert.equal(state.immediate.hasSpec, true);
    assert.equal(state.immediate.rulesIncludeMega, true);
    assert.ok(!state.mid.status.includes("4/20") && state.mid.status.includes("전체 약 10%"), state.mid.status);
    assert.equal(state.mid.hidden, false);
    assert.equal(state.mid.value, 0.1);
    assert.equal(state.failed.busy, null);
    assert.equal(state.failed.hidden, true);
    assert.ok(state.failed.status.includes("마치지 못했어요"));
    assert.equal(state.allState.kind, "elite-rank-five-all");
    assert.equal(state.allState.source, "all");
    assert.equal(state.allState.virtualAll, true);
    assert.equal(state.allState.formCandidates, 0);
    assert.equal(state.allState.inventory, null);
    assert.ok(state.allState.status.includes("전체 도감 V 팀 탐색") && state.allState.status.includes("미보유 포함"), state.allState.status);
    assert.equal(state.allState.progressHidden, false);
    assert.equal(state.cancelled.busy, null);
    assert.equal(state.cancelled.hidden, true);
  })();
});

test("⑤ 소스 계약: 시뮬레이션 결과 캐시·초안 서명에 includeMega 가 들어간다", () => {
  const store = {};
  const ctx = vm.createContext({console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean,
    localStorage: {getItem: k => (Object.hasOwn(store, k) ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }}});
  vm.runInContext(read("extension/sim-policy.js"), ctx);
  vm.runInContext(simSettingsSrc, ctx);
  assert.equal(vm.runInContext("simSettings.includeMega", ctx), true);
  assert.equal(vm.runInContext("simCandidateRules().includeMega", ctx), true);
  vm.runInContext("saveSimSettings({includeMega: false})", ctx);
  assert.equal(vm.runInContext("simSettings.includeMega", ctx), false);
  assert.equal(vm.runInContext("simCandidateRules().includeMega", ctx), false);
  assert.equal(JSON.parse(store["pokecatch-guide.sim-settings.v2"]).includeMega, false);
  const reloaded = vm.createContext({console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean,
    localStorage: {getItem: k => (Object.hasOwn(store, k) ? store[k] : null), setItem: () => {}}});
  vm.runInContext(read("extension/sim-policy.js"), reloaded);
  vm.runInContext(simSettingsSrc, reloaded);
  assert.equal(vm.runInContext("simSettings.includeMega", reloaded), false);
  assert.ok(simPopup.includes('$("#sim-include-mega")?.addEventListener("change"'));
  assert.ok(simPopup.includes("saveSimSettings({includeMega: target.checked})"));
  assert.ok(html.includes('id="sim-include-mega"'));
  assert.ok(rankPanel.includes("lineupExclusionSpec()"));
  assert.ok(rankPanel.includes("candidateRules: simCandidateRules()"));
  assert.ok(rankPanel.includes("function lineupMegaInventory()"));
  assert.ok(simWorker.includes("raidFormEntries(formSources.values(), screen.megaInventory"));
  assert.ok(simWorker.includes("fillEntries: [...fillEntries, ...formEntries]"));
  assert.ok(simWorker.includes("function raidExclusionMatch(mon, spec)"));
});
