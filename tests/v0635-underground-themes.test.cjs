const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");

// Game v0.6.35 (build 4683d5b759, app.443c0fff1a.js): six new UNDERGROUND themes, every type in
// two themes, WALL_MS 45 s -> 30 s, WALL_FROM shortcuts, WALL_DEEP 5 s from floor 250 and
// WORLD_TRADE.SHINY_MYST.POP 1/3-2/3 tiers -> 2/3 threshold.
function loadConst(src, pattern, name) {
  const match = src.match(pattern);
  assert.ok(match, "not found: " + name);
  const context = vm.createContext({});
  vm.runInContext("globalThis.value = " + match[1], context);
  return JSON.parse(JSON.stringify(context.value));
}
const recommendSrc = fs.readFileSync(path.join(root, "extension/recommend.js"), "utf8");
const themesCtx = vm.createContext({});
vm.runInContext(recommendSrc.slice(0, recommendSrc.indexOf("// Keep at least one theme")) + "\nglobalThis.themes = themes;", themesCtx);
const themes = JSON.parse(JSON.stringify(themesCtx.themes));
const simSrc = fs.readFileSync(path.join(root, "extension/simulation-data.js"), "utf8");
const simulationData = loadConst(simSrc, /const simulationData = (\{[\s\S]*\});/, "simulationData");
const optimizerSrc = fs.readFileSync(path.join(root, "extension/expedition-optimizer-data.js"), "utf8");
const optimizer = loadConst(optimizerSrc, /const expeditionOptimizerData = (\{[\s\S]*\});/, "expeditionOptimizerData");
const dataSrc = fs.readFileSync(path.join(root, "extension/expedition-data.js"), "utf8");
const wallCtx = vm.createContext({});
vm.runInContext(dataSrc + "\nglobalThis.api = {expeditionWall, expeditionWallMs, expeditionWallSteps};", wallCtx);
const wall = wallCtx.api;
const tradeSrc = fs.readFileSync(path.join(root, "extension/shiny-trade-data.js"), "utf8");
const tradeCtx = vm.createContext({});
vm.runInContext(tradeSrc + "\nglobalThis.shinyTradeData = shinyTradeData;", tradeCtx);
const tradeData = tradeCtx.shinyTradeData;
const gameSrc = fs.readFileSync(path.join(root, "extension/game-data.js"), "utf8");
const gameData = loadConst(gameSrc, /const gameData = (\{[\s\S]*\});/, "gameData");
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
const {loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");
const index = loadSiteIndexHtml(); // index.html + content/guide-board.json 카드를 브라우저처럼 렌더한 HTML

const NEW_THEMES = {
  lush: { name: "수풀", types: ["grass", "bug", "fairy"] },
  industrial: { name: "공업", types: ["electric", "steel", "poison"] },
  frozen: { name: "빙결", types: ["ice", "water", "flying"] },
  ossuary: { name: "유골", types: ["ghost", "ground", "rock"] },
  hideout: { name: "아지트", types: ["fighting", "dark", "normal"] },
  meteor: { name: "운석", types: ["dragon", "fire", "psychic"] },
};
const THEME_KEYS = ["flooded", "volcanic", "crystal", "dark", "ancient", "galleries", ...Object.keys(NEW_THEMES)];
const BOUNDS = ["151", "251", "386", "493", "649", "721"];
const GUARDS = {
  lush: [468, 465, 389, 470, 407, 469, 460, 416, 455, 421],
  industrial: [466, 462, 395, 448, 476, 405, 407, 437, 452, 411],
  frozen: [468, 395, 473, 471, 469, 461, 472, 430, 426, 419],
  ossuary: [445, 464, 473, 389, 450, 476, 477, 472, 426, 409],
  hideout: [474, 392, 448, 475, 463, 461, 430, 452, 454, 398],
  meteor: [445, 467, 392, 475, 437],
};

test("v0.6.35 theme registry has 12 themes in game order and every type in two themes", () => {
  assert.deepEqual(Object.keys(themes), THEME_KEYS);
  for (const [key, theme] of Object.entries(NEW_THEMES)) assert.deepEqual(themes[key], theme, key);
  // Fixed in v0.6.35 data sync: the game's ancient theme includes fairy since v0.6.1.
  assert.deepEqual(themes.ancient, { name: "고대", types: ["dragon", "fighting", "fairy"] });
  const counts = {};
  for (const key of THEME_KEYS) for (const type of themes[key].types) counts[type] = (counts[type] ?? 0) + 1;
  const chartTypes = Object.keys(gameData.chart);
  assert.equal(chartTypes.length, 18);
  for (const type of chartTypes) assert.equal(counts[type], 2, type);
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), 36);
});

