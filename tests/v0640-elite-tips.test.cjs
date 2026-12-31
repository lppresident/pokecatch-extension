// v0.6.40: 엘리트·전설 메가 레이드 '게임 추천 12마리' (ELITE_TIPS 81키 + MEGA_ZONES tips 8키) 반영 검증.
// 값은 새 번들 new.js(build 4e68b45bee)의 `le={...}`(LegendZones.ELITE_TIPS)와 MEGA_ZONES[].tips에서
// 그대로 옮겼다(추출 대조: 키 81 일치·값 차이 0, 메가 8종 tips 12마리 8/8 일치).
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const crypto = require("node:crypto");
const {createDocument} = require("./helpers/mini-dom.cjs");
const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const tipsSrc = read("extension/elite-tips-data.js");
const gameSrc = read("extension/game-data.js");
const simDataSrc = read("extension/simulation-data.js");
const popupHtml = read("extension/popup.html");
const fixedSrc = read("extension/fixed-simulator.js");
const safari = read("downloads/pokecatch-guide-safari.user.js");

function load(sources, extra = {}) {
  const context = vm.createContext({console, JSON, Math, Number, String, Array, Object, Set, Map, ...extra});
  for (const [name, source] of sources) vm.runInContext(source, context, {filename: name});
  return context;
}

const ctx = load([["game-data.js", gameSrc], ["simulation-data.js", simDataSrc], ["elite-tips-data.js", tipsSrc]]);
const data = vm.runInContext("eliteTipsData", ctx);
const dex = vm.runInContext("gameData.dex", ctx);

const megaIds = ["71501", "71502", "73801", "73811", "73821", "73831", "73841", "77191"];
const golden150 = [589, 72001, 442, 687, 72821, 103, 73021, 242, 437, 435, 55501, 124];
const golden151 = [589, 442, 71301, 687, 623, 103, 48701, 487, 720, 49313, 73021, 72001];
const golden493 = [250, 72141, 475, 589, 448, 89, 143, 376, 709, 534, 560, 643];
const goldenMega71501 = [72821, 442, 103, 249, 55501, 518, 97, 579, 302, 720, 250, 623];
// 옛 ELITE_TIPS(v0.6.354) — 새 목록과 겹치지 않아야 한다.
const old150 = [248, 369, 306, 250, 244, 409, 526, 437, 476, 141, 376, 462, 555];

test("elite-tips-data: ELITE_TIPS 81키 + 메가 8키, 전부 12마리·중복 없음·실재 도감 id, v0.6.40 엘리트 89키와 같은 집합", () => {
  const eliteKeys = Object.keys(data.elite).sort();
  const megaKeys = Object.keys(data.mega).sort();
  assert.equal(eliteKeys.length, 81);
  assert.deepEqual(megaKeys, megaIds.slice().sort());
  assert.equal(new Set(eliteKeys).size, 81);
  // 메가 8종은 ELITE_TIPS에서 빠지고 MEGA_ZONES[].tips에만 있다 → 둘 합치면 v0.6.40 ELITE_ADJ 89키와 같다.
  const added = ["151", "493", ...Array.from({length: 17}, (_, i) => String(49301 + i))];
  for (const id of added) assert.ok(data.elite[id] || data.mega[id], `${id} 포함`);
  assert.equal(new Set([...eliteKeys, ...megaKeys]).size, 89);
  for (const id of megaIds) assert.equal(data.elite[id], undefined);
  assert.ok(data.elite["151"], "151 뮤(신규 엘리트) 포함");
  for (const [key, list] of [...Object.entries(data.elite), ...Object.entries(data.mega)]) {
    assert.ok(Array.isArray(list) && list.length === 12, `${key}: 12마리`);
    assert.equal(new Set(list).size, 12, `${key}: 중복 없음`);
    for (const species of list) assert.ok(dex[species], `${key}: 도감에 없는 id ${species}`);
  }
  assert.deepEqual(Array.from(data.elite["150"]), golden150);
  assert.deepEqual(Array.from(data.elite["151"]), golden151);
  assert.deepEqual(Array.from(data.elite["493"]), golden493);
  assert.deepEqual(Array.from(data.mega["71501"]), goldenMega71501);
  assert.notDeepEqual(Array.from(data.elite["150"]), old150);
  assert.equal(JSON.stringify(data).includes(JSON.stringify(old150)), false, "옛 목록이 남아 있지 않다");
  const digest = crypto.createHash("sha256").update(JSON.stringify(data)).digest("hex");
  assert.equal(digest, "c9dbaf027c211efe5ef23099af342bc0d31b62ed0442e2457610b1fc99dddf65", "번들 추출값 고정");
});

