// v0.5.20 (이슈 #118): 확장 팝업 8번째 탭 '공략' — 공략 게시판 웹뷰(iframe).
// 크롬 확장 팝업은 https://lppresident.github.io/pokecatch-extension/guides/ 를 iframe으로 띄우고,
// Safari 유저스크립트(인게임 패널)는 게임 페이지 CSP(frame-src 'self')·chrome shim(tabs.create 없음) 때문에
// iframe 대신 내장 공략을 렌더링한다.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const popupHtml = read("extension/popup.html");
const popupCss = read("extension/popup.css");
const popupJs = read("extension/popup.js");
const navSrc = read("extension/guide-navigation.js");
const manifest = JSON.parse(read("extension/manifest.json"));
const GUIDES_URL = "https://lppresident.github.io/pokecatch-extension/guides/";

// popup.js의 공략 게시판 블록만 떼어 VM에서 실제 동작을 본다.
function guidesBlock() {
  const start = popupJs.indexOf("/* ---------- 공략 게시판 탭");
  const end = popupJs.indexOf("initGuidesTab();", start);
  assert.ok(start > 0 && end > start, "guides block missing in popup.js");
  return popupJs.slice(start, end + "initGuidesTab();".length);
}

function makeElement(id) {
  const listeners = {};
  return {
    id, hidden: false, children: [], dataset: {},
    append(child) { child.parentElement = this; this.children.push(child); },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    querySelector(selector) {
      if (selector === "#guides-webview-frame") return this.children.find((c) => c.id === "guides-webview-frame") ?? null;
      return null;
    },
    click() { for (const fn of listeners.click ?? []) fn(); },
  };
}

function loadGuides({chrome, window} = {}) {
  const nodes = {
    "open-guides-site": makeElement("open-guides-site"),
    "open-guides-external": makeElement("open-guides-external"),
    "guides-webview-bar": makeElement("guides-webview-bar"),
    "guides-webview-host": makeElement("guides-webview-host"),
    "guides-webview-fallback": Object.assign(makeElement("guides-webview-fallback"), {hidden: true}),
  };
  const created = [];
  const document = {
    getElementById: (id) => nodes[id] ?? null,
    createElement(tag) { const el = {tagName: tag.toUpperCase()}; created.push(el); return el; },
  };
  const mountNativeGuide = host => { if (host.dataset.guidesWebview !== "native") {host.dataset.guidesWebview = "native"; host.append({tagName: "DIV"});} };
  const context = vm.createContext({document, chrome, window, URL, String, Boolean, mountNativeGuide});
  vm.runInContext(guidesBlock(), context);
  return {nodes, created, context, run: (code) => vm.runInContext(code, context)};
}

test("popup.html: 8번째 탭 '공략'(data-guide-tab=guides)과 공략 패널 — 항상 활성, 패널은 #main 밖, iframe은 정적 마크업에 없다(지연 생성)", () => {
  const bar = popupHtml.slice(popupHtml.indexOf('id="guide-tabs"'), popupHtml.indexOf("</nav>", popupHtml.indexOf('id="guide-tabs"')));
  const button = /<button[^>]*data-guide-tab="guides"[^>]*>([\s\S]*?)<\/button>/.exec(bar);
  assert.ok(button, "guides tab button missing");
  assert.equal(button[1].trim(), "공략");
  assert.ok(button[0].includes('id="open-guides"'));
  assert.ok(button[0].includes('role="tab"'));
  assert.ok(button[0].includes('aria-selected="false"'));
  assert.ok(button[0].includes('aria-controls="panel-guides"'));
  assert.ok(button[0].includes('aria-label="공략 게시판"') && button[0].includes('title="공략 게시판"'));
  assert.ok(!button[0].includes("disabled"), "공략 탭은 게임 연결과 무관하게 항상 활성");

  const p0 = popupHtml.indexOf('<section id="panel-guides"');
  const p1 = popupHtml.indexOf('<section id="lineup-editor"');
  assert.ok(p0 > popupHtml.indexOf("</main>"), "panel-guides must sit outside #main");
  assert.ok(p0 > popupHtml.indexOf('<section id="panel-typerank"') && p1 > p0);
  const panel = popupHtml.slice(p0, p1);
  assert.ok(panel.startsWith('<section id="panel-guides" class="guide-panel" role="tabpanel" aria-labelledby="open-guides" data-guide-panel="guides" hidden>'));
  assert.ok(panel.includes('<button type="button" id="open-guides-site" class="gv-open" title="공략 게시판을 새 탭에서 열기">사이트에서 열기 ↗</button>'));
  assert.ok(panel.includes('<div id="guides-webview-host" class="gv-host"></div>'));
  assert.ok(!panel.includes("<iframe"), "iframe은 탭을 처음 열 때 popup.js가 만든다");
  assert.ok(!popupHtml.includes("<iframe"), "정적 마크업에 iframe 없음");
});