test("wild pools exist for all 12 themes at every region endpoint", () => {
  for (const bound of BOUNDS) {
    assert.deepEqual(Object.keys(simulationData.tables[bound]), THEME_KEYS, bound);
    for (const key of THEME_KEYS) {
      const pool = simulationData.tables[bound][key];
      assert.ok(Array.isArray(pool) && pool.length > 0, bound + " " + key);
      for (const id of pool) {
        assert.ok(gameData.dex[id], bound + " " + key + " missing dex " + id);
        assert.ok(gameData.dex[id].types.some((type) => themes[key].types.includes(type)), bound + " " + key + " " + id);
        assert.ok(!gameData.dex[id].legendary, bound + " " + key + " legendary " + id);
      }
    }
  }
  assert.deepEqual(simulationData.tables["151"].lush, [3, 12, 15, 36, 40, 45, 47, 49, 71, 103, 114, 122, 123, 127]);
  assert.deepEqual(simulationData.tables["151"].meteor, [6, 38, 59, 65, 78, 80, 97, 103, 121, 122, 124, 126, 136, 149]);
  assert.deepEqual(simulationData.tables["151"].hideout, [18, 20, 22, 40, 53, 57, 62, 68, 83, 85, 106, 107, 108, 113, 115, 128, 132, 137, 143]);
  assert.equal(simulationData.tables["721"].frozen.length, 109);
  assert.equal(simulationData.tables["721"].galleries.length, 111);
});

test("guard pools for the six new themes follow the game's Sinnoh top-10 stat rule", () => {
  assert.deepEqual(Object.keys(optimizer.guards), THEME_KEYS);
  for (const [key, ids] of Object.entries(GUARDS)) assert.deepEqual(optimizer.guards[key], ids, key);
  // Ancient gained its missing fairy guard (Togekiss 468) in v0.6.35.
  assert.deepEqual(optimizer.guards.ancient, [445, 468, 392, 448, 475, 454]);
  assert.ok(simulationData.tables["151"].ancient.includes(36) && simulationData.tables["151"].ancient.includes(122));
  for (const key of ["flooded", "volcanic", "crystal", "dark"]) {
    assert.equal(optimizer.guards[key].length, 10, key);
  }
});

test("UNDERGROUND rock dig time matches v0.6.35 WALL_MS, WALL_FROM, WALL_DEEP and WALL_SLOW", () => {
  const plain = value => JSON.parse(JSON.stringify(value));
  assert.equal(wall.expeditionWall.wallMs, 30000);
  assert.deepEqual(plain(wall.expeditionWall.wallFrom), {25: 28000, 50: 25000, 75: 22000, 100: 18000, 150: 10000});
  assert.deepEqual(plain(wall.expeditionWall.wallDeep), {from: 250, ms: 5000});
  assert.deepEqual(plain(wall.expeditionWall.wallSlow), [1.8, 1.8, 1.2, 1]);
  assert.equal(wall.expeditionWallMs(3, 1, 1), 30000);
  assert.equal(wall.expeditionWallMs(3, 25, 25), 28000);
  assert.equal(wall.expeditionWallMs(3, 50, 50), 25000);
  assert.equal(wall.expeditionWallMs(3, 75, 75), 22000);
  assert.equal(wall.expeditionWallMs(3, 100, 100), 18000);
  assert.equal(wall.expeditionWallMs(3, 150, 150), 10000);
  assert.equal(wall.expeditionWallMs(3, 200, 200), 30000);
  assert.equal(wall.expeditionWallMs(3, 250, 250), 5000);
  assert.equal(wall.expeditionWallMs(3, 150, 300), 5000);
  // WALL_SLOW index is the number of conscious members: 1 -> 1.8, 2 -> 1.2, 3 -> 1.
  assert.equal(wall.expeditionWallMs(1, 1, 1), 30000 * 1.8);
  assert.equal(wall.expeditionWallMs(2, 1, 1), 30000 * 1.2);
  assert.equal(wall.expeditionWallMs(1, 250, 250), 5000 * 1.8);
  assert.equal(wall.expeditionWallSteps(3, 1, 1), 30000 / 2800);
  assert.equal(wall.expeditionWall.floorExtra, 0.83);
  assert.equal(wall.expeditionWall.stepMs, 2800);
});

