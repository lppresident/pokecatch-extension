const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");

// v0.4.105: UI overlap fixes (in-game calculator header anchors, picker recommendation badge,
// VGrid observer for recommendation hints), effective move numbers and removal of the dead
// MAIN-world bridge calls. Verified against the live v0.6.35 bundle audit (2026-12-28).
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const calcSrc = read("extension/in-game-calculator.js");
const hintsSrc = read("extension/recommendation-hints.js");
const hintsContentSrc = read("extension/recommendation-hints-content.js");
const rosterSrc = read("extension/roster.js");
const offerSrc = read("extension/trade-offer-status.js");
const marketSrc = read("extension/shiny-market-marks.js");
const liveStateSrc = read("extension/trade-live-state.js");
const safari = read("downloads/pokecatch-guide-safari.user.js");

function loadConst(src, pattern, name) {
  const match = src.match(pattern);
  assert.ok(match, "not found: " + name);
  const context = vm.createContext({});
  vm.runInContext("globalThis.value = " + match[1], context);
  return JSON.parse(JSON.stringify(context.value));
}
function grab(text, startMarker, endMarker) {
  const start = text.indexOf(startMarker);
  assert.ok(start >= 0, "missing " + startMarker);
  const end = text.indexOf(endMarker, start);
  assert.ok(end > start, "missing end " + endMarker);
  return text.slice(start, end);
}

test("in-game calculator mounts below .ttl/.evt-ttl/.map-head instead of inside the flex header row", () => {
  assert.ok(calcSrc.includes("function headerAnchor(node) {"));
  assert.ok(calcSrc.includes('return node?.closest?.(".ttl, .evt-ttl, .map-head") ?? node;'));
  assert.ok(calcSrc.includes('headerAnchor(map?.querySelector("h3, h2"))'));
  assert.ok(calcSrc.includes("headerAnchor(eventDetail)"));
  assert.ok(calcSrc.includes('headerAnchor(under?.querySelector("h1, h2, h3"))'));
  // The old direct anchors (h3/h2 inside the title row, h2 inside .map-head) must be gone.
  assert.ok(!calcSrc.includes('map?.querySelector("h3, h2") ?? map?.querySelector(".mp-chips") ?? eventDetail ??'));
  assert.ok(!calcSrc.includes('under?.querySelector("h1, h2, h3") ?? under;'));
  // Flex basis 100% inside the column-flex .mp-in would act as height, and header rows must not shrink the row away.
  assert.ok(calcSrc.includes("flex-shrink:0!important"));
  assert.ok(safari.includes("function headerAnchor(node) {"));
  assert.ok(safari.includes('headerAnchor(map?.querySelector("h3, h2"))'));
  assert.ok(safari.includes('headerAnchor(under?.querySelector("h1, h2, h3"))'));
  assert.ok(safari.includes(".mp-in > [data-pkc-calc-action], .mp-in > [data-pkc-calc-summary] { flex:0 0 auto!important }"));
  assert.ok(calcSrc.includes(".mp-in > [data-pkc-calc-action], .mp-in > [data-pkc-calc-summary] { flex:0 0 auto!important }"));
  assert.ok(calcSrc.includes(".map-region.ug > [data-pkc-calc-action], .map-region.ug > [data-pkc-calc-summary] { padding:2px 14px!important }"));
});

test("picker recommendation badge sits between the rank/team mark and the level row", () => {
  const rule = grab(hintsSrc, "[data-pkc-rec-hint]:not([data-pkc-rec-compact]) > [data-pkc-rec-badge] {",
    "[data-pkc-rec-extra] > [data-pkc-rec-badge]");
  assert.ok(rule.includes("left:auto!important"));
  assert.ok(rule.includes("right:2px!important"));
  assert.ok(rule.includes("top:21px!important"));
  assert.ok(rule.includes("bottom:auto!important"));
  assert.ok(rule.includes("font:bold 8px/1"));
  assert.ok(!rule.includes("left:3px"));
  assert.ok(hintsSrc.includes("#evt-lend .pc-cell[data-pkc-rec-hint]:not([data-pkc-rec-compact]) > [data-pkc-rec-badge]"));
  // Safari's compact panel badge keeps its own top-right placement.
  assert.ok(hintsSrc.includes("[data-pkc-rec-compact] > [data-pkc-rec-badge] {left:auto!important;right:3px!important;"));
});

