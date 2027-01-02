// Regression: a slow calculation whose live battleKey changes (auto-battle level-ups etc.)
// is kept alive for the same target, its finished result is marked '계산 시점 고정', and it
// is automatically recalculated once with the freshest inputs (never in a loop). A target
// change still resets, and canceling stops the automatic refresh.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const popupSrc = fs.readFileSync(path.join(root, "extension/simulation-popup.js"), "utf8");
const popupJs = fs.readFileSync(path.join(root, "extension/popup.js"), "utf8");
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");

function makeNode(id) {
  return {id, className: "", textContent: "", hidden: false, disabled: false, value: "", checked: false, dataset: {},
    children: [], style: {}, options: [{value: ""}],
    replaceChildren(...nodes) { this.children = [...nodes]; }, append(...nodes) { this.children.push(...nodes); },
    setAttribute() {}, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [],
    addEventListener() {}, focus() {}, closest: () => null};
}

function harness() {
  const store = {};
  const nodes = new Map();
  const calls = {workers: [], render: []};
  const $ = selector => {
    if (!nodes.has(selector)) nodes.set(selector, makeNode(selector));
    return nodes.get(selector);
  };
  const ctx = vm.createContext({
    console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean, Promise,
    structuredClone, URL,
    localStorage: {
      getItem: key => (Object.hasOwn(store, key) ? store[key] : null),
      setItem: (key, value) => { store[key] = String(value); },
      removeItem: key => { delete store[key]; },
    },
    document: {getElementById: id => $("#" + id), createElement: () => makeNode("p"),
      querySelector: selector => $(selector), querySelectorAll: () => [], addEventListener() {}, hidden: false},
    $, performance: {now: () => 0}, setInterval: () => 1, clearInterval() {},
    setTimeout: () => 0, clearTimeout() {}, navigator: {},
    chrome: {runtime: {getManifest: () => ({version: "0.5.42"})}},
    __calls: calls,
  });
  vm.runInContext(popupSrc, ctx, {filename: "simulation-popup.js"});
  vm.runInContext(`
    var candidates = [{rosterIndex: 0, id: 25, guideUid: "u0", level: 100, rank: 1, rankKnown: true, shiny: false,
      statMult: 1, godStat: 0, taste: null, bannedMoves: [], lent: false, lootBonus: 0, away: false, usedToday: false,
      raidActive: false, elite: true, ivPercent: 90, profile: {name: "포켓몬0"}}];
    var mode = "elite";
    var game = {screen: {mode: "elite", target: 493, zone: 493, tier: 1, level: 100, size: 6, fixed: true,
        worldBoss: true, legendaryMega: false, timedMega: false, chroma: null, title: "아르세우스", usesAdventureTeam: false},
      captured: [], battleKey: "bk-1", contextKey: "ck-1"};
    var gameTab = {id: 7, url: "https://pokecatch-online.app/"};
    var observedThreat = {target: {name: "아르세우스", id: 493}, tier: 1};
    var simSettings = {generalTrials: 500, directTrials: 20000, includeFriendLend: true, includeMega: true,
      minRecommendRank: 1, noviceCandidates: false, noviceMinLevel: 100, noviceMinIv: 80};
    var dailyEventModes = ["daily-raid", "bloc", "candy"];
    var optimizationModes = ["farm", "expedition", "capture", "elite", "elite-league", "daily-raid", "bloc", "candy", "tower"];
    var inlineRunToken = null;
    var eliteTierNames = ["", "I", "II", "III", "IV", "V"];
    var SIM_POLICY_VERSION = 3;
    function simulatorTrials(kind, requested) { return requested; }
    function simCandidateRules() { return {}; }
    function expeditionTab() { return "recommend"; }
    function chosenOpponentTier() { return 1; }
    function raidOpponentStage() { return 1; }
    function raidOpponentLabel() { return "엘리트 I"; }
    function showCompactRecommendation() {}
    function resetFarmAnalysis() {}
    function renderExpeditionCurrent() {}
    function simulationButtonLabel() { return "팀·개체 비교"; }
    function simRecommendationPool(list) { return {pool: list, belowMin: [], unknown: [], friendExcluded: 0}; }
    function isPriorityCandidate() { return false; }
    function simRecommendationRankLabel() { return "I"; }
    function simShortageNote() { return ""; }
    function simCandidateShortageHint() { return ""; }
    function simulatorEligibility() { return "elite"; }
    function simRecommendationEligible() { return true; }
    function hasSimulationRestrictions() { return false; }
    function renderSavedRaid() {}
    function expeditionCacheAgeLabel() { return ""; }
    function saveRaidResult() {}
    createSimulationWorker = function() {
      const worker = {index: __calls.workers.length, requests: [], terminated: false, onmessage: null, onerror: null,
        postMessage(data) { this.requests.push(data); }, terminate() { this.terminated = true; }};
      __calls.workers.push(worker);
      return worker;
    };
    simulationInputs = function() {
      return {kind: "elite", candidates: candidates, threat: observedThreat, opponentTier: 1, currentTeam: [],
        screen: {target: 493, zone: 493, level: 100, size: 6, night: false, tier: 1, worldBoss: true,
          legendaryMega: false, timedMega: false, chroma: null, encounter: "zone", trio: null, trioHpx: null,
          raidAllies: [], raidWeather: null, battleWeather: null, battleWeatherKey: null, megaShiny: null,
          megaInChapter: null, restrictCandidates: false, currentTeam: []}};
    };
    renderSimulation = function(kind, result) {
      __calls.render.push({kind, result, roster: candidates});
      $("#sim-status").textContent = "결과 상태";
    };
    this.__test = {
      setGame(patch) { Object.assign(game, patch); },
      setMode(value) { mode = value; },
      status() { return $("#sim-status").textContent; },
      results() { return $("#sim-results"); },
      targetKey() { return simulationBattleTargetKey(game.screen, mode); },
      resultState() { return simulationResultState; },
      frozenNote() { return simulationFrozenNote; },
      resultsText() { return $("#sim-results").children.map(node => node.textContent).join(" | "); },
      complete(index, result) { __calls.workers[index].onmessage({data: {result}}); },
      cancel() { resetSimulation(); },
    };
  `, ctx);
  return {ctx, calls, $, t: ctx.__test};
}

