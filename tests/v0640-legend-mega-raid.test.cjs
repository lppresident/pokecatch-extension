// v0.6.40 전설 메가 레이드(매주 화요일 · 4포스터 선택제 · MEGA_RAID.PITY) 확장 안내 검증.
// 게임 번들 hs.MegaRaid / CONFIG.MEGA_RAID.PITY {FROM:250, STEP:.001} (build 4e68b45bee) 미러.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const source = read("extension/legend-mega-raid.js");

function fakeElement(tag) {
  return {tag, children: [], textContent: "", className: "", hidden: false,
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; }};
}
function loadModule({extra = {}} = {}) {
  const nodes = {
    "legend-mega-raid": fakeElement("details"),
    "legend-mega-raid-summary": fakeElement("summary"),
    "legend-mega-raid-content": fakeElement("div"),
  };
  const context = vm.createContext({
    document: {getElementById: id => nodes[id] ?? null, createElement: fakeElement},
    Intl, JSON, Math, Number, String, Object, Array, console, ...extra,
  });
  vm.runInContext(source, context, {filename: "legend-mega-raid.js"});
  const api = vm.runInContext(`({
    LEGEND_MEGA_RAID, legendMegaRaidWindow, legendMegaRaidWeekKey, legendMegaRaidPoster,
    legendMegaRaidPosterIndex, legendMegaRaidPosterIndexOfBoss, legendMegaRaidOdds,
    legendMegaRaidProgress, legendMegaRaidModel, legendMegaRaidPanel, legendMegaRaidRuleLine,
    legendMegaRaidDuration, legendMegaRaidKstLabel, readLegendMegaRaidState,
  })`, context);
  return {context, api, nodes};
}
const at = iso => Date.parse(iso);
const plain = value => JSON.parse(JSON.stringify(value));
const textOf = node => [node.textContent ?? "", ...(node.children ?? []).map(textOf)].join("\n");

test("v0.6.40 전설 메가 레이드: 8종이 4개 포스터 묶음으로 매주 화요일 순환한다 (2026-12-01이 1번)", () => {
  const {api} = loadModule();
  assert.deepEqual(plain(api.LEGEND_MEGA_RAID.POSTERS), [
    [71501, 71502], [77191], [73801, 73811], [73821, 73831, 73841],
  ]);
  assert.deepEqual(plain(api.LEGEND_MEGA_RAID.BOSSES), [71501, 71502, 73801, 73811, 73821, 73831, 73841, 77191]);
  const week = {
    "2026-11-24": [3, [73821, 73831, 73841]], // 12-01 이전은 이전 주기로 되돌아간다
    "2026-12-01": [0, [71501, 71502]],
    "2026-12-08": [1, [77191]],
    "2026-12-15": [2, [73801, 73811]],
    "2026-12-22": [3, [73821, 73831, 73841]],
    "2026-12-29": [0, [71501, 71502]],
    "2027-01-05": [1, [77191]],
    "2027-01-12": [2, [73801, 73811]],
    "2027-01-19": [3, [73821, 73831, 73841]],
    "2027-01-26": [0, [71501, 71502]],
  };
  for (const [date, [index, poster]] of Object.entries(week)) {
    assert.equal(api.legendMegaRaidPosterIndex(date), index, date);
    assert.deepEqual(plain(api.legendMegaRaidPoster(date)), poster, date);
  }
  for (const [boss, index] of [[71502, 0], [77191, 1], [73811, 2], [73841, 3]]) {
    assert.equal(api.legendMegaRaidPosterIndexOfBoss(boss), index);
  }
  // 2026-12-31(목) 10:00 KST의 주간 키는 그 주 화요일 12-29, 다음 레이드 주는 2027-01-05.
  assert.equal(api.legendMegaRaidWeekKey(at("2026-12-31T10:00:00+09:00")), "2026-12-29");
  assert.equal(api.legendMegaRaidWindow(at("2026-12-31T10:00:00+09:00")).nextWeek, "2027-01-05");
});

