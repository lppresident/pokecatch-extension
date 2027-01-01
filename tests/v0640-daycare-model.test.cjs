// v0.6.40 (2026-12-31, 빌드 4e68b45bee) 키우미집 전면 개편 — 계산기 새 모델 회귀 테스트.
// - 레벨 1~8 문턱·자리 해금(맡긴 4 · 알 4 · 도우미 2) · 포인트(사탕 1 · 열매 4 · 알 250 · 과거 500)
// - 도우미 18효과 랭크 0~VI 표와 적용 규칙(다부니·타입·뮤 복제·비크티니 +1·6시간 고정·배지 조건)
// - 메타몽은 맡긴 자리가 아니라 도우미 자리(sup:1) — 알 낳기·부화 270분·두 알·색다른 알
// - 값은 공략 카드 #guide-daycare-v0640(content/guide-board.json)의 표와 대조한다.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const {createDocument} = require("./helpers/mini-dom.cjs");

const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const plain = value => JSON.parse(JSON.stringify(value));
const json = source => JSON.parse(vm.runInContext(source, ctx));

function loadDaycare(extra = {}) {
  const context = vm.createContext({
    console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error, Boolean, ...extra,
  });
  for (const name of ["pokemon-icon-data.js", "dex-species-data.js", "shiny-trade-data.js", "team-xp-progress.js", "daycare-xp.js"]) {
    vm.runInContext(read("extension/" + name), context, {filename: name});
  }
  return context;
}
const ctx = loadDaycare();
const run = (source, context = ctx) => vm.runInContext(source, context);

function loadPanel(doc = createDocument('<input id="daycare-adventure-xp"><div id="daycare-xp-body"></div>')) {
  const context = loadDaycare({document: doc});
  vm.runInContext(read("extension/daycare-xp-panel.js"), context, {filename: "daycare-xp-panel.js"});
  return {context, doc};
}

function baseSave(overrides = {}) {
  return {
    adv: {unlocked: 100, badges: ["Forêt"]},
    items: {"exp-candy-big": 10, "rare-candy": 3}, money: 1000, team: [], buddy: {uid: null, ko: 0},
    stats: {hatched: 0},
    mons: [], pension: {mons: [], eggs: [], open: {slots: 4}, pts: 25000, supIn: 1},
    under: {slots: []},
    ...overrides,
  };
}

