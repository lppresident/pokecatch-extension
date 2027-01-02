// Regression: the 1.5s refreshGame() poll must not cancel a running legendaryMega
// (or other) simulation just because incidental data changed (friend-lend cache
// timestamp/content, throw counter, trade view). A real fight change (boss, tier,
// shiny stage, tab switch) still stops and resets the calculation.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
const popupJs = fs.readFileSync(path.join(root, "extension/popup.js"), "utf8");
const rosterJs = fs.readFileSync(path.join(root, "extension/roster.js"), "utf8");

const pick = (s, start, end) => {
  const a = s.indexOf(start), b = s.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `missing slice ${start} .. ${end}`);
  return s.slice(a, b);
};
const dayKey = (time = Date.now()) => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
}).format(time);

const CACHE_KEY = "pkcg-friend-lend-v1";
const SAVE_KEY = "gachamon-save-v1";

function baseSave() {
  return {
    fmt: 2,
    mz: {m: [{uid: "u1", id: 25, level: 100, rank: 0, shiny: 0}, {uid: "u2", id: 6, level: 100, rank: 0, shiny: 0}]},
    team: ["u1", "u2"], eventTeams: {}, dex: {}, adv: {}, elite: {}, items: {},
    link: null, mega: {}, under: {},
    fl: {
      day: dayKey(), raid: 0, used: {}, under: {}, steps: {},
      fp: {friendA: [12, "2026-12-01"], friendB: [50, "2026-12-02"]},
      copies: {},
    },
  };
}
// What the Safari content-world collector writes (friends without the roster's `since`, offers without `sb`).
function cachePayload({updatedAt, level = 1, points = 12}) {
  return {
    v: 1, updatedAt, source: "picker-dom",
    offers: [{
      uid: "f:friendA:ma1", monUid: "ma1", id: 149, level: 100, shiny: false, rank: 0,
      taste: null, friendUid: "friendA", friendName: "민수", source: "picker", points,
    }],
    friends: {friendA: {name: "민수", level, levelName: "울트라 친구", lootHint: 0.1, points}},
  };
}

function rosterContext(store, {query} = {}) {
  const document = {
    hidden: false,
    querySelector: selector => (query?.(selector)) ?? null,
    querySelectorAll: () => [],
    getElementById: () => null,
  };
  const window = {addEventListener() {}, removeEventListener() {}, dispatchEvent() {}};
  const context = vm.createContext({
    console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error,
    localStorage: {
      getItem: key => (Object.hasOwn(store, key) ? store[key] : null),
      setItem: (key, value) => { store[key] = String(value); },
      removeItem: key => { delete store[key]; },
    },
    document, location: {origin: "https://pokecatch-online.app", href: "https://pokecatch-online.app/"},
    setTimeout, clearTimeout, performance: {now: () => Date.now()}, navigator: {},
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    URLSearchParams, window,
  });
  // The Safari userscript bundles readGameRoster inside an IIFE wrapper that closes over the game document.
  const wrapper = pick(safari, "const {readGameRoster, readFarmMeterSnapshot} = ((document) => {", "})(gameDocument);")
    .replace("const {readGameRoster, readFarmMeterSnapshot} =", "this.rosterModule =") + "})(document);";
  vm.runInContext(wrapper + "\nthis.roster = this.rosterModule.readGameRoster;", context);
  return context;
}

const PINNED = Object.freeze({mode: "elite", target: 73831, zone: 73831, tier: 5, chroma: null,
  legendaryMega: true, worldBoss: false, region: "kalos", title: "원시그란돈"});

function readRoster(context, pinnedSimulation = PINNED, knownContext = null) {
  return context.roster({}, [], null, {}, knownContext, false, null, {}, {}, false, false, pinnedSimulation, false, false);
}

