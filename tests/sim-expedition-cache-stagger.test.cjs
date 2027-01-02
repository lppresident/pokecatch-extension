// v0.5.x: 지하통로 팀 추천 캐시(입력 키·localStorage 저장·복원·용량/Quota 안전·캐시 지우기)와
// 오늘 전체 편성 추천(expedition-daily)의 첫 사이클 분할 배정 비교를 검증한다.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const popupSrc = fs.readFileSync(path.join(root, "extension/simulation-popup.js"), "utf8");
const popupJs = fs.readFileSync(path.join(root, "extension/popup.js"), "utf8");
const popupHtml = fs.readFileSync(path.join(root, "extension/popup.html"), "utf8");
const popupCss = fs.readFileSync(path.join(root, "extension/popup.css"), "utf8");
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
const workerSrc = fs.readFileSync(path.join(root, "extension/simulation-worker.js"), "utf8");

const slice = (source, start, end) => {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `missing slice ${start} .. ${end}`);
  return source.slice(a, b);
};
const cacheBlock = slice(popupSrc, 'const expeditionCacheStorageKey = "pokecatch-guide.expedition-cache.v1";',
  "const expeditionExcludePreference = ");
const keyBlock = slice(popupSrc, "function simulationResultKey(", "const maxSimulationCandidates = 300;");
const restoreBlock = slice(popupSrc, "function resetSimulation(options) {", "function simulationInputs(growth = false) {");
const startBlock = slice(popupSrc, "function startSimulation(", "function farmClearTime(");

const roster = () => [0, 1, 2, 3].map(index => ({
  rosterIndex: index, id: 25 + index, guideUid: "u" + index, level: 100, rank: 2, rankKnown: true, shiny: false,
  shinyBonus: undefined, statMult: 1, godStat: 0, taste: {h: "atk", up: {atk: 5}}, bannedMoves: ["tackle"],
  lent: false, lootBonus: 0, away: false, usedToday: false, expedition: true, raidActive: false,
  reservedBays: [], ivPercent: 90, profile: {name: "포켓몬" + index},
}));

