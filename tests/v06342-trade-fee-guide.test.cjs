const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");

// Game v0.6.342 (build 89eb0ac82c): trade withdraw fee warning, guide demand note, iPad side menu CSS.
// No POKEDEX/CONFIG/MOVES change — only the shiny-trade-data build label moves.
const dataSrc = fs.readFileSync(path.join(root, "extension/shiny-trade-data.js"), "utf8");
const dataContext = vm.createContext({});
vm.runInContext(dataSrc + "\nglobalThis.shinyTradeData = shinyTradeData;", dataContext);
const data = dataContext.shinyTradeData;
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
const {loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");
const index = loadSiteIndexHtml(); // index.html + content/guide-board.json 카드를 브라우저처럼 렌더한 HTML

test("v0.6.342 keeps the v0.6.34/v0.6.341 trade constants and updates only the build label", () => {
  assert.equal(data.build, "4e68b45bee");
  assert.ok(dataSrc.includes("PokéCatch v0.6.40 (build 4e68b45bee)"));
  assert.deepEqual(JSON.parse(JSON.stringify(data.shinyNew)), [[0, 0.15]]);
  assert.equal(data.shinyMore, 3);
  assert.equal(data.shinyOffers, 3);
  assert.equal(data.shinyLast, 3);
  assert.equal(data.shinyLastHalf, 18);
  assert.deepEqual(JSON.parse(JSON.stringify(data.shinyDemand)), [0.45, 0.8, 2.5]);
});

test("Safari userscript carries the v0.6.40 build in both data copies and version 0.5.38", () => {
  assert.equal(safari.split('build: "4e68b45bee"').length - 1, 2);
  assert.equal(safari.split("PokéCatch v0.6.40 (build 4e68b45bee)").length - 1, 2);
  assert.ok(!safari.includes('build: "94ea9c5723"'));
  assert.ok(!safari.includes('build: "2211e63b0a"'));
  assert.match(safari, /^\/\/ @version\s+0\.5\.38$/m);
  assert.ok(safari.includes('version: "0.5.38", site: "https://lppresident.github.io/pokecatch-extension"'));
});

test("patch card #guide-patch-06342 uses the mobile summary box and section bullets", () => {
  const start = index.indexOf('id="guide-patch-06342"');
  assert.ok(start > 0, "patch card missing");
  const end = index.indexOf('</details>', start);
  const card = index.slice(start, end);
  assert.ok(card.includes('data-guide-category="patch"'));
  assert.ok(card.includes('class="gb-key-points"'));
  assert.ok(card.includes("<strong>한눈에 보기</strong>"));
  assert.ok(card.includes('class="gb-patch-section"'));
  assert.ok(card.includes('class="gb-patch-list"'));
  assert.ok(card.includes("수수료"));
  assert.ok(card.includes("철회"));
  assert.ok(card.includes("100dvh"));
  assert.ok(card.includes("overscroll-behavior-y: contain"));
  assert.ok(card.includes("Clock.steady"));
  assert.ok(card.includes("app.9cd34683c1.js"));
});

test("#guide-patch-notes records 143 entries at v0.6.354 with the latest three details", () => {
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

test("v0.6.342 bundle evidence and version markers are recorded", () => {
  const doc = fs.readFileSync(path.join(root, "docs/v06342-bundle-diff.md"), "utf8");
  assert.ok(doc.includes("app.9cd34683c1.js"));
  assert.ok(doc.includes("9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b"));
  assert.ok(doc.includes("89eb0ac82c"));
  assert.ok(doc.includes("139건"));
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "downloads/extension-version.json"), "utf8")).version, "0.5.38");
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "extension/manifest.json"), "utf8")).version, "0.5.38");
});
