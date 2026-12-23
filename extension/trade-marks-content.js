"use strict";

(() => {
  const renderer = createTradeMarks(document);
  let result;
  const sync = () => renderer.sync(result);
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id !== chrome.runtime.id || message?.type !== "pkc-trade-guide") return;
    result = message.result;
    sync();
  });
  document.addEventListener("visibilitychange", sync);
  setInterval(sync, 850);
})();
