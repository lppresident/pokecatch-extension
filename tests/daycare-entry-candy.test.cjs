// 키우미집 입소 전 특대 경험치사탕 1개 추천 회귀 테스트.
// - 추천 배치로 새로 입소하는 저레벨 개체(Lv.5 테라키온)의 "넣기" 줄 바로 밑에 "먹이기" 줄을 붙인다
// - 특대 경험치사탕(bigXp) 1개를 daycareGainXp로 적용한 레벨과, 같은 가족 시뮬레이션(daycareSimulateGroup)
//   기준 레벨 상한 도달 시간 단축(savedH)을 daycareAnalyze가 계산한다
// - 보유(big) 0 · 고레벨(Lv.40 이상) · 0.5h 미만 단축은 표시하지 않는다
// - 기존 "넣기" 줄과 배치·시간 계산은 그대로다
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const {createDocument} = require("./helpers/mini-dom.cjs");

const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const plain = value => JSON.parse(JSON.stringify(value));

function createDoc(adventureXpValue = "0.001") {
  const doc = createDocument(`
    <section id="panel-meter"><details id="daycare-xp" open>
      <input id="daycare-adventure-xp" type="number" value="800">
      <div id="daycare-xp-body"></div>
    </details></section>
  `);
  doc.getElementById("daycare-adventure-xp").value = adventureXpValue;
  return doc;
}

function loadPanel(doc) {
  const context = vm.createContext({
    console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean,
    document: doc,
  });
  for (const name of ["pokemon-icon-data.js", "dex-species-data.js", "shiny-trade-data.js", "team-xp-progress.js", "daycare-xp.js", "daycare-xp-panel.js"]) {
    vm.runInContext(read("extension/" + name), context, {filename: name});
  }
  return context;
}

function teraSave({rank = 0, stockBig = 10, level = 5} = {}) {
  return {
    adv: {unlocked: 100, badges: ["a", "b", "c", "d", "e", "f", "g", "h"]},
    items: {"exp-candy-big": stockBig, "exp-candy-xl": 2, "rare-candy": 3, "exp-candy-m": 1, "exp-candy-s": 4},
    money: 500000,
    team: [], buddy: {uid: null, ko: 0},
    mons: [{uid: "tera", id: 639, level, xp: 0, shiny: true, rank, fav: true, reg: "kalos"}],
    pension: {mons: [], open: {slots: 4}},
    under: {slots: []},
  };
}

function render(panel, save = teraSave(), priority = ["tera"]) {
  panel.__save = save;
  panel.__priority = priority;
  return vm.runInContext(`(() => {
    for (const uid of __priority) daycarePriorityUids.add(uid);
    return renderDaycareXp(daycareSnapshotFromSave(__save, 1000), {document});
  })()`, panel);
}

function pensionLines(doc) {
  const step = doc.querySelectorAll("#daycare-xp-plan .daycare-plan-step")[0];
  return step.querySelectorAll("p").map(node => node.textContent);
}

