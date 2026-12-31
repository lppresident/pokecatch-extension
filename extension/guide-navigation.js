"use strict";

// v0.5.0: equal top-level tabs (design §3.1) — v0.5.16: 7th tab 'typerank' (타입 랭킹) — 8th tab 'guides' (공략 게시판).
// current · boss · dex · trade · legends · meter · typerank · guides
const guideTabOrder = ["current", "boss", "dex", "trade", "legends", "meter", "typerank", "guides"];
let activeGuideTab = "current";
const guideTabHook = {handler: null, ready: false};

function guideTabButton(tab) {
  return document.querySelector(`#guide-tabs [data-guide-tab="${tab}"]`);
}
function guidePanels() {
  return [...document.querySelectorAll("[data-guide-panel]")];
}
function onGuideTabChange(handler) {
  guideTabHook.handler = typeof handler === "function" ? handler : null;
  if (guideTabHook.handler) guideTabHook.ready = true;
}
function guideTabHooksReady() { return guideTabHook.ready; }
function currentGuideTab() { return activeGuideTab; }

function applyGuideTabDom(tab) {
  const dexOpen = tab === "dex" || tab === "trade";
  for (const button of document.querySelectorAll("#guide-tabs [data-guide-tab]")) {
    button.setAttribute("aria-selected", String(button.dataset.guideTab === tab));
    button.setAttribute("aria-expanded", String(button.dataset.guideTab === tab && dexOpen));
  }
  for (const panel of guidePanels()) {
    const name = panel.dataset.guidePanel;
    panel.hidden = !(name === tab || (dexOpen && name === "dex"));
  }
  const dexView = document.getElementById("dex-view");
  if (dexView) {
    dexView.hidden = !dexOpen;
    if (dexOpen) {
      dexView.setAttribute("aria-label", tab === "trade" ? "교환" : "내 도감");
      const list = document.getElementById("dex-list");
      const trade = document.getElementById("shiny-trade");
      if (list) list.hidden = tab === "trade";
      if (trade) trade.hidden = tab !== "trade";
    }
  }
  const main = document.getElementById("main");
  if (main) main.toggleAttribute("data-guide-drawer", dexOpen || tab === "meter");
  // 공략 게시판 탭은 웹뷰가 본문 높이를 꽉 채우도록 .guide-body의 스크롤을 끄고 flex 열로 둔다.
  const guideBody = document.getElementById("guide-body");
  if (guideBody) guideBody.toggleAttribute("data-guide-embed", tab === "guides");
  const meter = document.getElementById("farm-meter");
  if (meter && tab !== "meter" && typeof closeFarmMeter === "function") closeFarmMeter();
  else if (meter && tab === "meter" && typeof openFarmMeter === "function") openFarmMeter();
}

function setGuideTab(tab, {notify = true, focus = false} = {}) {
  if (!guideTabOrder.includes(tab)) tab = "current";
  if (typeof closeContextSettings === "function") closeContextSettings();
  const previous = activeGuideTab;
  activeGuideTab = tab;
  applyGuideTabDom(tab);
  if (notify && guideTabHook.handler) guideTabHook.handler(tab, previous);
  if (focus) guideTabButton(tab)?.focus({preventScroll: true});
  return tab;
}

// Legacy callers ("game", "dex", "trade", "legends", "meter") keep working.
// v0.5.16: 'typerank'·'guides'는 게임 연결과 무관한 탭이라 게임이 끊겨도 화면으로 되돌리지 않는다.
function showGuideView(view) {
  if (view === "game") {
    if (activeGuideTab !== "current" && activeGuideTab !== "boss" && activeGuideTab !== "typerank" && activeGuideTab !== "guides") setGuideTab("current");
    return;
  }
  if (view === "boss") { setGuideTab("boss"); return; }
  if (guideTabOrder.includes(view)) setGuideTab(view);
}
