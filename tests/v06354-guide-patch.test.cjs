const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");

// Game v0.6.354 (build 94ea9c5723, app.a1d85fb417.js): boss rage now scales with the
// surviving team count instead of the brought count, ELITE_ADJ 60 species power lowered,
// ELITE_CHROMA 71 species (7 Kalos additions), MegaChapters 4 power lowered, and
// CONFIG.ELITE.CHROMA.STAT = 0.15 (shiny elite static encounter sb = 15%).
const {loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");
const index = loadSiteIndexHtml(); // index.html + content/guide-board.json 카드를 브라우저처럼 렌더한 HTML
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
const boardCss = fs.readFileSync(path.join(root, "guide-board.css"), "utf8");
const dataSrc = fs.readFileSync(path.join(root, "extension/shiny-trade-data.js"), "utf8");
const dataContext = vm.createContext({});
vm.runInContext(dataSrc + "\nglobalThis.shinyTradeData = shinyTradeData;", dataContext);
const data = dataContext.shinyTradeData;

function loadConst(src, pattern, name) {
  const match = src.match(pattern);
  assert.ok(match, "not found: " + name);
  const context = vm.createContext({});
  vm.runInContext("globalThis.value = " + match[1], context);
  return JSON.parse(JSON.stringify(context.value));
}
const simSrc = fs.readFileSync(path.join(root, "extension/simulation-data.js"), "utf8");
const simulationData = loadConst(simSrc, /const simulationData = (\{[\s\S]*\});/, "simulationData");
const raidSrc = fs.readFileSync(path.join(root, "extension/raid-rules-data.js"), "utf8");
const knobs = loadConst(raidSrc, /const shinyEliteKnobs = (\{[\s\S]*?\});/, "shinyEliteKnobs");
const eliteSrc = fs.readFileSync(path.join(root, "extension/elite-data.js"), "utf8");
const timed = loadConst(eliteSrc, /const timedMegaRaids = (\{[\s\S]*?\});/, "timedMegaRaids");
const battleSrc = fs.readFileSync(path.join(root, "extension/elite-battle.js"), "utf8");
const workerSrc = fs.readFileSync(path.join(root, "extension/simulation-worker.js"), "utf8");

function sliceDetails(html, startIdx) {
  let depth = 0;
  for (let i = startIdx; i < html.length;) {
    if (html.startsWith("<details", i)) { depth += 1; i += 8; }
    else if (html.startsWith("</details>", i)) {
      depth -= 1; i += 10;
      if (depth === 0) return html.slice(startIdx, i);
    } else i += 1;
  }
  throw new Error("unbalanced details");
}
function cardBlock(id) {
  const at = index.indexOf('id="' + id + '"');
  assert.ok(at > 0, "missing card: " + id);
  return sliceDetails(index, index.lastIndexOf("<details", at));
}

test("v0.6.354 bundle evidence and version markers (v0.5.38) are recorded", () => {
  const doc = fs.readFileSync(path.join(root, "docs/v06354-bundle-diff.md"), "utf8");
  for (const text of [
    "app.a1d85fb417.js",
    "a1d85fb417e219a91033558c1585adf8fa86c87c79a43aa329e50549142d033f",
    "a4daefb99246d540b9894a181414241d09c61bb68f8595a503ea3e4cf731f87e",
    "1f4ea76ed625ee811fea0a98a0bc059b20eaffb62df45635d4c5b9ea31ee78b3",
    "94ea9c5723",
    "144건",
    "0.15",
  ]) assert.ok(doc.includes(text), "doc missing " + text);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "downloads/extension-version.json"), "utf8")).version, "0.5.38");
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "extension/manifest.json"), "utf8")).version, "0.5.38");
  assert.match(safari, /^\/\/ @version\s+0\.5\.38$/m);
  assert.ok(safari.includes('version: "0.5.38", site: "https://lppresident.github.io/pokecatch-extension"'));
  assert.ok(index.includes('class="nav-ver" aria-label="최신 버전">v0.5.38<'));
  assert.ok(index.includes('class="version-badge" title="최신 버전">v0.5.38<'));
});

