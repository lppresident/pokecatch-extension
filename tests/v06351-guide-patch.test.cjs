const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");

// Game v0.6.351 (build 94ea9c5723, app.a01ad7ce1a.js): creator one-time message modal,
// trade picker grouped by demand, friend list 3h refresh, raid lent join, neverShiny egg rule.
// No data/CONFIG changes other than DEV_WORD.ALL_BEFORE, so the extension data and simulator stay unchanged.
const {loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");
const index = loadSiteIndexHtml(); // index.html + content/guide-board.json 카드를 브라우저처럼 렌더한 HTML
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
const dataSrc = fs.readFileSync(path.join(root, "extension/shiny-trade-data.js"), "utf8");
const dataContext = vm.createContext({});
vm.runInContext(dataSrc + "\nglobalThis.shinyTradeData = shinyTradeData;", dataContext);
const data = dataContext.shinyTradeData;

test("#guide-patch-06351 is a patch card inside #guide-update-notes with the mobile summary box", () => {
  const updateStart = index.indexOf('id="guide-update-notes"');
  const updateBlock = index.slice(updateStart, index.indexOf('id="guide-type-stat-top5"', updateStart));
  const cardStart = updateBlock.indexOf('id="guide-patch-06351"');
  assert.ok(cardStart > 0, "patch card missing");
  const firstInner = updateBlock.indexOf('<details class="gb-post"', updateBlock.indexOf('class="gb-body gb-update-list"'));
  assert.ok(firstInner > 0 && cardStart > firstInner, "card must be inside the fold after the latest cards");
  const card = updateBlock.slice(cardStart, updateBlock.indexOf("</details>", cardStart));
  assert.ok(card.includes('data-guide-category="patch"'));
  assert.ok(card.includes('<time datetime="2026-12-28">12/28</time>'));
  assert.ok(card.includes('<span class="gb-impact">v0.6.351</span>'));
  assert.ok(card.includes('class="gb-key-points"'));
  assert.ok(card.includes("<strong>한눈에 보기</strong>"));
  assert.ok(card.includes('class="gb-patch-section"'));
  assert.ok(card.includes('class="gb-patch-list"'));
  for (const text of ["3시간", "수요별로", "즐겨찾기", "rl-", "neverShiny", "DEV_WORD.ALL_BEFORE", "app.a01ad7ce1a.js"]) {
    assert.ok(card.includes(text), "missing " + text);
  }
  assert.ok(updateBlock.includes("패치 카드 22건"));
  assert.ok(updateBlock.includes("v0.6.401(12/31)까지"));
});

test("#guide-patch-notes records 144 entries at v0.6.354 and demotes older versions to one-line summaries", () => {
  const notesStart = index.indexOf('id="guide-patch-notes"');
  assert.ok(notesStart > 0);
  const notes = index.slice(notesStart, index.indexOf("</details>", notesStart));
  assert.ok(notes.includes("인게임 변경 기록 144건 · v0.6.354(12/29) 기준"));
  assert.ok(notes.includes("144건 · 2026-10-10 ~ 2026-12-29"));
  assert.ok(notes.includes("최근 3개 버전(v0.6.354 / v0.6.353 / v0.6.352)"));
  for (const h of ["v0.6.354 · ", "v0.6.353 · ", "v0.6.352 · "]) {
    assert.ok(notes.includes("<h4>" + h), "missing detail: " + h);
  }
  assert.ok(notes.includes("<strong>v0.6.351 · 제작자 한마디 창"));
  assert.ok(!notes.includes("<h4>v0.6.341 · "));
  assert.ok(!notes.includes("<h4>v0.6.35 · "));
  assert.ok(!notes.includes("<h4>v0.6.342 · "));
  assert.ok(notes.includes("<strong>v0.6.35 · 지하통로 새 테마"));
  assert.ok(notes.includes("<strong>v0.6.342 · 제안 취소 수수료 안내"));
  assert.ok(notes.includes("<strong>v0.6.341 · 전설 메가 이로치 조정"));
  assert.ok(notes.includes("144건 전수 확인"));
});

test("v0.6.351 bundle evidence and version markers are recorded", () => {
  const doc = fs.readFileSync(path.join(root, "docs/v06351-bundle-diff.md"), "utf8");
  assert.ok(doc.includes("app.a01ad7ce1a.js"));
  assert.ok(doc.includes("a01ad7ce1a7f443b350689f72798802ebdee72b76c618d8e12c45731b1923ee4"));
  assert.ok(doc.includes("ab134b0fa7"));
  assert.ok(doc.includes("141건"));
  assert.ok(doc.includes("확장 데이터·시뮬레이터·DOM 셀렉터 영향 없음"));
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "downloads/extension-version.json"), "utf8")).version, "0.5.26");
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "extension/manifest.json"), "utf8")).version, "0.5.26");
  assert.match(safari, /^\/\/ @version\s+0\.5\.26$/m);
  assert.ok(safari.includes('version: "0.5.26", site: "https://lppresident.github.io/pokecatch-extension"'));
  assert.ok(index.includes('class="nav-ver" aria-label="최신 버전">v0.5.26<'));
  assert.ok(index.includes('class="version-badge" title="최신 버전">v0.5.26<'));
});

test("v0.6.40 leaves the trade constants unchanged and only moves the build label", () => {
  assert.equal(data.build, "4e68b45bee");
  assert.ok(dataSrc.includes("PokéCatch v0.6.40 (build 4e68b45bee)"));
  assert.deepEqual(JSON.parse(JSON.stringify(data.shinyNew)), [[0, 0.15]]);
  assert.equal(data.shinyMore, 3);
  assert.equal(data.shinyOffers, 3);
  assert.equal(data.shinyLast, 3);
  assert.equal(data.shinyLastHalf, 18);
  assert.deepEqual(JSON.parse(JSON.stringify(data.shinyDemand)), [0.45, 0.8, 2.5]);
  assert.equal(data.shinyMyst.POP, 2 / 3);
  assert.equal(safari.split('build: "4e68b45bee"').length - 1, 2);
  assert.equal(safari.split("PokéCatch v0.6.40 (build 4e68b45bee)").length - 1, 2);
  assert.ok(!safari.includes('build: "94ea9c5723"'));
  assert.ok(!safari.includes('build: "4683d5b759"'));
});

test("extension keeps every DOM hook the v0.6.351 game screens still render", () => {
  // The trade picker adds demand separators (.ot-dem-sep / .ot-dem-fav) and .ot-full-m,
  // but the extension decorations still target the same buttons and containers.
  const trade = fs.readFileSync(path.join(root, "extension/trade-marks.js"), "utf8");
  const offer = fs.readFileSync(path.join(root, "extension/trade-offer-status.js"), "utf8");
  const roster = fs.readFileSync(path.join(root, "extension/roster.js"), "utf8");
  assert.ok(trade.includes("button.ot-cell:not(.ot-wait):not(.ot-fav)"));
  assert.ok(offer.includes(".ot-link-act button"));
  // Raid allies now use rl-… uids; roster pairs allyFrom[].mons with allies[].uid, not the old f- prefix.
  assert.ok(roster.includes("allies.find((mon) => mon.uid === uid)"));
  assert.ok(!roster.includes('"f-"'));
});
