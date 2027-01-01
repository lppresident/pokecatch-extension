// v0.6.401 (2026-12-31, BUILD facbf5cb7b) 키우미집 도우미 호환 테스트.
// - 메가진화 포켓몬은 도우미가 아니다: supportKey null, 도우미 후보·배치 효과 제외.
// - 비크티니(lift) +1은 호환되는 효과에만: 소원 가능·색다른 메타몽만 eggs 가능,
//   뮤(copy)·세레비(away)·비크티니(lift)·디안시(polish)는 불가. rank 없는 개체·미리보기(excluded) 규칙 포함.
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

function baseSave(overrides = {}) {
  return {
    adv: {unlocked: 100, badges: ["Forêt"]},
    items: {"exp-candy-big": 10, "rare-candy": 3}, money: 1000, team: [], buddy: {uid: null, ko: 0},
    stats: {hatched: 0},
    mons: [], pension: {mons: [], eggs: [], open: {slots: 2}, pts: 2500, supIn: 1},
    under: {slots: []},
    ...overrides,
  };
}

test("v0.6.401 메가진화는 도우미가 없다 — supportKey null·배치 슬롯 무효·도우미 후보 제외", () => {
  assert.equal(run("daycareSupportKey(531)"), "xp");
  assert.equal(run("daycareSupportKey(75311)"), null, "메가다부니(75311)는 기본종 531의 효과를 받지 않는다");
  assert.equal(run("daycareSupportKey(77191)"), null, "메가디안시(77191)도 도우미 효과 없음");
  assert.equal(run("DAYCARE_MEGA_IDS.size"), 50);
  assert.equal(run("daycareIsMega(70061) && daycareIsMega(75311) && daycareIsMega(77191)"), true);
  assert.equal(run("daycareIsMega(531) || daycareIsMega(494)"), false);

  ctx.__save = baseSave({
    mons: [
      {uid: "c1", id: 531, level: 10, xp: 0, shiny: false, rank: 5, fav: false, reg: "kalos"},
      {uid: "m1", id: 75311, level: 10, xp: 0, shiny: false, rank: 5, fav: false, reg: "kalos"},
    ],
    pension: {mons: [
      {mon: {uid: "hm", id: 75311, level: 10, xp: 0, shiny: false, rank: 5, fav: false, reg: "kalos"}, candy: 0, sup: 1},
    ], eggs: [], open: {slots: 2}, pts: 2500, supIn: 1},
  });
  const out = JSON.parse(run(`(() => {
    const a = daycareAnalyze(daycareSnapshotFromSave(__save, 1000), {});
    return JSON.stringify({
      usedSupport: a.usedSupport, helpers: a.helpers.map(h => h.uid), entries: a.support.entries.length,
      xpBase: a.support.xpBase, candidates: a.helperCandidates.map(c => [c.uid, c.key, c.grade]),
    });
  })()`));
  assert.equal(out.usedSupport, 0, "메가진화가 도우미 자리에 있어도 유효 도우미가 아니다");
  assert.deepEqual(out.helpers, []);
  assert.equal(out.entries, 0);
  assert.equal(out.xpBase, 0);
  assert.deepEqual(out.candidates, [["c1", "xp", 5]], "메가진화는 도우미 후보에서 빠진다");
});

