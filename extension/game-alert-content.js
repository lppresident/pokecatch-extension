"use strict";
(() => {
  let prefs = gameAlertPrefs(null), last = null, sending = false;
  let preferenceRevision = 0;
  async function sample() {
    if (sending || !Object.values(prefs).some(Boolean)) return;
    try {
      const raw = localStorage.getItem("gachamon-save-v1");
      if (!raw) return;
      const snapshot = readGameAlertSnapshot(JSON.parse(raw), location.origin);
      if (!snapshot) return;
      // Ignore the sample timestamp when the relevant state has not changed.
      const signature = JSON.stringify({...snapshot, at:0});
      if (last === signature) return;
      sending = true;
      const revision = preferenceRevision;
      const response = await chrome.runtime.sendMessage({type:"pkc-alert-snapshot", snapshot});
      if (response?.ok && revision === preferenceRevision) last = signature;
    } catch {} finally { sending = false; }
  }
  function setPrefs(value) {
    prefs = gameAlertPrefs(value);
    last = null;
    void sample();
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && Object.hasOwn(changes, gameAlertPrefsKey)) {
      preferenceRevision++;
      setPrefs(changes[gameAlertPrefsKey].newValue);
    }
  });
  chrome.storage.local.get(gameAlertPrefsKey).then(row => {
    if (!preferenceRevision) setPrefs(row[gameAlertPrefsKey]);
  }).catch(() => {});
  // Native localStorage writes in this same tab emit no storage event there.
  // Poll only when opted in; background tab timer throttling can delay live events.
  setInterval(sample, 5000);
  document.addEventListener("visibilitychange", sample);
  window.addEventListener("storage", event => {
    if (event.key === "gachamon-save-v1") void sample();
  });
})();