test("v0.6.40 전설 메가 레이드: 파리 자정 기준 화요일 하루 = 겨울 화 08:00 ~ 수 08:00 KST", () => {
  const {api} = loadModule();
  const before = api.legendMegaRaidWindow(at("2026-12-29T07:59:59+09:00"));
  assert.equal(before.open, false);
  assert.equal(before.nextOpensAt, at("2026-12-29T08:00:00+09:00"));
  assert.equal(before.nextWeek, "2026-12-29");

  const opened = api.legendMegaRaidWindow(at("2026-12-29T08:00:00+09:00"));
  assert.equal(opened.open, true);
  assert.equal(opened.week, "2026-12-29");
  assert.equal(opened.opensAt, at("2026-12-29T08:00:00+09:00"));
  assert.equal(opened.closesAt, at("2026-12-30T08:00:00+09:00"));

  const lastMinute = api.legendMegaRaidWindow(at("2026-12-30T07:59:59+09:00"));
  assert.equal(lastMinute.open, true);
  assert.equal(lastMinute.closesAt, at("2026-12-30T08:00:00+09:00"));

  const closed = api.legendMegaRaidWindow(at("2026-12-30T08:00:00+09:00"));
  assert.equal(closed.open, false);
  assert.equal(closed.nextOpensAt, at("2027-01-05T08:00:00+09:00"));
  assert.equal(closed.nextWeek, "2027-01-05");
  assert.equal(api.legendMegaRaidWindow(at("2026-12-31T10:00:00+09:00")).nextOpensAt, at("2027-01-05T08:00:00+09:00"));
});

test("v0.6.40 전설 메가 레이드: 프랑스 서머타임(CEST)에는 화 07:00 ~ 수 07:00 KST", () => {
  const {api} = loadModule();
  const before = api.legendMegaRaidWindow(at("2027-06-01T06:59:59+09:00"));
  assert.equal(before.open, false);
  assert.equal(before.nextOpensAt, at("2027-06-01T07:00:00+09:00"));
  const opened = api.legendMegaRaidWindow(at("2027-06-01T07:00:00+09:00"));
  assert.equal(opened.open, true);
  assert.equal(opened.closesAt, at("2027-06-02T07:00:00+09:00"));
  assert.equal(api.legendMegaRaidWindow(at("2027-06-02T06:59:59+09:00")).open, true);
  assert.equal(api.legendMegaRaidWindow(at("2027-06-02T07:00:00+09:00")).open, false);
});

test("v0.6.40 PITY: 기본 1%, 250회 놓친 뒤부터 볼마다 +0.1%p, 늦어도 1240번째 볼 100%", () => {
  const {api} = loadModule();
  assert.deepEqual(plain(api.LEGEND_MEGA_RAID.PITY), {BASE: 0.01, FROM: 250, STEP: 0.001});
  const base = api.legendMegaRaidOdds(0);
  assert.equal(base.chance, 0.01);
  assert.equal(base.boosted, false);
  assert.equal(base.guaranteedBall, 1240);
  assert.equal(base.untilBoost, 250);
  assert.equal(api.legendMegaRaidOdds(249).chance, 0.01);
  assert.equal(api.legendMegaRaidOdds(249).boosted, false);
  assert.ok(Math.abs(api.legendMegaRaidOdds(250).chance - 0.011) < 1e-12);
  assert.equal(api.legendMegaRaidOdds(250).boosted, true);
  assert.ok(Math.abs(api.legendMegaRaidOdds(251).chance - 0.012) < 1e-12);
  assert.ok(Math.abs(api.legendMegaRaidOdds(1238).chance - 0.999) < 1e-9);
  assert.equal(api.legendMegaRaidOdds(1238).guaranteed, false);
  assert.equal(api.legendMegaRaidOdds(1239).chance, 1);
  assert.equal(api.legendMegaRaidOdds(1239).guaranteed, true);
  assert.equal(api.legendMegaRaidOdds(5000).chance, 1); // 상한 100%
  // 색이 다른 포획도 같은 식(cx.tries)을 따로 쓴다.
  const p = api.legendMegaRaidProgress({mc: {tries: 250}, cx: {tries: 300}});
  assert.ok(Math.abs(p.normal.chance - 0.011) < 1e-12);
  assert.ok(Math.abs(p.shiny.chance - 0.061) < 1e-12);
});

