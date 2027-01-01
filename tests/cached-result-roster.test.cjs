// Regression (PR #31 review follow-up, v0.5.0 updated): a finished result stores the
// roster it was calculated with. Re-rendering a cached result (expedition snapshot
// restore / origin restore) and every callback created while rendering (save entry,
// virtual lineup edit) must resolve member ids against that calculation roster, not
// against the live roster the 1.5s poll may have reordered or replaced.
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
const calculationRoster = Array.from({length: 12}, (_, index) => mon(index, 501 + index));
const liveRoster = Array.from({length: 12}, (_, index) => mon(index, 901 + index));

function panelHarness() {
  const calls = {saved: [], buttons: [], lines: [], dailyExpedition: [], edits: []};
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
    lineupEditAction: (team, source, label) => { calls.edits.push({team, source, label}); return null; },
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
    raidResultScreen: screen => screen, usingLevel100: () => false,
    simulationMember: member => "Lv." + member.level,
    simulationRosterLabel: (node, id, text) => { node.label = {id, text}; return node; },
    pokemonIcons: {label: (node, id, text, shiny) => { node.label = {id, text, shiny}; return node; }},
    showingGrowth: () => false, rankFiveForecast: () => false,
    expeditionTab: () => "recommend",
    simulationResultKey: () => "expedition-daily:false",
    restoreExpeditionSnapshot: null,
  });
  const blocks = [
    pick(popupSrc, "function restoreExpeditionSnapshot() {", "function resetSimulation(options) {"),
    pick(popupSrc, "function simulationRosterLabel(", "const raidTimingNote"),
    pick(popupSrc, "function renderSimulation(kind, result) {", "function startSimulation("),
  ];
  const preamble = `
    let candidates = [];
    let mode = "elite-league";
    let simulationWorker = null;
    let frozenExpedition = null;
    let expeditionBackgroundRun = null;
    const showExpeditionBackgroundStatus = () => {};
    let expeditionAutoArmed = false;
    let lastSimulationView = null;
    let cleared = 0;
    const optimizationResults = new Map();
    const clearSimulation = () => { cleared++; };
    const renderLineupCalculation = () => {};
    const renderSimulation = (kind, result) => {};
  `;
  const expose = `
    this.panel = {
      optimizationResults,
      get candidates() { return candidates; }, set candidates(value) { candidates = value; },
      get mode() { return mode; }, set mode(value) { mode = value; },
      get frozenExpedition() { return frozenExpedition; }, set frozenExpedition(value) { frozenExpedition = value; },
      get expeditionAutoArmed() { return expeditionAutoArmed; },
      get lastSimulationView() { return lastSimulationView; },
      renderWithCalculationRoster: (kind, result, roster) => renderWithCalculationRoster(kind, result, roster),
      restoreExpeditionSnapshot: () => restoreExpeditionSnapshot(),
    };
  `;
  // renderSimulation is a function declaration inside the third block: keep the real one.
  const source = preamble + blocks.join("\n") + expose;
  vm.runInContext(source.replace("const renderSimulation = (kind, result) => {};\n", ""), context);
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

test("cached result re-render: elite league save callback resolves ids in the calculation roster", () => {
  const {panel, calls} = panelHarness();
  const result = eliteLeagueResult();
  panel.optimizationResults.set("elite-league:false", {result, roster: calculationRoster});
  panel.candidates = liveRoster;
  panel.mode = "elite-league";

  panel.renderWithCalculationRoster("elite-league", result, calculationRoster);
  assert.equal(panel.candidates, liveRoster, "live roster is restored after the cached render");
  assert.equal(panel.lastSimulationView.roster, calculationRoster, "last view keeps the calculation roster for origin restore");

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
});

test("elite result re-render: recommended entry save and virtual-edit callbacks use the calculation roster", () => {
  const {panel, calls} = panelHarness();
  const result = eliteResult();
  panel.optimizationResults.set("elite:false", {result, roster: calculationRoster});
  panel.candidates = liveRoster;
  panel.mode = "elite";

  panel.renderWithCalculationRoster("elite", result, calculationRoster);
  assert.equal(panel.candidates, liveRoster);
  const saveButton = calls.buttons.find(button => button.text === "추천 엔트리 저장");
  assert.ok(saveButton, "elite save button is rendered");
  saveButton.onClick();
  assert.equal(calls.saved.length, 1);
  assert.equal(calls.saved[0].lookup(0).id, 501);
  assert.equal(calls.saved[0].lookup(1).id, 502);
  // The card's edit action receives the same calculation roster indices as its team.
  assert.ok(calls.edits.length >= 1, "virtual lineup edit action is offered from the result card");
  assert.equal(calls.edits[0].team[0].id, 0);
});

test("expedition snapshot: cached entry keeps result and roster together and restores with it", () => {
  const {panel, calls, $} = panelHarness();
  const result = {plans: [], remaining: 1, from: 1, trials: 100};
  panel.mode = "expedition";
  panel.frozenExpedition = {kind: "expedition-daily", key: "expedition-daily:false", roster: calculationRoster, result, tabId: 7};
  panel.optimizationResults.set("expedition-daily:false", {result, roster: calculationRoster});
  panel.candidates = liveRoster;

  assert.equal(panel.restoreExpeditionSnapshot(), true);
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
    assert.ok(source.includes("function renderWithCalculationRoster(kind,result,roster,lineupSnapshot = null) {"));
    assert.ok(source.includes("const resultRoster = candidates;\n  lastSimulationView = {kind, result, roster: resultRoster};"));
    assert.ok(source.includes("rankSaveEntry(\"엘리트 리그 \"+tier,best,id=>resultRoster.find(mon=>mon.rosterIndex===id),"));
    assert.ok(source.includes("rankButton(\"추천 엔트리 저장\",()=>rankSaveEntry(title,best,id=>resultRoster.find(mon=>mon.rosterIndex===id),{tier:stage, mode: kind, context: lineupContext}))"));
    assert.ok(source.includes("openLineupEditor({source, team: members, roster, context, label: label || context.label, legacyNote: notes.join(\" \")});"),
      "result cards import the calculation-time capture roster/context, not live candidates");
    assert.ok(!source.includes("id=>candidates.find(mon=>mon.rosterIndex===id)"), "no live-roster lookup remains in render callbacks");
  }
});