test("Lv.5 테라키온(랭크 0) 입소 추천: 넣기 줄 바로 밑에 특대 경험치사탕 1개 먹이기 추천이 뜬다", () => {
  const doc = createDoc("0.001");
  const panel = loadPanel(doc);
  const analysis = render(panel);
  const lines = pensionLines(doc);
  assert.equal(lines[0], "넣기 · ✦ 테라키온 Lv.5");
  assert.equal(lines[1], "먹이기 · ✦ 테라키온 Lv.5 → 특대 경험치사탕 1개 (Lv.43, Lv.100까지 −1.8h)");
  assert.equal(lines.length, 2, "먹이기 줄은 넣기 줄 바로 밑에 한 줄만 붙는다");
  // 색 구분: 넣기 줄은 계획 줄, 먹이기 줄은 사탕 줄 클래스
  const nodes = doc.querySelectorAll("#daycare-xp-plan .daycare-plan-step")[0].querySelectorAll("p");
  assert.equal(nodes[0].className, "daycare-plan-line");
  assert.equal(nodes[1].className, "daycare-candy-line");

  assert.equal(analysis.entryCandy.length, 1);
  const hint = analysis.entryCandy[0];
  assert.equal(hint.uid, "tera");
  assert.equal(hint.name, "테라키온");
  assert.equal(hint.shiny, true);
  assert.equal(hint.level, 5);
  assert.equal(hint.rank, 0);
  assert.equal(hint.ia, 100);
  assert.equal(hint.candyId, "exp-candy-big");
  assert.equal(hint.count, 1);
  assert.equal(hint.xpEach, 810000);
  assert.equal(hint.afterLevel, 43);
  // 계산 교차 확인: 칼로스 8배지 특대 1개 = 810,000 XP를 daycareGainXp에 그대로 넣은 결과
  panel.__xp = hint.xpEach;
  const fed = vm.runInContext(`(() => { const mon = {level: 5, xp: 0}; daycareGainXp(mon, __xp, {region: "kalos", rank: 0, ia: 100}); return mon; })()`, panel);
  assert.equal(fed.level, 43);
  assert.equal(fed.xp, hint.afterXp);
  // 현재 추천 배치의 afterH 대비 savedH (5분 틱 = 1.0h = 12틱 · 이로치 입소 z=5)
  const target = analysis.families[0].targets.find(row => row.uid === "tera");
  assert.equal(target.afterH, 15);
  assert.equal(hint.baseEtaH, target.afterH, "기준 시간은 추천 배치의 afterH와 같다");
  assert.equal(hint.etaH, 13.25);
  assert.equal(hint.savedH, 1.75);
  assert.equal(hint.baseEtaH - hint.etaH, 21 * 5 / 60, "21틱(5분×21) 단축");
  assert.equal(analysis.entryCandyRule.candyId, "exp-candy-big");
  assert.equal(analysis.entryCandyRule.minSavedH, 0.5);
  assert.equal(analysis.entryCandyRule.maxLevel, 40);
});

test("Lv.5 테라키온 랭크 V: Lv.27 · Lv.100까지 −5.1h로 계산된다", () => {
  const doc = createDoc("0.001");
  const panel = loadPanel(doc);
  const analysis = render(panel, teraSave({rank: 5}));
  const lines = pensionLines(doc);
  assert.equal(lines[0], "넣기 · ✦ 테라키온 Lv.5");
  assert.equal(lines[1], "먹이기 · ✦ 테라키온 Lv.5 → 특대 경험치사탕 1개 (Lv.27, Lv.100까지 −5.1h)");
  const hint = analysis.entryCandy[0];
  assert.equal(hint.afterLevel, 27);
  assert.equal(hint.baseEtaH, 111.66666666666667);
  assert.equal(hint.etaH, 106.58333333333333);
  assert.equal(hint.savedH, 5.083333333333333);
  assert.equal((hint.savedH).toFixed(1), "5.1");
});

test("특대 경험치사탕이 없으면(stock.big = 0) 먹이기 줄이 뜨지 않는다", () => {
  const doc = createDoc("0.001");
  const panel = loadPanel(doc);
  const analysis = render(panel, teraSave({stockBig: 0}));
  assert.deepEqual(plain(analysis.entryCandy), []);
  assert.deepEqual(pensionLines(doc), ["넣기 · ✦ 테라키온 Lv.5"]);
  assert.doesNotMatch(doc.getElementById("daycare-xp-plan").textContent, /먹이기/);
});

test("고레벨(Lv.66) 입소 추천과 경계(Lv.40 이상·0.5h 미만)에는 먹이기 줄이 뜨지 않는다", () => {
  // z=5로 느려져 Lv.39·35에서도 특대 1개 단축이 0.5h 이상(0.7h·0.8h) — 경계는 Lv.40이다
  const expected = {39: "(Lv.48, Lv.100까지 −0.7h)", 35: "(Lv.46, Lv.100까지 −0.8h)", 30: "(Lv.45, Lv.100까지 −1.0h)"};
  for (const [level, rank, shouldShow] of [[66, 0, false], [40, 0, false], [40, 5, false], [39, 0, true], [35, 0, true], [30, 0, true]]) {
    const doc = createDoc("0.001");
    const panel = loadPanel(doc);
    const analysis = render(panel, teraSave({level, rank}));
    const lines = pensionLines(doc);
    assert.equal(lines[0], `넣기 · ✦ 테라키온 Lv.${level}`);
    if (shouldShow) {
      assert.equal(analysis.entryCandy.length, 1, `Lv.${level} 랭크 ${rank}`);
      assert.equal(lines[1], `먹이기 · ✦ 테라키온 Lv.${level} → 특대 경험치사탕 1개 ${expected[level]}`);
    } else {
      assert.deepEqual(plain(analysis.entryCandy), [], `Lv.${level} 랭크 ${rank}`);
      assert.equal(lines.length, 1, `Lv.${level} 랭크 ${rank}에는 먹이기 줄이 없다`);
      assert.doesNotMatch(doc.getElementById("daycare-xp-plan").textContent, /먹이기/);
    }
  }
});