const eliteResult = () => ({rows: [], best: {team: [{id: 0, level: 100}], wins: 9, trials: 100}, current: null,
  trials: 100, searchTrials: 100});

test("stale elite result is marked '계산 시점 고정' and refreshed once automatically", () => {
  const {ctx, calls, $, t} = harness();
  vm.runInContext("startSimulation(false, null, false)", ctx);
  assert.equal(calls.workers.length, 1);
  assert.equal(calls.workers[0].requests[0].deep, true, "manual run keeps the deep search");
  assert.equal(calls.workers[0].requests[0].quickRefresh, false);
  assert.equal(calls.workers[0].requests[0].trials, 500);

  // The game's auto-battle changes the live roster while the calculation is still running.
  t.setGame({battleKey: "bk-2", contextKey: "ck-2"});
  t.complete(0, eliteResult());
  assert.equal(calls.render.length, 1, "the finished result is rendered");
  assert.equal(calls.workers[0].terminated, true, "the finished worker is stopped");
  assert.equal(calls.workers.length, 2, "one automatic refresh starts right away");
  const auto = calls.workers[1].requests[0];
  assert.equal(auto.deep, false, "automatic refresh uses the quick search");
  assert.equal(auto.quickRefresh, true);
  assert.equal(auto.trials, 100);
  assert.notEqual(auto.requestId, calls.workers[0].requests[0].requestId, "request ids stay unique");
  assert.match(t.status(), /자동 갱신/);
  assert.match(t.status(), /계산 시점 고정/);
  assert.equal(t.results().children.length, 0, "the previous result is cleared before the refresh");
  assert.equal(t.resultState(), null, "no stale result state survives into the refresh");
  assert.equal(t.frozenNote(), null, "the previous frozen note is dropped");
  assert.equal(vm.runInContext("optimizationResults.size", ctx), 0, "old optimizationResults are cleared");
});