test("v0.6.401 비크티니 +1: 호환 효과만 강화하고 랭크 0~V 기준으로 1을 더한다", () => {
  const out = JSON.parse(run(`(() => {
    const H = (uid, id, rank, shiny = false) => ({uid, id, rank, shiny, sup: true});
    const xp2 = H("a", 531, 2), xp5 = H("b", 531, 5), vic = H("v", 494, 0);
    const ditto = H("d", 132, 5), dittoShiny = H("ds", 132, 5, true), jirachi = H("j", 385, 0);
    const mew = H("m", 151, 5), celebi = H("c", 251, 5), diancie = H("k", 719, 5);
    const hatch = H("h", 113, 5), vic2 = H("v2", 494, 5);
    return JSON.stringify({
      xpLift: [daycareSupportLift(xp5, [xp5, vic]), daycareSupportGrade(xp5, [xp5, vic])],
      xp2Grade: [daycareSupportGrade(xp2, [xp2, vic]), daycareSupportValue("xp", daycareSupportGrade(xp2, [xp2, vic]), 531)],
      notPlaced: daycareSupportGrade(xp2, [vic]),
      preview: daycareSupportGrade(xp2, [vic], "slot-uid"),
      previewNull: daycareSupportGrade(xp2, [vic], null),
      previewVictiniExcluded: daycareSupportGrade(xp2, [vic], "v"),
      dittoNormal: daycareSupportGrade(ditto, [ditto, vic]),
      dittoShiny: [daycareSupportGrade(dittoShiny, [dittoShiny, vic]), daycareSupportValue("eggs", daycareSupportGrade(dittoShiny, [dittoShiny, vic]), 132)],
      wish: daycareSupportLift(jirachi, [jirachi, vic]),
      mew: daycareSupportGrade(mew, [mew, vic]),
      celebi: daycareSupportGrade(celebi, [celebi, vic]),
      diancie: daycareSupportGrade(diancie, [diancie, vic]),
      victini: daycareSupportGrade(vic2, [vic2, vic]),
      hatchGrade: daycareSupportGrade(hatch, [hatch, vic]),
    });
  })()`));
  assert.deepEqual(out.xpLift, [1, 6], "다부니 V + 비크티니 = VI");
  assert.deepEqual(out.xp2Grade, [3, 0.3], "랭크 II +1 = III → 경험치 +30% (v0.6.41)");
  assert.equal(out.notPlaced, 2, "배치되지 않은 개체는 excluded 없이는 +1 없음");
  assert.equal(out.preview, 3, "교체·미리보기(excluded)를 주면 후보도 +1");
  assert.equal(out.previewNull, 3, "게임 Fl(mon, null)은 빼는 개체 없는 미리보기");
  assert.equal(out.previewVictiniExcluded, 2, "내보낼 도우미가 비크티니 자신이면 +1 없음");
  assert.equal(out.dittoNormal, 5, "일반 메타몽(eggs)은 비크티니 불가");
  assert.deepEqual(out.dittoShiny, [6, 1.3], "색다른 메타몽만 비크티니로 VI");
  assert.equal(out.wish, 0, "v0.6.41: 지라치(385)는 도우미가 아니라 비크티니 +1 대상도 아니다");
  assert.equal(out.mew, 5, "뮤(copy)는 비크티니 불가");
  assert.equal(out.celebi, 5, "세레비(away)는 비크티니 불가");
  assert.equal(out.diancie, 5, "디안시(polish)는 비크티니 불가");
  assert.equal(out.victini, 5, "비크티니끼리는 +1 없음");
  assert.equal(out.hatchGrade, 6, "부화(hatch)는 비크티니 가능");
});

test("v0.6.401 도우미 요약: 비크티니 +1이 되는 효과만 값이 오르고 lift를 따로 낸다", () => {
  const helper = (uid, id, rank, shiny = false) => `{uid: "${uid}", id: ${id}, rank: ${rank}, shiny: ${shiny}, sup: true}`;
  const out = JSON.parse(run(`(() => {
    const xp = daycareSupportSummary([${helper("a", 531, 2)}, ${helper("v", 494, 0)}], {});
    const mew = daycareSupportSummary([${helper("m", 151, 5)}, ${helper("v", 494, 0)}], {});
    return JSON.stringify({
      xpBase: xp.xpBase,
      xpEntries: xp.entries.map(e => [e.key, e.grade, e.lift, e.value]),
      mewEntries: mew.entries.map(e => [e.key, e.grade, e.lift, e.value]),
    });
  })()`));
  assert.equal(out.xpBase, 0.3);
  assert.deepEqual(out.xpEntries, [["xp", 3, 1, 0.3], ["lift", 0, 0, 1]]);
  assert.deepEqual(out.mewEntries, [["lift", 0, 0, 1]], "뮤는 랭크 효과가 없는 비크티니를 복제하지 않는다");
});

test("v0.6.401 패널: 비크티니로 오른 랭크를 기본 랭크 +1로 보여 준다", () => {
  const doc = createDocument('<input id="daycare-adventure-xp"><div id="daycare-xp-body"></div>');
  const context = loadDaycare({document: doc});
  vm.runInContext(read("extension/daycare-xp-panel.js"), context, {filename: "daycare-xp-panel.js"});
  context.__save = baseSave({
    pension: {mons: [
      {mon: {uid: "h1", id: 531, level: 10, xp: 0, shiny: false, rank: 2, fav: false, reg: "kalos"}, candy: 0, sup: 1},
      {mon: {uid: "v1", id: 494, level: 10, xp: 0, shiny: false, rank: 0, fav: false, reg: "kalos"}, candy: 0, sup: 1},
    ], eggs: [], open: {slots: 2}, pts: 2500, supIn: 1},
  });
  const analysis = vm.runInContext("renderDaycareXp(daycareSnapshotFromSave(__save, 1000000), {document})", context);
  assert.ok(analysis);
  const support = doc.getElementById("daycare-xp-support").textContent;
  assert.match(support, /다부니 Lv\.10 · 경험치 증가 · 랭크 II \+1 \(비크티니\) = III — 맡긴 포켓몬 경험치 \+30%/);
  assert.match(support, /모두 \+30%/);
});