test("recommendation hints observe the active VGrid grids and disconnect when closed", () => {
  assert.ok(hintsContentSrc.includes('document.querySelectorAll("#evt-pick.open #evt-pc, #screen-team.active #pc-grid")'));
  assert.ok(hintsContentSrc.includes("new MutationObserver(onGridMutations)"));
  assert.ok(hintsContentSrc.includes("observer.observe(grid, {childList: true, subtree: true})"));
  assert.ok(hintsContentSrc.includes("if (observer) { observer.disconnect(); observer = null; }"));
  assert.ok(hintsContentSrc.includes("syncObserver([])"));
  assert.ok(hintsContentSrc.includes("function cleanup()"));
  assert.ok(hintsContentSrc.includes('document.defaultView?.addEventListener("pagehide", cleanup'));
  assert.ok(hintsContentSrc.includes("requestAnimationFrame"));
  assert.ok(hintsContentSrc.includes("cancelAnimationFrame"));
  assert.ok(hintsContentSrc.includes("clearInterval(pollTimer)"));
  assert.ok(hintsContentSrc.includes('addEventListener("pageshow", startPolling)'));
  assert.ok(hintsContentSrc.includes("isBadgeNode"));
  const safariInline = grab(safari, "function mobileInlineRecommendations(", "function mobileInlineWidgets(");
  assert.ok(safariInline.includes("gridObserver.observe(grid, {childList:true, subtree:true})"));
  assert.ok(safariInline.includes("clearInterval(polling)"));
});

test("move data uses the live effective power and accuracy", () => {
  const simulationData = loadConst(read("extension/simulation-data.js"),
    /const simulationData = (\{[\s\S]*\});/, "simulationData");
  assert.deepEqual(simulationData.moves["hyper-beam"], ["normal", "spa", 90, 0.9090909090909091, "hyper-beam"]);
  assert.deepEqual(simulationData.moves["giga-impact"], ["normal", "atk", 90, 0.9090909090909091, "giga-impact"]);
  const eliteRules = loadConst(read("extension/elite-rules-data.js"),
    /const eliteRulesData = (\{[\s\S]*\});/, "eliteRulesData");
  const statusData = loadConst(read("extension/status-data.js"),
    /const statusData = (\{[\s\S]*\});/, "statusData");
  for (const move of [eliteRules.moves["sacred-fire"], statusData.moves["sacred-fire"]]) {
    assert.equal(move.power, 160);
    assert.equal(move.accuracy, 0.8);
  }
  // ACC_CURVE: 100 - (100 - 80) * min(1, (power - 40) / 110) for power 160 -> 80%.
  assert.equal((100 - (100 - 80) * Math.min(1, (160 - 40) / 110)) / 100, 0.8);
  // The elite engine already used these effective values.
  assert.deepEqual(eliteRules.moves["hyper-beam"], {type: "normal", stat: "spa", power: 90, accuracy: 0.9090909090909091});
  assert.deepEqual(eliteRules.moves["giga-impact"], {type: "normal", stat: "atk", power: 90, accuracy: 0.9090909090909091});
});

test("recommend scoring uses the effective 90 power / 90.909% accuracy for hyper-beam and giga-impact", () => {
  const recommendSrc = read("extension/recommend.js");
  const gameData = loadConst(read("extension/game-data.js"), /const gameData = (\{[\s\S]*\});/, "gameData");
  const context = vm.createContext({gameData});
  vm.runInContext(recommendSrc + "\nglobalThis.recommendMove = recommendMove;", context);
  const normalize = (value) => JSON.parse(JSON.stringify(value));
  assert.deepEqual(normalize(context.recommendMove("hyper-beam")), ["normal", "spa", 90, 90.90909090909091]);
  assert.deepEqual(normalize(context.recommendMove("giga-impact")), ["normal", "atk", 90, 90.90909090909091]);
  assert.deepEqual(normalize(context.recommendMove("thunderbolt")), normalize(gameData.moves.thunderbolt));
  // The raw base table stays untouched at 150 power.
  assert.deepEqual(gameData.moves["hyper-beam"], ["normal", "spa", 150, 90]);
  assert.ok(recommendSrc.includes(".map(([, key]) => recommendMove(key))"));
});

