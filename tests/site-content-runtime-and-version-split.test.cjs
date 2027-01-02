const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const {execFileSync, spawnSync} = require("node:child_process");
const {createDocument} = require("./helpers/mini-dom.cjs");
const {loadContent, renderCards, loadSiteIndexHtml} = require("./helpers/guide-board-content.cjs");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const content = loadContent();
const rawIndex = read("index.html");
const composed = loadSiteIndexHtml();
const loaderSrc = read("guide-content.js");
const boardJs = read("guide-board.js");

// v(2026-12-30): 사이트·확장 버전 분리 + 공략 게시판 콘텐츠(content/guide-board.json) 런타임 로드.
//  · 콘텐츠만 추가 → 버전 범프 없음 / 사이트 코드 변경 → 사이트 버전(site-version.json)만 / 확장 코드 변경 → 확장 버전만.

const PATCH_IDS = [
  "guide-patch-06421", "guide-patch-0642", "guide-patch-0641", "guide-patch-06401", "guide-patch-0640", "guide-patch-06354", "guide-patch-06353", "guide-patch-06352", "guide-patch-06351", "guide-patch-notes",
  "guide-patch-0635", "guide-patch-06342", "guide-patch-06341", "guide-patch-0634",
  "guide-patch-06332", "guide-patch-06331", "guide-patch-0633", "guide-patch-0632",
  "guide-patch-06313", "guide-patch-06312", "guide-patch-06230", "guide-patch-06292",
  "guide-patch-market", "guide-patch-mega", "guide-patch-activities",
];
const GUIDE_IDS = [
  "guide-shiny-diancie-0102", "guide-shiny-mewtwo-0102", "guide-shiny-latias-latios-0102",
  "guide-shiny-kyogre-groudon-rayquaza-0102", "guide-legendary-pity-0102",
  "guide-type-stat-top5", "guide-type-top5", "guide-battle-tower-forms", "guide-underground-top10",
  "guide-legendary-rank", "guide-mega-top20", "guide-rare-uncommon", "guide-underground-teams",
  "guide-mega-raids", "guide-arceus-boss", "guide-candy-rankup", "guide-battle-tower",
  "guide-rank-candies", "guide-underground-start", "guide-raid-tiers",
];

test("content/guide-board.json: 업데이트 노트 + 패치 카드 25장 + 공략 카드 21장, id 중복 없음", () => {
  assert.equal(content.schemaVersion, 1);
  assert.ok(typeof content.updatedAt === "string" && content.updatedAt.length > 0);
  const cards = content.cards;
  assert.ok(cards.length >= 36, "기존 카드 36장 이상");
  assert.equal(new Set(cards.map((c) => c.id)).size, cards.length, "duplicate card id");
  const nested = cards.filter((c) => c.parent);
  assert.ok(nested.length >= 21);
  assert.ok(nested.every((c) => c.parent === "guide-update-notes" && c.category === "patch"));
  // 기존 패치 카드 20장이 모두, 최신순 그대로 남아 있다(새 카드는 맨 위에 추가될 수 있다).
  const nestedIds = nested.map((c) => c.id);
  const patchPos = PATCH_IDS.map((id) => nestedIds.indexOf(id));
  assert.ok(patchPos.every((pos) => pos >= 0), "existing patch card missing");
  for (let i = 1; i < patchPos.length; i++) assert.ok(patchPos[i] > patchPos[i - 1], "patch order changed");
  const topIds = cards.filter((c) => !c.parent).map((c) => c.id);
  assert.equal(topIds[0], "guide-update-notes");
  const guidePos = GUIDE_IDS.map((id) => topIds.indexOf(id));
  assert.ok(guidePos.every((pos) => pos > 0), "existing guide card missing");
  for (let i = 1; i < guidePos.length; i++) assert.ok(guidePos[i] > guidePos[i - 1], "guide order changed");
  for (const card of cards) {
    assert.ok(card.html.startsWith('<details class="gb-post'), card.id);
    assert.ok(card.html.includes(`id="${card.id}"`), card.id);
    assert.ok(card.html.includes(`data-guide-category="${card.category}"`), card.id);
    assert.ok(card.html.includes("<summary>") && card.html.includes("</summary>"), card.id);
    assert.ok(card.html.includes("</details>"), card.id);
  }
  const updateNotes = cards.find((c) => c.id === "guide-update-notes");
  assert.ok(updateNotes.html.includes("<!--guide-children-->"));
  assert.ok(updateNotes.html.includes("패치 카드 25건"));
  assert.ok(!nested.some((c) => c.html.includes("<!--guide-children-->")));
});

