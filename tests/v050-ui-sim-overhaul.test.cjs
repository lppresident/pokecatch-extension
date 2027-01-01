// v0.5.4 (PR A): 전체 UI·시뮬레이터 정리 설계서 §1~§10 회귀 테스트.
// 정책(랭크 I 이상 자동 추천), 설정 v2 마이그레이션, 6탭 구조·보스 분석 독립 상태,
// 단일 가상 편성 편집기(원본 스냅샷 vs override), 지하통로 원석 표·시간 안내, 제거 경로.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const html = read("extension/popup.html");
const css = read("extension/popup.css");
const popupJs = read("extension/popup.js");
const simPopup = read("extension/simulation-popup.js");
const simWorker = read("extension/simulation-worker.js");
const rankPanel = read("extension/rank-five-panel.js");
const fixedSrc = read("extension/fixed-simulator.js");
const navSrc = read("extension/guide-navigation.js");
const policySrc = read("extension/sim-policy.js");
const settingsSrc = read("extension/sim-settings.js");
const farmPanel = read("extension/farm-analysis-panel.js");
const safari = read("downloads/pokecatch-guide-safari.user.js");

function loadInVm(sources, extra = {}) {
  const context = vm.createContext({console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean, ...extra});
  for (const [name, source] of sources) vm.runInContext(source, context, {filename: name});
  return context;
}

function fakeStore(initial = {}) {
  const store = {...initial};
  return {
    store,
    localStorage: {
      getItem: key => (Object.hasOwn(store, key) ? store[key] : null),
      setItem: (key, value) => { store[key] = String(value); },
      removeItem: key => { delete store[key]; },
    },
  };
}

/* ---------------- SIM-01~04: 랭크 I 이상 자동 추천 정책 ---------------- */
test("sim-policy: 실제 보유 랭크 I 이상만 자동 추천 후보로 쓰고 랭크 0·미확인을 구분한다", () => {
  const ctx = loadInVm([["sim-policy.js", policySrc]]);
  const pool = vm.runInContext(`
    simRecommendationPool([
      {id: 1, rank: 5, rankKnown: true},
      {id: 2, rank: 1},
      {id: 3, rank: 0, rankKnown: true},
      {id: 4, rank: 0, rankKnown: false},
      {id: 5, rank: 0},
      {id: 6, rank: 5, lent: true},
      {id: 7, rank: 3, rankKnown: false},
      {id: 8, rank: 4, lent: true},
    ], {includeFriendLend: true})
  `, ctx);
  assert.deepEqual([...pool.pool].map(mon => mon.id), [1, 2, 6, 8]);
  assert.deepEqual([...pool.belowMin].map(mon => mon.id), [3, 5]);
  assert.deepEqual([...pool.unknown].map(mon => mon.id), [4, 7]);
  const withoutLent = vm.runInContext(`
    simRecommendationPool([{id: 2, rank: 1}, {id: 6, rank: 5, lent: true}], {includeFriendLend: false})
  `, ctx);
  assert.deepEqual([...withoutLent.pool].map(mon => mon.id), [2]);
  assert.equal(withoutLent.friendExcluded, 1);
  assert.equal(vm.runInContext(`simRankState({rank: 0, rankKnown: true})`, ctx), "rank0");
  assert.equal(vm.runInContext(`simRankState({rank: 0})`, ctx), "rank0");
  assert.equal(vm.runInContext(`simRankState({rank: 0, rankKnown: false})`, ctx), "unknown");
  assert.equal(vm.runInContext(`simRankLabel({rank: 0, rankKnown: true})`, ctx), "랭크 0");
  assert.equal(vm.runInContext(`simRankLabel({rank: 0, rankKnown: false})`, ctx), "랭크 미확인");
  assert.equal(vm.runInContext(`simRecommendEligible({rank: 0})`, ctx), false);
  assert.equal(vm.runInContext(`simRecommendEligible({rank: 1})`, ctx), true);
  const shortage = vm.runInContext(`simShortageNote(4, 6, {belowMin: 2, unknown: 1})`, ctx);
  assert.match(shortage, /4마리/);
  assert.match(shortage, /2자리 부족/);
  assert.match(shortage, /기준 미달 2마리/);
  assert.match(shortage, /랭크 미확인 1마리/);
  assert.match(shortage, /초보자 후보 추가/);
  assert.equal(vm.runInContext(`simShortageNote(6, 6, {})`, ctx), "");
  const rookiePool = vm.runInContext(`simRecommendationPool([
    {id: 1, rank: 1, level: 100, ivPercent: 80},
    {id: 2, rank: 1, level: 99, ivPercent: 95},
    {id: 3, rank: 1, level: 100, ivPercent: 79.99},
    {id: 4, rank: 1, level: 100, ivPercent: 100, lent: true},
    {id: 5, rank: 1, level: 100, ivPercent: null},
    {id: 6, rank: 3, level: 1},
    {id: 7, rankKnown: false, level: 100, ivPercent: 90},
  ], {rules: simCandidateRules({minRecommendRank: 3, noviceCandidates: true})})`, ctx);
  assert.deepEqual([...rookiePool.pool].map(mon => mon.id), [1, 6, 7]);
  assert.equal(vm.runInContext(`simRecommendEligible({rank: 1, level: 100, ivPercent: 90}, simCandidateRules({minRecommendRank: 3}))`, ctx), false);
  assert.equal(vm.runInContext(`simRecommendEligible({rank: 0}, simCandidateRules({minRecommendRank: 0}))`, ctx), true);
  assert.equal(vm.runInContext(`simRecommendEligible({rank: null}, simCandidateRules({minRecommendRank: 0}))`, ctx), false);
  // 정책 버전은 캐시 키에 들어간다.
  assert.match(simPopup, /\[kind, level100, trials, expedition \? null : gameTab\?\.id, expedition \? null : \$\("#sim-opponent-tier"\)\?\.value, SIM_POLICY_VERSION,\s*simCandidateRules\(\), simSettings\.includeFriendLend === true, simulationExtensionVersion\(\)\]/);
  // 워커 측 보충 경로도 rankPolicy가 켜지면 랭크 I 미만·미확인을 자동 후보에서 뺀다.
  assert.ok(simWorker.includes("const autoCandidates = rankPolicy ? candidates.filter(mon => simRecommendEligible(mon, candidateRules) && megaAllowed(mon)) : candidates;"));
  assert.ok(simWorker.includes("if (rankPolicy && !simRecommendEligible(mon, candidateRules)) continue;"));
  assert.ok(simPopup.includes("rankPolicy: true, candidateRules: simCandidateRules(), includeFriendLend: simSettings.includeFriendLend"));
  // 현재팀은 랭크 정책 풀과 별도로 평가한다(현재 편성 후보 스냅샷은 필터하지 않음).
  assert.ok(simPopup.includes("const currentTeam = selected.map((id) => candidates.find((mon) => mon.rosterIndex === id && !mon.away));"));
  // 자동 추천 풀에 랭크 0/미확인 부족 안내가 붙는다.
  assert.ok(simPopup.includes("simShortageNote(pool.length, 6, {belowMin: stats?.belowMin.length ?? 0"));
  assert.ok(rankPanel.includes("next.rank = Math.max(0, Math.min(5, Math.floor(Number(slot.override.rank))));"));
});

