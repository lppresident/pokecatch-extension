// v0.5.1: Safari userscript update notice — parity with the Chrome extension's
// extension/update.js. The userscript reads downloads/extension-version.json once per page
// load (and again on 확인), shows 설치 v… · 최신 / 새 v… / 배포 v… / 확인 실패, and when a
// newer version exists reveals a notice that opens the canonical userscript URL directly.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const safari = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
const SITE = "https://lppresident.github.io/pokecatch-extension";
const VERSION_URL = SITE + "/downloads/extension-version.json";
const USERSCRIPT_URL = SITE + "/downloads/pokecatch-guide-safari.user.js";
const INSTALLED = "0.5.1";

const HELPERS = (() => {
  const start = safari.indexOf("// v0.4.104 · Safari userscript update notice");
  const end = safari.indexOf("function syncMobileLaunchIcon(", start);
  assert.ok(start > 0 && end > start, "Safari update helper block is missing");
  return safari.slice(start, end);
})();

function loadApi(fetchImpl, extra = {}) {
  const context = vm.createContext({
    console, Promise, AbortSignal, JSON, String, Number, Math, Error, ...extra,
  });
  if (fetchImpl) context.fetch = fetchImpl;
  vm.runInContext(
    HELPERS + "\nthis.api = {compareSafariVersions, safariUpdateStatusText, checkSafariUpdate, bindSafariUpdate, compactSafariHeader, bindSafariCompactLayout};",
    context,
  );
  return context.api;
}

function jsonResponse(body, {ok = true, throws = false} = {}) {
  return {
    ok,
    json: async () => {
      if (throws) throw new SyntaxError("Unexpected token");
      return body;
    },
  };
}

function fakeElement() {
  const attrs = new Map();
  const classes = new Set();
  return {
    textContent: "", hidden: false, disabled: false, attrs, classes,
    listeners: {},
    classList: {
      toggle(name, force) {
        if (force === undefined) classes.has(name) ? classes.delete(name) : classes.add(name);
        else if (force) classes.add(name);
        else classes.delete(name);
        return classes.has(name);
      },
      contains: name => classes.has(name),
    },
    setAttribute(key, value) { attrs.set(key, String(value)); },
    getAttribute(key) { return attrs.has(key) ? attrs.get(key) : null; },
    removeAttribute(key) { attrs.delete(key); },
    addEventListener(type, fn) { this.listeners[type] = fn; },
  };
}

function fakeContent() {
  const nodes = {
    ".update-meta": fakeElement(),
    "#update-package": fakeElement(),
    "#update-status": fakeElement(),
    "#check-update": fakeElement(),
    "#download-update": fakeElement(),
    "#update-instructions": fakeElement(),
  };
  return {nodes, content: {querySelector: selector => nodes[selector] ?? null}};
}

function safariMount() {
  const line = safari.split("\n").find(entry => entry.startsWith("mountSafariGuide({markup: "));
  assert.ok(line, "mountSafariGuide call is missing");
  const match = line.match(/^mountSafariGuide\(\{markup: ("(?:[^"\\]|\\.)*"), css: ("(?:[^"\\]|\\.)*"), assets: (\{.*\}), version: "([^"]+)", site: "([^"]+)", initialize\}\);$/);
  assert.ok(match, "mountSafariGuide call shape changed");
  return {markup: JSON.parse(match[1]), css: JSON.parse(match[2]), version: match[4], site: match[5]};
}

test("Safari version comparison follows the Chrome update.js 4-segment rule", () => {
  const {compareSafariVersions} = loadApi();
  assert.equal(compareSafariVersions("0.5.2", INSTALLED), 1);
  assert.equal(compareSafariVersions("0.6", INSTALLED), 1);
  assert.equal(compareSafariVersions("0.5.1.1", INSTALLED), 1);
  assert.equal(compareSafariVersions("1.0.0.0", INSTALLED), 1);
  assert.equal(compareSafariVersions("0.5.1", INSTALLED), 0);
  assert.equal(compareSafariVersions("0.5.1.0", INSTALLED), 0);
  assert.equal(compareSafariVersions("0.4.103", INSTALLED), -1);
  assert.equal(compareSafariVersions("0.4.99", INSTALLED), -1);
});