test("렌더 결과: details 261개 균형 유지, 카드 문구·순서 보존, index.html에는 카드 마크업이 없다", () => {
  const count = (s, needle) => s.split(needle).length - 1;
  assert.equal(count(composed, "<details"), count(rawIndex, "<details") + count(JSON.stringify(content.cards), "<details"));
  // 합친 HTML의 게시판 부분은 카드 39장(중첩 패치 22 포함)을 그대로 담는다.
  const postsStart = composed.indexOf('<div class="gb-posts">');
  const postsEnd = composed.indexOf('      </div>\n    </div>\n      <details class="gb-legacy fold">', postsStart);
  assert.ok(postsStart > 0 && postsEnd > postsStart);
  const postsHtml = composed.slice(postsStart, postsEnd);
  assert.ok(count(postsHtml, '<details class="gb-post') >= 36);
  assert.ok(count(postsHtml, 'data-guide-category="patch"') >= 24, "outer + 23 patch cards");
  assert.ok(count(postsHtml, 'data-guide-category="') >= 37);
  assert.ok(postsHtml.includes("새 패치 카드는 이 #guide-update-notes 안 맨 위"));
  assert.ok(postsHtml.includes("144건") && postsHtml.includes("v0.6.354"));
  // index.html 원문에는 카드가 없고 로더·상태 자리만 남는다.
  assert.ok(!rawIndex.includes('data-guide-category="'));
  assert.ok(!rawIndex.includes('id="guide-'));
  assert.ok(rawIndex.includes('<p class="gb-content-status" data-guide-content-status role="status">공략을 불러오는 중…</p>'));
  assert.ok(rawIndex.indexOf('<script src="guide-content.js" defer></script>') > 0);
  assert.ok(rawIndex.indexOf("guide-content.js") < rawIndex.indexOf("guide-board.js"));
  // 렌더 결과도 details 중첩이 균형을 이룬다.
  let depth = 0;
  for (let i = 0; i < postsHtml.length;) {
    if (postsHtml.startsWith("<details", i)) { depth += 1; i += 8; }
    else if (postsHtml.startsWith("</details>", i)) { depth -= 1; i += 10; assert.ok(depth >= 0); }
    else i += 1;
  }
  assert.equal(depth, 0);
  assert.equal(renderCards(content), renderCards(content)); // 호출 가능
});

function loaderContext(fetchImpl) {
  const html = '<div class="guide-board" data-guide-board><div class="gb-posts">' +
    '<p class="gb-content-status" data-guide-content-status role="status">공략을 불러오는 중…</p></div></div>';
  const document = createDocument(html);
  const calls = [];
  const events = [];
  const context = vm.createContext({
    document,
    fetch: (url, options) => { calls.push({url, options}); return fetchImpl(url, options); },
    Event: class { constructor(type) { this.type = type; } },
    dispatchEvent: (event) => { events.push(event.type); return true; },
    console, setTimeout, clearTimeout,
    Promise,
  });
  vm.runInContext(loaderSrc, context);
  const posts = () => document.querySelector("[data-guide-board] .gb-posts");
  return {document, context, calls, events, posts};
}