test("an auto-refreshed result that is still stale is only marked — no endless refresh loop", () => {
  const {ctx, calls, $, t} = harness();
  vm.runInContext("startSimulation(false, null, false)", ctx);
  t.setGame({battleKey: "bk-2", contextKey: "ck-2"});
  t.complete(0, eliteResult());
  assert.equal(calls.workers.length, 2);

  // Data changes again while the automatic refresh is running.
  t.setGame({battleKey: "bk-3", contextKey: "ck-3"});
  t.complete(1, eliteResult());
  assert.equal(calls.render.length, 2, "the refreshed result is rendered");
  assert.equal(calls.workers.length, 2, "no second automatic refresh starts");
  assert.equal(calls.workers[1].terminated, true);
  assert.match(t.status(), /결과 상태 · 계산 시점 고정/);
  assert.match(t.resultsText(), /계산 시점 고정/);
  assert.match(t.resultsText(), /자동 갱신은 한 번만/);
  const state = t.resultState();
  assert.equal(state.stale, true);
  assert.equal(state.automatic, true, "the displayed result came from the automatic refresh");

  // A later poll with yet another battleKey keeps the result on screen and does not refresh again.
  const target = t.targetKey();
  t.setGame({battleKey: "bk-4", contextKey: "ck-4"});
  assert.equal(vm.runInContext(`keepFrozenSimulationResult({sameTab: true, mode: "elite", battleKey: game.battleKey, targetKey: ${JSON.stringify(target)}})`, ctx), true);
  assert.equal(calls.workers.length, 2, "still no further refresh");
  assert.equal(calls.render.length, 2, "the frozen result stays on screen");
  assert.equal((t.status().match(/계산 시점 고정/g) ?? []).length, 1, "the notice is not duplicated");
  assert.match(t.resultsText(), /계산 시점 고정/);
});

test("a clean result that becomes stale on the next poll is marked and refreshed once", () => {
  const {ctx, calls, t} = harness();
  vm.runInContext("startSimulation(false, null, false)", ctx);
  t.complete(0, eliteResult());
  assert.equal(calls.render.length, 1);
  assert.equal(calls.workers.length, 1, "a fresh result is not refreshed automatically");
  assert.equal(t.status(), "결과 상태", "no frozen notice when the calculation-time battleKey is current");
  assert.equal(t.resultState().stale, false);

  // Poll 1.5s later: the roster changed after the result was already shown.
  const target = t.targetKey();
  t.setGame({battleKey: "bk-2", contextKey: "ck-2"});
  assert.equal(vm.runInContext(`keepFrozenSimulationResult({sameTab: true, mode: "elite", battleKey: game.battleKey, targetKey: ${JSON.stringify(target)}})`, ctx), true);
  assert.equal(calls.workers.length, 2, "the stale result triggers the one automatic refresh");
  assert.match(t.status(), /계산 시점 고정/);
  assert.equal(t.results().children.length, 0, "stale result cleared for the refresh");
  assert.equal(vm.runInContext("optimizationResults.size", ctx), 0);

  // The automatic refresh finishes against the newest data: normal result + auto marker.
  t.complete(1, eliteResult());
  assert.equal(calls.render.length, 2);
  assert.equal(calls.workers.length, 2);
  assert.equal(t.status(), "결과 상태 · 자동 갱신");
  assert.equal(t.resultState().stale, false);
  assert.equal(t.resultState().automatic, true);
});