test("Safari userscript embeds the v0.6.35 themes, pools and wall helper in both copies", () => {
  assert.equal(safari.split("lush: { name: \"수풀\", types: [\"grass\", \"bug\", \"fairy\"] }").length - 1, 2);
  assert.equal(safari.split("meteor: { name: \"운석\", types: [\"dragon\", \"fire\", \"psychic\"] }").length - 1, 2);
  assert.equal(safari.split("ancient: { name: \"고대\", types: [\"dragon\", \"fighting\", \"fairy\"] }").length - 1, 2);
  assert.equal(safari.split("\"lush\":[468,465,389,470,407,469,460,416,455,421]").length - 1, 2);
  assert.equal(safari.split("\"ancient\":[445,468,392,448,475,454]").length - 1, 2);
  assert.equal(safari.split("\"lush\":[3,12,15,36,40,45,47,49,71,103,114,122,123,127]").length - 1, 2);
  assert.equal(safari.split("function expeditionWallMs(alive = 1, startFloor = 1, floor = startFloor)").length - 1, 2);
  assert.equal(safari.split("if (ranking !== \"reference\" || !expeditionBenchmarks[theme]) return byGuards;").length - 1, 2);
});

test("shiny trade data records v0.6.354 build and SHINY_MYST.POP threshold", () => {
  assert.equal(tradeData.build, "94ea9c5723");
  assert.equal(tradeData.shinyMyst.POP, 2 / 3);
  assert.ok(!Array.isArray(tradeData.shinyMyst.POP));
  assert.ok(tradeSrc.includes("PokéCatch v0.6.354 (build 94ea9c5723)"));
  assert.equal(safari.split('build: "94ea9c5723"').length - 1, 2);
  assert.equal(safari.split("\"POP\":0.6666666666666666").length - 1, 2);
  assert.ok(!safari.includes('"POP":[0.3333333333333333,0.6666666666666666]'));
});

test("patch card #guide-patch-0635 uses the mobile summary box and section bullets", () => {
  const start = index.indexOf('id="guide-patch-0635"');
  assert.ok(start > 0, "patch card missing");
  const end = index.indexOf("</details>", start);
  const card = index.slice(start, end);
  assert.ok(card.includes('data-guide-category="patch"'));
  assert.ok(card.includes('class="gb-key-points"'));
  assert.ok(card.includes("<strong>한눈에 보기</strong>"));
  assert.ok(card.includes('class="gb-patch-section"'));
  assert.ok(card.includes('class="gb-patch-list"'));
  for (const text of ["수풀", "공업", "빙결", "유골", "아지트", "운석", "30초", "5초", "250층", "12개"]) {
    assert.ok(card.includes(text), "missing " + text);
  }
  assert.ok(card.includes("app.443c0fff1a.js"));
  assert.ok(card.includes("WALL_DEEP"));
});

test("#guide-patch-notes records 143 entries at v0.6.353 with the latest three details", () => {
  const start = index.indexOf('id="guide-patch-notes"');
  const end = index.indexOf("</details>", start);
  const notes = index.slice(start, end);
  assert.ok(notes.includes("인게임 변경 기록 144건 · v0.6.354(12/29) 기준"));
  assert.ok(notes.includes("144건 · 2026-10-10 ~ 2026-12-29"));
  assert.ok(notes.includes("최근 3개 버전(v0.6.354 / v0.6.353 / v0.6.352)"));
  for (const h of ["v0.6.354 · ", "v0.6.353 · ", "v0.6.352 · "]) {
    assert.ok(notes.includes("<h4>" + h), "missing detail: " + h);
  }
  assert.ok(!notes.includes("<h4>v0.6.341 · "));
  assert.ok(!notes.includes("<h4>v0.6.35 · "));
  assert.ok(!notes.includes("<h4>v0.6.342 · "));
  assert.ok(notes.includes("<strong>v0.6.35 · 지하통로 새 테마"));
  assert.ok(notes.includes("<strong>v0.6.342 · 제안 취소 수수료 안내"));
  assert.ok(notes.includes("<strong>v0.6.341 · 전설 메가 이로치 조정"));
});

test("v0.6.35 bundle evidence and version markers are recorded", () => {
  const doc = fs.readFileSync(path.join(root, "docs/v0635-bundle-diff.md"), "utf8");
  assert.ok(doc.includes("app.443c0fff1a.js"));
  assert.ok(doc.includes("4683d5b759"));
  assert.ok(doc.includes("140건"));
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "downloads/extension-version.json"), "utf8")).version, "0.5.19");
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "extension/manifest.json"), "utf8")).version, "0.5.19");
  assert.match(safari, /^\/\/ @version\s+0\.5\.19$/m);
  assert.ok(safari.includes('version: "0.5.19", site: "https://lppresident.github.io/pokecatch-extension"'));
});
