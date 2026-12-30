// v0.4.108: inline "현재 레벨 · 100회 · 계산 시작" bar removed from the in-game calculator.
//
// Root cause: the game refreshes #map-root / #event-root / #tower-root with t.UI.morph, a
// positional morph that pairs existing child nodes with the template children by index
// (text nodes included) and mutates same-tag nodes in place. The single shared action DIV
// mounted inside .ttl.ev-ttl was paired with a game div.ttl-t on chapter screens, became
// that chapter header in place, and was re-inserted on legendary/elite details and team
// pickers — mixing the previous chapter title (웅·바위·스톤배지 / 비올라·벌레·버그배지)
// into other screens.
//
// This test verifies:
//   1. Chrome extension and Safari userscript calculator cores are byte-identical and carry
//      no inline action-bar code (data-pkc-calc-action / run button / options / progress).
//   2. Repeated t.UI.morph transitions (55 cycles × 5 screens per engine) leave no stale
//      div.ttl-t / chapter text, insert no action bar, keep details[data-pkc-calc-summary]
//      correctly mounted, and leave the game DOM identical to a no-extension control run —
//      for both the Chrome extension source and the Safari userscript source.
//   3. The overview integrity guard: if a compact template ever lands a game <details> on
//      the summary node's index, the morphed node is left to the game and a fresh summary
//      is created instead.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const {createDocument} = require("./helpers/mini-dom.cjs");

const root = path.join(__dirname, "..");
const calcSrc = fs.readFileSync(path.join(root, "extension/in-game-calculator.js"), "utf8");
const safariSrc = fs.readFileSync(path.join(root, "downloads/pokecatch-guide-safari.user.js"), "utf8");
const hintsSrc = fs.readFileSync(path.join(root, "extension/recommendation-hints.js"), "utf8");

const START = "// >>> pkc-in-game-calculator-core";
const END = "// <<< pkc-in-game-calculator-core";

function coreBlock(source) {
  const start = source.indexOf(START);
  const end = source.indexOf(END, start);
  assert.ok(start >= 0 && end > start, "calculator core markers are missing");
  return source.slice(start, end + END.length);
}

function matchingBrace(source, openIndex) {
  let depth = 0;
  let quote = null;
  for (let i = openIndex; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (ch === "\\") { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "\"" || ch === "'" || ch === "`") { quote = ch; continue; }
    if (ch === "/" && source[i + 1] === "/") { i = source.indexOf("\n", i); if (i < 0) break; continue; }
    if (ch === "{") depth++;
    else if (ch === "}") { depth--; if (depth === 0) return i; }
  }
  throw new Error("unbalanced braces");
}

function safariCalculatorBlock(source) {
  const start = source.indexOf(START);
  assert.ok(start >= 0, "Safari calculator core markers are missing");
  const wrapperStart = source.indexOf("function mountInlineCalculator() {", start);
  assert.ok(wrapperStart > start, "Safari mountInlineCalculator wrapper is missing");
  const wrapperEnd = matchingBrace(source, source.indexOf("{", wrapperStart)) + 1;
  return source.slice(start, wrapperEnd);
}

// ---------------------------------------------------------------------------
// 1. Safari ↔ Chrome calculator sync and removal of the inline action bar
// ---------------------------------------------------------------------------