test("#guide-patch-06401 is first, #guide-patch-0640 is next and #guide-patch-06354 follows with a key-points box and section bullets", () => {
  const updateStart = index.indexOf('id="guide-update-notes"');
  const updateBlock = index.slice(updateStart, index.indexOf('id="guide-type-stat-top5"', updateStart));
  const listAt = updateBlock.indexOf('class="gb-body gb-update-list"');
  const zerothInner = updateBlock.indexOf('<details class="gb-post"', listAt);
  assert.ok(updateBlock.slice(zerothInner, zerothInner + 120).includes("guide-patch-0641"), "0641 must be first inside the fold");
  const firstInner = updateBlock.indexOf('<details class="gb-post"', zerothInner + 20);
  assert.ok(updateBlock.slice(firstInner, firstInner + 120).includes("guide-patch-06401"), "06401 must follow 0641");
  const secondInner = updateBlock.indexOf('<details class="gb-post"', firstInner + 20);
  assert.ok(updateBlock.slice(secondInner, secondInner + 120).includes("guide-patch-0640"), "0640 must follow 06401 inside the fold");
  const nextInner = updateBlock.indexOf('<details class="gb-post"', secondInner + 20);
  assert.ok(updateBlock.slice(nextInner, nextInner + 120).includes("guide-patch-06354"), "06354 must follow 0640 inside the fold");
  assert.ok(updateBlock.includes("패치 카드 23건"));
  assert.ok(updateBlock.includes("v0.6.41(12/31)까지"));

  const card = cardBlock("guide-patch-06354");
  assert.ok(card.includes('data-guide-category="patch"'));
  assert.ok(card.includes('<time datetime="2026-12-29">12/29</time>'));
  assert.ok(card.includes('<span class="gb-impact">v0.6.354</span>'));
  assert.ok(card.includes('class="gb-key-points"'));
  assert.ok(card.includes("<strong>한눈에 보기</strong>"));
  assert.ok(card.includes('class="gb-patch-section"'));
  assert.ok(card.includes('class="gb-patch-list"'));
  for (const text of [
    "보스의 분노", "쓰러지지 않은 포켓몬 수", "엘리트 전설", "전설의 메가진화",
    "메가야도란", "메가피죤투", "메가파비코리", "메가루카리오",
    "48시간", "동굴 배경", "무지개배지", "로그인", "친구", "트레이너 카드",
    "ELITE.CHROMA.STAT", "0.15", "ELITE_ADJ", "ELITE_CHROMA", "app.a1d85fb417.js",
  ]) assert.ok(card.includes(text), "06354 card missing " + text);
  // 한 문단 통짜가 아니라 요약 박스 + 불릿 목록이어야 한다.
  assert.ok((card.match(/<li>/g) || []).length >= 14);
});

test("#guide-patch-notes is at 144 entries / v0.6.354 with latest three details and v0.6.351 moved to a one-line thread", () => {
  const notesStart = index.indexOf('id="guide-patch-notes"');
  const notes = index.slice(notesStart, index.indexOf("</details>", notesStart));
  assert.ok(notes.includes("인게임 변경 기록 144건 · v0.6.354(12/29) 기준"));
  assert.ok(notes.includes("144건 · 2026-10-10 ~ 2026-12-29"));
  assert.ok(notes.includes("최근 3개 버전(v0.6.354 / v0.6.353 / v0.6.352)"));
  assert.ok(notes.includes("<h4>최신 · v0.6.354 ~ v0.6.352 (12/29)</h4>"));
  for (const h of ["<h4>v0.6.354 · ", "<h4>v0.6.353 · ", "<h4>v0.6.352 · "]) {
    assert.ok(notes.includes(h), "missing detail: " + h);
  }
  assert.ok(!notes.includes("<h4>v0.6.351 · "), "v0.6.351 must no longer be a detail");
  assert.ok(notes.includes("<h4>12월 28일 · v0.6.351</h4>"));
  assert.ok(notes.includes("<strong>v0.6.351 · 제작자 한마디 창"));
  assert.ok(notes.includes("144건 전수 확인"));
  assert.ok(notes.includes("게임 v0.6.354 변경 기록"));
});