function harness(store = {}, options = {}) {
  const nodes = new Map();
  const makeNode = () => ({textContent: "", hidden: false, dataset: {}, children: [], value: "", checked: false,
    max: 0, removeAttribute() {}, replaceChildren() { this.children.length = 0; }, append(...items) { this.children.push(...items); }});
  const $ = selector => {
    if (!nodes.has(selector)) nodes.set(selector, makeNode());
    return nodes.get(selector);
  };
  $("#theme").value = options.theme ?? "daily";
  $("#exp-objective").value = "sum";
  $("#sim-start").value = "1";
  $("#sim-opponent-tier").value = "";
  const localStorage = {
    getItem: key => (Object.hasOwn(store, key) ? store[key] : null),
    setItem: (key, value) => { if (context.__isQuotaFail?.()) throw new Error("QuotaExceededError"); store[key] = String(value); },
    removeItem: key => { delete store[key]; },
  };
  const context = vm.createContext({
    console, JSON, Math, Date, Intl, Number, String, Boolean, Array, Object, Set, Map, RegExp, Error,
    localStorage, $, gameData: {dex: Object.fromEntries(Array.from({length: 40}, (_, i) => [25 + i, {name: "포켓몬" + i, types: ["normal"]}]))},
    performance: {now: () => 0}, setInterval: () => 1, clearInterval() {},
    chrome: {runtime: {getManifest: () => ({version: "0.5.29"})}},
    setTimeout, clearTimeout,
  });
  vm.runInContext(`
    const optimizationResults = new Map();
    let simulationWorker = null, simulationTimer = null, simulationRequestId = 0;
    let expeditionAutoArmed = false, frozenExpedition = null, lastSimulationView = null, simulationLineupSnapshot = null;
    let candidates = [], mode = "expedition", gameTab = {id: 7};
    let quotaFail = false; // set by the harness through globalThis.__setQuotaFail
    globalThis.__isQuotaFail = () => quotaFail;
    let simSettings = {generalTrials: 500, directTrials: 20000, farmHours: 100, includeFriendLend: true, includeMega: true,
      minRecommendRank: 1, noviceCandidates: false, noviceMinLevel: 100, noviceMinIv: 80};
    let SIM_POLICY_VERSION = 3;
    let trialsSelected = 500;
    const expeditionExcluded = [];
    let game = {remaining: 2, bays: [{bay: 0, busy: false, theme: "dark", team: []}], undergroundBest: 0,
      undergroundPlates: false, dexEnd: 151, autoSwitch: true, battleKey: "bk1", contextKey: "ck1"};
    let simulationInputsValue = null;
    const calls = {workers: 0, render: [], posted: [], working: []};
    const workers = [];
    function simCandidateRules(settings = simSettings) {
      return {minRecommendRank: settings.minRecommendRank ?? 1, noviceCandidates: settings.noviceCandidates === true,
        noviceMinLevel: settings.noviceMinLevel ?? 100, noviceMinIv: settings.noviceMinIv ?? 80,
        includeMega: settings.includeMega !== false};
    }
    function simulatorEligibility() { return "expedition"; }
    function selectedSimulationTrials() { return trialsSelected; }
    function simulationInputs() { return simulationInputsValue; }
    function simulationButtonLabel() { return "최적화 라벨"; }
    function simCandidateShortageHint() { return ""; }
    function renderSavedRaid() {}
    function setFarmWorking(task) { calls.working.push(task); }
    function farmFeedback() { return {status: $("farm-status"), bar: $("farm-progress")}; }
    function clearSimulation() {}
    function expeditionTab() { return "recommend"; }
    function cloneLineupRoster(list) { return list; }
    function stopSimulation() { simulationWorker?.terminate?.(); simulationWorker = null; expeditionBackgroundRun = null; showExpeditionBackgroundStatus(); clearInterval(simulationTimer); }
    function renderSimulation(kind, result) {
      calls.render.push({kind, result, roster: candidates, frozen: Boolean(frozenExpedition)});
      $("#sim-status").textContent = "계산 상태";
    }
    function renderWithCalculationRoster(kind, result, list, lineupSnapshot) {
      const live = candidates, previous = simulationLineupSnapshot;
      try { candidates = list; simulationLineupSnapshot = lineupSnapshot; renderSimulation(kind, result); }
      finally { candidates = live; simulationLineupSnapshot = previous; }
    }
    function createSimulationWorker() {
      calls.workers++;
      const worker = {terminated: false, terminate() { this.terminated = true; },
        postMessage(message) { calls.posted.push(message); }, onmessage: null, onerror: null};
      workers.push(worker);
      return worker;
    }
    globalThis.__setQuotaFail = value => { quotaFail = value; };
    globalThis.__harness = {
      $, calls, workers,
      setTabId(value) { gameTab = {id: value}; },
      queueInputs(inputs) { simulationInputsValue = inputs; },
      setCandidates(list) { candidates = list; },
      get candidates() { return candidates; },
      setMode(value) { mode = value; },
      setGame(patch) { game = {...game, ...patch}; },
      setTrials(value) { trialsSelected = value; },
      setPolicy(value) { SIM_POLICY_VERSION = value; },
      setSettings(patch) { simSettings = {...simSettings, ...patch}; },
      setTheme(value) { $("#theme").value = value; },
      excludeThemes(values) { expeditionExcluded.length = 0; expeditionExcluded.push(...values); },
      get optimizationResults() { return optimizationResults; },
      get frozenExpedition() { return frozenExpedition; },
      get expeditionAutoArmed() { return expeditionAutoArmed; },
      get simulationWorker() { return simulationWorker; },
      keyFor(kind = "expedition-daily", options = {}) { return simulationResultKey(kind, false, options); },
      start(options) { startSimulation(false, null, options?.automatic === true); },
      clearCache(options) { return clearExpeditionCache(options); },
      cacheState() { return loadExpeditionCache(); },
      readEntry(key, kind) { return readExpeditionCacheEntry(key, kind); },
      persist(key, kind, result, list) { return persistExpeditionCacheEntry(key, kind, result, list); },
      hash(text) { return expeditionCacheTextHash(text); },
      parisDay(time) { return expeditionParisDayKey(time); },
      ageLabel(at) { return expeditionCacheAgeLabel(at); },
    };
    globalThis.__quota = {set(value) { quotaFail = value; }};
  `, context);
  const h = context.__harness;
  const api = {
    context, calls: h.calls, workers: h.workers, store, $, h,
    setQuotaFail: value => { context.__setQuotaFail(value); },
    queueInputs: inputs => h.queueInputs(inputs),
    setCandidates: list => h.setCandidates(list),
    setGame: patch => h.setGame(patch),
    setSettings: patch => h.setSettings(patch),
    keyFor: (kind, opts) => h.keyFor(kind, opts),
    start: opts => h.start(opts),
    clearCache: opts => h.clearCache(opts),
    candidates: () => h.candidates,
    optimizationResults: () => h.optimizationResults,
    frozenExpedition: () => h.frozenExpedition,
    cacheState: () => h.cacheState(),
  };
  vm.runInContext(slice(popupSrc, "function simulationExtensionVersion(", "function renderRaidDiagnostics(") + "\n" + cacheBlock + "\n" + keyBlock + "\n" + restoreBlock + "\n" + startBlock, context);
  return api;
}

const cacheStore = () => ({});
const dailyInputs = list => ({kind: "expedition-daily", candidates: list, bays: [{bay: 0, busy: false, theme: "dark", team: []}],
  remaining: 2, requests: [], from: 1, starts: [1]});
const dailyResult = () => ({plans: [{bay: 0, theme: "dark", team: [0, 1, 2], stage: "now", mean: 321, scenarios: [{mean: 321}]}],
  reserve: {count: 1}, remaining: 2, from: 1, trials: 500, objective: "floors", expectedFloors: 321});