test("guide-content.js: content/guide-board.json을 cache:no-cache로 읽어 .gb-posts에 렌더하고 준비 이벤트를 보낸다", async () => {
  let resolveFetch;
  const {context, calls, events, posts} = loaderContext(() => new Promise((resolve) => { resolveFetch = resolve; }));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "content/guide-board.json");
  assert.equal(calls[0].options.cache, "no-cache");
  assert.equal(posts().dataset.guideContentState, "loading");
  assert.ok(posts().textContent.includes("공략을 불러오는 중"));

  resolveFetch({ok: true, json: () => Promise.resolve(content)});
  const result = await context.pokecatchGuideContent.ready;
  assert.equal(result.ok, true);
  assert.equal(result.cards, content.cards.length);
  assert.equal(result.updatedAt, content.updatedAt);
  assert.equal(posts().dataset.guideContentState, "ready");
  assert.equal(posts().dataset.guideContentUpdatedAt, content.updatedAt);
  assert.deepEqual(events, ["pokecatch-guide-content-ready"]);
  assert.equal(posts().querySelector("#guide-update-notes") !== null, true);
  assert.equal(posts().querySelector("#guide-update-notes #guide-patch-06354") !== null, true, "patch card nested inside update-notes");
  assert.equal(posts().querySelectorAll("details.gb-post").length, content.cards.length);
  assert.equal(posts().querySelectorAll("[data-guide-content-status]").length, 0);
  assert.equal(posts().querySelector("#guide-type-top5 article.t5-card") !== null, true);
  assert.equal(context.pokecatchGuideContent.renderCards(content), renderCards(content));
  assert.equal(context.pokecatchGuideContent.dataUrl, "content/guide-board.json");
});

test("guide-content.js: fetch 실패·HTTP 오류에서는 안내와 '다시 불러오기'를 보여 주고, 재시도하면 정상 렌더한다", async () => {
  let attempt = 0;
  const {context, calls, events, posts} = loaderContext(() => {
    attempt += 1;
    if (attempt === 1) return Promise.reject(new Error("offline"));
    if (attempt === 2) return Promise.resolve({ok: false, status: 500, json: () => Promise.resolve(null)});
    return Promise.resolve({ok: true, json: () => Promise.resolve(content)});
  });
  const first = await context.pokecatchGuideContent.ready;
  assert.equal(first.ok, false);
  assert.match(first.error, /offline/);
  assert.equal(posts().dataset.guideContentState, "error");
  assert.ok(posts().textContent.includes("공략을 불러오지 못했어요"));
  assert.ok(posts().textContent.includes("file://"), "로컬 파일 안내");
  const retry = posts().querySelector("[data-guide-content-retry]");
  assert.ok(retry, "retry button");

  retry.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls.length, 2);
  assert.equal(posts().dataset.guideContentState, "error");
  assert.ok(posts().textContent.includes("공략을 불러오지 못했어요"), "HTTP 500도 같은 안내");

  posts().querySelector("[data-guide-content-retry]").click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls.length, 3);
  assert.equal(calls[2].options.cache, "no-cache");
  assert.equal(posts().dataset.guideContentState, "ready");
  assert.equal(posts().querySelectorAll("details.gb-post").length, content.cards.length);
  assert.deepEqual(events, ["pokecatch-guide-content-ready"]);
});

