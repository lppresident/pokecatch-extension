// PR #63 코드 리뷰 6건 회귀 테스트 (v0.5.0 후속).
// 1) 결과 카드 → 가상편성 가져오기 계산 당시 스냅샷 고정
// 2) 빈자리 자동 추천의 실제 출전 가능 판정 공유 (away/교환/키우미집/지하통로/모드별 제약)
// 3) 친구 대여 후보 포함 + 실제 랭크·이로치 보너스 보존 + 대여 최대 1마리
// 4) 수동 상대 단계(V/이로치 V/역방향)의 팀 비교·가상편성·빈자리 탐색 공통 정규화 입력
// 5) 6마리 미만 직접 계산 허용(모드별 최소 인원, 6마리 필수 모드 유지, 빈자리 채우기와 분리)
// 6) 계산 취소 시 worker 즉시 terminate·교체
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const dir = path.join(root, "extension");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const json = value => JSON.parse(JSON.stringify(value));

const simPopup = read("extension/simulation-popup.js");
const rankPanel = read("extension/rank-five-panel.js");
const simWorker = read("extension/simulation-worker.js");
const savedRaid = read("extension/saved-raid.js");
const commonSrc = read("extension/simulation-common.js");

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
    options: [{value: "", textContent: ""}, {value: "5", textContent: "엘리트 V"}, {value: "6", textContent: "이로치 V"}, {value: "7", textContent: "일반 포획"}],
    replaceChildren(...nodes) { this.children = [...nodes]; },
    append(...nodes) { this.children.push(...nodes); },
    setAttribute() {}, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [],
    scrollIntoView() {}, focus() {}, replaceWith() {},
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
    click() { for (const fn of this.listeners.click ?? []) fn(); },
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
    chrome: {runtime: {getManifest: () => ({version: "0.5.0"})}},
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
    RegExp, Error, Boolean, structuredClone, performance: {now: () => Date.now()},
    self: {postMessage: data => posted.push(data), posted}, importScripts() {},
  });
  for (const file of workerImports) vm.runInContext(read("extension/" + file), ctx, {filename: file});
  vm.runInContext(simWorker, ctx, {filename: "simulation-worker.js"});
  return {
    posted, ctx, dex: JSON.parse(vm.runInContext("JSON.stringify(gameData.dex)", ctx)),
    run: code => vm.runInContext(code, ctx),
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

test("최소 랭크와 초보자 조건을 워커에 적용하고 현재 편성은 그대로 비교한다", () => {
  const worker = workerHarness();
  worker.run(`raidBenchmarksTask = function* (_kind, pool, _threat, screen) {
    return {pool: pool.map(mon => mon.id), current: screen.currentTeam.map(mon => mon.id),
      formPool: screen.formCandidates.map(mon => mon.id), restricted: screen.restrictCandidates};
  };`);
  const advanced = {id: 25, rank: 0, level: 100, ivPercent: 80};
  const below = {id: 6, rank: 2, level: 100, ivPercent: 70};
  const high = {id: 9, rank: 3, level: 80};
  const result = worker.runTask({kind: "elite", trials: 100, rankPolicy: true,
    candidateRules: {minRecommendRank: 3, noviceCandidates: true},
    candidates: [advanced, below, high], threat: {tier: 1},
    screen: {currentTeam: [below], formCandidates: [below, high]}}).result;
  assert.deepEqual(result.pool, [25, 9]);
  assert.deepEqual(result.current, [6]);
  assert.deepEqual(result.formPool, [9]);
  assert.equal(result.restricted, true);
});

/* ---------------- 실제 roster 판독기로 출전 가능/불가 후보 구성 ---------------- */
const DAY = new Intl.DateTimeFormat("en-CA", {timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit"}).format(Date.now());
function rosterSave() {
  const mons = [
    {uid: "a1", id: 25, level: 100, reg: "kanto", rank: 5, shiny: false},   // 출전 가능 (동일 종 25)
    {uid: "a2", id: 25, level: 100, reg: "kanto", rank: 5, shiny: false},   // 키우미집 (away)
    {uid: "a3", id: 25, level: 100, reg: "kanto", rank: 5, shiny: false},   // 지하통로 출전 중 (away)
    {uid: "a4", id: 25, level: 100, reg: "kanto", rank: 5, shiny: false},   // 교환 중
    {uid: "a5", id: 25, level: 100, reg: "kanto", rank: 5, shiny: false},   // 사탕공장 (away)
    {uid: "k1", id: 25, level: 100, reg: "kalos", rank: 5, shiny: false},   // 칼로스 (포획만 가능)
    {uid: "k2", id: 25, level: 100, reg: "kalos", rank: 5, shiny: false},
    {uid: "b1", id: 6, level: 100, reg: "kanto", rank: 5, shiny: false},    // 다른 종 출전 가능
    {uid: "r0", id: 9, level: 100, reg: "kanto", rank: 0, shiny: false},    // 랭크 0 → 자동 채움 제외
  ];
  return {
    fmt: 1, mons, team: ["a1"], eventTeams: {},
    under: {slots: [{bay: 0, team: ["a3"], mons: [{uid: "a3", id: 25, level: 100}], theme: "a"}]},
    pension: {mons: [{mon: {uid: "a2", id: 25, level: 100, reg: "kanto", rank: 5}}]},
    tradeOut: {mon: {uid: "a4", id: 25, level: 100, reg: "kanto", rank: 5}},
    candy: {run: {mons: [{src: "a5"}]}},
    adv: {unlocked: 30, badges: [], paidLeaders: {"100:Dianthéa": true}},
    link: {to: "kalos", side: "from"}, dex: {}, mega: {}, items: {},
    fl: {
      day: DAY, raid: 0, used: {}, under: {}, steps: {}, fp: {f1: [100, "x"]},
      copies: {
        "f:f1:m1": {uid: "f:f1:m1", id: 25, level: 100, shiny: true, sb: 20, rank: 4, taste: null, lent: {from: "f1", name: "민수"}},
        "f:f1:m2": {uid: "f:f1:m2", id: 6, level: 100, shiny: true, sb: 20, rank: 5, taste: null, lent: {from: "f1", name: "민수"}},
      },
    },
  };
}
const ELITE_PINNED = {mode: "elite", target: 150, zone: 150, tier: 5, chroma: null, legendaryMega: false, worldBoss: false, region: "kanto", title: "뮤츠"};
const CAPTURE_PINNED = {mode: "capture", target: 73831, zone: 73831, tier: 5, chroma: 2, legendaryMega: true, worldBoss: false, region: "kalos", title: "원시그란돈"};

function readRosterCaptured(pinned, save = rosterSave()) {
  const store = {"gachamon-save-v1": JSON.stringify(save)};
  const ctx = vm.createContext({
    console: {...console, error() {}}, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean,
    localStorage: {
      getItem: key => (Object.hasOwn(store, key) ? store[key] : null),
      setItem: (key, value) => { store[key] = String(value); }, removeItem: key => { delete store[key]; },
    },
    document: {hidden: false, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null},
    location: {origin: "https://pokecatch-online.app"}, window: {addEventListener() {}, removeEventListener() {}, dispatchEvent() {}},
    setTimeout, clearTimeout, performance: {now: () => Date.now()}, navigator: {}, CustomEvent: class {}, URLSearchParams,
  });
  vm.runInContext(read("extension/roster.js"), ctx, {filename: "roster.js"});
  const result = ctx.readGameRoster({}, [], null, {}, null, false, null, {}, {}, false, false, pinned, false, false);
  assert.ok(Array.isArray(result.captured), "roster reader returned captured mons");
  return json(result.captured);
}
function feedRoster(ctx, captured) {
  ctx.__captured = captured;
  vm.runInContext(`
    candidates = __captured.map((mon, rosterIndex) => ({...mon, rosterIndex, profile: gameData.dex[mon.id]}));
    game = {registeredShinyDex: [], screen: null};
  `, ctx);
}

/* ---------------- 1. 결과 카드 → 가상편성 스냅샷 고정 ---------------- */
test("리뷰1: 결과 카드 가져오기는 계산 당시 UID/폼/레벨/랭크/이로치/대여·상대 단계 스냅샷을 보존하고 현재 상태 차이를 표시한다", () => {
  const h = panelHarness();
  const result = JSON.parse(h.run(`(() => {
    const screen = {mode: "elite", target: 150, zone: 150, tier: 4, chroma: null, level: 100, size: 6,
      encounter: "zone", region: "kanto", selected: [0, 1], selectedCount: 2, usesAdventureTeam: false};
    const roster = [
      {id: 3, level: 100, guideUid: "u0", region: "kanto", rank: 5, rankKnown: true, shiny: false, statMult: 1, taste: null, bannedMoves: [], away: false, elite: true, captureEligible: true},
      {id: 6, level: 95, guideUid: "u1", region: "kanto", rank: 4, rankKnown: true, shiny: true, shinyBonus: 0.14, shinyBonusEstimated: false, statMult: 1, taste: null, bannedMoves: ["flamethrower"], away: false, elite: true, captureEligible: true},
      {id: 201, level: 88, guideUid: "u2", region: "kanto", rank: 3, rankKnown: true, shiny: false, statMult: 1, taste: {h: "atk", up: {atk: 10}}, bannedMoves: [], away: false, elite: true, captureEligible: true},
      {id: 65, level: 77, guideUid: "u3", region: "kanto", rank: 2, rankKnown: true, shiny: false, statMult: 1, taste: null, bannedMoves: [], away: false, elite: true, captureEligible: true},
      {id: 25, level: 80, guideUid: "f:f1:m1", region: "kanto", rank: 3, rankKnown: true, shiny: true, shinyBonus: 0.2, shinyBonusEstimated: false, statMult: 1, taste: null, bannedMoves: [], away: false, elite: true, lent: true, lentFrom: "f1", friendName: "민수"},
      {id: 130, level: 55, guideUid: "u5", region: "kanto", rank: 1, rankKnown: true, shiny: false, statMult: 1, taste: null, bannedMoves: [], away: false, elite: true, captureEligible: true},
    ];
    game = {screen, captured: roster.map(mon => ({...mon})), battleKey: "bk", contextKey: "ck"};
    observedThreat = makeEliteThreat(screen);
    candidates = roster.map((mon, rosterIndex) => ({...mon, rosterIndex, profile: gameData.dex[mon.id]}));
    simSettings.includeFriendLend = true;
    simSettings.directTrials = 500;
    document.querySelector("#sim-opponent-tier").value = "5";
    const inputs = simulationInputs(false);
    const capture = buildLineupCaptureSnapshot(inputs.kind, null, candidates, lineupContextFromSimulationInputs(inputs.kind, inputs));
    const teamA = candidates.map((mon, i) => i === 2 ? {id: i, level: mon.level, speciesId: 20101, formFrom: {}} : {id: i, level: mon.level});
    const resultA = {rows: [], compared: 1, trials: 100, opponentStage: 5, chroma: null,
      best: {team: teamA, wins: 100, trials: 100, clearSeconds: 12, damage: 0.6}, current: null, keepCurrent: false};
    renderWithCalculationRoster("elite", resultA, candidates, {...capture, result: resultA});
    const frozenRoster = Object.isFrozen(lastSimulationView.lineupSnapshot.roster) &&
      lastSimulationView.lineupSnapshot.roster.every(Object.isFrozen);
    const cachedSnapshot = JSON.parse(JSON.stringify(lastSimulationView.lineupSnapshot.roster.map(mon => [mon.guideUid, mon.id, mon.level, mon.rank, Boolean(mon.shiny)])));
    // 계산 이후 후보 목록 재정렬·삭제·능력치 갱신, 화면 선택도 IV로 변경
    const live = candidates.slice().reverse().map(mon => ({...mon, level: 1, rank: 0, shiny: !mon.shiny}));
    live.splice(1, 1);
    candidates = live;
    document.querySelector("#sim-opponent-tier").value = "4";
    const editButtons = created.filter(node => node.textContent === "가상 편성에서 편집");
    const button = editButtons[editButtons.length - 1];
    if (!button) return JSON.stringify({error: "no edit button", texts: created.map(node => node.textContent).filter(Boolean)});
    button.click();
    const imported = {
      opened: lineupState.open,
      stage: lineupState.context.opponentStage,
      mode: lineupState.context.mode,
      tier: lineupState.context.threat.tier,
      chroma: lineupState.context.chroma,
      note: lineupState.legacyNote,
      originHasSnapshot: Boolean(lineupState.origin && lineupState.origin.lineupSnapshot),
      slots: lineupState.slots.map(slot => slot?.base ? ({uid: slot.base.guideUid, id: slot.base.id, name: slot.base.profile?.name,
        level: slot.base.level, rank: slot.base.rank, shiny: Boolean(slot.base.shiny), shinyBonus: slot.base.shinyBonus,
        lent: Boolean(slot.base.lent), lentFrom: slot.base.lentFrom, friendName: slot.base.friendName, bannedMoves: [...(slot.base.bannedMoves ?? [])]}) : null),
    };
    // 원본 결과 복원도 같은 스냅샷을 다시 넘긴다(현재 화면은 IV, 라이브 후보는 변경 상태).
    lineupRestoreOrigin();
    const restoredStage = lastSimulationView.lineupSnapshot?.context?.opponentStage ?? null;
    const restoredTier = lastSimulationView.lineupSnapshot?.roster?.[0]?.level ?? null;
    return JSON.stringify({frozenRoster, cachedSnapshot, imported, restoredStage, restoredTier});
  })()`));
  assert.equal(result.error, undefined, JSON.stringify(result));
  assert.equal(result.frozenRoster, true, "capture roster must be frozen");
  assert.equal(result.imported.opened, true);
  assert.equal(result.imported.stage, 5, "계산 당시 상대 단계(엘리트 V) 유지");
  assert.equal(result.imported.mode, "elite");
  assert.equal(result.imported.tier, 5, "위협 tier도 계산 당시 V 유지");
  assert.equal(result.imported.chroma, null);
  assert.equal(result.imported.originHasSnapshot, true);
  const expected = [
    {uid: "u0", id: 3, name: "이상해꽃", level: 100, rank: 5, shiny: false},
    {uid: "u1", id: 6, name: "리자몽", level: 95, rank: 4, shiny: true, shinyBonus: 0.14},
    {uid: "u2", id: 20101, name: "안농 B", level: 88, rank: 3, shiny: false},
    {uid: "u3", id: 65, name: "후딘", level: 77, rank: 2, shiny: false},
    {uid: "f:f1:m1", id: 25, name: "피카츄", level: 80, rank: 3, shiny: true, shinyBonus: 0.2, lent: true, lentFrom: "f1", friendName: "민수"},
    {uid: "u5", id: 130, name: "갸라도스", level: 55, rank: 1, shiny: false},
  ];
  result.imported.slots.forEach((slot, index) => {
    assert.ok(slot, "slot " + index + " imported");
    for (const [key, value] of Object.entries(expected[index])) assert.deepEqual(slot[key], value, `${index}.${key}`);
  });
  assert.deepEqual(result.imported.slots[1].bannedMoves, ["flamethrower"]);
  assert.match(result.imported.note, /현재 화면은 상대 단계가 달라요/);
  assert.match(result.imported.note, /바뀌거나 사라진 자리 6개/);
  assert.equal(result.restoredStage, 5, "원본 결과 복원도 계산 당시 스냅샷 유지");
  assert.equal(result.restoredTier, 100, "복원 시에도 계산 당시 레벨 스냅샷 사용");
  // 계산 캐시·저장 레이드·세션 저장 경로 모두 스냅샷을 함께 보관한다.
  assert.ok(simPopup.includes("optimizationResults.set(resultKey, {result:data.result,roster:calculationRoster,lineupSnapshot:resultCapture});"));
  assert.ok(simPopup.includes("frozenExpedition = {kind:inputs.kind,key:expeditionSnapshotKey,\n      roster:calculationRoster,result:data.result,tabId:calculationTabId,lineupSnapshot:resultCapture};"));
  assert.ok(simPopup.includes("simulationLineupSnapshot = previousLineupSnapshot;"));
  assert.ok(savedRaid.includes("}, savedRaid.lineupSnapshot ?? null);"));
  assert.ok(savedRaid.includes("buildSavedRaidLineupSnapshot(run, result)"));
  assert.ok(simPopup.includes("function buildSavedRaidLineupSnapshot(run, result)"));
});

/* ---------------- 2. 빈자리 추천 실제 출전 가능 판정 ---------------- */
test("리뷰2: 빈자리 자동 추천은 eliteProjection이 아니라 모드별 실제 출전 가능 플래그로 후보를 고른다", () => {
  const h = panelHarness();
  const eliteCaptured = readRosterCaptured(ELITE_PINNED);
  const captureCaptured = readRosterCaptured(CAPTURE_PINNED);
  // 판독기의 플래그 자체 확인: 같은 종 25의 a2(키우미집)·a3(지하통로)·a5(사탕)는 eliteProjection=true지만 elite=false
  const byUid = Object.fromEntries(eliteCaptured.map(mon => [mon.guideUid, mon]));
  for (const uid of ["a2", "a3", "a5"]) {
    assert.equal(byUid[uid].eliteProjection, true, uid + " eliteProjection");
    assert.equal(byUid[uid].elite, false, uid + " elite");
    assert.equal(byUid[uid].away, true, uid + " away");
  }
  assert.equal(byUid.a4.eliteProjection, false, "교환 중 개체는 가상 투영에서도 제외");
  h.ctx.__eliteCaptured = eliteCaptured;
  h.ctx.__captureCaptured = captureCaptured;
  const result = JSON.parse(h.run(`(() => {
    const toPool = captured => {
      candidates = captured.map((mon, rosterIndex) => ({...mon, rosterIndex, profile: gameData.dex[mon.id]}));
      game = {registeredShinyDex: [], screen: null};
      simSettings.includeFriendLend = true;
    };
    toPool(__eliteCaptured);
    const eliteCtx = {mode: "elite", legendaryMega: false};
    const elitePool = lineupOwnedCandidates(eliteCtx).map(lineupMemberKey);
    lineupState.context = eliteCtx;
    const eliteFill = lineupFillPool([], "owned").map(entry => entry.key);
    // 고정 슬롯 랭크 0은 유지하고 자동 채움 후보에만 랭크 I 이상 정책 적용
    const rank0 = candidates.find(mon => mon.guideUid === "r0");
    lineupState.slots = Array.from({length: lineupMaxSlots}, () => null);
    lineupState.slots[0] = {base: lineupSnapshotFromRoster(rank0, 0), override: null, missing: false};
    lineupState.excluded = [];
    const search = lineupSearchPayload("owned");
    const fixedInfo = search.fixedMons.map(mon => ({uid: mon.guideUid, rank: mon.rank}));
    const poolInfo = search.pool.map(entry => ({key: entry.key, rank: entry.mon.rank}));

    toPool(__captureCaptured);
    const captureCtx = {mode: "capture", legendaryMega: true};
    const capturePool = lineupOwnedCandidates(captureCtx).map(lineupMemberKey);
    lineupState.context = captureCtx;
    const captureFill = lineupFillPool([], "owned").map(entry => entry.key);
    return JSON.stringify({elitePool, eliteFill, capturePool, captureFill, fixedInfo, poolInfo});
  })()`));
  assert.deepEqual([...result.elitePool].sort(), ["a1", "b1", "f:f1:m1", "f:f1:m2"]);
  assert.deepEqual([...result.eliteFill].sort(), ["a1", "b1", "f:f1:m1", "f:f1:m2"]);
  for (const uid of ["a2", "a3", "a4", "a5", "k1", "k2", "r0"]) {
    assert.ok(!result.elitePool.includes(uid), "elite pool must exclude " + uid);
    assert.ok(!result.eliteFill.includes(uid), "elite fill must exclude " + uid);
  }
  // 포획 모드(전설 메가)에서는 칼로스 개체만, 같은 종 25의 칸토 개체·away는 제외
  assert.deepEqual([...result.capturePool].sort(), ["f:f1:m1", "f:f1:m2", "k1", "k2"]);
  assert.deepEqual([...result.captureFill].sort(), ["f:f1:m1", "f:f1:m2", "k1", "k2"]);
  for (const uid of ["a1", "a2", "a3", "a4", "a5", "b1", "r0"]) {
    assert.ok(!result.capturePool.includes(uid), "capture pool must exclude " + uid);
    assert.ok(!result.captureFill.includes(uid), "capture fill must exclude " + uid);
  }
  // 고정 슬롯 랭크 0 유지 + 자동 채움 풀은 전부 랭크 I 이상
  assert.deepEqual(result.fixedInfo, [{uid: "r0", rank: 0}]);
  assert.ok(result.poolInfo.length > 0);
  assert.ok(result.poolInfo.every(row => row.rank >= 1), "fill pool only rank I+");
  assert.ok(!result.poolInfo.some(row => row.key === "r0"));
  // eliteProjection을 출전 가능 필터로 쓰던 경로가 남아 있지 않다.
  assert.ok(!rankPanel.includes("mon.eliteProjection"), "rank-five-panel must not use eliteProjection as an eligibility filter");
});

/* ---------------- 3. 친구 대여 후보 포함·실제 스펙 보존 ---------------- */
test("리뷰3: 친구 대여 ON/OFF·대여 1마리 제한·동일 종 내 개체/대여·이로치 +20% 대여 개체 보존", () => {
  const h = panelHarness();
  const eliteCaptured = readRosterCaptured(ELITE_PINNED);
  h.ctx.__eliteCaptured = eliteCaptured;
  const result = JSON.parse(h.run(`(() => {
    candidates = __eliteCaptured.map((mon, rosterIndex) => ({...mon, rosterIndex, profile: gameData.dex[mon.id]}));
    game = {registeredShinyDex: [], screen: null};
    const ctxElite = {mode: "elite", legendaryMega: false};
    lineupState.context = ctxElite;
    simSettings.includeFriendLend = true;
    const on = lineupOwnedCandidates(ctxElite).map(lineupMemberKey);
    const ownedFillV = lineupFillPool([], "ownedV").map(entry => ({key: entry.key, rank: entry.mon.rank,
      shiny: Boolean(entry.mon.shiny), shinyBonus: entry.mon.shinyBonus, lent: Boolean(entry.mon.lent), statMult: entry.mon.statMult}));
    const ownedFill = lineupFillPool([], "owned").map(entry => ({key: entry.key, rank: entry.mon.rank, lent: Boolean(entry.mon.lent)}));
    simSettings.includeFriendLend = false;
    const off = lineupOwnedCandidates(ctxElite).map(lineupMemberKey);
    simSettings.includeFriendLend = true;
    // 이미 대여 1자리가 고정된 팀: 다른 대여 후보는 제외, 내 개체는 유지
    const lentM1 = {...candidates.find(mon => mon.guideUid === "f:f1:m1"), profile: gameData.dex[25]};
    const withLentFixed = lineupFillPool([lentM1], "owned").map(entry => entry.key);
    // 같은 종(25) 내 개체가 고정된 경우: 같은 종 대여는 제외되지만 다른 종 대여는 허용(최대 1마리)
    const ownA1 = {...candidates.find(mon => mon.guideUid === "a1"), profile: gameData.dex[25]};
    const withOwnFixed = lineupFillPool([ownA1], "owned").map(entry => entry.key);
    // 동일 종 25 내 일반 개체와 대여 개체는 후보 풀에 함께 존재한다.
    return JSON.stringify({on, off, ownedFillV, ownedFill, withLentFixed, withOwnFixed});
  })()`));
  assert.ok(result.on.includes("f:f1:m1") && result.on.includes("f:f1:m2"), "친구 허용 시 대여 후보 포함");
  assert.ok(!result.off.includes("f:f1:m1") && !result.off.includes("f:f1:m2"), "친구 미허용 시 대여 후보 제외");
  assert.ok(result.off.includes("a1") && result.off.includes("b1"));
  assert.ok(result.on.includes("a1") && result.on.includes("f:f1:m1"), "동일 종 내 개체+대여 후보가 함께 후보가 된다");
  const vM1 = result.ownedFillV.find(row => row.key === "f:f1:m1");
  const vM2 = result.ownedFillV.find(row => row.key === "f:f1:m2");
  const vA1 = result.ownedFillV.find(row => row.key === "a1");
  assert.ok(vM1 && vM2 && vA1);
  assert.equal(vA1.rank, 5, "내 개체는 가상 V 가정");
  assert.equal(vM1.rank, 4, "대여 개체는 실제 랭크 유지 (V로 덮지 않음)");
  assert.equal(vM1.shinyBonus, 0.2, "대여 이로치 +20% 보너스 유지");
  assert.equal(vM1.lent, true);
  assert.equal(vM2.rank, 5);
  assert.equal(vM2.shinyBonus, 0.2);
  assert.equal(vM1.statMult, 1, "대여 개체 실제 능력치 배율 유지");
  const fillM1 = result.ownedFill.find(row => row.key === "f:f1:m1");
  assert.equal(fillM1.rank, 4, "실제 보유 후보 모드에서도 대여 랭크 유지");
  assert.deepEqual([...result.withLentFixed], ["b1"], "대여 1마리 고정 시 다른 대여 후보·같은 종 배제");
  assert.deepEqual([...result.withOwnFixed].sort(), ["b1", "f:f1:m2"], "같은 종 내 대여는 배제, 다른 종 대여는 허용");
  // 워커의 내 보유 V 탐색도 대여 개체의 실제 랭크·이로치 보너스를 덮지 않는다.
  const w = workerHarness();
  const rankFiveReal = w.runTask({
    kind: "elite-rank-five", modeKind: "elite", trials: 100, deep: false,
    candidates: [
      {id: 3, profile: w.dex[3], guideUid: "own1", rosterIndex: 0, level: 90, rank: 3, rankKnown: true, shiny: false, statMult: 1, taste: null, bannedMoves: []},
      {id: 25, profile: w.dex[25], guideUid: "f:f1:m1", rosterIndex: 1, level: 80, rank: 4, rankKnown: true, shiny: true, shinyBonus: 0.2, shinyBonusEstimated: false, statMult: 1, taste: null, bannedMoves: [], lent: true},
    ],
    threat: {target: w.dex[150], foeTypes: w.dex[150].types, tier: 5, available: []},
    screen: {target: 150, zone: 150, size: 6, level: 100, tier: 5, chroma: null, encounter: "zone", region: "kanto"},
    opponentTier: 5,
  });
  assert.ok(rankFiveReal.result, "rank-five result returned: " + JSON.stringify(rankFiveReal).slice(0, 120));
  const members = rankFiveReal.result.members;
  const own = members.find(mon => mon.id === 3);
  const lent = members.find(mon => mon.id === 25);
  assert.equal(own.rank, 5, "내 개체는 V 가정");
  assert.equal(lent.rank, 4, "워커도 대여 개체 랭크를 V로 덮지 않음");
  assert.equal(lent.shinyBonus, 0.2, "워커도 대여 이로치 보너스 유지");
  assert.equal(lent.lent, true);
});

/* ---------------- 4. 상대 단계 정규화 스냅샷 일치 ---------------- */
test("리뷰4: 수동 상대 단계(엘리트 V/이로치 V/역방향)가 팀 비교·가상편성·빈자리 탐색에 같은 정규화 입력으로 전달된다", () => {
  const h = panelHarness();
  const result = JSON.parse(h.run(`(() => {
    const makeScreen = (tier, extra = {}) => ({mode: "elite", target: 150, zone: 150, tier, chroma: null,
      level: 100, size: 6, encounter: "zone", region: "kanto", selected: [0, 1], selectedCount: 2, usesAdventureTeam: false, ...extra});
    const ids = [3, 6, 9, 65, 76, 130];
    const roster = ids.map((id, i) => ({id, level: 100, guideUid: "u" + i, region: "kanto", rank: 5, rankKnown: true,
      shiny: false, statMult: 1, taste: null, bannedMoves: [], away: false, elite: true, eliteProjection: true, captureEligible: true}));
    const scenarios = [
      {name: "elite IV → V", tier: 5, select: "5", extra: {}, expect: {kind: "elite", tier: 5, chroma: null, stage: 5}},
      {name: "elite IV → 이로치 V", tier: 4, select: "6", extra: {}, expect: {kind: "elite", tier: 5, chroma:2, stage: 6}},
      {name: "elite V → IV (역방향)", tier: 5, select: "4", extra: {}, expect: {kind: "elite", tier: 4, chroma: null, stage: 4}},
      {name: "전설 메가 포획 → 이로치 포획", tier: 5, select: "6", extra: {mode: "capture", legendaryMega: true, target: 73831, zone: 73831, region: "kalos"}, expect: {kind: "capture", tier: 5, chroma: 2, stage: 6}},
      {name: "전설 메가 포획 → 일반 포획", tier: 5, select: "7", extra: {mode: "capture", legendaryMega: true, target: 73831, zone: 73831, region: "kalos"}, expect: {kind: "capture", tier: 1, chroma: null, stage: 7}},
      {name: "전설 메가 포획 → 엘리트 IV", tier: 5, select: "4", extra: {mode: "capture", legendaryMega: true, target: 73831, zone: 73831, region: "kalos"}, expect: {kind: "elite", tier: 4, chroma: null, stage: 4}},
    ];
    const out = [];
    for (const scenario of scenarios) {
      const screen = makeScreen(scenario.tier, scenario.extra);
      game = {screen, captured: roster.map(mon => ({...mon})), battleKey: "bk", contextKey: "ck"};
      observedThreat = makeEliteThreat(screen);
      candidates = roster.map((mon, i) => ({...mon, rosterIndex: i, profile: gameData.dex[mon.id]}));
      simSettings.includeFriendLend = true; simSettings.directTrials = 500;
      document.querySelector("#sim-opponent-tier").value = scenario.select;
      const inputs = simulationInputs(false);
      const context = currentLineupContext();
      openLineupEditor({source: "blank", team: candidates.map((_, i) => ({id: i})), roster: candidates, context});
      const exact = lineupExactPayload();
      // 빈 자리 탐색(5마리 + 1자리) 요청 payload
      lineupState.slots[5] = null;
      lineupState.lastCalc = null;
      workers.length = 0;
      lineupRunFillSearch();
      const fillRequest = workers[0]?.requests[0] ?? null;
      lineupStopWorker();
      out.push({name: scenario.name, expect: scenario.expect,
        inputs: {kind: inputs.kind, tier: inputs.threat.tier, chroma: inputs.screen.chroma, opp: inputs.opponentTier},
        context: {kind: context.mode, tier: context.threat.tier, chroma: context.screen.chroma, opp: context.opponentTier, stage: context.opponentStage},
        exact: exact && {kind: exact.modeKind, tier: exact.threat.tier, chroma: exact.screen.chroma, opp: exact.opponentTier},
        fill: fillRequest && {kind: fillRequest.modeKind, tier: fillRequest.threat.tier, chroma: fillRequest.screen.chroma, opp: fillRequest.opponentTier, kindRequest: fillRequest.kind}});
    }
    return JSON.stringify(out);
  })()`));
  for (const row of result) {
    assert.ok(row.exact && row.fill, row.name + " payloads exist");
    for (const key of ["inputs", "context", "exact", "fill"]) {
      const view = row[key];
      assert.equal(view.kind, row.expect.kind, `${row.name} ${key}.kind`);
      assert.equal(view.tier, row.expect.tier, `${row.name} ${key}.tier`);
      assert.equal(view.chroma, row.expect.chroma, `${row.name} ${key}.chroma`);
      assert.equal(view.opp ?? view.stage, row.expect.stage, `${row.name} ${key}.stage`);
    }
    assert.equal(row.fill.kindRequest, "lineup-fill");
  }

  // 워커: 같은 정규화 스냅샷이면 팀 비교 경로와 직접 편성(exact)이 같은 보스 최대 HP·능력치·고정 seed 결과를 낸다.
  const w = workerHarness();
  const cases = [
    {label: "V", rawTier: 4, rawChroma: null, stage: 5},
    {label: "이로치 V", rawTier: 4, rawChroma: null, stage: 6},
    {label: "V→IV", rawTier: 5, rawChroma: null, stage: 4},
  ];
  const stats = {};
  for (const item of cases) {
    w.ctx.__case = json(item);
    const out = JSON.parse(w.run(`(() => {
      trials = 20;
      const item = __case;
      const cands = [3, 6, 9, 65, 76, 130].map((id, i) => ({id, profile: gameData.dex[id], rosterIndex: i,
        level: 100, rank: 5, rankKnown: true, shiny: false, statMult: 1, taste: null, bannedMoves: []}));
      const rawThreat = {target: gameData.dex[150], foeTypes: gameData.dex[150].types, tier: item.rawTier, available: []};
      const rawScreen = {target: 150, zone: 150, size: 6, level: 100, tier: item.rawTier, chroma: item.rawChroma,
        encounter: "zone", region: "kanto", currentTeam: [], formCandidates: [], megaInventory: null};
      const snap = raidOpponentSnapshot({kind: "elite", threat: rawThreat, screen: rawScreen, stage: item.stage});
      const pick = r => r && ({wins: r.wins, trials: r.trials, clearSeconds: r.clearSeconds, lossSeconds: r.lossSeconds, damage: r.damage});
      const exactScreen = {...snap.screen, currentTeam: [], formCandidates: [], megaInventory: null,
        fullDexProjection: false, projectionAlternatives: false, diagnosticCapture: false, exactProjection: true, fillProjection: false};
      const team = pkcDrainTask(raidBenchmarksTask("elite", cands, snap.threat,
        {...snap.screen, currentTeam: cands, diagnosticCapture: true}, false, undefined, false));
      const exact = pkcDrainTask(raidBenchmarksTask("elite", cands, snap.threat, exactScreen, false, undefined, false));
      const rawExact = pkcDrainTask(raidBenchmarksTask("elite", cands, rawThreat,
        {...rawScreen, exactProjection: true, fillProjection: false}, false, undefined, false));
      return JSON.stringify({
        stage: snap.stage, tier: snap.threat.tier, chroma: snap.screen.chroma,
        boss: {maxHp: team.diagnostics.boss.maxHp, finalStats: team.diagnostics.boss.finalStats, rank: team.diagnostics.boss.rank,
          hpFactor: team.diagnostics.hpFactor, powerFactor: team.diagnostics.powerFactor, shinyHp: team.diagnostics.shinyHp, shinyPower: team.diagnostics.shinyPower},
        teamCurrent: pick(team.current), exactBest: pick(exact.best), rawExactBest: pick(rawExact.best),
      });
    })()`));
    assert.equal(out.stage, item.stage, item.label + " stage");
    assert.deepEqual(out.exactBest, out.teamCurrent, item.label + ": 팀 비교와 가상편성(직접) 결과가 완전히 같아야 함");
    assert.notDeepEqual(out.exactBest, out.rawExactBest, item.label + ": 수동 단계를 무시한 raw 입력과는 달라야 함");
    stats[item.label] = out;
  }
  assert.ok(stats.V.boss.maxHp !== stats["이로치 V"].boss.maxHp, "이로치 V 보스 최대 HP 근거가 달라야 함");
  assert.ok(stats.V.boss.maxHp !== stats["V→IV"].boss.maxHp, "IV/V 보스 최대 HP 근거가 달라야 함");
  for (const key of ["hp", "atk", "def", "spa", "spd", "spe"]) {
    assert.ok(stats.V.boss.finalStats[key] !== stats["V→IV"].boss.finalStats[key], "보스 " + key + " 최종 보정치가 V/IV에서 달라야 함");
  }
  assert.ok(stats.V.boss.finalStats.atk !== stats["이로치 V"].boss.finalStats.atk, "이로치 V 보스 공격 보정 근거 차이");

  // 워커 핸들러 자체가 raw payload + opponentTier를 정규화한다: lineup-exact/fill 결과가 정규화 입력과 동일.
  const gameDex = w.dex;
  const c6 = [3, 6, 9, 65, 76, 130].map((id, i) => ({id, profile: gameDex[id], rosterIndex: i, level: 100, rank: 5,
    rankKnown: true, shiny: false, statMult: 1, taste: null, bannedMoves: []}));
  const wctx = w.ctx;
  wctx.__rawThreat = {tier: 4, foeTypes: gameDex[150].types, available: [], target: gameDex[150]};
  wctx.__rawScreen = {target: 150, zone: 150, size: 6, level: 100, tier: 4, chroma: null, encounter: "zone", region: "kanto", currentTeam: [], formCandidates: [], megaInventory: null};
  wctx.__c6 = c6;
  for (const item of [
    {label: "V", stage: 5, normalized: stats.V},
    {label: "이로치 V", stage: 6, normalized: stats["이로치 V"]},
    {label: "V→IV", rawTier: 5, stage: 4, normalized: stats["V→IV"]},
  ]) {
    const rawPayloadThreat = {...wctx.__rawThreat, tier: item.rawTier ?? 4};
    const rawPayloadScreen = {...wctx.__rawScreen, tier: item.rawTier ?? 4};
    const exactRaw = w.runTask({kind: "lineup-exact", modeKind: "elite", candidates: c6, threat: rawPayloadThreat,
      screen: rawPayloadScreen, opponentTier: item.stage, trials: 100, deep: false});
    assert.ok(exactRaw.result, item.label + " lineup-exact: " + JSON.stringify(exactRaw).slice(0, 120));
    assert.equal(exactRaw.result.scenario.stage, item.stage);
    const normalizedThreat = {...rawPayloadThreat, tier: item.normalized.tier};
    const normalizedScreen = {...rawPayloadScreen, chroma: item.normalized.chroma};
    w.run("trials = 100;");
    wctx.__normThreat = normalizedThreat;
    wctx.__normScreen = {...normalizedScreen, currentTeam: [], formCandidates: [], megaInventory: null,
      fullDexProjection: false, projectionAlternatives: false, diagnosticCapture: false, exactProjection: true, fillProjection: false};
    const directResult = w.run(`JSON.stringify(pkcDrainTask(raidBenchmarksTask("elite", __c6, __normThreat, __normScreen, false, undefined, false)).best)`);
    const directBest = JSON.parse(directResult);
    assert.equal(exactRaw.result.scenario.best.wins, directBest.wins, item.label + " exact wins");
    assert.equal(exactRaw.result.scenario.best.damage, directBest.damage, item.label + " exact damage");
    assert.equal(exactRaw.result.scenario.best.lossSeconds, directBest.lossSeconds, item.label + " exact lossSeconds");

    // 빈 자리 탐색도 raw payload + 단계 지정과 정규화 입력 결과가 동일
    const fillBase = {
      kind: "lineup-fill", modeKind: "elite", trials: 100, deep: false,
      candidates: [3, 6, 9, 65, 76].map((id, i) => ({id, profile: gameDex[id], rosterIndex: -(i + 1), level: 100, rank: 5, rankKnown: true,
        shiny: false, statMult: 1, taste: null, bannedMoves: []})),
      fillMons: [130, 94].map((id, i) => ({id, profile: gameDex[id], rosterIndex: 10 + i, level: 100, rank: 5, rankKnown: true,
        shiny: false, statMult: 1, taste: null, bannedMoves: []})),
    };
    const fillRaw = w.runTask({...fillBase, threat: rawPayloadThreat, screen: rawPayloadScreen, opponentTier: item.stage});
    const fillNorm = w.runTask({...fillBase, threat: normalizedThreat, screen: normalizedScreen, opponentTier: item.stage});
    const combos = msg => msg.result.scenarios[0].combos.map(c => ({wins: c.wins, damage: c.damage, lossSeconds: c.lossSeconds, fills: c.fills}));
    assert.equal(fillRaw.result.scenarios[0].stage, item.stage);
    assert.deepEqual(combos(fillRaw), combos(fillNorm), item.label + " fill raw/normalized mismatch");
  }
});

/* ---------------- 5. 6마리 미만 직접 계산 ---------------- */
test("리뷰5: 직접 시뮬레이션은 모드별 최소 인원(1/3/5/6·빈 슬롯)을 허용하고 6마리 필수 모드는 유지·빈자리 채우기와 분리된다", () => {
  const w = workerHarness();
  const wctx = w.ctx;
  // elite·전설 메가 포획: 1..6 합법, 0/7 불법. 6마리 필수 모드(elite-league, 일반 포획 capture): 6만 합법.
  wctx.__members = n => json([3, 6, 9, 65, 76, 130, 94].slice(0, n).map((id, i) => ({
    id, rosterIndex: i, level: 100, rank: 5, rankKnown: true, shiny: false, statMult: 1, taste: null, bannedMoves: [],
    profile: w.dex[id],
  })));
  const validation = JSON.parse(w.run(`(() => {
    const out = {};
    for (const mode of [{mode: "elite"}, {mode: "capture", legendaryMega: true}, {mode: "capture", legendaryMega: false}, {mode: "elite-league"}]) {
      const key = mode.mode + (mode.mode === "capture" ? (mode.legendaryMega ? ":mega" : ":normal") : "");
      out[key] = {};
      for (const n of [0, 1, 3, 5, 6, 7]) out[key][n] = projectionLineupError(__members(n), mode);
    }
    // 조합 규칙(두 전설, 같은 종, 대여 2마리)은 6마리 미만에서도 그대로 검증
    const legendA = {...__members(1)[0], id: 150, profile: gameData.dex[150]};
    const legendB = {...__members(2)[1], id: 151, profile: gameData.dex[151]};
    out.pairLegend = projectionLineupError([legendA, legendB], {mode: "elite"});
    const twinA = {...__members(1)[0], id: 25, profile: gameData.dex[25], rosterIndex: 10, guideUid: "x1"};
    const twinB = {...__members(2)[1], id: 25, profile: gameData.dex[25], rosterIndex: 11, guideUid: "x2"};
    out.pairSpecies = projectionLineupError([twinA, twinB], {mode: "elite"});
    const lentA = {...__members(1)[0], rosterIndex: 12, guideUid: "f:a", lent: true};
    const lentB = {...__members(2)[1], rosterIndex: 13, guideUid: "f:b", lent: true};
    out.pairLent = projectionLineupError([lentA, lentB], {mode: "elite"});
    return JSON.stringify(out);
  })()`));
  for (const key of ["elite", "capture:mega"]) {
    assert.match(validation[key][0], /1마리 이상/, key + " 0명 불가");
    for (const n of [1, 3, 5, 6]) assert.equal(validation[key][n], null, `${key} ${n}마리 합법`);
    assert.match(validation[key][7], /최대 6마리/, key + " 7명 불가");
  }
  for (const key of ["capture:normal", "elite-league"]) {
    for (const n of [0, 1, 3, 5]) assert.match(validation[key][n], /6마리/, `${key} ${n}명 불가`);
    assert.equal(validation[key][6], null, key + " 6마리 합법");
    assert.match(validation[key][7], /최대 6마리/, key + " 7명 불가");
  }
  assert.match(validation.pairLegend, /전설·환상/);
  assert.match(validation.pairSpecies, /같은 종/);
  assert.match(validation.pairLent, /같은 종/);

  // 워커 lineup-exact: elite 1/3/5/6 성공, 0/7 오류, 전설 메가 포획 5마리 성공
  const baseScreen = {target: 150, zone: 150, size: 6, level: 100, tier: 5, chroma: null, encounter: "zone", region: "kanto",
    currentTeam: [], formCandidates: [], megaInventory: null};
  const makeCands = n => json([3, 6, 9, 65, 76, 130, 94].slice(0, n).map((id, i) => ({id, profile: w.dex[id], rosterIndex: i, level: 100, rank: 5,
    rankKnown: true, shiny: false, statMult: 1, taste: null, bannedMoves: []})));
  wctx.__baseScreen = baseScreen;
  wctx.__threat = {target: w.dex[150], foeTypes: w.dex[150].types, tier: 5, available: []};
  for (const n of [1, 3, 5, 6]) {
    wctx.__cands = makeCands(n);
    const out = w.runTask({kind: "lineup-exact", modeKind: "elite", candidates: wctx.__cands, threat: wctx.__threat,
      screen: wctx.__baseScreen, opponentTier: 5, trials: 100, deep: false});
    assert.ok(out.result, n + "마리 계산 성공: " + JSON.stringify(out).slice(0, 120));
    assert.equal(out.result.scenario.best.team.length, n, n + "마리 팀 길이");
    assert.equal(out.result.scenario.best.trials, 100);
  }
  wctx.__cands = makeCands(0);
  const zero = w.runTask({kind: "lineup-exact", modeKind: "elite", candidates: [], threat: wctx.__threat,
    screen: wctx.__baseScreen, opponentTier: 5, trials: 100, deep: false});
  assert.equal(zero.error, true);
  assert.match(zero.message, /1마리 이상/);
  wctx.__cands = makeCands(7);
  const seven = w.runTask({kind: "lineup-exact", modeKind: "elite", candidates: wctx.__cands, threat: wctx.__threat,
    screen: wctx.__baseScreen, opponentTier: 5, trials: 100, deep: false});
  assert.equal(seven.error, true);
  assert.match(seven.message, /최대 6마리/);
  // 전설 메가 포획 5마리(포획 모드, chroma 2, stage 6) 성공
  wctx.__cands = makeCands(5);
  wctx.__capScreen = {target: 73831, zone: 73831, size: 6, level: 100, tier: 5, chroma: 2, encounter: "zone", region: "kalos",
    legendaryMega: true, currentTeam: [], formCandidates: [], megaInventory: null};
  wctx.__capThreat = {target: w.dex[73831], foeTypes: w.dex[73831].types, tier: 5, available: []};
  const cap5 = w.runTask({kind: "lineup-exact", modeKind: "capture", candidates: wctx.__cands, threat: wctx.__capThreat,
    screen: wctx.__capScreen, opponentTier: 6, trials: 100, deep: false});
  assert.ok(cap5.result, "전설 메가 포획 5마리 성공: " + JSON.stringify(cap5).slice(0, 120));
  assert.equal(cap5.result.scenario.best.team.length, 5);
  assert.equal(cap5.result.scenario.stage, 6);
  // 워커 내부 exactProjection 검증에서도 6마리 필수 모드(일반 포획 capture)는 5마리 거부·6마리 허용
  const strict = JSON.parse(w.run(`(() => {
    trials = 100;
    const threat = {target: gameData.dex[150], foeTypes: gameData.dex[150].types, tier: 1, available: []};
    const screen = {target: 150, zone: 150, size: 2, level: 100, tier: 1, chroma: null, encounter: "raid", region: "kanto",
      currentTeam: [], formCandidates: [], megaInventory: null, exactProjection: true};
    const five = [3, 6, 9, 65, 76].map((id, i) => ({id, profile: gameData.dex[id], rosterIndex: i, level: 100, rank: 5, rankKnown: true, shiny: false, statMult: 1, taste: null, bannedMoves: []}));
    const six = [3, 6, 9, 65, 76, 130].map((id, i) => ({id, profile: gameData.dex[id], rosterIndex: i, level: 100, rank: 5, rankKnown: true, shiny: false, statMult: 1, taste: null, bannedMoves: []}));
    let error = null, ok = false;
    try { pkcDrainTask(raidBenchmarksTask("capture", five, threat, screen, false, undefined, false)); } catch (e) { error = e.message; }
    try { const r = pkcDrainTask(raidBenchmarksTask("capture", six, threat, screen, false, undefined, false)); ok = Boolean(r.best); } catch (e) { error = e.message; }
    return JSON.stringify({error, ok});
  })()`));
  assert.match(strict.error, /6마리/, "6마리 필수 모드는 5마리 거부");
  assert.equal(strict.ok, true, "6마리는 기존대로 허용");

  // 패널: 빈 슬롯 포함 1/3/5/6마리 직접 계산 가능, 빈자리 자동 채우기는 1..5 고정 슬롯 전용으로 분리
  const h = panelHarness();
  const panelOut = JSON.parse(h.run(`(() => {
    const screen = {mode: "elite", target: 150, zone: 150, tier: 5, chroma: null, level: 100, size: 6,
      encounter: "zone", region: "kanto", selected: [], selectedCount: 0, usesAdventureTeam: false};
    const roster = [3, 6, 9, 65, 76, 130].map((id, i) => ({id, level: 100, guideUid: "u" + i, region: "kanto", rank: 5,
      rankKnown: true, shiny: false, statMult: 1, taste: null, bannedMoves: [], away: false, elite: true, eliteProjection: true, captureEligible: true}));
    game = {screen, captured: roster, battleKey: "bk", contextKey: "ck"};
    observedThreat = makeEliteThreat(screen);
    candidates = roster.map((mon, i) => ({...mon, rosterIndex: i, profile: gameData.dex[mon.id]}));
    simSettings.directTrials = 500;
    document.querySelector("#sim-opponent-tier").value = "5";
    const context = currentLineupContext();
    const results = {};
    const openWithSlots = slots => {
      openLineupEditor({source: "blank", team: [], roster: candidates, context});
      lineupState.slots = Array.from({length: lineupMaxSlots}, (_, i) => {
        const rosterIndex = slots[i];
        return rosterIndex == null ? null : {base: lineupSnapshotFromRoster(candidates[rosterIndex], i), override: null, missing: false};
      });
      renderLineupEditor();
      const calculate = rankNode("lineup-calculate");
      const fill = rankNode("lineup-fill-search");
      const payload = lineupExactPayload();
      return {disabled: calculate.disabled, fillHidden: fill.hidden, payloadMembers: payload ? payload.members.length : null,
        slots: payload ? payload.members.map(mon => mon.guideUid) : null};
    };
    results.empty = openWithSlots([null, null, null, null, null, null]);
    results.oneGap = openWithSlots([0, null, 1, null, null, null]);   // 2마리, 빈 슬롯 포함
    results.three = openWithSlots([0, null, 1, null, 2, null]);
    results.five = openWithSlots([0, 1, 2, null, 3, 4]);
    results.six = openWithSlots([0, 1, 2, 3, 4, 5]);
    // 1마리
    results.one = openWithSlots([3, null, null, null, null, null]);
    // 빈자리 자동 채우기 분리: 6마리에서는 시작하지 않고, 5마리에서는 시작한다.
    workers.length = 0;
    openWithSlots([0, 1, 2, 3, 4, 5]);
    lineupRunFillSearch();
    results.fillAtSixWorkers = workers.length;
    openWithSlots([0, 1, 2, 3, 4, null]);
    lineupRunFillSearch();
    results.fillAtFiveWorkers = workers.length;
    results.fillKind = workers[0]?.requests[0]?.kind ?? null;
    lineupStopWorker();
    // 전설 메가 포획 컨텍스트: 5마리도 직접 계산 가능
    const capCtx = {mode: "capture", legendaryMega: true, target: 73831, zone: 73831, level: 100, size: 6,
      chroma: 2, label: "전설 메가 레이드 · 이로치 포획", opponentStage: 6, stageLabel: "이로치 포획",
      screen: {target: 73831, zone: 73831, level: 100, size: 6, chroma: 2, legendaryMega: true, worldBoss: false, encounter: "zone", region: "kalos"},
      threat: {target: gameData.dex[73831], foeTypes: gameData.dex[73831].types, tier: 5, available: []}};
    openLineupEditor({source: "blank", team: [], roster: candidates, context: capCtx});
    lineupState.slots = Array.from({length: lineupMaxSlots}, (_, i) => i < 5 ? {base: lineupSnapshotFromRoster(candidates[i], i), override: null, missing: false} : null);
    renderLineupEditor();
    const capPayload = lineupExactPayload();
    results.captureFive = {disabled: rankNode("lineup-calculate").disabled, payload: capPayload && {mode: capPayload.modeKind, n: capPayload.members.length, stage: capPayload.opponentTier, chroma: capPayload.screen.chroma}};
    return JSON.stringify(results);
  })()`));
  assert.equal(panelOut.empty.disabled, true);
  assert.equal(panelOut.empty.payloadMembers, null);
  for (const key of ["one", "oneGap", "three", "five", "six"]) {
    assert.equal(panelOut[key].disabled, false, key + " 직접 계산 가능");
    assert.ok(panelOut[key].payloadMembers >= 1, key + " payload");
  }
  assert.equal(panelOut.three.payloadMembers, 3);
  assert.equal(panelOut.five.payloadMembers, 5);
  assert.equal(panelOut.six.payloadMembers, 6);
  assert.deepEqual(panelOut.oneGap.slots, ["u0", "u1"]);
  assert.equal(panelOut.six.fillHidden, true, "6마리는 빈자리 채우기 숨김");
  assert.equal(panelOut.three.fillHidden, false, "빈자리 있을 때만 채우기 표시");
  assert.equal(panelOut.fillAtSixWorkers, 0, "6마리에서는 빈자리 자동 채우기 시작하지 않음");
  assert.equal(panelOut.fillAtFiveWorkers, 1, "5마리에서는 빈자리 자동 채우기 시작");
  assert.equal(panelOut.fillKind, "lineup-fill");
  assert.equal(panelOut.captureFive.disabled, false);
  assert.equal(panelOut.captureFive.payload.mode, "capture");
  assert.equal(panelOut.captureFive.payload.n, 5);
  assert.equal(panelOut.captureFive.payload.stage, 6);
  assert.equal(panelOut.captureFive.payload.chroma, 2);
});

/* ---------------- 6. 계산 취소 시 worker 즉시 중단 ---------------- */
test("리뷰6: 계산 취소 시 worker를 즉시 terminate하고 새 요청은 새 worker로 지연·오염 없이 완료된다", () => {
  const h = panelHarness();
  const result = JSON.parse(h.run(`(() => {
    const screen = {mode: "elite", target: 150, zone: 150, tier: 4, chroma: null, level: 100, size: 6,
      encounter: "zone", region: "kanto", selected: [], selectedCount: 0, usesAdventureTeam: false};
    const roster = [3, 6, 9, 65, 76, 130].map((id, i) => ({id, level: 100, guideUid: "u" + i, region: "kanto", rank: 5,
      rankKnown: true, shiny: false, statMult: 1, taste: null, bannedMoves: [], away: false, elite: true, eliteProjection: true, captureEligible: true}));
    game = {screen, captured: roster, battleKey: "bk", contextKey: "ck"};
    observedThreat = makeEliteThreat(screen);
    candidates = roster.map((mon, i) => ({...mon, rosterIndex: i, profile: gameData.dex[mon.id]}));
    simSettings.directTrials = 500;
    document.querySelector("#sim-opponent-tier").value = "5";
    const context = currentLineupContext();
    openLineupEditor({source: "blank", team: candidates.map((_, i) => ({id: i})), roster: candidates, context});
    const calcButton = rankNode("lineup-calculate");
    const status = rankNode("lineup-status");
    calcButton.click(); // worker0 시작
    const started = {busy: lineupState.busy, disabled: calcButton.disabled, text: calcButton.textContent,
      workers: workers.length, request: workers[0] && {kind: workers[0].requests[0].kind, requestId: workers[0].requests[0].requestId}};
    calcButton.click(); // 취소 (버튼 클릭)
    const cancelled = {busy: lineupState.busy, terminated: workers[0].terminated, status: status.textContent,
      editorOpen: lineupState.open};
    calcButton.click(); // 새 요청 → 새 worker
    const restarted = {busy: lineupState.busy, workers: workers.length, newTerminated: workers[1]?.terminated,
      requestId: workers[1]?.requests[0]?.requestId};
    // 취소된 worker0의 늦은 결과는 무시된다.
    workers[0].onmessage({data: {result: {kind: "lineup-exact", scenario: {stage: 5, best: {team: [], wins: 99, trials: 100}}, source: "lineup", members: [], trials: 100}}});
    const afterStale = {busy: lineupState.busy, lastCalc: lineupState.lastCalc, calcResults: calcResults.length, w1Terminated: workers[1].terminated};
    // 새 worker1의 결과가 정상 반영
    workers[1].onmessage({data: {result: {kind: "lineup-exact", scenario: {stage: 5, best: {team: [{id: 0}], wins: 7, trials: 500}}, source: "lineup", members: [], trials: 500}}});
    const completed = {busy: lineupState.busy, terminated1: workers[1].terminated, calcResults: calcResults.length,
      wins: calcResults[0]?.result?.scenario?.best?.wins ?? null, editorOpen: lineupState.open};
    // 편집기 닫기로 취소: 실행 중 worker 즉시 종료
    openLineupEditor({source: "blank", team: candidates.map((_, i) => ({id: i})), roster: candidates, context});
    lineupStartCalculation();
    const closingWorker = workers[workers.length - 1];
    const beforeClose = {busy: lineupState.busy, terminated: closingWorker.terminated};
    lineupClose({restore: false});
    const afterClose = {busy: lineupState.busy, terminated: closingWorker.terminated};
    // 편성 변경으로 취소: 진행 중 빈자리 탐색 worker 즉시 종료
    openLineupEditor({source: "blank", team: candidates.slice(0, 5).map((_, i) => ({id: i})), roster: candidates, context});
    lineupRunFillSearch();
    const fillWorker = workers[workers.length - 1];
    const fillStarted = {busy: lineupState.busy, kind: fillWorker.requests[0]?.kind ?? null, terminated: fillWorker.terminated};
    lineupState.slots[0].override = {rank: 4};
    lineupDraftChanged();
    const fillCancelled = {busy: lineupState.busy, terminated: fillWorker.terminated};
    return JSON.stringify({started, cancelled, restarted, afterStale, completed, beforeClose, afterClose, fillStarted, fillCancelled});
  })()`));
  assert.equal(result.started.busy, "exact");
  assert.equal(result.started.disabled, false, "계산 중 취소 버튼은 눌릴 수 있어야 함");
  assert.equal(result.started.text, "계산 취소");
  assert.equal(result.started.workers, 1);
  assert.equal(result.started.request.kind, "lineup-exact");
  assert.equal(result.cancelled.busy, null);
  assert.equal(result.cancelled.terminated, true, "취소 즉시 worker terminate");
  assert.match(result.cancelled.status, /취소/);
  assert.equal(result.cancelled.editorOpen, true);
  assert.equal(result.restarted.busy, "exact");
  assert.equal(result.restarted.workers, 2, "새 계산은 새 worker로 시작");
  assert.notEqual(result.restarted.requestId, result.started.request.requestId);
  assert.equal(result.afterStale.calcResults, 0, "취소된 worker의 늦은 결과는 무시");
  assert.equal(result.afterStale.busy, "exact");
  assert.equal(result.afterStale.lastCalc, null);
  assert.equal(result.completed.calcResults, 1);
  assert.equal(result.completed.wins, 7, "새 worker의 결과만 반영");
  assert.equal(result.completed.terminated1, true);
  assert.equal(result.completed.busy, null);
  assert.equal(result.completed.editorOpen, false);
  assert.equal(result.beforeClose.terminated, false);
  assert.equal(result.afterClose.terminated, true, "편집기 닫기 시 즉시 terminate");
  assert.equal(result.afterClose.busy, null);
  assert.equal(result.fillStarted.busy, "fill");
  assert.equal(result.fillStarted.kind, "lineup-fill");
  assert.equal(result.fillCancelled.terminated, true, "편성 변경 시 빈자리 탐색 worker 즉시 terminate");
  assert.equal(result.fillCancelled.busy, null);
  // 소스 계약: 취소 경로가 request id 무효화만 하지 않고 worker.terminate()를 호출한다.
  assert.ok(rankPanel.includes("function lineupStopWorker() {"));
  assert.ok(rankPanel.includes("if (worker) { try { worker.terminate(); } catch {} }"));
  assert.ok(rankPanel.includes("lineupStopWorker();"));
  assert.ok(simPopup.includes("simulationWorker?.terminate();"));
  // 공통 정규화 함수는 시뮬레이션 공통 모듈에 있다(패널·워커 공유).
  assert.ok(commonSrc.includes("function raidOpponentSnapshot("));
});

test("후속 리뷰: 카드별 독립 스냅샷과 원본 편성 전체 복원 (빈 슬롯·UID 0 포함)", () => {
  const h = panelHarness();
  const actual = JSON.parse(h.run(`(() => {
    const screen = {mode:"elite", target:150, zone:150, tier:5, chroma:null, level:100, size:6,
      encounter:"zone", region:"kanto", selected:[], selectedCount:0};
    const context = {mode:"elite", target:150, opponentStage:5, screen, threat:{tier:5,target:gameData.dex[150]}, label:"A"};
    const mon = (id, rosterIndex, uid) => ({id, rosterIndex, guideUid:uid, profile:gameData.dex[id],
      level:100, rank:3, shiny:false, rankKnown:true, taste:{h:"atk",up:{def:2}}, bannedMoves:["test"]});
    const a = [mon(3,0,"a"),mon(6,1,"b"),mon(9,2,"c")];
    const b = [mon(25,0,"other"),mon(65,1,"other2")];
    const capA = buildLineupCaptureSnapshot("elite",null,a,context);
    const capB = buildLineupCaptureSnapshot("elite",null,b,{...context,opponentStage:4,label:"B"});
    game = {screen}; observedThreat = context.threat; candidates = a;
    const cardA = lineupEditAction([0,null,{id:1}], "current", "A", capA);
    const cardB = lineupEditAction([{id:0},{id:1}], "recommended", "B", capB);
    candidates = b;
    cardB.children[0].click();
    const bUid = lineupState.slots[0]?.base.guideUid;
    cardA.children[0].click();
    const snapshot = () => lineupState.slots.map(s => s?.base ? [s.base.guideUid,s.base.rank,s.base.taste?.up?.def,s.base.bannedMoves?.join(","),s.override] : null);
    const initial = snapshot();
    lineupState.slots[0].override = {rank:5};
    lineupState.slots[0].base.taste.up.def=99;
    lineupState.slots[0].base.bannedMoves.push("changed");
    lineupState.slots[1] = {base:lineupSnapshotFromRoster(b[0],1),override:null,missing:false};
    lineupState.slots[2] = null;
    lineupState.excluded = [{type:"uid",key:"b"}];
    lineupState.searchSource="all"; lineupState.allShiny=true; lineupState.allTaste=true;
    lineupRestoreOriginal();
    const first = snapshot();
    lineupState.slots[0].base.bannedMoves.push("again");
    lineupState.slots[0] = null;
    lineupRestoreOriginal();
    return JSON.stringify({initial,first,second:snapshot(),bUid,stage:lineupState.context.opponentStage,
      excluded:lineupState.excluded,searchSource:lineupState.searchSource,allShiny:lineupState.allShiny,allTaste:lineupState.allTaste});
  })()`));
  assert.equal(actual.bUid,"other");
  assert.equal(actual.stage,5);
  assert.deepEqual(actual.initial,[["a",3,2,"test",null],null,["b",3,2,"test",null],null,null,null]);
  assert.deepEqual(actual.first,actual.initial);
  assert.deepEqual(actual.second,actual.initial);
  assert.deepEqual(actual.excluded,[]);
  assert.equal(actual.searchSource,"owned");
  assert.equal(actual.allShiny,false);
  assert.equal(actual.allTaste,false);
});

test("v0.5.1 tower priority, unranked roster, world boss exact lineup and no lending", () => {
  const w = workerHarness();
  const priority = JSON.parse(w.run(`JSON.stringify(towerEligibleIndices(
    [100, 25, 15, 4, 19, 29, 21, 20].map(level => ({mon:{level}})),
    [10, 10, 10, 10, 10, 10, 0, 10],20))`));
  assert.deepEqual(priority,[1,2,4,5,7,0]);
  const ctx = panelHarness().ctx;
  assert.equal(vm.runInContext('lineupIsSupported({mode:"capture", worldBoss:true})',ctx),true);
  const screen = {mode:"capture", worldBoss:true, target:493, zone:493, level:100, size:6,
    encounter:"zone", region:"sinnoh", currentTeam:[], formCandidates:[], megaInventory:null};
  const threat = {target:w.dex[493], foeTypes:w.dex[493].types, available:[]};
  const candidates = [150,151].map((id,i)=>({id,profile:w.dex[id],rosterIndex:i,level:100,rank:5,
    rankKnown:true,shiny:false,statMult:1,taste:null,bannedMoves:[]}));
  const run = mons=>w.runTask({kind:"lineup-exact",modeKind:"capture",screen,threat,candidates:mons,opponentTier:7,trials:100});
  const out = run(candidates);
  assert.ok(out.result, JSON.stringify(out).slice(0,300));
  assert.equal(out.result.scenario.best.team.length,2);
  assert.equal(run([{...candidates[0],lent:true}]).error,true);
  assert.match(simPopup,/candidates\.filter\(mon => mon\.tower && !mon\.lent\)/);
  assert.match(simWorker,/towerBenchmarksTask\(candidates\.filter\(mon => !mon\.lent\)/);
});

test("v0.6.40 compact pension recipients and helpers are excluded from actual raid recommendations", () => {
  const save = rosterSave();
  const packed = mon => [mon.uid, mon.id, mon.level, 0, mon.reg === "kalos" ? 1 : 0, 0, 0, {rank: mon.rank, shiny: mon.shiny}];
  const helper = {uid: "helper", id: 132, level: 100, reg: "kanto", rank: 5};
  const recipient = save.mons.find(mon => mon.uid === "a2");
  save.fmt = 2;
  save.mz = {m: [...save.mons, helper].map(packed), r: ["kanto", "kalos"], w: []};
  delete save.mons;
  save.pension = {mons: [{mon: packed(recipient)}, {mon: packed(helper), sup: 1}], supIn: 1};
  for (const screen of [ELITE_PINNED, CAPTURE_PINNED, {...CAPTURE_PINNED, legendaryMega: false}]) {
    const mons = readRosterCaptured(screen, save);
    for (const uid of ["a2", "helper"]) {
      const mon = mons.find(mon => mon.guideUid === uid);
      assert.ok(mon, uid);
      assert.equal(mon.away, true, uid);
      assert.equal(mon.elite, false, uid);
      assert.equal(mon.captureEligible, false, uid);
      assert.equal(mon.expedition, false, uid);
    }
  }
});