test("cache key covers every expedition input the worker reads", () => {
  const api = harness();
  api.setCandidates(roster());
  const list = roster();
  api.setCandidates(list);
  const baseWithRoster = api.keyFor();
  // roster fields
  for (const [field, value] of [["level", 99], ["rank", 5], ["shiny", true], ["shinyBonus", 0.2], ["shinyBonusEstimated", true],
      ["statMult", 1.1], ["godStat", 0.05], ["lent", true], ["lootBonus", 0.15], ["away", true], ["usedToday", true],
      ["raidActive", true], ["rankKnown", false], ["ivPercent", 50], ["bannedMoves", ["flamethrower"]], ["taste", {h: "spe", up: {spe: 25}}],
      ["reservedBays", [1]]]) {
    const before = list[0][field];
    list[0][field] = value;
    assert.notEqual(api.keyFor(), baseWithRoster, "roster field " + field);
    list[0][field] = before;
  }
  list[0].expedition = false;
  assert.notEqual(api.keyFor(), baseWithRoster, "eligibility flag");
  list[0].expedition = true;
  list[0].guideUid = "other";
  assert.notEqual(api.keyFor(), baseWithRoster, "guideUid");
  list[0].guideUid = "u0";

  const settings = {generalTrials: 500, directTrials: 20000, farmHours: 100, includeFriendLend: true, includeMega: true,
    minRecommendRank: 1, noviceCandidates: false, noviceMinLevel: 100, noviceMinIv: 80};
  api.setSettings(settings);
  const fresh = api.keyFor();
  const change = (label, mutate, restore) => { mutate(); assert.notEqual(api.keyFor(), fresh, label); restore(); assert.equal(api.keyFor(), fresh, label + " restored"); };
  change("includeFriendLend", () => api.setSettings({...settings, includeFriendLend: false}), () => api.setSettings(settings));
  change("includeMega", () => api.setSettings({...settings, includeMega: false}), () => api.setSettings(settings));
  change("minRecommendRank", () => api.setSettings({...settings, minRecommendRank: 3}), () => api.setSettings(settings));
  change("noviceCandidates", () => api.setSettings({...settings, noviceCandidates: true}), () => api.setSettings(settings));
  change("trials", () => api.h.setTrials(100), () => api.h.setTrials(500));
  assert.notEqual(api.keyFor("expedition-daily", {trials: 500, automatic: true}), fresh, "automatic/quickRefresh flag");
  assert.notEqual(api.keyFor("expedition-daily", {trials: 200}), fresh, "trials flag");

  change("theme", () => { api.h.setTheme("all-themes"); }, () => { api.h.setTheme("daily"); });
  change("excluded themes", () => api.h.excludeThemes(["dark"]), () => api.h.excludeThemes([]));
  change("remaining", () => api.setGame({remaining: 1}), () => api.setGame({remaining: 2}));
  change("bays", () => api.setGame({bays: [{bay: 0, busy: false, theme: "volcanic", team: []}]}),
    () => api.setGame({bays: [{bay: 0, busy: false, theme: "dark", team: []}]}));
  change("numeric saved team", () => api.setGame({bays: [{bay:0,busy:false,theme:"dark",team:[0,1,2]}]}),
    () => api.setGame({bays: [{bay:0,busy:false,theme:"dark",team:[]}]}));
  api.setGame({bays:[{bay:0,busy:false,theme:"dark",team:[0,1,2]}]});
  const savedTeamKey = api.keyFor();
  api.setGame({bays:[{bay:0,busy:false,theme:"dark",team:[0,2,1]}]});
  assert.notEqual(api.keyFor(),savedTeamKey,"ordered saved team IDs, not merely team length");
  api.setGame({bays:[{bay:0,busy:false,theme:"dark",team:[]}]});
  change("readyAt", () => api.setGame({bays: [{bay:0, busy:false, theme:"dark", team:[], readyAt:123456}]}),
    () => api.setGame({bays: [{bay:0, busy:false, theme:"dark", team:[]}]}));
  change("dexEnd", () => api.setGame({dexEnd: 251}), () => api.setGame({dexEnd: 151}));
  change("autoSwitch", () => api.setGame({autoSwitch: false}), () => api.setGame({autoSwitch: true}));
  change("undergroundBest", () => api.setGame({undergroundBest: 40}), () => api.setGame({undergroundBest: 0}));
  change("undergroundPlates", () => api.setGame({undergroundPlates: true}), () => api.setGame({undergroundPlates: false}));
  api.setGame({battleKey: "bk2", contextKey: "ck2"});
  assert.equal(api.keyFor(), fresh, "display context does not invalidate expedition cache");
  api.setGame({battleKey: "bk1", contextKey: "ck1"});
  change("policy version", () => api.h.setPolicy(4), () => api.h.setPolicy(3));
  api.h.setTabId(8); assert.equal(api.keyFor(), fresh, "browser tab ID does not invalidate expedition cache"); api.h.setTabId(7);
  change("extension version", () => { api.context.chrome.runtime.getManifest = () => ({version: "9.9.9"}); },
    () => { api.context.chrome.runtime.getManifest = () => ({version: "0.5.29"}); });
  // Paris day boundary (friend lend reset) changes the day key.
  assert.notEqual(api.h.parisDay(Date.UTC(2026, 11, 31, 22, 59)), api.h.parisDay(Date.UTC(2026, 11, 31, 23, 1)));
  assert.equal(api.h.parisDay(Date.UTC(2026, 11, 31, 22, 59)), "2026-12-31");
  assert.equal(api.h.parisDay(Date.UTC(2026, 11, 31, 23, 1)), "2027-01-01");
  assert.equal(api.h.hash("same").length, 16);
  assert.notEqual(api.h.hash("a"), api.h.hash("b"));
});

