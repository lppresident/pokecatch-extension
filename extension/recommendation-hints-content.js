"use strict";

(() => {
  if (globalThis.pkcRecommendationHintsInstalled) return;
  globalThis.pkcRecommendationHintsInstalled = true;
  const renderer = createRecommendationHints(document);
  const results = new Map();
  let config = null, timer = null;
  function sync() {
    if (!inGameEnabled("recommendations") || !config || document.hidden || !document.querySelector("#evt-pick.open, #screen-team.active")) {
      renderer.clear();
      return;
    }
    try {
      const screen = readGameRoster(config.zoneRegions, [], null, config.timedMegaRaids, null,
        false, config.dailyRegion, config.leagueStarts, {}, false, false, null, true);
      renderer.sync(screen, results.get(recommendationScopeKey(recommendationDisplayKey(screen))));
    } catch { renderer.clear(); }
  }
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || message?.type !== "pkc-recommendation-hints") return;
    if (message.clear) { results.clear(); config = null; renderer.clear(); return; }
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
  setInterval(sync, 850);
})();