test("v0.6.40 전설 메가 레이드 순서: 일반 포획(7) → 엘리트 I~V → 색이 다른 포획(6) → 완료, 보스별 S.elite[id] 저장", () => {
  const {api} = loadModule();
  const empty = api.legendMegaRaidProgress(null);
  assert.equal(empty.nextStep, 7);
  assert.equal(empty.capDone, false);
  assert.equal(empty.done, false);

  // 일반 포획 전에는 티어를 기록해도 다음 단계는 여전히 일반 포획이다.
  assert.equal(api.legendMegaRaidProgress({best: 2}).nextStep, 7);
  // mc.caught(시각)·got[1]="capture"(예전 저장) 둘 다 일반 포획 완료로 본다.
  assert.equal(api.legendMegaRaidProgress({mc: {caught: 1730000000000}}).capDone, true);
  assert.equal(api.legendMegaRaidProgress({mc: {caught: 1}, best: 2}).nextStep, 3);
  assert.equal(api.legendMegaRaidProgress({gotCapture: true, best: 5}).nextStep, 6);
  // 색이 다른 포획은 V단계 + 일반 포획 뒤에만 열린다.
  assert.equal(api.legendMegaRaidProgress({mc: {caught: 1}, best: 4}).chromaStage, 0);
  const shiny = api.legendMegaRaidProgress({mc: {caught: 1}, best: 5});
  assert.equal(shiny.chromaStage, 2);
  assert.equal(shiny.nextStep, 6);
  const done = api.legendMegaRaidProgress({mc: {caught: 1}, best: 5, cx: {tries: 12, caught: 1}});
  assert.equal(done.chromaStage, 3);
  assert.equal(done.nextStep, 0);
  assert.equal(done.done, true);
  // r.t(예전 저장)도 최고 티어로 읽는다.
  assert.equal(api.legendMegaRaidProgress({mc: {caught: 1}, r: {t: 4}}).nextStep, 5);
});

test("v0.6.40 주간 선택제: 열림=이번 주 pick → 화면 → 로컬 순환, 닫힘=다음 주 megaNext → 화면 → 로컬 순환", () => {
  const {api} = loadModule();
  const open = at("2026-12-29T10:00:00+09:00");
  const closed = at("2026-12-31T10:00:00+09:00");
  // 열림: 이번 주 pick이 속한 포스터가 서버가 고른 묶음.
  const picked = api.legendMegaRaidModel({pick: {week: "2026-12-29", id: 71502}, elite: {}}, open);
  assert.equal(picked.open, true);
  assert.equal(picked.posterSource, "pick");
  assert.deepEqual(Array.from(picked.poster), [71501, 71502]);
  // 지난 주 pick은 무시한다.
  const stalePick = api.legendMegaRaidModel({pick: {week: "2026-12-22", id: 73841}, elite: {}}, open);
  assert.equal(stalePick.posterSource, "rotation");
  // 닫힘: dayfile.megaNext(서버가 알려 준 다음 주 보스)가 다음 주 포스터를 정한다.
  const next = api.legendMegaRaidModel({megaNext: {week: "2027-01-05", boss: 77191}, pick: {week: "2026-12-29", id: 71501}, elite: {}}, closed);
  assert.equal(next.open, false);
  assert.equal(next.week, "2027-01-05");
  assert.equal(next.posterSource, "megaNext");
  assert.deepEqual(Array.from(next.poster), [77191]);
  // 게임 화면의 선택 탭들([data-mr-see])이 포스터 묶음과 같으면 그것을 쓴다.
  const shown = api.legendMegaRaidModel({shown: {boss: 73811, bosses: [73811, 73801]}, elite: {}}, closed);
  assert.equal(shown.posterSource, "shown");
  assert.deepEqual(Array.from(shown.poster), [73801, 73811]);
  // 아무 근거도 없으면 로컬 순환(닫힘 → 다음 화요일 2027-01-05 → 메가디안시).
  const fallback = api.legendMegaRaidModel({elite: {}}, closed);
  assert.equal(fallback.posterSource, "rotation");
  assert.deepEqual(Array.from(fallback.poster), [77191]);
  assert.equal(fallback.bosses[0].nextStep, 7);
  // 8종 모두 byId로 확률을 계산해 다른 포스터 보스의 현재 화면에서도 규칙 줄을 만든다.
  assert.equal(Object.keys(fallback.byId).length, 8);
  assert.equal(fallback.cycle.filter(group => group.current).length, 1);
  assert.equal(fallback.cycle[1].current, true);
});