test("guide-board.js: pokecatchGuideContent.ready 전에는 초기화하지 않고, 렌더 완료(ok) 뒤에 필터를 연다", async () => {
  const filtersWrap = {hidden: true};
  const board = {
    querySelector: (sel) => (sel === ".gb-filters" ? filtersWrap : null),
    querySelectorAll: () => [],
    parentElement: {querySelector: () => null},
  };
  const listeners = {};
  const document = {
    querySelector: (sel) => (sel === "[data-guide-board]" ? board : null),
    getElementById: () => null,
    createElement: () => ({}),
    body: {append() {}},
    title: "포케캐치 가이드",
    execCommand: () => true,
  };
  const window = {addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); }};
  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });
  const context = vm.createContext({
    document, window, location: {hash: "", origin: "https://lppresident.github.io", pathname: "/pokecatch-extension/"},
    console, setTimeout, clearTimeout,
    pokecatchGuideContent: {ready, renderCards: () => ""},
    addEventListener: window.addEventListener,
    dispatchEvent: (event) => { for (const fn of listeners[event.type] || []) fn(event); return true; },
  });
  vm.runInContext(boardJs, context);
  assert.equal(filtersWrap.hidden, true, "must wait for content ready");
  assert.ok((listeners["pokecatch-guide-content-ready"] || []).length >= 1);
  resolveReady({ok: true});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(filtersWrap.hidden, false, "initialized after ready");

  // 실패(ok:false)로 끝나면 게시판 초기화를 하지 않는다(안내·재시도는 guide-content.js가 맡는다).
  const filtersWrap2 = {hidden: true};
  const board2 = {querySelector: (sel) => (sel === ".gb-filters" ? filtersWrap2 : null), querySelectorAll: () => [], parentElement: {querySelector: () => null}};
  const listeners2 = {};
  const window2 = {addEventListener: (type, fn) => { (listeners2[type] ||= []).push(fn); }};
  const context2 = vm.createContext({
    document: {querySelector: (sel) => (sel === "[data-guide-board]" ? board2 : null), getElementById: () => null, createElement: () => ({}), body: {append() {}}, title: "t", execCommand: () => true},
    window: window2, location: {hash: "", origin: "", pathname: "/"},
    console, setTimeout, clearTimeout,
    pokecatchGuideContent: {ready: Promise.resolve({ok: false}), renderCards: () => ""},
    addEventListener: window2.addEventListener,
    dispatchEvent: () => true,
  });
  vm.runInContext(boardJs, context2);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(filtersWrap2.hidden, true);
});

test("스크립트 4종과 navigation.js가 콘텐츠 렌더 완료를 기다리도록 연결돼 있다", () => {
  for (const file of ["guide-board.js", "type-top5.js", "type-stat-top5.js", "type-rankings.js"]) {
    const src = read(file);
    assert.ok(src.includes("globalThis.pokecatchGuideContent"), file);
    assert.ok(src.includes('"pokecatch-guide-content-ready"'), file);
    assert.ok(src.includes("typeof loader.ready?.then"), file);
  }
  assert.ok(read("navigation.js").includes('window.addEventListener("pokecatch-guide-content-ready", showGuideSection);'));
});

test("버전 분리: site-version.json == index.html 푸터 사이트 배지, 확장 버전 표기는 extension_version 그대로", () => {
  const siteVersion = JSON.parse(read("site-version.json")).version;
  assert.match(siteVersion, /^\d{4}\.\d{2}\.\d{2}$/);
  assert.ok(rawIndex.includes(`data-site-version title="사이트(페이지·스크립트) 버전 — 확장 프로그램 버전과 별개">v${siteVersion}<`));
  const manifestVersion = JSON.parse(read("extension/manifest.json")).version;
  assert.equal(JSON.parse(read("downloads/extension-version.json")).version, manifestVersion);
  assert.ok(rawIndex.includes(`class="nav-ver" aria-label="최신 버전">v${manifestVersion}<`));
  assert.ok(rawIndex.includes(`class="version-badge" title="최신 버전">v${manifestVersion}<`));
  assert.notEqual(siteVersion, manifestVersion);
});