test("cache hit restores the saved result without a worker and keeps the calculation roster", () => {
  const store = cacheStore();
  const first = harness(store);
  const list = roster();
  first.queueInputs(dailyInputs(list));
  first.setCandidates(list);
  first.start();
  assert.equal(first.calls.workers, 1, "first run starts a worker");
  first.workers[0].onmessage({data: {result: dailyResult()}});
  assert.equal(first.calls.render.length, 1);
  assert.equal(first.calls.posted[0].trials, 500);
  const entries = JSON.parse(store["pokecatch-guide.expedition-cache.v1"]).entries;
  assert.equal(entries.length, 1);
  assert.ok(entries[0].chars > 0 && entries[0].chars <= 600000);
  assert.equal(entries[0].roster[0].profile, undefined, "profile is not stored — rebuilt from gameData.dex");
  assert.ok(Number.isFinite(entries[0].at), "calculation time is stored");

  // Reopen the popup with the same localStorage, after changing game screen/tab: no worker.
  const second = harness(store);
  second.setGame({contextKey:"other-screen",battleKey:"other-battle"});
  second.h.setTabId(99);
  second.queueInputs(dailyInputs(list));
  second.setCandidates(list.map(mon => ({...mon, guideUid: mon.guideUid})));
  second.start();
  assert.equal(second.calls.workers, 0, "cache hit must not start a worker");
  assert.equal(second.calls.render.length, 1);
  const rendered = second.calls.render[0];
  assert.equal(rendered.kind, "expedition-daily");
  assert.equal(rendered.result.plans[0].mean, 321);
  assert.equal(rendered.roster[0].profile.name, "포켓몬0", "roster profile restored from dex");
  assert.equal(rendered.roster[0].rosterIndex, 0);
  assert.equal(rendered.frozen, true);
  const status = second.$("#sim-status").textContent;
  assert.ok(status.includes("저장된 결과 · 방금 전 계산"), status);
  assert.ok(status.includes("계산 시점 고정"));
  assert.equal(second.$("#simulate").textContent, "최적화 라벨");
  assert.equal(second.optimizationResults().size, 1);
  assert.equal(second.frozenExpedition().result.plans[0].mean, 321);
  assert.equal(second.candidates().length, 4, "live roster restored after cached render");
});

test("old cache schema is ignored even for the exact same input", () => {
  const store = cacheStore(), list = roster();
  const first = harness(store);
  first.setCandidates(list);
  first.queueInputs(dailyInputs(list));
  first.start();
  first.workers[0].onmessage({data:{result:dailyResult()}});
  const key = "pokecatch-guide.expedition-cache.v1";
  const stale = JSON.parse(store[key]);
  assert.equal(stale.v, 4);
  stale.v = 3;
  store[key] = JSON.stringify(stale);
  const second = harness(store);
  second.setCandidates(list);
  second.queueInputs(dailyInputs(list));
  second.start();
  assert.equal(second.calls.workers, 1, "old forecast needs recalculation");
});

test("a changed input misses the cache and recomputes", () => {
  const store = cacheStore();
  const first = harness(store);
  const list = roster();
  first.queueInputs(dailyInputs(list));
  first.setCandidates(list);
  first.start();
  first.workers[0].onmessage({data: {result: dailyResult()}});

  const second = harness(store);
  const changed = roster();
  changed[1].level = 99;
  second.queueInputs(dailyInputs(changed));
  second.setCandidates(changed);
  second.start();
  assert.equal(second.calls.workers, 1, "roster change must recompute");
  assert.equal(second.calls.render.length, 0);
});

test("cache storage failure (quota) never breaks the calculation and evicts oldest entries", () => {
  const store = cacheStore();
  const api = harness(store);
  const list = roster();
  api.queueInputs(dailyInputs(list));
  api.setCandidates(list);
  api.setQuotaFail(true);
  api.start();
  api.workers[0].onmessage({data: {result: dailyResult()}});
  assert.equal(api.calls.render.length, 1, "calculation result still renders when storage quota fails");
  assert.equal(store["pokecatch-guide.expedition-cache.v1"], undefined);

  const ok = harness(cacheStore());
  for (let i = 0; i < 11; i++) {
    ok.h.persist("key-" + i, "expedition-daily", {plans: [], marker: i}, roster());
  }
  const state = ok.cacheState();
  assert.equal(state.entries.length, 8, "entry count is capped");
  assert.deepEqual(Array.from(state.entries, entry => entry.result.marker), [3, 4, 5, 6, 7, 8, 9, 10], "oldest entries are evicted first");
  const listed = JSON.parse(ok.store["pokecatch-guide.expedition-cache.v1"]).entries;
  assert.equal(listed.length, 8);
  // an oversized entry is skipped without throwing
  assert.equal(ok.h.persist("huge", "expedition-daily", {blob: "x".repeat(700000)}, roster()), false);
  // entries are also trimmed by total size budget
  for (let i = 0; i < 6; i++) ok.h.persist("big-" + i, "expedition-daily", {blob: "y".repeat(400000), n: i}, []);
  assert.ok(ok.cacheState().entries.reduce((sum, entry) => sum + entry.chars, 0) <= 1500000);
});

test("cache clear removes stored entries, resets the view and recalculates when possible", () => {
  const store = cacheStore();
  const api = harness(store);
  const list = roster();
  api.queueInputs(dailyInputs(list));
  api.setCandidates(list);
  api.start();
  api.workers[0].onmessage({data: {result: dailyResult()}});
  assert.ok(store["pokecatch-guide.expedition-cache.v1"]);
  assert.equal(api.optimizationResults().size, 1);
  assert.ok(api.frozenExpedition());
  const workersBefore = api.calls.workers;
  api.clearCache({recalculate: false});
  assert.equal(store["pokecatch-guide.expedition-cache.v1"], undefined, "stored cache deleted");
  assert.equal(api.optimizationResults().size, 0);
  assert.equal(api.frozenExpedition(), null);
  assert.equal(api.calls.workers, workersBefore, "no recalculation when disabled");
  api.clearCache({recalculate: true});
  assert.equal(api.calls.workers, workersBefore + 1, "clearing recalculates right away");
});

