"use strict";

importScripts("game-data.js", "game-alerts.js", "game-alert-worker.js");

const gameOrigins = new Set(["https://pokecatch-online.app", "https://pokecatch-online.netlify.app"]);
const guidePage = chrome.runtime.getURL("popup.html");
const calculationTickets = new Map();

function resetNativeAction() {
  chrome.sidePanel?.setPanelBehavior?.({openPanelOnActionClick: false})?.catch(() => {});
}

chrome.runtime.onInstalled.addListener(() => {
  resetNativeAction();
  chrome.contextMenus.removeAll(() => chrome.contextMenus.create({
    id: "open-game-panel", title: "게임 옆에 가이드 붙이기", contexts: ["action"],
    documentUrlPatterns: [...gameOrigins].map((origin) => origin + "/*"),
  }));
});
chrome.runtime.onStartup.addListener(resetNativeAction);
chrome.tabs.onRemoved.addListener((tabId) => {
  calculationTickets.delete(tabId);
  (chrome.storage?.session ?? chrome.storage?.local)?.remove(`raid-result:${tabId}`)?.catch(() => {});
});

function isGameTab(tab) {
  return tab.id != null && tab.url && gameOrigins.has(new URL(tab.url).origin);
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!sender.tab || !isGameTab(sender.tab) || sender.id !== chrome.runtime.id) return;
  if (message?.type === "pkc-inline-calc-ticket" && sender.frameId === 0 && gameOrigins.has(sender.origin) &&
      typeof message.key === "string" && message.key.length < 500) {
    const token = crypto.randomUUID();
    const tabId = sender.tab.id;
    const url = new URL(guidePage);
    url.searchParams.set("gameTab", tabId);
    url.searchParams.set("inlineRun", token);
    calculationTickets.set(tabId, {url: url.href, token, key: message.key,
      level100: message.level100 === true, trials: message.trials === 500 ? 500 : 100,
      dailyRegion: typeof message.dailyRegion === "string" && /^[a-z0-9-]{1,24}$/.test(message.dailyRegion) ? message.dailyRegion : null,
      expires: Date.now() + 10000});
    reply({url: url.href, token});
  } else if (message?.type === "pkc-inline-calc-claim" && sender.frameId > 0) {
    const ticket = calculationTickets.get(sender.tab.id);
    if (!ticket || ticket.token !== message.token || ticket.url !== sender.url || ticket.expires < Date.now()) return;
    calculationTickets.delete(sender.tab.id);
    reply({key: ticket.key, level100: ticket.level100, trials: ticket.trials, dailyRegion: ticket.dailyRegion});
  }
});

async function openDockedPanel(tab) {
  const url = isGameTab(tab) ? `${guidePage}?gameTab=${tab.id}` : `${guidePage}?tab=1`;
  if (isGameTab(tab)) {
    try {
      const [injected] = await chrome.scripting.executeScript({
        target: {tabId: tab.id}, func: toggleGamePanel, args: [url, chrome.runtime.getManifest().version],
      });
      if (injected?.result) return;
    } catch {
      // If the game page cannot be injected, open the guide in a normal tab.
    }
  }
  await chrome.tabs.create({url});
}

chrome.action.onClicked.addListener((tab) => {
  void openDockedPanel(tab);
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "open-game-panel" && tab) void openDockedPanel(tab);
});