test("v0.6.40 게임 탭 판독: S.elite 시도 횟수·pick·dayfile.megaNext·.mr-card 선택 탭을 읽는다", () => {
  const save = {
    elite: {
      71501: {mc: {tries: 250, caught: false}, cx: {tries: 12}, r: {t: 2}, got: {1: "gem", 2: "gem"}},
      73821: {mc: {caught: 1700000000000}, t: 5, got: {1: "capture"}},
      99999: {mc: {tries: 999}},
    },
    megaRaid: {pick: {w: "2026-12-29", id: 71502}},
  };
  const dayfile = {v: 1, day: "2026-12-31", megaNext: {week: "2027-01-05", boss: 77191}};
  const tabNode = dataset => ({dataset});
  const card = {
    querySelector(selector) {
      return selector === "[data-mr-go], [data-mr-team]" ? tabNode({mrGo: "77191", mrTier: "7"}) : null;
    },
    querySelectorAll(selector) {
      return selector === "[data-mr-see]" ? [tabNode({mrSee: "77191"}), tabNode({mrSee: "71501"}), tabNode({mrSee: "1"})] : [];
    },
  };
  const context = vm.createContext({
    location: {origin: "https://pokecatch-online.app"},
    localStorage: {getItem: key => ({"gachamon-save-v1": JSON.stringify(save), "pokecatch.dayfile": JSON.stringify(dayfile)}[key] ?? null)},
    document: {querySelector: selector => selector === "#screen-raid.active .mr-card" ? card : null,
      getElementById: () => null, createElement: () => fakeElement("div")},
    Intl, JSON, Math, Number, String, Object, Array, console,
  });
  vm.runInContext(source, context, {filename: "legend-mega-raid.js"});
  const out = vm.runInContext("readLegendMegaRaidState()", context);
  assert.deepEqual(Object.keys(out.elite).sort(), ["71501", "73821"]);
  assert.deepEqual(JSON.parse(JSON.stringify(out.elite["71501"])), {
    mc: {tries: 250, caught: false}, cx: {tries: 12, caught: false}, best: 2, gotCapture: false, got: [1, 2],
  });
  assert.deepEqual(JSON.parse(JSON.stringify(out.elite["73821"])), {
    mc: {tries: 0, caught: true}, cx: null, best: 5, gotCapture: true, got: [1],
  });
  assert.deepEqual(JSON.parse(JSON.stringify(out.pick)), {week: "2026-12-29", id: 71502});
  assert.deepEqual(JSON.parse(JSON.stringify(out.megaNext)), {week: "2027-01-05", boss: 77191});
  // 8종이 아닌 탭(1번)은 버리고, data-mr-see가 있으면 그 목록을 쓴다.
  assert.deepEqual(JSON.parse(JSON.stringify(out.shown)), {boss: 77191, bosses: [77191, 71501]});

  // 다른 사이트에서는 null.
  const other = vm.createContext({location: {origin: "https://example.com"},
    document: {getElementById: () => null, createElement: () => fakeElement("div")}});
  vm.runInContext(source, other, {filename: "legend-mega-raid.js"});
  assert.equal(vm.runInContext("readLegendMegaRaidState()", other), null);
});