test("cache button is present in the extension UI, wired in popup.js and synced to Safari", () => {
  assert.match(popupHtml, /<button type="button" id="simulate">최적화<\/button>\s*<button type="button" id="sim-exp-cache-clear"[^>]*hidden>캐시 지우기<\/button>/);
  assert.ok(popupHtml.indexOf('id="sim-exp-cache-clear"') < popupHtml.indexOf('id="lineup-blank"'));
  assert.match(popupCss, /#simulation #sim-actions > #sim-exp-cache-clear \{/);
  assert.ok(popupJs.includes('$("#sim-exp-cache-clear")?.addEventListener("click"'));
  assert.ok(popupJs.includes("clearExpeditionCache({recalculate: true})"));
  for (const marker of ["const expeditionCacheStorageKey = \"pokecatch-guide.expedition-cache.v1\";",
      "function showCachedExpeditionResult(", "function persistExpeditionCacheEntry(", "function clearExpeditionCache(",
      "function simulationResultKey(kind = teamComparisonKind(), level100 = false,"]) {
    assert.ok(safari.includes(marker), "Safari userscript carries " + marker);
  }
  assert.ok(safari.includes("return safariSimulationWorker(safariSimulation);"), "Safari worker patch is kept");
  assert.ok(safari.includes("id=\\\"sim-exp-cache-clear\\\""), "Safari markup carries the cache clear button");
  assert.ok(safari.includes("#simulation #sim-actions > #sim-exp-cache-clear {"), "Safari CSS carries the cache clear style");
  // The embedded panel equals the extension source with only the two known Safari-only patches.
  const patched = popupSrc
    .replace('function createSimulationWorker() {\n  return new Worker("simulation-worker.js");\n}',
      'function createSimulationWorker() {\n  return safariSimulationWorker(safariSimulation);\n}')
    .replace('    timedMega: Boolean(inputs.screen.timedMega),\n    worldBoss: Boolean(inputs.screen.worldBoss),',
      '    timedMega: Boolean(inputs.screen.timedMega),\n'
      + '    mobileContext: raidResultScreen({...game.screen, chroma:inputs.screen.chroma}, raidOpponentStage({...inputs.screen,tier:inputs.threat.tier}, inputs.kind), inputs.kind),\n'
      + '    worldBoss: Boolean(inputs.screen.worldBoss),');
  assert.ok(safari.includes(patched), "Safari embedded simulation-popup is in sync with the extension source");
});

// ---------------------------------------------------------------- stagger comparison
function workerContext() {
  const context = vm.createContext({console, self: {postMessage() {}}});
  context.importScripts = (...files) => {
    for (const file of files) vm.runInContext(fs.readFileSync(path.join(root, "extension", file), "utf8"), context, {filename: file});
  };
  const api = vm.runInContext(workerSrc + `
    trials = 5;
    ({themes, expeditionBaselineMon, pkcDrainTask, adaptiveExpeditionPlan, dailyExpeditionRequests,
      staggerExpeditionDraws, dailyExpeditionPaths})
  `, context, {filename: "simulation-worker.js"});
  return {context, api};
}
const {api: workerApi} = workerContext();
const themeKeys = Object.keys(workerApi.themes);

function runStagger({remaining, bayCount, floors = [], entries = 30, laterBays = [], starts = [1], excludedThemes = []}) {
  const keys = themeKeys.filter(key => !excludedThemes.includes(key));
  const values = {};
  themeKeys.forEach((key, index) => { values[key] = floors[index] ?? 300; });
  const candidates = Array.from({length: entries}, (_, i) => ({mon: {
    ...workerApi.expeditionBaselineMon(3), rosterIndex: 100 + i, uid: "u" + i, key: "u" + i, expedition: true}}));
  const bays = Array.from({length: bayCount}, (_, bay) => ({bay, busy: false, theme: themeKeys[bay]}));
  bays.push(...laterBays);
  return workerApi.pkcDrainTask(workerApi.adaptiveExpeditionPlan({
    data: {kind: "expedition-daily", bays, excludedThemes}, remaining, from: 1, starts,
    requests: workerApi.dailyExpeditionRequests(bays, remaining), entries: candidates, keys,
    ranked: new Map(keys.map(theme => [theme, candidates])),
    id: entry => entry.mon.rosterIndex, score: () => 1, compatible: () => true, report: () => {},
    sample: function* (theme, _team, count) {
      return {mean: values[theme], trials: count, clearedFloors: Array(count).fill(values[theme])};
    },
  }));
}

test("stagger draws respect own/shown/saved themes and enumerate nonadjacent conditional pairs", () => {
  const keys = ["a", "b", "c", "d", "e", "f"];
  const bays = [{bay:0,theme:"a",busy:false},{bay:1,theme:"b",busy:false}];
  const draws = workerApi.staggerExpeditionDraws(keys, bays, [0,1]);
  const pairs = Array.from(draws, state => state.map(bay => bay.theme).join(""));
  assert.equal(new Set(pairs).size, 12, "all 4x3 distinct conditional pairs are covered");
  assert.ok(pairs.includes("ce") && pairs.includes("ec"), "nonadjacent ordered pairs included");
  assert.ok(pairs.every(pair => !pair.includes("a") && !pair.includes("b") && pair[0] !== pair[1]));
  const busy = [...bays, {bay:2,theme:"c",busy:true,nextTheme:"d"}];
  const single = workerApi.staggerExpeditionDraws(keys, busy, [0]);
  assert.deepEqual(Array.from(single, state => state[0].theme).sort(), ["e","f"]);
  assert.ok(single.every(state => state[1].theme === "b" && state[2].busy && state[2].nextTheme === "d"));
  assert.deepEqual(Array.from(workerApi.staggerExpeditionDraws(keys, busy, [])), []);
});
test("stagger comparison is skipped when only one trip remains and rows cover every first-wave size", () => {
  const one = runStagger({remaining: 1, bayCount: 2});
  assert.equal(one.stagger, undefined, "remaining=1 has no split");
  assert.equal(one.plans.length, 1);

  for (const remaining of [4, 5, 10]) {
    const result = runStagger({remaining, bayCount: 4, floors: [280, 339, 322, 316]});
    assert.ok(result.stagger, "remaining=" + remaining + " produces a comparison");
    const rows = result.stagger.rows;
    assert.deepEqual(Array.from(rows, row => row.firstWave).sort((a, b) => a - b), [1, 2, 3, 4]);
    assert.equal(rows.filter(row => row.baseline).length, 1);
    assert.equal(rows.filter(row => row.selected).length, 1);
    const baseline = rows.find(row => row.baseline);
    assert.equal(baseline.firstWave, 4);
    assert.ok(Math.abs(baseline.expectedRuns - remaining) < 1e-6, "baseline covers all remaining trips");
    for (const row of rows.filter(entry => !entry.baseline)) {
      assert.ok(Math.abs(row.expectedRuns - remaining) < 1e-6, "stagger row covers all remaining trips");
      assert.ok(Number.isFinite(row.expectedFloors) && Number.isFinite(row.expectedValue));
      assert.ok(row.lootTotal && Number.isFinite(row.lootTotal.rare));
      assert.equal(row.heldOverThemes.length, 4 - row.firstWave);
    }
  }
});

test("stagger selection rule: expected value first, within 0.5% fewer first-wave teams, baseline stays unless clearly better", () => {
  const tolerance = 0.005;
  const checkRule = (result) => {
    const rows = result.stagger.rows;
    const baseline = rows.find(row => row.baseline);
    const alternatives = rows.filter(row => !row.baseline);
    const max = Math.max(...alternatives.map(row => row.expectedFloors));
    const within = alternatives.filter(row => row.expectedFloors >= max - max * tolerance && row.expectedFloors > baseline.expectedFloors * (1 + tolerance))
      .sort((a, b) => a.firstWave - b.firstWave || b.expectedFloors - a.expectedFloors);
    const expected = within.length && within[0].expectedFloors > baseline.expectedFloors * (1 + tolerance) ? within[0] : baseline;
    assert.equal(rows.find(row => row.selected), expected,
      `selected firstWave=${rows.find(row => row.selected).firstWave}, expected=${expected.firstWave}`);
  };

  // Ties: all themes equal → baseline is not beaten beyond tolerance, so the default stays.
  const tied = runStagger({remaining: 5, bayCount: 4});
  assert.equal(tied.stagger.selectedFirstWave, 4);
  assert.equal(tied.plans.length, 4, "default full assignment is unchanged");
  checkRule(tied);

  // If the four visible themes are weak and new themes are strong, waiting
  // can discover a better theme even with exactly four trips remaining.
  const weak = runStagger({remaining:4, bayCount:4, floors:themeKeys.map(()=>100)});
  const better = runStagger({remaining:4, bayCount:4, floors:themeKeys.map((_,i)=>i<4?100:900)});
  assert.equal(weak.stagger.selectedFirstWave, 4);
  assert.ok(better.stagger.selectedFirstWave < 4, "fresh themes can now replace held-over themes");
  assert.ok(better.expectedFloors > 400);
  assert.equal(better.plans.length, better.stagger.selectedFirstWave);
  assert.equal(better.reserve.count, 4 - better.stagger.selectedFirstWave);
  assert.ok(Math.abs(better.expectedFloors - better.stagger.rows.find(row => row.selected).expectedFloors) < 1e-6);
  checkRule(better);

  // With a future trip, all-at-once gets the same fresh-theme selection
  // opportunity; a strong new theme doesn't automatically make split win.
  checkRule(runStagger({remaining:5, bayCount:4, floors:[280,300,300,300,800]}));

});

test("stagger loot is one common start floor; excluded fresh themes are not rerolled", () => {
  const base = runStagger({remaining:4,bayCount:4,starts:[1],floors:themeKeys.map((_,i)=>i<4?100:900)});
  const many = runStagger({remaining:4,bayCount:4,starts:[1,25,50,100,150],floors:themeKeys.map((_,i)=>i<4?100:900)});
  assert.equal(many.stagger.lootFrom, 1);
  assert.deepEqual(JSON.stringify(many.stagger.rows.map(row => row.lootTotal)), JSON.stringify(base.stagger.rows.map(row => row.lootTotal)));
  const chosen = many.stagger.rows.find(row => row.selected);
  for (const grade of ["rare","legendary","mega","uncommon"]) assert.ok(Math.abs(chosen.lootTotal[grade] - many.loot.find(row=>row.from===1)[grade]) < 1e-6);
  const excluded = runStagger({remaining:4,bayCount:4,floors:themeKeys.map((_,i)=>i<4?100:900),excludedThemes:themeKeys.slice(4)});
  assert.equal(excluded.stagger.selectedFirstWave, 4, "excluded strong themes cannot increase split value");
  assert.ok(excluded.stagger.rows.filter(row => !row.baseline).every(row => row.expectedFloors <= 400));
});
test("stagger comparison only runs for expedition-daily (not raid-aware or audit scenarios)", () => {
  const planSrc = fs.readFileSync(path.join(root, "extension/expedition-daily-plan.js"), "utf8");
  assert.ok(planSrc.includes('if (data.kind === "expedition-daily" && !data.auditPaths && remaining > 1) {'),
    "planner gates the split comparison to expedition-daily without audit paths");
  assert.ok(planSrc.includes("const selectedStagger = best.selectedStagger ?? null;"));
  assert.ok(planSrc.includes("...(stagger ? {stagger} : {}),"), "result carries the comparison only when computed");
});

test("daily expedition result renders the stagger comparison and keeps the existing card text", () => {
  assert.ok(popupSrc.includes("분할 배정 비교"), "comparison block title");
  assert.ok(popupSrc.includes("분할 배정 추천"), "recommended split title");
  assert.ok(popupSrc.includes("기대 원석(드묾+)"), "expected loot in the comparison");
  assert.ok(popupSrc.includes("분할 후 다음 사이클 편성"), "reserve card label when a split is recommended");
  assert.ok(popupSrc.includes("분할 배정은 기존·새 테마의 첫 개방을 비교하고 이후 경로는 균등 추첨으로 가정해요."), "help text");
  assert.ok(popupSrc.includes("결과의 member id는 계산 당시 후보 배열의 rosterIndex다."), "cache restore comment");
  assert.ok(safari.includes("function staggerExpeditionDraws("), "Safari worker copies the stagger helper");
  assert.ok(fs.readFileSync(path.join(root, "extension/expedition-daily-plan.js"), "utf8").includes("staggerExpeditionDraws(allThemes, data.bays ?? [], waveBays, limit)"));
});

test("unfinished expedition journal survives panel reload and transient context changes, but not changed worker inputs", () => {
  const store = cacheStore(), first = harness(store), list = roster();
  first.queueInputs(dailyInputs(list));
  first.setCandidates(list);
  first.start();
  const journal = [["0123456789abcdef", [[120, 1000], [130, 2000]]]];
  first.workers[0].onmessage({data: {expeditionCheckpoint: journal}});
  assert.equal(first.workers[0].terminated, false, "checkpoint is not a completed result");
  assert.match(first.$("#sim-status").textContent, /중간 저장 2표본/);
  const saved = JSON.parse(store["pokecatch-guide.expedition-resume.v1"]);
  assert.equal(saved.groups[0][1].length, 2);
  assert.equal(store["pokecatch-guide.expedition-cache.v1"], undefined);

  // Reopen after offline/visibility refresh; display context and browser tab ID may differ.
  const second = harness(store);
  second.setGame({contextKey:"offline-refresh", battleKey:"screen-reconnected"});
  second.h.setTabId(8);
  second.setCandidates(list);
  second.queueInputs(dailyInputs(list));
  second.start();
  assert.equal(second.calls.workers, 1, "resume must execute the unfinished request, not render a partial result");
  assert.deepEqual(JSON.parse(JSON.stringify(second.calls.posted[0].expeditionResume.groups)), journal);
  assert.match(second.$("#sim-status").textContent, /이어서 계산/);

  const third = harness(store);
  third.h.setTrials(200);
  third.setCandidates(list);
  third.queueInputs(dailyInputs(list));
  third.start();
  assert.equal(third.calls.posted[0].expeditionResume.groups.length, 0, "different trial count invalidates checkpoint");

  second.workers[0].onmessage({data: {result: dailyResult()}});
  assert.equal(store["pokecatch-guide.expedition-resume.v1"], undefined, "successful final cache removes matching journal");
  assert.ok(store["pokecatch-guide.expedition-cache.v1"]);
});

test("checkpoint storage unavailable never aborts an expedition and cache clear removes unfinished work", () => {
  const store = cacheStore(), api = harness(store), list = roster();
  api.setCandidates(list); api.queueInputs(dailyInputs(list)); api.start();
  api.setQuotaFail(true);
  api.workers[0].onmessage({data:{expeditionCheckpoint:[["0123456789abcdef",[[100]]]]}});
  assert.equal(api.workers[0].terminated,false);
  assert.match(api.$("#sim-status").textContent, /중간 저장 공간 부족/);
  api.setQuotaFail(false);
  api.workers[0].onmessage({data:{expeditionCheckpoint:[["0123456789abcdef",[[100],[101]]]]}});
  assert.ok(store["pokecatch-guide.expedition-resume.v1"]);
  api.clearCache({recalculate:false});
  assert.equal(store["pokecatch-guide.expedition-resume.v1"],undefined);
});

test("screen wake lock is best effort, released on cancellation and reacquired after visibility changes", async () => {
  const block = slice(popupSrc, "let expeditionWakeCleanup", "function cancelFarmSimulation");
  const handlers = new Map(), locks = [];
  const doc = {hidden:false, addEventListener:(k,v)=>handlers.set(k,v), removeEventListener:k=>handlers.delete(k)};
  const context = vm.createContext({document:doc, navigator:{wakeLock:{request:async ()=> {
    const lock = {released:false, release() { this.released = true; }};
    locks.push(lock); return lock;
  }}}, clearInterval() {}, console});
  const api = vm.runInContext("let simulationWorker={terminate(){}}, simulationTimer;\n"+block+
    "\n({start:()=>keepExpeditionScreenAwake(simulationWorker),stop:stopSimulation})",context);
  api.start();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(locks.length,1);
  locks[0].released = true;
  doc.hidden = false;
  await handlers.get("visibilitychange")();
  assert.equal(locks.length,2);
  api.stop();
  assert.equal(locks[1].released,true);
  assert.equal(handlers.size,0);
  assert.ok(safari.includes("addEventListener: gameDocument.addEventListener?.bind(gameDocument)"));
  assert.ok(safari.includes(block));
});

test("expedition background run continues saving after leaving the screen and completes without rendering into another activity", () => {
  const store = cacheStore(), api = harness(store), list = roster();
  api.setCandidates(list); api.queueInputs(dailyInputs(list)); api.start();
  const worker = api.workers[0];
  api.h.setMode("elite");
  worker.onmessage({data:{searchProgress:{stage:"검증",done:5,total:10,fraction:.5}}});
  worker.onmessage({data:{expeditionCheckpoint:[["0123456789abcdef",[[100],[101]]]]}});
  assert.equal(worker.terminated,false);
  assert.match(api.$("#exp-background-status").textContent,/중간 저장 2표본/);
  assert.ok(store["pokecatch-guide.expedition-resume.v1"]);
  worker.onmessage({data:{result:dailyResult()}});
  assert.equal(api.calls.render.length,0,"do not draw an expedition result into an elite screen");
  assert.ok(store["pokecatch-guide.expedition-cache.v1"]);
  assert.equal(store["pokecatch-guide.expedition-resume.v1"],undefined);
  assert.match(api.$("#exp-background-status").textContent,/계산 완료/);
  api.h.setMode("expedition"); api.start();
  assert.equal(api.calls.workers,1,"returning to expedition restores the finished result without another worker");
});
test("navigation reset preserves an active expedition worker, explicit cancel still stops it", () => {
  assert.match(popupSrc,/function clearSimulation\(\{preserveExpedition = false\} = \{\}\) \{\s*if \(!preserveExpedition \|\| !expeditionBackgroundRun\) stopSimulation\(\)/);
  assert.match(popupJs,/function render\(\) \{[\s\S]*?resetSimulation\(\{preserveExpedition: true\}\)/);
  assert.match(popupJs,/function disconnectGame\([\s\S]*?resetSimulation\(\{preserveExpedition: true\}\)/);
  assert.match(popupJs,/if \(expeditionBackgroundRun && !expeditionRunVisible\(\)\) return;/);
});

test("expedition shows one overall estimate, keeps it monotonic, and clears running state on completion", () => {
  const api=harness(cacheStore()),list=roster();
  api.setCandidates(list);api.queueInputs(dailyInputs(list));api.start();
  const worker=api.workers[0], notice=api.$("#exp-background-status"), bar=api.$("#sim-progress");
  assert.equal(notice.hidden,true);
  assert.equal(notice.dataset.running,"true");
  worker.onmessage({data:{searchProgress:{stage:"검증 표본",done:800,total:1000,fraction:.45}}});
  assert.match(api.$("#sim-status").textContent,/전체 약 45%/);
  assert.doesNotMatch(api.$("#sim-status").textContent,/현재 단계|800\/1,000/);
  assert.equal(bar.value,.45);
  api.h.setMode("elite");
  worker.onmessage({data:{searchProgress:{stage:"다음 테마",done:10,total:100,fraction:.5}}});
  assert.equal(notice.hidden,false);
  assert.match(notice.textContent,/전체 약 50%/);
  api.h.setMode("expedition");
  worker.onmessage({data:{searchProgress:{stage:"다음 단계",done:0,total:0,fraction:.2}}});
  assert.equal(notice.hidden,true);
  assert.equal(bar.value,.5);
  assert.match(api.$("#sim-status").textContent,/전체 약 50%/);
  worker.onmessage({data:{searchProgress:{stage:"출전 순서",done:0,total:0,fraction:1}}});
  assert.equal(bar.value,.99);
  worker.onmessage({data:{result:dailyResult()}});
  assert.equal(notice.dataset.running,"false");
  assert.equal(bar.hidden,true);
});

test("weighted slot progress reserves most work for the final verification and accounts for both slots", () => {
  const messages=[];
  const context=vm.createContext({self:{postMessage:m=>messages.push(m)}, Math, Number});
  const block=slice(workerSrc,"const expeditionSlotWeights", "function dice(");
  const make=vm.runInContext(block+"\n(searchProgress)",context);
  const stages=["개체","편성","유력","최종"], weights=[.05,.15,.10,.70];
  const a=make(stages,0,3,"1번 슬롯",weights,[0,.45]);
  const b=make(stages,1,3,"2번 슬롯",weights,[.45,.9]);
  a(3,0,10400); a(3,10400,10400); b(0,0,27); b(3,5200,10400);
  const values=messages.map(m=>m.searchProgress.fraction);
  assert.ok(values[0]<.15 && values[1]<=.45+1e-9);
  assert.equal(values[2],.45);
  assert.ok(values[3]>.7 && values[3]<.9);
  assert.ok(safari.includes(block));
  assert.ok(safari.includes('launch.toggleAttribute("data-expedition-running", running)'));
  assert.ok(safari.includes('attributeFilter: ["data-running"]'));
  assert.ok(safari.includes('.pkc-mobile-launch[data-expedition-running] > span'));
});

test("shared calculation indicator stays active for independent jobs and hidden notices never duplicate visible status", () => {
  const api = harness(cacheStore());
  const notice = api.$("#exp-background-status");
  const set = vm.runInContext("setCalculationActivity", api.context);
  const refresh = vm.runInContext("refreshCalculationNotice", api.context);
  let tradeHidden = false;
  const tradeStatus = {closest: () => tradeHidden ? {} : null};
  const simStatus = {closest: () => null};
  set("simulation", "엘리트 · 전체 약 35%", simStatus);
  set("shiny-trade", "교환 · 전체 약 20%", tradeStatus);
  assert.equal(notice.hidden, true);
  assert.equal(notice.dataset.running, "true");
  tradeHidden = true;
  refresh();
  assert.equal(notice.hidden, false);
  assert.equal(notice.textContent, "교환 · 전체 약 20%");
  set("simulation", null);
  assert.equal(notice.dataset.running, "true", "one finished job cannot clear a different worker");
  set("shiny-trade", null);
  assert.equal(notice.dataset.running, "false");
  assert.equal(notice.hidden, true);
  assert.ok(safari.includes('계산 중 · 가이드 펼치기'));
});