test("모험 XP 입력이 없는(우선 육성 계획 daycareXpPlanText) 경로의 넣기 줄에도 먹이기 줄이 붙는다", () => {
  const doc = createDoc("abc");
  const panel = loadPanel(doc);
  const analysis = render(panel);
  const lines = pensionLines(doc);
  assert.equal(lines[0], "넣기 · ✦ 테라키온 Lv.5 ★ (테라키온 가족)");
  assert.equal(lines[1], "먹이기 · ✦ 테라키온 Lv.5 → 특대 경험치사탕 1개 (Lv.43, Lv.100까지 −1.8h)");
  assert.equal(analysis.entryCandy.length, 1);
  // 기존 함수 daycareXpPlanText도 같은 줄 목록을 돌려준다
  panel.__analysis = analysis;
  const text = vm.runInContext("daycareXpPlanText(__analysis)", panel);
  assert.deepEqual(Array.from(text), lines);
});

test("교체 추천으로 입소하는 저레벨 개체에도 먹이기 줄이 붙는다", () => {
  const occupant = {uid: "occ", id: 26, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"};
  const makeSave = () => ({
    adv: {unlocked: 100, badges: ["a", "b", "c", "d", "e", "f", "g", "h"]},
    items: {"exp-candy-big": 10, "exp-candy-xl": 2, "rare-candy": 3, "exp-candy-m": 1, "exp-candy-s": 4},
    money: 500000,
    team: [], buddy: {uid: null, ko: 0},
    mons: [occupant, {uid: "tera", id: 639, level: 5, xp: 0, shiny: true, rank: 0, fav: true, reg: "kalos"}],
    pension: {mons: [{mon: occupant, candy: 0}], open: {slots: 1}},
    under: {slots: []},
  });
  // 우선 육성 계획 경로(모험 XP 입력 없음)
  const doc1 = createDoc("abc");
  const panel1 = loadPanel(doc1);
  const analysis1 = render(panel1, makeSave());
  assert.equal(analysis1.freeSlots, 0);
  assert.equal(analysis1.replacementPlan.candidate.uid, "tera");
  assert.deepEqual(pensionLines(doc1), [
    "교체 · ✦ 라이츄 Lv.100 자리 → ✦ 테라키온 Lv.5 (테라키온 가족)",
    "먹이기 · ✦ 테라키온 Lv.5 → 특대 경험치사탕 1개 (Lv.43, Lv.100까지 −1.8h)",
  ]);
  // 모험 계획 경로(빼기 · 넣기 아래)
  const doc2 = createDoc("0.001");
  const panel2 = loadPanel(doc2);
  render(panel2, makeSave());
  assert.deepEqual(pensionLines(doc2), [
    "빼기 · ✦ 라이츄 Lv.100",
    "넣기 · ✦ 테라키온 Lv.5",
    "먹이기 · ✦ 테라키온 Lv.5 → 특대 경험치사탕 1개 (Lv.43, Lv.100까지 −1.8h)",
  ]);
});

test("추천 입소 개체가 즐겨찾기 대상이 아니어도 자기 레벨 기준으로 먹이기 줄을 계산한다", () => {
  const save = {
    adv: {unlocked: 100, badges: ["a", "b", "c", "d", "e", "f", "g", "h"]},
    items: {"exp-candy-big": 10, "exp-candy-xl": 2, "rare-candy": 3, "exp-candy-m": 1, "exp-candy-s": 4},
    money: 500000,
    team: [], buddy: {uid: null, ko: 0},
    mons: [
      {uid: "t", id: 25, level: 50, xp: 0, shiny: false, rank: 0, fav: true, reg: "kalos"},
      {uid: "c", id: 26, level: 5, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"},
    ],
    pension: {mons: [], open: {slots: 4}},
    under: {slots: []},
  };
  const doc = createDoc("0.001");
  const panel = loadPanel(doc);
  const analysis = render(panel, save, ["t"]);
  assert.deepEqual(plain(analysis.additionPlan[0].added.map(mon => mon.uid)), ["c"]);
  const hint = analysis.entryCandy[0];
  assert.equal(hint.uid, "c");
  assert.equal(hint.level, 5);
  assert.equal(hint.afterLevel, 43);
  assert.equal(hint.savedH, 1.6666666666666667);
  const lines = pensionLines(doc);
  assert.equal(lines[0], "넣기 · ✦ 라이츄 Lv.5");
  assert.equal(lines[1], "먹이기 · ✦ 라이츄 Lv.5 → 특대 경험치사탕 1개 (Lv.43, Lv.100까지 −1.7h)");
});

test("기존 넣기 줄·배치 계산은 그대로이고, 사탕 보유 여부는 계획에 영향을 주지 않는다", () => {
  const withCandy = render(loadPanel(createDoc("0.001")), teraSave({stockBig: 10}));
  const withoutCandy = render(loadPanel(createDoc("0.001")), teraSave({stockBig: 0}));
  assert.deepEqual(JSON.parse(JSON.stringify(withCandy.additionPlan)), JSON.parse(JSON.stringify(withoutCandy.additionPlan)));
  assert.equal(withCandy.summary, withoutCandy.summary);
  assert.equal(withCandy.additionPlan[0].label, "Lv.100까지 15.0h 예상");
  const timing = analysis => JSON.parse(JSON.stringify(analysis.families[0].targets.map(t => [t.uid, t.level, t.baseTick, t.planTick, t.beforeH, t.afterH, t.savedH])));
  assert.deepEqual(timing(withCandy), timing(withoutCandy));
  assert.equal(withCandy.families[0].targets[0].afterH, 15);
  assert.equal(withCandy.families[0].planSumEtaH, 15);
  // 추천 입소 개체가 없으면(모험팀으로 더 빠를 때 등) 넣기 줄도 먹이기 줄도 없다
  const doc = createDoc("800");
  const panel = loadPanel(doc);
  render(panel);
  assert.match(doc.getElementById("daycare-xp-plan").textContent, /입소 변경 추천 없음/);
  assert.doesNotMatch(doc.getElementById("daycare-xp-plan").textContent, /먹이기/);
});

test("사탕 한 개면 최종 입소 배치에서 단축 폭이 큰 개체 한 마리만 추천한다", () => {
  const panel = loadPanel(createDoc());
  panel.__save = teraSave({stockBig:1});
  panel.__save.mons.push({uid:"second", id:638, level:5, xp:0, shiny:true, rank:5, fav:true, reg:"kalos"});
  const checks = vm.runInContext(`(() => {
    const snapshot = daycareSnapshotFromSave(__save, 1000);
    const analysis = daycareAnalyze(snapshot, {skipEntryCandy:true});
    return [daycareEntryCandyForPension(snapshot, analysis, snapshot.mons).map(h => h.uid),
      daycareEntryCandyForPension(snapshot, analysis, snapshot.mons.slice(0,1)).map(h => h.uid),
      daycareEntryCandyForPension(snapshot, analysis, []).map(h => h.uid)];
  })()`, panel);
  assert.deepEqual(plain(checks), [["second"], ["tera"], []]);
});

test("파트너는 사탕을 먹인 뒤 레벨별 KO 보너스까지 반영하고 사탕 없으면 표시하지 않는다", () => {
  for (const stockBig of [0,1]) {
    const doc = createDoc("80");
    const panel = loadPanel(doc);
    const save = teraSave({stockBig, rank:5});
    save.mons[0].shiny = false;
    panel.__save = save;
    const result = vm.runInContext(`renderDaycareXp(daycareSnapshotFromSave(__save, 1000), {document, koPerHour:150})`, panel);
    const partner = doc.querySelectorAll("#daycare-xp-plan .daycare-plan-step")[2];
    assert.match(partner.textContent,/지정 · 테라키온 Lv\.5/);
    assert.equal(Boolean(result.buddyCandy), Boolean(stockBig));
    assert.equal(Boolean(partner.querySelector(".daycare-candy-line")), Boolean(stockBig));
    if (stockBig) {
      assert.equal(result.buddyCandy.afterLevel, 27);
      assert.ok(result.buddyCandy.baseEtaH > result.buddyCandy.etaH);
      assert.ok(result.buddyCandy.savedH >= 0.5);
      assert.equal(result.entryCandy.length, 0);
    }
  }
});