test("Safari update status text mirrors the Chrome side panel wording", () => {
  const {safariUpdateStatusText} = loadApi();
  assert.equal(safariUpdateStatusText(INSTALLED, {state: "checking"}), "설치 v0.5.1 · 확인 중…");
  assert.equal(safariUpdateStatusText(INSTALLED, {state: "available", deployed: "0.5.2"}), "설치 v0.5.1 · 새 v0.5.2");
  assert.equal(safariUpdateStatusText(INSTALLED, {state: "latest", deployed: "0.5.1"}), "설치 v0.5.1 · 최신");
  assert.equal(safariUpdateStatusText(INSTALLED, {state: "ahead", deployed: "0.4.103"}), "설치 v0.5.1 · 배포 v0.4.103");
  assert.equal(safariUpdateStatusText(INSTALLED, {state: "error"}), "설치 v0.5.1 · 확인 실패");
});

test("Safari update check reads extension-version.json with update.js fetch options and classifies the answer", async () => {
  const api = loadApi();
  const seen = [];
  const loader = (url, options) => { seen.push({url, options}); return Promise.resolve(jsonResponse({version: "0.5.1"})); };
  assert.equal(JSON.stringify(await api.checkSafariUpdate(loader, SITE, INSTALLED)), JSON.stringify({state: "latest", deployed: "0.5.1"}));
  assert.equal(seen[0].url, VERSION_URL);
  assert.equal(seen[0].options.cache, "no-store");
  assert.equal(seen[0].options.credentials, "omit");
  assert.equal(seen[0].options.redirect, "error");
  assert.ok(seen[0].options.signal, "the 5s AbortSignal timeout should be attached when available");

  const newer = await api.checkSafariUpdate(() => Promise.resolve(jsonResponse({version: "0.5.2"})), SITE, INSTALLED);
  assert.equal(JSON.stringify(newer), JSON.stringify({state: "available", deployed: "0.5.2"}));

  assert.equal(
    JSON.stringify(await api.checkSafariUpdate(() => Promise.resolve(jsonResponse({version: "0.4.103"})), SITE, INSTALLED)),
    JSON.stringify({state: "ahead", deployed: "0.4.103"}),
  );
  // The endpoint URL is derived from the mount `site` constant, like extension/update.js.
  assert.equal(VERSION_URL, safariMount().site + "/downloads/extension-version.json");
});

test("Safari update check turns failed or malformed answers into error without throwing", async () => {
  const api = loadApi();
  const cases = [
    ["http error", () => Promise.resolve(jsonResponse({version: "0.5.2"}, {ok: false}))],
    ["invalid json", () => Promise.resolve(jsonResponse(null, {throws: true}))],
    ["missing version", () => Promise.resolve(jsonResponse({}))],
    ["suffix version", () => Promise.resolve(jsonResponse({version: "0.5.2-beta"}))],
    ["numeric version", () => Promise.resolve(jsonResponse({version: 0.4}))],
    ["network reject", () => Promise.reject(new TypeError("Load failed"))],
    ["sync throw", () => { throw new TypeError("fetch unavailable"); }],
    ["no fetch", null],
  ];
  for (const [name, loader] of cases) {
    let result;
    await assert.doesNotReject(async () => {
      result = await api.checkSafariUpdate(loader, SITE, INSTALLED);
    }, `${name} should not reject`);
    assert.equal(JSON.stringify(result), JSON.stringify({state: "error"}), `${name} should resolve to error`);
  }
});