test("target or mode changes are not kept frozen; canceled automatic refresh stops for good", () => {
  const {ctx, calls, t} = harness();
  vm.runInContext("startSimulation(false, null, false)", ctx);
  t.setGame({battleKey: "bk-2", contextKey: "ck-2"});
  t.complete(0, eliteResult());
  assert.equal(calls.workers.length, 2, "automatic refresh running");
  const target = t.targetKey();

  // Different target / different mode / other tab must not reuse the frozen result.
  t.setGame({battleKey: "bk-3", contextKey: "ck-3"});
  assert.equal(vm.runInContext(`keepFrozenSimulationResult({sameTab: true, mode: "elite", battleKey: game.battleKey, targetKey: "other-boss"})`, ctx), false);
  assert.equal(vm.runInContext(`keepFrozenSimulationResult({sameTab: true, mode: "capture", battleKey: game.battleKey, targetKey: ${JSON.stringify(target)}})`, ctx), false);
  assert.equal(vm.runInContext(`keepFrozenSimulationResult({sameTab: false, mode: "elite", battleKey: game.battleKey, targetKey: ${JSON.stringify(target)}})`, ctx), false);

  // The user presses cancel (popup: clearSimulation/resetSimulation) during the automatic refresh.
  t.cancel();
  assert.equal(calls.workers[1].terminated, true, "the automatic refresh worker is terminated");
  assert.equal(t.resultState(), null);
  assert.equal(t.frozenNote(), null);
  // A late message from the canceled worker is ignored and does not restart anything.
  calls.workers[1].onmessage({data: {result: eliteResult()}});
  assert.equal(calls.workers.length, 2, "cancel stops the automatic refresh chain");
  assert.equal(calls.render.length, 1, "no result is rendered after cancel");
  assert.equal(vm.runInContext(`keepFrozenSimulationResult({sameTab: true, mode: "elite", battleKey: "bk-9", targetKey: ${JSON.stringify(target)}})`, ctx), false);
});

test("expedition and farm keep their existing flow (no target-key tracking, no auto refresh)", () => {
  const {ctx, t} = harness();
  assert.equal(vm.runInContext(`simulationTracksBattleTarget("expedition-daily")`, ctx), false);
  assert.equal(vm.runInContext(`simulationTracksBattleTarget("farm")`, ctx), false);
  assert.equal(vm.runInContext(`simulationBattleTargetKey({mode: "expedition", target: 1}, "expedition")`, ctx), null);
  assert.equal(vm.runInContext(`simulationTracksBattleTarget("elite")`, ctx), true);
  assert.equal(vm.runInContext(`simulationTracksBattleTarget("capture")`, ctx), true);
  assert.equal(vm.runInContext(`simulationTracksBattleTarget("daily-raid")`, ctx), true);
  const key = t.targetKey();
  assert.ok(key && key.includes("elite"), "elite target identity is computed");
  // Roster/state fields outside the target identity do not change the key.
  assert.equal(vm.runInContext(`simulationBattleTargetKey({...game.screen, level: 99, night: true, moves: [], types: []}, "elite")`, ctx), key);
  // Boss / stage / mode / chroma changes do.
  assert.notEqual(vm.runInContext(`simulationBattleTargetKey({...game.screen, tier: 2}, "elite")`, ctx), key);
  assert.notEqual(vm.runInContext(`simulationBattleTargetKey({...game.screen, target: 150, zone: 150}, "elite")`, ctx), key);
  assert.notEqual(vm.runInContext(`simulationBattleTargetKey({...game.screen, mode: "capture"}, "capture")`, ctx), key);
  assert.notEqual(vm.runInContext(`simulationBattleTargetKey({...game.screen, chroma: 2}, "elite")`, ctx), key);
});

test("extension and Safari carry the frozen-result notice and one-time auto refresh code", () => {
  for (const source of [popupSrc, safari]) {
    for (const needle of [
      "function simulationBattleTargetKey(screen, kind) {",
      "function markSimulationResultFrozen({autoRefresh = false} = {}) {",
      "function startAutomaticSimulationRefresh() {",
      "function keepFrozenSimulationResult({sameTab, mode: nextMode, battleKey, targetKey}) {",
      "계산 시점 고정 · 계산 중 게임 데이터가 바뀌어 계산 시점 기준 결과예요.",
      "if (automatic) optimizationResults.clear();",
    ]) assert.ok(source.includes(needle), "missing: " + needle);
  }
  // Popup keeps the frozen result on a poll when only the live battle fingerprint moved,
  // and still resets when the target changes.
  for (const source of [popupJs, safari]) {
    assert.ok(source.includes("keepFrozenSimulationResult({sameTab, mode: nextMode, battleKey: game.battleKey ?? next.battleKey,"));
    assert.ok(source.includes("if (simulationWorker) {\n    if (expeditionBackgroundRun && !expeditionRunVisible()) return;\n    if (mode === \"expedition\") expeditionAutoArmed = false;\n    return clearSimulation();"));
  }
});
