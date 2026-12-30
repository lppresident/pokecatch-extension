const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {createDocument, Element} = require("./helpers/mini-dom.cjs");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

// v(2026-12-30): 사이트 상단 탭별 딥링크 주소.
//  · 기존 해시 라우팅(#briefing 등)은 그대로 두고, 탭마다 경로 주소(<슬러그>/)를 추가했다.
//  · 각 슬러그 폴더의 index.html 스텁은 정적 GitHub Pages에서 ../#<해시>로 보낸다(쿼리 보존·noscript 폴백·상대경로).
//  · navigation.js가 각 탭 섹션 헤더 오른쪽에 '링크 복사' 버튼을 붙여 지금 탭의 경로 주소를 복사한다.

const ORIGIN = "https://lppresident.github.io/pokecatch-extension/";
const TABS = [
  {id: "briefing", slug: "briefing", label: "오늘 브리핑"},
  {id: "locations", slug: "locations", label: "맵·포켓몬 찾기"},
  {id: "mega-tiers", slug: "mega-tiers", label: "메가·전설"},
  {id: "type-rankings", slug: "rankings", label: "18타입 랭킹"},
  {id: "guides", slug: "guides", label: "공략 게시판"},
  {id: "extension", slug: "download", label: "확장 다운로드"},
];

const rawIndex = read("index.html");
const navSrc = read("navigation.js");
const improvementsCss = read("site-improvements.css");

function navBlock() {
  const start = rawIndex.indexOf('<nav class="guide-nav"');
  return rawIndex.slice(start, rawIndex.indexOf("</nav>", start));
}

// --- 정적 구조 검사 ---