test("Safari markup carries the update notice, check button and direct userscript link", () => {
  const mount = safariMount();
  assert.equal(mount.version, "0.5.23");
  assert.equal(mount.site, SITE);
  assert.match(safari, /^\/\/ @version\s+0\.5\.23$/m);
  const downloadUrl = safari.match(/^\/\/ @downloadURL\s+(\S+)$/m);
  assert.ok(downloadUrl, "@downloadURL metadata is missing");
  assert.equal(downloadUrl[1], USERSCRIPT_URL);
  assert.ok(safari.includes(`version: "0.5.23", site: "https://lppresident.github.io/pokecatch-extension"`));

  const {markup, css} = mount;
  assert.ok(markup.includes('<div class="update-meta" aria-label="유저스크립트 버전">'));
  assert.ok(markup.includes(`<span id="update-status" role="status">설치 v0.5.23 · 확인 중…</span>`));
  assert.ok(markup.includes('<a class="update-history" href="https://lppresident.github.io/pokecatch-extension/#extension-changelog" target="_blank" rel="noopener">업데이트 기록</a>'));
  assert.ok(markup.includes('<button id="check-update" type="button" aria-label="유저스크립트 버전 다시 확인">확인</button>'));
  assert.ok(markup.includes(`<a id="download-update" href="${USERSCRIPT_URL}" target="_blank" rel="noopener noreferrer" hidden>새 유저스크립트 받기</a>`));
  assert.ok(markup.includes('<a id="update-instructions" href="https://lppresident.github.io/pokecatch-extension/#safari-userscript" target="_blank" rel="noopener" hidden>적용 방법</a>'));
  // The notice sits outside #guide-settings, which mountSafariGuide removes from the content.
  const headerEnd = markup.indexOf("</header>");
  const notice = markup.indexOf('id="download-update"');
  assert.ok(headerEnd > 0 && notice > headerEnd && notice < markup.indexOf('<nav class="guide-shortcuts"'));
  // The update notice stays hidden until this page load actually hears of a newer version.
  assert.equal(markup.split('id="download-update"').length, 2);
  assert.equal(markup.split('id="check-update"').length, 2);
  assert.equal(markup.split('id="update-status"').length, 2);
  // Mobile overrides make the meta full-width and the notice a tappable target, reusing the shared update CSS.
  assert.ok(css.includes(".update-package:not(:has(a:not([hidden]))) { display: none; }"));
  assert.ok(css.includes(".pkc-mobile-settings .update-meta {"));
  assert.ok(css.includes(".pkc-mobile-settings .update-package[hidden] { display: none; }"));
  assert.ok(css.includes(".pkc-mobile-settings .update-meta.has-update #update-status {"));
  assert.ok(css.includes(".pkc-mobile-settings #download-update {"));
});

test("Safari mount binds the update check right after the embedded markup is inserted", () => {
  assert.ok(safari.includes('content.innerHTML = markup;\n  compactSafariHeader(dock, content, settings);'));
  assert.ok(safari.includes('bindSafariUpdate(dock, site, version, {compact: true, onDetails:'));
  assert.ok(safariMount().css.includes('.pkc-mobile-content #guide-tabs { margin: 0 0 3px;'));
  assert.ok(safariMount().css.includes('.pkc-mobile-bar #check-update[data-update-state="available"]'));
});

test("bindSafariUpdate reveals the userscript link for a newer version and hides it when up to date", async () => {
  const newer = loadApi(() => Promise.resolve(jsonResponse({version: "0.5.2"})));
  const first = fakeContent();
  const handle = newer.bindSafariUpdate(first.content, SITE, INSTALLED);
  assert.ok(handle && handle.ready, "bindSafariUpdate should return the initial check promise");
  await handle.ready;
  assert.equal(first.nodes["#update-status"].textContent, "설치 v0.5.1 · 새 v0.5.2");
  assert.equal(first.nodes[".update-meta"].classList.contains("has-update"), true);
  assert.equal(first.nodes["#download-update"].hidden, false);
  assert.equal(first.nodes["#update-package"].hidden, false);
  assert.equal(first.nodes["#download-update"].getAttribute("href"), USERSCRIPT_URL);
  assert.equal(first.nodes["#update-instructions"].hidden, false);
  assert.equal(first.nodes["#check-update"].disabled, false);

  const latest = loadApi(() => Promise.resolve(jsonResponse({version: "0.5.1"})));
  const second = fakeContent();
  await latest.bindSafariUpdate(second.content, SITE, INSTALLED).ready;
  assert.equal(second.nodes["#update-status"].textContent, "설치 v0.5.1 · 최신");
  assert.equal(second.nodes[".update-meta"].classList.contains("has-update"), false);
  assert.equal(second.nodes["#download-update"].hidden, true);
  assert.equal(second.nodes["#update-instructions"].hidden, true);
  assert.equal(second.nodes["#update-package"].hidden, true);
  assert.equal(second.nodes["#check-update"].disabled, false);
});