test("popup.css: 8열 탭 바 + 웹뷰가 본문 높이를 채우는 flex 규칙", () => {
  assert.match(popupCss, /#guide-tabs\s*\{[^}]*grid-template-columns:\s*repeat\(8,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(popupCss, /#guide-tabs\s*\{[^}]*overflow:\s*hidden/);
  assert.match(popupCss, /#guide-body\[data-guide-embed\]\s*\{[^}]*display:\s*flex[^}]*flex-direction:\s*column[^}]*overflow:\s*hidden/);
  // 본문 접기(body[data-guide-collapsed])가 웹뷰 탭에서도 동작해야 한다(ID 선택자보다 우선).
  assert.match(popupCss, /body\[data-guide-collapsed\] #guide-body\[data-guide-embed\]\s*\{\s*display:\s*none/);
  assert.match(popupCss, /#guide-body\[data-guide-embed\]\s*>\s*#panel-guides\[data-guide-panel="guides"\]\s*\{[^}]*flex:\s*1 1 auto[^}]*min-height:\s*0/);
  assert.match(popupCss, /\.gv-host\s*\{[^}]*flex:\s*1 1 auto[^}]*min-height:\s*0/);
  assert.match(popupCss, /\.gv-frame\s*\{[^}]*width:\s*100%[^}]*height:\s*100%[^}]*border:\s*0/);
  assert.match(popupCss, /\.gv-native-tools\s*\{[^}]*display:\s*grid/);
});

test("guide-navigation: guideTabOrder에 guides가 8번째로 들어가고 게임 연결이 끊겨도 유지된다", () => {
  const order = /const guideTabOrder = (\[[^\]]+\]);/.exec(navSrc);
  assert.deepEqual(JSON.parse(order[1].replace(/'/g, '"')), ["current", "boss", "dex", "trade", "legends", "meter", "typerank", "guides"]);
  assert.ok(navSrc.includes('if (activeGuideTab !== "current" && activeGuideTab !== "boss" && activeGuideTab !== "typerank" && activeGuideTab !== "guides") setGuideTab("current");'));
  assert.ok(navSrc.includes('guideBody.toggleAttribute("data-guide-embed", tab === "guides")'));
  // 팝업 스크립트 순서: 탭 전환(guide-navigation) 다음에 popup.js가 온다.
  assert.ok(popupHtml.indexOf('src="guide-navigation.js"') < popupHtml.indexOf('src="popup.js"'));
});

test("popup.js: 크롬 확장에서는 탭을 처음 열 때만 iframe을 만들고 '사이트에서 열기'는 chrome.tabs.create로 연다", () => {
  const opened = [];
  const env = loadGuides({chrome: {tabs: {create: (info) => opened.push(info)}}, window: {open: () => { throw new Error("window.open should not be used"); }}});
  // 처음에는 iframe이 없다
  assert.equal(env.nodes["guides-webview-host"].children.length, 0);
  assert.equal(env.nodes["guides-webview-bar"].hidden, false);
  // 첫 활성화: iframe 한 번 생성
  env.run("loadGuidesWebview()");
  const frame = env.nodes["guides-webview-host"].children[0];
  assert.equal(env.nodes["guides-webview-host"].children.length, 1);
  assert.equal(frame.id, "guides-webview-frame");
  assert.equal(frame.className, "gv-frame");
  assert.equal(frame.src, GUIDES_URL);
  assert.equal(frame.title, "포케캐치 공략 게시판");
  assert.equal(frame.loading, "lazy");
  assert.equal(frame.referrerPolicy, "no-referrer");
  assert.equal(env.nodes["guides-webview-host"].dataset.guidesWebview, "loaded");
  // 다시 활성화해도 중복 생성하지 않는다
  env.run("loadGuidesWebview(); loadGuidesWebview();");
  assert.equal(env.nodes["guides-webview-host"].children.length, 1);
  // 상단 버튼: chrome.tabs.create({url})
  env.nodes["open-guides-site"].click();
  assert.deepEqual(JSON.parse(JSON.stringify(opened)), [{url: GUIDES_URL}]);
});

test("popup.js: Safari는 공략을 패널 내부에 렌더링하고 선택적 사이트 버튼은 window.open을 쓴다", () => {
  const opened = [];
  const env = loadGuides({
    chrome: {tabs: {query: async () => [], get: async () => null}},
    window: {open: (...args) => opened.push(args)},
  });
  assert.equal(env.nodes["guides-webview-bar"].hidden, false);
  assert.equal(env.nodes["guides-webview-host"].hidden, false);
  env.run("loadGuidesWebview()");
  env.run("loadGuidesWebview()");
  assert.equal(env.nodes["guides-webview-host"].children.length, 1);
  assert.equal(env.nodes["guides-webview-host"].dataset.guidesWebview, "native");
  env.nodes["open-guides-site"].click();
  assert.deepEqual(JSON.parse(JSON.stringify(opened)), [[GUIDES_URL, "_blank", "noopener"]]);
});

test("popup.js: 공략 탭은 게임 데이터를 읽지 않고(syncGuideContext), readGame의 1.5초 갱신도 #main을 건드리지 않는다", () => {
  assert.ok(popupJs.includes("const GUIDES_BOARD_URL = \"https://lppresident.github.io/pokecatch-extension/guides/\";"));
  assert.ok(popupJs.includes('const guidesWebviewSupported = typeof chrome !== "undefined" && typeof chrome?.tabs?.create === "function";'));
  assert.ok(popupJs.includes('} else if (activeGuideTab === "guides") {'));
  const sync = popupJs.slice(popupJs.indexOf("function syncGuideContext(tab) {"));
  assert.ok(sync.includes('if (tab === "guides") {') && sync.includes("loadGuidesWebview();"));
  assert.ok(!popupJs.includes('$("#open-guides").disabled'), "게임 연결/해제 코드가 공략 탭을 비활성화하지 않는다");
});

test("확장 CSP·매니페스트: frame 제한 없음(iframe 허용), host_permissions에 github.io 포함, 사파리 셰임은 tabs.create 없음", () => {
  const csp = manifest.content_security_policy.extension_pages;
  assert.ok(!/frame-src|child-src|default-src/.test(csp), "extension_pages CSP에 frame 제한이 없어야 한다: " + csp);
  assert.ok(csp.includes("connect-src https://lppresident.github.io"));
  assert.ok(manifest.host_permissions.includes("https://lppresident.github.io/pokecatch-extension/*"));
  // 사파리 유저스크립트의 chrome 셰임: tabs.query/get만 있고 create는 없다(popup.js가 이걸로 크롬/사파리를 가른다).
  const safari = read("downloads/pokecatch-guide-safari.user.js");
  assert.ok(safari.includes("tabs: {query: async () => [tab], get: async () => tab}"));
  assert.ok(!/tabs:\s*\{[^}]*create/.test(safari));
});

test("native Safari guide includes the packaged site cards, supports filtering, and expands sanitized content", () => {
  function element(tag) {
    const listeners = {};
    return {tag, children:[], dataset:{}, value:"", attrs:{},
      append(...children) {this.children.push(...children)},
      replaceChildren(){this.children=[]},
      setAttribute(k,v){this.attrs[k]=v},
      addEventListener(k,v){listeners[k]=v},
      fire(k){listeners[k]?.()},
    };
  }
  const ctx = vm.createContext({document:{createElement:element}});
  const dataSource = read("extension/native-guide-data.js");
  const native = read("extension/native-guide.js");
  vm.runInContext(dataSource + "\n" + native, ctx);
  const data = vm.runInContext("nativeGuideData", ctx);
  const site = JSON.parse(read("content/guide-board.json"));
  // 사이트 콘텐츠만 단독 배포(버전 범프 없음)할 때는 확장에 패키징된 오프라인 스냅샷을 다시 굽지 않는다(scripts/verify-release.py).
  // 스냅샷과 사이트 콘텐츠가 같은 시각이면 카드 목록까지 같아야 하고, 사이트가 더 새로우면 스냅샷은 유효한 이전 판이면 된다.
  if (data.updatedAt === site.updatedAt) {
    assert.equal(data.cards.length, site.cards.length);
    assert.deepEqual(Array.from(data.cards, (card) => card.id), site.cards.map((card) => card.id));
  } else {
    assert.ok(data.cards.length >= 38, "packaged snapshot cards: " + data.cards.length);
    assert.ok(Date.parse(data.updatedAt) <= Date.parse(site.updatedAt), "packaged snapshot must not be newer than site content");
    for (const id of ["guide-update-notes", "guide-daycare-v0640", "guide-type-stat-top5", "guide-type-top5"]) {
      assert.ok(data.cards.some((card) => card.id === id), "packaged snapshot missing " + id);
    }
  }
  assert.ok(data.cards.some(card => /<img[^>]+data-native-guide-img=/.test(card.body)));
  // v0.5.44 용량 다이어트: 큰 공략 이미지(assets/guide-*)는 스냅숏 art에 내장하지 않고 사이트 절대 URL로 연결한다.
  // 작은 아이콘·썸네일·메가 스프라이트만 data URI로 art에 남는다.
  const guideImages = data.cards.flatMap(card => [...(card.header + card.body).matchAll(/<img[^>]*>/g)].map(m => m[0]))
    .filter(tag => /data-native-guide-img="assets\/guide-/.test(tag));
  assert.ok(guideImages.length >= 20, "guide images: " + guideImages.length);
  for (const tag of guideImages) assert.match(data.fallbackArt[tag.match(/data-native-guide-img="([^"]+)"/)[1]], /^data:image\/webp;base64,/);
  assert.ok(guideImages.every(tag => / data-native-guide-full="https:\/\/lppresident\.github\.io\/pokecatch-extension\/assets\/guide-/.test(tag)));
  assert.ok(guideImages.every(tag => / loading="lazy"/.test(tag) && / decoding="async"/.test(tag)));
  assert.ok(Object.keys(data.art).length > 0, "icon artwork stays embedded");
  assert.ok(Object.keys(data.art).every(key => !key.startsWith("assets/guide-")), "large guide art must not be embedded");
  assert.ok(Object.values(data.art).every(uri => /^data:image\/(png|webp);base64,/.test(uri)));
  assert.ok(data.css.includes(".gb-post") && data.css.includes(".t5-card"));
  assert.ok(data.cards.every(card => !/<(?:script|iframe|object|embed|svg)\b|\son\w+="/i.test(card.body)));
  const host = element("host");
  ctx.host = host;
  vm.runInContext("mountNativeGuide(host); mountNativeGuide(host)",ctx);
  assert.equal(host.children.length,1);
  const [toolbar,posts] = host.children[0].children;
  const [search,filters] = toolbar.children;
  assert.ok(posts.children.length > 10);
  const card = posts.children[0];
  card.open = true; card.fire("toggle");
  assert.ok(card.children[1].innerHTML.length > 0);
  filters.children[1].fire("click");
  assert.equal(filters.children[1].attrs["aria-pressed"],"true");
  assert.ok(posts.children.length > 0);
  filters.children[0].fire("click");
  search.value = "아르세우스"; search.fire("input");
  assert.ok(posts.children.some(item => item.tag === "details"));
  search.value = "no-such-term-abc123"; search.fire("input");
  assert.equal(posts.children[0].textContent,"검색 결과가 없어요.");
  const safari = read("downloads/pokecatch-guide-safari.user.js");
  assert.ok(safari.includes(dataSource) && safari.includes(native));
});

test("rich Safari guide restores picture assets, original board markup and interactive ranking cards", async () => {
  const {createDocument} = require("./helpers/mini-dom.cjs");
  const document = createDocument('<div id="host"></div>');
  const ctx=vm.createContext({document, pokemonIcons:{icon:()=>document.createElement("span")}});
  for (const name of ["native-guide-data","native-guide-rankings","native-guide"]) vm.runInContext(read("extension/"+name+".js"),ctx);
  vm.runInContext('mountNativeGuide(document.querySelector("#host"))',ctx);
  const open = id => {
    const card=document.querySelector("#"+id);
    assert.ok(card,id); card.open=true;card.dispatchEvent({type:"toggle",target:card});
    return card;
  };
  const tower=open("guide-battle-tower-forms");
  const image=tower.querySelectorAll("img").find(img=>img.getAttribute("data-native-guide-img")?.includes("guide-1229"));
  assert.ok(image);
  assert.match(image.getAttribute("src"), /^data:image\/webp;base64,/);
  assert.equal(image.getAttribute("data-native-guide-full"), "https://lppresident.github.io/pokecatch-extension/assets/guide-1229/battle-tower-forms.webp");
  // 내장 아트 없이 사이트 URL 이미지도 경로 기준으로 확대 다이얼로그가 열린다.
  image.click();
  const zoomDialog = document.querySelector(".gv-native-image-dialog");
  assert.ok(zoomDialog, "guide-1229 확대 다이얼로그");
  assert.equal(zoomDialog.open, true);
  assert.ok(tower.querySelector(".gb-body"));
  const attack=open("guide-type-top5");
  assert.equal(attack.querySelectorAll("[data-t5-type]").filter(el=>!el.hidden).length,18);
  attack.querySelector('[data-t5-cat-filter="phys"]').click();
  assert.equal(attack.querySelectorAll('[data-t5-cat="phys"]').filter(el=>!el.hidden).length,18);
  const stats=open("guide-type-stat-top5");
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(stats.dataset.tsReady,"true");
  assert.equal(stats.querySelectorAll(".ts-card").filter(el=>!el.hidden).length,18);
  stats.querySelector('[data-ts-prok-filter="on"]').click();
  assert.equal(stats.querySelectorAll('[data-ts-prok="on"]').filter(el=>!el.hidden).length,18);
  assert.ok(read("downloads/pokecatch-guide-safari.user.js").includes(read("extension/native-guide-rankings.js")));
});

test("Safari guide retains an offline image when the original fails or is blocked", () => {
  const {createDocument}=require("./helpers/mini-dom.cjs");
  const document=createDocument('<img data-native-guide-img="assets/guide-test/a.webp" data-native-guide-full="https://lppresident.github.io/pokecatch-extension/assets/guide-test/a.webp">');
  const img=document.querySelector("img"), original=document.createElement("img");
  const preview="data:image/webp;base64,preview";
  const ctx=vm.createContext({document,img,original,data:{fallbackArt:{"assets/guide-test/a.webp":preview}}});
  vm.runInContext(read("extension/native-guide.js")+"\nnativeGuideLoadImage(img,data,()=>original)",ctx);
  assert.equal(img.getAttribute("src"),preview);
  original.dispatchEvent({type:"error"});
  assert.equal(img.getAttribute("src"),preview);
  original.dispatchEvent({type:"load"});
  assert.equal(img.getAttribute("src"),img.getAttribute("data-native-guide-full"));
  img.dispatchEvent({type:"error"});
  assert.equal(img.getAttribute("src"),preview);
});
