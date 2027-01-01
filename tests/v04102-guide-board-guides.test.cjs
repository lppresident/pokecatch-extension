const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const {loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");
const index = loadSiteIndexHtml(); // index.html + content/guide-board.json 카드를 브라우저처럼 렌더한 HTML
const boardJs = fs.readFileSync(path.join(root, "guide-board.js"), "utf8");
const boardCss = fs.readFileSync(path.join(root, "guide-board.css"), "utf8");

// v0.4.102: 디스코드 @destryyy 최신 공략 8종 게시 + 공략 게시판 정리.
// 패치 카드 23건은 맨 위 #guide-update-notes 접이식(기본 닫힘) 안에, 공략 카드 22개는 그 아래에.
// 상단 .gb-feature 배너는 제거.

const NEW_CARDS = [
  ["guide-underground-top10", "underground", "underground-top10-v0635.webp"],
  ["guide-legendary-rank", "ranking", "legendary-rank-v0633.webp"],
  ["guide-mega-top20", "ranking", "mega-top20-v0633.webp"],
  ["guide-rare-uncommon", "ranking", "rare-uncommon-v0633.webp"],
  ["guide-underground-teams", "underground", "underground-best-teams-v0633.webp"],
  ["guide-mega-raids", "training", "mega-raids-v0633.webp"],
  ["guide-arceus-boss", "training", "arceus-world-boss-v0633.webp"],
  ["guide-candy-rankup", "training", "candy-rankup-v0633.webp"],
];
const PATCH_IDS = [
  "guide-patch-0641", "guide-patch-06401", "guide-patch-0640", "guide-patch-06354", "guide-patch-06353", "guide-patch-06352", "guide-patch-06351", "guide-patch-notes",
  "guide-patch-0635", "guide-patch-06342", "guide-patch-06341", "guide-patch-0634",
  "guide-patch-06332", "guide-patch-06331", "guide-patch-0633", "guide-patch-0632",
  "guide-patch-06313", "guide-patch-06312", "guide-patch-06230", "guide-patch-06292",
  "guide-patch-market", "guide-patch-mega", "guide-patch-activities",
];
const GUIDE_IDS = [
  "guide-rare-uncommon-1231",
  "guide-daycare-supports-1231",
  "guide-arceus-raid-1230",
  "guide-daycare-supports-1230",
  "guide-slaking-nerf-1230",
  "guide-elite-rebalance-v06401",
  "guide-daycare-v0640",
  "guide-type-stat-top5",
  "guide-type-top5",
  "guide-battle-tower-forms",
  ...NEW_CARDS.map((c) => c[0]),
  "guide-battle-tower", "guide-rank-candies", "guide-underground-start", "guide-raid-tiers",
];

function sliceDetails(html, startIdx) {
  // startIdx points at the '<details' opening the block.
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

const postsStart = index.indexOf('<div class="gb-posts">') + '<div class="gb-posts">'.length;
const postsEnd = index.indexOf('      </div>\n    </div>\n      <details class="gb-legacy fold">', postsStart);
const postsHtml = index.slice(postsStart, postsEnd);
const updateStart = postsHtml.indexOf('id="guide-update-notes"');
const updateBlockStart = postsHtml.lastIndexOf("<details", updateStart);
const updateBlock = sliceDetails(postsHtml, updateBlockStart);
const guidePart = postsHtml.slice(updateBlockStart + updateBlock.length);

test("guide board starts with the update-notes fold and lists guide cards after it", () => {
  const firstDetails = postsHtml.indexOf("<details");
  assert.ok(firstDetails >= 0);
  assert.ok(postsHtml.slice(firstDetails, firstDetails + 200).includes('id="guide-update-notes"'), "update-notes fold must be the first card");
  assert.ok(postsHtml.slice(firstDetails, firstDetails + 200).includes('data-guide-category="patch"'));
  assert.ok(!postsHtml.slice(firstDetails, firstDetails + 400).includes(" open"), "fold must start closed");
  // 공략 카드 22개가 접이식 뒤에 최신순으로 온다(1/1 @destryyy 갱신본 2종이 맨 위).
  const order = [];
  let pos = 0;
  while (true) {
    const at = guidePart.indexOf('<details class="gb-post', pos);
    if (at < 0) break;
    const m = guidePart.slice(at, at + 260).match(/id="([^"]+)"/);
    order.push(m[1]);
    pos = at + guidePart.slice(at).indexOf("</details>") + 10;
  }
  assert.deepEqual(order, GUIDE_IDS);
  // 공략 카드 중 patch 카테고리는 없다.
  assert.equal((guidePart.match(/data-guide-category="patch"/g) || []).length, 0);
  assert.equal((guidePart.match(/data-guide-category="/g) || []).length, 22);
});

test("all 23 patch cards stay inside #guide-update-notes as nested patch details", () => {
  assert.equal((updateBlock.match(/data-guide-category="patch"/g) || []).length, 24, "outer + 23 patch cards");
  for (const id of PATCH_IDS) {
    assert.ok(updateBlock.includes('id="' + id + '"'), "missing inside fold: " + id);
  }
  assert.ok(postsHtml.includes("새 패치 카드는 이 #guide-update-notes 안 맨 위"));
  assert.ok(updateBlock.includes("패치 카드 23건"));
  // 접이식 안 맨 위는 최신 패치 카드 #guide-patch-0641, 그다음 #guide-patch-06401·#guide-patch-0640·#guide-patch-06354, 그 뒤가 공식 업데이트 내역 카드 #guide-patch-notes다.
  const notesAt = updateBlock.indexOf('id="guide-patch-notes"');
  const firstInner = updateBlock.indexOf('<details class="gb-post"', updateBlock.indexOf('class="gb-body gb-update-list"'));
  assert.equal(updateBlock.slice(firstInner, firstInner + 120).includes("guide-patch-0641"), true);
  const secondInner = updateBlock.indexOf('<details class="gb-post"', firstInner + 20);
  assert.equal(updateBlock.slice(secondInner, secondInner + 120).includes("guide-patch-06401"), true);
  const thirdInner = updateBlock.indexOf('<details class="gb-post"', secondInner + 20);
  assert.equal(updateBlock.slice(thirdInner, thirdInner + 120).includes("guide-patch-0640"), true);
  const fourthInner = updateBlock.indexOf('<details class="gb-post"', thirdInner + 20);
  assert.equal(updateBlock.slice(fourthInner, fourthInner + 120).includes("guide-patch-06354"), true);
  const fifthInner = updateBlock.indexOf('<details class="gb-post"', fourthInner + 20);
  assert.equal(updateBlock.slice(fifthInner, fifthInner + 120).includes("guide-patch-06353"), true);
  assert.ok(notesAt > 0 && notesAt > firstInner);
});

test("eight new @destryyy guide cards are posted with visible images, sources and unique ids", () => {
  const allIds = [...index.matchAll(/<details[^>]*\bid="(guide-[^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(allIds).size, allIds.length, "duplicate guide ids");
  for (const [id, category, file] of NEW_CARDS) {
    const at = guidePart.indexOf('id="' + id + '"');
    assert.ok(at > 0, "card missing: " + id);
    const block = sliceDetails(guidePart, guidePart.lastIndexOf("<details", at));
    assert.ok(block.includes('data-guide-category="' + category + '"'), id + " category");
    assert.ok(block.includes('<time datetime="2026-12-28">12/28</time>') || block.includes('<time datetime="2026-12-31">12/31</time>'), id + " date");
    assert.ok(block.includes('class="gb-key-points"'), id + " summary box");
    assert.ok(block.includes('src="assets/guide-1228/' + file + '"'), id + " img");
    assert.ok(block.includes('href="assets/guide-1228/' + file + '"'), id + " original link");
    assert.ok(block.includes('loading="lazy"'), id + " lazy");
    assert.ok(/https:\/\/discord\.com\/channels\/1558172928649207899\/1572678629161443501\/\d+/.test(block), id + " discord source");
    assert.ok(block.includes("@destryyy"), id + " credit");
    assert.ok(block.includes('class="gb-source"'), id + " source line");
    // 파일과 썸네일이 실제로 존재해야 한다.
    const imagePath = path.join(root, "assets/guide-1228", file);
    assert.ok(fs.existsSync(imagePath) && fs.statSync(imagePath).size > 10000, "image file missing: " + file);
    const thumb = file.replace(/\.webp$/, "-thumb.webp");
    assert.ok(fs.existsSync(path.join(root, "assets/source-thumbnails", thumb)), "thumbnail missing: " + thumb);
  }
  // 긴 이미지는 미리보기 + 접이식 전체 보기로 스크롤 폭주를 막는다.
  const top10 = guidePart.slice(guidePart.indexOf('id="guide-underground-top10"'));
  const top10Block = sliceDetails(guidePart, guidePart.lastIndexOf("<details", guidePart.indexOf('id="guide-underground-top10"')));
  assert.ok(top10Block.includes('class="fold gb-image-full gb-orig"'));
  assert.ok(boardCss.includes(".gb-guide-image {") && boardCss.includes("max-height: 480px"));
});

test("new cards record the v0.6.33/v0.6.35 versions, v0.6.35 theme warning and related cards", () => {
  const at = guidePart.indexOf('id="guide-underground-teams"');
  const teams = sliceDetails(guidePart, guidePart.lastIndexOf("<details", at));
  assert.ok(teams.includes("v0.6.33 기준 <strong>6개 테마</strong>"));
  assert.ok(teams.includes("현재 게임은 v0.6.401"));
  assert.ok(teams.includes("v0.6.40 보상 변경"));
  assert.ok(teams.includes("수풀·공업·빙결·유골·아지트·운석"));
  assert.ok(teams.includes('href="#guide-underground-top10"'));
  assert.ok(teams.includes("12개 구역"));
  for (const id of ["guide-legendary-rank", "guide-mega-top20", "guide-rare-uncommon", "guide-mega-raids", "guide-arceus-boss"]) {
    const a = guidePart.indexOf('id="' + id + '"');
    const block = sliceDetails(guidePart, guidePart.lastIndexOf("<details", a));
    assert.ok(block.includes("v0.6.33"), id + " should state v0.6.33");
    assert.ok(block.includes("12/26 @destryyy"), id + " should mark the 12/26 @destryyy source");
  }
  const c = guidePart.indexOf('id="guide-candy-rankup"');
  const candy = sliceDetails(guidePart, guidePart.lastIndexOf("<details", c));
  assert.ok(candy.includes("12월 18일 게임 코드 기준"));
  assert.ok(candy.includes('href="#guide-rank-candies"'));
  const t10 = guidePart.indexOf('id="guide-underground-top10"');
  const top10 = sliceDetails(guidePart, guidePart.lastIndexOf("<details", t10));
  assert.ok(top10.includes("v0.6.35"));
  assert.ok(top10.includes('href="#guide-underground-teams"'));
  // 기존 카드 링크
  assert.ok(index.includes('id="guide-raid-tiers"') && index.includes('id="mega-stones"'));
});

test("the outdated .gb-feature banner is removed and guide-board.js guards its absence", () => {
  assert.ok(!index.includes('class="gb-feature"'), "gb-feature banner should be gone");
  assert.ok(!boardCss.includes(".gb-feature"), "gb-feature CSS should be gone");
  assert.ok(boardJs.includes('const feature = board.querySelector(".gb-feature");'));
  assert.ok(boardJs.includes("if (feature) feature.hidden = showingUpdates;"));
  assert.ok(boardJs.includes("if (featureBanner) {"));
  assert.ok(boardJs.includes('if (updateNotes) updateNotes.open = showingUpdates;'));
});

// guide-board.js 를 가짜 DOM에서 실행해 필터·해시 동작을 확인한다.
function runBoard(initialHash) {
  const listeners = {};
  function makePost(id, category, parent) {
    const share = {};
    const summary = { querySelector: (s) => (s === ".gb-share" ? share : null), insertBefore() {}, append() {} };
    const post = {
      id, dataset: {guideCategory: category}, hidden: false, open: false, parentElement: parent || null,
      querySelector: (s) => (s === "summary" ? summary : null),
      closest: (s) => (s === "details" ? post : null),
      scrollIntoView() {},
    };
    return post;
  }
  const postsWrap = { closest: () => null };
  const outer = makePost("guide-update-notes", "patch", postsWrap);
  const body = { closest: (s) => (s === "details" ? outer : null), parentElement: outer };
  const innerPatchA = makePost("guide-patch-notes", "patch", body);
  const innerPatchB = makePost("guide-patch-0635", "patch", body);
  const guideA = makePost("guide-underground-top10", "underground", postsWrap);
  const guideB = makePost("guide-legendary-rank", "ranking", postsWrap);
  const posts = [outer, innerPatchA, innerPatchB, guideA, guideB];
  const byId = new Map(posts.map((p) => [p.id, p]));
  const weeks = { hidden: true };
  const filtersWrap = { hidden: true };
  const legacyClasses = new Set();
  const legacy = { classList: { toggle: (name, force) => (force ? legacyClasses.add(name) : legacyClasses.delete(name)), contains: (n) => legacyClasses.has(n) } };
  const filters = ["all", "ranking", "underground", "tower", "training", "patch"].map((c) => {
    const f = { dataset: {guideFilter: c}, attrs: {"aria-pressed": String(c === "all")}, clicks: [], setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(t, fn) { if (t === "click") this.clicks.push(fn); } };
    return f;
  });
  const board = {
    querySelector(sel) {
      if (sel === "#guide-update-notes") return outer;
      if (sel === ".gb-feature") return null;
      if (sel === ".gb-week") return weeks;
      if (sel === ".gb-filters") return filtersWrap;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === "[data-guide-category]") return posts;
      if (sel === "[data-guide-filter]") return filters;
      return [];
    },
    parentElement: { querySelector: (s) => (s === ".gb-legacy" ? legacy : null) },
  };
  const document = {
    querySelector: (s) => (s === "[data-guide-board]" ? board : null),
    getElementById: (id) => byId.get(id) ?? null,
    createElement: () => ({}),
    body: { append() {} },
    title: "포케캐치 가이드",
    execCommand: () => true,
  };
  const location = { hash: initialHash || "", origin: "https://lppresident.github.io", pathname: "/pokecatch-extension/" };
  const window = { addEventListener: (t, fn) => { listeners[t] = fn; } };
  const context = vm.createContext({document, window, location, console, setTimeout, clearTimeout});
  vm.runInContext(boardJs, context);
  const filter = (c) => filters.find((f) => f.dataset.guideFilter === c);
  const click = (c) => { for (const fn of filter(c).clicks) fn(); };
  const hashTo = (h) => { location.hash = h; listeners.hashchange(); };
  const pressed = () => filters.find((f) => f.attrs["aria-pressed"] === "true")?.dataset.guideFilter;
  return {outer, innerPatchA, innerPatchB, guideA, guideB, weeks, filtersWrap, legacyClasses, click, hashTo, pressed};
}

test("guide-board.js opens the update-notes fold only for the patch filter and resets on 전체", () => {
  const b = runBoard();
  assert.equal(b.filtersWrap.hidden, false);
  assert.equal(b.outer.open, false, "default: fold closed, a single line");
  assert.equal(b.guideA.hidden, false);
  assert.equal(b.innerPatchB.hidden, false);

  b.click("ranking");
  assert.equal(b.outer.hidden, true, "patch fold hidden under ranking filter");
  assert.equal(b.guideB.hidden, false);
  assert.equal(b.guideA.hidden, true);
  assert.equal(b.outer.open, false);

  b.click("patch");
  assert.equal(b.outer.hidden, false);
  assert.equal(b.outer.open, true, "patch filter opens the fold");
  assert.equal(b.innerPatchA.hidden, false);
  assert.equal(b.innerPatchB.hidden, false);
  assert.equal(b.guideA.hidden, true);
  assert.equal(b.guideB.hidden, true);
  assert.equal(b.weeks.hidden, false);
  assert.equal(b.legacyClasses.has("gb-hidden-for-updates"), true);
  assert.equal(b.pressed(), "patch");

  b.click("all");
  assert.equal(b.outer.open, false, "전체 resets the fold to closed");
  assert.equal(b.outer.hidden, false);
  assert.equal(b.guideA.hidden, false);
  assert.equal(b.guideB.hidden, false);
  assert.equal(b.weeks.hidden, true);
  assert.equal(b.pressed(), "all");
});

test("hash links open nested patch cards and the update-notes fold, switching filters when hidden", () => {
  // 1) 기본(전체)에서 #guide-patch-0635 → 필터는 전체 그대로, 안쪽 카드와 바깥 접이식이 열린다.
  const b1 = runBoard("#guide-patch-0635");
  assert.equal(b1.pressed(), "all");
  assert.equal(b1.innerPatchB.open, true);
  assert.equal(b1.outer.open, true);

  // 2) 랭킹 필터에서 #guide-patch-notes → patch 필터로 전환되고 접이식이 열린다.
  const b2 = runBoard();
  b2.click("ranking");
  b2.hashTo("#guide-patch-notes");
  assert.equal(b2.pressed(), "patch");
  assert.equal(b2.outer.open, true);
  assert.equal(b2.innerPatchA.open, true);
  assert.equal(b2.innerPatchA.hidden, false);

  // 3) #guide-update-notes 자체 해시 → 접이식을 펼친다.
  const b3 = runBoard("#guide-update-notes");
  assert.equal(b3.outer.open, true);
  assert.equal(b3.outer.hidden, false);

  // 4) 패치 필터에서 공략 카드 해시 → 공략 필터로 전환되고 접이식은 닫힌다.
  const b4 = runBoard();
  b4.click("patch");
  b4.hashTo("#guide-legendary-rank");
  assert.equal(b4.pressed(), "ranking");
  assert.equal(b4.guideB.open, true);
  assert.equal(b4.guideB.hidden, false);
  assert.equal(b4.outer.open, false);
});

test("sources section lists the 12/26~28 renewals and marks the v0.6.01 originals as previous", () => {
  const srcStart = index.indexOf('<section id="sources"');
  const src = index.slice(srcStart, index.indexOf("</section>", srcStart));
  assert.ok(src.includes("12월 8일에 공유된 1차 가이드 9종과 12월 26~28일 <strong>@destryyy 갱신본 8종</strong>"));
  for (const [, , file] of NEW_CARDS) {
    const thumb = file.replace(/\.webp$/, "-thumb.webp");
    assert.ok(src.includes('src="assets/source-thumbnails/' + thumb + '"'), "source thumb missing: " + thumb);
    assert.ok(src.includes('href="assets/guide-1228/' + file + '"'), "source link missing: " + file);
  }
  assert.equal((src.match(/이전 버전 v0\.6\.01/g) || []).length, 4);
  // 옛 원본 파일은 지우지 않는다.
  for (const old of ["underground-guide-rank5.webp", "legendary-rank-tiers.webp", "mega-top20.webp", "rare-uncommon-tiers.webp"]) {
    assert.ok(src.includes("assets/guide-1208/" + old));
    assert.ok(fs.existsSync(path.join(root, "assets/guide-1208", old)));
  }
  assert.ok(src.includes("@destryyy"));
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, "downloads/extension-version.json"), "utf8")).version, "0.5.35");
});