test("v0.6.40 안내 패널: 기간·포스터·보스별 PITY 확률·보상·진행 저장을 그리고 현재 화면 규칙 줄에 반영한다", () => {
  const {context, api, nodes} = loadModule({
    extra: {gameData: {dex: {"71501": {name: "메가뮤츠X"}, "71502": {name: "메가뮤츠Y"}}}},
  });
  const readState = {elite: {"71501": {mc: {tries: 250, caught: false}, cx: {tries: 12}, best: 2}},
    pick: {week: "2026-12-29", id: 71502}, megaNext: null, shown: null};
  // 열림(2026-12-29 화 10:00 KST) 상태를 고정하기 위해 모듈의 Date.now만 바꿔 끼운다.
  const RealDate = Date;
  context.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [at("2026-12-29T10:00:00+09:00")])); }
    static now() { return at("2026-12-29T10:00:00+09:00"); }
  };
  const model = api.legendMegaRaidPanel.render(readState);
  assert.equal(model.open, true);
  assert.equal(nodes["legend-mega-raid"].hidden, false);
  assert.match(nodes["legend-mega-raid-summary"].textContent, /전설 메가 레이드 · 열림 · 이번 주 메가뮤츠X·메가뮤츠Y/);
  const text = textOf(nodes["legend-mega-raid-content"]);
  assert.match(text, /지금 열림 · 12월 30일 \(수\) 08:00 KST까지/);
  assert.match(text, /파리 자정 기준\(겨울 08:00 ~ 수 08:00 KST, 서머타임 07:00 ~ 07:00 KST\)/);
  assert.match(text, /일반 포획 1\.1%↑ \(시도 250회\)/);
  assert.match(text, /색이 다른 포획 1% \(시도 12회\)/);
  assert.match(text, /250회 놓친 뒤부터 볼마다 \+0\.1%p \(251번째 볼 1\.1% → 늦어도 1240번째 볼 100%\)/);
  assert.match(text, /주간 초기화 없음/);
  assert.match(text, /I 지존의 주얼 · II 지존의 주얼 · III 프레임 · IV 지존의 주얼 · V 지존의 주얼/);
  assert.match(text, /메가뮤츠X·메가뮤츠Y\n ← 이번 순서/);
  assert.match(text, /메가디안시\n\n메가라티아스·메가라티오스/);

  // 현재 화면 규칙 줄 — 포획 화면(일반/색이 다른 각각)과 엘리트 단계.
  assert.equal(api.legendMegaRaidRuleLine({target: 71501, chroma: null}, "capture"),
    "승리당 볼 1개 · 일반 1.1%↑ (시도 250회) · 색이 다른 1% (시도 12회) · 250회부터 +0.1%p");
  assert.equal(api.legendMegaRaidRuleLine({target: 71501, tier: 3}, "elite"),
    "전설 메가 레이드 엘리트 III · 단계 보상 1회 · 다음: 일반 포획");
  assert.equal(api.legendMegaRaidRuleLine({target: 71502, tier: 1}, "elite"),
    "전설 메가 레이드 엘리트 I · 단계 보상 1회 · 다음: 일반 포획");
  // 데이터가 없으면 기본 문구(1% + 250회부터 +0.1%p)를 보여 준다.
  api.legendMegaRaidPanel.render(null);
  assert.equal(nodes["legend-mega-raid"].hidden, true);
  assert.equal(api.legendMegaRaidRuleLine({target: 71501}, "capture"),
    "승리당 볼 1개 · 포획 확률 1% · 250회부터 볼마다 +0.1%p (일반·색이 다른 각각)");
  assert.equal(api.legendMegaRaidDuration(4 * 864e5 + 3 * 36e5), "4일 3시간");
  assert.equal(api.legendMegaRaidDuration(2 * 36e5 + 5 * 6e4), "2시간 5분");
  assert.equal(api.legendMegaRaidKstLabel(at("2027-01-05T08:00:00+09:00")), "1월 5일 (화) 08:00");
});

test("확장 연결: popup.html이 legend-mega-raid.js를 mega-rotation 다음·popup.js 앞에 싣고 패널 자리를 둔다", () => {
  const html = read("extension/popup.html");
  const popup = read("extension/popup.js");
  const css = read("extension/popup.css");
  const scriptTag = html.indexOf('<script src="legend-mega-raid.js" defer></script>');
  assert.ok(scriptTag > html.indexOf('<script src="mega-rotation.js" defer></script>'));
  assert.ok(scriptTag < html.indexOf('<script src="popup.js" defer></script>'));
  assert.ok(!html.includes('<details id="legend-mega-raid" hidden>'));
  assert.ok(!html.includes('<summary id="legend-mega-raid-summary">전설 메가 레이드</summary>'));
  assert.ok(!html.includes('<div id="legend-mega-raid-content"></div>'));
  assert.ok(!css.includes("#legend-mega-raid {"));
  // renderEventRules의 전설 메가 레이드 줄이 모듈 계산으로 바뀌었다.
  assert.ok(popup.includes('mode === "capture" && screen?.legendaryMega ? legendMegaRaidRuleLine(screen, mode) :'));
  assert.ok(popup.includes('mode === "elite" && screen?.legendaryMega ? legendMegaRaidRuleLine(screen, mode) :'));
  assert.ok(!popup.includes('screen?.legendaryMega ? "승리당 볼 1개 · 포획 확률 1%"'));
  // readGame에서 저장 기록을 판독하고, 연결이 끊기면 패널을 비운다.
  assert.ok(popup.includes("await legendMegaRaidPanel.refresh(tab);"));
  assert.ok(popup.includes("legendMegaRaidPanel.render(null);"));
  // mega-rotation.js(지도 메가스톤 순회)는 전설 메가 레이드와 별개라 건드리지 않았다.
  assert.ok(!read("extension/mega-rotation.js").includes("MEGA_RAID"));
  // Safari 폴리필(func(...args))은 args가 없으면 throw한다 — 반드시 args: []로 호출한다.
  assert.ok(source.includes("func: readLegendMegaRaidState, args: []"));
});