function toggleGamePanel(url, version) {
  const id = "pokecatch-guide-arc-panel";
  const existing = document.getElementById(id);
  if (existing?.dataset.guideVersion === version) {
    existing.dispatchEvent(new Event("pokecatch-guide-toggle"));
    return true;
  }

  const root = document.documentElement;
  if (existing) {
    existing.remove();
    root.removeAttribute("data-pokecatch-guide-dock");
    document.getElementById(id + "-layout")?.remove();
  }
  if (innerWidth < 700) return false;

  const layout = document.createElement("style");
  layout.id = id + "-layout";
  layout.textContent = `
    html[data-pokecatch-guide-dock] { --pkc-dock-width: clamp(264px, 26vw, 336px); --pkc-dock-space: calc(var(--pkc-dock-width) + 8px); }
    html[data-pokecatch-guide-dock="collapsed"] { --pkc-dock-width: 74px; }
    html[data-pokecatch-guide-dock] > body { width: calc(100% - var(--pkc-dock-space)); min-width: 0; }
    html[data-pokecatch-guide-dock] :is(.modal-root, .evt-pick-back, .confetti-layer, .hatch-fx,
      .tv-fx, .rc-fx, .title-fx, .lab-fx, .legend-intro.replay, .sleep-fx, .ng-fx, .ug-big, .gd-fx, .trim-fx, .cu-veil,
      .rm-back) {
      right: var(--pkc-dock-space);
    }
    html[data-pokecatch-guide-dock] :is(.mvd-root, .pg-narrow .pg-info, .pg-narrow .pg-scrim) {
      right: var(--pkc-dock-space);
      max-width: calc(100% - var(--pkc-dock-space));
    }
    html[data-pokecatch-guide-dock] :is(.tabs, .side-nav, .nav-grp-in) {
      right: calc(8px + var(--pkc-dock-space));
    }
    html[data-pokecatch-guide-dock] :is(.toasts, .swap-hint) {
      left: calc((100% - var(--pkc-dock-space)) / 2);
      max-width: calc(100% - var(--pkc-dock-space) - 24px);
    }
    html[data-pokecatch-guide-dock] .evt-pick {
      max-width: 100%;
      box-sizing: border-box;
    }
  `;
  const host = document.createElement("div");
  host.id = id;
  host.dataset.guideVersion = version;
  const shadow = host.attachShadow({mode: "closed"});
  const style = document.createElement("style");
  style.textContent = `
    :host {
      all: initial; position: fixed; top: 8px; right: 8px; z-index: 2147483647;
      display: block; width: var(--pkc-dock-width);
      color-scheme: dark; font: 13px/1.4 system-ui, sans-serif;
    }
    section {
      display: grid; grid-template-rows: auto minmax(0, 1fr);
      height: calc(100dvh - 16px); overflow: hidden;
      background: #141827; color: #f2f4fb; border: 1px solid #304362;
      border-radius: 12px; box-shadow: 0 8px 24px #0008;
    }
    :host([data-collapsed]) section { height: auto; }
    header { display: flex; align-items: center; gap: 8px; padding: 6px 8px; }
    button, a {
      border: 1px solid #304362; border-radius: 6px; padding: 4px 8px;
      background: #1d263a; color: inherit; font: inherit; cursor: pointer; text-decoration: none;
    }
    :is(button, a):focus-visible { outline: 2px solid #a1dfff; }
    #toggle { margin-left: auto; }
    :host([data-collapsed][data-expedition-running]) #toggle { font-size: 0; }
    :host([data-collapsed][data-expedition-running]) #toggle::after {
      content: ""; display: block; width: 16px; height: 16px; border: 2px solid #a1dfff;
      border-right-color: transparent; border-radius: 50%; animation: pkc-progress-spin .8s linear infinite;
    }
    @keyframes pkc-progress-spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { #toggle::after { animation: none !important; } }
    #settings { font-size: 16px; line-height: 1; }
    #settings[aria-expanded="true"] { color: #a1dfff; border-color: #a1dfff; }
    :host([data-collapsed]) iframe, :host([data-collapsed]) #settings, :host([data-collapsed]) #close, :host([data-collapsed]) a, :host([data-collapsed]) strong { display: none; }
    iframe { width: 100%; height: 100%; min-height: 0; display: block; border: 0; }
  `;
  const box = document.createElement("section");
  box.setAttribute("aria-label", "포케캐치 가이드 패널");
  const header = document.createElement("header");
  const title = document.createElement("strong");
  title.textContent = "포케캐치 가이드";
  const toggle = document.createElement("button");
  toggle.id = "toggle";
  toggle.type = "button";
  toggle.setAttribute("aria-controls", "guide");
  const settings = document.createElement("button");
  settings.id = "settings";
  settings.type = "button";
  settings.title = "가이드 설정";
  settings.setAttribute("aria-label", "가이드 설정");
  settings.setAttribute("aria-expanded", "false");
  settings.textContent = "⚙︎";
  const newTab = document.createElement("a");
  newTab.href = url;
  newTab.target = "_blank";
  newTab.rel = "noopener";
  newTab.textContent = "새 탭";
  const close = document.createElement("button");
  close.id = "close";
  close.type = "button";
  close.textContent = "닫기";
  const frame = document.createElement("iframe");
  frame.id = "guide";
  frame.title = "포케캐치 가이드";
  const dockUrl = new URL(url);
  dockUrl.searchParams.set("dock", "1");
  frame.src = dockUrl.href;
  const frameOrigin = dockUrl.protocol + "//" + dockUrl.host;
  function setSettings(open) {
    settings.setAttribute("aria-expanded", String(open));
    frame.contentWindow?.postMessage({type: "pkc-dock-settings", open}, frameOrigin);
  }
  function receiveSettings(event) {
    if (event.source !== frame.contentWindow || event.origin !== frameOrigin) return;
    if (event.data?.type === "pkc-dock-settings-state") settings.setAttribute("aria-expanded", String(event.data.open === true));
    if (event.data?.type === "pkc-dock-settings-focus") settings.focus();
    if (event.data?.type === "pkc-dock-expedition-state") {
      host.toggleAttribute("data-expedition-running", event.data.running === true);
      toggle.title = event.data.running === true ? "지하통로 계산 중" : "";
    }
  }
  function setCollapsed(collapsed) {
    host.toggleAttribute("data-collapsed", collapsed);
    root.setAttribute("data-pokecatch-guide-dock", collapsed ? "collapsed" : "open");
    toggle.textContent = collapsed ? "펼치기" : "접기";
    toggle.setAttribute("aria-expanded", String(!collapsed));
    toggle.setAttribute("aria-label", collapsed ? "가이드 펼치기" : "가이드 접기");
  }

  setCollapsed(false);
  const flip = () => {
    const collapsed = !host.hasAttribute("data-collapsed");
    if (collapsed) setSettings(false);
    setCollapsed(collapsed);
  };
  settings.addEventListener("click", () => setSettings(settings.getAttribute("aria-expanded") !== "true"));
  frame.addEventListener("load", () => {
    host.removeAttribute("data-expedition-running");
    toggle.title = "";
    if (settings.getAttribute("aria-expanded") === "true") setSettings(true);
  });
  window.addEventListener("message", receiveSettings);
  toggle.addEventListener("click", flip);
  host.addEventListener("pokecatch-guide-toggle", flip);
  close.addEventListener("click", () => {
    window.removeEventListener("message", receiveSettings);
    root.removeAttribute("data-pokecatch-guide-dock");
    layout.remove();
    host.remove();
  });
  header.append(title, toggle, settings, newTab, close);
  box.append(header, frame);
  shadow.append(style, box);
  document.head.append(layout);
  root.append(host);
  return true;
}