test("elite battle boss rage scales with surviving allies (v0.6.354)", () => {
  assert.ok(battleSrc.includes("charge += 6 / Math.max(1, Math.min(6, alive.length));"));
  assert.ok(!battleSrc.includes("const rageStep = 6 / Math.max(1, Math.min(6, team.length));"));
  assert.ok(battleSrc.includes("const alive = living();"));
  const step = alive => 6 / Math.max(1, Math.min(6, alive));
  assert.equal(step(6), 1);
  assert.equal(step(3), 2);
  assert.equal(step(1), 6);
  assert.equal(step(0), 6); // max(1, …) guard, same as the live client
  assert.ok(safari.includes("charge += 6 / Math.max(1, Math.min(6, alive.length));"));
});

test("elite and legendary-mega power tables and chapter Mega powers match v0.6.41 (v0.6.40 base)", () => {
  // v0.6.40: ELITE_ADJ 89 keys (adds 151/493/49301..17), ELITE_CHROMA 89 keys (adds 493/49301..17); every old entry changed.
  // v0.6.41: ELITE_ADJ 89 keys (71 rebalanced to lower T4/T5 attack), ELITE_CHROMA 90 keys (adds 64901).
  assert.equal(Object.keys(simulationData.knobs).length, 89);
  assert.deepEqual(simulationData.knobs["144"][0], [2.322, 0.952]); // 프리져
  assert.deepEqual(simulationData.knobs["243"][0], [1.609, 1.767]); // 라이코
  assert.deepEqual(simulationData.knobs["150"][0], [1.061, 1.206]); // 뮤츠
  assert.deepEqual(simulationData.knobs["71501"][0], [1.011, 0.864]);
  assert.deepEqual(knobs["144"], [0.843, 0.778]);
  assert.deepEqual(knobs["150"], [0.792, 0.861]);
  assert.deepEqual(knobs["38601"], [0.864, 0.765]);
  assert.deepEqual(knobs["716"], [0.8, 0.849]);
  assert.deepEqual(knobs["72001"], [0.799, 0.887]);
  assert.deepEqual(knobs["64901"], [0.807, 0.429]);
  assert.equal(Object.keys(knobs).length, 90);
  assert.equal(timed["70801"].power, 0.761);
  assert.equal(timed["70181"].power, 0.731);
  assert.equal(timed["73341"].power, 0.878);
  assert.equal(timed["74481"].power, 0.447);
  // Chapter Mega HP also moved in v0.6.40 (was power-only in v0.6.354).
  assert.equal(timed["70801"].hp, 5.53);
  assert.equal(timed["70181"].hp, 5.9);
  assert.equal(timed["73341"].hp, 4.62);
  assert.equal(timed["74481"].hp, 8.12);
});

test("shiny elite static encounters use sb = 15 (CONFIG.ELITE.CHROMA.STAT) in the worker", () => {
  assert.ok(workerSrc.includes("shinyBonus: screen.chroma ? 0.15 : .1"));
  // timedMega / regular shiny bosses keep the default 10% bonus.
  assert.ok(!workerSrc.includes("shinyBonus: .15"));
  assert.ok(safari.includes("shinyBonus: screen.chroma ? 0.15 : .1"));
  // Official patch card documents the 15% shiny stat bonus and the Chinese/Korean cards still render.
  assert.ok(boardCss.includes(".gb-key-points"));
  assert.ok(safari.includes("const shinyEliteKnobs = {"));
  assert.equal(safari.split('"71501":[0.785,0.846]').length - 1, 1);
  assert.equal(safari.split('"72001":[0.799,0.887]').length - 1, 1);
  assert.equal(safari.split('build: "4e68b45bee"').length - 1, 2);
  assert.equal(safari.split("PokéCatch v0.6.40 (build 4e68b45bee)").length - 1, 2);
  assert.equal(data.build, "4e68b45bee");
});
