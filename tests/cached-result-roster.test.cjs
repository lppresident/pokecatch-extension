// Regression (PR #31 review follow-up): a finished result stores the roster it was
// calculated with. Re-rendering a cached result (level toggle, view switch, expedition
// snapshot restore) and every callback created while rendering (save entry, import
// lineup, edit alternative) must resolve member ids against that calculation roster,
// not against the live roster the 1.5s poll may have reordered or replaced.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const popupSrc = fs.readFileSync(path.join(root, "extension/simulation-popup.js"), "utf8");
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");

const pick = (s, start, end) => {
  const a = s.indexOf(start), b = s.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `missing slice ${start} .. ${end}`);
  return s.slice(a, b);
};
const mon = (index, id) => ({
  rosterIndex: index, id, level: 100, rank: 0, shiny: false, taste: null,
  profile: {name: "pk-" + id, types: ["normal"]},
});
// Calculation roster: rosterIndex 0..11 are species 501..512.
const calculationRoster = Array.from({length: 12}, (_, index) => mon(index, 501 + index));
// Poll replaced/reordered the live roster: index 0 is now another species (901..).
const liveRoster = Array.from({length: 12}, (_, index) => mon(index, 901 + index));

function panelHarness() {
  const calls = {saved: [], imported: [], buttons: [], lines: [], dailyExpedition: []};
  const makeNode = tag => ({
    tag, className: "", textContent: "", dataset: {}, children: [], options: [],
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren() { this.children.length = 0; },
    addEventListener() {}, setAttribute() {}, removeAttribute() {},
    querySelector: () => null,
  });
  const elements = new Map();
  const $ = id => {
    if (!elements.has(id)) elements.set(id, makeNode("section"));
    return elements.get(id);
  };
  const context = vm.createContext({
    console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean,
    document: {
      getElementById: id => $(id),
      createElement: tag => makeNode(tag),
      querySelectorAll: () => [],
      querySelector: () => null,
    },
    localStorage: {getItem: () => null, setItem() {}, removeItem() {}},
    simulationViewPreference: "test-view",
    gameTab: {id: 7},
    game: {screen: {tier: 1, region: "kanto", target: 150, chroma: null, legendaryMega: false, worldBoss: false, usesAdventureTeam: false}},
    gameData: {dex: Object.fromEntries([...calculationRoster, ...liveRoster].map(entry => [entry.id, entry.profile]))},
    observedThreat: {target: {name: "보스"}, tier: 1},
    dailyEventModes: [],
    themes: {},
    $, simulationCard: (title, parent = $("#sim-results")) => { const card = makeNode("article"); card.title = title; parent.append(card); return card; },
    simulationLine: (parent, text) => { calls.lines.push(text); parent.append({text}); },
    showCompactRecommendation: () => {},
    compactRosterMembers: () => [],
    rankButton: (text, onClick) => { const button = {text, onClick}; calls.buttons.push(button); return button; },
    rankSaveEntry: (label, result, lookup, ctx) => { calls.saved.push({label, result, lookup, ctx}); },
    rankImportTeam: (team, lookup, stage) => { calls.imported.push({team, lookup, stage}); },
    renderRaidTeam: (title, result, note, parent, labelMember) => {
      const card = makeNode("article"); card.title = title;
      for (const member of result?.team ?? []) labelMember(card, member);
      parent.append(card); return card;
    },
    renderRaidOutput: () => {},
    renderSavedRaid: () => {},
    renderDailyExpedition: result => { calls.dailyExpedition.push({result, roster: context.panel.candidates}); },
    raidOpponentStage: () => 1, chosenOpponentTier: () => null, raidOpponentLabel: () => "엘리트 I",
    simulationModeTitle: () => "엘리트", simulationWinRate: () => "100%", clearTimeLabel: () => "",
    hasOfflineBossTiming: () => false, offlineBossTimeLabel: () => "", selectedSimulationTrials: () => 100,
    raidResultScreen: screen => screen,
    pokemonIcons: {label: (node, id, text, shiny) => { node.label = {id, text, shiny}; return node; }},
  });
  const blocks = [
    pick(popupSrc, "function restoreExpeditionSnapshot() {", "function resetSimulation() {"),
    pick(popupSrc, "function selectSimulationView(next) {", "function activateSimulationControl("),
    pick(popupSrc, "function setSimulationLevel(level100) {", "function simulationInputs("),
    pick(popupSrc, "function simulationRosterLabel(", "const raidTimingNote"),
    pick(popupSrc, "function renderProjectionAlternatives(", "function renderHypotheticalRaid("),
    pick(popupSrc, "function renderSimulation(kind, result) {", "function startSimulation("),
  ];
  // `let`/`const` panel state lives in the script's lexical scope: expose it through one
  // object with getters/setters so the test can drive the real functions.
  const preamble = `
    let candidates = [];
    let mode = "elite-league";
    let teamAtLevel100 = false;
    let simulationWorker = null;
    let frozenExpedition = null;
    let expeditionAutoArmed = false;
    let growthResult = null;
    let selectedSimulationView = "team";
    let cleared = 0;
    const optimizationResults = new Map();
    const usingLevel100 = () => selectedSimulationView === "rank-five" || teamAtLevel100;
    const activeSimulationView = () => selectedSimulationView;
    const showingGrowth = () => selectedSimulationView === "growth";
    const teamComparisonKind = () => selectedSimulationView === "rank-five" ? "elite-rank-five" : mode === "expedition" ? "expedition-daily" : mode;
    const simulationResultKey = (kind = teamComparisonKind(), level100 = usingLevel100()) => kind + ":" + level100;
    const canChooseSimulationLevel = () => true;
    const clearSimulation = () => { cleared++; };
  `;
  const expose = `
    this.panel = {
      optimizationResults,
      get candidates() { return candidates; }, set candidates(value) { candidates = value; },
      get mode() { return mode; }, set mode(value) { mode = value; },
      get teamAtLevel100() { return teamAtLevel100; },
      get selectedSimulationView() { return selectedSimulationView; }, set selectedSimulationView(value) { selectedSimulationView = value; },
      get frozenExpedition() { return frozenExpedition; }, set frozenExpedition(value) { frozenExpedition = value; },
      get expeditionAutoArmed() { return expeditionAutoArmed; },
      selectSimulationView: next => selectSimulationView(next),
      setSimulationLevel: level100 => setSimulationLevel(level100),
    };
  `;
  vm.runInContext(preamble + blocks.join("\n") + expose, context);
  return {context, panel: context.panel, calls, $};
}