test("scripts/archive-release.sh: 확장 설치 파일이 그대로면 새 릴리즈를 만들지 않는 분기와 문법이 맞다", () => {
  const sh = read("scripts/archive-release.sh");
  assert.ok(sh.includes("same_install_files"));
  assert.ok(sh.includes("설치 파일 변경 없음(사이트 코드·콘텐츠 변경만)"));
  assert.ok(sh.includes("확장 버전(manifest.json·extension-version.json·Safari @version)을 올리세요."));
  const res = spawnSync("bash", ["-n", path.join(root, "scripts/archive-release.sh")], {encoding: "utf8"});
  assert.equal(res.status, 0, res.stderr);
});

// --- verify-release.py: 사이트 코드·콘텐츠만 바꾸면 확장 버전을 올리지 않아도 통과해야 한다 ---
const releaseVersion = JSON.parse(read("extension/manifest.json")).version;
const currentSiteVersion = JSON.parse(read("site-version.json")).version;
const bumpedSiteVersion = "2099.01.01";

function makeVerifyFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pkc-verify-"));
  const copy = (rel) => fs.cpSync(path.join(root, rel), path.join(dir, rel), {recursive: true});
  fs.mkdirSync(path.join(dir, "scripts"), {recursive: true});
  fs.mkdirSync(path.join(dir, "downloads"), {recursive: true});
  copy("index.html");
  copy("site-version.json");
  copy("content");
  copy("extension");
  copy("scripts/verify-release.py");
  for (const name of ["extension-version.json", "pokecatch-guide-extension.zip", "pokecatch-guide-safari.user.js"]) {
    fs.copyFileSync(path.join(root, "downloads", name), path.join(dir, "downloads", name));
  }
  for (const name of ["guide-content.js", "guide-board.js", "type-top5.js", "type-stat-top5.js", "type-rankings.js", "navigation.js"]) {
    fs.copyFileSync(path.join(root, name), path.join(dir, name));
  }
  return dir;
}
function runVerify(dir) {
  const env = {...process.env, PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH || ""}`};
  const res = spawnSync("python3", [path.join(dir, "scripts", "verify-release.py")], {encoding: "utf8", env});
  return res;
}
function editFixture(dir, rel, fn) {
  const file = path.join(dir, rel);
  fs.writeFileSync(file, fn(fs.readFileSync(file, "utf8")));
}

test("verify-release.py: 사이트 버전만 올린 변경·콘텐츠 카드만 추가한 변경은 확장 버전을 그대로 둬도 통과한다", () => {
  const dir = makeVerifyFixture();
  try {
    const base = runVerify(dir);
    assert.equal(base.status, 0, base.stderr);
    assert.ok(base.stdout.includes(`확장 v${releaseVersion} · 사이트 v${currentSiteVersion}`));
    const baseCount = Number(base.stdout.match(/(\d+) content cards/)[1]);
    assert.equal(baseCount, content.cards.length);

    // ① 사이트 코드 변경: 사이트 버전만 올린다(확장 버전·ZIP·Safari 그대로).
    editFixture(dir, "site-version.json", () => `{"version":"${bumpedSiteVersion}"}\n`);
    editFixture(dir, "index.html", (s) => s.replace(`>v${currentSiteVersion}<`, `>v${bumpedSiteVersion}<`));
    const siteBump = runVerify(dir);
    assert.equal(siteBump.status, 0, siteBump.stderr);
    assert.ok(siteBump.stdout.includes(`확장 v${releaseVersion} · 사이트 v${bumpedSiteVersion}`));

    // ② 콘텐츠만 추가: 버전 범프 없이(content/guide-board.json만 수정) 통과.
    editFixture(dir, "content/guide-board.json", (s) => {
      const data = JSON.parse(s);
      data.cards.splice(2, 0, {
        id: "guide-new-test-card",
        category: "ranking",
        html: '<details class="gb-post" id="guide-new-test-card" data-guide-category="ranking"><summary><strong>새 공략</strong></summary><div class="gb-body"><p>테스트</p></div></details>',
      });
      data.updatedAt = "2026-12-31T09:00:00+09:00";
      return JSON.stringify(data, null, 2) + "\n";
    });
    const contentOnly = runVerify(dir);
    assert.equal(contentOnly.status, 0, contentOnly.stderr);
    assert.equal(Number(contentOnly.stdout.match(/(\d+) content cards/)[1]), baseCount + 1);
    assert.ok(contentOnly.stdout.includes(`확장 v${releaseVersion} · 사이트 v${bumpedSiteVersion}`), "확장·사이트 버전을 올리지 않았다");
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test("verify-release.py: 확장 표기가 어긋나거나, 카드가 index.html에 남거나, 사이트 버전 배지가 다르면 실패한다", () => {
  const cases = [
    ["확장 버전 표기 불일치", "index.html", (s) => s.replace(`class="nav-ver" aria-label="최신 버전">v${releaseVersion}<`, 'class="nav-ver" aria-label="최신 버전">v99.0.0<')],
    ["사이트 버전 배지 불일치", "site-version.json", () => `{"version":"${bumpedSiteVersion}"}\n`],
    ["카드가 index.html에 남음", "index.html", (s) => s.replace('<div class="gb-posts">', '<div class="gb-posts"><details class="gb-post" id="guide-x" data-guide-category="ranking"></details>')],
    ["콘텐츠 JSON id 중복", "content/guide-board.json", (s) => { const d = JSON.parse(s); d.cards.push({...d.cards[1]}); return JSON.stringify(d); }],
  ];
  for (const [name, rel, fn] of cases) {
    const dir = makeVerifyFixture();
    try {
      editFixture(dir, rel, fn);
      const res = runVerify(dir);
      assert.notEqual(res.status, 0, name + " must fail verify-release.py");
    } finally {
      fs.rmSync(dir, {recursive: true, force: true});
    }
  }
});

test("verify-release.py 실제 저장소에서 통과한다", () => {
  const env = {...process.env, PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH || ""}`};
  const out = execFileSync("python3", [path.join(root, "scripts", "verify-release.py")], {encoding: "utf8", env});
  assert.ok(out.startsWith(`확장 v${releaseVersion} · 사이트 `));
  assert.match(out, /사이트 v\d{4}\.\d{2}\.\d{2}: (\d+) ZIP files match, \d+ content cards \(\d+ nested\)/);
  const sourceFiles = fs.readdirSync(path.join(root, "extension"), {recursive: true, withFileTypes: true});
  assert.equal(Number(out.match(/(\d+) ZIP files match/)[1]), sourceFiles.filter(file => file.isFile()).length);
  assert.equal(Number(out.match(/(\d+) content cards/)[1]), content.cards.length);
});