test("roster: a rewritten friend-lend cache timestamp keeps the context key (no false screen change)", () => {
  const store = {[SAVE_KEY]: JSON.stringify(baseSave())};
  store[CACHE_KEY] = JSON.stringify(cachePayload({updatedAt: 1000}));
  const context = rosterContext(store);

  const first = readRoster(context);
  assert.ok(first.contextKey && first.battleKey, "keys are returned");
  assert.equal(first.screen.fixed, true);
  assert.equal(first.screen.legendaryMega, true);

  // The 1.5s poll asks with the previous key: nothing changed.
  const steady = readRoster(context, PINNED, first.contextKey);
  assert.equal(steady.unchanged, true);

  // The page re-scrapes and the collector rewrites the cache (same data, new timestamp).
  store[CACHE_KEY] = JSON.stringify(cachePayload({updatedAt: Date.now() + 5000}));
  const polluted = readRoster(context, PINNED, first.contextKey);
  assert.equal(polluted.unchanged, true, "a cache timestamp rewrite must not look like a new screen");

  // Roster-shaped rewrite (with `since`/`sb`) of the same data is also quiet on the next poll.
  const rewritten = JSON.parse(store[CACHE_KEY]);
  assert.ok(rewritten.updatedAt > 1000);
  assert.equal(readRoster(context, PINNED, polluted.contextKey).unchanged, true);
});

test("roster: real friend-lend data changes contextKey but never battleKey", () => {
  const store = {[SAVE_KEY]: JSON.stringify(baseSave())};
  store[CACHE_KEY] = JSON.stringify(cachePayload({updatedAt: 1000}));
  const context = rosterContext(store);
  const first = readRoster(context);

  // Friend reaches a higher friendship level: bonus/loot changes -> contextKey changes.
  store[CACHE_KEY] = JSON.stringify(cachePayload({updatedAt: Date.now() + 1000, level: 4}));
  const upgraded = readRoster(context, PINNED, first.contextKey);
  assert.equal(upgraded.unchanged, undefined);
  assert.notEqual(upgraded.contextKey, first.contextKey, "lending level change is visible data");
  assert.equal(upgraded.battleKey, first.battleKey, "the simulated boss did not change");

  // Friendship points in the save change too.
  const save = baseSave();
  save.fl.fp.friendA = [17, "2026-12-01"];
  store[SAVE_KEY] = JSON.stringify(save);
  const points = readRoster(context, PINNED, upgraded.contextKey);
  assert.notEqual(points.contextKey, upgraded.contextKey);
  assert.equal(points.battleKey, upgraded.battleKey);

  // And the updated friendship points are what the next read exposes.
  assert.equal(points.friendLend.fp.friendA[0], 17);
});

test("roster: the world-boss throw counter changes contextKey but not battleKey", () => {
  const save = baseSave();
  save.adv = {zone: {id: 493, foe: 493, level: 100}};
  save.wb = {fight: {n: 1, fallAt: Date.now()}, tryEd: 1, caught: 0};
  save.legTries = {493: 3};
  const store = {[SAVE_KEY]: JSON.stringify(save)};
  const context = rosterContext(store, {query: selector => selector === "#screen-adventure.active" ? {} : null});

  const first = readRoster(context, null);
  assert.equal(first.screen.worldBoss, true);
  assert.equal(first.screen.throws, 3);

  save.legTries[493] = 4;
  store[SAVE_KEY] = JSON.stringify(save);
  const thrown = readRoster(context, null, first.contextKey);
  assert.equal(thrown.unchanged, undefined, "display data changed");
  assert.notEqual(thrown.contextKey, first.contextKey, "throws counter is shown");
  assert.equal(thrown.battleKey, first.battleKey, "Arceus capture fight is still the same");
});