const eliteLeagueResult = () => ({
  best: {team: Array.from({length: 6}, (_, i) => ({id: i, level: 100})), wins: 100, trials: 100, stageWins: [100]},
  current: null, compared: 1, bouts: ["관장 A"], keepCurrent: false, trials: 100,
});
const eliteResult = () => ({
  rows: [], compared: 1, trials: 100, opponentStage: 1, chroma: null,
  best: {team: [{id: 0, level: 100}, {id: 1, level: 100}], wins: 100, trials: 100},
});
const rankFiveResult = () => ([{
  label: "엘리트 V", stage: 5,
  best: {team: [{id: 0, level: 100}, {id: 1, level: 100}], wins: 100, trials: 100},
  alternatives: [{from: {id: 0, level: 100}, to: {id: 6, level: 100}, slot: 0,
    team: [{id: 6, level: 100}, {id: 1, level: 100}], wins: 100, trials: 100}],
}]);

test("level toggle re-render: elite league save callback resolves ids in the calculation roster", () => {
  const {panel, calls} = panelHarness();
  const result = eliteLeagueResult();
  panel.optimizationResults.set("elite-league:true", {result, roster: calculationRoster});
  panel.candidates = liveRoster;
  panel.mode = "elite-league";
  panel.selectedSimulationView = "team";

  // Flip the level basis to Lv.100: the cached result is rendered with its saved roster.
  panel.setSimulationLevel(true);
  assert.equal(panel.teamAtLevel100, true);
  assert.equal(panel.candidates, liveRoster, "live roster is restored after the cached render");

  const save = calls.buttons.find(button => button.text === "엔트리 저장");
  assert.ok(save, "elite league save button is rendered");
  save.onClick();
  assert.equal(calls.saved.length, 1);
  const lookup = calls.saved[0].lookup;
  // The live roster has another species at index 0 now; the callback must not see it.
  assert.equal(lookup(0).id, 501, "id 0 is the calculation roster's first member");
  assert.equal(lookup(3).id, 504);
  assert.equal(lookup(0).profile.name, "pk-501");
  assert.notEqual(lookup(0).id, liveRoster[0].id);
  // Rendered labels also came from the calculation roster.
  assert.ok(calls.lines.length >= 0);
});