test("v0.6.40 판독 호출: refresh(tab)가 게임 탭에서 읽어 패널을 그리고, 실패하면 숨긴다", async () => {
  const save = {elite: {"71501": {mc: {tries: 250}, cx: {tries: 3}, r: {t: 1}}}, megaRaid: {pick: {w: "2026-12-29", id: 71501}}};
  let fail = false;
  const FixedDate = class extends Date {
    constructor(...args) { super(...(args.length ? args : [at("2026-12-29T10:00:00+09:00")])); }
    static now() { return at("2026-12-29T10:00:00+09:00"); }
  };
  const context = vm.createContext({
    document: {getElementById: id => nodes[id] ?? null, createElement: fakeElement, querySelector: () => null},
    location: {origin: "https://pokecatch-online.app"},
    localStorage: {getItem: key => key === "gachamon-save-v1" ? JSON.stringify(save) : null},
    chrome: {scripting: {executeScript: async ({func, args}) => {
      if (fail) throw new Error("tab closed");
      return [{result: func(...args)}];
    }}},
    Date: FixedDate, Intl, JSON, Math, Number, String, Object, Array, console,
  });
  const nodes = {
    "legend-mega-raid": fakeElement("details"),
    "legend-mega-raid-summary": fakeElement("summary"),
    "legend-mega-raid-content": fakeElement("div"),
  };
  vm.runInContext(source, context, {filename: "legend-mega-raid.js"});
  const panel = vm.runInContext("legendMegaRaidPanel", context);
  const model = await panel.refresh({id: 1});
  assert.ok(model && model.open);
  assert.equal(nodes["legend-mega-raid"].hidden, false);
  assert.match(nodes["legend-mega-raid-summary"].textContent, /이번 주 메가뮤츠X·메가뮤츠Y/);
  assert.equal(model.bosses[0].normal.tries, 250);
  assert.equal(model.bosses[0].shiny.tries, 3);
  assert.equal(model.bosses[0].nextStep, 7);
  fail = true;
  assert.equal(await panel.refresh({id: 1}), null);
  assert.equal(nodes["legend-mega-raid"].hidden, true);
});

test("Safari 유저스크립트: 새 모듈·마크업·CSS·popup 변경을 모두 싣는다", () => {
  const safari = read("downloads/pokecatch-guide-safari.user.js");
  const popup = read("extension/popup.js");
  assert.ok(safari.includes(source), "Safari userscript must embed extension/legend-mega-raid.js");
  assert.equal(safari.split("const legendMegaRaidPanel = (() => {").length - 1, 1);
  assert.ok(!safari.includes('id=\\"legend-mega-raid\\" hidden>'));
  assert.ok(safari.includes("legend-mega-raid-summary"));
  assert.ok(!safari.includes("#legend-mega-raid {\\n"));
  assert.ok(safari.includes('mode === "capture" && screen?.legendaryMega ? legendMegaRaidRuleLine(screen, mode) :'));
  assert.ok(safari.includes('mode === "elite" && screen?.legendaryMega ? legendMegaRaidRuleLine(screen, mode) :'));
  assert.ok(!safari.includes('screen?.legendaryMega ? "승리당 볼 1개 · 포획 확률 1%"'));
  assert.ok(safari.includes("await legendMegaRaidPanel.refresh(tab);"));
  assert.ok(safari.includes("legendMegaRaidPanel.render(null);"));
  // 모듈은 Safari 안에서도 popup 본문(renderEventRules)보다 먼저 정의된다.
  assert.ok(safari.indexOf("const legendMegaRaidPanel = (() => {") < safari.indexOf("function renderEventRules()"));
  // 버전은 v0.5.20 그대로(범프 없음).
  assert.match(safari, /^\/\/ @version\s+0\.5\.38\s*$/m);
  assert.ok(popup.includes("legendMegaRaidRuleLine(screen, mode)"));
});