test("roster: changing the pinned boss, stage or shiny stage changes battleKey", () => {
  const store = {[SAVE_KEY]: JSON.stringify(baseSave())};
  store[CACHE_KEY] = JSON.stringify(cachePayload({updatedAt: 1000}));
  const context = rosterContext(store);
  const base = readRoster(context);

  const otherBoss = readRoster(context, {...PINNED, target: 70801, zone: 70801, title: "메가후딘"});
  assert.notEqual(otherBoss.battleKey, base.battleKey, "another boss");

  const lowerTier = readRoster(context, {...PINNED, tier: 4});
  assert.notEqual(lowerTier.battleKey, base.battleKey, "another elite stage");

  const shinyCapture = readRoster(context, {...PINNED, mode: "capture", tier: 5, chroma: 2});
  assert.notEqual(shinyCapture.battleKey, base.battleKey, "shiny capture stage");

  const unfixed = readRoster(context, null);
  assert.notEqual(unfixed.battleKey, base.battleKey, "boss no longer pinned");
});

// ---- popup readGame: keep the running worker when only incidental data changed ----
function popupHarness({pinned, tabId = 1}) {
  const store = {[SAVE_KEY]: JSON.stringify(baseSave())};
  store[CACHE_KEY] = JSON.stringify(cachePayload({updatedAt: 1000}));
  const roster = rosterContext(store);
  const renderCalls = [];
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) {
      const node = {id, hidden: false, disabled: false, textContent: "", value: "", open: false,
        options: [{value: ""}], dataset: {}, attributes: {},
        replaceChildren(first) { this.options = first === undefined ? [] : [first]; },
        setAttribute(name, value) { this.attributes[name] = value; }, removeAttribute(name) { delete this.attributes[name]; }};
      elements.set(id, node);
    }
    return elements.get(id);
  };
  const tab = {id: tabId, windowId: 1, url: "https://pokecatch-online.app/"};
  const state = {pinned, safariNeedsRender: false, renderCalls: 0, terminated: 0};
  const context = vm.createContext({
    console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean, Promise,
    setTimeout, clearTimeout, CustomEvent: class {},
    chrome: {
      tabs: {query: async () => [tab], get: async () => tab},
      scripting: {executeScript: async ({func, args}) => [{result: func(...args)}]},
    },
    document: roster.document,
    $: selector => element(selector),
    gameOrigins: new Set(["https://pokecatch-online.app", "https://pokecatch-online.netlify.app"]),
    gameTabAllowed: tab => Boolean(tab?.id && tab.url && ["https://pokecatch-online.app", "https://pokecatch-online.netlify.app"].includes(new URL(tab.url).origin)),
    attachedGameTab: null, inlineDailyRegion: null,
    zoneRegions: {}, simulationData: {progress: []}, shinyDexData: null, timedMegaRaids: {}, farmLeagueStarts: {}, adventureItemData: {},
    megaRotation: {enabled: () => false, render() {}},
    legendMegaRaidPanel: {refresh: async () => null, render() {}, model: () => null},
    readGameRoster: roster.roster,
    fixedSimulationActive: true,
    get fixedBoss() { return state.pinned?.target ?? null; },
    fixedSimulationScreen: () => state.pinned,
    bossAnalysisPinnedScreen: () => state.pinned,
    fixedBossInfo: () => null,
    bossAnalysisMode: () => null,
    bossAnalysisActive: () => true,
    resetFixedOpponentOverride() {},
    syncFarmMeter() {}, placeDaycarePanel() {}, savedRaid: null, renderSavedRaid() {}, loadSavedRaid() {},
    gameData: {dex: new Proxy({}, {get: () => ({name: "포켓몬", types: ["노말"]})})},
    makeEliteThreat: screen => ["elite", "capture", "daily-raid"].includes(screen?.mode)
      ? {target: {name: screen.title || "보스"}, tier: screen.tier ?? null, available: []} : null,
    unlockedExpeditionStarts: () => [1], addOption: (select, label, value) => { select.options.push({value, textContent: label}); },
    setupDexView: () => () => {}, updateDex: null,
    shinyTradePanel: {update() {}, updateQuota() {}},
    showingGrowth: () => false, expeditionAutoArmed: false, frozenExpedition: null,
    renderExpeditionStatus() {}, renderExpeditionPreview() {}, renderAdventureRewards() {}, renderEventRules() {},
    renderFriendLendSummary() {}, renderLegendHistory() {}, disconnectGame() {},
    // render() -> resetSimulation() -> clearSimulation() -> stopSimulation() -> terminate() in the real popup.
    render() { state.renderCalls++; context.renderCalls = state.renderCalls; if (context.simulationWorker) { context.simulationWorker.terminate(); context.simulationWorker = null; } },
    gameTab: null, game: null, mode: undefined, candidates: [], observedThreat: null,
    simulationWorker: null,
    safariNeedsRender: false,
  });
  context.renderCalls = 0;
  const source = pick(safari, "function simulationContinuesAcrossRefresh(", "async function refreshGame(force = false) {");
  // The fight-target identity helper lives in simulation-popup.js (same page scope in the real popup).
  const targetHelpers = pick(safari, "function isExpeditionSimulationKind(kind) {", "function expeditionParisDayKey(time = Date.now()) {");
  vm.runInContext(targetHelpers, context);
  // readGame/safariNeedsRender are `let` state in the panel scope: keep them on the context.
  vm.runInContext("let safariNeedsRender = false;\nlet activeGuideTab = \"current\";\nlet simSettings = {bossAnalysis: {kind: \"elite\", target: null, stage: 5, region: \"kanto\", tier: 5}};\n" + source + "\nthis.readGame = readGame;", context);
  return {
    context, store, state,
    setWorker(worker) { context.simulationWorker = worker; },
    terminateCount: () => state.terminated,
    worker: () => ({
      terminate() { state.terminated++; },
    }),
    setPinned(next) { state.pinned = next; },
  };
}

