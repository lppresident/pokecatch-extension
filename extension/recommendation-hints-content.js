"use strict";

(() => {
  if (globalThis.pkcRecommendationHintsInstalled) return;
  globalThis.pkcRecommendationHintsInstalled = true;
  const renderer = createRecommendationHints(document);
  const results = new Map();
  let config = null, timer = null, observer = null, observed = [], frame = null, pollTimer = null;
  function sync() {
    if (!inGameEnabled("recommendations") || !config || document.hidden || !document.querySelector("#evt-pick.open, #screen-team.active")) {
      syncObserver([]);
      renderer.clear();
      return;
    }
    syncObserver([...document.querySelectorAll("#evt-pick.open #evt-pc, #screen-team.active #pc-grid")]);
    try {
      const screen = readGameRoster(config.zoneRegions, [], null, config.timedMegaRaids, null,
        false, config.dailyRegion, config.leagueStarts, {}, false, false, null, true);
      renderer.sync(screen, results.get(recommendationScopeKey(recommendationDisplayKey(screen))));
    } catch { renderer.clear(); }
  }
  function isBadgeNode(node) {
    return node.nodeType === 1 && Boolean(node.matches?.("[data-pkc-rec-badge]"));
  }
  function onGridMutations(records) {
    if (document.hidden) return;
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType === 1 && !isBadgeNode(node)) { schedule(); return; }
      }
      for (const node of record.removedNodes) {
        if (node.nodeType === 1 && !isBadgeNode(node)) { schedule(); return; }
      }
    }
  }
  // VGrid mounts and replaces its 4-row blocks while the picker or team grid scrolls or re-renders.
  // Watch the active grids so new cells get their badge on the next animation frame instead of
  // waiting for the 850ms tick. Observe only while a grid is active and disconnect when it closes.
  function syncObserver(grids) {
    if (observer && grids.length === observed.length && grids.every((grid, index) => grid === observed[index])) return;
    if (observer) { observer.disconnect(); observer = null; }
    observed = grids;
    if (!grids.length) return;
    observer = new MutationObserver(onGridMutations);
    for (const grid of grids) observer.observe(grid, {childList: true, subtree: true});
  }
  function schedule() {
    if (frame != null || document.hidden) return;
    const view = document.defaultView;
    const raf = view?.requestAnimationFrame?.bind(view);
    if (raf) frame = raf(() => { frame = null; sync(); });
    else frame = setTimeout(() => { frame = null; sync(); }, 16);
  }
  function cleanup() {
    clearTimeout(timer);
    timer = null;
    clearInterval(pollTimer);
    pollTimer = null;
    if (observer) { observer.disconnect(); observer = null; observed = []; }
    if (frame != null) {
      const view = document.defaultView;
      const cancel = view?.cancelAnimationFrame?.bind(view);
      if (cancel) cancel(frame); else clearTimeout(frame);
      frame = null;
    }
    renderer.clear();
  }
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || message?.type !== "pkc-recommendation-hints") return;
    if (message.clear) { results.clear(); config = null; syncObserver([]); renderer.clear(); return; }
    if (!message.result?.key || !message.config) return;
    config = message.config;
    const result = message.result;
    const scopeKey = recommendationScopeKey(result.key);
    if (!scopeKey) return;
    results.delete(scopeKey);
    if (result.groups?.length) results.set(scopeKey, result);
    if (results.size > 24) results.delete(results.keys().next().value);
    sync();
    sendResponse?.({ok: true});
  });
  function queue() {
    clearTimeout(timer);
    timer = setTimeout(sync, 60);
  }
  document.addEventListener("click", queue, true);
  document.addEventListener("visibilitychange", sync);
  function startPolling() {
    if (pollTimer == null) pollTimer = setInterval(sync, 850);
    sync();
  }
  document.defaultView?.addEventListener("pagehide", cleanup);
  document.defaultView?.addEventListener("pageshow", startPolling);
  startPolling();
})();