test("공략 응답이 비어 있거나 스키마가 틀리면 준비 이벤트 대신 오류를 표시한다", async () => {
  for (const payload of [{schemaVersion:2, cards:content.cards}, {schemaVersion:1, cards:[]}]) {
    const {context, events, posts} = loaderContext(async () => ({ok:true, json:async () => payload}));
    assert.equal((await context.pokecatchGuideContent.ready).ok, false);
    assert.equal(posts().dataset.guideContentState, "error");
    assert.deepEqual(events, []);
  }
});

test("스탯 데이터 로딩 실패 후 탭을 바꿔도 공격 결과를 스탯으로 보여주지 않는다", async () => {
  const document = createDocument('<section id="type-rankings"><button data-trs-mode="stat">스탯</button><p id="trs-status"></p><div id="trs-view"></div></section>');
  const context = vm.createContext({document, fetch: async () => { throw new Error("offline"); }});
  vm.runInContext(read("type-rankings.js"), context);
  await new Promise(resolve => setTimeout(resolve, 0));
  document.querySelector("#trs-view").innerHTML = "<p>공격 결과</p>";
  document.querySelector("[data-trs-mode]").click();
  assert.equal(document.querySelector("#trs-view").textContent, "");
  assert.match(document.querySelector("#trs-status").textContent, /불러오지 못했어요/);
});