/* ---------------- SIM-05~07 / DATA-01~02: 설정 v2·마이그레이션 ---------------- */
test("sim-settings: 기본값(500회·직접 20,000회·100시간·친구 대여 포함)과 v2 저장", () => {
  const store = fakeStore();
  const ctx = loadInVm([["sim-settings.js", settingsSrc]], {localStorage: store.localStorage});
  const settings = vm.runInContext("simSettings", ctx);
  assert.equal(settings.schema, 2);
  assert.equal(settings.generalTrials, 500);
  assert.equal(settings.directTrials, 20000);
  assert.equal(settings.farmHours, 100);
  assert.equal(settings.includeFriendLend, true);
  assert.equal(settings.minRecommendRank, 1);
  assert.equal(settings.noviceCandidates, false);
  vm.runInContext("saveSimSettings({minRecommendRank: 4, noviceCandidates: true, noviceMinLevel: 70, noviceMinIv: 90})", ctx);
  assert.equal(settings.collapsed, false);
  assert.deepEqual(JSON.parse(JSON.stringify(settings.bossAnalysis)),
    {active: false, kind: "elite", target: null, stage: 5, eliteStage: 5, captureStage: 6, region: "kanto", tier: 5});
  vm.runInContext("saveSimSettings({generalTrials: 300, directTrials: 5000, farmHours: 200, includeFriendLend: false, bossAnalysis: {kind:'capture', target: 73831, stage: 7}})", ctx);
  const saved = JSON.parse(store.store["pokecatch-guide.sim-settings.v2"]);
  assert.equal(saved.schema, 2);
  assert.equal(saved.generalTrials, 300);
  assert.equal(saved.directTrials, 5000);
  assert.equal(saved.farmHours, 200);
  assert.equal(saved.includeFriendLend, false);
  assert.equal(saved.bossAnalysis.kind, "capture");
  assert.equal(saved.bossAnalysis.target, 73831);
  assert.equal(saved.bossAnalysis.stage, 7);
  // 허용되지 않은 값은 기본값으로 되돌린다.
  vm.runInContext("saveSimSettings({generalTrials: 9999})", ctx);
  const reloaded = loadInVm([["sim-settings.js", settingsSrc]], {localStorage: store.localStorage});
  assert.equal(vm.runInContext("simSettings.generalTrials", reloaded), 500);
  assert.equal(vm.runInContext("simSettings.directTrials", reloaded), 5000);
  assert.equal(vm.runInContext("simSettings.minRecommendRank", reloaded), 4);
  assert.equal(vm.runInContext("simSettings.noviceCandidates", reloaded), true);
  assert.equal(vm.runInContext("simSettings.noviceMinLevel", reloaded), 70);
  assert.equal(vm.runInContext("simSettings.noviceMinIv", reloaded), 90);
  assert.match(css, /#simulation #sim-actions \{ display: flex; flex-wrap: nowrap/);
  assert.match(css, /#sim-actions > #simulate \{ flex: 1 1 0; width: auto/);
  // 설정 UI: 일반 100~500, 직접 500~20,000, 모험 100~500시간, 친구 대여 포함.
  const depth = html.slice(html.indexOf('id="sim-depth"'), html.indexOf('id="sim-depth"') + 900);
  for (const choice of ["100", "200", "300", "400", "500"]) assert.ok(depth.includes(`value="${choice}"`));
  const direct = html.slice(html.indexOf('id="sim-custom-depth"'), html.indexOf('id="sim-custom-depth"') + 900);
  for (const choice of ["500", "2000", "5000", "10000", "20000"]) assert.ok(direct.includes(`value="${choice}"`));
  assert.ok(html.includes('id="sim-include-friend-lend"'));
  assert.ok(html.includes('id="sim-min-recommend-rank"'));
  assert.match(html, /id="sim-novice-candidates"[^>]*>/);
  assert.doesNotMatch(html, /id="sim-novice-candidates"[^>]*checked/);
  assert.ok(html.includes('id="farm-trials"'));
  assert.ok(html.includes('id="guide-settings"'));
  assert.ok(html.includes('data-game-alert=') || html.includes('id="game-alert-status"'));
  assert.ok(html.includes('id="update-status"') && html.includes('id="check-update"'));
});

test("sim-settings: v0.4.118 저장 키를 무손실 보존하며 한 번만 마이그레이션한다", () => {
  const legacyEntries = JSON.stringify([{key: "k1", target: 150, tier: 5, boss: "뮤츠", label: "엘리트 V", team: [], summary: {wins: 1, trials: 100}, date: 1}]);
  const legacyDraft = JSON.stringify(Array.from({length: 6}, (_, i) => ({id: 25 + i, rank: 5, shiny: false, taste: null})));
  const store = fakeStore({
    "pokecatch-guide.exclude-friend-lend": "true",
    "pokecatch-guide.simulation-filters": JSON.stringify({rankedOnly: false, minimumsEnabled: true, minLevel: 90, minBst: 480, shinyOnly: true}),
    "pokecatch-guide.simulation-view": "growth",
    "pokecatch-guide.boss-lock": JSON.stringify({active: true, kind: "elite", target: 150, stage: 4, region: "kanto", tier: 5}),
    "pokecatch-guide.custom-elite-v": legacyDraft,
    "pokecatch-guide.saved-entries.v1": legacyEntries,
  });
  const ctx = loadInVm([["sim-settings.js", settingsSrc]], {localStorage: store.localStorage});
  const settings = vm.runInContext("simSettings", ctx);
  assert.equal(settings.includeFriendLend, false);
  assert.equal(settings.bossAnalysis.target, 150);
  assert.equal(settings.bossAnalysis.stage, 4);
  assert.equal(settings.bossAnalysis.active, true);
  assert.equal(settings.migration.legacyView, "growth");
  assert.equal(settings.migration.view, "team");
  assert.equal(settings.migration.rankFiveDraftPreserved, true);
  assert.equal(settings.migration.candidateFiltersIgnored, true);
  assert.equal(settings.migration.entriesV1Count, 1);
  // 구버전 키는 지워지지 않는다.
  for (const key of ["pokecatch-guide.exclude-friend-lend", "pokecatch-guide.simulation-filters", "pokecatch-guide.simulation-view",
    "pokecatch-guide.boss-lock", "pokecatch-guide.custom-elite-v", "pokecatch-guide.saved-entries.v1"]) {
    assert.ok(Object.hasOwn(store.store, key), "legacy key deleted: " + key);
  }
  assert.equal(store.store["pokecatch-guide.simulation-filters"], JSON.stringify({rankedOnly: false, minimumsEnabled: true, minLevel: 90, minBst: 480, shinyOnly: true}));
  const note = vm.runInContext("simSettingsMigrationNote()", ctx);
  assert.match(note, /v2/);
  assert.match(note, /랭크 I 이상/);
  assert.match(note, /팀 비교/);
  assert.match(note, /보존/);
  // rank-five 보기는 팀 비교로 옮긴다.
  const rankFiveStore = fakeStore({"pokecatch-guide.simulation-view": "rank-five"});
  const rf = loadInVm([["sim-settings.js", settingsSrc]], {localStorage: rankFiveStore.localStorage});
  assert.equal(vm.runInContext("simSettings.migration.view", rf), "team");
  assert.equal(vm.runInContext("simSettings.migration.rankFiveDraftPreserved", rf), true);
});

/* ---------------- UI-01~04: 6탭·헤더·보스 분석 독립 ---------------- */
test("popup.html: 헤더·8개 동등 탭·보스 분석 패널 분리·제거된 컨트롤", () => {
  const tabs = [...html.matchAll(/<button[^>]*data-guide-tab="([a-z]+)"[^>]*>/g)].map(match => match[1]);
  assert.deepEqual(tabs, ["current", "boss", "dex", "trade", "legends", "meter", "typerank", "guides"]);
  for (const tab of tabs) assert.ok(html.includes(`aria-controls="panel-${tab === "trade" ? "dex" : tab}"`), tab);
  const tabBar = html.slice(html.indexOf('id="guide-tabs"'), html.indexOf('</nav>', html.indexOf('id="guide-tabs"')));
  assert.equal((tabBar.match(/role="tab"/g) ?? []).length, 8);
  assert.ok(html.includes('<nav class="guide-shortcuts" id="guide-tabs" role="tablist"'));
  // 헤더: 포케캐치 가이드 [사이트 ↗] [⚙] [접기]
  const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
  assert.ok(header.includes("포케캐치 가이드"));
  assert.ok(header.includes('id="open-site"') && header.indexOf('id="open-site"') < header.indexOf('id="guide-settings"'));
  assert.ok(header.includes('id="guide-settings"') && header.indexOf('id="guide-settings"') < header.indexOf('id="guide-collapse"'));
  assert.ok(html.includes('href="https://lppresident.github.io/pokecatch-extension/" target="_blank" rel="noopener"'));
  assert.ok(header.includes("사이트 ↗"));
  assert.ok(header.includes('id="guide-collapse"'));
  assert.ok(!html.includes('id="open-briefing"') && !html.includes('id="open-guide-board"'));
  // 보스 분석 컨트롤은 panel-boss 안에만 있다.
  const bossStart = html.indexOf('id="panel-boss"');
  const bossEnd = html.indexOf('id="panel-legends"');
  const bossPanel = html.slice(bossStart, bossEnd);
  for (const id of ["fixed-simulator", "boss-kind", "fixed-boss-query", "boss-picker-results", "fixed-boss", "fixed-stage", "boss-league-region", "boss-league-tier", "boss-sim-host"]) {
    assert.ok(bossPanel.includes(`id="${id}"`), "boss panel missing " + id);
  }
  assert.equal((html.match(/id="fixed-simulator"/g) ?? []).length, 1);
  assert.ok(html.indexOf('id="fixed-simulator"') > bossStart && html.indexOf('id="fixed-simulator"') < bossEnd);
  assert.equal((html.match(/id="sim-opponent-control"/g) ?? []).length, 1);
  // 현재 화면 탭에도 시뮬레이터 컨텍스트(현재 화면)가 있고, 나머지 4개 탭 패널에는 없다.
  const currentStart = html.indexOf('id="panel-current"');
  const currentEnd = html.indexOf('id="panel-boss"');
  const currentPanel = html.slice(currentStart, currentEnd);
  assert.ok(currentPanel.includes('id="current-sim-host"') && currentPanel.includes('id="simulation"'));
  for (const [startMarker, endMarker] of [['id="panel-legends"', 'id="panel-dex"'], ['id="panel-dex"', 'id="panel-meter"'], ['id="panel-meter"', 'id="lineup-editor"']]) {
    const section = html.slice(html.indexOf(startMarker), html.indexOf(endMarker));
    for (const id of ['id="sim-opponent-control"', 'id="fixed-simulator"', 'id="boss-kind"', 'id="sim-settings"']) {
      assert.ok(!section.includes(id), `${startMarker} must not expose ${id}`);
    }
  }
  // 제거된 화면/컨트롤
  for (const removed of ['id="sim-view-tabs"', 'id="sim-view-growth"', 'id="sim-view-rank-five"', 'id="rank-five-controls"',
    'id="sim-rank-five-controls"', 'id="sim-level-basis"', 'id="sim-levels"', 'id="simulation-candidate-settings"',
    'id="sim-fill-search"', 'id="farm-grow"', 'id="farm-growth-results"', 'id="simulator-source"',
    'id="fixed-simulator-settings"', 'class="guide-links"', 'data-simulator-source=', 'data-sim-view=']) {
    assert.ok(!html.includes(removed), "removed control still present: " + removed);
  }
  // 가상 편성 편집기와 설정
  for (const id of ["lineup-editor", "lineup-slots", "lineup-all-v", "lineup-restore", "lineup-pool-owned", "lineup-pool-ownedV",
    "lineup-pool-all", "lineup-pool-note", "lineup-team-search", "lineup-progress", "sim-include-mega",
    "lineup-fill-search", "lineup-calculate", "lineup-exclusions", "rank-fill-exclusion-chips", "rank-fill-exclusion-count", "rank-fill-exclusion-clear"]) {
    assert.ok(html.includes(`id="${id}"`), "missing " + id);
  }
});

test("popup.css: 8열 탭·가로 넘침 방지·단일 세로 스크롤 본문·32~36px 목표", () => {
  assert.match(css, /#guide-tabs\s*\{[^}]*grid-template-columns:\s*repeat\(8,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /#guide-tabs\s*\{[^}]*min-width:\s*0/);
  assert.match(css, /#guide-tabs > button\s*\{[^}]*min-width:\s*0/);
  assert.match(css, /\.guide-body\s*\{[^}]*min-height:\s*0/);
  assert.match(css, /\.guide-body\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(css, /body\s*\{[^}]*overflow:\s*hidden/);
  assert.match(css, /\.site-link\s*\{[^}]*min-height:\s*32px/);
  assert.match(css, /#guide-collapse\s*\{[^}]*min-height:\s*32px/);
  assert.match(css, /#guide-tabs > button\s*\{[^}]*min-height:\s*34px/);
  assert.match(css, /@media \(max-width: 339px\)[\s\S]*?#guide-tabs > button\s*\{[^}]*min-height:\s*36px/);
  assert.match(css, /@media \(pointer: coarse\)[\s\S]*?#guide-tabs > button\s*\{[^}]*min-height:\s*40px/);
  assert.match(css, /#exp-view-tabs/);
  assert.match(css, /\.exp-loot-max\.mega\s*\{[^}]*background-clip:\s*text/);
  assert.match(css, /\.exp-loot-all/);
  assert.match(css, /#lineup-editor/);
  assert.match(css, /body\[data-guide-collapsed\]\s+\.guide-body/);
});

test("guide-navigation: 8탭 전환·내 도감/교환 공유 패널·재화 실측 열기/닫기·호환 매핑", () => {
  const makeNode = (dataset = {}) => ({
    dataset, hidden: false, attrs: {}, focus() {}, children: [],
    setAttribute(name, value) { this.attrs[name] = value; },
    toggleAttribute(name, force) { if (force) this.attrs[name] = ""; else delete this.attrs[name]; },
    hasAttribute(name) { return Object.hasOwn(this.attrs, name); },
  });
  const buttons = ["current", "boss", "dex", "trade", "legends", "meter", "typerank", "guides"].map(tab => makeNode({guideTab: tab}));
  const panels = ["current", "boss", "legends", "dex", "meter", "typerank", "guides"].map(name => makeNode({guidePanel: name}));
  const nodes = {
    "dex-view": makeNode(), "dex-list": makeNode(), "shiny-trade": makeNode(), "main": makeNode(), "farm-meter": makeNode(),
    "guide-body": makeNode(),
  };
  let opened = 0, closed = 0;
  const document = {
    querySelector: selector => {
      const match = /^#guide-tabs \[data-guide-tab="(\w+)"\]$/.exec(selector);
      return match ? buttons.find(button => button.dataset.guideTab === match[1]) : null;
    },
    querySelectorAll: selector => selector === "#guide-tabs [data-guide-tab]" ? buttons : selector === "[data-guide-panel]" ? panels : [],
    getElementById: id => nodes[id] ?? null,
  };
  const ctx = loadInVm([["guide-navigation.js", navSrc]], {document, openFarmMeter() { opened++; }, closeFarmMeter() { closed++; }});
  const calls = [];
  vm.runInContext("onGuideTabChange((tab, prev) => { this.record = null; })", ctx);
  ctx.record = (tab, prev) => calls.push([tab, prev]);
  vm.runInContext("onGuideTabChange((tab, prev) => record(tab, prev))", ctx);
  assert.equal(vm.runInContext("currentGuideTab()", ctx), "current");
  assert.equal(vm.runInContext("guideTabHooksReady()", ctx), true);
  assert.equal(vm.runInContext('setGuideTab("boss")', ctx), "boss");
  assert.deepEqual(calls, [["boss", "current"]]);
  assert.deepEqual(panels.map(panel => panel.hidden), [true, false, true, true, true, true, true]);
  assert.deepEqual(buttons.map(button => button.attrs["aria-selected"]), ["false", "true", "false", "false", "false", "false", "false", "false"]);
  assert.equal(nodes["dex-view"].hidden, true);
  vm.runInContext('setGuideTab("trade")', ctx);
  assert.equal(nodes["dex-view"].hidden, false);
  assert.equal(nodes["dex-view"].attrs["aria-label"], "교환");
  assert.equal(nodes["dex-list"].hidden, true);
  assert.equal(nodes["shiny-trade"].hidden, false);
  assert.equal(nodes["main"].hasAttribute("data-guide-drawer"), true);
  assert.equal(panels[3].hidden, false);
  opened = 0; closed = 0;
  vm.runInContext('setGuideTab("meter")', ctx);
  assert.equal(opened, 1);
  assert.equal(closed, 0);
  assert.equal(nodes["main"].hasAttribute("data-guide-drawer"), true);
  vm.runInContext('setGuideTab("legends")', ctx);
  assert.equal(closed, 1);
  assert.equal(panels[2].hidden, false);
  assert.equal(nodes["main"].hasAttribute("data-guide-drawer"), false);
  vm.runInContext('showGuideView("game")', ctx);
  assert.equal(vm.runInContext("currentGuideTab()", ctx), "current");
  // v0.5.16: 타입 랭킹 탭은 게임이 끊겨도(showGuideView("game")) 화면으로 되돌리지 않는다.
  assert.equal(vm.runInContext('setGuideTab("typerank")', ctx), "typerank");
  assert.equal(panels[5].hidden, false);
  assert.equal(nodes["main"].hasAttribute("data-guide-drawer"), false);
  vm.runInContext('showGuideView("game")', ctx);
  assert.equal(vm.runInContext("currentGuideTab()", ctx), "typerank");
  // v0.5.20: 공략 게시판 탭(guides)도 게임이 끊겨도 화면으로 되돌리지 않고, 본문에 웹뷰용 표시를 단다.
  assert.equal(vm.runInContext('setGuideTab("guides")', ctx), "guides");
  assert.equal(panels[6].hidden, false);
  assert.equal(nodes["main"].hasAttribute("data-guide-drawer"), false);
  assert.equal(nodes["guide-body"].hasAttribute("data-guide-embed"), true);
  vm.runInContext('showGuideView("game")', ctx);
  assert.equal(vm.runInContext("currentGuideTab()", ctx), "guides");
  vm.runInContext('setGuideTab("boss")', ctx);
  assert.equal(nodes["guide-body"].hasAttribute("data-guide-embed"), false);
  vm.runInContext('showGuideView("dex")', ctx);
  assert.equal(vm.runInContext("currentGuideTab()", ctx), "dex");
  assert.equal(vm.runInContext('setGuideTab("nope")', ctx), "current");
});

test("보스 분석: 탭과 독립된 선택 상태가 보존되고 다른 탭에서는 활성화되지 않는다", () => {
  const store = fakeStore();
  const zones = {150: {region: "kanto"}, 73831: {region: "kalos"}, 493: {region: "sinnoh"}};
  const dex = {150: {name: "뮤츠", aliases: []}, 73831: {name: "원시그란돈", aliases: []}, 493: {name: "아르세우스", aliases: []}};
  const document = {
    getElementById: () => null, querySelectorAll: () => [], querySelector: () => null,
  };
  const ctx = loadInVm([
    ["sim-settings.js", settingsSrc], ["sim-policy.js", policySrc], ["fixed-simulator.js", fixedSrc],
  ], {
    localStorage: store.localStorage, document,
    eliteData: {zones}, gameData: {dex}, simulationData: {knobs: {150: {}}, 73831: {}},
    currentGuideTab: () => "current",
  });
  vm.runInContext("let __tab = 'current'; function currentGuideTab() { return __tab; }", ctx);
  assert.equal(vm.runInContext("bossAnalysisActive()", ctx), false);
  assert.equal(vm.runInContext("bossAnalysisPinnedScreen()", ctx), null);
  vm.runInContext("updateBossAnalysis({target: 150, stage: 5})", ctx);
  assert.equal(vm.runInContext("simSettings.bossAnalysis.target", ctx), 150);
  // 다른 탭으로 전환해도 선택은 그대로(탭 밖에서는 비활성).
  assert.equal(vm.runInContext("bossAnalysisActive()", ctx), false);
  assert.equal(vm.runInContext("bossAnalysisPinnedScreen()", ctx), null);
  vm.runInContext("__tab = 'boss'", ctx);
  assert.equal(vm.runInContext("bossAnalysisActive()", ctx), true);
  let pinned = vm.runInContext("bossAnalysisPinnedScreen()", ctx);
  assert.equal(pinned.mode, "elite");
  assert.equal(pinned.target, 150);
  assert.equal(pinned.tier, 5);
  assert.equal(pinned.chroma, null);
  vm.runInContext("updateBossAnalysis({stage: 6})", ctx);
  pinned = vm.runInContext("bossAnalysisPinnedScreen()", ctx);
  assert.equal(pinned.tier, 5);
  assert.equal(pinned.chroma, 2);
  assert.equal(vm.runInContext("bossAnalysisOpponentTier()", ctx), 6);
  // 전설 메가 포획(이로치 6 / 일반 7)
  vm.runInContext('updateBossAnalysis({kind: "capture", target: 73831, stage: 6})', ctx);
  pinned = vm.runInContext("bossAnalysisPinnedScreen()", ctx);
  assert.equal(pinned.mode, "capture");
  assert.equal(pinned.legendaryMega, true);
  assert.equal(pinned.tier, 5);
  assert.equal(pinned.chroma, 2);
  assert.equal(vm.runInContext("bossAnalysisMode()", ctx), "capture");
  vm.runInContext("updateBossAnalysis({stage: 7})", ctx);
  pinned = vm.runInContext("bossAnalysisPinnedScreen()", ctx);
  assert.equal(pinned.tier, 1);
  assert.equal(pinned.chroma, null);
  // 엘리트 리그
  vm.runInContext('updateBossAnalysis({kind: "elite-league", region: "kalos", tier: 3})', ctx);
  assert.equal(vm.runInContext("bossAnalysisMode()", ctx), "elite-league");
  assert.equal(vm.runInContext("bossAnalysisPinnedScreen()", ctx), null);
  assert.equal(vm.runInContext("bossAnalysisOpponentTier()", ctx), null);
  assert.equal(vm.runInContext("simSettings.bossAnalysis.target", ctx), 73831);
  // 저장된 상태는 v2 키에 남고 새로 열어도 유지된다.
  const saved = JSON.parse(store.store["pokecatch-guide.sim-settings.v2"]);
  assert.equal(saved.bossAnalysis.kind, "elite-league");
  assert.equal(saved.bossAnalysis.region, "kalos");
  assert.equal(saved.bossAnalysis.tier, 3);
  // 팝업은 보스 분석 컨텍스트에 별도 배틀/컨텍스트 키를 붙여 현재 화면 캐시와 섞이지 않는다.
  assert.ok(popupJs.includes("function bossLeagueCompose(next)"));
  assert.ok(popupJs.includes("contextKey: `${next.contextKey}|${key}`, battleKey: `${next.battleKey}|${key}`"));
  assert.ok(popupJs.includes("activePinnedScreen()"));
  assert.ok(popupJs.includes('activeGuideTab === "boss"'));
  assert.ok(popupJs.includes("function composeGuideGame(next)"));
  assert.ok(popupJs.includes("function syncGuideContext(tab)"));
  assert.ok(simPopup.includes("if (typeof bossAnalysisActive === \"function\" && bossAnalysisActive()) return false;"));
});

/* ---------------- VP-01~05: 단일 가상 편성 편집기 ---------------- */
test("가상 편성: 원본 스냅샷과 가상 override 분리 — 랭크만 바꾸면 다른 필드는 보존된다", () => {
  const ctx = loadInVm([["sim-policy.js", policySrc], ["rank-five-panel.js", rankPanel]], {
    document: {getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({addEventListener() {}, append() {}, setAttribute() {}})},
    localStorage: fakeStore().localStorage,
    gameData: {dex: {25: {name: "피카츄", types: ["electric"]}, 150: {name: "뮤츠", types: ["psychic"]}}},
    game: {registeredShinyDex: null, screen: null},
    simSettings: {directTrials: 20000, generalTrials: 500, includeFriendLend: true},
    candidates: [],
    projectionTasteStats: ["atk", "def", "spa", "spd", "spe"],
    projectionTasteLabels: {atk: "공격", def: "방어", spa: "특공", spd: "특방", spe: "스피드"},
    projectionCanShiny: () => true,
    projectionShinyBonus: () => 0.1,
    projectionNormalizeTaste: (id, taste) => taste,
    projectionDefaultUp: () => "atk",
    projectionSelectedTaste: (id, up, h) => ({h, up: {[up]: 25}}),
    projectionBase: id => id,
    projectionIsFinal: () => true,
    projectionDex: () => [],
    projectionMember: () => null,
    projectionAllMembers: () => [],
    teamSpeciesKey: mon => String(mon.id),
    simulationWinRate: () => "50%",
    clearTimeLabel: () => "",
  });
  const source = {
    id: 25, profile: {name: "피카츄"}, rosterIndex: 5, guideUid: "u5", level: 87, rank: 3, rankKnown: true,
    shiny: true, shinyBonus: 0.2, shinyBonusEstimated: true, statMult: 1.0, taste: {h: "def", up: {atk: 10}},
    bannedMoves: ["flamethrower"], lent: false, slot: 0,
  };
  ctx.sourceMon = source;
  vm.runInContext(`
    const snap = lineupSnapshotFromRoster(sourceMon, 0);
    const slot = {base: snap, override: null, missing: false};
    const before = lineupEffectiveMember(slot);
    const original = {rank: before.rank, level: before.level, shinyBonus: before.shinyBonus,
      shinyBonusEstimated: before.shinyBonusEstimated, statMult: before.statMult,
      bannedMoves: [...before.bannedMoves], taste: JSON.parse(JSON.stringify(before.taste))};
    slot.override = {rank: 5};
    const after = lineupEffectiveMember(slot);
    this.result = {original, before: {rank: before.rank, level: before.level}, after: {rank: after.rank, rankKnown: after.rankKnown,
      level: after.level, shiny: after.shiny, shinyBonus: after.shinyBonus, shinyBonusEstimated: after.shinyBonusEstimated,
      statMult: after.statMult, bannedMoves: [...after.bannedMoves], taste: JSON.parse(JSON.stringify(after.taste)),
      uid: after.guideUid, rosterIndex: after.rosterIndex},
      isV: lineupIsVirtualRank(slot), snapUnchanged: snap.rank === 3 && snap.shinyBonus === 0.2,
      snapshotIsCopy: snap !== sourceMon && snap.bannedMoves !== sourceMon.bannedMoves};
  `, ctx);
  const r = JSON.parse(JSON.stringify(ctx.result));
  assert.equal(r.before.rank, 3);
  assert.equal(r.before.level, 87);
  assert.equal(r.after.rank, 5);
  assert.equal(r.after.rankKnown, true);
  assert.equal(r.after.level, 87, "rank override must not force Lv.100");
  assert.equal(r.after.shiny, true);
  assert.equal(r.after.shinyBonus, 0.2, "friend/preserved shiny bonus must not be recalculated");
  assert.equal(r.after.shinyBonusEstimated, true);
  assert.equal(r.after.statMult, 1.0);
  assert.deepEqual(r.after.bannedMoves, ["flamethrower"]);
  assert.deepEqual(r.after.taste, {h: "def", up: {atk: 10}});
  assert.equal(r.after.uid, "u5");
  assert.equal(r.after.rosterIndex, 5);
  assert.equal(r.isV, true);
  assert.equal(r.snapUnchanged, true, "the base snapshot must stay untouched");
  assert.equal(r.snapshotIsCopy, true);
  // 대여 개체는 rank override를 적용하지 않는다(실제 랭크·소유자 보너스 유지).
  vm.runInContext(`
    const lentBase = {...lineupSnapshotFromRoster(sourceMon, 1), lent: true, shinyBonus: 0.1, shinyBonusEstimated: true};
    this.lent = lineupEffectiveMember({base: lentBase, override: {rank: 5}, missing: false});
    this.lentIsV = lineupIsVirtualRank({base: lentBase, override: {rank: 5}, missing: false});
  `, ctx);
  assert.equal(ctx.lent.rank, 3);
  assert.equal(ctx.lent.shinyBonus, 0.1);
  assert.equal(ctx.lentIsV, false);
  assert.equal(vm.runInContext(`lineupVirtualMember(2, {id: 25, rank: 5, shiny: true, taste: null})`, ctx), null);
  // 지원 모드
  assert.equal(vm.runInContext(`lineupIsSupported({mode: "elite"})`, ctx), true);
  assert.equal(vm.runInContext(`lineupIsSupported({mode: "capture", legendaryMega: true})`, ctx), true);
  assert.equal(vm.runInContext(`lineupIsSupported({mode: "capture", legendaryMega: false})`, ctx), false);
  assert.equal(vm.runInContext(`lineupIsSupported({mode: "expedition"})`, ctx), false);
  assert.equal(vm.runInContext(`lineupIsSupported({mode: "elite-league"})`, ctx), false);
  // 제외 규칙: 기본은 UID(대여 소유자 포함), 종·폼 제외는 같은 종 전체
  vm.runInContext(`
    this.excludedUid = lineupExcludedMatch({guideUid: "u5", id: 25}, "u5");
    this.excludedOther = lineupExcludedMatch({guideUid: "u6", id: 25}, "u6");
    this.noExclusion = lineupExcludedMatch({guideUid: "u5", id: 25}, null);
  `, ctx);
  assert.equal(ctx.excludedUid, false);
  assert.equal(ctx.excludedOther, false);
  vm.runInContext(`
    lineupState.excluded = [{type: "uid", key: "u5", speciesId: "25", label: "피카츄"}];
    this.blockedSameUid = lineupExcludedMatch({guideUid: "u5", id: 25}, "u5");
    this.allowedOtherUid = lineupExcludedMatch({guideUid: "u6", id: 25}, "u6");
    lineupState.excluded = [{type: "species", key: "species:25", speciesId: "25", label: "피카츄"}];
    this.blockedSpecies = lineupExcludedMatch({guideUid: "u6", id: 25}, "u6");
    lineupState.excluded = [];
  `, ctx);
  assert.equal(ctx.blockedSameUid, true);
  assert.equal(ctx.allowedOtherUid, false);
  assert.equal(ctx.blockedSpecies, true);
});

test("가상 편성 편집기: 빈 자리 탐색·제외·오래된 결과 차단·엔트리 v2(v1 보존) 구조", () => {
  for (const needle of ["lineupAllV", "lineupRestoreOriginal", "lineupRestoreOrigin", "lineupStartCalculation",
    "lineupRunFillSearch", "lineupApplyCombo", "lineupStartSearch", "lineupOpenBlank", "rankSaveEntry",
    "rankEntryHistoryLoad", "rankEntryMigrateV1", "rankEntryLibraryKeyV2"]) {
    assert.ok(rankPanel.includes(needle), "rank-five-panel missing " + needle);
  }
  assert.ok(rankPanel.includes('const rankEntryLibraryKey = "pokecatch-guide.saved-entries.v1";'));
  assert.ok(rankPanel.includes('const rankEntryLibraryKeyV2 = "pokecatch-guide.saved-entries.v2";'));
  assert.ok(rankPanel.includes("if (signature !== lineupDraftSignature())"));
  assert.ok(rankPanel.includes("if (!result || result.signature !== lineupDraftSignature())"));
  assert.ok(rankPanel.includes("완전 최적을 보장하지 않아요"));
  assert.ok(rankPanel.includes("자리 비우기") && rankPanel.includes("제외하고 대체 추천"));
  assert.ok(rankPanel.includes("같은 종·폼 전체 제외"));
  assert.ok(rankPanel.includes("v1 저장 엔트리"));
  assert.ok(rankPanel.includes("lineup-legacy-note") || rankPanel.includes("legacyNote"));
  assert.ok(rankPanel.includes("lineup-pool-") && rankPanel.includes("lineup-team-search"));
  // 워커 계약: 정확 계산(실제 레벨), 빈 자리 실제 개체 fillMons, 내 보유 V는 Lv.100·랭크 V 가정(대여는 실제 유지), 전체 도감 V Lv.100
  assert.ok(simWorker.includes('if (kind === "lineup-exact" || kind === "lineup-fill") {'));
  assert.ok(simWorker.includes("fillMons: kind === \"lineup-fill\" ? (data.fillMons ?? []) : undefined"));
  assert.ok(simWorker.includes("(screen.fillMons ?? (screen.fillCandidates ?? [])"));
  assert.ok(simWorker.includes('if (kind === "elite-rank-five" || kind === "elite-rank-five-all") {'));
  assert.ok(simWorker.includes("if (keepRank || mon.lent) return mon;"));
  assert.ok(simWorker.includes("return {...mon, rank: 5, level: 100};"));
  assert.ok(simWorker.includes("fullDexProjection: all, exactProjection: false, projectionAlternatives: true"));
  assert.ok(simWorker.includes("function lineupMemberSummary(mon)"));
  // 카드에서 편집기 열기: 현재팀/추천팀/부분팀/최종 결과
  assert.ok(simPopup.includes('lineupEditAction(current?.team, "current", "현재팀", lineupCapture)'));
  assert.ok(simPopup.includes('lineupEditAction(best?.team, "recommended", "추천팀", lineupCapture)'));
  assert.ok(simPopup.includes('lineupEditAction(better.team, "short", "부분 추천팀", lineupCapture)'));
  assert.ok(simPopup.includes("function openLineupEditorFromTeam(team"));
  assert.ok(simPopup.includes("function renderLineupCalculation(payload)"));
  assert.ok(html.includes('id="lineup-blank"'));
  assert.ok(simPopup.includes("openLineupEditor({source, team: members, roster, context, label: label || context.label, legacyNote: notes.join(\" \")});"));
  // 엔트리 저장은 v2 스키마로 저장한다.
  assert.ok(rankPanel.includes("schema: 2, key: \"\", target, tier, mode, label, boss, team, summary"));
});

/* ---------------- UG-01~06: 지하통로 회귀·원석 표·시간 ---------------- */
test("지하통로: v0.4.118 개편 유지 + 원석 요약/전체 상세 분리 + 바위 채굴과 귀환 시간 안내", () => {
  for (const needle of ["exp-view-tabs", "data-exp-view", "expedition-current", "expeditionRowSignature",
    "expeditionCurrentCalcKey", "renderExpeditionOrderComparison", "theme-audit", "renderExpeditionThemeAudit",
    "expeditionOrderLine", "renderExpeditionCopyComparison"]) {
    assert.ok(simPopup.includes(needle), "v0.4.118 regression missing " + needle);
  }
  assert.ok(html.includes('id="exp-view-tabs"'));
  assert.ok(html.indexOf('id="exp-view-tabs"') < html.indexOf('id="theme"'));
  assert.ok(html.includes('id="exp-objective"') && html.includes('id="exp-keep-bays"'));
  assert.ok(html.includes("제외 테마") && html.includes('id="exp-exclude-settings"'));
  // 기본 표: 조금 드묾 숨김, 전체 상세: 포함. 엔진 값은 건드리지 않는다.
  assert.ok(simPopup.includes('parent.append(buildLootTable(["rare", "legendary", "mega"]));'));
  assert.ok(simPopup.includes("detail.append(buildLootTable(grades));"));
  assert.ok(simPopup.includes('summary.textContent = "전체 원석 상세 (조금 드묾 포함)";'));
  assert.ok(simPopup.includes("귀환 시간에는 전투와 이동 시간도 들어가요."));
  assert.ok(!simPopup.includes("배속(×3) 시간"));
  assert.ok(simPopup.includes("function expeditionLootCount("));
  assert.ok(read("extension/expedition-loot.js").includes("geode"));
  // 친구 대여 포함 설정(역변환)과 공통 설정 연동
  assert.ok(simPopup.includes('saveSimSettings({includeFriendLend: friend.checked});'));
  assert.ok(simPopup.includes('localStorage.setItem("pokecatch-guide.exclude-friend-lend", friend.checked ? "false" : "true");'));
  // 지하통로 현재 편성의 자동 재계산 조건은 그대로 유지된다.
  assert.ok(!simPopup.includes("function maybeAutoStartExpeditionCurrent()"));
});

/* ---------------- 제거 경로 정리 ---------------- */
test("제거된 비교 화면·Lv.100 가정·후보 필터·육성 비교 경로가 남아 있지 않다", () => {
  const sources = [html, popupJs, simPopup, rankPanel, fixedSrc, navSrc, farmPanel, read("extension/in-game-preferences.js"), read("extension/dex-view.js"), read("extension/farm-meter.js")];
  for (const source of sources) {
    for (const dead of ["sim-view-growth", "sim-view-rank-five", "sim-view-tabs", "rank-five-controls", "sim-level-basis",
      "simulation-candidate-settings", "farm-grow", "farm-growth-results", "renderGrowthGuide", "sim-fill-search",
      "candidate-exclude-friend", "fixedSimulationActive", "fixedSimulationScreen", "simulator-source",
      "fixed-simulator-settings", "selectSimulationView", "setSimulationLevel", "simulateFillSearch",
      "renderHypotheticalRaid", "renderRankFillResult", "rankImportTeam", "data-sim-view", "data-simulator-source"]) {
      assert.ok(!source.includes(dead), "removed path still referenced: " + dead);
    }
  }
  assert.ok(!/\bsimulationFilters\b/.test(simPopup), "candidate filter state removed");
  assert.ok(!/\bgrowthResult\b/.test(simPopup), "growth view state removed");
  assert.ok(!/\bfillSearchRequested\b/.test(simPopup), "fill search flag removed");
  assert.ok(!/function usingLevel100\(\) \{ return rankFiveForecast/.test(simPopup));
  assert.ok(simPopup.includes("function usingLevel100() { return false; }"));
  assert.ok(!html.includes('src="growth-guide-panel.js"'));
});

/* ---------------- Safari 동기화 ---------------- */
test("Safari 유저스크립트 v0.5.36: 새 모듈·7탭 마크업·CSS·버전 동기화", () => {
  assert.ok(safari.includes("// @version      0.5.36"));
  assert.ok(safari.includes('version: "0.5.36", site: "https://lppresident.github.io/pokecatch-extension"'));
  assert.ok(safari.includes("function safariSimulationWorker(safariSimulation);") || safari.includes("return safariSimulationWorker(safariSimulation);"));
  for (const [name, source] of [["sim-policy.js", policySrc], ["sim-settings.js", settingsSrc], ["simulation-common.js", read("extension/simulation-common.js")],
    ["rank-five-panel.js", rankPanel], ["fixed-simulator.js", fixedSrc], ["guide-navigation.js", navSrc],
    ["farm-analysis-panel.js", farmPanel]]) {
    assert.ok(safari.includes(source), name + " is out of sync in the Safari userscript");
  }
  assert.ok(safari.includes("let activeGuideTab ="));
  assert.ok(safari.includes("전체 원석 상세 (조금 드묾 포함)"));
  assert.ok(safari.includes("function lineupStartCalculation()"));
  assert.ok(safari.includes("move") || safari.includes('id="update-package"'));
  assert.ok(!safari.includes('id="sim-view-growth"'));
  assert.ok(!safari.includes('id="sim-level-basis"'));
  assert.ok(!safari.includes('id="simulation-candidate-settings"'));
  assert.ok(!safari.includes("function renderGrowthGuide({team"));
  // Safari 스크립트 안에서도 보스 분석·가상 편성 코드가 살아 있다.
  assert.ok(safari.includes("function lineupRestoreOrigin()"));
  assert.ok(safari.includes("const autoCandidates = rankPolicy ? candidates.filter(mon => simRecommendEligible(mon, candidateRules) && megaAllowed(mon)) : candidates;"));
  assert.ok(safari.includes("if (kind === \"lineup-exact\" || kind === \"lineup-fill\") {"));
});

test("보스 도전 단계: 마지막 선택을 저장하고 미지원 단계의 임시 대체는 기억값을 바꾸지 않는다", () => {
  const store = fakeStore();
  const zones = {150:{region:"kanto"},151:{region:"kanto"},73831:{region:"hoenn"},493:{region:"sinnoh"}};
  const dex = {150:{name:"뮤츠"},151:{name:"뮤"},73831:{name:"원시그란돈"},493:{name:"아르세우스"}};
  const load = () => loadInVm([["sim-settings.js",settingsSrc],["fixed-simulator.js",fixedSrc]], {
    localStorage:store.localStorage,document:{getElementById:()=>null},
    eliteData:{zones},gameData:{dex},simulationData:{knobs:{150:{},151:{}}},currentGuideTab:()=>"boss"});
  let ctx=load();
  const run = expr => vm.runInContext(expr,ctx);
  run("chooseBoss(150); updateBossAnalysis({stage:4}); chooseBoss(151)");
  assert.equal(run("bossAnalysisOpponentTier()"),4);
  ctx=load();
  run("chooseBoss(150)");
  assert.equal(run("bossAnalysisOpponentTier()"),4);
  run("updateBossAnalysis({stage:6}); chooseBoss(73831)");
  assert.equal(run("bossAnalysisOpponentTier()"),5);
  assert.equal(run("simSettings.bossAnalysis.eliteStage"),6);
  // Capture has its own preference, even if its world boss supports only one stage.
  run('updateBossAnalysis({kind:"capture"}); updateBossAnalysis({stage:7}); chooseBoss(493); chooseBoss(73831)');
  assert.equal(run("bossAnalysisOpponentTier()"),7);
  run('updateBossAnalysis({kind:"elite-league",tier:3}); updateBossAnalysis({kind:"elite"}); chooseBoss(150)');
  assert.equal(run("bossAnalysisOpponentTier()"),6);
  assert.equal(run("simSettings.bossAnalysis.tier"),3);
  ctx=load();
  run("chooseBoss(151)");
  assert.equal(run("bossAnalysisOpponentTier()"),6);
  assert.equal(run("simSettings.bossAnalysis.captureStage"),7);
});