test("popup: a running legendaryMega simulation survives friend-lend cache churn from the poll", async () => {
  const harness = popupHarness({pinned: {...PINNED}});
  const {context, store, state} = harness;

  assert.equal(await context.readGame(false), true);
  assert.equal(context.mode, "elite");
  assert.equal(state.renderCalls, 1);
  assert.ok(context.game.battleKey);

  // Calculation starts: the worker is alive.
  harness.setWorker(harness.worker());
  state.renderCalls = 0;

  // Poll 1: the collector rewrote the cache (new timestamp, roster adds since/sb).
  store[CACHE_KEY] = JSON.stringify(cachePayload({updatedAt: Date.now() + 1500}));
  assert.equal(await context.readGame(false), true);
  assert.equal(state.renderCalls, 0, "timestamp rewrite must not reset the running calculation");
  assert.equal(state.terminated, 0);
  assert.equal(context.simulationWorker != null, true);
  assert.equal(context.mode, "elite");

  // Poll 2: friend lending level changed (data update) — still the same boss calculation.
  store[CACHE_KEY] = JSON.stringify(cachePayload({updatedAt: Date.now() + 3000, level: 4}));
  assert.equal(await context.readGame(false), true);
  assert.equal(state.renderCalls, 0, "friend-lend data refresh must not cut the worker");
  assert.equal(state.terminated, 0);
  assert.ok(context.game.friendLend.copies.some(copy => copy.levelIndex === 4), "latest lending data is still applied");

  // Poll 3: the calculation finishes by itself (worker gone) — the next data change renders normally.
  harness.setWorker(null);
  store[CACHE_KEY] = JSON.stringify(cachePayload({updatedAt: Date.now() + 4500, level: 2}));
  assert.equal(await context.readGame(false), true);
  assert.equal(state.renderCalls, 1, "without a worker the screen refreshes as before");
});