test("bindSafariUpdate provides a manual installation link and reports 확인 실패 when the version fetch fails", async () => {
  const failing = loadApi(() => Promise.reject(new TypeError("Load failed")));
  const {nodes, content} = fakeContent();
  await failing.bindSafariUpdate(content, SITE, INSTALLED).ready;
  assert.equal(nodes["#update-status"].textContent, "설치 v0.5.1 · 확인 실패");
  assert.equal(nodes["#download-update"].hidden, false);
  assert.equal(nodes["#update-instructions"].hidden, false);
  assert.equal(nodes["#update-package"].hidden, false);
  assert.equal(nodes["#check-update"].disabled, false);
  assert.equal(nodes["#download-update"].textContent, "유저스크립트 직접 확인");
  assert.equal(nodes["#download-update"].getAttribute("href"), USERSCRIPT_URL);
});

test("bindSafariUpdate checks once on mount and again only when 확인 is pressed", async () => {
  let deployed = "0.5.1";
  const calls = [];
  const api = loadApi((url, options) => {
    calls.push({url, options});
    return Promise.resolve(jsonResponse({version: deployed}));
  });
  const {nodes, content} = fakeContent();
  const handle = api.bindSafariUpdate(content, SITE, INSTALLED);
  await handle.ready;
  assert.equal(calls.length, 1);
  assert.equal(nodes["#update-status"].textContent, "설치 v0.5.1 · 최신");
  assert.equal(typeof nodes["#check-update"].listeners.click, "function");

  deployed = "0.5.2";
  await nodes["#check-update"].listeners.click();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, VERSION_URL);
  assert.equal(nodes["#update-status"].textContent, "설치 v0.5.1 · 새 v0.5.2");
  assert.equal(nodes["#download-update"].hidden, false);
  assert.equal(nodes["#download-update"].getAttribute("href"), USERSCRIPT_URL);
  assert.equal(nodes["#update-package"].hidden, false);
  assert.equal(nodes["#check-update"].disabled, false);
});

test("bindSafariUpdate does nothing when the Safari markup lacks the update nodes", () => {
  const api = loadApi(() => Promise.resolve(jsonResponse({version: "0.5.2"})));
  assert.equal(api.bindSafariUpdate({querySelector: () => null}, SITE, INSTALLED), null);
});

