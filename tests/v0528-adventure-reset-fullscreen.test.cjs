"use strict";

// v0.5.28 후보: 모험 리셋 버튼(#pkc-adventure-reset)에 "전체 화면 반투명" 모드 옵션.
// - 기본값은 기존 작은 버튼(저장값이 없거나 true 가 아니면 꺼짐).
// - 설정(팝업·Safari 가이드 패널 공통)의 data-in-game-mode="resetFullscreen" 스위치와
//   저장 키 pokecatch-guide.in-game.resetFullscreen 으로 켜고 끈다.
// - 켜면 <html data-pkc-reset-fullscreen> 이 붙고, 모험 화면(+blocker 없음)일 때만
//   화면 전체를 덮는 반투명 버튼(z-index 46)이 된다. 게임 콘텐츠(뉴스 바 44)를 덮고
//   모달(50)·토스트(60) 아래이며, 상단 바·좌측/하단 내비는 47 로 올려 항상 누를 수 있다.
//   Safari 가이드 축소 메뉴 런처(2147483647)·크롬 도킹 패널(:host 2147483647)은 그대로 최상위.
// - 모험 리셋 자체가 꺼지면([data-pkc-off-reset]) 전체 화면 모드여도 display:none!important 로 숨는다.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const {createDocument} = require("./helpers/mini-dom.cjs");

const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const RESET_FULLSCREEN_KEY = "pokecatch-guide.in-game.resetFullscreen";

