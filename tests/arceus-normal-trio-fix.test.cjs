// 2027-01-02 아르세우스 3타입 회차(types: poison/normal/electric) 대응:
//  - normal 플레이트(493)의 심판의뭉치 키는 게임 La()와 같이 "judgment"(기본기)이다.
//    eliteRulesData.moves에는 "judgment-normal"이 없으므로 phases/rage/버스트 조회가
//    기본기 "judgment"를 찾도록 맞춘다(없으면 분노 버스트가 다른 타입 기술로 떨어지거나 사라진다).
//  - 세이브의 유효한 3타입과 DOM 배지 3개가 같은 타입 집합이면 세이브 순서·hpx를 유지해
//    레이드 패널을 읽든 세이브로 폴백하든 screen.trio/trioHpx(battleKey)가 흔들리지 않게 한다.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const ext = (name) => fs.readFileSync(path.join(root, "extension", name), "utf8");
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");

function workerContext() {
  const context = vm.createContext({console: {...console, error() {}, warn() {}}, structuredClone, setTimeout, clearTimeout,
    self: {postMessage() {}}});
  context.importScripts = (...files) => { for (const name of files) vm.runInContext(ext(name), context, {filename: name}); };
  vm.runInContext(ext("simulation-worker.js"), context, {filename: "simulation-worker.js"});
  return context;
}

test("Arceus normal plate trio: judgment key falls back to the base 'judgment' move", () => {
  const ctx = workerContext();
  const out = vm.runInContext(`(() => {
    const screen = {mode: "elite", worldBoss: true, target: 493, zone: 493, tier: 1, level: 100, size: 6,
      encounter: "zone", region: "sinnoh", trio: ["poison", "normal", "electric"], battleWeather: null};
    const threat = makeEliteThreat(screen);
    const normal = threat.phases.find((p) => p.type === "normal");
    return {
      hasJudgmentNormal: !!eliteRulesData.moves["judgment-normal"],
      hasJudgment: !!eliteRulesData.moves.judgment,
      normalKey: normal.judgment.key, normalMoveType: normal.judgment.type,
      normalResolved: !!eliteRulesData.moves[normal.judgment.key],
      rageKey: threat.rage.key, rageResolved: !!eliteRulesData.moves[threat.rage.key],
      rages: threat.rages.map((m) => m.key),
      allResolved: threat.rages.every((m) => !!eliteRulesData.moves[m.key]),
    };
  })()`, ctx);
  assert.equal(out.hasJudgmentNormal, false);
  assert.equal(out.hasJudgment, true);
  assert.equal(out.normalKey, "judgment");
  assert.equal(out.normalMoveType, "normal");
  assert.equal(out.normalResolved, true);
  assert.equal(out.rageKey, "judgment-poison");
  assert.equal(out.rageResolved, true);
  assert.ok(out.allResolved, JSON.stringify(out.rages));
  // normal이 trio 첫 타입이어도 rage/burst 키가 유효하다
  const first = vm.runInContext(`(() => {
    const screen = {mode: "elite", worldBoss: true, target: 493, zone: 493, tier: 1, level: 100, size: 6,
      encounter: "zone", region: "sinnoh", trio: ["normal", "poison", "electric"], battleWeather: null};
    const threat = makeEliteThreat(screen);
    return {rageKey: threat.rage.key, resolved: !!eliteRulesData.moves[threat.rage.key]};
  })()`, ctx);
  assert.equal(first.rageKey, "judgment");
  assert.equal(first.resolved, true);
});

test("Safari bundle embeds the normal-plate judgment fix", () => {
  assert.ok(safari.includes('const judgmentKey = (type) => type === "normal" ? "judgment" : "judgment-" + type;'));
  assert.ok(safari.includes('(unit.types[0] === "normal" ? eliteRulesData.moves.judgment : null) ?? burst'));
});