test("탭 6개마다 슬러그 폴더의 index.html 스텁이 있고, 메타 refresh·스크립트·링크가 모두 ../#<해시>로 보낸다", () => {
  for (const tab of TABS) {
    const file = path.join(root, tab.slug, "index.html");
    assert.ok(fs.existsSync(file), `missing stub: ${tab.slug}/index.html`);
    const stub = fs.readFileSync(file, "utf8");
    assert.ok(stub.includes(`<title>${tab.label} · 포케캐치 가이드</title>`), tab.slug);
    assert.ok(stub.includes(`<meta http-equiv="refresh" content="0; url=../#${tab.id}">`), tab.slug + " meta refresh");
    assert.ok(stub.includes(`location.replace("../" + location.search + "#${tab.id}");`), tab.slug + " script redirect");
    assert.ok(stub.includes(`<noscript>`), tab.slug + " noscript");
    assert.ok(stub.includes(`<a href="../#${tab.id}">${tab.label}</a>`), tab.slug + " link fallback");
    // 상대경로만 쓴다(절대 경로·도메인 없음) — Pages 하위 경로·로컬 file://에서도 같은 폴더의 루트로 간다.
    assert.ok(!/(?:href|src)="\//.test(stub), tab.slug + " root-absolute path");
    assert.ok(!/lppresident\.github\.io|\/pokecatch-extension\//.test(stub), tab.slug + " absolute site url");
    // 스텁 폴더에는 index.html만 둔다.
    assert.deepEqual(fs.readdirSync(path.join(root, tab.slug)), ["index.html"], tab.slug + " extra files");
  }
  // 슬러그가 확장 소스·다운로드·자산 폴더를 가리키지 않는다(확장 ZIP 구성 불변).
  const reserved = new Set(["extension", "downloads", "assets", "content", "scripts", "tests", "docs", "guide", "site"]);
  for (const tab of TABS) assert.ok(!reserved.has(tab.slug), tab.slug);
  assert.ok(!fs.existsSync(path.join(root, "extension", "index.html")), "stub must not land in extension source");
});

test("스텁 스크립트를 실행하면 쿼리스트링을 보존한 ../?<query>#<해시>로 replace한다", () => {
  for (const tab of TABS) {
    const stub = read(`${tab.slug}/index.html`);
    const script = stub.match(/<script>([\s\S]*?)<\/script>/)[1];
    for (const search of ["", "?tab=rankings", "?from=share&x=1"]) {
      const calls = [];
      vm.runInNewContext(script, {location: {search, replace: (url) => calls.push(url)}});
      assert.deepEqual(calls, [`../${search}#${tab.id}`], `${tab.slug} ${search}`);
    }
  }
});

test("스텁의 대상 해시는 index.html의 실제 섹션이자 상단 탭 링크이고, navigation.js의 표와 슬러그가 같다", () => {
  const navHashes = [...navBlock().matchAll(/<a href="#([a-z-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(navHashes, TABS.map((t) => t.id), "상단 탭 6개");
  const nav = navBlock();
  assert.ok(!/href="(?!\/?#?)/.test(nav.replace(/<a href="#[a-z-]+"/g, "")), "탭 링크는 해시 링크 그대로");
  for (const tab of TABS) {
    assert.ok(rawIndex.includes(`<section id="${tab.id}"`), `section ${tab.id}`);
    assert.ok(nav.includes(`<a href="#${tab.id}"`), `nav link #${tab.id}`);
    assert.ok(navSrc.includes(`${tab.id.includes("-") ? `"${tab.id}"` : tab.id}: { slug: "${tab.slug}", label: "${tab.label}" }`), `tabDeepLinks ${tab.id}`);
  }
  const mapped = [...navSrc.matchAll(/"?([a-z-]+)"?: \{ slug: "([a-z-]+)", label: "([^"]+)" \}/g)].map((m) => [m[1], m[2], m[3]]);
  assert.deepEqual(mapped, TABS.map((t) => [t.id, t.slug, t.label]));
  assert.equal(new Set(TABS.map((t) => t.slug)).size, TABS.length, "슬러그 중복 없음");
});

test("링크 복사 버튼은 index.html 마크업이 아니라 JS로 붙이고, CSS에 데스크톱·모바일 규칙이 있다", () => {
  assert.ok(!rawIndex.includes("section-link-copy"), "버튼 마크업은 index.html에 없다");
  assert.doesNotMatch(rawIndex, /<button[^>]*>\s*링크 복사\s*<\/button>/, "버튼은 navigation.js가 추가한다");
  assert.ok(navSrc.includes("function addTabLinkCopyButtons()"));
  assert.ok(improvementsCss.includes(".section-link-copy { margin-left: auto;"));
  assert.ok(improvementsCss.includes('.section-link-copy[data-state="copied"]'));
  assert.ok(improvementsCss.includes('.section-link-copy[data-state="failed"]'));
  assert.ok(/@media \(max-width: 580px\) \{\n  \.section-link-copy \{ min-height: 36px;/.test(improvementsCss));
});

// --- navigation.js 런타임(미니 DOM) ---

if (typeof Element.prototype.scrollIntoView !== "function") {
  Element.prototype.scrollIntoView = function () { this._scrolledIntoView = true; };
}
if (typeof Element.prototype.select !== "function") {
  Element.prototype.select = function () {};
}
// 미니 DOM 보완: 브라우저에서는 <a href="#briefing">의 a.hash가 "#briefing"이다(navigation.js가 aria-current 판정에 쓴다).
if (!("hash" in Element.prototype)) {
  Object.defineProperty(Element.prototype, "hash", {
    configurable: true,
    get() {
      const href = this.getAttribute("href") || "";
      const at = href.indexOf("#");
      return at < 0 ? "" : href.slice(at);
    },
  });
}

// 미니 DOM 보완: 'main > section[id]'에서 ' > '를 자손 결합자로 읽는 문제를 바로잡는다(closest가 엉뚱한 하위 섹션을 잡지 않게).
const miniClosest = Element.prototype.closest;
Element.prototype.closest = function (selector) {
  if (selector === "main > section[id]") {
    for (let node = this; node && node.nodeType === 1; node = node.parentElement) {
      if (node.tagName === "SECTION" && node.id && node.parentElement?.tagName === "MAIN") return node;
    }
    return null;
  }
  return miniClosest.call(this, selector);
};

const BODY = `
<header class="top" id="top">
  <nav class="guide-nav" aria-label="가이드 메뉴">
    <a href="#briefing">오늘 브리핑</a>
    <a href="#locations">맵·포켓몬 찾기</a>
    <a href="#mega-tiers">메가·전설</a>
    <a href="#type-rankings">18타입 랭킹</a>
    <a href="#guides">공략 게시판</a>
    <a href="#extension" class="nav-download">확장 다운로드<span class="nav-ver" aria-label="최신 버전">v0.5.9</span></a>
  </nav>
</header>
<main class="wrap">
  <section id="locations" class="location-search" data-location-search><div class="section-head"><h2 id="locations-title">맵·포켓몬 찾기</h2></div></section>
  <section id="briefing" aria-labelledby="brief-title">
    <div class="section-head"><div><p class="eyebrow">DAILY BRIEFING</p><h2 id="brief-title">오늘의 파밍 브리핑</h2></div><p id="brief-date" class="muted"></p></div>
  </section>
  <section id="mega-tiers" aria-labelledby="mega-title"><div class="section-head"><h2 id="mega-title">메가·전설</h2></div></section>
  <section id="type-rankings" aria-labelledby="type-rankings-title"><div class="section-head"><h2 id="type-rankings-title">18타입 랭킹</h2></div></section>
  <section id="guides" aria-labelledby="guides-title">
    <div class="section-head"><h2 id="guides-title">공략 게시판</h2></div>
    <nav class="guide-subnav" aria-label="공략 종류"><a href="#guides">전체</a><a href="#expeditions">지하탐험</a></nav>
    <div class="guide-board" data-guide-board><div class="gb-posts"><p data-guide-content-status role="status">공략을 불러오는 중…</p></div></div>
    <details class="gb-legacy fold"><summary>이전 공략 더 보기</summary></details>
    <section id="expeditions" aria-labelledby="exp-title"><div class="section-head"><div><p class="eyebrow">EXPEDITIONS</p><h2 id="exp-title">지하통로 탐험 추천</h2></div></div></section>
  </section>
  <section id="extension" aria-labelledby="extension-title">
    <div class="section-head"><div><h2 id="extension-title">포케캐치 가이드 확장 프로그램</h2></div><span class="version-badge" title="최신 버전">v0.5.9</span></div>
  </section>
</main>`;

function runNav({hash = "", search = "", clipboard, execCommand} = {}) {
  const doc = createDocument(BODY);
  // 미니 DOM은 'main > section'의 ' > '를 자손 결합자로 읽으므로 직계 자식만 고른다.
  const all = doc.querySelectorAll.bind(doc);
  doc.querySelectorAll = (selector) => selector === "main > section[id]"
    ? all("section[id]").filter((section) => section.parentElement?.tagName === "MAIN")
    : all(selector);
  doc.baseURI = ORIGIN;
  doc.execCommand = execCommand ?? (() => true);
  const listeners = {};
  const log = {scrollTo: [], replaceState: [], prompt: []};
  const parsed = new URL(ORIGIN + search + hash);
  const location = {hash: parsed.hash, search: parsed.search, href: parsed.href, origin: parsed.origin, pathname: parsed.pathname};
  const history = {replaceState: (...args) => { log.replaceState.push(args); }};
  const window = {
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
    scrollTo: (options) => log.scrollTo.push(options),
    prompt: (message, value) => log.prompt.push([message, value]),
  };
  const sandbox = {
    document: doc, window, location, history, URL, console, setTimeout, clearTimeout,
    HTMLDetailsElement: class HTMLDetailsElement {},
  };
  if (clipboard !== undefined) sandbox.navigator = {clipboard};
  vm.createContext(sandbox);
  vm.runInContext(navSrc, sandbox);
  const fire = (type, event = {type}) => { for (const fn of listeners[type] || []) fn(event); };
  const visibleSections = () => [...doc.querySelectorAll("main > section[id]")].filter((s) => !s.hidden).map((s) => s.id);
  const currentNav = () => doc.querySelectorAll(".guide-nav a").filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.hash);
  return {doc, location, log, fire, visibleSections, currentNav, listeners};
}

test("해시 없는 루트: #briefing 탭을 보여 주고 주소창에 #briefing을 남긴다(replaceState, history 추가 없음)", () => {
  const nav = runNav({});
  assert.deepEqual(nav.visibleSections(), ["briefing"]);
  assert.deepEqual(nav.currentNav(), ["#briefing"]);
  assert.deepEqual(nav.log.replaceState, [[null, "", "#briefing"]]);
  assert.equal(nav.log.scrollTo.length, 1);
});

test("기존 해시 주소는 그대로 그 탭을 열고, hashchange 탭 전환 때 화면·aria-current가 따라 바뀐다", () => {
  for (const tab of TABS) {
    const nav = runNav({hash: "#" + tab.id});
    assert.deepEqual(nav.visibleSections(), [tab.id], tab.id);
    assert.deepEqual(nav.currentNav(), ["#" + tab.id], tab.id);
    assert.deepEqual(nav.log.replaceState, [], "해시가 있으면 주소를 바꾸지 않는다");
  }
  const nav = runNav({hash: "#briefing"});
  nav.location.hash = "#type-rankings";
  nav.fire("hashchange");
  assert.deepEqual(nav.visibleSections(), ["type-rankings"]);
  assert.deepEqual(nav.currentNav(), ["#type-rankings"]);
  assert.equal(nav.location.hash, "#type-rankings");

  nav.location.hash = "#mega-tiers";
  nav.fire("hashchange");
  nav.location.hash = "#locations";
  nav.fire("hashchange");
  nav.location.hash = "#extension";
  nav.fire("hashchange");
  assert.deepEqual(nav.visibleSections(), ["extension"]);
  assert.deepEqual(nav.currentNav(), ["#extension"]);

  // 모르는 해시는 해시를 건드리지 않고 브리핑으로 떨어진다(예전과 같음).
  const unknown = runNav({hash: "#no-such-tab"});
  assert.deepEqual(unknown.visibleSections(), ["briefing"]);
  assert.deepEqual(unknown.log.replaceState, []);
});

test("공략 게시판 해시(#expeditions·공략 카드)는 해시 라우팅과 콘텐츠 렌더 완료 이벤트에서 동작한다", () => {
  const sub = runNav({hash: "#expeditions"});
  assert.deepEqual(sub.visibleSections(), ["guides"]);
  assert.equal(sub.doc.getElementById("expeditions").hidden, false);
  assert.equal(sub.doc.querySelector("[data-guide-board]").hidden, true);
  assert.equal(sub.doc.querySelector(".guide-subnav").hidden, false);
  assert.equal(sub.doc.querySelector(".gb-legacy").hidden, true);

  // 카드(#guide-…)는 content/guide-board.json 렌더 전에는 없으므로 브리핑으로 떨어졌다가,
  // pokecatch-guide-content-ready 뒤 다시 라우팅되어 공략 게시판과 카드를 연다.
  const card = runNav({hash: "#guide-type-top5"});
  assert.deepEqual(card.visibleSections(), ["briefing"], "렌더 전");
  const posts = card.doc.querySelector(".gb-posts");
  posts.innerHTML = '<details class="gb-post" id="guide-type-top5" data-guide-category="ranking"><summary>공략 카드</summary></details>';
  card.fire("pokecatch-guide-content-ready");
  assert.deepEqual(card.visibleSections(), ["guides"], "렌더 완료 후");
  assert.equal(card.doc.querySelector("[data-guide-board]").hidden, false);
  assert.equal(card.doc.querySelector(".guide-subnav").hidden, true);
  const target = card.doc.getElementById("guide-type-top5");
  assert.equal(target._scrolledIntoView, true, "카드로 스크롤");
  assert.ok((card.listeners["pokecatch-guide-content-ready"] || []).length >= 1);
});

test("탭 섹션 헤더마다 '링크 복사' 버튼이 하나씩 붙고, 지금 탭의 경로 주소(…/<슬러그>/)를 담는다", () => {
  const nav = runNav({});
  const buttons = nav.doc.querySelectorAll(".section-link-copy");
  assert.equal(buttons.length, TABS.length);
  for (const tab of TABS) {
    const section = nav.doc.getElementById(tab.id);
    const head = section.querySelector(".section-head");
    const button = head.querySelector(`[data-tab-link-copy="${tab.id}"]`);
    assert.ok(button, tab.id);
    assert.equal(button.tagName, "BUTTON");
    assert.equal(button.type, "button");
    assert.equal(button.dataset.tabUrl, ORIGIN + tab.slug + "/");
    assert.equal(button.getAttribute("aria-label"), `${tab.label} 탭 주소 복사`);
    assert.equal(button.textContent, "링크 복사");
    // 헤더 오른쪽 끝(이미 오른쪽에 붙는 날짜·버전 배지 바로 앞)에 둔다.
    const last = head.lastElementChild;
    assert.equal(last.tagName, tab.id === "briefing" ? "P" : tab.id === "extension" ? "SPAN" : "BUTTON", tab.id);
    assert.equal(head.children.length, tab.id === "briefing" || tab.id === "extension" ? 3 : 2, tab.id);
    if (tab.id !== "briefing" && tab.id !== "extension") assert.equal(head.firstElementChild.tagName, "H2", tab.id);
  }
  assert.equal(nav.doc.getElementById("briefing").querySelector(".section-head").lastElementChild.id, "brief-date");
  assert.equal(nav.doc.getElementById("extension").querySelector(".section-head").lastElementChild.className, "version-badge");
  assert.equal(nav.doc.getElementById("expeditions").querySelector(".section-link-copy"), null, "하위 섹션에는 붙이지 않는다");
});

test("링크 복사 클릭: 클립보드에 경로 주소를 쓰고 '주소 복사됨 ✓' 뒤 원래 문구로 돌아온다", async () => {
  const written = [];
  const nav = runNav({clipboard: {writeText: (text) => { written.push(text); return Promise.resolve(); }}});
  const button = nav.doc.querySelector('[data-tab-link-copy="type-rankings"]');
  button.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(written, [ORIGIN + "rankings/"]);
  assert.equal(button.dataset.state, "copied");
  assert.equal(button.textContent, "주소 복사됨 ✓");
  await new Promise((resolve) => setTimeout(resolve, 1950));
  assert.equal(button.textContent, "링크 복사");
  assert.equal(button.getAttribute("data-state"), null);
});

test("클립보드 실패: 예전 복사(execCommand)로 한 번 더 시도하고, 그래도 실패하면 주소를 prompt로 띄운다", async () => {
  const legacyOk = runNav({clipboard: {writeText: () => Promise.reject(new Error("denied"))}, execCommand: () => true});
  const okButton = legacyOk.doc.querySelector('[data-tab-link-copy="extension"]');
  okButton.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(okButton.dataset.state, "copied");
  assert.deepEqual(legacyOk.log.prompt, []);

  const failed = runNav({clipboard: {writeText: () => Promise.reject(new Error("denied"))}, execCommand: () => false});
  const failButton = failed.doc.querySelector('[data-tab-link-copy="extension"]');
  failButton.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(failButton.dataset.state, "failed");
  assert.equal(failButton.textContent, "복사 실패");
  assert.deepEqual(failed.log.prompt, [["이 주소를 복사하세요", ORIGIN + "download/"]]);
});


test("클립보드 호출과 구식 복사가 동기 예외를 내도 주소를 표시하고 임시 textarea를 제거한다", async () => {
  const {doc, log} = runNav({
    clipboard:{writeText() { throw new Error("blocked"); }},
    execCommand() { throw new Error("not supported"); },
  });
  doc.querySelector('[data-tab-link-copy="briefing"]').click();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(log.prompt.length, 1);
  assert.equal(doc.querySelector("textarea"), null);
});