test("레벨 1~8 문턱과 자리 해금이 공략 카드 표와 같다 (60/800/2,500/6,000/13,000/25,000/44,000)", () => {
  const thresholds = [0, 60, 800, 2500, 6000, 13000, 25000, 44000];
  vm.runInContext("var thresholds = " + JSON.stringify(thresholds) + ";", ctx);
  assert.deepEqual(json("JSON.stringify(DAYCARE_XP.pension.levels)"),
    [[60, "slots"], [800, "eggs"], [2500, "support"], [6000, "slots"], [13000, "eggs"], [25000, "slots"], [44000, "eggs"]]);
  assert.deepEqual(JSON.parse(run("JSON.stringify([0, 60, 800, 2500, 6000, 13000, 25000, 44000].map(pts => daycarePensionLevel(pts)))")), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(run("daycarePensionLevel(43999)"), 7);
  assert.equal(run("daycarePensionLevel(44000)"), 8);
  // 카드: Lv.1 1/1/1 → Lv.2 맡긴+1 → Lv.3 알+1 → Lv.4 도우미+1 → Lv.5 맡긴+1 → Lv.6 알+1 → Lv.7 맡긴+1 → Lv.8 알+1
  assert.deepEqual(json("JSON.stringify(thresholds.map(pts => [daycarePensionUnlocked('slots', pts), daycarePensionUnlocked('eggs', pts), daycarePensionUnlocked('support', pts)]))"),
    [[1, 1, 1], [2, 1, 1], [2, 2, 1], [2, 2, 2], [3, 2, 2], [3, 3, 2], [4, 3, 2], [4, 4, 2]]);
  assert.equal(run('daycarePensionCap("slots")'), 4);
  assert.equal(run('daycarePensionCap("eggs")'), 4);
  assert.equal(run('daycarePensionCap("support")'), 2);
  assert.deepEqual(plain(run("daycarePensionLevelInfo(2500)")), {lv: 4, pts: 2500, from: 2500, next: 6000}, "from은 현재 레벨 문턱");
  assert.deepEqual(plain(run("daycarePensionLevelInfo(50000)")), {lv: 8, pts: 50000, from: 44000, next: null});
});

test("포인트 표: 사탕 1점·열매 분×4(오랭 20·복슝 60·자뭉 120)·알 부화 250·과거 500", () => {
  assert.deepEqual(plain(run("DAYCARE_XP.pension.points")), {xp: 1, berry: 4, egg: 250, past: 500});
  assert.equal(run("DAYCARE_XP.pension.berries['berry-oran'] * DAYCARE_XP.pension.points.berry"), 20);
  assert.equal(run("DAYCARE_XP.pension.berries['berry-pecha'] * DAYCARE_XP.pension.points.berry"), 60);
  assert.equal(run("DAYCARE_XP.pension.berries['berry-sitrus'] * DAYCARE_XP.pension.points.berry"), 120);
  assert.equal(run("DAYCARE_XP.pension.points.egg"), 250);
  assert.equal(run("DAYCARE_XP.pension.points.past"), 500);
});

test("자리 계산 Wl: open·레벨 문턱·사용 수 중 가장 큰 값 (상한 슬롯 4·알 4·도우미 2)", () => {
  // 예전 자리 구매(open)는 같은 자리를 열어 주는 레벨 문턱 포인트로 환산된다.
  assert.equal(run("daycarePensionLegacyPts({slots: 2})"), 60);
  assert.equal(run("daycarePensionLegacyPts({slots: 3})"), 6000);
  assert.equal(run("daycarePensionLegacyPts({slots: 4})"), 25000);
  assert.equal(run("daycarePensionLegacyPts({eggs: 2})"), 800);
  assert.equal(run("daycarePensionLegacyPts({eggs: 4})"), 44000);
  assert.equal(run("daycarePensionLegacyPts({support: 2})"), 2500);
  assert.equal(run("daycarePensionLegacyPts({slots: 1})"), 0);
  // pts 0 이어도 open·사용 수는 그대로 존중되고, 상한을 넘지 않는다.
  assert.equal(run('daycarePensionOpen("slots", {pts: 0, open: {slots: 3}, used: 1})'), 3);
  assert.equal(run('daycarePensionOpen("slots", {pts: 0, open: {}, used: 5})'), 4);
  assert.equal(run('daycarePensionOpen("support", {pts: 2500, open: {}, used: 0})'), 2);
  assert.equal(run('daycarePensionOpen("eggs", {pts: 13000, open: {}, used: 0})'), 3);
  assert.equal(run('daycarePensionOpen("eggs", {pts: 0, open: {}, used: 3})'), 3);
});

test("도우미 17효과 랭크 0~VI 표가 v0.6.41 CONFIG.PENSION.SUPPORTS 값과 같다", () => {
  assert.deepEqual(Object.keys(plain(run("DAYCARE_SUPPORTS"))),
    ["eggs", "hatch", "level", "juice", "find", "seek", "xp", "typexp", "money", "sweet", "candy", "geode", "copy", "away", "spare", "lift", "polish"]);
  assert.equal(run("typeof DAYCARE_SUPPORTS.wish"), "undefined", "v0.6.41: 지라치(소원)는 도우미에서 빠짐 — CONFIG.WISH");
  const rank = key => [...Array(7).keys()].map(r => run(`daycareSupportValue(${JSON.stringify(key)}, ${r}, ${run(`DAYCARE_SUPPORTS[${JSON.stringify(key)}].mons[0]`)})`));
  assert.deepEqual(rank("eggs"), [1.05, 1.08, 1.1, 1.15, 1.2, 1.25, 1.3]);
  assert.deepEqual(rank("hatch"), [260, 250, 240, 230, 220, 210, 210]);
  assert.deepEqual(rank("level"), [10, 20, 30, 40, 50, 60, 70]);
  assert.deepEqual(rank("juice"), [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5]);
  assert.deepEqual(rank("xp"), [0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.65]);
  assert.deepEqual(rank("typexp"), [0.15, 0.25, 0.35, 0.45, 0.6, 0.8, 1]);
  assert.deepEqual(rank("money"), [6000, 12000, 25000, 40000, 60000, 80000, 100000]);
  assert.deepEqual(rank("sweet"), [12, 8, 6, 4, 2, 1, 0.75]);
  assert.deepEqual(rank("candy"), [120, 60, 30, 20, 40, 18, 14]);
  assert.deepEqual(rank("geode"), [12, 10, 8, 6, 5, 3.5, 3]);
  assert.deepEqual(rank("spare"), [10, 9, 8, 7, 6, 5, 4]);
  assert.deepEqual(plain(run("DAYCARE_SUPPORTS.hatch.two")), [10, 12, 14, 16, 18, 20, 25]);
  assert.deepEqual(plain(run("DAYCARE_SUPPORTS.candy.size")), ["xl", "xl", "xl", "xl", "big", "big", "big"]);
  // v0.6.41 고정: eggs·hatch·level·lift·polish 만 4시간, 나머지는 0(자유 교체)
  assert.deepEqual(["eggs", "hatch", "level", "juice", "find", "seek", "xp", "typexp", "money", "sweet", "candy", "geode", "copy", "away", "spare", "lift", "polish"].filter(k => run(`Boolean(DAYCARE_SUPPORTS[${JSON.stringify(k)}].hold)`)),
    ["eggs", "hatch", "level", "lift", "polish"]);
  assert.equal(run("daycareSupportHoldMs('hatch')"), 4 * 3600 * 1000);
  assert.equal(run("daycareSupportHoldMs('xp')"), 0);
  assert.equal(run("daycareSupportValue('find', 0, 263)"), 60);
  assert.equal(run("daycareSupportValue('find', 5, 263)"), 15);
  assert.equal(run("daycareSupportValue('seek', 0, 399)"), 30);
  assert.equal(run("daycareSupportValue('seek', 5, 399)"), 5);
  assert.equal(run("daycareSupportValue('seek', 5, 120)"), 720);
  // 종 → 효과 키 (진화형은 효과 없음)
  assert.equal(run("daycareSupportKey(531)"), "xp");
  assert.equal(run("daycareSupportKey(682)"), "typexp");
  assert.equal(run("daycareSupportKey(52)"), "money");
  assert.equal(run("daycareSupportKey(132)"), "eggs");
  assert.equal(run("daycareSupportKey(151)"), "copy");
  assert.equal(run("daycareSupportKey(494)"), "lift");
  assert.equal(run("daycareSupportKey(53)"), null, "나옹(52)의 진화형 페르시온(53)은 효과 없음");
});

test("도우미 적용: 다부니 +50%·비크티니 랭크+1(+65%)·타입 도우미·뮤 복제·두 자리 합산", () => {
  const summary = source => JSON.parse(run(`(() => { const s = daycareSupportSummary(${source}, {}); return JSON.stringify({
    xpBase: s.xpBase, bonus1: s.bonusFor(1), bonus25: s.bonusFor(25), bonus132: s.bonusFor(132),
    entries: s.entries.map(e => [e.key, e.grade, e.value, e.copied]),
  }); })()`));
  const helper = (uid, id, rank, shiny = false) => `{uid: "${uid}", id: ${id}, rank: ${rank}, shiny: ${shiny}, sup: true, candy: 0, at: 0, hold: 0}`;
  // 다부니 랭크 V = +50%
  assert.deepEqual(summary(`[${helper("a", 531, 5)}]`), {xpBase: 0.5, bonus1: 0.5, bonus25: 0.5, bonus132: 0.5, entries: [["xp", 5, 0.5, false]]});
  // 비크티니(lift)를 다른 자리에 두면 VI로 +65% (최대 VI)
  assert.deepEqual(summary(`[${helper("a", 531, 5)}, ${helper("b", 494, 0)}]`).xpBase, 0.65);
  assert.equal(summary(`[${helper("a", 531, 5)}, ${helper("b", 494, 0)}]`).entries[0][1], 6);
  // 타입 도우미(슈쁘 682 = 풀·벌레·독)는 입소 개체 타입이 겹칠 때만 적용
  const typexp = summary(`[${helper("a", 682, 5)}]`);
  assert.equal(typexp.xpBase, 0, "전체 경험치가 아니라 타입 경험치");
  assert.equal(typexp.bonus1, 0.8, "이상해씨(풀·독)");
  assert.equal(typexp.bonus25, 0, "피카츄(전기)는 해당 없음");
  // 뮤(copy)는 다른 자리의 도우미 효과를 복제해 합산(다부니 V + 뮤 = +100%)
  const mew = summary(`[${helper("a", 151, 0)}, ${helper("b", 531, 5)}]`);
  assert.equal(mew.xpBase, 1);
  assert.deepEqual(mew.entries, [["xp", 5, 0.5, true], ["xp", 5, 0.5, false]]);
  // 타입 도우미 두 자리 합산 (랭크 V 0.8 + 랭크 I 0.25)
  assert.ok(Math.abs(summary(`[${helper("a", 682, 5)}, ${helper("b", 682, 1)}]`).bonus1 - 1.05) < 1e-9);
  // 실제 Ll()은 비크티니의 타입 도우미 랭크에도 +1 적용
  assert.equal(summary(`[${helper("a", 682, 5)}, ${helper("b", 494, 5)}]`).bonus1, 1);
});

test("도우미 효과 계산: 부화·두 알·아기 레벨·열매 효과·돈·원석·세레비 8h→16h·배지 조건", () => {
  const helper = (uid, id, rank, shiny = false) => `{uid: "${uid}", id: ${id}, rank: ${rank}, shiny: ${shiny}, sup: true, candy: 0, at: 0, hold: 0}`;
  const out = JSON.parse(run(`(() => {
    const hatch = daycareSupportSummary([${helper("a", 113, 5)}], {});
    const ditto = daycareSupportSummary([${helper("a", 132, 5, true)}], {});
    const dittoNormal = daycareSupportSummary([${helper("a", 132, 5)}], {});
    const laySlot = daycareSupportSummary([{uid: "L", id: 132, rank: 0, shiny: false, sup: true, lay: true, candy: 0, at: 0, hold: 0}], {});
    const level = daycareSupportSummary([${helper("a", 241, 5)}], {});
    const juice = daycareSupportSummary([${helper("a", 357, 5)}], {});
    const away = daycareSupportSummary([${helper("a", 251, 0)}], {});
    const money = daycareSupportSummary([${helper("a", 52, 5)}, ${helper("b", 707, 2)}], {});
    const noBadge = daycareSupportSummary([${helper("a", 299, 5)}], {badges: []});
    const badge = daycareSupportSummary([${helper("a", 299, 5)}], {badges: ["Forêt"]});
    const polish = daycareSupportSummary([${helper("a", 719, 0)}], {badges: []});
    const seekPomeg = daycareSupportSummary([${helper("a", 396, 0)}], {unlocked: 48});
    const seekPomegKalos = daycareSupportSummary([${helper("a", 396, 0)}], {unlocked: 84});
    const seekRowap = daycareSupportSummary([${helper("a", 278, 0)}], {roaming: false});
    const seekRowapRoam = daycareSupportSummary([${helper("a", 278, 0)}], {roaming: true});
    return JSON.stringify({
      hatchMinutes: hatch.hatchMinutes, two: hatch.twoPercent,
      dittoShiny: [ditto.hasDitto, ditto.dittoShiny, ditto.shinyDittoMult],
      dittoNormal: [dittoNormal.hasDitto, dittoNormal.shinyDittoMult],
      lay: [laySlot.hasDitto, laySlot.dittoFromSlot, laySlot.entries.length, laySlot.shinyDittoMult],
      baby: level.babyLevel, juice: juice.juiceBonus, away: away.awayHours,
      money: money.moneyPerHour, noBadge: noBadge.entries.length, badge: badge.geode.length,
      polish: polish.polish !== null, pomeg48: seekPomeg.entries.length, pomeg84: seekPomegKalos.entries.length,
      rowap: [seekRowap.entries.length, seekRowapRoam.entries.length],
    });
  })()`));
  assert.equal(out.hatchMinutes, 210, "럭키 랭크 V = 3시간 30분(210분) — v0.6.41 값은 랭크 없음~IV만 내려감");
  assert.equal(out.two, 20, "두 알 20%");
  assert.deepEqual(out.dittoShiny, [true, true, 1.25], "색다른 메타몽 랭크 V = 색다른 알 ×1.25");
  assert.deepEqual(out.dittoNormal, [true, 1], "일반 메타몽은 배율 없음");
  assert.deepEqual(out.lay, [true, true, 0, 1], "v0.6.41 lay:1 메타몽 전용 자리 — 도우미 효과 목록엔 없고 알 낳기만");
  assert.equal(out.baby, 60, "밀탱크 랭크 V = 아기 레벨 60");
  assert.equal(out.juice, 2, "나무열매 효과 +200%");
  assert.equal(out.away, 8, "세레비 = 오프라인 +8시간");
  assert.equal(out.money, 80000 + 25000, "돈 도우미(나옹 V 80,000 + 클레피 III 25,000)는 합산");
  assert.equal(out.noBadge, 0, "포리스트 배지 없으면 원석 도우미 효과 없음");
  assert.equal(out.badge, 1);
  assert.equal(out.polish, false, "디안시도 포리스트 배지 필요");
  assert.equal(out.pomeg48, 0, "찌르꼬(유석열매)는 칼로스 개방 전 효과 없음");
  assert.equal(out.pomeg84, 1);
  assert.deepEqual(out.rowap, [0, 1], "갈모매(애터열매)는 로밍 해금 후");
  // 기본 부화 270분(4시간 30분) — 도우미 없음
  assert.deepEqual(plain(run("(() => { const s = daycareSupportSummary([], {}); return {hatch: s.hatchMinutes, two: s.twoPercent}; })()")), {hatch: 270, two: 0});
});

test("경험치 도우미 배율이 5분 정산 지급량에 곱해진다 — round(3·B(L)·z·(1+bonus)/N)", () => {
  // 칼로스 Lv.50 ls = 28,719 · 일반 입소 z=1 · 다부니 랭크 V bonus 0.5
  assert.equal(run("daycareFamilyShare(50, 1, 1, 0.5)"), Math.round(28719 * 1.5));
  assert.equal(run("daycareFamilyShare(50, 1, 1, 0.5)"), 43079);
  assert.equal(run("daycarePensionXpH(50, 1, 1, 0.5)"), 12 * 43079);
  assert.equal(run("daycareFamilyShare(50, 5, 2, 0.8)"), Math.round(28719 * 5 * 1.8 / 2));
  // 시뮬레이터: 일반 Lv.50 수신자 1명, 색다른 생산자(z=5) + 다부니 V(0.5) → 생산자 1명·같은 조건의 z=1·bonus 0보다 빠르다
  const ticks = run(`(() => {
    const rec = [{uid: "t", level: 50, xp: 0, rank: 0, ia: 100, target: true}];
    const plain = daycareSimulateGroup(rec, [{uid: "p", z: 1, bonus: 0}], "kalos", 40000).tickByUid.t;
    const boosted = daycareSimulateGroup(rec, [{uid: "p", z: 1, bonus: 0.5}], "kalos", 40000).tickByUid.t;
    const shiny = daycareSimulateGroup(rec, [{uid: "p", z: 5, bonus: 0}], "kalos", 40000).tickByUid.t;
    const shinyBoosted = daycareSimulateGroup(rec, [{uid: "p", z: 5, bonus: 0.5}], "kalos", 40000).tickByUid.t;
    return [plain, boosted, shiny, shinyBoosted];
  })()`);
  assert.equal(ticks[0], 757, "일반 z=1 Lv.50 칼로스 757틱(63.08h) — v0.6.40 이전과 같은 기준");
  assert.ok(ticks[1] < ticks[0], "도우미 +50%로 빨라진다");
  assert.ok(ticks[2] < ticks[1], "색다른 입소 ×5가 더 빠르다");
  assert.ok(ticks[3] < ticks[2], "색다른 입소에 도우미 배율이 곱해진다");
});

test("오프라인 상한은 8시간, 세레비(away) 도우미가 있으면 16시간", () => {
  const ticks = run(`(() => {
    const make = () => ({pool: [{uid: "t", id: 25, level: 50, xp: 0, rank: 0, reg: "kalos", ia: 100},
      {uid: "p", id: 26, level: 100, xp: 0, shiny: false, rank: 0, reg: "kalos", ia: 100}], slots: [{uid: "p", candy: 0}]});
    const normal = make();
    const away = make(); away.awayMs = 8 * 3600 * 1000;
    const withBonus = make(); withBonus.bonusByUid = {p: 0.5};
    const sup = {pool: [{uid: "t", id: 25, level: 50, xp: 0, rank: 0, reg: "kalos", ia: 100}], slots: [{uid: "s", candy: 0, sup: true}], sup: true};
    return {
      normal: daycarePensionTick(normal, 16 * 3600 * 1000, {region: "kalos"}).ticks,
      away: daycarePensionTick(away, 16 * 3600 * 1000, {region: "kalos"}).ticks,
      bonusAmount: daycarePensionTick(withBonus, 300000, {region: "kalos"}).events[0].fed[0].amount,
    };
  })()`);
  assert.equal(ticks.normal, 96, "8시간 = 96틱");
  assert.equal(ticks.away, 192, "세레비 도우미 = 16시간 = 192틱");
  assert.equal(ticks.bonusAmount, Math.round(28719 * 1.5), "bonusByUid가 지급량에 곱해진다");
});

test("스냅샷: 도우미(sup:1) 분리·레벨 자리·과거 부화 ×500·예전 open 환산·알 목록", () => {
  const save = baseSave({
    stats: {hatched: 10}, // pts 없음 → 과거 부화 10 × 500 = 5,000 → Lv.4
    pension: {
      mons: [
        {mon: {uid: "p1", id: 26, level: 100, xp: 0, shiny: true, rank: 0, reg: "kalos"}, candy: 0},
        {mon: {uid: "h1", id: 531, level: 20, xp: 0, shiny: false, rank: 5, reg: "kalos"}, candy: 0, sup: 1, at: 900000, hold: 21600000},
      ],
      eggs: [{uid: "e1", id: 25, laidAt: 500, hatchAt: 600000}, {uid: "e2", id: 133, laidAt: 500, hatchAt: 1600000}],
      open: {slots: 2},
    },
    adv: {unlocked: 100, badges: ["Forêt", "Maître Johto"]},
  });
  ctx.__save = save;
  const snap = JSON.parse(run("(() => { const s = daycareSnapshotFromSave(__save, 1000000); return JSON.stringify({...s, mons: s.mons.map(m => [m.uid, m.place, m.sup ?? null])}); })()"));
  assert.equal(snap.pts, 5000, "과거 부화 10 × 500");
  assert.equal(snap.level.lv, 4);
  assert.equal(snap.openSlots, 2, "open.slots 2 유지 · 레벨 문턱 2자리");
  assert.equal(snap.openSupport, 2, "Lv.4 도우미 자리 +1");
  assert.equal(snap.openEggs, 2, "Lv.4 문턱은 1자리지만 이미 알 2개가 있으면 사용 수만큼 유지");
  assert.equal(snap.eggs.length, 2);
  assert.equal(snap.eggs[0].uid, "e1");
  assert.equal(snap.eggs[0].hatchAt, 600000);
  const helper = snap.pension.find(mon => mon.uid === "h1");
  assert.equal(helper.sup, true);
  assert.equal(helper.at, 900000);
  assert.equal(snap.pension.find(mon => mon.uid === "p1").sup, false);
  assert.ok(snap.badgeList.includes("Forêt"));
  assert.equal(snap.roaming, true, "Maître Johto 보유 → 로밍 해금");
  assert.equal(snap.hatched, 10);
  // 예전 자리 구매 open {slots:4} → 25,000점 환산(Lv.7)
  ctx.__legacy = baseSave({stats: {hatched: 0}, pension: {mons: [], eggs: [], open: {slots: 4}}});
  const legacy = JSON.parse(run("(() => { const s = daycareSnapshotFromSave(__legacy, 1); return JSON.stringify({pts: s.pts, lv: s.level.lv, slots: s.openSlots, eggs: s.openEggs, support: s.openSupport}); })()"));
  assert.deepEqual(legacy, {pts: 25000, lv: 7, slots: 4, eggs: 3, support: 2});
});

test("v0.6.41 이관: 맡긴 자리의 메타몽은 도우미 자리로(색다른 개체 우선) · 도우미 자리의 일반 메타몽은 전용 자리(lay:1)로", () => {
  const save = baseSave({
    mons: [{uid: "d1", id: 132, level: 30, xp: 0, shiny: false, rank: 0, reg: "kalos"},
      {uid: "d2", id: 132, level: 30, xp: 0, shiny: true, rank: 0, reg: "kalos"}],
    pension: {mons: [
      {mon: {uid: "d1", id: 132, level: 30, xp: 0, shiny: false, rank: 0, reg: "kalos"}, candy: 0},
      {mon: {uid: "d2", id: 132, level: 30, xp: 0, shiny: true, rank: 0, reg: "kalos"}, candy: 0},
    ], eggs: [], open: {slots: 2}, pts: 60},
  });
  ctx.__save = save;
  const out = JSON.parse(run(`(() => {
    const snapshot = daycareSnapshotFromSave(__save, 1000);
    const analysis = daycareAnalyze(snapshot, {});
    return JSON.stringify({sup: snapshot.pension.filter(m => m.sup).map(m => m.uid),
      usedSlots: analysis.usedSlots, helpers: analysis.helpers.map(h => h.uid), ditto: analysis.eggPlan.ditto,
      shinyDitto: analysis.eggPlan.dittoShiny, mult: analysis.eggPlan.shinyDittoMult});
  })()`));
  assert.deepEqual(out.sup, ["d1", "d2"], "일반은 전용, 색다른 개체는 도우미로 이동");
  assert.equal(out.usedSlots, 0, "두 메타몽 모두 맡긴 자리에서 이동");
  assert.deepEqual(out.helpers, ["d2"]);
  assert.equal(out.ditto, true);
  assert.equal(out.shinyDitto, true);
  assert.equal(out.mult, 1.05, "랭크 0 색다른 메타몽 ×1.05");
  // supIn: 1 이면 이미 이관된 저장 — 다시 옮기지 않는다
  const migrated = JSON.parse(JSON.stringify(save));
  migrated.pension.supIn = 1;
  ctx.__save = migrated;
  const second = JSON.parse(run("(() => { const s = daycareSnapshotFromSave(__save, 1000); return JSON.stringify(s.pension.map(m => [m.uid, Boolean(m.sup)])); })()"));
  assert.deepEqual(second, [["d1", false], ["d2", false]]);
  // 도우미 자리의 일반 메타몽은 전용 자리(lay:1)로 이동하고 도우미 자리를 쓰지 않는다
  const normalSup = baseSave({
    mons: [{uid: "d1", id: 132, level: 30, xp: 0, shiny: false, rank: 0, reg: "kalos"}],
    pension: {supIn: 1, mons: [{mon: {uid: "d1", id: 132, level: 30, xp: 0, shiny: false, rank: 0, reg: "kalos"}, candy: 0, sup: 1, at: 500}],
      eggs: [], open: {slots: 2}, pts: 2500},
  });
  ctx.__save = normalSup;
  const moved = JSON.parse(run(`(() => {
    const snapshot = daycareSnapshotFromSave(__save, 1000);
    const analysis = daycareAnalyze(snapshot, {});
    return JSON.stringify({entry: snapshot.pension.map(m => [m.uid, Boolean(m.sup), Boolean(m.lay), m.at ?? null]),
      usedSupport: analysis.usedSupport, ditto: analysis.eggPlan.ditto, fromSlot: analysis.support.dittoFromSlot,
      usedSlots: analysis.usedSlots});
  })()`));
  assert.deepEqual(moved.entry, [["d1", true, true, null]], "lay:1 로 옮기고 at 은 지운다");
  assert.equal(moved.usedSupport, 0, "전용 자리는 도우미 자리를 쓰지 않는다");
  assert.equal(moved.ditto, true);
  assert.equal(moved.fromSlot, true);
  assert.equal(moved.usedSlots, 0, "맡긴 자리에도 세지 않는다");
});

test("분석: 도우미는 맡긴 자리에 세지 않고, 경험치 도우미가 생산자에게 적용되며 후보·알·레벨 정보를 낸다", () => {
  const save = baseSave({
    mons: [
      {uid: "t1", id: 25, level: 50, xp: 0, shiny: false, rank: 0, fav: true, reg: "kalos"},
      {uid: "p1", id: 26, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"},
      {uid: "c1", id: 531, level: 10, xp: 0, shiny: false, rank: 5, fav: false, reg: "kalos"},
      {uid: "c2", id: 113, level: 10, xp: 0, shiny: false, rank: 5, fav: false, reg: "kalos"},
    ],
    pension: {mons: [
      {mon: {uid: "p1", id: 26, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"}, candy: 0},
      {mon: {uid: "h1", id: 531, level: 10, xp: 0, shiny: false, rank: 5, fav: false, reg: "kalos"}, candy: 0, sup: 1, at: 990000, hold: 21600000},
    ], eggs: [], open: {slots: 2}, pts: 2500, supIn: 1},
  });
  ctx.__save = save;
  const out = JSON.parse(run(`(() => {
    const snapshot = daycareSnapshotFromSave(__save, 1000000);
    const analysis = daycareAnalyze(snapshot, {});
    return JSON.stringify({
      usedSlots: analysis.usedSlots, openSlots: analysis.openSlots, usedSupport: analysis.usedSupport, openSupport: analysis.openSupport,
      freeSupport: analysis.freeSupport, freeSlots: analysis.freeSlots, pointsPerHour: analysis.pointsPerHour,
      level: analysis.level, helpers: analysis.helpers.map(h => ({uid: h.uid, key: h.key, grade: h.grade, effect: h.effect, holdRemainMs: h.holdRemainMs})),
      supportXp: analysis.support.xpBase, producerBonus: analysis.pension[0].bonus,
      targetXpH: analysis.families[0].targets[0].xpAfterH,
      candidates: analysis.helperCandidates.map(c => [c.uid, c.key, c.grade]),
      egg: {hatch: analysis.eggPlan.hatchMinutes, two: analysis.eggPlan.twoPercent, ditto: analysis.eggPlan.ditto, capacity: analysis.eggPlan.capacity},
      offlineHours: analysis.offlineHours,
    });
  })()`));
  assert.equal(out.usedSlots, 1, "도우미 h1은 맡긴 자리에 세지 않는다");
  assert.equal(out.openSlots, 2);
  assert.equal(out.usedSupport, 1);
  assert.equal(out.openSupport, 2, "pts 2,500 = Lv.4 도우미 2자리");
  assert.equal(out.freeSupport, 1);
  assert.equal(out.freeSlots, 1);
  assert.equal(out.pointsPerHour, 12, "맡긴 1마리 × 시간당 12점");
  assert.equal(out.level.lv, 4);
  assert.deepEqual(out.helpers, [{uid: "h1", key: "xp", grade: 5, effect: "맡긴 포켓몬 경험치 +50%", holdRemainMs: 0}]);
  assert.equal(out.supportXp, 0.5);
  assert.equal(out.producerBonus, 0.5, "생산자 p1에 다부니 +50% 적용");
  // 시간당 XP: 12 × round(28719 × 5 × 1.5 / N) — 가족 172 수신자 t1·p1(상한 제외) → N=1
  assert.equal(out.targetXpH, 12 * Math.round(28719 * 5 * 1.5 / 1));
  assert.deepEqual(out.candidates, [["c1", "xp", 5], ["c2", "hatch", 5]].sort((a, b) => b[2] - a[2] || a[0].localeCompare(b[0])).sort((a, b) => (a[0] === "c1" ? -1 : 1)));
  assert.deepEqual(out.egg, {hatch: 270, two: 0, ditto: false, capacity: 2});
  assert.equal(out.offlineHours, 8);
  // 새 입소 후보(p1)의 시간당 XP도 같은 도우미 배율로 계산된다 — bonus 없는 후보도 bonusFor로 채워진다
  assert.equal(run("daycarePensionXpH(50, 5, 1, 0.5)"), out.targetXpH);
});

test("알·부화 계획: 도우미 메타몽·럭키로 알 낳기·부화·두 알·색다른 알·아기 레벨을 계산한다", () => {
  const save = baseSave({
    mons: [{uid: "h1", id: 132, level: 30, xp: 0, shiny: true, rank: 5, fav: false, reg: "kalos"},
      {uid: "h2", id: 113, level: 30, xp: 0, shiny: false, rank: 5, fav: false, reg: "kalos"},
      {uid: "p1", id: 26, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"}],
    pension: {mons: [
      {mon: {uid: "p1", id: 26, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"}, candy: 0},
      {mon: {uid: "h1", id: 132, level: 30, xp: 0, shiny: true, rank: 5, fav: false, reg: "kalos"}, candy: 0, sup: 1},
      {mon: {uid: "h2", id: 113, level: 30, xp: 0, shiny: false, rank: 5, fav: false, reg: "kalos"}, candy: 0, sup: 1},
    ], eggs: [{uid: "e1", id: 172, laidAt: 0, hatchAt: 900000}, {uid: "e2", id: 25, laidAt: 0, hatchAt: 2000000}],
      open: {slots: 2}, pts: 13000, supIn: 1},
  });
  ctx.__save = save;
  const egg = JSON.parse(run(`(() => {
    const snapshot = daycareSnapshotFromSave(__save, 1000000);
    const analysis = daycareAnalyze(snapshot, {});
    const e = analysis.eggPlan;
    return JSON.stringify({ditto: e.ditto, shiny: e.dittoShiny, mult: e.shinyDittoMult, hatch: e.hatchMinutes, two: e.twoPercent,
      layMinutes: e.layMinutes, layPerDay: e.layPerDay, capacity: e.capacity, count: e.count,
      eggs: e.eggs.map(x => [x.uid, x.name, x.ready, Math.round(x.remainMin ?? -1)])});
  })()`));
  assert.equal(egg.ditto, true);
  assert.equal(egg.shiny, true);
  assert.equal(egg.mult, 1.25);
  assert.equal(egg.hatch, 210);
  assert.equal(egg.two, 20);
  assert.equal(egg.layMinutes, 240);
  assert.equal(egg.layPerDay, 6);
  assert.equal(egg.capacity, 3, "pts 13,000 = Lv.6 알 자리 3");
  assert.equal(egg.count, 2);
  assert.deepEqual(egg.eggs, [["e1", "피츄", true, 0], ["e2", "피카츄", false, 17]]);
});

test("패널: 레벨·자리 카드, 도우미 카드, 알·부화 카드가 v0.6.41 모델을 읽기 전용으로 보여 준다", () => {
  const {context, doc} = loadPanel();
  context.__save = baseSave({
    mons: [
      {uid: "t1", id: 25, level: 50, xp: 0, shiny: false, rank: 0, fav: true, reg: "kalos"},
      {uid: "c1", id: 531, level: 10, xp: 0, shiny: false, rank: 5, fav: false, reg: "kalos"},
    ],
    pension: {mons: [
      {mon: {uid: "h1", id: 531, level: 10, xp: 0, shiny: false, rank: 5, fav: false, reg: "kalos"}, candy: 0, sup: 1, at: 990000, hold: 21600000},
    ], eggs: [], open: {slots: 2}, pts: 2500, supIn: 1},
  });
  const analysis = vm.runInContext("renderDaycareXp(daycareSnapshotFromSave(__save, 1000000), {document})", context);
  assert.ok(analysis);
  const status = doc.getElementById("daycare-xp-status").textContent;
  assert.match(status, /입소 0\/2자리/);
  assert.match(status, /도우미 1\/2자리/);
  assert.match(status, /키우미집 Lv\.4/);
  const level = doc.getElementById("daycare-xp-level").textContent;
  assert.match(level, /Lv\.4 · 2,500 \/ 6,000점 \(다음 Lv\.5\)/);
  assert.match(level, /맡긴 0\/2\(최대 4\) · 알 0\/2\(최대 4\) · 도우미 1\/2\(최대 2\)/);
  assert.match(level, /시간당 0점/);
  assert.match(level, /알 부화 \+250점/);
  assert.match(level, /Lv\.8 44,000점 알 자리/);
  const support = doc.getElementById("daycare-xp-support").textContent;
  assert.match(support, /다부니 Lv\.10 · 경험치 증가 · 랭크 V — 맡긴 포켓몬 경험치 \+50%/);
  assert.doesNotMatch(support, /고정 6시간 남음/, "v0.6.41: 다부니(xp)는 고정 없음 — 4시간 고정은 eggs·hatch·level·lift·polish");
  assert.match(support, /모두 \+50%/);
  assert.match(support, /색다른 메타몽·부화·아기 레벨·비크티니·디안시는 4시간 고정/);
  assert.match(support, /지라치는 이제 도우미가 아니라/);
  assert.match(support, /PC 도우미 후보 1마리/);
  const eggs = doc.getElementById("daycare-xp-eggs").textContent;
  assert.match(eggs, /메타몽 전용 자리에 메타몽을 둬야 해요/);
  assert.match(eggs, /부화 4시간 30분 · 두 알 0%/);
  assert.match(eggs, /색다른 알 확률 · 기본 1\/512 × 색다른 부모 1\/16/);
  // 계산 상세: v0.6.40 공식 문구
  const notes = doc.getElementById("daycare-xp-notes").textContent;
  assert.match(notes, /z는 색다른 입소 5, 일반 1/);
  assert.match(notes, /도우미\(sup:1\)는 맡긴 자리와 별개/);
  assert.match(notes, /알 낳기는 메타몽 전용 자리에 메타몽이 있을 때/);
  assert.match(notes, /오프라인 상한은 8시간, 세레비 도우미가 있으면 16시간/);
  assert.doesNotMatch(notes, /이로치일 때 10/);
});

test("공략 카드 #guide-daycare-v0640: 레벨·문턱 등 v0.6.41에서 안 바뀐 값은 그대로, 바뀐 표는 v0.6.41 안내를 단다", () => {
  const board = JSON.parse(read("content/guide-board.json"));
  const card = board.cards.find(entry => entry.id === "guide-daycare-v0640");
  assert.ok(card, "공략 카드가 있어야 한다");
  const html = card.html;
  for (const text of ["44,000", "25,000", "13,000", "6,000", "2,500", "800", "60"]) assert.ok(html.includes(text), text);
  assert.ok(html.includes("4h30") || html.includes("4시간 30분"));
  assert.ok(html.includes("v0.6.41"), "v0.6.41에서 바뀐 수치 안내 배너");
  assert.ok(html.includes("#guide-patch-0641"), "v0.6.41 패치 카드 링크");
  // v0.6.41에서도 같은 값 — 레벨 문턱·기본 부화·기본 색다른 알 배율·중복 사탕·공원 상호작용
  assert.equal(run("DAYCARE_XP.pension.levels[6][0]"), 44000);
  assert.equal(run("DAYCARE_XP.pension.levels[5][0]"), 25000);
  assert.equal(run("DAYCARE_XP.pension.hatchMin"), 270);
  assert.equal(run("daycareSupportValue('eggs', 6, 132)"), 1.3);
  assert.equal(run("daycareSupportValue('hatch', 5, 113)"), 210);
  assert.equal(run("daycareSupportValue('money', 5, 52)"), 80000);
  assert.equal(run("daycareSupportValue('typexp', 5, 682)"), 0.8);
  assert.equal(run("DAYCARE_XP.shinyCandyMult"), 5);
  assert.equal(run("DAYCARE_XP.pension.duplicateCandies"), 30);
  assert.equal(run("DAYCARE_XP.pension.fun"), 50);
  assert.equal(run("DAYCARE_XP.pension.supportHoldHours"), 4);
  assert.equal(run("daycareSupportHoldMs('eggs')"), 4 * 3600 * 1000);
  assert.equal(run("daycareSupportHoldMs('money')"), 0);
});