test("bridge consumers read the local save instead of the silent window.Game bridge", () => {
  const events = ["pkc-shiny-offer-request", "pkc-shiny-offer-response", "pkc-trade-roster-request",
    "pkc-trade-roster-response", "pkc-shiny-dex-request", "pkc-shiny-dex-response"];
  for (const [name, src] of [["roster.js", rosterSrc], ["trade-offer-status.js", offerSrc], ["shiny-market-marks.js", marketSrc]]) {
    for (const event of events) assert.ok(!src.includes(event), name + " still dispatches " + event);
  }
  assert.ok(liveStateSrc.includes("window.Game?.S"));
  assert.ok(liveStateSrc.includes("never assigns window.Game"));

  // trade-offer-status: saved offers only; never installs a bridge listener or dispatches.
  let listeners = 0, dispatched = 0;
  const offerCtx = vm.createContext({});
  vm.runInContext(offerSrc + "\nglobalThis.readShinyOfferOutcomes = readShinyOfferOutcomes;", offerCtx);
  const expires = Date.now() + 600000;
  const offerWin = {
    localStorage: {getItem: (key) => key === "gachamon-save-v1" ? JSON.stringify({worldOuts: [
      {id: "o1", want: 25, expires, sending: false, no: false, ready: 1, mon: {id: 6, uid: "u1", shiny: true}},
    ]}) : null},
    addEventListener: () => { listeners++; },
    dispatchEvent: () => { dispatched++; },
    CustomEvent: function CustomEvent() {},
    Game: {S: {worldOuts: []}},
  };
  const offers = JSON.parse(JSON.stringify(offerCtx.readShinyOfferOutcomes(offerWin)));
  assert.equal(offers.length, 1);
  assert.equal(offers[0].status, "success");
  assert.equal(listeners, 0);
  assert.equal(dispatched, 0);

  // shiny-market-marks: shiny dex registrations come from the local save.
  let marketListeners = 0, marketDispatched = 0;
  const marketCtx = vm.createContext({});
  vm.runInContext(read("extension/dex-registration.js") + "\n" + marketSrc +
    "\nglobalThis.createShinyMarketDexReader = createShinyMarketDexReader;", marketCtx);
  const marketWin = {
    localStorage: {getItem: (key) => key === "gachamon-save-v1" ? JSON.stringify({dex: {1: [1, 0, 0, 0, 1], 4: [1, 0, 0, 1, 0]}}) : null},
    addEventListener: () => { marketListeners++; },
    dispatchEvent: () => { marketDispatched++; },
    CustomEvent: function CustomEvent() {},
  };
  const shinyIds = [...marketCtx.createShinyMarketDexReader(marketWin)()];
  assert.deepEqual(shinyIds, [4]);
  assert.equal(marketListeners, 0);
  assert.equal(marketDispatched, 0);
});

test("Safari userscript stays byte-identical for the synced modules and roster bridge functions", () => {
  for (const rel of ["extension/recommendation-hints.js", "extension/recommend.js", "extension/simulation-data.js",
    "extension/elite-rules-data.js", "extension/status-data.js", "extension/trade-offer-status.js",
    "extension/shiny-market-marks.js"]) {
    assert.ok(safari.includes(read(rel)), rel + " is out of sync in the Safari userscript");
  }
  assert.ok(safari.includes(grab(rosterSrc, "  function worldTradeStatus()", "  let selectedTeam")));
  assert.ok(safari.includes(grab(rosterSrc, "  function readTradeGuide()", "  function tradeGuideFingerprint()")));
  assert.ok(safari.includes("// @version      0.4.105"));
  assert.ok(safari.includes('version: "0.4.105", site: "https://lppresident.github.io/pokecatch-extension"'));
  assert.ok(safari.includes('"sacred-fire":{"type":"fire","stat":"atk","power":160,"accuracy":0.8'));
  assert.ok(safari.includes('"hyper-beam":["normal","spa",90,0.9090909090909091,"hyper-beam"]'));
});