test("Safari userscript embeds the Chrome calculator core byte-for-byte", () => {
  const chromeCore = coreBlock(calcSrc);
  const safariCore = coreBlock(safariSrc);
  assert.equal(safariCore, chromeCore, "Safari pkcInGameCalculator core differs from extension/in-game-calculator.js");
  assert.ok(chromeCore.includes('function pkcInGameCalculator({doc, readScreen, rewardAssetUrl = () => ""}) {'));
  assert.ok(chromeCore.includes("dataset.pkcCalcSummary"), "summary details must remain");
  assert.ok(chromeCore.includes("data-pkc-calc-summary"), "summary marker must remain");
  assert.ok(chromeCore.includes("function overviewOwned()"), "overview ownership guard must exist");
  assert.ok(chromeCore.includes("function headerAnchor(node) {"), "summary must mount after the game header row");
  assert.ok(chromeCore.includes('return node?.closest?.(".ttl, .evt-ttl, .map-head") ?? node;'), "headerAnchor must resolve the header row");
  // Safari thin wrapper still returns the receive() handler used by the recommendation pipeline.
  const safariBlock = safariCalculatorBlock(safariSrc);
  assert.match(safariBlock, /function mountInlineCalculator\(\) \{\s*return pkcInGameCalculator\(\{[\s\S]*?\}\)\.receive;\s*\}/);
  assert.ok(safariBlock.includes("doc: gameDocument"));
  assert.ok(safariBlock.includes("readScreen: ({preview, openedRaidRegion}) => readGameRoster(zoneRegions"));
  // Chrome wrapper wires the same receive() to chrome.runtime messages.
  assert.match(calcSrc, /const calculator = pkcInGameCalculator\(\{\s*doc: document,\s*readScreen:/);
  assert.match(calcSrc, /chrome\.runtime\.onMessage\.addListener\(\(message, sender\) => \{\s*if \(sender\.id !== chrome\.runtime\.id\) return;\s*calculator\.receive\(message\);\s*\}\);/);
});

test("inline action bar code is gone from the calculator (Chrome + Safari)", () => {
  const removed = [
    "data-pkc-calc-action", "pkcCalcAction", "data-pkc-calc-run", "pkcCalcRun",
    "data-pkc-calc-status", "pkcCalcStatus", "data-pkc-calc-progress", "pkcCalcProgress",
    "data-pkc-sim-options", "pkcSimOptions", "data-pkc-sim-track", "pkcSimTrack",
    "pkc-inline-calc-ticket", "pkc-inline-calc-progress", "pkc-inline-calc-finished",
  ];
  const chromeCore = coreBlock(calcSrc);
  const safariBlock = safariCalculatorBlock(safariSrc);
  for (const marker of removed) {
    assert.ok(!chromeCore.includes(marker), `Chrome calculator still has ${marker}`);
    assert.ok(!safariBlock.includes(marker), `Safari calculator still has ${marker}`);
    // The Safari userscript keeps the dormant inline-run glue used by its simulator,
    // but the mounted calculator block must not contain any of the inline-bar markers.
    if (marker !== "pkc-inline-calc-progress" && marker !== "pkc-inline-calc-finished") {
      assert.ok(!safariSrc.includes(marker), `Safari userscript still has ${marker}`);
    }
  }
  assert.ok(!chromeCore.includes('createElement("progress")'), "inline progress element must be removed");
  assert.ok(!chromeCore.includes('createElement("iframe")'), "inline iframe host must be removed");
  assert.ok(!chromeCore.includes("attachShadow"), "inline hidden host must be removed");
  assert.ok(!chromeCore.includes("계산 시작"), "inline run button label must be removed");
  // The extension source tree must not mount the action bar anywhere.
  const extensionDir = path.join(root, "extension");
  for (const file of fs.readdirSync(extensionDir)) {
    if (!file.endsWith(".js")) continue;
    const source = fs.readFileSync(path.join(extensionDir, file), "utf8");
    assert.ok(!source.includes("data-pkc-calc-action"), `${file} still references data-pkc-calc-action`);
  }
  // Side-panel/popup manual simulator entry points remain intact.
  const popup = fs.readFileSync(path.join(extensionDir, "popup.js"), "utf8");
  assert.ok(popup.includes("startSimulation"), "popup manual simulation must remain");
  const popupHtml = fs.readFileSync(path.join(extensionDir, "popup.html"), "utf8");
  assert.ok(popupHtml.includes('id="simulate"') && popupHtml.includes('id="sim-depth"'), "popup simulator controls must remain");
  // Recommendation hints card pipeline remains (used by the team picker).
  const hints = hintsSrc;
  assert.ok(hints.includes("function createRecommendationHints(") && hints.includes("data-pkc-rec-summary"));
});

// ---------------------------------------------------------------------------
// 2. t.UI.morph stress test — real positional morph + live template structures
// ---------------------------------------------------------------------------

// Structural copies of the live v0.6.35 app.443c0fff1a.js templates (whitespace inside
// .ttl / .mp-in kept exactly as in the bundle, because t.UI.morph pairs text nodes too).
const T = (() => {
  const helpTip = (title, body) =>
    `<button type="button" class="info-tip" aria-label="Informations">i<span class="bag-tip info-tip-box" role="tooltip"><b>${title}</b><p>${body}</p></span></button>`;
  function mapShell(detailHtml) {
    return `<div class="map-region" style="--c:var(--green)">
        <div class="map-head"><img src="assets/ui/town-map.png" alt=""><h2>모험</h2>${helpTip("모험", "Chaque arène est un chapitre.")}<div class="map-sum"><span>지역 <b>2/9</b></span></div></div>
        <div class="map-body pg-3">
          <div class="pg-regions"><span class="rg-badges"></span></div>
          <div class="pg-cols">
            <div class="mp-list"><h4 class="pg-h">체육관</h4><button class="mp-row sel" data-ch="1" style="--c:#a33"><span class="n">01</span><span class="t"><b>스톤배지</b><small>Nv. 14</small></span></button></div>
            <div class="pg-scrim in"></div><div class="pg-info det-open det-in"><h4>정보<button class="dc-x pg-det-x" aria-label="Fermer"><i class="dc-x-ic"></i></button></h4>${detailHtml}</div>
          </div>
        </div>
      </div>`;
  }
  function hero(faces) {
    return `<div class="mp-hero" style="background-image:url(assets/bg/x.png)">\n    <span class="st cur">▶ En cours</span>\n    <span class="faces">${faces}</span></div>`;
  }
  function chapterDetail({leader = "웅", type = "rock", typeKo = "바위", title = "스톤배지", badgePos = "calc(-16px * var(--z) * 8 - 16px) 0"} = {}) {
    return `<div class="mp-det ch-det" style="--c:#a33">${hero('<span class="mp-ev"><img src="assets/pokemon/art/95.png" alt=""></span>')}
      <div class="mp-in">
        <div class="ttl"><span class="pbadge" style="--z:3;background-image:url(assets/badges/rse.png);background-position:${badgePos}"></span><div class="ttl-t">
          <span class="ttl-who">${leader}<span class="ty" data-type="${type}" style="--c:#b8a038">${typeKo}</span></span>
          <h3>${title}</h3></div></div>
        <div class="mp-chips">
          <span>Niv. conseillé <b>14</b></span>
        </div>
        <p class="flav">Un arène rocheux.</p>
        <div class="mp-pk"><h5>Pokémon trouvables <small>0/5 capturés</small></h5>
          <div class="mp-grid"><div class="mp-mon"><img src="assets/pokemon/art/74.png" alt=""></div></div></div>
        <div class="mp-act"><button class="mp-go" data-go="1">Continuer</button></div>
      </div></div>`;
  }
  function zoneDetail({title = "테오키스 (어택폼)", movesId = "386", zoneKo = "어택폼 섬", type = "psychic", typeKo = "에스퍼", forms = true} = {}) {
    return `<div class="mp-det" style="--c:#704">${hero(`<img src="assets/pokemon/art/386.png" alt="">`)}
      <div class="mp-in">
        <div class="ttl ev-ttl"><h3>${title}</h3>${helpTip("구역 전설", "Remplis la condition pour ouvrir la zone.")}<div class="seg ev-seg"><button class="on" data-lz-view="zone">구역</button><button data-lz-view="teams">팀</button><button data-lz-view="hist">기록</button></div></div>
        <div class="ev-board" hidden></div>
        <div class="ev-hunt">
        <div class="mp-chips"><span>Niv. <b>70</b></span><span>📍 ${zoneKo}</span><span class="ty" data-type="${type}" style="--c:#f85888">${typeKo}</span><span>Une forme par semaine</span><button class="mp-chip-btn" data-lz-moves="${movesId}">Voir les capacités <i aria-hidden="true">›</i></button></div>
        <div class="mp-pk"><h5>Condition <small>remplie</small></h5><p class="lz-cond">✓ 구역 도착</p></div>
        </div>
        ${forms ? `<p class="lz-cond"><small>Une forme de Deoxys par semaine, jusqu'à les avoir toutes.</small></p><div class="lz-forms"><span class="lz-form on" title="테오키스 (노말폼)"><img src="assets/pokemon/art/386.png" alt=""></span></div>` : ""}
        <div class="mp-act"><button class="mp-go" data-zone="${movesId}">Affronter</button></div>
      </div></div>`;
  }
  function eliteDetail({title = "레지아이스", target = "378", tier = 4, type = "ice", typeKo = "얼음"} = {}) {
    return `<div class="mp-det lz-elite" style="--c:#5ac">${hero(`<img src="assets/pokemon/art/${target}.png" alt="">`)}
      <div class="mp-in">
        <div class="ttl ev-ttl"><h3>${title}</h3>${helpTip("Élite", "Le légendaire revient plus fort, palier par palier.")}<div class="seg ev-seg"><button class="on" data-lz-view="zone">Élite</button><button data-lz-view="teams">Équipes</button><button data-lz-view="hist">Historique</button></div></div>
        <div class="ev-board" hidden></div>
        <div class="ev-hunt">
        <div class="mp-chips"><span>Niv. <b>100</b></span><span class="lz-rank">Rang IV</span><span class="ty" data-type="${type}" style="--c:#8cc">${typeKo}</span><span class="lz-st">Statuts réduits</span><button class="mp-chip-btn" data-lz-moves="${target}" data-lz-elite="${target}">Voir les capacités <i aria-hidden="true">›</i></button></div>
        <div class="lz-track"><h4 class="cr-eye">Récompenses</h4><div class="lz-rail"></div></div>
        </div>
        <div class="mp-act"><button class="mp-go" data-zone="${target}" data-tier="${tier}">Affronter · Élite ${["", "I", "II", "III", "IV", "V"][tier]}</button></div>
      </div></div>`;
  }
  function lgEliteDetail() {
    return `<div class="mp-det ch-det lg-elite" style="--c:#9c6">${hero('<img src="assets/pokemon/art/150.png" alt="">')}
      <div class="mp-in">
        <div class="ttl ev-ttl"><img src="assets/ui/master-ball.png" alt=""><h3>포켓몬 리그</h3>${helpTip("Élite", "La Ligue revient plus forte, palier par palier.")}<div class="seg ev-seg">
      <button class="" data-lg-view="league">Ligue</button><button class="on" data-lg-view="elite">Élite</button></div></div>
        <div class="mp-chips"><span>Niv. <b>100</b></span><span class="lz-rank">Rang IV</span><span>5 dresseurs d'affilée</span><span class="lz-st">Statuts réduits</span><span class="warn">Une défaite = retour au 1er dresseur</span></div>
        <div class="lz-track"><h4 class="cr-eye">Récompenses</h4><div class="lz-rail"></div></div>
        <div class="mp-act"><button class="mp-go" data-league="kanto" data-tier="4">Affronter · Élite IV</button></div>
      </div></div>`;
  }
  function undergroundShell() {
    return `<div class="map-region ug" style="--c:var(--under)" data-tab="exp">
        <div class="map-head"><img src="assets/ui/explorer-kit.png" alt=""><h2>Souterrain</h2>${helpTip("Souterrain", "Envoie 3 Pokémon : ils descendent d'étage en étage.")}

          <div class="map-sum" data-ug-sum></div></div>
        <div class="map-body"><div class="seg ug-tabs"><button data-ug-tab="exp">Expéditions</button><button data-ug-tab="geo">Géodes</button><button data-ug-tab="shop">Boutique</button></div>
        <div class="ug-page ug-pg-exp"><div class="ug-bays" data-ug-bays></div></div>
        <div class="ug-page ug-pg-geo"><div data-ug-geos></div><div data-ug-bag></div></div>
        <div class="ug-page ug-pg-shop"><div class="zone-box ug-counter"></div></div>
      </div></div>
      <div class="ug-big" data-ug-big hidden></div>`;
  }
  function pickerShell({slots = 6, title = "엘리트 IV vs 그란돈", sub = "Lv.100 땅 전설의 포켓몬 0/1"} = {}) {
    const slotHtml = Array.from({length: slots}, (_, i) => `<div class="slot empty" data-slot="${i}">+</div>`).join("");
    return `<div class="evt-pick-back" id="evt-pick"><div class="evt-pick compact"><div class="evt-head"><div class="map-region team-panel"><div class="map-head" id="evt-pick-head"><span class="evt-leg"><img src="assets/pokemon/art/383.png" alt=""></span><h2>${title}</h2>
      <span class="evt-meta"><span class="evt-lv">${sub}</span></span><div class="map-sum"><span class="team-avg">Niveau moyen <b>—</b></span>
        <button class="evt-x dc-x" data-evt-close title="Fermer"><i class="dc-x-ic"></i></button></div></div>
          <div class="rp-fuse" id="evt-fuse"><div class="team-slots mini" id="evt-team">${slotHtml}</div><span class="rp-div"></span><div id="evt-pop-side"></div></div></div>
        <div class="evt-lendline" id="evt-lendline" hidden></div>
        <div class="rp-search"><div id="evt-pop"></div>
        <div class="rp-bar"><div class="evt-seg" id="evt-seg" hidden></div><div class="pc-filters">
          <input type="search" id="evt-search" placeholder="Rechercher un Pokémon…" autocomplete="off">
          <button class="chip btn small ghost" id="evt-shiny" title="Chromatiques"></button>
          <div id="evt-sf"></div>
        </div></div><div class="pc-active" id="evt-active" hidden></div></div></div>
        <div class="pc-grid" id="evt-pc"></div><div class="evt-lend" id="evt-lend" hidden></div><div class="evt-log" id="evt-log" hidden></div>
        <div class="evt-foot" id="evt-foot"></div>
        <div class="evt-go" id="evt-go" hidden></div>
      </div></div>`;
  }
  return {mapShell, chapterDetail, zoneDetail, eliteDetail, lgEliteDetail, undergroundShell, pickerShell};
})();

// Exact positional DOM morph copied from live bundle app.443c0fff1a.js (v0.6.35):
// app.pretty.js lines 87330-87385 (t.UI.morph = ps, inner Ks).
function createMorph(doc) {
  const Xa = doc.createElement("template");
  const ts = ["onclick", "onkeydown", "onpointerdown", "onpointerup", "oninput", "onchange",
    "onmouseenter", "onmouseleave", "onfocus", "onblur"];
  function Ks(ie, lt) {
    const ta = [...ie.childNodes];
    const Ht = [...lt.childNodes];
    Ht.forEach((Na, Ya) => {
      const is = ta[Ya];
      if (!is) { ie.appendChild(Na); return; }
      if (is.nodeType !== Na.nodeType || is.nodeName !== Na.nodeName) { is.replaceWith(Na); return; }
      if (is.nodeType !== 1) { is.nodeValue !== Na.nodeValue && (is.nodeValue = Na.nodeValue); return; }
      const Bs = is.tagName === "IMG" && is.getAttribute("src") === Na.getAttribute("src");
      for (const vs of [...is.attributes]) !Na.hasAttribute(vs.name) && !(Bs && vs.name === "style") && is.removeAttribute(vs.name);
      for (const vs of Na.attributes) is.getAttribute(vs.name) !== vs.value && !(Bs && vs.name === "style") && is.setAttribute(vs.name, vs.value);
      for (const vs of ts) is[vs] && (is[vs] = null);
      Ks(is, Na);
      (is.tagName === "INPUT" || is.tagName === "TEXTAREA") && is !== doc.activeElement
        ? (is.value !== Na.value && (is.value = Na.value), is.checked !== Na.checked && (is.checked = Na.checked))
        : is.tagName === "SELECT" && is.value !== Na.value && (is.value = Na.value);
    });
    for (let Na = Ht.length; Na < ta.length; Na++) ta[Na].remove();
  }
  return function morph(container, html) {
    Xa.innerHTML = html;
    Ks(container, Xa.content);
    return container;
  };
}

const BASE_HTML = `<div id="screen-map" class="screen active"><div id="map-root"></div></div>` +
  `<div id="screen-underground" class="screen"><div id="ug-root"></div></div>` +
  `<div id="screen-raid" class="screen"></div>` +
  `<div id="screen-tower" class="screen"><div id="tower-root"></div></div>` +
  `<div id="modal-root"></div><div id="evt-host"></div>`;

const THEOS = {mode: "capture", encounter: "zone", zone: 386, target: 386, title: "테오키스 (어택폼)", types: ["psychic"], level: 70, size: 6, region: null};
const REGICE = {mode: "elite", target: 378, zone: 378, chroma: 0, again: false, tier: 4, types: ["ice"], title: "레지아이스"};
const LGELITE = {mode: "elite-league", region: "kanto", tier: 4};
const STONE = {mode: "farm", chapter: 1};
const VIOLA = {mode: "farm", chapter: 2};
const UG_ANCIENT = {mode: "expedition", pickerBay: 2, pickerTheme: "ancient"};
const DARK_TEAM4 = {mode: "elite", target: 197, zone: 197, chroma: 0, again: false, tier: 4, types: ["dark"], title: "엘리트 IV vs 블래키"};

function makeEngine(kind, doc) {
  // kind: "chrome" | "safari" | "control"
  const state = {screen: null, listener: null, timers: [], intervals: []};
  const chrome = {
    runtime: {
      id: "pkc-test",
      onMessage: {addListener(fn) { state.listener = fn; }},
      getURL: p => "https://example.invalid/" + p,
      sendMessage: async () => ({}),
    },
  };
  const sandbox = {
    document: doc,
    chrome: kind === "safari" ? {} : chrome,
    assets: {"assets/expedition-rewards/geode-common.png": "data:image/png;base64,AAAA"},
    farmMeterItemNames: {},
    console,
    readGameRoster: () => state.screen,
    timedMegaRaids: {},
    inGameEnabled: () => true,
    setTimeout(fn, ms) { const timer = {fn, ms, cleared: false}; state.timers.push(timer); return timer; },
    clearTimeout(timer) { if (timer) timer.cleared = true; },
    setInterval(fn, ms) { state.intervals.push({fn, ms}); return state.intervals.length; },
    clearInterval() {},
  };
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(hintsSrc, context);
  vm.runInContext(fs.readFileSync(path.join(root, "extension/expedition-reward-display.js"), "utf8"), context);
  vm.runInContext("globalThis.__displayKey = screen => recommendationDisplayKey(screen);", context);
  let receive;
  if (kind === "chrome") {
    vm.runInContext(calcSrc, context);
    receive = message => state.listener(message, {id: "pkc-test"});
  } else if (kind === "safari") {
    const block = safariCalculatorBlock(safariSrc);
    vm.runInContext(
      "var gameDocument = document; var zoneRegions = {}; var farmLeagueStarts = {}; var timedMegaRaids = {};\n" +
      block + "\nglobalThis.__safariReceive = mountInlineCalculator();",
      context,
    );
    receive = message => sandbox.__safariReceive(message);
  } else {
    // Control: same message pipeline without touching the DOM.
    receive = () => {};
  }
  function flush() {
    for (let guard = 0; guard < 50 && state.timers.length; guard++) {
      const pending = state.timers.splice(0);
      for (const timer of pending) if (!timer.cleared) timer.fn();
    }
  }
  return {
    state, context, sandbox, receive, flush,
    setScreen(screen) { state.screen = screen; },
    displayKey() { return sandbox.__displayKey(state.screen); },
    sendRecommendation(groups) {
      const key = this.displayKey();
      receive({
        type: "pkc-recommendation-hints",
        result: {key, groups: groups ?? [{label: "추천", metric: "상대 이로치 V", members: [{uid: "u1", name: "갸라도스"}]}], summary: "", supportKeys: []},
        config: {},
      });
    },
    tick() { for (const interval of state.intervals) interval.fn(); },
  };
}

function stripSummary(node) {
  if (!node) return node;
  const copy = node.cloneNode(true);
  const remove = el => {
    for (const child of el.children) {
      if (child.hasAttribute("data-pkc-calc-summary")) child.remove();
      else remove(child);
    }
  };
  remove(copy);
  return copy;
}

function gameSignature(doc) {
  return {
    map: stripSummary(doc.getElementById("map-root"))?.innerHTML ?? null,
    evt: stripSummary(doc.getElementById("evt-host"))?.innerHTML ?? null,
    ug: stripSummary(doc.getElementById("ug-root"))?.innerHTML ?? null,
  };
}

function assertNoActionBar(doc, where) {
  assert.ok(!doc.querySelector("[data-pkc-calc-action]"), `${where}: data-pkc-calc-action inserted`);
  assert.ok(!doc.querySelector("[data-pkc-calc-run]"), `${where}: run button inserted`);
  assert.ok(!doc.querySelector("[data-pkc-sim-options]"), `${where}: simulation options inserted`);
  assert.ok(!doc.querySelector("[data-pkc-calc-progress]"), `${where}: progress element inserted`);
  assert.ok(!doc.querySelector("[data-pkc-calc-status]"), `${where}: status element inserted`);
}

function assertDetail(doc, title, where) {
  assertNoActionBar(doc, where);
  const mapRoot = doc.getElementById("map-root");
  const ttl = mapRoot.querySelector(".mp-det .ttl.ev-ttl");
  assert.ok(ttl, `${where}: .ttl.ev-ttl missing`);
  assert.ok(!ttl.querySelector(".ttl-t"), `${where}: stale div.ttl-t inside .ttl`);
  assert.ok(!ttl.querySelector("[data-pkc-calc-summary]"), `${where}: summary mounted inside .ttl header`);
  const ttlText = ttl.textContent.replace(/\s+/g, " ");
  assert.ok(ttlText.includes(title), `${where}: detail title missing (${ttlText.trim().slice(0, 80)})`);
  assert.ok(!/배지|스톤|버그|웅|비올라/.test(ttlText), `${where}: chapter text leaked into .ttl (${ttlText.trim().slice(0, 80)})`);
  assert.ok(!mapRoot.querySelector(".ttl-t"), `${where}: div.ttl-t present on a detail screen`);
  const summaries = doc.querySelectorAll("details[data-pkc-calc-summary]");
  assert.equal(summaries.length, 1, `${where}: expected exactly one summary details`);
  const overview = summaries[0];
  const mpIn = mapRoot.querySelector(".mp-in");
  assert.ok(overview.parentElement === mpIn, `${where}: summary not in .mp-in`);
  assert.ok(overview.previousElementSibling === ttl, `${where}: summary is not right after .ttl`);
  const kids = overview.children;
  assert.equal(kids.length, 2, `${where}: summary children changed`);
  assert.equal(kids[0].tagName, "SUMMARY", `${where}: summary child is not ours`);
  assert.equal(kids[1].tagName, "SPAN", `${where}: summary body child is not ours`);
  assert.ok(kids[0].textContent.includes("갸라도스") && kids[0].textContent.includes("추천"), `${where}: summary text wrong (${kids[0].textContent})`);
  assert.ok(kids[1].textContent === kids[0].textContent, `${where}: summary body differs`);
}

function assertChapter(doc, {leader, title}, where) {
  assertNoActionBar(doc, where);
  const mapRoot = doc.getElementById("map-root");
  const ttl = mapRoot.querySelector(".mp-det.ch-det .ttl");
  assert.ok(ttl, `${where}: chapter .ttl missing`);
  const kids = ttl.children.map(child => child.tagName + (child.getAttribute("class") ? "." + child.getAttribute("class").trim() : ""));
  assert.deepEqual(kids, ["SPAN.pbadge", "DIV.ttl-t"], `${where}: chapter .ttl children damaged: ${kids.join(", ")}`);
  const ttlT = ttl.querySelector(".ttl-t");
  const text = ttlT.textContent.replace(/\s+/g, " ");
  assert.ok(text.includes(leader) && text.includes(title), `${where}: chapter title damaged (${text.trim()})`);
  assert.ok(!doc.querySelector("details[data-pkc-calc-summary]"), `${where}: summary still shown on chapter screen`);
}

function assertUnderground(doc, where) {
  assertNoActionBar(doc, where);
  const region = doc.querySelector("#ug-root .map-region.ug");
  assert.ok(region, `${where}: underground region missing`);
  const head = region.querySelector(".map-head");
  assert.ok(!head.querySelector("[data-pkc-calc-summary]"), `${where}: summary mounted inside .map-head`);
  const summaries = doc.querySelectorAll("details[data-pkc-calc-summary]");
  assert.equal(summaries.length, 1, `${where}: expected exactly one underground summary`);
  const overview = summaries[0];
  assert.ok(overview.parentElement === region, `${where}: underground summary not direct child of .map-region.ug`);
  assert.ok(overview.previousElementSibling === head, `${where}: underground summary not right after .map-head`);
  const summary = overview.querySelector("summary");
  assert.ok(summary && summary.textContent.includes("평균 32층") && summary.textContent.includes("갸라도스"),
    `${where}: underground summary text wrong (${summary?.textContent})`);
}

function assertPicker(doc, slots, title, where) {
  assertNoActionBar(doc, where);
  const picker = doc.getElementById("evt-pick");
  assert.ok(picker, `${where}: picker missing`);
  const fuse = picker.querySelector("#evt-fuse");
  const fuseKids = fuse.children.map(child => child.tagName + (child.getAttribute("class") ? "." + child.getAttribute("class").trim().replace(/\s+/g, ".") : "") + (child.id ? "#" + child.id : ""));
  assert.deepEqual(fuseKids, ["DIV.team-slots.mini#evt-team", "SPAN.rp-div", "DIV#evt-pop-side"], `${where}: #evt-fuse children damaged: ${fuseKids.join(", ")}`);
  assert.equal(fuse.querySelectorAll(".slot").length, slots, `${where}: slot count changed`);
  assert.ok(fuse.textContent.includes("+") && fuse.textContent.replace(/\s+/g, " ").trim().replace(/[+\s]/g, "") === "", `${where}: #evt-fuse has leaked text (${fuse.textContent.replace(/\s+/g, " ").trim().slice(0, 80)})`);
  assert.ok(!doc.querySelector("#evt-pick [data-pkc-calc-summary]"), `${where}: summary mounted in picker`);
  assert.ok(!doc.querySelector("#evt-host details[data-pkc-calc-summary]"), `${where}: summary present in picker host`);
  assert.ok(picker.textContent.includes(title), `${where}: picker title missing`);
}

function createScene(kind) {
  const doc = createDocument(BASE_HTML);
  const morph = createMorph(doc);
  const engine = makeEngine(kind, doc);
  const mapScreen = doc.getElementById("screen-map");
  const ugScreen = doc.getElementById("screen-underground");
  const mapRoot = doc.getElementById("map-root");
  const ugRoot = doc.getElementById("ug-root");
  const evtHost = doc.getElementById("evt-host");
  const steps = [];
  function click() { doc.dispatchEvent({type: "click", target: doc}); }
  function showMap() {
    mapScreen.classList.add("active");
    ugScreen.classList.remove("active");
  }
  const runCheck = check => { if (check && kind !== "control") check(); };
  function mapTransition(label, detailHtml, screen, {rec = true, check} = {}) {
    showMap();
    engine.setScreen(screen);
    click();
    morph(mapRoot, T.mapShell(detailHtml));
    if (rec) engine.sendRecommendation();
    engine.flush();
    runCheck(check);
    steps.push({label, sig: gameSignature(doc)});
  }
  function underground(label, {rebuild = false, check} = {}) {
    click();
    mapScreen.classList.remove("active");
    ugScreen.classList.add("active");
    ugRoot.innerHTML = T.undergroundShell();
    engine.setScreen(UG_ANCIENT);
    engine.sendRecommendation([{label: "고대 팀", metric: "평균 32층", bay: 2, theme: "ancient", members: [{uid: "u1", name: "갸라도스"}]}]);
    engine.flush();
    if (rebuild) {
      click();
      ugRoot.innerHTML = T.undergroundShell();
      engine.sendRecommendation([{label: "고대 팀", metric: "평균 32층", bay: 2, theme: "ancient", members: [{uid: "u1", name: "갸라도스"}]}]);
      engine.flush();
    }
    engine.tick();
    runCheck(check);
    steps.push({label, sig: gameSignature(doc)});
  }
  function openPicker(label, html, screen, groups, {check} = {}) {
    evtHost.innerHTML = html;
    doc.getElementById("evt-pick").classList.add("open");
    engine.setScreen(screen);
    click();
    engine.sendRecommendation(groups);
    engine.flush();
    runCheck(check);
    steps.push({label, sig: gameSignature(doc)});
  }
  function closePicker(label, {check} = {}) {
    click();
    doc.getElementById("evt-pick")?.classList.remove("open");
    engine.flush();
    runCheck(check);
    steps.push({label, sig: gameSignature(doc)});
    evtHost.innerHTML = "";
  }
  engine.tick();
  return {doc, engine, mapScreen, ugScreen, mapRoot, ugRoot, evtHost, steps, click, showMap, mapTransition, underground, openPicker, closePicker};
}

const UG_GROUPS = [{label: "고대 팀", metric: "평균 32층", bay: 2, theme: "ancient", members: [{uid: "u1", name: "갸라도스"}]}];
const ELITE_GROUPS = [{label: "추천", metric: "상대 이로치 V", members: [{uid: "u1", name: "갸라도스"}]}];

function runMacroCycle(scene, cycleIndex, {compactMode = false} = {}) {
  const wrap = html => compactMode ? html.replace(/>\s+</g, "><").trim() : html;
  const where = label => `${scene.engineKind} cycle ${cycleIndex} ${label}`;
  // 1. 테오키스 (어택폼)
  scene.mapTransition("theos", wrap(T.zoneDetail()), THEOS, {
    check: () => assertDetail(scene.doc, "테오키스 (어택폼)", where("테오키스")),
  });
  // 2. 스톤배지 / 버그배지 챕터
  const chapter = cycleIndex % 2 === 0
    ? {leader: "웅", type: "rock", typeKo: "바위", title: "스톤배지"}
    : {leader: "비올라", type: "bug", typeKo: "벌레", title: "버그배지"};
  scene.mapTransition("chapter", wrap(T.chapterDetail(chapter)), STONE, {
    rec: false,
    check: () => assertChapter(scene.doc, chapter, where("챕터")),
  });
  // 3. 레지아이스 (가끔 엘리트 리그도 거쳐 감)
  if (cycleIndex % 10 === 5) {
    scene.mapTransition("lgelite", wrap(T.lgEliteDetail()), LGELITE, {
      check: () => assertDetail(scene.doc, "포켓몬 리그", where("엘리트 리그")),
    });
  }
  scene.mapTransition("regice", wrap(T.eliteDetail()), REGICE, {
    check: () => assertDetail(scene.doc, "레지아이스", where("레지아이스")),
  });
  // 4. 지하통로 고대 팀3 (innerHTML 재생성 포함 + 3슬롯 팀 선택창)
  scene.underground("ug", {
    rebuild: cycleIndex % 3 === 0,
    check: () => assertUnderground(scene.doc, where("지하통로")),
  });
  scene.openPicker("ug-team3",
    wrap(T.pickerShell({slots: 3, title: "팀 3 · 고대", sub: "3슬롯"})),
    UG_ANCIENT, UG_GROUPS,
    {check: () => assertPicker(scene.doc, 3, "팀 3 · 고대", where("지하통로 고대 팀3"))});
  scene.closePicker("ug-team3-close", {
    check: () => assertUnderground(scene.doc, where("지하통로 복귀")),
  });
  // 5. 어둠 팀4 (엘리트 IV 악 6슬롯 팀 선택창)
  scene.mapTransition("dark-base", wrap(T.eliteDetail({title: "엘리트 IV vs 블래키", target: "197", type: "dark", typeKo: "악"})), DARK_TEAM4, {
    check: () => assertDetail(scene.doc, "엘리트 IV vs 블래키", where("어둠 팀4 배경")),
  });
  scene.openPicker("dark-team4",
    wrap(T.pickerShell({slots: 6, title: "엘리트 IV vs 블래키", sub: "Lv.100 악 전설의 포켓몬 0/1"})),
    DARK_TEAM4, ELITE_GROUPS,
    {check: () => assertPicker(scene.doc, 6, "엘리트 IV vs 블래키", where("어둠 팀4"))});
  scene.closePicker("dark-team4-close", {
    check: () => assertDetail(scene.doc, "엘리트 IV vs 블래키", where("어둠 팀4 복귀")),
  });
}

for (const kind of ["chrome", "safari"]) {
  test(`${kind} calculator survives 55 × t.UI.morph screen cycles (테오키스→스톤/버그배지→레지아이스→지하통로 고대 팀3→어둠 팀4)`, () => {
    const scene = createScene(kind);
    scene.engineKind = kind;
    for (let cycle = 0; cycle < 55; cycle++) runMacroCycle(scene, cycle);
    // 55 cycles × (테오키스→챕터→레지아이스→지하통로+팀3→어둠 팀4) = 275 named transitions.
    assert.ok(scene.steps.length >= 55 * 5, "stress run must cover at least 50 cycles");
    assertNoActionBar(scene.doc, "final");
  });
}

test("Chrome and Safari game DOM stays identical to a no-extension control run (5-screen sequence)", () => {
  const signatures = {};
  for (const kind of ["control", "chrome", "safari"]) {
    const scene = createScene(kind);
    scene.engineKind = kind;
    runMacroCycle(scene, 0);
    signatures[kind] = scene.steps.map(step => step.sig);
  }
  assert.deepEqual(signatures.chrome, signatures.control, "Chrome extension changed game DOM");
  assert.deepEqual(signatures.safari, signatures.control, "Safari calculator changed game DOM");
});

test("compact (no-whitespace) templates: summary detaches and re-mounts safely, no game residue", () => {
  for (const kind of ["chrome", "safari"]) {
    const scene = createScene(kind);
    scene.engineKind = kind;
    for (let cycle = 0; cycle < 8; cycle++) runMacroCycle(scene, cycle, {compactMode: true});
    assertNoActionBar(scene.doc, "compact final");
  }
});

test("overview integrity guard: a compact template whose <details> lands on the summary index is left to the game and the summary is recreated", () => {
  const compactZone = ('<div class="mp-det"><div class="mp-hero"></div><div class="mp-in">' +
    '<div class="ttl ev-ttl"><h3>테오키스 (어택폼)</h3><button type="button" class="info-tip">i</button><div class="seg ev-seg"><button>구역</button></div></div>' +
    '<div class="ev-board" hidden></div><div class="ev-hunt"><div class="mp-chips"><button data-lz-moves="386">Voir</button></div></div>' +
    '<div class="mp-act"><button>Affronter</button></div></div></div>');
  const compactGameDetails = ('<div class="mp-det"><div class="mp-hero"></div><div class="mp-in">' +
    '<div class="ttl ev-ttl"><h3>테오키스 (어택폼)</h3><button type="button" class="info-tip">i</button><div class="seg ev-seg"><button>구역</button></div></div>' +
    '<details class="game-fold" data-fold="game"><summary>게임 접이식</summary><p>게임 내용</p></details>' +
    '<div class="ev-hunt"><div class="mp-chips"><button data-lz-moves="386">Voir</button></div></div>' +
    '<div class="mp-act"><button>Affronter</button></div></div></div>');
  for (const kind of ["chrome", "safari"]) {
    const doc = createDocument(BASE_HTML);
    const morph = createMorph(doc);
    const engine = makeEngine(kind, doc);
    doc.dispatchEvent({type: "click", target: doc});
    engine.setScreen(THEOS);
    morph(doc.getElementById("map-root"), T.mapShell(compactZone));
    engine.sendRecommendation();
    engine.flush();
    assertDetail(doc, "테오키스 (어택폼)", `${kind} guard before`);
    // The overview sits at .mp-in child index 1 (no whitespace text nodes); the next morph
    // puts a game <details> at the same index, so the positional morph mutates our node in place.
    doc.dispatchEvent({type: "click", target: doc});
    morph(doc.getElementById("map-root"), T.mapShell(compactGameDetails));
    engine.sendRecommendation();
    engine.flush();
    const gameFold = doc.querySelector("details.game-fold");
    assert.ok(gameFold, `${kind}: game <details> was removed by the guard`);
    assert.equal(gameFold.hasAttribute("data-pkc-calc-summary"), false);
    assert.equal(gameFold.textContent.replace(/\s+/g, " ").trim(), "게임 접이식게임 내용");
    const overviews = doc.querySelectorAll("details[data-pkc-calc-summary]");
    assert.equal(overviews.length, 1, `${kind}: guard did not recreate exactly one summary`);
    assert.ok(overviews[0].previousElementSibling === doc.querySelector(".ttl.ev-ttl"));
    assert.ok(overviews[0].querySelector("summary").textContent.includes("갸라도스"));
    assert.ok(!doc.querySelector(".ttl.ev-ttl .ttl-t"));
  }
});


for (const kind of ["chrome", "safari"]) test(kind + " expedition bag total/remaining controls stay mounted", () => {
  const doc = createDocument('<div id="screen-underground" class="active"><div><div><img src="assets/pokemon/1.png"><img src="assets/pokemon/2.png"><img src="assets/pokemon/3.png"></div><div><span>가방</span><span id="native-reward"><img src="assets/items/foo.png">1</span></div></div></div>');
  const engine = makeEngine(kind, doc);
  engine.setScreen({mode:"expedition", runs:[{bay:0, start:Date.now()-30000, end:Date.now()+60000,
    team:[{id:1},{id:2},{id:3}], rewards:[{kind:"geode",key:0,count:5}],
    remainingRewards:[{kind:"geode",key:0,count:2},{kind:"geode",key:1,count:1}]}]});
  engine.tick();
  const controls = doc.querySelector("[data-pkc-bag-controls]");
  assert.ok(controls);
  const buttons = controls.querySelectorAll("button");
  assert.equal(buttons.length,3);
  buttons[1].click();
  assert.equal(doc.querySelector("[data-pkc-bag-controls]"),controls);
  assert.equal(buttons[1].getAttribute("aria-pressed"),"true");
  const preview = doc.querySelector("[data-pkc-bag-preview]");
  assert.ok(preview);
  assert.equal(preview.querySelector("small").textContent,"5");
  assert.ok(preview.querySelector("img").src.includes(kind === "safari" ? "data:image" : "geode-common.png"));
  buttons[2].click();
  assert.deepEqual([...preview.querySelectorAll("small")].map(node => node.textContent),["1","2"]);
  if (kind === "safari") assert.match(preview.textContent,/조금 드묾 원석/);
  engine.tick();
  assert.equal(doc.querySelector("[data-pkc-bag-controls]"),controls);
  buttons[0].click();
  assert.equal(doc.querySelector("[data-pkc-bag-preview]"),null);
  assert.equal(doc.getElementById("native-reward").hasAttribute("data-pkc-bag-native-hidden"),false);
});

test("Safari 게임 위젯에 실측 타이머를 붙이지 않고 가이드 타이머는 유지한다", () => {
  const start = safariSrc.indexOf("function mobileInlineWidgets(");
  assert.ok(start >= 0);
  const brace = safariSrc.indexOf("{", start);
  const inline = safariSrc.slice(start, matchingBrace(safariSrc, brace) + 1);
  assert.match(inline, /placeAt\(chip\("mega",/);
  assert.doesNotMatch(inline, /farm-meter-indicator|chip\("meter"|실측 중/);
  const meter = fs.readFileSync(path.join(root, "extension/farm-meter.js"), "utf8");
  assert.match(meter, /timer\.textContent = minutes/);
  assert.match(safariSrc, /timer\.textContent = minutes/);
});