test("elite-tips-data: eliteTipsFor는 엘리트·메가 보스를 모두 찾고 eliteTipNames는 도감 이름으로 바꾼다", () => {
  const ctx2 = load([["game-data.js", gameSrc], ["elite-tips-data.js", tipsSrc]]);
  const ids = vm.runInContext("eliteTipsFor(150)", ctx2);
  assert.deepEqual([...ids], golden150);
  assert.deepEqual([...vm.runInContext('eliteTipsFor("71501")', ctx2)], goldenMega71501);
  assert.deepEqual([...vm.runInContext("eliteTipsFor(71502)", ctx2)], [...data.mega["71502"]]);
  assert.equal(vm.runInContext("eliteTipsFor(999999)", ctx2).length, 0);
  const names = vm.runInContext("eliteTipNames(150)", ctx2);
  assert.equal(names.length, 12);
  assert.equal(names[0], dex[589].name);
  assert.equal(names[11], dex[124].name);
});

test("popup.html: elite-tips-data.js는 elite-data.js 뒤, fixed-simulator.js 앞에 로드한다", () => {
  const iTips = popupHtml.indexOf('<script src="elite-tips-data.js" defer></script>');
  const iElite = popupHtml.indexOf('<script src="elite-data.js" defer></script>');
  const iFixed = popupHtml.indexOf('<script src="fixed-simulator.js" defer></script>');
  assert.ok(iElite > 0 && iTips > iElite && iFixed > iTips);
  assert.equal((popupHtml.match(/id="boss-game-tips"/g) ?? []).length, 0, "보스 분석 문구는 JS가 만든다");
});

test("Safari 유저스크립트: elite-tips-data.js 본문과 수정된 fixed-simulator.js가 내장돼 있다", () => {
  const bundle = tipsSrc.replace(/^"use strict";\n\n/, "").trim();
  assert.ok(safari.includes(bundle));
  assert.ok(safari.includes(fixedSrc.replace(/^"use strict";\n\n/, "").trim()));
  assert.ok(safari.indexOf("const eliteTipsData = ") < safari.indexOf("// v0.5.0: independent 보스 분석 tab state"));
});

test("보스 분석 탭: 선택한 엘리트·메가 보스의 게임 추천 12마리를 이름으로 보여주고 리그에서는 숨긴다", () => {
  const html = popupHtml.slice(popupHtml.indexOf('<section id="fixed-simulator"'),
    popupHtml.indexOf("</section>", popupHtml.indexOf('<section id="fixed-simulator"')) + 10);
  const doc = createDocument(html);
  const simSettings = {bossAnalysis: {kind: "elite", target: 150, stage: 5, region: "kanto", tier: 5}};
  const context = vm.createContext({
    document: doc, simSettings, saveSimSettings: patch => Object.assign(simSettings, patch),
    eliteData: {zones: {150: {region: "kanto"}, 151: {region: "johto"}, 71501: {region: "kalos"}, 493: {region: "sinnoh"}}},
    simulationData: {knobs: {150: {}, 151: {}}}, currentGuideTab: () => "boss",
  });
  vm.runInContext(gameSrc, context, {filename: "game-data.js"});
  vm.runInContext(tipsSrc, context, {filename: "elite-tips-data.js"});
  vm.runInContext(fixedSrc + "\nbindFixedSimulator();", context, {filename: "fixed-simulator.js"});
  const line = doc.getElementById("boss-game-tips");
  assert.ok(line, "보스 분석에 게임 추천 줄이 생긴다");
  assert.equal(line.hidden, false);
  assert.equal(line.textContent, "게임 추천 12마리: " + golden150.map(id => dex[id].name).join(", "));
  assert.ok(line.textContent.includes(dex[589].name));

  vm.runInContext('chooseBoss(71501, "elite")', context);
  assert.equal(line.hidden, false);
  assert.equal(line.textContent, "게임 추천 12마리: " + goldenMega71501.map(id => dex[id].name).join(", "));

  vm.runInContext('chooseBoss(493, "capture")', context);
  assert.equal(line.hidden, false);
  assert.equal(line.textContent, "게임 추천 12마리: " + golden493.map(id => dex[id].name).join(", "));

  vm.runInContext('updateBossAnalysis({kind: "elite-league"})', context);
  assert.equal(line.hidden, true);
  assert.equal(line.textContent, "");
  assert.ok(fixedSrc.includes("typeof eliteTipNames === \"function\""), "데이터 없이 로드하는 기존 테스트에서도 안전");
});