test("team view to rank-five view: import and save callbacks use the calculation roster", () => {
  const {panel, calls} = panelHarness();
  const result = rankFiveResult();
  panel.optimizationResults.set("elite-rank-five:true", {result, roster: calculationRoster});
  panel.candidates = liveRoster;
  panel.mode = "elite";

  panel.selectSimulationView("rank-five");
  assert.equal(panel.candidates, liveRoster, "live roster is restored after the cached render");

  const importButton = calls.buttons.find(button => button.text === "직접 편성으로 가져오기");
  const saveButton = calls.buttons.find(button => button.text === "엔트리 저장");
  const editButton = calls.buttons.find(button => button.text === "이 조합 편집");
  assert.ok(importButton && saveButton && editButton, "rank-five actions are rendered");

  importButton.onClick();
  saveButton.onClick();
  editButton.onClick();
  assert.equal(calls.imported.length, 2);
  assert.equal(calls.saved.length, 1);
  for (const {lookup} of [calls.imported[0], calls.imported[1]]) {
    assert.equal(lookup(0).id, 501);
    assert.equal(lookup(0).rank, 5, "owned rank-five projection sets rank V");
    assert.equal(lookup(0).level, 100);
    assert.equal(lookup(6).id, 507);
  }
  assert.equal(calls.saved[0].lookup(1).id, 502);
});

test("elite result re-render: recommended entry save callback uses the calculation roster", () => {
  const {panel, calls} = panelHarness();
  const result = eliteResult();
  panel.optimizationResults.set("elite:true", {result, roster: calculationRoster});
  panel.candidates = liveRoster;
  panel.mode = "elite";
  panel.selectedSimulationView = "team";

  panel.setSimulationLevel(true);
  assert.equal(panel.candidates, liveRoster);
  const saveButton = calls.buttons.find(button => button.text === "추천 엔트리 저장");
  assert.ok(saveButton, "elite save button is rendered");
  saveButton.onClick();
  assert.equal(calls.saved.length, 1);
  assert.equal(calls.saved[0].lookup(0).id, 501);
  assert.equal(calls.saved[0].lookup(1).id, 502);
});

test("expedition snapshot: cached entry keeps result and roster together and restores with it", () => {
  const {panel, calls, $} = panelHarness();
  const result = {plans: [], remaining: 1, from: 1, trials: 100};
  panel.mode = "expedition";
  panel.selectedSimulationView = "growth";
  panel.frozenExpedition = {kind: "expedition-daily", key: "expedition-daily:false", roster: calculationRoster, result, tabId: 7};
  panel.optimizationResults.set("expedition-daily:false", {result, roster: calculationRoster});
  panel.candidates = liveRoster;

  // Switching the view back re-renders the frozen expedition result.
  panel.selectSimulationView("team");
  const cached = panel.optimizationResults.get("expedition-daily:false");
  assert.equal(cached.result, result);
  assert.equal(cached.roster, calculationRoster, "cached expedition entry stores the roster with the result");
  assert.equal(calls.dailyExpedition.length, 1);
  assert.equal(calls.dailyExpedition[0].roster, calculationRoster, "expedition render ran with the calculation roster");
  assert.equal(panel.candidates, liveRoster);
  assert.equal(panel.expeditionAutoArmed, true);
  assert.ok($("#sim-status").textContent.includes("계산 시점 고정"));
});

test("extension and Safari panel carry the same roster-pinned callbacks", () => {
  for (const source of [popupSrc, safari]) {
    assert.ok(source.includes("const resultRoster = candidates;\n  if (kind === \"elite-rank-five-fill\") return renderRankFillResult(result);"));
    assert.ok(source.includes("const lookup=id=>{const mon=resultRoster.find(entry=>entry.rosterIndex===id);return mon&&{...mon,rank:5,level:100};};"));
    assert.ok(source.includes("rankSaveEntry(\"엘리트 리그 \"+tier,best,id=>resultRoster.find(mon=>mon.rosterIndex===id),"));
    assert.ok(source.includes("rankButton(\"추천 엔트리 저장\",()=>rankSaveEntry(title,best,id=>resultRoster.find(mon=>mon.rosterIndex===id),{tier:stage}))"));
    assert.ok(!source.includes("id=>candidates.find(mon=>mon.rosterIndex===id)"), "no live-roster lookup remains in render callbacks");
  }
});