test("Safari 초기화: 이동된 설정과 shadow DOM 전용 document에서 Chrome popup 부트스트랩을 호출하지 않는다", () => {
  const documentStart = safari.indexOf("function safariPanelDocument(");
  const documentEnd = safari.indexOf("// The game page can send", documentStart);
  const initStart = safari.indexOf("function initialize({content");
  const bootStart = safari.indexOf("const $ = (selector) => document.querySelector(selector);", initStart);
  const bootEnd = safari.indexOf("\nlet game;", bootStart);
  assert.ok(documentStart > 0 && documentEnd > documentStart && bootStart > initStart && bootEnd > bootStart);
  let removed = false;
  const collapse = {remove() { removed = true; }};
  // Actual Safari adapter, mirroring mountSafariGuide after settings have moved.
  // No fake body, addEventListener or #guide-settings: the previous Chrome
  // bootstrap threw synchronously on this exact startup path.
  const gameDocument = {hidden:false, createElement(){}, createDocumentFragment(){}};
  const content = {querySelector: s => s === "#guide-collapse" ? collapse : null, querySelectorAll: () => []};
  const settings = {querySelector: () => null, querySelectorAll: () => []};
  const context = vm.createContext({gameDocument, content, settings, inlineWidgets:{roots:[]}});
  vm.runInContext(safari.slice(documentStart,documentEnd) +
    "\nconst document = safariPanelDocument(gameDocument, content, inlineWidgets, settings);\n" +
    safari.slice(bootStart,bootEnd), context);
  assert.equal(removed, true, "mobile bar owns collapse, duplicated inner control is removed");
  assert.match(safari, /초기화 오류: /, "fatal startup should display an actionable error reason");
  const chromePopup = fs.readFileSync(path.join(root,"extension/popup.js"),"utf8");
  assert.match(chromePopup, /document\.body\.toggleAttribute\("data-guide-collapsed"/,
    "Chrome retains its own collapse behavior");
});

test("Safari header moves the original controls and metadata without duplicating the visible header", () => {
  const {compactSafariHeader} = loadApi();
  const actions = {children: [], prepend(...nodes) {this.children.unshift(...nodes);}};
  const brand = {children: [], append(...nodes) {this.children.push(...nodes);}};
  const settings = {children: [], prepend(...nodes) {this.children.unshift(...nodes);}};
  const site = fakeElement(), check = fakeElement(), meta = fakeElement(), detail = fakeElement();
  const header = {removed: false, remove() {this.removed = true;}};
  const nodes = {"#open-site": site, "#check-update": check, ".update-meta": meta, ".guide-header": header};
  compactSafariHeader({querySelector: selector => selector === ".pkc-mobile-brand" ? brand : actions}, {
    querySelector: selector => nodes[selector],
    querySelectorAll: () => [detail],
  }, settings);
  assert.deepEqual(actions.children, [site]);
  assert.deepEqual(brand.children, [check]);
  assert.deepEqual(settings.children, [meta, detail]);
  assert.equal(site.textContent, "↗");
  assert.equal(site.getAttribute("aria-label"), "가이드 사이트 열기");
  assert.equal(header.removed, true);
});

test("Compact update button exposes the state and opens details only after an actionable check", async () => {
  let version = "0.4.118", details = 0;
  const api = loadApi(() => Promise.resolve(jsonResponse({version})));
  const {nodes, content} = fakeContent();
  const handle = api.bindSafariUpdate(content, SITE, INSTALLED, {compact: true, onDetails: () => {details++;}});
  await handle.ready;
  const check = nodes["#check-update"];
  assert.equal(check.textContent, "↻");
  assert.equal(check.getAttribute("data-update-state"), "ahead");
  assert.equal(check.getAttribute("title"), "설치 v0.5.1 · 배포 v0.4.118");
  await check.listeners.click();
  assert.equal(details, 0);
  version = "0.5.2";
  await check.listeners.click();
  assert.equal(check.textContent, "↻");
  assert.equal(check.getAttribute("data-update-state"), "available");
  assert.equal(details, 1);
  assert.equal(nodes["#download-update"].hidden, false);
});

test("Safari compact controls override coarse-pointer heights without shrinking the settings sheet", () => {
  const {css} = safariMount();
  assert.match(css, /\.pkc-mobile-bar button, \.pkc-mobile-bar #open-site \{\s*min-height: 26px; height: 26px;/);
  assert.match(css, /\.pkc-mobile-content #guide-tabs > button \{\s*min-height: 28px; font-size: 11px;/);
  assert.match(css, /\.pkc-mobile-content \.guide-actions button \{\s*min-height: 30px;/);
});

test("Safari redesign preserves all live input IDs and groups settings and diagnostics", () => {
  const {markup, css} = safariMount();
  for (const id of ["boss-kind", "fixed-boss-query", "boss-picker-results", "fixed-boss", "fixed-boss-count", "fixed-stage", "boss-league-region", "boss-league-tier", "exp-objective", "exp-keep-bays", "exp-exclude-settings", "exp-exclude-list", "sim-eligibility", "sim-depth-note", "simulate"]) {
    assert.equal(markup.split('id="' + id + '"').length, 2, id);
  }
  assert.ok(!markup.includes('id="exp-advanced"'));
  assert.ok(!markup.includes('id="exp-exclude-shortcut"'));
  assert.ok(markup.includes('현재 빈자리 (기본)'));
  assert.ok(markup.indexOf('id="sim-actions"') < markup.indexOf('id="mobile-calc-details"'));
  assert.match(css, /#exp-exclude-list \{ grid-template-columns: repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css, /#exp-exclude-list label:has\(input:checked\)/);
  assert.match(css, /#boss-target-controls:not\(\[hidden\]\) \{ display: contents; \}/);
  assert.match(css, /#fixed-boss, #fixed-stage, #fixed-boss-query, #fixed-boss-group, #sim-opponent-tier, #boss-kind, #theme, #dex-query, #dex-region, #dex-copies, #dex-tier\) \{\s*font-size: 13px; min-height: 30px;/);
});

test("Safari settings move original assignment controls and show candidate info and shortage in collapsed diagnostics", () => {
  let notify;
  class MutationObserver {
    constructor(callback) { notify = callback; }
    observe() {}
  }
  const {bindSafariCompactLayout} = loadApi(null, {MutationObserver});
  const assignment = fakeElement(), exclusion = fakeElement(), eligibility = fakeElement(), depth = fakeElement(), details = fakeElement(), summary = fakeElement(), theme = fakeElement(), help = fakeElement();
  let moved;
  exclusion.closest = selector => selector === "#simulation-context-settings" ? {} : null;
  exclusion.after = value => { moved = value; };
  details.toggleAttribute = (key, value) => value ? details.setAttribute(key, "") : details.removeAttribute(key);
  theme.value = "auto";
  eligibility.textContent = "출전 후보 93마리 · 자동 추천은 실제 보유 랭크 I 이상";
  depth.textContent = "검증 500회 적용 · 설정에서 변경";
  const friend = fakeElement();
  friend.hidden = true;
  friend.dataset = {enabled: "ON"};
  const nodes = {"#friend-lend-summary": friend, "#exp-assignment-settings": assignment, "#exp-exclude-settings": exclusion, "#sim-eligibility": eligibility, "#sim-depth-note": depth, "#mobile-calc-details": details, "#mobile-calc-summary": summary, "#theme": theme, "#exp-auto-note": help};
  bindSafariCompactLayout({querySelector: selector => nodes[selector] ?? null});
  assert.equal(moved, assignment);
  assert.equal(summary.textContent, "계산 조건 · 후보 93마리 · 500회");
  assert.equal(help.hidden, false);
  theme.value = "daily"; theme.listeners.change();
  assert.equal(help.hidden, true);
  eligibility.textContent = "출전 후보 1마리 · (2자리 부족)";
  notify();
  assert.equal(summary.textContent, "계산 조건 · 후보 1마리 · 500회 · 2자리 부족");
  assert.equal(details.getAttribute("data-shortage"), "");
  eligibility.hidden = depth.hidden = true;
  notify();
  assert.equal(details.hidden, true);
  friend.hidden = false;
  eligibility.hidden = depth.hidden = false;
  notify();
  assert.equal(summary.textContent, "계산 조건 · 후보 1마리 · 500회 · 대여 ON · 2자리 부족");
});

test("Chrome update actions stay visible with settings closed and indicate a new release", async () => {
  const html=fs.readFileSync(path.join(root,"extension/popup.html"),"utf8");
  const header=html.slice(html.indexOf('<header class="guide-header">'),html.indexOf('</header>'));
  const settings=header.indexOf('id="guide-settings"');
  assert.ok(settings>0 && header.indexOf('id="check-update"')<settings && header.indexOf('id="update-status"')<settings);
  assert.ok(header.indexOf('id="download-update"')>header.indexOf('</details>'));
  assert.equal((html.match(/id="check-update"/g)||[]).length,1);
  const nodes=Object.fromEntries(["update-status","check-update","download-update","update-instructions"].map(id=>["#"+id,{...fakeElement(),dataset:{}}]));
  let version="0.5.2";
  let fail=false;
  const ctx=vm.createContext({URLSearchParams,AbortSignal,location:{search:""},
    chrome:{runtime:{getManifest:()=>({version:"0.5.2"})}},document:{querySelector:id=>nodes[id]},
    fetch:async()=>{if(fail)throw Error("offline");return jsonResponse({version});}});
  vm.runInContext(fs.readFileSync(path.join(root,"extension/update.js"),"utf8"),ctx);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(nodes["#update-status"].textContent,"v0.5.2 · 최신");
  assert.equal(nodes["#download-update"].hidden,true);
  version="0.5.3";
  await nodes["#check-update"].listeners.click();
  assert.equal(nodes["#update-status"].dataset.updateState,"available");
  assert.equal(nodes["#download-update"].hidden,false);
  assert.match(nodes["#download-update"].href,/\?v=0\.5\.3$/);
  fail=true;
  await nodes["#check-update"].listeners.click();
  assert.equal(nodes["#update-status"].dataset.updateState,"error");
  assert.equal(nodes["#download-update"].hidden,true);
});