test("popup: a running simulation survives a battleKey change for the same boss (auto-battle level-up)", async () => {
  const harness = popupHarness({pinned: {...PINNED}});
  const {context, store, state} = harness;
  assert.equal(await context.readGame(false), true);
  assert.equal(context.mode, "elite");
  const startBattleKey = context.game.battleKey;
  const startTarget = vm.runInContext("simulationBattleTargetKey(game.screen, mode)", context);
  assert.ok(startTarget, "target identity is computed for a live elite fight");

  harness.setWorker(harness.worker());
  state.renderCalls = 0;
  // The game's auto-battle levels a roster mon while the calculation runs: only the battleKey
  // (roster fingerprint / throws counter) changes — the boss, stage and mode stay the same.
  const save = baseSave();
  save.mz.m[0].level = 99;
  store[SAVE_KEY] = JSON.stringify(save);
  assert.equal(await context.readGame(false), true);
  assert.equal(state.renderCalls, 0, "same-target battleKey change must not reset the running calculation");
  assert.equal(state.terminated, 0, "the worker is not terminated");
  assert.ok(context.simulationWorker != null, "the calculation keeps running");
  assert.notEqual(context.game.battleKey, startBattleKey, "the poll still applied the new roster data");
  assert.equal(context.mode, "elite");
  assert.equal(vm.runInContext("simulationBattleTargetKey(game.screen, mode)", context), startTarget);

  // Changing the mode (elite -> capture) for the same boss is a different target: reset as before.
  harness.setPinned({...PINNED, mode: "capture"});
  assert.equal(await context.readGame(false), true);
  assert.equal(state.renderCalls, 1, "another mode resets the calculation");
  assert.equal(state.terminated, 1);
});

test("popup: switching the boss, stage or tab still resets the running simulation", async () => {
  const harness = popupHarness({pinned: {...PINNED}});
  const {context, state} = harness;
  await context.readGame(false);

  // Another boss.
  harness.setWorker(harness.worker());
  state.renderCalls = 0;
  harness.setPinned({...PINNED, target: 70801, zone: 70801, title: "메가후딘"});
  assert.equal(await context.readGame(false), true);
  assert.equal(state.renderCalls, 1, "a new boss resets the calculation");
  assert.equal(state.terminated, 1);

  // Another stage (tier 5 -> 4).
  harness.setWorker(harness.worker());
  state.renderCalls = 0;
  harness.setPinned({...PINNED, tier: 4});
  assert.equal(await context.readGame(false), true);
  assert.equal(state.renderCalls, 1, "a new tier resets the calculation");
  assert.equal(state.terminated, 2);

  // The boss is no longer pinned (screen changed).
  harness.setWorker(harness.worker());
  state.renderCalls = 0;
  harness.setPinned(null);
  assert.equal(await context.readGame(false), true);
  assert.equal(state.renderCalls, 1, "leaving the pinned boss resets the calculation");
  assert.equal(state.terminated, 3);
});

test("popup: the extension and the Safari copy carry the same keep-running guard", () => {
  assert.ok(rosterJs.includes("screen?.throws, daycareContext,\n    tradeView ? [tradeView, tradeGuideFingerprint()] : null,\n    friendLendKey]);"));
  assert.ok(popupJs.includes("if (simulationContinuesAcrossRefresh({sameTab, worker: simulationWorker, previousBattleKey,"));
  assert.ok(safari.includes("if (simulationContinuesAcrossRefresh({sameTab, worker: simulationWorker, previousBattleKey,"));
  assert.ok(safari.includes("nextBattleKey: next.battleKey, previousMode, nextMode,\n            previousTargetKey: battleTargetKeyFor(previousScreen, previousMode),\n            nextTargetKey: battleTargetKeyFor(game.screen, nextMode)})) {"));
  assert.ok(safari.includes("keepFrozenSimulationResult({sameTab, mode: nextMode, battleKey: game.battleKey ?? next.battleKey,"));
  assert.ok(popupJs.includes("function battleTargetKeyFor(screen, kind) {"));
  assert.ok(safari.includes("function battleTargetKeyFor(screen, kind) {"));
  // The friend-lend cache timestamp must not be part of the polling key.
  for (const source of [rosterJs, safari]) {
    const block = pick(source, "const friendLendKey = JSON.stringify([rawFriendLend?.day ?? null", "]);");
    assert.ok(!block.includes("friendLendCacheUpdatedAt"), "volatile cache timestamp leaked into friendLendKey");
  }
});
