// v0.5.x (이슈 #64): 키우미집 경험치·가족 배치 최적화·파트너 효율 계산기 회귀 테스트.
// - 5분 이산 정산 엔진(Mi → rn → da)과 이슈 #64 정정 1~3 반영
// - 24칸 표(오차 0.00h) 재현, Lv.100 생산자 제외 금지, PC→키우미집 N 불변, 파트너 KO 마일스톤
// - 팝업 패널 DOM 및 게임 키우미집 화면 오버레이 DOM 렌더
// - Chrome 확장 ↔ Safari 유저스크립트 동기화
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const {createDocument} = require("./helpers/mini-dom.cjs");

const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");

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

function kalosSave(overrides = {}) {
  const save = {
    adv: {unlocked: 100, badges: ["a", "b", "c", "d", "e", "f", "g", "h"]},
    items: {"exp-candy-big": 10, "exp-candy-xl": 2, "rare-candy": 3, "exp-candy-m": 1, "exp-candy-s": 4},
    money: 500000,
    team: ["t1"],
    buddy: {uid: "t1", ko: 2},
    mons: [
      {uid: "t1", id: 25, level: 50, xp: 0, shiny: false, rank: 0, fav: true, reg: "kalos"},
      {uid: "p1", id: 26, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"},
      {uid: "p2", id: 172, level: 20, xp: 0, shiny: false, rank: 1, fav: false, reg: "kalos"},
      {uid: "f2", id: 25, level: 30, xp: 0, shiny: false, rank: 0, fav: true, reg: "kalos"},
    ],
    pension: {mons: [], open: {slots: 4}},
    under: {slots: []},
  };
  return JSON.parse(JSON.stringify({...save, ...overrides}));
}
function analyze(save, options = {}) {
  ctx.__save = save;
  ctx.__options = options;
  return run(`daycareAnalyze(daycareSnapshotFromSave(__save, 1000), __options)`);
}

test("오버레이에서 전체 게임 데이터 없이도 특수 폼 이름을 표시한다", () => {
  const source = vm.createContext({});
  vm.runInContext(read("extension/game-data.js"), source);
  const forms = vm.runInContext("Object.entries(gameData.dex).filter(([id]) => Number(id) > 1025)", source);
  assert.ok(forms.length > 0);
  assert.equal(run("typeof gameData"), "undefined");
  for (const [id, {name}] of forms) assert.equal(run(`daycareDisplayName(${id})`), name, id);
  assert.equal(run("daycareDisplayName(25)"), "피카츄");
  assert.equal(run("daycareDisplayName(999999)"), "도감 #999999");
});

/* ---------------- 1. 정정 1: 24칸 표 재현 (오차 0.00h) ---------------- */
const USER_TABLE = {
  0: {levels: [5, 50, 60, 70], ticks: [92, 77, 70, 61], hours: [7.67, 6.42, 5.83, 5.08]},
  1: {levels: [5, 50, 60, 70], ticks: [136, 115, 105, 90], hours: [11.33, 9.58, 8.75, 7.50]},
  2: {levels: [5, 50, 60, 70], ticks: [202, 171, 156, 135], hours: [16.83, 14.25, 13.00, 11.25]},
  3: {levels: [5, 50, 60, 70], ticks: [301, 256, 234, 202], hours: [25.08, 21.33, 19.50, 16.83]},
  4: {levels: [5, 50, 60, 70], ticks: [450, 384, 350, 303], hours: [37.50, 32.00, 29.17, 25.25]},
  5: {levels: [5, 50, 60, 70], ticks: [672, 575, 525, 454], hours: [56.00, 47.92, 43.75, 37.83]},
};

test("이슈 #64 24칸 표를 5분 이산 정산으로 정확히 재현한다 (칼로스 1.35 · 이로치 입소 z=10 · N=1, 최대 오차 0.00h)", () => {
  let maxError = 0;
  for (let rank = 0; rank <= 5; rank++) {
    const row = USER_TABLE[rank];
    row.levels.forEach((level, index) => {
      ctx.__input = {level, rank};
      const ticks = run(`daycareSimulateGroup([{uid: "t", level: __input.level, xp: 0, rank: __input.rank, ia: 100, target: true}],
        [{uid: "p", z: 10}], "kalos", 40000).tickByUid.t`);
      ctx.__expected = row.ticks[index];
      assert.equal(ticks, row.ticks[index], `rank ${rank} Lv.${level} 틱 수`);
      const hours = ticks * 5 / 60;
      const rounded = Number(hours.toFixed(2));
      maxError = Math.max(maxError, Math.abs(rounded - row.hours[index]));
      assert.equal(rounded, row.hours[index], `rank ${rank} Lv.${level} 시간`);
    });
  }
  assert.equal(maxError, 0, "24칸 최대 오차 0.00h");
  // 연속 근사(오버킬 무시)와 다르다는 점: 랭크 0 Lv.5는 7.33h가 아니라 7.67h
  assert.equal((92 * 5 / 60).toFixed(2), "7.67");
});

test("정정 1: 이로치 ×5(v0.6.40에서 10→5)는 이벤트 횟수가 아니라 5분 정산 1회 지급량에만 들어간다", () => {
  ctx.__save = kalosSave({
    team: [], buddy: {uid: null, ko: 0},
    mons: [
      {uid: "t", id: 25, level: 50, xp: 0, shiny: false, rank: 0, fav: true, reg: "kalos"},
      {uid: "p", id: 26, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"},
    ],
    pension: {mons: [{mon: {uid: "p", id: 26, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"}, candy: 0}], open: {slots: 1}},
  });
  const summary = run(`(() => {
    const snap = daycareSnapshotFromSave(__save, 1000);
    const pool = snap.mons.map(m => ({...m, ia: 100}));
    const state = {pool, slots: [{uid: "p", candy: 0}]};
    const out = daycarePensionTick(state, 300000, {region: "kalos"});
    return {events: out.ticks, fed: out.events.length, z: out.events[0].z, amount: out.events[0].fed.find(f => f.uid === "t").amount,
      n: out.events[0].n, xpH: daycarePensionXpH(50, 5, 1), normalH: daycarePensionXpH(50, 1, 1)};
  })()`);
  assert.equal(summary.events, 1);
  assert.equal(summary.fed, 1);
  assert.equal(summary.z, 5);
  assert.equal(summary.amount, 143595);
  assert.equal(summary.n, 1);
  assert.equal(summary.xpH, 12 * 143595);
  assert.equal(summary.normalH, 12 * 28719);
  assert.equal(summary.xpH, summary.normalH * 5);
  // 받는 개체가 이로치여도 지급량은 그대로 (z는 입소(생산) 개체의 shiny 여부만)
  assert.equal(run("daycarePensionXpH(50, 1, 1)"), 12 * Math.round(3 * run("daycareBaseXp(50)") / 1));
});

/* ---------------- 2. 공식·상수 ---------------- */
test("게임 공식(§3·§5): B(L)·g(L)·Gt·ls·Qa가 v0.6.354 코드값과 같다", () => {
  assert.equal(run("daycareBaseXp(5)"), 48);
  assert.equal(run("daycareBaseXp(50)"), 9573);
  assert.equal(run("daycareFamilyCandyXp(50)"), 28719);
  assert.equal(run("daycareXpToNext(50, 'kalos', 0)"), 160206);
  assert.equal(run("daycareXpToNext(50, 'kanto', 0)"), 118671);
  assert.equal(run("daycareXpToNext(50, 'kanto', 5)"), Math.floor(9573 * run("daycareGrowth(50)") * 3 * Math.pow(1.5, 5)));
  assert.equal(run("Number(daycareGrowth(10).toFixed(10))"), 1);
  assert.equal(run("Number(daycareGrowth(50).toFixed(2))"), 4.13);
  // 경험사탕 Qa: 모든 지역 ace=[14,8] · 단일 성장 구간 → round(xp·0.6·REGION_XP[현재])
  for (const [region, mult] of [["kanto", 1], ["johto", 1.25], ["hoenn", 1.25], ["sinnoh", 1.35], ["unova", 1.35], ["kalos", 1.35]]) {
    for (let badges = 0; badges <= 8; badges++) {
      for (const [id, xp] of [["exp-candy-s", 1000], ["exp-candy-m", 15000], ["exp-candy-xl", 250000], ["exp-candy-big", 1000000]]) {
        ctx.__args = [id, region, badges, xp, mult];
        assert.equal(run(`daycareExpCandyXp(__args[0], __args[1], __args[2])`), Math.round(xp * 0.6 * mult), `${region} ${id} badges ${badges}`);
      }
    }
  }
  assert.equal(run("daycareExpCandyXp('exp-candy-big', 'kalos', 0)"), 810000);
  assert.equal(run("daycareExpCandyXp('exp-candy-xl', 'kalos', 0)"), 202500);
  // 이상한사탕 = 정확히 1레벨업 (Gt - xp)
  assert.equal(run("daycareRareCandyValue(50, 1000, 'kalos', 0)"), 160206 - 1000);
  // 가족 뿌리·등급
  assert.equal(run("daycareFamilyRoot(26)"), 172);
  assert.equal(run("daycareFamilyRoot(70031)"), 1);
  assert.equal(run("daycareTier(25)"), 0);
  assert.equal(run("daycareTier(150)"), 3);
  assert.equal(run("daycareTier(132)"), 2);
});

test("정정 1: da 상한 분기 — 초과분 이월, ia 도달 시 xp=0, 임시 상한 ot<ia는 Gt-1 클램프, 상한 개체는 무시", () => {
  // 관동 Lv.5 Gt = 144: 100 + ls(5)=144 = 244 → 244 - 144 = 100 (Lv.6)
  assert.deepEqual(JSON.parse(run(`(() => {
    const m = {level: 5, xp: 100, rank: 0};
    const levels = daycareGainXp(m, 144, {region: "kanto", rank: 0, ia: 100});
    return JSON.stringify([m.level, m.xp, levels]);
  })()`)), [6, 100, 1]);
  // 절대 상한 ia=100 도달 → xp=0
  assert.equal(run(`(() => { const m = {level: 99, xp: 0, rank: 0}; daycareGainXp(m, 1e9, {region: "kanto", rank: 0, ia: 100}); return m.xp; })()`), 0);
  // 임시 상한 ot < ia: level >= ot 에서는 무시, 레벨업 후 ot 도달 시 xp = min(xp, Gt-1)
  const temp = JSON.parse(run(`(() => {
    const m = {level: 4, xp: 0, rank: 0};
    daycareGainXp(m, 1e9, {region: "kanto", rank: 0, ia: 100, ot: 5});
    const capped = {level: 5, xp: 77, rank: 0};
    daycareGainXp(capped, 5000, {region: "kanto", rank: 0, ia: 100, ot: 5});
    return JSON.stringify([m.level, m.xp, capped.level, capped.xp, daycareXpToNext(5, "kanto", 0) - 1]);
  })()`));
  assert.equal(temp[0], 5);
  assert.equal(temp[1], temp[4]);
  assert.deepEqual(temp.slice(2, 4), [5, 77]);
});

/* ---------------- 3. 일반/이로치 · N · 관동/칼로스 ---------------- */
test("회귀: 일반/이로치, N=1/2/4, 관동/칼로스 소요 시간이 이슈 #64 표와 일치한다", () => {
  const ticks = (level, z, n, region) => {
    ctx.__args = {level, z, n, region};
    return run(`(() => {
      const r = [{uid: "t", level: __args.level, xp: 0, rank: 0, ia: 100, target: true}];
      for (let i = 1; i < __args.n; i++) r.push({uid: "x" + i, level: __args.level, xp: 0, rank: 0, ia: 100, target: false});
      return daycareSimulateGroup(r, [{uid: "p", z: __args.z}], __args.region, 40000).tickByUid.t;
    })()`);
  };
  // 일반(비이로치) N=1: 관동 Lv.5 54.50h, 칼로스 Lv.5 73.67h
  assert.equal((ticks(5, 1, 1, "kanto") * 5 / 60).toFixed(2), "54.50");
  assert.equal((ticks(5, 1, 1, "kalos") * 5 / 60).toFixed(2), "73.67");
  assert.equal((ticks(50, 1, 1, "kanto") * 5 / 60).toFixed(2), "46.75");
  assert.equal((ticks(70, 1, 1, "kanto") * 5 / 60).toFixed(2), "36.92");
  assert.equal((ticks(5, 1, 1, "kalos")), 884);
  // 이로치 입소 N=1 관동 Lv.5 5.75h (69틱)
  assert.equal((ticks(5, 10, 1, "kanto") * 5 / 60).toFixed(2), "5.75");
  // N이 커지면 대략 N배: 칼로스 r0 이로치 Lv.50 N=2 ≈ 12.7h (152틱) vs N=1 6.42h (77틱)
  assert.equal(ticks(50, 10, 2, "kalos"), 152);
  assert.equal((ticks(50, 10, 2, "kalos") * 5 / 60).toFixed(1), "12.7");
  assert.equal(ticks(50, 10, 1, "kalos"), 77);
  // N=4 일반 칼로스 Lv.50: 478틱 이하로 N=2의 약 2배
  const n2 = ticks(50, 1, 2, "kalos"), n4 = ticks(50, 1, 4, "kalos");
  assert.ok(n4 > n2 * 1.9 && n4 < n2 * 2.1, `${n2} vs ${n4}`);
});

test("정정 2: 같은 가족 복수 생산자는 틱마다 이벤트가 따로 합산된다 (중복 페널티 없음, 먼저 오른 레벨이 다음 이벤트에 반영)", () => {
  const result = JSON.parse(run(`(() => {
    const pool = [
      {uid: "t", id: 25, level: 50, xp: 0, rank: 0, fav: true, reg: "kalos", ia: 100},
      {uid: "a", id: 26, level: 100, xp: 0, shiny: true, rank: 0, reg: "kalos", ia: 100},
      {uid: "b", id: 26, level: 100, xp: 0, shiny: true, rank: 0, reg: "kalos", ia: 100},
    ];
    const state = {pool, slots: [{uid: "a", candy: 0}, {uid: "b", candy: 0}]};
    const out = daycarePensionTick(state, 300000, {region: "kalos"});
    return JSON.stringify({events: out.events.length, ticks: out.ticks, amounts: out.events.map(e => e.fed.find(f => f.uid === "t").amount),
      levels: out.events.map(e => e.fed.find(f => f.uid === "t").level), ns: out.events.map(e => e.n)});
  })()`));
  assert.equal(result.events, 2);
  assert.equal(result.ticks, 1, "같은 5분 틱 안에서 슬롯별로 이벤트가 하나씩");
  assert.deepEqual(result.amounts, [143595, 143595]);
  assert.deepEqual(result.ns, [1, 1]);
  assert.equal(result.levels[0], 50, "z=5 두 생산자 합 287,190 XP로는 Lv.50→51(160,206) 대부분만 채운다");
  // 시간당 XP 합산: z=5 + z=1 두 생산자 → 12 * (round(ls*5/N) + round(ls*1/N))
  const xpH = run(`(() => {
    const r = [{uid: "t", level: 50, xp: 0, rank: 0, ia: 100, target: true},
      {uid: "x", level: 50, xp: 0, rank: 0, ia: 100, target: false}];
    const sim = daycareSimulateGroup(r, [{uid: "a", z: 5}, {uid: "b", z: 1}], "kalos", 40000);
    return {t: sim.tickByUid.t, single: daycareSimulateGroup(r, [{uid: "a", z: 5}], "kalos", 40000).tickByUid.t};
  })()`);
  assert.ok(xpH.t < xpH.single, "생산자 추가로 빨라져야 한다");
  assert.equal(12 * (Math.round(28719 * 5 / 2) + Math.round(28719 * 1 / 2)), 12 * (71798 + 14360));
});

/* ---------------- 4. 초기 XP · 타이머 잔량 · 8시간 오프라인 ---------------- */
test("초기 XP·타이머 잔량과 8시간 오프라인 상한(96틱)을 Mi 그대로 재현한다", () => {
  const summary = JSON.parse(run(`(() => {
    const make = (region, shiny) => {
      const pool = [{uid: "t", id: 25, level: 50, xp: 0, rank: 0, reg: region, shiny: false, ia: 100}];
      const owner = [{uid: "p", id: 26, level: 100, xp: 0, shiny, rank: 0, reg: region, ia: 100}];
      return {pool: [...pool, ...owner], slots: [{uid: "p", candy: 0}]};
    };
    const out = {};
    for (const region of ["kanto", "kalos"]) for (const shiny of [false, true]) {
      const state = make(region, shiny);
      const result = daycarePensionTick(state, 8 * 3600 * 1000, {region});
      out[region + (shiny ? "-shiny" : "-normal")] = {ticks: result.ticks, level: state.pool[0].level, xp: state.pool[0].xp};
    }
    // 10시간 경과 → 8시간 상한으로 96틱, ds.candy 잔량은 그대로 유지
    const state = make("kalos", false);
    state.slots[0].candy = 100000;
    const ten = daycarePensionTick(state, 10 * 3600 * 1000, {region: "kalos"});
    out.tenHours = {ticks: ten.ticks, level: state.pool[0].level, candy: state.slots[0].candy};
    // 타이머 잔량(299,999ms)은 1틱 뒤 299,999ms로 돌아온다
    const residue = make("kalos", false);
    residue.slots[0].candy = 299999;
    const one = daycarePensionTick(residue, 300000, {region: "kalos"});
    out.residue = {ticks: one.ticks, candy: residue.slots[0].candy, xpH: daycarePensionXpH(50, 1, 2)};
    // 초기 XP가 레벨업 직전이면 첫 틱에 레벨업한다
    const near = {pool: [{uid: "t", id: 25, level: 50, xp: daycareXpToNext(50, "kalos", 0) - 1, rank: 0, reg: "kalos", ia: 100},
      {uid: "p", id: 26, level: 50, xp: 0, shiny: false, rank: 0, reg: "kalos", ia: 100}], slots: [{uid: "p", candy: 0}]};
    const first = daycarePensionTick(near, 300000, {region: "kalos"});
    out.near = {level: near.pool[0].level, firstTick: first.events[0].tick, amount: first.events[0].fed.find(f => f.uid === "t").amount};
    // 메타몽(132)은 생산하지 않는다
    const ditto = {pool: [{uid: "t", id: 25, level: 50, xp: 0, rank: 0, reg: "kalos", ia: 100},
      {uid: "d", id: 132, level: 50, xp: 0, shiny: true, rank: 0, reg: "kalos", ia: 100}], slots: [{uid: "d", candy: 0}]};
    out.ditto = daycarePensionTick(ditto, 8 * 3600 * 1000, {region: "kalos"}).ticks;
    return JSON.stringify(out);
  })()`));
  assert.deepEqual(summary["kanto-normal"], {ticks: 96, level: 67, xp: 58167});
  assert.deepEqual(summary["kalos-normal"], {ticks: 96, level: 63, xp: 262628});
  assert.deepEqual(summary["kanto-shiny"], {ticks: 96, level: 96, xp: 813829});
  assert.deepEqual(summary["kalos-shiny"], {ticks: 96, level: 89, xp: 1700416});
  assert.deepEqual(summary.tenHours, {ticks: 96, level: 63, candy: 100000});
  assert.deepEqual(summary.residue, {ticks: 1, candy: 299999, xpH: 12 * Math.round(28719 / 2)});
  assert.equal(summary.near.level, 51);
  assert.equal(summary.near.firstTick, 0);
  assert.equal(summary.ditto, 0);
});

test("정정 2: 링크 모드(Yr/sr)는 생산자 reg의 to/from side로 수신 풀을 나눈다", () => {
  const result = JSON.parse(run(`(() => {
    const save = {
      fmt: 2, mz: {m: [], r: ["kanto", "kalos"]},
      link: {side: "from", from: "kanto", to: "kalos"},
      adv: {unlocked: 100, badges: []},
      items: {}, money: 0, team: [], buddy: {uid: null, ko: 0},
      pension: {mons: [{mon: {uid: "p", id: 26, level: 100, xp: 0, shiny: true, rank: 0, reg: "kalos"}, candy: 0}], open: {slots: 1}},
      under: {slots: []},
    };
    save.mz.m = [
      ["tTo", 25, 50, 0, 1, 0, 0, {fav: 1}],
      ["tFrom", 25, 50, 0, 0, 0, 0, {fav: 1}],
    ];
    const snap = daycareSnapshotFromSave(save, 1000);
    const pool = snap.mons.map(m => ({...m, ia: 100}));
    const state = {pool, slots: [{uid: "p", candy: 0}], link: snap.link};
    const out = daycarePensionTick(state, 300000, {region: "kalos"});
    const analysis = daycareAnalyze(snap, {koPerHour: 300});
    return JSON.stringify({
      packedFav: snap.mons.find(m => m.uid === "tTo").fav,
      link: snap.link,
      n: out.events[0].n, fed: out.events[0].fed.map(f => f.uid),
      groups: analysis.families.map(f => [f.side, f.N]),
    });
  })()`));
  assert.equal(result.packedFav, true);
  assert.deepEqual(result.link, {side: "from", from: "kanto", to: "kalos"});
  assert.equal(result.n, 1);
  assert.deepEqual(result.fed, ["tTo"]);
  assert.deepEqual(Object.fromEntries(result.groups), {from: 1, to: 1});
});

test("snapshot: fmt:2 패킹 저장과 일반 저장이 같은 스냅샷을 만든다", () => {
  const result = JSON.parse(run(`(() => {
    const unpacked = {
      adv: {unlocked: 100, badges: ["a", "b"]}, items: {"exp-candy-big": 5, "rare-candy": 1}, money: 1234,
      team: ["t1"], buddy: {uid: "t1", ko: 4}, under: {slots: [{mons: [{uid: "u1", id: 65, level: 40, xp: 5, shiny: false, rank: 0, reg: "kalos"}]}]},
      mons: [{uid: "t1", id: 25, level: 50, xp: 10, shiny: false, rank: 0, fav: true, reg: "kalos"},
        {uid: "p1", id: 26, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"}],
      pension: {mons: [{mon: {uid: "p2", id: 172, level: 20, xp: 0, shiny: false, rank: 1, fav: false, reg: "kalos"}, candy: 1234}], open: {slots: 2}},
    };
    const packed = {fmt: 2, mz: {r: ["kanto", "kalos"], m: [
      ["t1", 25, 50, 10, 1, 0, 0, {fav: 1}],
      ["p1", 26, 100, 0, 1, 0, 0, {shiny: true}],
      ["p2", 172, 20, 0, 1, 0, 0, {rank: 1}],
    ]}, adv: unpacked.adv, items: unpacked.items, money: 1234, team: ["t1"], buddy: {uid: "t1", ko: 4},
      under: unpacked.under, pension: {mons: [{mon: ["p2", 172, 20, 0, 1, 0, 0, {rank: 1}], candy: 1234}], open: {slots: 2}}};
    const strip = snap => ({...snap, packed: null});
    return JSON.stringify([strip(daycareSnapshotFromSave(unpacked, 1)), strip(daycareSnapshotFromSave(packed, 1))]);
  })()`));
  assert.deepEqual(result[0], result[1]);
  assert.equal(result[0].openSlots, 2);
  assert.equal(result[0].mons.find(m => m.uid === "u1").place, "under");
  assert.equal(result[0].pension[0].candy, 1234);
});

/* ---------------- 5. PC→키우미집 N 불변 · Lv.100 생산자 ---------------- */
test("정정 2: PC→키우미집 이동은 가족 수신 인원 N을 바꾸지 않는다", () => {
  const before = kalosSave({pension: {mons: [], open: {slots: 4}}});
  const after = kalosSave({
    mons: kalosSave().mons.map(m => m.uid === "p1" ? {...m, inPension: true} : m),
    pension: {mons: [{mon: {uid: "p1", id: 26, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"}, candy: 0}], open: {slots: 4}},
  });
  const a = analyze(before);
  const b = analyze(after);
  assert.equal(a.families[0].N, 3);
  assert.equal(b.families[0].N, 3, "입소해도 N은 그대로 (PC도 이미 수신 풀)");
  // 입소 전(생산자 없음)은 ∞, 입소 후에는 유한 시간
  assert.equal(a.families[0].baseSumEtaH, null);
  assert.ok(b.families[0].baseSumEtaH > 0 && Number.isFinite(b.families[0].baseSumEtaH));
  // 입소 후 빈 자리 3칸: 후보는 PC에 남은 p2·f2 (p1은 이미 입소)
  assert.ok(!b.additionPlan.some(plan => plan.added.some(mon => mon.uid === "p1")));
});

test("정정 2·5번째 코멘트: Lv.100 생산자를 생산 후보에서 제외하지 않고, 자동 퇴소 권고를 만들지 않는다", () => {
  const save = kalosSave();
  const analysis = analyze(save);
  const family = analysis.families[0];
  assert.ok(family.candidatesShiny.some(mon => mon.uid === "p1" && mon.level === 100), "Lv.100 이로치가 생산 후보에 있어야 한다");
  assert.equal(analysis.additionPlan[0].added[0].uid, "p1", "Lv.100 이로치 생산자가 첫 추천");
  const summary = JSON.stringify(analysis);
  assert.ok(!analysis.summary.includes("퇴소"), "퇴소 권고 문구 없음");

  // 슬롯이 가득 찬 상태에서 Lv.100 이로치 생산자가 입소 중이면 교체 추천(퇴소)이 없고 유지가 최선
  const full = kalosSave({
    pension: {mons: [{mon: {uid: "p1", id: 26, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"}, candy: 0}], open: {slots: 1}},
  });
  const keep = analyze(full);
  assert.equal(keep.freeSlots, 0);
  assert.equal(keep.additionPlan.length, 0);
  assert.equal(keep.replacementPlan, null, "더 나은 교체안이 없다");
  assert.equal(keep.keepCurrent, true);
  assert.match(keep.summary, /현재 배치가 최선/);
  // 입소 중 상한 생산자는 유지 표시 대상
  assert.ok(keep.pension.some(mon => mon.uid === "p1" && mon.level >= mon.ia), "상한 생산자 유지 표시 후보");

  // Lv.100 이로치 생산자 2마리 체제 + 일반 후보만 있으면 일반으로 교체 추천하지 않는다
  const keepTwo = kalosSave({
    pension: {mons: [
      {mon: {uid: "p1", id: 26, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"}, candy: 0},
      {mon: {uid: "f2", id: 25, level: 30, xp: 0, shiny: false, rank: 0, fav: true, reg: "kalos"}, candy: 0},
    ], open: {slots: 2}},
  });
  const two = analyze(keepTwo);
  assert.equal(two.replacementPlan, null);
  assert.equal(two.keepCurrent, true);
  assert.ok(!two.summary.includes("퇴소"));
  assert.equal(two.replacementPlan, null);
  assert.equal(two.additionPlan.length, 0);
  void summary;
});

/* ---------------- 6. 가족 단위 배치 최적화 ---------------- */
test("우선 육성 가족에도 일반 개체를 새 입소나 교체 후보로 쓰지 않는다", () => {
  const save = kalosSave();
  save.mons.find(mon => mon.uid === "p1").shiny = false;
  const result = analyze(save, {priorityUids: ["t1"]});
  assert.equal(result.additionPlan.length, 0, "일반 후보만 있으면 빈 자리를 남긴다");
  assert.equal(result.families[0].candidatesShiny.length, 0);
  const other = {uid: "other", id: 133, level: 100, shiny: true, reg: "kalos"};
  save.pension = {mons: [{mon: other, candy: 0}], open: {slots: 1}};
  assert.equal(analyze(save, {priorityUids: ["t1"]}).replacementPlan, null, "교체도 일반은 제외한다");
  save.pension = {mons: [{mon: save.mons.find(mon => mon.uid === "p1"), candy: 0}], open: {slots: 2}};
  const existing = analyze(save);
  assert.ok(existing.families[0].xpBeforeTotal > 0, "기존 입소 일반 개체의 생산량은 현재 계산에 반영한다");
});

test("가족 단위 배치 최적화: 빈 자리는 이득이 큰 가족부터 여러 가족에 나눠 배정한다", () => {
  const save = kalosSave({
    team: [], buddy: {uid: null, ko: 0},
    mons: [
      // 가족 A (피츄 계열): Lv.50 ★ + 이로치 PC 후보
      {uid: "a1", id: 25, level: 50, xp: 0, shiny: false, rank: 0, fav: true, reg: "kalos"},
      {uid: "ac", id: 26, level: 80, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"},
      // 가족 B (이브이 계열 133): Lv.10 ★ + 이로치 PC 후보
      {uid: "b1", id: 133, level: 10, xp: 0, shiny: false, rank: 0, fav: true, reg: "kalos"},
      {uid: "bc", id: 134, level: 60, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"},
    ],
    pension: {mons: [], open: {slots: 1}},
  });
  const analysis = analyze(save);
  assert.equal(analysis.families.length, 2);
  assert.ok(analysis.families.some(f => f.name === "이브이" || f.family === 133));
  // 빈 자리 2칸 → 두 가족에 하나씩 (가족별 최선 ETA를 먼저 확인)
  const wide = analyze(kalosSave({...save, pension: {mons: [], open: {slots: 2}}}));
  assert.equal(wide.additionPlan.length, 2);
  assert.equal(wide.additionPlan.map(p => p.added[0].uid).sort().join(","), "ac,bc");
  assert.equal(wide.families.length, 2);
  for (const family of wide.families) assert.ok(Number.isFinite(family.planSumEtaH));
  const faster = wide.families.slice().sort((a, b) => a.planSumEtaH - b.planSumEtaH)[0];
  // 빈 자리 1칸 → 두 가족 중 완료 시간이 가장 짧아지는 가족 하나만 배정
  assert.equal(analysis.additionPlan.length, 1);
  const plan = analysis.additionPlan[0];
  const chosen = analysis.families.find(f => f.key === plan.key);
  const other = analysis.families.find(f => f.key !== plan.key);
  assert.equal(plan.key, faster.key, "생산자 배치 후 완료 시간이 더 짧아지는 가족을 고른다");
  const prioritized = analyze(save, {priorityUids: [other.targets[0].uid]});
  assert.equal(prioritized.additionPlan[0].key, other.key, "효율순과 달라도 우선 가족에 유일한 입소 자리를 준다");
  assert.equal(analyze(save, {priorityUids: []}).additionPlan[0].key, faster.key);

  assert.equal(chosen.planSumEtaH, faster.planSumEtaH);
  assert.equal(other.planSumEtaH, null, "자리를 못 받은 가족은 생산자 없음(∞)");
  assert.equal(plan.added[0].shiny, true, "이로치(z=10) 생산자를 우선 추천");
  assert.equal(plan.added[0].uid, chosen.family === 172 ? "ac" : "bc");
  assert.ok(plan.gain > 0);
  for (const family of wide.families) {
    assert.equal(family.added.length, 1);
    assert.ok(family.planSumEtaH != null && family.savedH == null, "생산자 없던 기준(∞)에서 유한 시간으로");
    assert.ok(family.xpAfterTotal > 0);
  }
});

test("교체 최적화: 자리가 가득 차면 교체 이득을 계산하고, 일반 메타몽은 전용 자리로 이관돼 알 낳기를 담당한다", () => {
  const save = kalosSave({
    mons: [...kalosSave().mons,
      {uid: "z1", id: 132, level: 30, xp: 0, shiny: false, rank: 0, fav: false, reg: "kalos"},
      {uid: "e1", id: 133, level: 20, xp: 0, shiny: false, rank: 0, fav: false, reg: "kalos"}],
    pension: {mons: [
      {mon: {uid: "p2", id: 172, level: 20, xp: 0, shiny: false, rank: 1, fav: false, reg: "kalos"}, candy: 0},
      {mon: {uid: "e1", id: 133, level: 20, xp: 0, shiny: false, rank: 0, fav: false, reg: "kalos"}, candy: 0},
      {mon: {uid: "z1", id: 132, level: 30, xp: 0, shiny: false, rank: 0, fav: false, reg: "kalos"}, candy: 0},
    ], open: {slots: 2}},
  });
  const analysis = analyze(save);
  // v0.6.41 nl(): 일반 메타몽은 맡긴 자리에서 전용 자리(sup:1, lay:1)로 옮겨진다.
  assert.equal(analysis.usedSlots, 2, "맡긴 자리에는 p2·e1 두 마리만 남는다");
  assert.equal(analysis.usedSupport, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(analysis.helpers.map(mon => mon.uid))), []);
  assert.equal(analysis.support.dittoSlotUid, "z1");
  assert.equal(analysis.eggPlan.ditto, true, "전용 자리의 메타몽이 알 낳기 담당");
  assert.equal(analysis.freeSlots, 0);
  assert.ok(analysis.replacementPlan);
  assert.equal(analysis.replacementPlan.candidate.uid, "p1");
  assert.equal(analysis.replacementPlan.metamon, false, "이제 메타몽 교체는 알 생산을 멈추지 않는다");
  assert.doesNotMatch(analysis.summary, /메타몽 교체 시 알 생산 중단/);
  assert.ok(analysis.replacementPlan.gain > 0);
  // 입소 생산자(p2, 일반)는 상한 미달 → 수신자이기도 하므로 N은 3(p2, f2, t1; p1은 상한) …
  const family = analysis.families[0];
  assert.equal(family.N, 3, "상한 미달 수신자: t1, f2, p2");
  assert.ok(family.removed.length === 0 && family.added.some(mon => mon.uid === "p1"));
});

/* ---------------- 7. 파트너(버디) KO 마일스톤 ---------------- */
test("파트너: KO 목표(Ls)·마일스톤(3·B)·1.3× 팀 보너스·오프라인 규칙을 반영한다", () => {
  // 목표 KO 표 (§10.3)
  const goals = JSON.parse(run(`JSON.stringify([
    [0, 5], [0, 50], [1, 10], [1, 15], [1, 19], [1, 20],
    [2, 5], [2, 10], [2, 15], [2, 19], [2, 20],
    [3, 5], [3, 10], [3, 15], [3, 19], [3, 20], [4, 20], [5, 20],
  ].map(([tier, level]) => daycareBuddyGoal(tier, level)))`));
  assert.deepEqual(goals, [5, 5, 5, 8, 10, 10, 5, 10, 15, 19, 20, 13, 25, 38, 48, 50, 50, 50]);
  // 마일스톤 = ls = 3·B(L), 상한이면 0
  assert.equal(run("daycareBuddyMilestoneXp(50)"), 28719);
  assert.equal(run("daycareBuddyMilestoneXp(50, true)"), 0);
  // 1KO XP: 같은 레벨 야생 base60 참전+파트너 = 912.626...(913으로 반올림 가산)
  ctx.__enemy = 50;
  assert.ok(Math.abs(run("daycareKoXp(__enemy, {active: true, buddy: true})") - 912.626) < 1e-6);
  assert.equal(Math.round(run("daycareKoXp(__enemy, {active: true, buddy: true})")), 913);
  // 팀 밖(파트너만)은 1.3× 없음
  assert.ok(Math.abs(run("daycareKoXp(__enemy, {active: false, buddy: false})") - 9573 / 15) < 1e-9);
});

test("파트너: 모험팀+파트너 동시 육성 — 이슈 #64 §10.5 예시(300 KO/h)와 같은 합계가 나온다", () => {
  const save = kalosSave({
    mons: [
      {uid: "t1", id: 25, level: 50, xp: 0, shiny: false, rank: 0, fav: true, reg: "kalos"},
      {uid: "p1", id: 26, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"},
    ],
    pension: {mons: [{mon: {uid: "p1", id: 26, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"}, candy: 0}], open: {slots: 2}},
  });
  const analysis = analyze(save, {koPerHour: 300});
  const buddy = analysis.buddy;
  assert.equal(buddy.uid, "t1");
  assert.equal(buddy.active, true);
  assert.equal(buddy.inTeam, true);
  assert.equal(buddy.goal, 5);
  assert.equal(buddy.tier, 0);
  assert.equal(buddy.familyXpH, 12 * 143595, "가족사탕 1,723,140 XP/h (N=1 · z=5)");
  assert.equal(buddy.battlePerHour, 300 * 913, "전투 참전+파트너 1KO 913 XP × 300 KO/h");
  assert.equal(buddy.milestonePerHour, 60 * 28719, "common 5KO → 60회 × 28,719");
  // 이슈 #64 예시는 반올림 전 912.626×300=273,788을 써서 5,443,208 — da의 Math.round 913 기준은 5,443,320
  assert.equal(buddy.totalXpH, 1723140 + 273900 + 1723140);
  assert.equal(buddy.totalXpH, 3720180);
  assert.equal(Math.round(buddy.rawBattleXp * 300), 273788);

  // PC 대기 파트너: 1.3× 없음(팀 밖), KO 마일스톤은 코드상 지급 → 실측 미확인 표시
  const pcSave = kalosSave({team: [], buddy: {uid: "f2", ko: 4}});
  const pc = analyze(pcSave, {koPerHour: 300}).buddy;
  assert.equal(pc.active, true);
  assert.equal(pc.inTeam, false);
  assert.equal(pc.pcWaiting, true);
  assert.equal(pc.battlePerHour, 0);
  assert.equal(pc.level, 30);
  assert.equal(pc.milestonePerHour, 60 * 8448, "Lv.30 ls = 8,448 · 5KO마다 1회");
  assert.equal(pc.remaining, 1);

  // 키우미집 입소 중 파트너: 효과 꺼짐 · 카운터 유지 (퇴소 권고 아님)
  const penSave = kalosSave({
    team: [], buddy: {uid: "f2", ko: 1},
    pension: {mons: [{mon: {uid: "f2", id: 25, level: 30, xp: 0, shiny: false, rank: 0, fav: true, reg: "kalos"}, candy: 0}], open: {slots: 2}},
  });
  const pen = analyze(penSave).buddy;
  assert.equal(pen.active, false);
  assert.equal(pen.inPension, true);
  assert.equal(pen.battlePerHour, 0);
  assert.equal(pen.milestonePerHour, 0);
  assert.match(pen.notes[0], /카운터 유지/);
  assert.ok(!pen.notes[0].includes("퇴소"));
});

/* ---------------- 8. 사탕 ---------------- */
test("사탕 추천·환산: 기존 candyHint 연동, BIG·이상한사탕 사용 시 단축 시간, BIG 환산 효율", () => {
  const analysis = analyze(kalosSave(), {koPerHour: 300, candyRatio: 5});
  const family = analysis.families[0];
  const target = family.targets.find(t => t.uid === "t1");
  assert.equal(target.candy.hint.kind, "big");
  assert.equal(target.candy.hint.count, 10);
  assert.equal(target.candy.big.count, 10);
  assert.ok(target.candy.big.savedH > 0);
  assert.ok(target.candy.rare.savedH > 0);
  assert.equal(analysis.candy.bigXp, 810000);
  assert.equal(analysis.candy.stock.big, 10);
  assert.ok(Math.abs(family.bigCandyPerHour - family.xpAfterTotal / 810000) < 1e-9);
  // 이상한사탕은 1레벨업 → 3개면 3레벨 상당의 단축(같은 레벨 구간에서 1개보다 크거나 같다)
  assert.ok(target.candy.rare.savedH > 0 && target.candy.rare.savedH < target.candy.big.savedH);
});

/* ---------------- 9. DOM: 팝업 패널 렌더 ---------------- */
function loadPanelContext(document) {
  const context = loadDaycare({document});
  for (const name of ["daycare-xp-panel.js"]) {
    vm.runInContext(read("extension/" + name), context, {filename: name});
  }
  return context;
}

test("UI: 팝업 '측정·육성' 탭 패널이 가족·파트너·사탕·실측 미확인 표시를 읽기 전용으로 렌더한다", () => {
  const doc = createDocument(`
    <section id="panel-meter"><details id="daycare-xp" open>
      <input id="daycare-adventure-xp" type="number" value="800">
      <div id="daycare-xp-body"></div>
    </details></section>
  `);
  doc.getElementById("daycare-adventure-xp").value = "800";
  const panel = loadPanelContext(doc);
  panel.__save = kalosSave();
  const analysis = vm.runInContext(`renderDaycareXp(daycareSnapshotFromSave(__save, 1000), {document})`, panel);
  assert.ok(analysis);
  const text = doc.getElementById("daycare-xp-body").textContent;
  assert.match(doc.getElementById("daycare-xp-status").textContent, /칼로스 ×1\.35/);
  assert.match(doc.getElementById("daycare-xp-status").textContent, /입소 0\/4자리/);
  assert.ok(text.includes("추천 배치"));
  assert.ok(text.includes("피츄 가족"));
  const familySummary = doc.querySelector(".daycare-family summary").textContent;
  const lastTargetHours = Math.max(...analysis.families[0].targets.map(target => target.afterH));
  assert.match(familySummary, /피츄 가족 · 육성 2마리 · 추천 배치로 모두 완료까지 약/);
  assert.ok(familySummary.includes(lastTargetHours.toFixed(1) + "h"), "가족 제목은 시간 합계 대신 마지막 완료 시점을 표시한다");
  assert.ok(text.includes("XP를 나눠 받는 가족 3마리"));
  assert.ok(text.includes("✦ 라이츄 Lv.100"));
  assert.ok(text.includes("Lv.100까지"));
  assert.ok(text.includes("적용 XP/h"));
  assert.match(text, /현재 레벨 XP\/h · 가족 .* · 모험 /);
  assert.equal(vm.runInContext('parseDaycareAdventureXp("800")', panel), 8000000);
  assert.equal(vm.runInContext('parseDaycareAdventureXp("800.5")', panel), 8005000);
  assert.equal(vm.runInContext('parseDaycareAdventureXp("800만")', panel), null);
  assert.equal(vm.runInContext('parseDaycareAdventureXp("")', panel), null);
  assert.ok(text.includes("파트너(버디)"));
  assert.ok(text.includes("KO 목표 5마리"));
  const candy = doc.getElementById("daycare-xp-candy").textContent;
  const buddy = doc.getElementById("daycare-xp-buddy").textContent;
  const details = doc.getElementById("daycare-xp-notes");
  assert.match(candy, /보유 사탕.*특대/);
  assert.doesNotMatch(candy, /칼로스 기준/);
  assert.doesNotMatch(buddy, /마일스톤 1회당|PC 대기 파트너의 KO|가족사탕 0 XP/);
  assert.equal(details.hasAttribute("open"), false);
  assert.match(details.textContent, /1개당 칼로스 기준: BIG 810,000 XP/);
  assert.match(details.textContent, /파트너 마일스톤 1회당/);
  assert.match(details.textContent, /PC 대기 파트너의 KO 마일스톤/);
  assert.ok(text.includes("읽기 전용"));
  assert.ok(text.includes("새 입소와 교체는 이로치만 추천해요"));
  // 6탭 구조 유지: 패널은 기존 panel-meter 안에만 있고 새 탭을 만들지 않는다
  assert.equal(doc.querySelectorAll("[data-guide-panel]").length, 0);
  // 저장소·게임 상태 변경 없음 (render는 document만 읽는다)
  const picker = doc.getElementById("daycare-target-picker");
  const target = uid => doc.getElementById("daycare-target-picker").querySelector(`[data-daycare-uid="${uid}"]`);
  assert.equal(picker.querySelectorAll(".daycare-target-tile").length, 2, "Lv.100 미만 즐겨찾기만 개체 카드로 보여준다");
  assert.equal(doc.getElementById("daycare-shiny-filter"), null);
  assert.match(target("t1").textContent, /No\.025.*피카츄.*Lv\.50/);
  assert.equal(target("p1"), null, "Lv.100 이로치 생산자는 목록 밖에서도 추천 계획에 포함된다");
  assert.equal(target("t1").getAttribute("aria-pressed"), "false");
  target("t1").click();
  assert.equal(target("t1").getAttribute("aria-pressed"), "true");
  assert.equal(target("f2").getAttribute("aria-pressed"), "false", "같은 가족의 다른 개체는 선택하지 않는다");
  assert.match(doc.getElementById("daycare-xp-plan").textContent, /우선 육성 계획.*모험팀 1\/6.*파트너유지 · 피카츄 Lv\.50/);
  target("t1").click();
  assert.equal(target("t1").getAttribute("aria-pressed"), "false");
  assert.match(doc.getElementById("daycare-xp-plan").textContent, /효율순 추천 배치/);
  // 스냅샷이 없으면 안내 문구
  assert.equal(vm.runInContext(`renderDaycareXp(null, {document})`, panel), null);
  assert.match(doc.getElementById("daycare-xp-body").textContent, /게임 저장 데이터를 읽으면/);
});

/* ---------------- 10. DOM: 게임 키우미집 화면 오버레이 ---------------- */
test("UI: 게임 키우미집 화면에서 넣을 후보는 금색, 교체로 빠질 입소 개체는 빨간 테두리로 표시한다", () => {
  const save = kalosSave({
    open: {slots: 4},
    pension: {mons: [{mon: {uid: "p2", id: 172, level: 20, xp: 0, shiny: false, rank: 1, fav: false, reg: "kalos"}, candy: 0}], open: {slots: 4}},
  });
  save.mons.push({uid: "lv100", id: 133, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"});
  const doc = createDocument(`
    <div id="screen-pension" class="active">
      <div id="pen-sum"><span class="pen-ditto-status"></span></div>
      <div id="pen-res"><div class="pen-guest" data-uid="p2"><span class="pen-lvl">Nv.20</span></div></div>
      <div id="pen-sup"><div class="pen-guest help" data-uid="h1"><span class="pen-lvl">Nv.30</span></div></div>
      <div id="pen-grid">
        <div class="pc-cell" data-uid="p1"><span class="lvl">Nv.100 ✦</span></div>
        <div class="pc-cell" data-uid="f2"><span class="lvl">Nv.30</span></div>
        <div class="pc-cell" data-uid="t1"><span class="lvl">Nv.50</span></div>
        <div class="pc-cell" data-uid="x99"><span class="lvl">Nv.5</span></div>
      </div>
    </div>
  `);
  const store = {"gachamon-save-v1": JSON.stringify(save)};
  let intervalFn = null;
  const overlay = loadDaycare({
    document: doc,
    localStorage: {getItem: key => (Object.hasOwn(store, key) ? store[key] : null), setItem: () => { throw new Error("read-only"); }},
    setInterval: fn => { intervalFn = fn; return 1; },
    clearInterval: () => { intervalFn = null; },
  });
  vm.runInContext(read("extension/daycare-xp-in-game.js"), overlay, {filename: "daycare-xp-in-game.js"});
  const stop = vm.runInContext("watchDaycareXpRecommendation(document, undefined, () => ({adventureXp: null}))", overlay);
  assert.equal(typeof stop, "function");
  const cells = Object.fromEntries([...doc.querySelectorAll("#pen-grid .pc-cell")]
    .map(cell => [cell.dataset.uid, cell]));
  const occupant = doc.querySelector("#pen-res .pen-guest[data-uid='p2']");
  const styleText = doc.head.children.find(node => node.nodeName === "STYLE")?.textContent ?? "";
  assert.match(styleText, /#pen-grid \.pc-cell\[data-pkc-daycare="recommended"\][\s\S]*#e9b94f/);
  assert.match(styleText, /#pen-res \.pen-guest\[data-pkc-daycare="replace"\][\s\S]*#e5484d/);
  assert.match(styleText, /#pen-sup \.pen-guest\[data-pkc-daycare="replace"\]/);
  assert.match(styleText, /#pen-mini \.pen-list\[data-src="pen-res"\] button\[data-pkc-daycare="replace"\]/);
  assert.equal(cells.p1.getAttribute("data-pkc-daycare"), "recommended");
  assert.equal(occupant.getAttribute("data-pkc-daycare"), "replace", "교체로 빠지는 입소 개체에 빨간 테두리");
  assert.equal(cells.f2.getAttribute("data-pkc-daycare"), null, "일반 개체에는 입소 추천 테두리를 표시하지 않는다");
  assert.equal(cells.x99.getAttribute("data-pkc-daycare"), null);
  assert.equal(doc.querySelector("[data-pkc-daycare-summary]"), null);
  assert.equal(doc.querySelectorAll("[data-pkc-daycare-reason]").length, 0);
  const changed = JSON.parse(store["gachamon-save-v1"]);
  for (const mon of changed.mons) mon.fav = false;
  store["gachamon-save-v1"] = JSON.stringify(changed);
  intervalFn();
  assert.equal(cells.p1.getAttribute("data-pkc-daycare"), null, "추천이 바뀌면 같은 DOM에서도 테두리를 지운다");
  assert.equal(occupant.getAttribute("data-pkc-daycare"), null, "교체 추천이 사라지면 빨간 테두리도 지운다");
  assert.equal(cells.p1.querySelector("[data-pkc-daycare-reason]"), null);
  assert.equal(cells.p1.getAttribute("data-pkc-daycare-title"), null);
  stop();
  assert.equal(cells.p1.getAttribute("data-pkc-daycare"), null, "정리하면 표시가 사라진다");
  assert.equal(occupant.getAttribute("data-pkc-daycare"), null);
  assert.equal(doc.querySelector("[data-pkc-daycare-summary]"), null);
  assert.equal(doc.querySelectorAll("[data-pkc-daycare-reason]").length, 0);
});

test("UI: 자리가 꽉 차 교체만 추천될 때도 후보 금색·교체 대상 빨간 테두리를 함께 표시한다", () => {
  const save = kalosSave({
    team: [], buddy: {uid: null, ko: 0},
    pension: {mons: [{mon: {uid: "p2", id: 172, level: 20, xp: 0, shiny: false, rank: 1, fav: false, reg: "kalos"}, candy: 0}], open: {slots: 1}},
  });
  const doc = createDocument(`
    <div id="screen-pension" class="active">
      <div id="pen-sum"><span class="pen-ditto-status"></span></div>
      <div id="pen-res"><div class="pen-guest" data-uid="p2"><span class="pen-lvl">Nv.20</span></div></div>
      <div id="pen-mini"><div class="pen-list" data-src="pen-res"><button class="m" data-uid="p2">피츄</button></div><div class="pen-list" data-src="pen-sup"></div></div>
      <div id="pen-grid">
        <div class="pc-cell" data-uid="p1"><span class="lvl">Nv.100 ✦</span></div>
        <div class="pc-cell" data-uid="f2"><span class="lvl">Nv.30</span></div>
      </div>
    </div>
  `);
  const store = {"gachamon-save-v1": JSON.stringify(save)};
  const overlay = loadDaycare({
    document: doc,
    localStorage: {getItem: key => (Object.hasOwn(store, key) ? store[key] : null), setItem: () => { throw new Error("read-only"); }},
    setInterval: () => 1,
    clearInterval: () => {},
  });
  vm.runInContext(read("extension/daycare-xp-in-game.js"), overlay, {filename: "daycare-xp-in-game.js"});
  const analysis = vm.runInContext("daycareAnalyze(daycareSnapshotFromSave(JSON.parse(localStorage.getItem('gachamon-save-v1')), 1000), {})", overlay);
  assert.equal(analysis.additionPlan.length, 0, "빈 자리가 없어 입소 계획은 없다");
  assert.equal(analysis.replacementPlan.occupant.uid, "p2");
  assert.equal(analysis.replacementPlan.candidate.uid, "p1");
  const stop = vm.runInContext("watchDaycareXpRecommendation(document)", overlay);
  assert.equal(doc.querySelector("#pen-grid .pc-cell[data-uid='p1']").getAttribute("data-pkc-daycare"), "recommended");
  assert.equal(doc.querySelector("#pen-res .pen-guest[data-uid='p2']").getAttribute("data-pkc-daycare"), "replace");
  assert.equal(doc.querySelector("#pen-mini .pen-list[data-src='pen-res'] button[data-uid='p2']").getAttribute("data-pkc-daycare"), "replace");
  assert.equal(doc.querySelector("#pen-grid .pc-cell[data-uid='f2']").getAttribute("data-pkc-daycare"), null);
  stop();
});

test("UI: 입소 추천이 여러 가족일 때도 교체 대상이 있으면 함께 표시한다", () => {
  const save = kalosSave({
    team: [], buddy: {uid: null, ko: 0},
    pension: {mons: [{mon: {uid: "p2", id: 172, level: 20, xp: 0, shiny: false, rank: 1, fav: false, reg: "kalos"}, candy: 0}], open: {slots: 3}},
  });
  save.mons.push({uid: "t3", id: 1, level: 10, xp: 0, shiny: false, rank: 0, fav: true, reg: "kalos"});
  save.mons.push({uid: "p3", id: 3, level: 100, xp: 0, shiny: true, rank: 0, fav: false, reg: "kalos"});
  const doc = createDocument(`
    <div id="screen-pension" class="active">
      <div id="pen-sum"><span class="pen-ditto-status"></span></div>
      <div id="pen-res"><div class="pen-guest" data-uid="p2"><span class="pen-lvl">Nv.20</span></div></div>
      <div id="pen-grid">
        <div class="pc-cell" data-uid="p1"><span class="lvl">Nv.100 ✦</span></div>
        <div class="pc-cell" data-uid="p3"><span class="lvl">Nv.100 ✦</span></div>
        <div class="pc-cell" data-uid="f2"><span class="lvl">Nv.30</span></div>
      </div>
    </div>
  `);
  const store = {"gachamon-save-v1": JSON.stringify(save)};
  const overlay = loadDaycare({
    document: doc,
    localStorage: {getItem: key => (Object.hasOwn(store, key) ? store[key] : null), setItem: () => { throw new Error("read-only"); }},
    setInterval: () => 1,
    clearInterval: () => {},
  });
  vm.runInContext(read("extension/daycare-xp-in-game.js"), overlay, {filename: "daycare-xp-in-game.js"});
  const analysis = vm.runInContext("daycareAnalyze(daycareSnapshotFromSave(JSON.parse(localStorage.getItem('gachamon-save-v1')), 1000), {})", overlay);
  assert.equal(analysis.additionPlan.length, 2, "두 가족이 빈 자리에 추천된다");
  assert.equal(analysis.replacementPlan.occupant.uid, "p2");
  const stop = vm.runInContext("watchDaycareXpRecommendation(document, undefined, () => ({adventureXp: null}))", overlay);
  assert.equal(doc.querySelector("#pen-grid .pc-cell[data-uid='p1']").getAttribute("data-pkc-daycare"), "recommended");
  assert.equal(doc.querySelector("#pen-grid .pc-cell[data-uid='p3']").getAttribute("data-pkc-daycare"), "recommended");
  assert.equal(doc.querySelector("#pen-res .pen-guest[data-uid='p2']").getAttribute("data-pkc-daycare"), "replace");
  assert.equal(doc.querySelector("#pen-grid .pc-cell[data-uid='f2']").getAttribute("data-pkc-daycare"), null);
  stop();
});

/* ---------------- 11. Chrome ↔ Safari 동기화 ---------------- */
test("Safari 유저스크립트·팝업·매니페스트가 같은 계산기와 UI를 싣는다", () => {
  const safari = read("downloads/pokecatch-guide-safari.user.js");
  for (const name of ["daycare-xp.js", "daycare-xp-panel.js", "daycare-xp-in-game.js"]) {
    const content = read("extension/" + name).replace(/\n+$/, "");
    assert.ok(safari.includes(content), name + " must be embedded verbatim in the Safari userscript");
  }
  // Safari markup(JSON 문자열)에 패널 섹션·설정 토글이 들어 있다
  const i = safari.indexOf('mountSafariGuide({markup: ');
  assert.ok(i > 0);
  const m = safari.slice(i + 'mountSafariGuide({'.length);
  const markupQuote = m.indexOf('"', m.indexOf('markup: '));
  const markupString = scanJsonString(m, markupQuote);
  const markup = markupString.value;
  assert.ok(markup.includes('<details id="daycare-xp" open>'));
  assert.ok(markup.includes('id="daycare-xp-body"'));
  assert.ok(markup.includes('id="daycare-adventure-xp"'));
  assert.ok(markup.includes('aria-label="측정·육성" title="측정·육성">\n      <span>육성</span>'));
  assert.ok(markup.includes('data-supplemental="daycareXp"'));
  assert.ok(markup.includes('data-guide-panel="meter"'));
  // CSS 블록
  const rest = m.slice(markupString.end);
  const cssQuote = rest.indexOf('"', rest.indexOf('css: '));
  const css = scanJsonString(rest, cssQuote).value;
  assert.ok(css.includes(".daycare-family { border: 1px solid var(--line);"));
  assert.ok(css.includes("#daycare-xp { padding: 10px 12px;"));
  // 매니페스트 content_scripts · popup.html
  const manifest = JSON.parse(read("extension/manifest.json"));
  const contentScripts = manifest.content_scripts.flatMap(entry => entry.js);
  for (const name of ["pokemon-icon-data.js", "daycare-xp.js", "daycare-xp-in-game.js"]) {
    assert.ok(contentScripts.includes(name), name + " content script");
  }
  assert.ok(contentScripts.indexOf("daycare-xp.js") < contentScripts.indexOf("daycare-xp-in-game.js"));
  const popup = read("extension/popup.html");
  assert.ok(popup.includes('<script src="daycare-xp.js" defer></script>'));
  assert.ok(popup.includes('<script src="daycare-xp-panel.js" defer></script>'));
  assert.ok(popup.includes('data-supplemental="daycareXp"'));
  // v0.5.16: 7번째 탭 타입 랭킹(typerank) · v0.5.20: 8번째 탭 공략 게시판(guides)이 추가돼 8개 — 육성·도감 등 새 탭으로 나뉘지 않고 그대로다.
  assert.deepEqual([...popup.matchAll(/data-guide-tab="([^"]+)"/g)].map(match => match[1]),
    ["current", "boss", "dex", "trade", "legends", "meter", "typerank", "guides"]);
  // Dev 통합 패키지의 버전은 매니페스트·배포 메타데이터·Safari 헤더가 동일하다.
  assert.equal(manifest.version, "0.5.32");
  assert.equal(JSON.parse(read("downloads/extension-version.json")).version, "0.5.32");
  assert.match(safari, /^\/\/ @version\s+0\.5\.32$/m);
});

function scanJsonString(text, start) {
  let i = start + 1, escaped = false;
  for (; i < text.length; i++) {
    const ch = text[i];
    if (escaped) { escaped = false; continue; }
    if (ch === "\\") { escaped = true; continue; }
    if (ch === '"') break;
  }
  return {value: JSON.parse(text.slice(start, i + 1)), end: i + 1};
}

test("모험팀 추천은 우선 육성 개체를 배치하고 키우미집 추천 개체 및 실제 저장 데이터를 건드리지 않는다", () => {
  const doc = createDocument('<div id="daycare-xp-body"></div>');
  const panel = loadPanelContext(doc);
  panel.__save = kalosSave();
  const planned = vm.runInContext(`(() => {
    const snapshot = daycareSnapshotFromSave(__save, 1000);
    const before = JSON.stringify(snapshot);
    const analysis = daycareAnalyze(snapshot);
    const plan = daycareAdventurePlan(snapshot, analysis, new Set(["f2"]), 8_000_000);
    return {team:plan.team.map(mon=>mon.uid), added:plan.changes.map(({mon})=>mon.uid),
      buddy:plan.buddy?.uid, unchanged:before===JSON.stringify(snapshot)};
  })()`, panel);
  assert.deepEqual(JSON.parse(JSON.stringify(planned)), {team:["t1"],added:[],buddy:"f2",unchanged:true}, "같은 일반 개체는 중복 편성하지 않는다");
  panel.__save.mons[3].id = 25;
  panel.__save.mons[3].shiny = true;
  panel.__save.mons[1].shiny = false;
  const intended = vm.runInContext(`(() => {
    const snapshot = daycareSnapshotFromSave(__save, 1000);
    const analysis = daycareAnalyze(snapshot);
    const plan = daycareAdventurePlan(snapshot, analysis, new Set(["t1"]), 8_000_000);
    return {lead:plan.team[0].uid, buddy:plan.buddy?.uid, excluded:plan.team.every(mon=>mon.uid!=="f2")};
  })()`, panel);
  assert.deepEqual(JSON.parse(JSON.stringify(intended)), {lead:"t1",buddy:"t1",excluded:true});
});


test("엘레이드 우선 육성은 Lv.100 가족 생산자를 유지하고 모험 XP에 따라 엘레이드의 입소만 바꾼다", () => {
  const panel=loadPanelContext(createDocument('<div id="daycare-xp-body"></div>'));
  const mon = (uid,id,level,fav=false) => ({uid,id,level,fav,shiny:true,rank:5,reg:"kalos",xp:0});
  const gallade = mon("g",475,55,true);
  const occupants = [mon("guard",282,100),mon("mega-guard",72821,100),mon("mega-g",74751,100),gallade];
  panel.__save = kalosSave({team:[], mons:[mon("umbreon",197,50,true)], pension:{mons:occupants.map(mon=>({mon})),open:{slots:4}}});
  const out = vm.runInContext(`(() => {
    const snapshot = daycareSnapshotFromSave(__save);
    const selected = new Set(["g"]);
    const analysis = daycareAnalyze(snapshot, {priorityUids:selected});
    const low = daycareAdventurePlan(snapshot,analysis,selected,100_000);
    const high = daycareAdventurePlan(snapshot,analysis,selected,100_000_000);
    return {swap:analysis.replacementPlan, lowPension:low.pension.map(m=>m.uid), highPension:high.pension.map(m=>m.uid),
      highTeam:high.team.map(m=>m.uid), low:low.eta.get("g"), high:high.eta.get("g")};
  })()`,panel);
  assert.equal(out.swap,null);
  assert.deepEqual(Array.from(out.lowPension),["guard","mega-guard","mega-g","g"]);
  assert.deepEqual(Array.from(out.highPension),["guard","mega-guard","mega-g"]);
  assert.deepEqual(Array.from(out.highTeam),["g"]);
  assert.ok(out.high < out.low);
});

test("동일 레벨·랭크이면 측정한 KO 기준으로 마일스톤이 잦은 조금 드묾에 파트너가 배정된다", () => {
  const panel=loadPanelContext(createDocument('<div id="daycare-xp-body"></div>'));
  const mon = (uid,id) => ({uid,id,level:60,fav:true,shiny:false,rank:5,reg:"kalos",xp:0});
  panel.__save=kalosSave({team:[], mons:[mon("a-legend",245),mon("z-uncommon",475)]});
  const buddy = vm.runInContext(`(() => {
    const snapshot=daycareSnapshotFromSave(__save);
    return daycareAdventurePlan(snapshot,daycareAnalyze(snapshot),new Set(),2_000_000,600).buddy?.uid;
  })()`,panel);
  assert.equal(buddy,"z-uncommon");
});

test("모험·파트너 XP 속도는 한 정산 구간 안에 레벨이 오를 때도 다시 계산한다", () => {
  const eta=run(`(() => {
    const recipient = {uid:"g",id:475,level:50,xp:0,rank:5,ia:52,target:true};
    const rates = {50:daycareXpToNext(50,"kalos",5)*4,51:daycareXpToNext(51,"kalos",5)*2};
    return daycareSimulateGroup([recipient], [], "kalos", 10, mon=>rates[mon.level]).tickByUid.g;
  })()`);
  assert.equal(eta,0.75);
});

test("키우미집의 이상한사탕 파란 테두리는 비효율 육성 대상에 붙고 사탕이 없어지면 지워진다", () => {
  const save=kalosSave({
    team:[], buddy:{uid:null,ko:0},
    mons:[
      {uid:"slow",id:475,level:95,xp:0,rank:5,shiny:true,fav:true,reg:"kalos"},
      {uid:"low",id:197,level:20,xp:0,rank:0,shiny:true,fav:true,reg:"kalos"},
    ],
  });
  const doc=createDocument(`<div id="screen-pension" class="active"><div id="pen-grid">
    <div class="pc-cell" data-uid="slow"></div><div class="pc-cell" data-uid="low"></div>
  </div></div>`);
  let tick;
  const overlay=loadDaycare({document:doc, localStorage:{getItem:()=>JSON.stringify(save)}, setInterval:fn=>(tick=fn,1), clearInterval:()=>{}});
  vm.runInContext(read("extension/daycare-xp-in-game.js"),overlay);
  const stop=vm.runInContext("watchDaycareXpRecommendation(document)",overlay);
  assert.equal(doc.querySelectorAll("[data-pkc-daycare-candy]").length,1);
  assert.equal(doc.querySelector("[data-pkc-daycare-candy]").dataset.uid,"slow");
  save.items["rare-candy"]=0;
  tick();
  assert.equal(doc.querySelector("[data-pkc-daycare-candy]"),null);
  stop();
});

test("입소 중인 우선 육성 카드에 현재 가족 생산자 전체 기준 ETA를 표시한다", () => {
  const doc = createDocument('<input id="daycare-adventure-xp"><div id="daycare-xp-body"></div>');
  const panel = loadPanelContext(doc);
  const mon = (uid, id, level, fav = false) => ({uid, id, level, fav, xp: 0, rank: 3, shiny: true, reg: "kalos"});
  const gallade = mon("gallade", 475, 55, true);
  const megaGardevoir = mon("mega-gardevoir", 72821, 100);
  panel.__save = kalosSave({
    team: [], mons: [mon("gardevoir", 282, 65, true), mon("ralts", 280, 99)],
    pension: {open: {slots: 4}, mons: [gallade, megaGardevoir, mon("mega-gallade", 74751, 100)].map(mon => ({mon}))},
  });
  const render = () => vm.runInContext("renderDaycareXp(daycareSnapshotFromSave(__save), {document})", panel);
  const tile = uid => doc.querySelector(`[data-daycare-uid="${uid}"]`);
  const eta = uid => tile(uid).querySelector(".daycare-current-eta");
  const hours = analysis => analysis.families.flatMap(family => family.targets).find(target => target.uid === gallade.uid).beforeH;

  const initial = render();
  assert.equal(eta(gallade.uid), null);
  tile(gallade.uid).click();
  tile("gardevoir").click();
  assert.equal(eta("gardevoir"), null, "PC에 있는 우선 육성 개체는 입소 ETA를 표시하지 않는다");
  const label = `Lv.100까지 약 ${hours(initial).toFixed(1)}h`;
  assert.equal(eta(gallade.uid).textContent, label);
  doc.getElementById("daycare-adventure-xp").value = "800";
  render();
  assert.equal(eta(gallade.uid).textContent, label, "현재 입소 ETA에는 모험 XP나 가상 교체를 섞지 않는다");

  panel.__save.pension.mons = panel.__save.pension.mons.filter(slot => slot.mon.uid !== megaGardevoir.uid);
  const afterWithdrawal = render();
  assert.ok(hours(afterWithdrawal) > hours(initial), "Lv.100 메가가디안도 엘레이드에게 가족 XP를 준다");
  assert.equal(eta(gallade.uid).textContent, `Lv.100까지 약 ${hours(afterWithdrawal).toFixed(1)}h`);

  tile(gallade.uid).click();
  assert.equal(eta(gallade.uid), null);
});

test("팀 컴퓨터의 PC 카드와 모험팀 카드에 같은 파란 테두리를 붙인다", () => {
  const mon = {uid:"slow",id:475,level:95,xp:0,rank:5,shiny:true,fav:true,reg:"kalos"};
  const save = kalosSave({team:[],mons:[mon]});
  const doc = createDocument(`<div id="screen-team" class="active">
    <div id="pc-grid"><div class="pc-cell" data-uid="slow"></div><div class="pc-cell ghost" data-uid="slow"></div></div>
    <div id="team-slots"></div>
  </div>`);
  let draw;
  const overlay = loadDaycare({document:doc, localStorage:{getItem:()=>JSON.stringify(save)}, setInterval:fn=>(draw=fn,1), clearInterval:()=>{}});
  vm.runInContext(read("extension/daycare-xp-in-game.js"),overlay);
  const stop = vm.runInContext("watchDaycareXpRecommendation(document)",overlay);
  const marker = "[data-pkc-daycare-candy]";
  assert.equal(doc.querySelectorAll(marker).length,1);
  assert.equal(doc.querySelector(marker).dataset.uid,"slow");
  doc.getElementById("pc-grid").replaceChildren();
  doc.getElementById("team-slots").innerHTML = '<div class="slot" data-team-uid="slow"></div>';
  save.team = ["slow"];
  draw();
  assert.equal(doc.querySelector(marker).dataset.teamUid,"slow");
  doc.getElementById("screen-team").classList.remove("active");
  draw();
  assert.equal(doc.querySelector(marker),null);
  stop();
});

test("현재 화면의 육성 패널은 측정·육성과 같은 입력과 우선 육성 상태를 유지한다", () => {
  const doc = createDocument(`<div id="current-sim-host"></div><div id="current-daycare-host" hidden></div>
    <div id="meter-daycare-host"><details id="daycare-xp"><input id="daycare-adventure-xp">
      <button type="button" aria-pressed="true">엘레이드</button></details></div>`);
  const popup = read("extension/popup.js");
  const start = popup.indexOf("function placeDaycarePanel(");
  const finish = popup.indexOf("function renderLegendHistory(",start);
  const context = vm.createContext({game:{daycareContext:"team"}, $: selector=>doc.querySelector(selector), refreshDaycareXp(){}});
  vm.runInContext(popup.slice(start,finish),context);
  const panel = doc.getElementById("daycare-xp");
  const input = doc.getElementById("daycare-adventure-xp");
  input.value = "1234";
  assert.equal(vm.runInContext('placeDaycarePanel("current")',context),true);
  assert.equal(panel.parentElement.id,"current-daycare-host");
  assert.equal(doc.getElementById("current-sim-host").hidden,true);
  vm.runInContext('placeDaycarePanel("meter")',context);
  assert.equal(panel.parentElement.id,"meter-daycare-host");
  assert.equal(input.value,"1234");
  assert.equal(panel.querySelector("button").getAttribute("aria-pressed"),"true");
  assert.equal(vm.runInContext('game.daycareContext = null; placeDaycarePanel("current")',context),false);
  assert.equal(doc.getElementById("current-sim-host").hidden,false);
});

test("입력 공란이면 800만을 적용하고 직접 입력한 XP로 Lv.5 개체의 배치가 달라진다", () => {
  const doc = createDocument('<input id="daycare-adventure-xp"><div id="daycare-xp-body"></div>');
  const panel = loadPanelContext(doc);
  const mon = (uid,id,level,fav) => ({uid,id,level,fav,shiny:true,rank:0,reg:"kalos",xp:0});
  const target = mon("small",475,5,true);
  panel.__save = kalosSave({team:[],mons:[],pension:{open:{slots:4},mons:[target,mon("adult",282,100,false)].map(mon=>({mon}))}});
  const render = () => vm.runInContext('daycarePriorityUids.add("small"); renderDaycareXp(daycareSnapshotFromSave(__save), {document})',panel);
  const plan = () => doc.getElementById("daycare-xp-plan").textContent;
  assert.equal(vm.runInContext('daycarePensionXpH(5,10,1)',panel),17280);
  render();
  assert.match(plan(), /모험팀 1\/6.*빈자리 · ✦ 엘레이드 Lv\.5 넣기/);
  assert.match(plan(), /모험 8,000,000/);
  doc.getElementById("daycare-adventure-xp").value="0.01";
  render();
  assert.match(plan(), /입소 변경 추천 없음/);
  assert.doesNotMatch(plan(), /엘레이드 Lv\.5 넣기/);
});

test("키우미집과 현재 모험팀이 모두 찼을 때도 가족 생산자와 육성 개체의 맞교대를 비교한다", () => {
  const panel = loadPanelContext(createDocument('<div id="daycare-xp-body"></div>'));
  const mon = (uid,id,level,fav=false) => ({uid,id,level,fav,shiny:true,rank:0,reg:"kalos",xp:0});
  const trainee = mon("small",475,5,true);
  const producer = mon("gardevoir",282,100);
  const team = [mon("lead",6,100), producer, mon("b",25,100),mon("c",130,100),mon("d",197,100),mon("e",248,100)];
  panel.__save = kalosSave({team:team.map(mon=>mon.uid), mons:team,
    pension:{open:{slots:4},mons:[trainee,mon("mega",74751,100),mon("alt",72821,100),mon("extra",133,100)].map(mon=>({mon}))}});
  const plan = vm.runInContext(`(() => {
    const snapshot = daycareSnapshotFromSave(__save);
    const priority = new Set(["small"]);
    const analysis = daycareAnalyze(snapshot,{priorityUids:priority});
    const result = daycareAdventurePlan(snapshot,analysis,priority,8_000_000);
    return {swap:result.changes.map(({mon,out})=>[out?.uid,mon.uid]), pension:result.pension.map(mon=>mon.uid),
      team:result.team.map(mon=>mon.uid), faster:result.eta.get("small") < result.passive.get("small")};
  })()`,panel);
  assert.deepEqual(JSON.parse(JSON.stringify(plan.swap)),[["gardevoir","small"]]);
  assert.deepEqual(Array.from(plan.pension),["gardevoir","mega","alt","extra"]);
  assert.deepEqual(Array.from(plan.team),["lead","small","b","c","d","e"]);
  assert.equal(plan.faster,true);
});

test("파트너는 처치 실측 유무와 레벨·랭크 차이에 관계없이 낮은 희귀도의 육성 후보를 먼저 추천한다", () => {
  ctx.__save = kalosSave({team: ["legend","rare"], buddy: {uid: "legend", ko: 0}, mons: [
    {uid:"legend", id:716, level:70, rank:5, fav:true, reg:"kalos"},
    {uid:"rare", id:445, level:65, rank:4, fav:true, reg:"kalos"},
  ]});
  for (const koPerHour of [null, 0, 600]) {
    ctx.__koPerHour = koPerHour;
    assert.equal(run("daycareTrainingPlan(daycareSnapshotFromSave(__save), {koPerHour: __koPerHour}).adventure.buddy.uid"), "rare");
  }
  assert.equal(run('daycareTrainingPlan(daycareSnapshotFromSave(__save), {priorities: ["legend"]}).adventure.buddy.uid'), "legend");
});

test("파트너는 처치 실측 없이도 PC 대기 개체를 후보로 보고 입소 개체는 제외한다", () => {
  const fillers = [445, 26, 94, 95, 130].map((id, i) => ({uid:`filler${i}`, id, level:100, rank:0, reg:"kalos"}));
  const rare = {uid:"rare", id:445, level:65, rank:0, fav:true, reg:"kalos"};
  ctx.__save = kalosSave({team: [...fillers.map(mon => mon.uid), "legend"], buddy: {uid: "legend", ko: 0}, mons: [
    {uid:"legend", id:716, level:70, rank:5, fav:true, reg:"kalos"}, rare, ...fillers,
  ]});
  assert.equal(run("daycareTrainingPlan(daycareSnapshotFromSave(__save)).adventure.buddy.uid"), "rare");
  const plan = run("daycareTrainingPlan(daycareSnapshotFromSave(__save), {koPerHour:600}).adventure");
  assert.equal(plan.buddy.uid, "rare");
  assert.ok(!plan.team.some(mon => mon.uid === "rare"), "같은 일반 개체가 선두에 있어 PC 대기 중에도 파트너 후보가 된다");
  // Pausing the PC candidate in the daycare should not produce an inactive partner.
  ctx.__save.pension = {mons: [{mon:rare, candy:0}], open:{slots:1}};
  ctx.__save.mons = ctx.__save.mons.filter(mon => mon.uid !== rare.uid);
  assert.equal(run(`(() => {
    const snapshot = daycareSnapshotFromSave(__save);
    const initial = daycareAnalyze(snapshot);
    const pending = {before:{team:snapshot.team,pension:[],buddy:"legend"},after:{team:snapshot.team,pension:["rare"],buddy:"rare"}};
    return daycareAdventurePlan(snapshot, initial, new Set(), 8_000_000, 600, pending).buddy.uid;
  })()`), "legend");
});

test("파트너 추천에 처치 수 측정 5분 안내가 표시된다", () => {
  const doc = createDocument('<div id="daycare-xp-body"></div>');
  const panel = loadPanelContext(doc);
  panel.__save = kalosSave();
  run("renderDaycareXp(daycareSnapshotFromSave(__save), {document})", panel);
  assert.match(doc.getElementById("daycare-xp-plan").textContent, /파트너.*측정 시작.*5분 이상.*측정 종료/);
  run("renderDaycareXp(daycareSnapshotFromSave(__save), {document, koPerHour:600})", panel);
  assert.doesNotMatch(doc.getElementById("daycare-xp-plan").textContent, /5분 이상/);
});

test("키우미집과 모험팀 맞교대 중에는 남은 이동만 유지한다", () => {
  const result = run(`(() => {
    const pending = {before:{team:["lead","a"], pension:["b"], buddy:null}, after:{team:["lead","b"], pension:["a"], buddy:"b"}};
    const byUid = new Map([["lead",{place:"team"}],["a",{place:"team"}],["b",{place:"pc"}]]);
    const partial = {team:["lead","a"],pension:[],buddy:null};
    return [
      daycareResumePlacement(partial, pending, byUid)?.after.pension[0],
      daycareResumePlacement(pending.before, pending, byUid),
      daycareResumePlacement(pending.after, pending, byUid),
      daycareResumePlacement({...partial, buddy:"unrelated"}, pending, byUid),
    ];
  })()`);
  assert.deepEqual(Array.from(result), ["a", null, null, null]);
});

test("팀 컴퓨터 포록 필터는 포록 상태별 테두리와 컴팩트 그리드를 갱신하고 끄면 원본을 복원한다", () => {
  const doc = createDocument(`<div id="screen-team" class="active">
    <div class="pc-sticky"><div class="pc-filters"><input id="pc-search"></div></div>
    <div id="pc-grid">
    <div class="pc-cell" data-uid="atk"></div><div class="pc-cell" data-uid="spa"></div>
    <div class="pc-cell" data-uid="other"></div><div class="pc-cell" data-uid="partial"></div>
    <div class="pc-cell" data-uid="untouched" hidden></div></div></div>`);
  const packed = (uid, taste) => [uid, 25, 10, 0, 0, null, null, {taste}];
  const save = {fmt:2, mz:{m:[
    packed("atk",{up:{atk:25}}), packed("spa",{up:{spa:25}}), packed("other",{up:{spe:25}}),
    packed("partial",{up:{spd:24.9}}), packed("untouched",{up:{atk:0}}),
  ]}};
  let tick, border = "xp", raw = JSON.stringify(save);
  const context = loadDaycare({document:doc, localStorage:{getItem:() => raw},
    setInterval:fn => {tick = fn; return 1;}, clearInterval(){}, getBorder:() => border});
  vm.runInContext(read("extension/pc-taste-filter.js"), context);
  const stop = run("watchPcTasteFilter(document, getBorder)", context);
  const get = uid => doc.querySelector(`[data-uid="${uid}"]`);
  for (const category of ["atk","spa","other","partial"]) assert.equal(get(category).getAttribute("data-pkc-taste"), category);
  assert.equal(get("untouched").hasAttribute("data-pkc-taste"), false);
  const filter = doc.querySelector(".pc-sticky > .pkc-taste-filter");
  const grid = doc.querySelector("#pc-grid");
  const wrap = doc.querySelector("[data-pkc-cg-pc-wrap]");
  assert.ok(filter, "필터는 게임의 고정 검색 영역에 붙는다");
  assert.equal(doc.querySelector(".pc-sticky").nextElementSibling, grid, "목록 앞에 독립 레이아웃 행을 추가하지 않는다");
  assert.equal(wrap.hidden, true);
  assert.equal(grid.hasAttribute("data-pkc-taste-compact-hidden"), false);
  border = "taste";
  tick();
  assert.equal(grid.hasAttribute("data-pkc-pc-taste-border"), true);
  border = "xp";
  tick();
  assert.equal(grid.hasAttribute("data-pkc-pc-taste-border"), false);
  const select = filter.querySelector("select");
  select.value = "spa";
  select.dispatchEvent({type:"change"});
  assert.equal(grid.hasAttribute("data-pkc-taste-compact-hidden"), true, "필터 중에는 원본 VGrid를 숨긴다");
  assert.equal(wrap.hidden, false);
  border = "taste";
  tick();
  assert.equal(wrap.hasAttribute("data-pkc-pc-taste-border"), true);
  border = "xp";
  tick();
  assert.deepEqual(doc.querySelectorAll("[data-pkc-cg-uid]").map(cell => cell.dataset.pkcCgUid), ["spa"]);
  assert.equal(get("atk").hasAttribute("hidden"), false, "원본 셀은 display:none으로 숨기지 않는다");
  assert.equal(get("spa").hasAttribute("data-pkc-taste-hidden"), false);
  select.value = "none";
  select.dispatchEvent({type:"change"});
  assert.deepEqual(doc.querySelectorAll("[data-pkc-cg-uid]").map(cell => cell.dataset.pkcCgUid), ["untouched"]);
  raw = "{";
  tick();
  assert.equal(grid.hasAttribute("data-pkc-taste-compact-hidden"), false);
  assert.equal(wrap.hidden, true);
  assert.equal(doc.querySelector("[data-pkc-cg-uid]"), null);
  border = "taste";
  tick();
  stop();
  assert.equal(grid.hasAttribute("data-pkc-pc-taste-border"), false);
  assert.equal(doc.querySelector(".pkc-taste-filter"), null);
  assert.equal(doc.querySelector("[data-pkc-taste]"), null);
  assert.equal(doc.querySelector("[data-pkc-cg-pc-wrap]"), null);
  assert.equal(get("untouched").hasAttribute("hidden"), true);
});