function createStorage(initial = {}) {
  const data = {...initial};
  const listeners = [];
  return {
    data,
    api: {
      local: {
        get: async keys => Object.fromEntries([keys].flat().flatMap(k => (k in data ? [[k, data[k]]] : []))),
        set: async entries => {
          const changes = {};
          for (const [k, v] of Object.entries(entries)) {
            changes[k] = {oldValue: data[k], newValue: v};
            data[k] = v;
          }
          for (const fn of listeners) fn(changes, "local");
        },
      },
      onChanged: {addListener: fn => listeners.push(fn)},
    },
  };
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

function loadPreferences(doc, storage) {
  class FakeEvent { constructor(type) { this.type = type; } }
  const context = vm.createContext({
    console, Object, Set, Map, Event: FakeEvent, setTimeout, clearTimeout,
    document: doc, storage: storage.api ?? storage,
  });
  vm.runInContext(read("extension/in-game-preferences.js"), context, {filename: "in-game-preferences.js"});
  vm.runInContext("watchInGamePreferences(document, storage); bindInGamePreferences(document, storage);", context, {filename: "prefs-bind.js"});
  return context;
}

function loadShortcut(doc) {
  const context = vm.createContext({console, document: doc});
  vm.runInContext(read("extension/adventure-reset-shortcut.js"), context, {filename: "adventure-reset-shortcut.js"});
  vm.runInContext("mountAdventureResetShortcut(document);", context, {filename: "shortcut-mount.js"});
  return doc.getElementById("pkc-adventure-reset");
}

function shortcutCss() {
  const doc = createDocument(`<div id="screen-adventure" class="active">
    <button id="chapter-btn"><span class="ac-nm">1-1</span></button>
  </div>`);
  loadShortcut(doc);
  const style = doc.head.querySelector("style");
  assert.ok(style, "리셋 버튼 스타일이 head에 추가된다");
  return style.textContent;
}

test("기본값: 저장값이 없으면 작은 버튼 모드이고 전체 화면 속성이 붙지 않는다", async () => {
  const doc = createDocument(`<div id="screen-adventure" class="active">
    <button id="chapter-btn"><span class="ac-nm">1-1</span></button>
  </div>`);
  const storage = createStorage();
  loadPreferences(doc, storage.api);
  await flush();

  assert.equal(doc.documentElement.hasAttribute("data-pkc-reset-fullscreen"), false, "기본값은 작은 버튼(전체 화면 꺼짐)");
  assert.equal(doc.documentElement.hasAttribute("data-pkc-off-reset"), false, "모험 리셋 자체는 기본 ON");

  const button = loadShortcut(doc);
  assert.ok(button, "#pkc-adventure-reset 버튼이 생성돼 #screen-adventure 안에 붙는다");
  assert.equal(button.parentElement.id, "screen-adventure");
  assert.equal(button.textContent, "모험 리셋");
  assert.equal(button.type, "button");

  const css = shortcutCss();
  assert.match(css, /#pkc-adventure-reset \{[^}]*position: fixed; z-index: 41;/);
  assert.match(css, /:root:has\(#screen-adventure\.active #chapter-btn:enabled \.ac-nm\):not\(:has\(#modal-root\.open, #pokecatch-safari-guide\[data-pkc-panel-open\]\)\) #pkc-adventure-reset \{ display: inline-flex; \}/);
  // 전체 화면 규칙은 속성이 있을 때만 적용된다.
  assert.match(css, /:root\[data-pkc-reset-fullscreen\] #pkc-adventure-reset \{/);
  assert.doesNotMatch(css.split(":root[data-pkc-reset-fullscreen]")[0], /inset: 0/);
});

test("설정 전환: data-in-game-mode 스위치로 켜고 끄면 <html data-pkc-reset-fullscreen> 과 저장 키가 동기화된다", async () => {
  const doc = createDocument(`<label><input type="checkbox" role="switch" data-in-game="reset" checked> 모험 리셋</label>
    <label><input type="checkbox" role="switch" data-in-game-mode="resetFullscreen"> 전체 화면 반투명 모험 리셋 버튼</label>`);
  const storage = createStorage();
  loadPreferences(doc, storage.api);
  await flush();

  const toggle = doc.querySelector('input[data-in-game-mode="resetFullscreen"]');
  assert.ok(toggle, "전체 화면 모드 스위치가 있다");
  assert.equal(toggle.checked, false);
  assert.equal(doc.documentElement.hasAttribute("data-pkc-reset-fullscreen"), false);

  toggle.checked = true;
  toggle.dispatchEvent({type: "change"});
  await flush();
  assert.equal(storage.data[RESET_FULLSCREEN_KEY], true, "켜면 저장 키가 true");
  assert.equal(doc.documentElement.hasAttribute("data-pkc-reset-fullscreen"), true, "켜면 <html> 에 속성이 붙는다");

  // 다른 설정 화면(팝업↔Safari)에서 끈 것처럼 저장소 변경만으로도 양쪽이 따라온다.
  await storage.api.local.set({[RESET_FULLSCREEN_KEY]: false});
  await flush();
  assert.equal(toggle.checked, false);
  assert.equal(doc.documentElement.hasAttribute("data-pkc-reset-fullscreen"), false);

  // true 가 아닌 값은 켜짐으로 보지 않는다(기본 꺼짐).
  await storage.api.local.set({[RESET_FULLSCREEN_KEY]: "yes"});
  await flush();
  assert.equal(doc.documentElement.hasAttribute("data-pkc-reset-fullscreen"), false);

  // 미리 켜 둔 저장값으로 시작하면 마운트 직후부터 켜짐.
  const doc2 = createDocument(`<input type="checkbox" role="switch" data-in-game-mode="resetFullscreen">`);
  const storage2 = createStorage({[RESET_FULLSCREEN_KEY]: true});
  loadPreferences(doc2, storage2.api);
  await flush();
  assert.equal(doc2.querySelector("input").checked, true);
  assert.equal(doc2.documentElement.hasAttribute("data-pkc-reset-fullscreen"), true);
});

test("data-pkc-off-reset: 모험 리셋이 꺼지면 전체 화면 모드여도 숨긴다", async () => {
  const doc = createDocument(`<input type="checkbox" role="switch" data-in-game="reset" checked>
    <input type="checkbox" role="switch" data-in-game-mode="resetFullscreen" checked>`);
  const storage = createStorage({[RESET_FULLSCREEN_KEY]: true, "pokecatch-guide.in-game.reset": false});
  loadPreferences(doc, storage.api);
  await flush();

  assert.equal(doc.documentElement.hasAttribute("data-pkc-reset-fullscreen"), true, "모드 속성은 켜져 있어도");
  assert.equal(doc.documentElement.hasAttribute("data-pkc-off-reset"), true, "reset OFF 속성이 붙고");
  const hideStyle = doc.head.querySelectorAll("style").find(style => style.textContent.includes("data-pkc-off-reset"));
  assert.ok(hideStyle, "숨김 스타일이 주입된다");
  assert.match(hideStyle.textContent, /\[data-pkc-off-reset\] #pkc-adventure-reset \{ display:none!important \}/,
    "!important 숨김이라 전체 화면의 display:inline-flex 보다 항상 우선한다");

  const css = shortcutCss();
  assert.doesNotMatch(css, /display:\s*(?:inline-flex|flex)[^}]*!important/, "표시 규칙에는 !important 가 없다(숨김 규칙이 이긴다)");

  await storage.api.local.set({"pokecatch-guide.in-game.reset": true});
  await flush();
  assert.equal(doc.documentElement.hasAttribute("data-pkc-off-reset"), false);
  assert.equal(doc.documentElement.hasAttribute("data-pkc-reset-fullscreen"), true);
});

test("전체 화면 스타일: 반투명·블러 없음·blocker 숨김·사이드 독 회피", () => {
  const css = shortcutCss();
  const fullscreen = css.match(/:root\[data-pkc-reset-fullscreen\] #pkc-adventure-reset \{([^}]*)\}/);
  assert.ok(fullscreen, "전체 화면 규칙이 있다");
  const rule = fullscreen[1];
  assert.match(rule, /inset: 0;/);
  assert.match(rule, /z-index: 46;/);
  assert.match(rule, /background: rgba\(24, 36, 56, 0\.12\)/);
  assert.match(rule, /border: 1px dashed rgba\(128, 210, 255, 0\.35\)/);
  assert.doesNotMatch(css, /backdrop-filter\s*:/, "뒤 화면이 흐려지지 않게 backdrop-filter 속성을 쓰지 않는다");
  assert.match(css, /#pkc-adventure-reset \{[^}]*touch-action: manipulation;/);
  assert.match(css, /:root\[data-pokecatch-guide-dock\]\[data-pkc-reset-fullscreen\] #pkc-adventure-reset \{\s*right: var\(--pkc-dock-space, 0px\);\s*\}/,
    "사이드 독이 열려 있으면 독 영역(--pkc-dock-space)을 덮지 않는다");

  // 표시 조건: 모험 화면 + blocker(#modal-root.open, Safari 가이드 패널 열림) 없음.
  const source = read("extension/adventure-reset-shortcut.js");
  assert.match(source, /const blockers = "#modal-root\.open, #pokecatch-safari-guide\[data-pkc-panel-open\]";/);
  assert.match(source, /:root:has\(\$\{chapterName\}\):not\(:has\(\$\{blockers\}\)\) #pkc-adventure-reset \{ display: inline-flex; \}/);

  // 클릭/탭 동작은 기존 shortcut 리스너 재사용 + stopPropagation 유지.
  assert.match(source, /shortcut\.addEventListener\("click", async event => \{\s*event\.stopPropagation\(\);/);
});

test("z-index 우선순위: 전체 화면 리셋 버튼은 콘텐츠를 덮고, 모달·탭 바·가이드 축소 메뉴 런처는 그 위에서 누를 수 있다", () => {
  const css = shortcutCss();
  const fullscreenZ = Number(css.match(/:root\[data-pkc-reset-fullscreen\] #pkc-adventure-reset \{[^}]*z-index: (\d+);/)[1]);
  assert.equal(fullscreenZ, 46);

  // 게임 v0.6.401 CSS(app.9cc17101a0.css) 실측: 탭 바(.tabs / .side-nav) 40, 뉴스 바 44, .topbar 45,
  // .modal-root 50, .toasts 60.
  const GAME_TABS_Z = 40, GAME_NEWS_Z = 44, GAME_TOPBAR_Z = 45, GAME_MODAL_Z = 50;
  assert.ok(fullscreenZ > GAME_NEWS_Z, "뉴스 바를 포함해 모험 화면 콘텐츠 전체를 덮는다");
  assert.ok(fullscreenZ > GAME_TABS_Z && fullscreenZ > GAME_TOPBAR_Z);
  assert.ok(fullscreenZ < GAME_MODAL_Z, "모달은 blocker 로 숨기고 z 순서로도 위다");
  // 전체 화면 버튼이 보일 때만 내비 크롬을 47 로 올린다(모달 50 아래 유지).
  const liftRule = css.match(/:root\[data-pkc-reset-fullscreen\]:has\(#screen-adventure\.active #chapter-btn:enabled \.ac-nm\) :is\(\.topbar, #side, \.side-nav, \.tabs\) \{\s*z-index: (\d+);\s*\}/);
  assert.ok(liftRule, "모험 화면에서 상단 바·좌측 내비·하단 탭 바를 올리는 규칙이 있다");
  const liftZ = Number(liftRule[1]);
  assert.ok(liftZ > fullscreenZ, "상단 바(45)·데스크톱 좌측 내비 #side(sticky)는 리셋 버튼 위로 올라간다");
  assert.ok(liftZ < GAME_MODAL_Z, "올린 내비 크롬도 모달(50) 아래다");
  for (const z of [60, 90, 150]) assert.ok(z > fullscreenZ);

  // Safari: 닫힌 shadow root 안의 .pkc-mobile-dock(축소 메뉴+런처+패널)이 최상위 z-index 로 떠 있다.
  const safari = read("downloads/pokecatch-guide-safari.user.js");
  const dockRule = safari.match(/\.pkc-mobile-dock \{([^}]*)\}/);
  assert.ok(dockRule, "Safari 가이드 독 규칙이 있다");
  const safariDockZ = Number(dockRule[1].match(/z-index:\s*(\d+)/)[1]);
  assert.equal(safariDockZ, 2147483647);
  assert.ok(safariDockZ > fullscreenZ, "Safari 축소 메뉴 런처(.pkc-mobile-launch)가 전체 화면 리셋 버튼보다 위라 설정을 열 수 있다");
  assert.match(dockRule[1], /pointer-events: none;/, "독 컨테이너는 빈 영역을 통과시킨다");
  const launchRule = safari.match(/\.pkc-mobile-launch \{([^}]*)\}/);
  assert.ok(launchRule && /pointer-events: auto;/.test(launchRule[1]), "런처 버튼은 터치를 받는다");
  assert.match(safari, /dock\.innerHTML = `<button class="pkc-mobile-launch" type="button"[^`]*aria-controls="pkc-mobile-panel"/,
    "런처 버튼이 가이드 패널을 연다");
  // 가이드 패널이 열리면 blocker 로 리셋 버튼이 먼저 사라진다.
  assert.match(safari, /host\.toggleAttribute\("data-pkc-panel-open", open\);/);

  // Chrome 확장: 도킹 패널(접기/펼치기·⚙ 설정) 호스트도 최상위 z-index.
  const launcher = read("extension/panel-launcher.js");
  const hostZ = Number(launcher.match(/:host \{[^}]*z-index: (\d+);/)[1]);
  assert.equal(hostZ, 2147483647);
  assert.ok(hostZ > fullscreenZ, "크롬 도킹 패널(축소 메뉴 포함)이 전체 화면 리셋 버튼보다 위다");
  assert.match(launcher, /toggle\.id = "toggle";/, "도킹 패널 접기/펼치기(축소 메뉴) 버튼");
  assert.match(launcher, /settings\.id = "settings";/, "도킹 패널 설정(⚙︎) 버튼");
  // 확장 팝업(브라우저 액션/사이드 패널)은 페이지 밖 UI 라 영향받지 않는다.
  assert.match(read("extension/manifest.json"), /"side_panel": \{\s*"default_path": "popup\.html"/);
});

test("설정 UI: 팝업과 Safari 가이드 설정에 같은 스위치가 있고 Safari 임베드가 확장 소스와 동기화돼 있다", () => {
  const popupHtml = read("extension/popup.html");
  const toggleLabel = popupHtml.match(/<label[^>]*><input type="checkbox" role="switch" data-in-game-mode="resetFullscreen">[^<]*<\/label>/);
  assert.ok(toggleLabel, "팝업에 전체 화면 모드 스위치가 있다");
  assert.match(toggleLabel[0], /> 전체 화면 반투명 모험 리셋 버튼<\/label>/);

  const safari = read("downloads/pokecatch-guide-safari.user.js");

  // 1) mountAdventureResetShortcut 함수 본문이 확장 소스와 같은가.
  const shortcutSrc = read("extension/adventure-reset-shortcut.js");
  const shortcutFn = shortcutSrc.slice(shortcutSrc.indexOf("function mountAdventureResetShortcut(doc)"));
  assert.ok(safari.includes(shortcutFn), "Safari 임베드 mountAdventureResetShortcut 이 확장 소스와 다르다");
  assert.ok(safari.includes(":root[data-pkc-reset-fullscreen] #pkc-adventure-reset {"), "Safari 임베드 CSS 에 전체 화면 규칙이 있다");

  // 2) in-game-preferences.js — Safari 는 모바일 전용 설정 정리 한 줄만 다르다.
  const prefs = read("extension/in-game-preferences.js");
  const chromeLine = 'if (!section.querySelector("input, select")) section.remove();';
  const safariLine = 'if (!section.querySelector("input, select, .pkc-mobile-emoji-note")) section.remove();';
  const prefsForSafari = prefs.replace(chromeLine, safariLine);
  assert.notEqual(prefsForSafari, prefs, "Safari 전용 한 줄이 확장 소스에 있다");
  assert.ok(safari.includes(prefsForSafari), "Safari 임베드 in-game-preferences 가 확장 소스와 다르다");

  // 3) Safari 가이드 마크업에도 같은 스위치 라벨이 들어 있다(문자열 리터럴 해독).
  const line = safari.split("\n").find(l => l.includes("mountSafariGuide({markup: "));
  const start = line.indexOf("markup: ") + "markup: ".length;
  let i = start + 1, esc = false;
  const quote = line[start];
  for (; i < line.length; i++) {
    const c = line[i];
    if (esc) { esc = false; continue; }
    if (c === "\\") { esc = true; continue; }
    if (c === quote) break;
  }
  const markup = JSON.parse(line.slice(start, i + 1));
  assert.ok(markup.includes(toggleLabel[0]), "Safari 가이드 설정에 팝업과 같은 전체 화면 모드 스위치가 있다");
  assert.ok(markup.includes('data-in-game="reset" checked> 모험 리셋'), "기존 모험 리셋 스위치도 그대로 있다");

  assert.ok(safari.includes("const inGameResetFullscreenKey = \"pokecatch-guide.in-game.resetFullscreen\";"));
  assert.ok(safari.includes("data-pkc-reset-fullscreen"));
});