// ---- readArceusTrio (Safari-safe wrapper, same pattern as v0640-arceus-trio.test.cjs)
const SAVE_KEY = "gachamon-save-v1";
const pick = (s, start, end) => {
  const a = s.indexOf(start), b = s.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `missing slice ${start}`);
  return s.slice(a, b);
};
function rosterContext(store, query) {
  const document = {hidden: false, querySelector: (sel) => query?.(sel) ?? null, querySelectorAll: () => [], getElementById: () => null};
  const window = {addEventListener() {}, removeEventListener() {}, dispatchEvent() {}};
  const context = vm.createContext({console, JSON, Math, Date, Intl, Number, String, Array, Object, Set, Map, RegExp, Error,
    localStorage: {getItem: (key) => (Object.hasOwn(store, key) ? store[key] : null),
      setItem: (key, value) => { store[key] = String(value); }, removeItem: (key) => { delete store[key]; }},
    document, location: {origin: "https://pokecatch-online.app", href: "https://pokecatch-online.app/"},
    setTimeout, clearTimeout, performance: {now: () => Date.now()}, navigator: {},
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    URLSearchParams, window});
  const wrapper = pick(safari, "const {readGameRoster, readFarmMeterSnapshot} = ((document) => {", "})(gameDocument);")
    .replace("const {readGameRoster, readFarmMeterSnapshot} =", "this.rosterModule =") + "})(document);";
  vm.runInContext(wrapper + "\nthis.roster = this.rosterModule.readGameRoster;", context);
  return context;
}
const readRoster = (context) => context.roster({}, [], null, {}, null, false, null, {}, {}, false, false, null, false, false);
const parisToday = new Intl.DateTimeFormat("en-CA", {timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date());
function arceusSave(fight, adv = {}) {
  return {fmt: 2, mz: {m: [
    {uid: "a1", id: 49301, level: 100, rank: 5, shiny: 0},
    {uid: "p1", id: 25, level: 100, rank: 5, shiny: 0},
  ]}, team: ["a1"], eventTeams: {}, dex: {}, items: {}, link: null, mega: {},
  under: {day: parisToday, used: {}}, fl: {day: parisToday, raid: 0, used: {}, under: {}, steps: {}, fp: {}, copies: {}},
  adv, wb: fight ? {fight} : {}};
}
const wbRaid = (view) => ({querySelector: (sel) => (sel === ".wb-capv" ? view : null), querySelectorAll: () => []});
const badges = (types) => types.map((type) => ({classList: {contains: () => false}, dataset: {type}}));

test("readArceusTrio: a valid saved trio keeps its order/hpx even when the live badges list the same types in another order", () => {
  const now = Date.now();
  const fight = {first: 1, n: 9, fallAt: now - 3600e3, s2: now - 600e3, type: "poison",
    types: ["poison", "normal", "electric"], hpx: [1.337, 1.7, 1.074, 1.18]};
  const view = {querySelector: (sel) => (sel === "[data-wbz-elite]" ? {dataset: {wbzElite: "1"}} : null),
    querySelectorAll: (sel) => (sel === ".mp-chips .type" ? badges(["normal", "poison", "electric"]) : [])};
  const withPanel = readRoster(rosterContext({[SAVE_KEY]: JSON.stringify(arceusSave(fight))}, (sel) => (sel === "#screen-raid.active" ? wbRaid(view) : null)));
  // 같은 세이브로 엘리트 전투 화면(레이드 패널 없음)을 읽어도 같은 trio/trioHpx
  const saveOnly = readRoster(rosterContext({[SAVE_KEY]: JSON.stringify(arceusSave(fight, {zone: {id: 493, foe: 493, level: 100, elite: 1}, nodes: []}))},
    (sel) => (sel === "#screen-adventure.active" ? {} : null)));
  assert.deepEqual([...withPanel.screen.trio], ["poison", "normal", "electric"]);
  assert.deepEqual([...withPanel.screen.trioHpx], [1.337, 1.7, 1.074, 1.18]);
  assert.deepEqual([...saveOnly.screen.trio], ["poison", "normal", "electric"]);
  assert.deepEqual([...saveOnly.screen.trioHpx], [1.337, 1.7, 1.074, 1.18]);
});
